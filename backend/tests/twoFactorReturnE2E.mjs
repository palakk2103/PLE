// Usage (from /backend): node tests/twoFactorReturnE2E.mjs
// The 2FA code email is really composed and sent (or an error is shown), and a return keeps what
// the buyer wrote and the refund destination they chose. In-memory MongoDB; no real email.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${BACKEND}/src/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_2fa_return');
// NODE_ENV=test with no SMTP login makes the email service record the mail without sending it.
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: '', SMTP_PASS: '', FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'test',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order', 'ReturnRequest', 'EmailLog', 'B2BCompany']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme', businessEmail: 'acme@example.com', verificationStatus: 'Approved' });
const CUST = (await M.User.create({ name: 'Cara', email: 'cara@example.com', password: 'Cara@1234', role: 'customer', isActive: true, isVerified: true, phone: '9000000012' }))._id;
const B2B = (await M.User.create({ name: 'Asha', email: 'asha@example.com', password: 'Asha@1234', role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' }))._id;
const roleOf = (id) => (String(id) === String(B2B) ? 'b2bAdmin' : 'customer');
const api = async (user, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${signAccessToken({ id: String(user), role: roleOf(user) })}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};

// 1. Two-factor code email
{
    const on = await api(CUST, 'POST', '/user/auth/2fa/enable', { password: 'Cara@1234' });
    const mail = await M.EmailLog.findOne({ recipient: 'cara@example.com', subject: /2FA/ }).lean();
    check('Turning on 2FA sends the code email', on.status === 200 && !!mail, `${on.status} ${mail?.subject || 'no email'}`);

    // Live server with a mail server that cannot be reached
    Object.assign(process.env, { NODE_ENV: 'production', SMTP_USER: 'x', SMTP_PASS: 'x' });
    const down = await api(B2B, 'POST', '/user/auth/2fa/enable', { password: 'Asha@1234' });
    check('Email cannot be sent: the screen is told, not "code sent"', down.status === 503, `${down.status} ${down.body?.message}`);
    const retry = await api(B2B, 'POST', '/user/auth/2fa/enable', { password: 'Asha@1234' });
    check('The customer can retry at once', retry.status === 503, `${retry.status} ${retry.body?.message}`);
    Object.assign(process.env, { NODE_ENV: 'test', SMTP_USER: '', SMTP_PASS: '' });
}

// 2. What the buyer writes on a return
{
    const vendor = await ins(M.Vendor, { name: 'V', storeName: 'Store', email: 'v@example.com', status: 'approved', isVerified: true, isActive: true });
    const product = await ins(M.Product, { name: 'Lamp', slug: 'lamp', price: 500, stockQuantity: 5, vendorId: vendor, isActive: true });
    const place = (userId, orderId) => ins(M.Order, {
        orderId, userId, status: 'delivered', deliveredAt: new Date(), paymentMethod: 'card', paymentStatus: 'paid', subtotal: 500, total: 500,
        items: [{ _id: new mongoose.Types.ObjectId(), productId: product, vendorId: vendor, name: 'Lamp', price: 500, quantity: 1 }],
        vendorItems: [{ vendorId: vendor, vendorName: 'Store', items: [{ productId: product, name: 'Lamp', price: 500, quantity: 1 }], subtotal: 500, status: 'delivered' }],
    });
    const file = async (userId, orderId) => {
        await place(userId, orderId);
        const res = await api(userId, 'POST', `/user/orders/${orderId}/returns`, { reason: 'Defective Item', description: 'It does not switch on.', notes: 'Call first.', refundDestination: 'Wallet' });
        const doc = await M.ReturnRequest.findOne({ orderNumber: orderId }).lean();
        return { res, doc };
    };
    const b2b = await file(B2B, 'ORD-B2B-1');
    check('Return keeps the description and notes', b2b.doc?.description === 'It does not switch on.' && b2b.doc?.notes === 'Call first.', `${b2b.res.status} ${b2b.res.body?.message} description=${b2b.doc?.description}`);
    check('Business buyer keeps the Wallet refund choice', b2b.doc?.refundDestination === 'Wallet', b2b.doc?.refundDestination);
    const retail = await file(CUST, 'ORD-RET-1');
    check('Retail buyer cannot choose Wallet', retail.doc?.refundDestination === 'Original Payment Method', `${retail.res.status} ${retail.doc?.refundDestination}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
