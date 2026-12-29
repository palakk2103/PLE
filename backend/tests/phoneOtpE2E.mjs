// Phone verification by SMS, against a throwaway database and a fake MSG91 server.
import http from 'node:http';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

let passed = 0, failed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

const sent = [];
let reply = { type: 'success', request_id: 'x' };
const fake = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    sent.push({ path: url.pathname, authkey: req.headers.authkey, ...Object.fromEntries(url.searchParams) });
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify(reply));
});
await new Promise((r) => fake.listen(0, '127.0.0.1', r));
Object.assign(process.env, {
    SMS_PROVIDER: '', MSG91_AUTH_KEY: 'key', MSG91_OTP_TEMPLATE_ID: 'tpl',
    MSG91_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
});

const User = (await import('../src/models/User.model.js')).default;
const phone = await import('../src/modules/user/controllers/phoneVerification.controller.js');
const call = (handler, user, body = {}) => new Promise((resolve) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
    handler({ user: { id: String(user._id) }, body }, res, (e) => resolve({ status: e.statusCode || 500, body: { message: e.message } }));
});

const server = await MongoMemoryServer.create();
await mongoose.connect(server.getUri(), { dbName: 'otp' });
try {
    const make = (email, extra = {}) => User.create({ name: 'A', email, password: 'Test@12345', isVerified: true, ...extra });
    const user = await make('a@example.com', { phone: '9876543210' });
    const state = async (u) => (await call(phone.getPhoneStatus, u)).body.data;
    const rewind = (u) => User.updateOne({ _id: u._id }, { $set: { 'phoneOtp.sentAt': new Date(0) } });

    check('hidden when no provider is set', (await state(user)).enabled === false);
    check('send refused when no provider is set', (await call(phone.sendPhoneOtp, user)).status === 503);
    process.env.SMS_PROVIDER = 'msg91';
    check('shown when configured', (await state(user)).enabled === true);

    const first = await call(phone.sendPhoneOtp, user, { phone: '9000000000' });
    check('code is sent to the number on the account, not another', first.status === 200 && sent.at(-1).mobile === '919876543210');
    check('provider call has template, key and code', sent.at(-1).path === '/api/v5/otp' && sent.at(-1).authkey === 'key' && sent.at(-1).template_id === 'tpl' && /^\d{6}$/.test(sent.at(-1).otp));
    const code = sent.at(-1).otp;
    const stored = await User.findById(user._id).select('+phoneOtp').lean();
    check('code is not stored in plain text', !JSON.stringify(stored).includes(`"${code}"`));
    check('code is hidden from normal reads', (await User.findById(user._id).lean()).phoneOtp === undefined);
    check('second code within a minute is refused', (await call(phone.sendPhoneOtp, user)).status === 429);
    check('wrong code is refused', (await call(phone.verifyPhoneOtp, user, { otp: code === '111111' ? '222222' : '111111' })).status === 400);
    check('right code verifies', (await call(phone.verifyPhoneOtp, user, { otp: code })).status === 200 && (await state(user)).verified === true);
    check('a used code cannot be used again', (await call(phone.verifyPhoneOtp, user, { otp: code })).status === 400);

    await User.updateOne({ _id: user._id }, { $set: { phone: '9123456789' } });
    check('changing the number removes the verified mark', (await state(user)).verified === false);
    await User.updateOne({ _id: user._id }, { $set: { phone: '9876543210' } });

    const other = await make('b@example.com', { phone: '9876543210' });
    check('number verified elsewhere is refused', (await call(phone.sendPhoneOtp, other)).status === 409);

    const none = await make('c@example.com');
    check('invalid number is refused', (await call(phone.sendPhoneOtp, none, { phone: '12345' })).status === 400);
    await call(phone.sendPhoneOtp, none, { phone: '9811111111' });
    const real = sent.at(-1).otp;
    const wrong = real === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i += 1) await call(phone.verifyPhoneOtp, none, { otp: wrong });
    check('after five wrong tries the code is dead', (await call(phone.verifyPhoneOtp, none, { otp: real })).status === 400);
    await rewind(none);
    await call(phone.sendPhoneOtp, none, { phone: '9811111111' });
    check('a new number is saved once verified', (await call(phone.verifyPhoneOtp, none, { otp: sent.at(-1).otp })).status === 200
        && (await User.findById(none._id).lean()).phone === '9811111111');

    const many = await make('d@example.com', { phone: '9822222222' });
    const results = [];
    for (let i = 0; i < 6; i += 1) { results.push((await call(phone.sendPhoneOtp, many)).status); await rewind(many); }
    check('daily limit of five codes', results.join() === '200,200,200,200,200,429');

    const fail = await make('e@example.com', { phone: '9833333333' });
    reply = { type: 'error', message: 'bad template' };
    check('provider error with HTTP 200 is reported', (await call(phone.sendPhoneOtp, fail)).status === 502);
} finally {
    await mongoose.disconnect();
    await server.stop();
    fake.close();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
