// Usage (from /backend): node tests/vendorRegistrationKycE2E.mjs
// End-to-end for the vendor registration KYC form: documents per business constitution, PAN/TAN,
// premises and other addresses, representatives, declarations, and what admin sees and can approve.
// In-memory MongoDB; Cloudinary is stubbed. Never touches Atlas / email.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';
import fs from 'fs';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_vendor_reg_kyc');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
const uploads = [];
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/${opts.public_id || `f${uploads.length}`}`;
    uploads.push({ id, type: opts.type });
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor']) M[x] = (await imp(`models/${x}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const call = async (token, method, p, { json, form, ip } = {}) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(ip ? { 'X-Forwarded-For': ip } : {}) },
        body: form || (json ? JSON.stringify(json) : undefined),
    });
    let body = null;
    try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data };
};

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const tmpCount = () => fs.readdirSync(TMP).length;

const REP = { name: 'Asha Rao', designation: 'Director', email: 'asha@example.com', phone: '9876543210', panNumber: 'ABCPR1234K', idProofType: 'Passport', aadhaarLast4: '1234' };
const REP_FILES = ['rep0_pan', 'rep0_id', 'rep0_aadhaar', 'rep0_association'];
const COMMON_FILES = ['gstCertificate', 'bankProof', 'panCard', 'addressProof', ...REP_FILES];
const COMPANY_FILES = {
    'Private Limited': ['registrationProof', 'moa', 'aoa'],
    'Public Limited': ['registrationProof', 'moa', 'aoa'],
    LLP: ['registrationProof', 'llpAgreement'],
    Partnership: ['partnershipAgreement'],
    Proprietorship: ['registrationProof'],
    Other: ['registrationProof', 'businessLetter'],
};

let n = 0;
const register = async ({ type = 'Private Limited', fields = {}, omit = [], add = [] } = {}) => {
    n += 1;
    const email = `v${n}@example.com`;
    const f = new FormData();
    const values = {
        kycVersion: '2', name: 'Test Vendor', email, password: 'secret123', phone: '9876543210', storeName: `Store ${n}`,
        businessType: type, businessName: 'Test Business', gstNumber: '27ABCDE1234F1Z5', panNumber: 'ABCDE1234F',
        businessAddress: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', premisesType: 'rented',
        bankAccountName: 'Test Business', bankAccountNumber: '123456789012', bankName: 'HDFC', bankIfscCode: 'HDFC0001234',
        bankAccountType: 'Current', bankProofType: 'cancelled_cheque',
        tanApplicable: 'false', otherAddresses: '[]', representatives: JSON.stringify([REP]),
        declareAccurate: 'true', declareAuthentic: 'true', acceptPolicies: 'true',
        ...fields,
    };
    for (const [k, v] of Object.entries(values)) if (v !== null) f.append(k, v);
    for (const name of [...COMMON_FILES, ...(COMPANY_FILES[type] || []), ...add]) {
        if (!omit.includes(name)) f.append(name, new Blob([PDF], { type: 'application/pdf' }), `${name}.pdf`);
    }
    const before = uploads.length;
    // a fresh client address each time, so the auth rate limiter does not stop the run
    const r = await call(null, 'POST', '/vendor/auth/register', { form: f, ip: `10.0.${Math.floor(n / 250)}.${n % 250}` });
    return { ...r, email, uploaded: uploads.slice(before) };
};
const refused = async (name, pattern, options) => {
    const tmpBefore = tmpCount();
    const r = await register(options);
    check(name, r.status === 400 && pattern.test(r.body?.message || '') && r.uploaded.length === 0
        && !(await M.Vendor.exists({ email: r.email })) && tmpCount() === tmpBefore,
    `${r.status} ${r.body?.message} (uploads: ${r.uploaded.length}, temp ${tmpBefore}->${tmpCount()})`);
};
const accepted = async (name, options) => {
    const r = await register(options);
    check(name, r.status === 201, `${r.status} ${r.body?.message}`);
    return r.status === 201 ? M.Vendor.findOne({ email: r.email }).select('+kyc').lean() : null;
};

console.log('── Each business constitution asks for its own documents');
for (const [type, files] of Object.entries(COMPANY_FILES)) {
    await accepted(`${type}: complete form is accepted`, { type });
    for (const doc of files) await refused(`${type}: without ${doc} -> refused, nothing stored`, /upload/i, { type, omit: [doc] });
}
let v = await accepted('Partnership: unregistered firm needs no Firm Registration Certificate', { type: 'Partnership' });
check('...and none is stored', !v?.registrationProofUrl, v?.registrationProofUrl || 'none');
v = await accepted('Partnership: a registered firm can add the certificate', { type: 'Partnership', add: ['registrationProof'] });
check('...and it is stored privately', v?.registrationProofUrl?.startsWith('kyc-private:'), v?.registrationProofUrl);
v = await accepted('Proprietorship: MOA / AOA sent by mistake are accepted', { type: 'Proprietorship', add: ['moa', 'aoa'] });
check('...but not stored, they do not apply', !v?.kyc?.moa && !v?.kyc?.aoa, 'not stored');

