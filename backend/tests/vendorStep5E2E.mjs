// Usage (from /backend): node tests/vendorStep5E2E.mjs
// End-to-end for the last items of the KYC specification: mobile OTP, product categories and brands,
// password strength, and the retention period for rejected applications' KYC files.
// In-memory MongoDB; Cloudinary is stubbed; SMS uses the console provider. Never touches Atlas / email / SMS.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_vendor_step5');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', SMS_PROVIDER: '' });

let lastSms = null;
const realLog = console.log;
console.log = (...args) => {
    const m = /^\[SMS\] code for (\d{10}): (\d{6})$/.exec(String(args[0]));
    if (m) lastSms = { phone: m[1], code: m[2] };
    realLog(...args);
};

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
let uploadCount = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/f${uploadCount++}`;
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};
let destroyed = [];
let destroyFails = false;
cloudinary.uploader.destroy = async (id, opts) => {
    if (destroyFails) throw new Error('storage is down');
    destroyed.push({ id, type: opts?.type, resourceType: opts?.resource_type });
    return { result: 'ok' };
};

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor', 'Category', 'Settings', 'Notification']) M[x] = (await imp(`models/${x}.model.js`)).default;
const retention = await imp('services/vendorKycRetention.service.js');

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    realLog(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
let ip = 0;
const call = async (token, method, p, { json, form, headers = {} } = {}) => {
    ip += 1; // each call its own address, so the per-IP rate limiters stay out of the way
    const res = await fetch(BASE + p, {
        method,
        headers: { 'X-Forwarded-For': `10.9.${ip >> 8}.${ip & 255}`, ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        body: form || (json ? JSON.stringify(json) : undefined),
    });
    let body = null;
    try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data, msg: `${res.status} ${body?.message}` };
};
const admin = async (role) => {
    const id = (await M.Admin.collection.insertOne({ name: role, email: `${role}@example.com`, password: 'x', role, isActive: true, status: 'active' })).insertedId;
    return signAccessToken({ id: String(id), role });
};
const TA = await admin('admin');
const TAcc = await admin('account_team');

const PASSWORD = 'Secret@123';
const PDF = new Blob([Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF')], { type: 'application/pdf' });
const register = (email, over = {}) => {
    const fields = {
        kycVersion: '2', name: 'Applicant', email, password: PASSWORD, phone: '9876543210', storeName: 'Applicant Store',
        businessType: 'Proprietorship', businessName: 'Applicant Traders', gstNumber: '27ABCDE1234F1Z5', panNumber: 'ABCDE1234F',
        businessAddress: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', premisesType: 'rented',
        bankAccountName: 'Applicant', bankAccountNumber: '123456789012', bankName: 'HDFC', bankIfscCode: 'HDFC0001234',
        bankAccountType: 'Current', bankProofType: 'cancelled_cheque',
        representatives: JSON.stringify([{ name: 'Asha Rao', designation: 'Proprietor', email: 'asha@example.com', phone: '9876543212', panNumber: 'ABCPR1234K', idProofType: 'Passport', aadhaarLast4: '1234' }]),
        declareAccurate: 'true', declareAuthentic: 'true', acceptPolicies: 'true',
        sellingCategories: 'Electronics', ...over,
    };
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(k, v);
    for (const f of ['gstCertificate', 'bankProof', 'registrationProof', 'panCard', 'addressProof', 'rep0_pan', 'rep0_id', 'rep0_aadhaar']) form.append(f, PDF, `${f}.pdf`);
    return call(null, 'POST', '/vendor/auth/register', { form });
};
const vendorId = async (email) => String((await M.Vendor.findOne({ email }).select('_id').lean())._id);
const status = (email) => call(null, 'POST', '/vendor/auth/application/status', { json: { email, password: PASSWORD } });
const review = (id) => call(TA, 'GET', `/admin/vendors/${id}/kyc-review`);
const verifyAll = async (id) => {
    for (const d of (await review(id)).data.documents.filter((x) => x.file && x.status !== 'verified')) {
        await call(TA, 'PATCH', `/admin/vendors/${id}/kyc-review/${d.key}`, { json: { status: 'verified', version: d.version } });
    }
};
const approve = (id) => call(TA, 'PATCH', `/admin/vendors/${id}/status`, { json: { status: 'approved' } });
const reject = (id) => call(TA, 'PATCH', `/admin/vendors/${id}/status`, { json: { status: 'rejected', reason: 'no' } });

await M.Category.collection.insertMany([
    { name: 'Electronics', slug: 'electronics', isActive: true, status: 'approved', parentId: null },
    { name: 'Home & Kitchen', slug: 'home-kitchen', isActive: true, status: 'approved', parentId: null },
    { name: 'Hidden', slug: 'hidden', isActive: false, status: 'approved', parentId: null },
    { name: 'Requested', slug: 'requested', isActive: true, status: 'pending', parentId: null },
    { name: 'Mobiles', slug: 'mobiles', isActive: true, status: 'approved', parentId: new mongoose.Types.ObjectId() },
]);

try {
    realLog('\n── password strength');
    let r;
    for (const [pw, expected] of [['abc123', 'at least 8'], ['abcdefgh', 'one number'], ['12345678', 'one letter'], [`a1${'x'.repeat(80)}`, 'at most 72']]) {
        r = await register('weak@example.com', { password: pw });
        check(`register refuses "${pw.slice(0, 12)}"`, r.status === 400 && JSON.stringify(r.body).includes(expected), r.msg);
    }
    check('no vendor was created by a refused password', !(await M.Vendor.exists({ email: 'weak@example.com' })), '');

    realLog('\n── categories and brands');
    r = await register('a@example.com', { sellingCategories: '' });
    check('at least one category is required', r.status === 400 && r.body.message.includes('at least one product category'), r.msg);
    for (const name of ['Weapons', 'Hidden', 'Requested', 'Mobiles']) {
        r = await register('a@example.com', { sellingCategories: name });
        check(`"${name}" is not accepted as a category`, r.status === 400 && r.body.message.includes('not one of our product categories'), r.msg);
    }
    r = await register('a@example.com', { sellingBrands: Array.from({ length: 51 }, (_, i) => `b${i}`).join(',') });
    check('more than 50 brands is refused', r.status === 400 && r.body.message.includes('50 brands'), r.msg);
    r = await register('a@example.com', { sellingCategories: 'electronics\nHome & Kitchen\nElectronics', sellingBrands: ' Sony, boAt,, sony ,Prestige ' });
    check('registration with categories and brands succeeds', r.status === 201, r.msg);
    const A = await vendorId('a@example.com');
    r = await call(TA, 'GET', `/admin/vendors/${A}`);
    check('admin sees the categories, in the store’s spelling, once each', JSON.stringify(r.data.kyc?.selling?.categories) === JSON.stringify(['Electronics', 'Home & Kitchen']), r.data.kyc?.selling);
    check('admin sees the brands, trimmed and without repeats', JSON.stringify(r.data.kyc?.selling?.brands) === JSON.stringify(['Sony', 'boAt', 'Prestige']), r.data.kyc?.selling);
    r = await call(null, 'POST', '/vendor/auth/registration-draft/save', { json: {} });

    realLog('\n── mobile OTP, SMS not configured');
    await M.Vendor.updateOne({ _id: A }, { $set: { isVerified: true } });
    r = await status('a@example.com');
    const token = r.data.token;
    const H = { headers: { 'x-application-token': token } };
    check('applicant is not asked to verify a mobile', r.status === 200 && r.data.mobile === null, r.data.mobile);
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: {}, ...H });
    check('asking for a code is refused', r.status === 503, r.msg);
    r = await approve(A);
    check('approval does not mention the mobile', !r.body.message.includes('mobile'), r.msg);

    realLog('\n── mobile OTP, SMS configured');
    process.env.SMS_PROVIDER = 'log';
    r = await register('b@example.com');
    const B = await vendorId('b@example.com');
    await M.Vendor.updateOne({ _id: B }, { $set: { isVerified: true } });
    await verifyAll(B);
    r = await approve(B);
    check('approval waits for the mobile', r.status === 400 && r.body.message.includes('not verified their mobile number'), r.msg);
    r = await status('b@example.com');
    const HB = { headers: { 'x-application-token': r.data.token } };
    check('applicant is asked, with the registered number', r.data.mobile?.phone === '9876543210' && r.data.mobile.verified === false, r.data.mobile);
    r = await review(B);
    check('admin sees the mobile is not verified', r.data.mobile?.verified === false, r.data.mobile);
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: {} });
    check('no token, no SMS', r.status === 401 && !lastSms, r.msg);
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: { phone: '12345' }, ...HB });
    check('an invalid number is refused', r.status === 400 && !lastSms, r.msg);
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: {}, ...HB });
    check('a code is sent to the registered number', r.status === 200 && lastSms?.phone === '9876543210', r.msg);
    const raw = await M.Vendor.findById(B).select('+phoneOtp').lean();
    check('the code is not stored in clear', !JSON.stringify(raw.phoneOtp).includes(lastSms.code), '');
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: {}, ...HB });
    check('a second SMS within a minute is refused', r.status === 429, r.msg);
    r = await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code === '000000' ? '111111' : '000000' }, ...HB });
    check('a wrong code is refused', r.status === 400 && r.body.message.includes('not correct'), r.msg);
    r = await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code }, ...HB });
    check('the right code verifies the number', r.status === 200 && r.data.mobile?.verified === true, r.msg);
    r = await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code }, ...HB });
    check('the code works once', r.status === 400, r.msg);
    r = await review(B);
    check('admin sees the mobile is verified', r.data.mobile?.verified === true, r.data.mobile);
    await M.Vendor.updateOne({ _id: B }, { $set: { phone: '9123456780' } });
    r = await approve(B);
    check('changing the number makes it unverified again', r.status === 400 && r.body.message.includes('mobile'), r.msg);
    await M.Vendor.updateOne({ _id: B }, { $set: { phone: '9876543210' } });
    r = await approve(B);
    check('approval succeeds with a verified mobile', r.status === 200, r.msg);

    r = await register('c@example.com');
    const C = await vendorId('c@example.com');
    r = await status('c@example.com');
    const HC = { headers: { 'x-application-token': r.data.token } };
    lastSms = null;
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: { phone: '9988776655' }, ...HC });
    check('a mistyped registration number can be corrected', r.status === 200 && lastSms?.phone === '9988776655', r.msg);
    check('...but it is not saved before it is proven', (await M.Vendor.findById(C).lean()).phone === '9876543210', '');
    for (let i = 0; i < 5; i += 1) await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code === '000000' ? '111111' : '000000' }, ...HC });
    r = await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code }, ...HC });
    check('after 5 wrong tries even the right code is dead', r.status === 400 && r.body.message.includes('new code'), r.msg);
    await M.Vendor.updateOne({ _id: C }, { $set: { 'phoneOtp.sentAt': new Date(Date.now() - 120000) } });
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: { phone: '9988776655' }, ...HC });
    r = await call(null, 'POST', '/vendor/auth/application/phone/verify', { json: { otp: lastSms.code }, ...HC });
    check('a new code verifies the corrected number', r.status === 200, r.msg);
    check('...and saves it on the application', (await M.Vendor.findById(C).lean()).phone === '9988776655', '');

    r = await register('d@example.com');
    const D = await vendorId('d@example.com');
    r = await status('d@example.com');
    const HD = { headers: { 'x-application-token': r.data.token } };
    await M.Vendor.updateOne({ _id: D }, { $set: { phoneOtp: { day: new Date().toISOString().slice(0, 10), count: 5, sentAt: new Date(Date.now() - 120000) } } });
    r = await call(null, 'POST', '/vendor/auth/application/phone/code', { json: {}, ...HD });
    check('daily limit of 5 SMS', r.status === 429 && r.body.message.includes('limit'), r.msg);
    process.env.SMS_PROVIDER = '';

    realLog('\n── password rule on reset and change');
    await M.Vendor.updateOne({ _id: B }, { $set: { resetOtp: '424242', resetOtpExpiry: new Date(Date.now() + 600000), resetOtpVerified: true } });
    r = await call(null, 'POST', '/vendor/auth/reset-password', { json: { email: 'b@example.com', password: 'short1', confirmPassword: 'short1' } });
    check('reset refuses a weak password', r.status === 400 && JSON.stringify(r.body).includes('at least 8'), r.msg);
    r = await call(null, 'POST', '/vendor/auth/reset-password', { json: { email: 'b@example.com', password: 'Better123', confirmPassword: 'Better123' } });
    check('reset accepts a strong one', r.status === 200, r.msg);
    const TB = signAccessToken({ id: B, role: 'vendor' });
    r = await call(TB, 'POST', '/vendor/auth/change-password/request-otp', { json: { currentPassword: 'Better123', newPassword: 'onlyletters' } });
    check('change refuses a password without a number', r.status === 400 && r.body.message.includes('one number'), r.msg);
    r = await call(TB, 'POST', '/vendor/auth/change-password/request-otp', { json: { currentPassword: 'Better123', newPassword: 'Another456' } });
    check('change accepts a strong one', r.status === 200, r.msg);
    const bcrypt = reqB('bcryptjs');
    await M.Vendor.updateOne({ _id: B }, { $set: { password: bcrypt.hashSync('old123', 10) } });
    r = await call(null, 'POST', '/vendor/auth/login', { json: { email: 'b@example.com', password: 'old123' } });
    check('an existing 6-character password still logs in', r.status === 200, r.msg);

    realLog('\n── retention');
    const DAY = 86400000;
    const age = (id, days) => M.Vendor.updateOne({ _id: id }, { $set: { applicationRejectedAt: new Date(Date.now() - days * DAY) } });
    const load = (id) => M.Vendor.findById(id).select('+kyc +kycReview +vendorAgreement +kycFilesToDelete').lean();

    r = await call(TA, 'GET', '/admin/vendor-kyc-retention');
    check('retention is off by default, 180 days', r.status === 200 && r.data.enabled === false && r.data.days === 180, r.data);
    r = await call(TAcc, 'PUT', '/admin/vendor-kyc-retention', { json: { enabled: true, days: 30 } });
    check('only a Super Admin can change it', r.status === 403, r.msg);
    r = await call(null, 'PUT', '/admin/vendor-kyc-retention', { json: { enabled: true, days: 30 } });
    check('...and not anonymously', r.status === 401, r.msg);
    for (const days of [0, 29, 45.5, 'abc', 99999]) {
        r = await call(TA, 'PUT', '/admin/vendor-kyc-retention', { json: { enabled: true, days } });
        check(`a period of ${days} is refused`, r.status === 400, r.msg);
    }

    r = await register('old-reject@example.com');
    const R1 = await vendorId('old-reject@example.com');
    r = await reject(R1);
    check('rejecting a pending application records the date', (await load(R1)).applicationRejectedAt instanceof Date, r.msg);
    await age(R1, 200);
    const agreementRef = 'kyc-private:raw::vendors/kyc/_agreement/v1/template.pdf';
    const publicUrl = 'https://res.cloudinary.test/public/old-msme.pdf';
    const historyRef = `kyc-private:raw::vendors/kyc/${R1}/resubmitted/earlier.pdf`;
    await M.Vendor.collection.updateOne({ _id: new mongoose.Types.ObjectId(R1) }, { $set: {
        msmeCertificate: publicUrl,
        vendorAgreement: { agreementFileRef: agreementRef, file: { url: `kyc-private:raw::vendors/kyc/${R1}/resubmitted/signed.pdf`, name: 's.pdf' } },
        kycReview: { docs: { panCard: { history: [{ url: historyRef, name: 'earlier.pdf' }] } } },
    } });

    r = await register('recent-reject@example.com');
    const R2 = await vendorId('recent-reject@example.com');
    await reject(R2);
    await age(R2, 100);

    r = await register('legacy-reject@example.com');
    const R3 = await vendorId('legacy-reject@example.com');
    await M.Vendor.updateOne({ _id: R3 }, { $set: { status: 'rejected' } });

    r = await register('was-approved@example.com');
    const R4 = await vendorId('was-approved@example.com');
    await M.Vendor.updateOne({ _id: R4 }, { $set: { status: 'approved' } });
    r = await reject(R4);
    check('rejecting a vendor who was approved records no date', !(await load(R4)).applicationRejectedAt, r.msg);

    r = await register('second-chance@example.com');
    const R5 = await vendorId('second-chance@example.com');
    await reject(R5);
    await M.Vendor.updateOne({ _id: R5 }, { $set: { isVerified: true } });
    await verifyAll(R5);
    r = await approve(R5);
    check('approving a rejected application clears the date', r.status === 200 && !(await load(R5)).applicationRejectedAt, r.msg);

    r = await register('business-reject@example.com');
    const R6 = await vendorId('business-reject@example.com');
    r = await call(TA, 'PATCH', `/admin/vendors/${R6}/reject-business`, { json: { remark: 'fake GST' } });
    check('the other reject action records the date too', (await load(R6)).applicationRejectedAt instanceof Date, r.msg);

    destroyed = [];
    let s = await retention.runKycRetention();
    check('while off, nothing is deleted', s.applications === 0 && !destroyed.length && (await load(R1)).gstCertificate, s);

    r = await call(TA, 'GET', '/admin/vendor-kyc-retention?days=180');
    check('preview for 180 days counts 1', r.data.dueNow === 1, r.data);
    r = await call(TA, 'GET', '/admin/vendor-kyc-retention?days=90');
    check('preview for 90 days counts 2', r.data.dueNow === 2, r.data);
    check('a preview deletes nothing', !destroyed.length, '');

    r = await call(TA, 'PUT', '/admin/vendor-kyc-retention', { json: { enabled: true, days: 180 } });
    check('Super Admin switches it on', r.status === 200 && r.data.enabled === true, r.msg);
    s = await retention.runKycRetention();
    check('one application is cleared', s.applications === 1, s);
    let v = await load(R1);
    check('its registration files are gone from the record', !v.gstCertificate && !v.registrationProofUrl && !v.bankDetails.bankProofUrl && !v.kyc.panCard.url && !v.kyc.premises.addressProof.url && !v.kyc.representatives[0].idProof.url, '');
    check('its signed copy and replaced files are gone too', !v.vendorAgreement.file.url && !v.kycReview.docs.panCard.history[0].url, '');
    check('the deletion date is recorded', v.kycDocumentsDeletedAt instanceof Date, v.kycDocumentsDeletedAt);
    check('files were deleted from storage as private files', destroyed.length >= 9 && destroyed.every((d) => d.type === 'authenticated' && d.id.startsWith(`vendors/kyc/${R1}/`)), destroyed.length);
    check('the earlier version of a replaced file was deleted', destroyed.some((d) => d.id.endsWith('/earlier.pdf')), '');
    check('the shared agreement PDF was not touched', v.vendorAgreement.agreementFileRef === agreementRef && !destroyed.some((d) => d.id.includes('_agreement')), '');
    check('a file outside the private folder was not touched', v.msmeCertificate === publicUrl, v.msmeCertificate);
    check('nothing is left queued', !v.kycFilesToDelete?.length, v.kycFilesToDelete);
    for (const [label, id] of [['rejected 100 days ago', R2], ['rejected before this feature', R3], ['approved once, rejected later', R4], ['approved on second try', R5], ['rejected today', R6]]) {
        const other = await load(id);
        check(`${label}: files kept`, Boolean(other.gstCertificate && other.kyc.panCard.url) && !other.kycDocumentsDeletedAt, '');
    }
    r = await review(R1);
    check('admin review says the documents were deleted', Boolean(r.data.documentsDeletedAt), r.data.documentsDeletedAt);
    destroyed = [];
    s = await retention.runKycRetention();
    check('a second run does nothing', s.applications === 0 && !destroyed.length, s);

    await age(R2, 181);
    destroyFails = true;
    const realError = console.error; console.error = () => {};
    s = await retention.runKycRetention();
    console.error = realError;
    v = await load(R2);
    check('storage down: references cleared, files queued for retry', s.applications === 1 && s.files === 0 && !v.gstCertificate && v.kycFilesToDelete?.length > 0, v.kycFilesToDelete?.length);
    destroyFails = false;
    await call(TA, 'PUT', '/admin/vendor-kyc-retention', { json: { enabled: false, days: 180 } });
    s = await retention.runKycRetention();
    v = await load(R2);
    check('next run finishes the deletion, even after switching off', s.files > 0 && !v.kycFilesToDelete?.length, s);
    await age(R6, 400);
    s = await retention.runKycRetention();
    check('switched off again: no new application is touched', s.applications === 0 && Boolean((await load(R6)).gstCertificate), s);
} catch (err) {
    fail += 1;
    realLog('❌ crashed:', err.stack);
}

realLog(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
