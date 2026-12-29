// Usage (from /backend): node tests/vendorDocumentReviewE2E.mjs
// End-to-end for per-document verification of a vendor application: admin verifies / rejects / asks
// for a re-upload, the applicant sees the reason and replaces the file, approval waits for all of it.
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
process.env.MONGO_URI = mem.getUri('ple_vendor_doc_review');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
const uploads = [], destroyed = [];
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/f${uploads.length}`;
    uploads.push({ id, type: opts.type });
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};
cloudinary.uploader.destroy = async (id) => { destroyed.push(id); return { result: 'ok' }; };

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor', 'Notification']) M[x] = (await imp(`models/${x}.model.js`)).default;
const svc = await imp('services/vendorDocumentReview.service.js');

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const call = async (token, method, p, { json, form, headers = {} } = {}) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        body: form || (json ? JSON.stringify(json) : undefined),
    });
    let body = null;
    try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data, msg: `${res.status} ${body?.message}` };
};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const blob = () => new Blob([PDF], { type: 'application/pdf' });
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const tmpCount = () => fs.readdirSync(TMP).length;
const tmpAtStart = tmpCount();

const adminId = (await M.Admin.collection.insertOne({ name: 'A', email: 'a@example.com', password: 'x', role: 'admin', isActive: true, status: 'active' })).insertedId;
const TA = signAccessToken({ id: String(adminId), role: 'admin' });

const EMAIL = 'applicant@example.com', PASSWORD = 'secret123';
const f = new FormData();
const rep = { name: 'Asha Rao', designation: 'Director', email: 'asha@example.com', phone: '9876543210', panNumber: 'ABCPR1234K', idProofType: 'Passport', aadhaarLast4: '1234' };
for (const [k, val] of Object.entries({
    kycVersion: '2', name: 'Applicant', email: EMAIL, password: PASSWORD, phone: '9876543210', storeName: 'Applicant Store',
    businessType: 'Private Limited', businessName: 'Applicant Pvt Ltd', gstNumber: '27ABCDE1234F1Z5', panNumber: 'ABCDE1234F',
    businessAddress: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', premisesType: 'owned_by_other',
    bankAccountName: 'Applicant', bankAccountNumber: '123456789012', bankName: 'HDFC', bankIfscCode: 'HDFC0001234',
    bankAccountType: 'Current', bankProofType: 'cancelled_cheque', tanApplicable: 'true', tanNumber: 'PNEA12345B',
    otherAddresses: JSON.stringify([{ type: 'warehouse', street: 'Plot 4', city: 'Pune', state: 'Maharashtra', pincode: '411019' }]),
    representatives: JSON.stringify([rep]), declareAccurate: 'true', declareAuthentic: 'true', acceptPolicies: 'true',
})) f.append(k, val);
for (const name of ['gstCertificate', 'bankProof', 'registrationProof', 'moa', 'aoa', 'panCard', 'tanCertificate', 'addressProof', 'addressProof_warehouse', 'rep0_pan', 'rep0_id', 'rep0_aadhaar', 'rep0_association']) f.append(name, blob(), `${name}.pdf`);

console.log('── Reference number');
let r = await call(null, 'POST', '/vendor/auth/register', { form: f });
check('Registration succeeds', r.status === 201, r.msg);
const REF = r.data?.referenceNumber;
check('A reference number is returned', /^PLE-VR-\d{4}-[0-9A-F]{10}$/.test(REF || ''), REF);
let v = await M.Vendor.findOne({ email: EMAIL }).lean();
const ID = String(v._id);
check('...and stored on the vendor', v.applicationRef === REF, v.applicationRef);
await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { isVerified: true } });

const review = async (id = ID) => (await call(TA, 'GET', `/admin/vendors/${id}/kyc-review`));
const doc = async (key, id = ID) => (await review(id)).data.documents.find((d) => d.key === key);
const decide = async (key, status, extra = {}, id = ID) => call(TA, 'PATCH', `/admin/vendors/${id}/kyc-review/${key}`, { json: { status, version: (await doc(key, id))?.version ?? 0, ...extra } });
const approve = (id = ID) => call(TA, 'PATCH', `/admin/vendors/${id}/status`, { json: { status: 'approved' } });
const vendorNow = () => M.Vendor.findById(ID).select('+kyc +kycReview').lean();

console.log('\n── What the admin sees');
r = await review();
const keys = r.data?.documents.map((d) => d.key);
const uploadedKeys = ['gstCertificate', 'registrationProof', 'panCard', 'moa', 'aoa', 'tanCertificate', 'bankProof', 'addressProof', 'addressProof_warehouse', 'rep0_pan', 'rep0_id', 'rep0_aadhaar', 'rep0_association'];
check('Every uploaded document is listed', uploadedKeys.every((k) => keys?.includes(k)), keys);
check('Optional ones without a file are listed too, so they can be asked for', keys?.includes('premisesRightToUse') && keys.includes('rep0_authority'), keys);
check('Nothing that does not apply to a Private Limited company', !keys?.includes('llpAgreement') && !keys?.includes('partnershipAgreement') && !keys?.includes('businessLetter'), keys);
check('All start as pending', r.data.documents.every((d) => d.status === 'pending'), 'pending');
check('Files come as short-lived links', r.data.documents.filter((d) => d.file).every((d) => d.file.url.includes('/api/kyc-files/')) && !JSON.stringify(r.body).includes('kyc-private:'), 'links');
check('Reference number is shown', r.data.referenceNumber === REF, r.data.referenceNumber);
r = await call(null, 'GET', `/admin/vendors/${ID}/kyc-review`);
check('Not readable without an admin login', r.status === 401, r.status);
r = await call(signAccessToken({ id: ID, role: 'vendor' }), 'PATCH', `/admin/vendors/${ID}/kyc-review/panCard`, { json: { status: 'verified', version: 0 } });
check('A vendor cannot verify their own document', [401, 403].includes(r.status), r.status);

console.log('\n── Approval waits for verification');
r = await approve();
check('Cannot approve while nothing is verified', r.status === 400 && /not been verified yet/.test(r.body.message) && /Business PAN card/.test(r.body.message), r.msg);
r = await call(TA, 'PATCH', `/admin/vendors/${ID}/verify-business`);
check('Same through Verify Business', r.status === 400 && /not been verified yet/.test(r.body.message), r.msg);

console.log('\n── Admin decisions');
r = await decide('gstCertificate', 'verified');
check('Verify a document', r.status === 200 && r.data.documents.find((d) => d.key === 'gstCertificate').status === 'verified', r.msg);
r = await decide('panCard', 'resubmission_required');
check('Re-upload request needs a reason', r.status === 400 && /reason/.test(r.body.message), r.msg);
r = await decide('panCard', 'rejected', { reason: '   ' });
check('Reject needs a reason', r.status === 400, r.msg);
r = await decide('panCard', 'rejected', { reason: 'x'.repeat(501) });
check('Very long reason is refused', r.status === 400, r.msg);
r = await decide('panCard', 'great');
check('Made-up status is refused', r.status === 400, r.msg);
r = await call(TA, 'PATCH', `/admin/vendors/${ID}/kyc-review/nope`, { json: { status: 'verified', version: 0 } });
check('Made-up document is refused', r.status === 404, r.msg);
r = await call(TA, 'PATCH', `/admin/vendors/${ID}/kyc-review/panCard`, { json: { status: 'verified' } });
check('A decision must say which version was looked at', r.status === 409, r.msg);
r = await decide('premisesRightToUse', 'verified');
check('Cannot verify a document that has no file', r.status === 400 && /No file/.test(r.body.message), r.msg);
r = await decide('panCard', 'resubmission_required', { reason: 'Photo is blurred' });
check('Ask for a re-upload', r.status === 200, r.msg);
r = await decide('rep0_id', 'rejected', { reason: 'Passport has expired' });
check('Reject a representative document', r.status === 200, r.msg);
r = await decide('premisesRightToUse', 'resubmission_required', { reason: 'Please add the owner NOC' });
check('Ask for an optional document that was never uploaded', r.status === 200, r.msg);
await new Promise((x) => setTimeout(x, 300));
check('Vendor got an in-app notification with the reason', Boolean(await M.Notification.findOne({ recipientType: 'vendor', message: /Photo is blurred/ })), 'found');

console.log('\n── Applicant status page');
const status = (body) => call(null, 'POST', '/vendor/auth/application/status', { json: body });
r = await call(null, 'POST', '/vendor/auth/login', { json: { email: EMAIL, password: PASSWORD } });
check('A pending vendor still cannot sign in', r.status === 403, r.msg);
r = await status({ email: EMAIL, password: 'wrong-password' });
check('Wrong password -> 401, no data', r.status === 401 && !r.data?.token, r.msg);
r = await status({ email: 'nobody@example.com', password: PASSWORD });
check('Unknown email -> same 401', r.status === 401 && /Invalid credentials/.test(r.body.message), r.msg);
r = await status({ email: { $ne: null }, password: PASSWORD });
check('Query object as email is refused', r.status === 400, r.msg);
r = await status({ email: `  ${EMAIL.toUpperCase()} `, password: PASSWORD });
check('Right password -> status, reference and a token', r.status === 200 && r.data.applicationStatus === 'pending' && r.data.referenceNumber === REF && Boolean(r.data.token), r.msg);
let TOKEN = r.data.token;
const seen = (key) => r.data.documents.find((d) => d.key === key);
check('Applicant sees the re-upload reason', seen('panCard')?.status === 'resubmission_required' && seen('panCard').reason === 'Photo is blurred' && seen('panCard').canUpload, seen('panCard'));
check('...and the rejection reason', seen('rep0_id')?.status === 'rejected' && seen('rep0_id').reason === 'Passport has expired' && seen('rep0_id').canUpload, seen('rep0_id'));
check('...and the optional document that was asked for', seen('premisesRightToUse')?.canUpload === true, seen('premisesRightToUse'));
check('...not the optional one nobody asked for', !seen('rep0_authority'), 'hidden');
check('Verified document cannot be replaced', seen('gstCertificate')?.status === 'verified' && seen('gstCertificate').canUpload === false, seen('gstCertificate'));
check('No files or links are sent to the applicant', !/kyc-private|kyc-files|cloudinary/.test(JSON.stringify(r.body)), 'none');
r = await call(TOKEN, 'GET', '/vendor/auth/profile');
check('The token is not a vendor session', r.status === 401, r.status);

console.log('\n── Re-upload');
const upload = (key, { token = TOKEN, name = 'new.pdf', file = true } = {}) => {
    const form = new FormData();
    form.append('document', key);
    if (file) form.append('file', blob(), name);
    return call(null, 'POST', '/vendor/auth/application/upload', { form, headers: token ? { 'x-application-token': token } : {} });
};
let before = uploads.length;
r = await upload('panCard', { token: null });
check('No token -> 401, nothing stored', r.status === 401 && uploads.length === before && tmpCount() === tmpAtStart, r.msg);
r = await upload('panCard', { token: `${TOKEN}x` });
check('Tampered token -> 401', r.status === 401, r.msg);
const realNow = Date.now;
Date.now = () => realNow() + 31 * 60 * 1000;
r = await upload('panCard');
Date.now = realNow;
check('Token expires after 30 minutes', r.status === 401, r.msg);
r = await upload('gstCertificate');
check('Verified document -> 409, nothing stored', r.status === 409 && uploads.length === before && tmpCount() === tmpAtStart, r.msg);
r = await upload('moa');
check('Document nobody sent back -> 409', r.status === 409 && uploads.length === before, r.msg);
r = await upload('nope');
check('Made-up document -> 404', r.status === 404 && uploads.length === before, r.msg);
r = await upload('panCard', { name: 'virus.exe' });
check('Wrong file type -> 400', r.status === 400 && uploads.length === before, r.msg);
r = await upload('panCard', { file: false });
check('No file -> 400', r.status === 400, r.msg);

const oldPan = (await vendorNow()).kyc.panCard.url;
r = await upload('panCard', { name: 'clear-pan.pdf' });
check('Replacement is accepted', r.status === 200, r.msg);
check('...back to pending for the applicant', seen('panCard')?.status === 'pending' && !seen('panCard').canUpload && !seen('panCard').reason, seen('panCard'));
check('...stored privately in their own folder', uploads.at(-1).type === 'authenticated' && uploads.at(-1).id.startsWith(`vendors/kyc/${ID}/resubmitted/`), uploads.at(-1));
let now = await vendorNow();
check('...the new file is in place', now.kyc.panCard.url !== oldPan && now.kyc.panCard.name === 'clear-pan.pdf', now.kyc.panCard);
check('...the old one is kept with the reason it came back', now.kycReview.docs.panCard.history[0].url === oldPan && now.kycReview.docs.panCard.history[0].reason === 'Photo is blurred', now.kycReview.docs.panCard.history);
check('...no temp file left behind', tmpCount() === tmpAtStart, tmpCount());
await new Promise((x) => setTimeout(x, 300));
check('Admin was notified', Boolean(await M.Notification.findOne({ recipientType: 'admin', title: 'Vendor uploaded a new document' })), 'found');
r = await upload('panCard');
check('Uploading it twice -> 409 until the admin looks again', r.status === 409, r.msg);

console.log('\n── Admin looks again');
r = await call(TA, 'PATCH', `/admin/vendors/${ID}/kyc-review/panCard`, { json: { status: 'verified', version: 0 } });
check('Verify from a screen showing the OLD file -> 409', r.status === 409 && /replaced this document/.test(r.body.message), r.msg);
let d = await doc('panCard');
check('Admin sees version 1 and the previous file as a link', d.version === 1 && d.history.length === 1 && d.history[0].url.includes('/api/kyc-files/'), d);
r = await decide('panCard', 'verified');
check('Verify the new file', r.status === 200, r.msg);

console.log('\n── Upload racing a decision');
before = uploads.length;
const realUpload = cloudinary.uploader.upload;
cloudinary.uploader.upload = async (...args) => {
    await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { 'kycReview.docs.rep0_id.status': 'verified' } });
    return realUpload(...args);
};
const idBefore = (await vendorNow()).kyc.representatives[0].idProof.url;
r = await upload('rep0_id');
cloudinary.uploader.upload = realUpload;
now = await vendorNow();
check('Admin verifies while the upload is in flight -> upload refused', r.status === 409, r.msg);
check('...the verified file is untouched', now.kyc.representatives[0].idProof.url === idBefore, 'same');
check('...and the orphaned upload is deleted from storage', destroyed.includes(uploads.at(-1).id), destroyed);

console.log('\n── Bank proof stays in step with the payout account');
const proof = now.bankDetails.bankProofUrl;
await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { bankAccounts: [{ _id: new mongoose.Types.ObjectId(), accountNumber: '123456789012', ifscCode: 'HDFC0001234', isPreferred: true, proofUrl: proof }, { _id: new mongoose.Types.ObjectId(), accountNumber: '999999999999', ifscCode: 'HDFC0001234', proofUrl: 'kyc-private:raw::vendors/kyc/other/x.pdf' }] } });
await decide('bankProof', 'resubmission_required', { reason: 'Name not visible' });
r = await upload('bankProof', { name: 'statement.pdf' });
now = await vendorNow();
check('Bank proof replaced in bankDetails and in its account', r.status === 200 && now.bankDetails.bankProofUrl !== proof && now.bankAccounts[0].proofUrl === now.bankDetails.bankProofUrl && now.bankAccounts[0].proofName === 'statement.pdf', now.bankAccounts);
check('...the other account is not touched', now.bankAccounts[1].proofUrl === 'kyc-private:raw::vendors/kyc/other/x.pdf', now.bankAccounts[1].proofUrl);

console.log('\n── Nested slots');
await decide('addressProof_warehouse', 'resubmission_required', { reason: 'Wrong address' });
r = await upload('addressProof_warehouse', { name: 'godown.pdf' });
now = await vendorNow();
check('Warehouse proof replaced, address kept', r.status === 200 && now.kyc.otherAddresses[0].proof.name === 'godown.pdf' && now.kyc.otherAddresses[0].street === 'Plot 4', now.kyc.otherAddresses);
r = await upload('premisesRightToUse', { name: 'noc.pdf' });
now = await vendorNow();
check('A document that was never uploaded can be supplied', r.status === 200 && now.kyc.premises.rightToUse.name === 'noc.pdf', now.kyc.premises);
await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { 'kycReview.docs.rep0_id.status': 'rejected', 'kycReview.docs.rep0_id.reason': 'Passport has expired' } });
r = await upload('rep0_id', { name: 'new-passport.pdf' });
now = await vendorNow();
check('Representative ID replaced, their details kept', r.status === 200 && now.kyc.representatives[0].idProof.name === 'new-passport.pdf' && now.kyc.representatives[0].panNumber === 'ABCPR1234K', now.kyc.representatives[0].idProof);

console.log('\n── Final approval');
for (const x of (await review()).data.documents.filter((x) => x.file && x.status !== 'verified' && x.key !== 'moa')) await decide(x.key, 'verified');
r = await approve();
check('One document left unverified -> still blocked, and it is named', r.status === 400 && /MOA/.test(r.body.message) && !/AOA/.test(r.body.message), r.msg);
await decide('moa', 'verified');
await decide('rep0_authority', 'resubmission_required', { reason: 'Please add the board resolution' });
r = await approve();
check('An outstanding request for a missing document blocks too', r.status === 400 && /upload again: Proof of authority/.test(r.body.message), r.msg);
r = await decide('rep0_authority', 'pending');
check('The admin can withdraw the request', r.status === 200, r.msg);
r = await approve();
check('Everything verified -> approved', r.status === 200 && r.data.status === 'approved', r.msg);
check('Public/ordinary vendor queries do not load the review', (await M.Vendor.findById(ID).lean()).kycReview === undefined, 'hidden');

console.log('\n── After approval');
r = await decide('moa', 'rejected', { reason: 'late' });
check('PLE can still ask an approved vendor for a document again', r.status === 200, r.msg);
r = await upload('moa');
check('The old applicant token cannot upload any more', r.status === 409, r.msg);
r = await status({ email: EMAIL, password: PASSWORD });
check('Status page says approved and gives no token', r.status === 200 && r.data.applicationStatus === 'approved' && r.data.token === null && r.data.documents.length === 0, r.msg);

console.log('\n── Rejected application');
await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { status: 'rejected', verificationRemark: 'We do not sell in this category' } });
r = await status({ email: EMAIL, password: PASSWORD });
check('Status page shows the rejection remark, no token', r.status === 200 && r.data.remark === 'We do not sell in this category' && r.data.token === null, r.data);
r = await upload('moa');
check('...and nothing can be uploaded', r.status === 409, r.msg);

console.log('\n── A vendor from before this existed');
const bcrypt = reqB('bcryptjs');
const oldId = (await M.Vendor.collection.insertOne({
    name: 'Old', storeName: 'Old Store', email: 'old@example.com', password: bcrypt.hashSync(PASSWORD, 10), status: 'pending', verificationStatus: 'Pending', isVerified: true, businessType: 'MSME',
    gstCertificate: 'https://res.cloudinary.test/old-gst.pdf', registrationProofUrl: 'https://res.cloudinary.test/old-reg.pdf', bankDetails: { bankProofUrl: 'https://res.cloudinary.test/old-cheque.pdf' },
})).insertedId;
r = await review(String(oldId));
check('Old application lists its three documents', r.status === 200 && JSON.stringify(r.data.documents.map((x) => x.key).sort()) === JSON.stringify(['bankProof', 'gstCertificate', 'registrationProof']), r.data?.documents?.map((x) => x.key));
const oldRef = r.data.referenceNumber;
check('...gets a reference number on first open', /^PLE-VR-/.test(oldRef || ''), oldRef);
check('...which stays the same', (await review(String(oldId))).data.referenceNumber === oldRef, oldRef);
r = await decide('gstCertificate', 'resubmission_required', { reason: 'Expired' }, String(oldId));
r = await status({ email: 'old@example.com', password: PASSWORD });
TOKEN = r.data?.token;
r = await upload('gstCertificate');
check('...and can replace a document', r.status === 200, r.msg);
for (const k of ['gstCertificate', 'registrationProof', 'bankProof']) await decide(k, 'verified', {}, String(oldId));
r = await approve(String(oldId));
check('...and is approved once all three are verified', r.status === 200, r.msg);

console.log('\n── Brute force');
await M.Vendor.collection.insertOne({ name: 'L', storeName: 'L', email: 'lock@example.com', password: bcrypt.hashSync(PASSWORD, 10), status: 'pending' });
for (let i = 0; i < 5; i += 1) await status({ email: 'lock@example.com', password: 'nope' });
r = await status({ email: 'lock@example.com', password: PASSWORD });
check('Five wrong passwords lock the status page like the login', r.status === 401 && /locked/i.test(r.body.message), r.msg);

check('svc exports what the controllers use', typeof svc.decideDocument === 'function', 'ok');
console.log(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