console.log('\n── Common requirements');
await refused('Old app build (no kycVersion) -> told to update', /update the app/, { fields: { kycVersion: null } });
await refused('No business constitution', /constitution/, { fields: { businessType: null } });
await refused('Without PAN card', /PAN card/, { omit: ['panCard'] });
await refused('Malformed PAN', /valid PAN/, { fields: { panNumber: '12345' } });
await refused('Without GST certificate', /GST Certificate/, { omit: ['gstCertificate'] });
await refused('Without bank proof', /bank statement/, { omit: ['bankProof'] });
await refused('Bad alternate number', /Alternate/, { fields: { alternatePhone: '123' } });
v = await accepted('Alternate number with +91 is accepted', { fields: { alternatePhone: '+91 98765 43211' } });
check('...and saved as 10 digits', v?.kyc?.alternatePhone === '9876543211', v?.kyc?.alternatePhone);

console.log('\n── TAN');
await refused('TAN applies, no number', /valid TAN/, { fields: { tanApplicable: 'true' }, add: ['tanCertificate'] });
await refused('TAN applies, no certificate', /TAN certificate/, { fields: { tanApplicable: 'true', tanNumber: 'PNEA12345B' } });
v = await accepted('TAN applies, number + certificate', { fields: { tanApplicable: 'true', tanNumber: 'pnea12345b' }, add: ['tanCertificate'] });
check('...stored', v?.kyc?.tan?.number === 'PNEA12345B' && v.kyc.tan.certificate.url.startsWith('kyc-private:'), v?.kyc?.tan);

console.log('\n── Addresses');
await refused('No business address', /business address/, { fields: { businessAddress: '' } });
await refused('Bad PIN code', /PIN code/, { fields: { pincode: '12' } });
await refused('No premises type', /premises/, { fields: { premisesType: '' } });
await refused('Without address proof', /address proof/, { omit: ['addressProof'] });
await accepted('Owned by another person, no NOC (optional)', { fields: { premisesType: 'owned_by_other' } });
const warehouse = JSON.stringify([{ type: 'warehouse', street: 'Plot 4, MIDC', city: 'Pune', state: 'Maharashtra', pincode: '411019' }]);
await refused('Warehouse address without its proof', /proof for the warehouse/, { fields: { otherAddresses: warehouse } });
await refused('Warehouse address without a PIN', /PIN code for the warehouse/, { fields: { otherAddresses: JSON.stringify([{ type: 'warehouse', street: 'x', city: 'y', state: 'z' }]) }, add: ['addressProof_warehouse'] });
v = await accepted('Warehouse address with proof', { fields: { otherAddresses: warehouse }, add: ['addressProof_warehouse'] });
check('...stored with its proof', v?.kyc?.otherAddresses?.[0]?.proof?.url?.startsWith('kyc-private:'), v?.kyc?.otherAddresses);
await refused('Unreadable addresses JSON', /could not be read/, { fields: { otherAddresses: '{oops' } });

console.log('\n── Representatives');
const reps = (...list) => ({ representatives: JSON.stringify(list.map((x) => ({ ...REP, ...x }))) });
await refused('No representative', /at least one/, { fields: { representatives: '[]' } });
await refused('Six representatives', /up to 5/, { fields: reps({}, {}, {}, {}, {}, {}) });
await refused('No name', /legal name/, { fields: reps({ name: '' }) });
await refused('Made-up designation', /designation/, { fields: reps({ designation: 'Friend' }) });
await refused('Bad email', /valid email/, { fields: reps({ email: 'nope' }) });
await refused('Bad mobile', /10-digit mobile/, { fields: reps({ phone: '12' }) });
await refused('Bad personal PAN', /personal PAN/, { fields: reps({ panNumber: 'X' }) });
await refused('Aadhaar as ID type is not offered', /identity proof/, { fields: reps({ idProofType: 'Aadhaar' }) });
await refused('Without personal PAN card', /personal PAN card/, { omit: ['rep0_pan'] });
await refused('Without Aadhaar card', /Aadhaar card/, { omit: ['rep0_aadhaar'] });
await refused('Aadhaar last 4 digits missing', /last 4 digits/, { fields: reps({ aadhaarLast4: '' }) });
await refused('Full Aadhaar number is not accepted', /last 4 digits/, { fields: reps({ aadhaarLast4: '123456789012' }) });
for (const retired of ['Home Business', 'Small Business', 'MSME', 'Startup']) {
    await refused(`${retired} is no longer a business type`, /Validation failed|constitution|valid/i, { type: retired });
}
await refused('Without identity proof', /identity proof/, { omit: ['rep0_id'] });
await refused('Director without proof of association', /association/, { omit: ['rep0_association'] });
await accepted('Proprietor needs no proof of association', { type: 'Proprietorship', fields: reps({ designation: 'Proprietor' }), omit: ['rep0_association'] });
await refused('Employee without proof of authority', /authority/, { fields: reps({ designation: 'Employee' }) });
await accepted('Employee with proof of authority', { fields: reps({ designation: 'Employee' }), add: ['rep0_authority'] });
await refused('Second representative without documents', /Representative 2/, { fields: reps({}, { name: 'Ben Das' }) });
v = await accepted('Two representatives, each with documents', { fields: reps({}, { name: 'Ben Das', designation: 'Authorised Representative', aadhaarLast4: '5678' }), add: ['rep1_pan', 'rep1_id', 'rep1_aadhaar', 'rep1_association', 'rep1_authority'] });
check('...both stored with their files', v?.kyc?.representatives?.length === 2 && v.kyc.representatives[1].authorityProof.url.startsWith('kyc-private:'), v?.kyc?.representatives?.map((r) => r.name));

console.log('\n── Declarations');
await refused('Accuracy not confirmed', /accurate/, { fields: { declareAccurate: 'false' } });
await refused('Authenticity not accepted', /authenticity/, { fields: { declareAuthentic: 'false' } });
await refused('Policies not accepted', /policies/, { fields: { acceptPolicies: 'false' } });

console.log('\n── Privacy and admin');
check('Every file of every registration was uploaded as private', uploads.length > 0 && uploads.every((u) => u.type === 'authenticated' && u.id.startsWith('vendors/kyc/')), uploads.length);
v = await accepted('A complete vendor for the admin checks', {});
const id = String(v._id);
check('kyc is not loaded by an ordinary vendor query', (await M.Vendor.findById(id).lean()).kyc === undefined, 'hidden');
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const adminId = (await M.Admin.collection.insertOne({ name: 'A', email: 'a@example.com', password: pw, role: 'admin', isActive: true, status: 'active' })).insertedId;
const TA = signAccessToken({ id: String(adminId), role: 'admin' });
let r = await call(TA, 'GET', `/admin/vendors/${id}`);
check('Admin detail has the KYC, with openable links', r.data?.kyc?.panCard?.url?.includes('/api/kyc-files/') && r.data.kyc.representatives[0].idProof.url.includes('/api/kyc-files/') && !JSON.stringify(r.body).includes('kyc-private:'), r.status);
r = await call(TA, 'GET', '/admin/vendors?limit=100');
check('Admin vendor list does not carry KYC', r.status === 200 && r.data.vendors.every((x) => x.kyc === undefined), r.status);

await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { status: 'approved', isVerified: true } });
r = await call(null, 'GET', `/vendors/${id}`);
check('Public seller page shows nothing of the KYC', r.status === 200 && !/kyc|ABCPR1234K|asha@example.com/.test(JSON.stringify(r.body)), r.status);
r = await call(signAccessToken({ id, role: 'vendor' }), 'GET', '/vendor/auth/profile');
check('Vendor profile API does not carry KYC', r.status === 200 && r.data.kyc === undefined, r.status);

console.log('\n── Approval');
const setVendor = (update) => M.Vendor.collection.updateOne({ _id: v._id }, update);
await setVendor({ $set: { status: 'pending', verificationStatus: 'Pending' }, $unset: { 'kyc.moa': 1, 'kyc.panCard': 1 } });
r = await call(TA, 'PATCH', `/admin/vendors/${id}/status`, { json: { status: 'approved' } });
check('Cannot approve while PAN card and MOA are missing', r.status === 400 && /business PAN card/.test(r.body?.message) && /MOA/.test(r.body?.message), `${r.status} ${r.body?.message}`);
r = await call(TA, 'PATCH', `/admin/vendors/${id}/verify-business`);
check('Same through Verify Business', r.status === 400 && /MOA/.test(r.body?.message), `${r.status} ${r.body?.message}`);
await setVendor({ $set: { 'kyc.moa': { url: 'kyc-private:raw::vendors/kyc/x/moa.pdf' }, 'kyc.panCard': { url: 'kyc-private:raw::vendors/kyc/x/pan.pdf' } } });
const verifyAllDocuments = async (token, vendorId) => {
    const review = await call(token, 'GET', `/admin/vendors/${vendorId}/kyc-review`);
    for (const doc of review.data.documents.filter((d) => d.file)) {
        await call(token, 'PATCH', `/admin/vendors/${vendorId}/kyc-review/${doc.key}`, { json: { status: 'verified', version: doc.version } });
    }
};
await verifyAllDocuments(TA, id);
r = await call(TA, 'PATCH', `/admin/vendors/${id}/verify-business`);
check('Approved once everything is on file and verified', r.status === 200, `${r.status} ${r.body?.message}`);
check('Approving did not disturb the stored KYC', (await M.Vendor.findById(id).select('+kyc').lean()).kyc.representatives[0].panNumber === 'ABCPR1234K', 'intact');

console.log(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
