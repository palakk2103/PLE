// Usage (from /backend): node tests/vendorKycLockE2E.mjs
// End-to-end for locked registration documents: add-only uploads, admin sending one back, the Aadhaar card,
// and the gate that keeps a vendor with documents still to upload on their Documents page.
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
process.env.MONGO_URI = mem.getUri('ple_vendor_kyc_lock');
delete process.env.VENDOR_KYC_GATE; // this test is about the gate
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
const uploads = [];
const destroyed = [];
let failUploads = false;
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    if (failUploads) throw new Error('stubbed cloudinary outage');
    n += 1;
    const id = `${opts.folder}/file${n}`;
    uploads.push({ folder: opts.folder, id });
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

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const call = async (token, method, p, { json, form } = {}) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form || (json ? JSON.stringify(json) : undefined),
    });
    let body = null;
    try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data };
};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const form = (fields = {}, name = 'doc.pdf') => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    f.append('file', new Blob([PDF], { type: 'application/pdf' }), name);
    return f;
};
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Admin', email: 'admin@example.com', password: pw, role: 'admin', isActive: true, status: 'active' });
const TA = signAccessToken({ id: String(ADMIN), role: 'admin' });
const base = (n) => ({ name: n, storeName: `${n} Store`, email: `${n.toLowerCase()}@example.com`, password: pw, status: 'approved', isVerified: true, isActive: true, verificationStatus: 'Approved' });
const oid = () => new mongoose.Types.ObjectId();
// Private files are only linked back to their owner, so the reference carries the vendor's id
const refOf = (id, n) => `kyc-private:raw::vendors/kyc/${id}/${n}`;

// A vendor who registered on the older form: no GST certificate or registration proof on file
const OLD = await ins(M.Vendor, { ...base('Olga'), businessType: 'Proprietorship' });
// A vendor with the full KYC except the Aadhaar card, which registration did not ask for before
const MID_ID = oid();
const link = (id, n) => ({ url: refOf(id, n), name: `${n}.pdf` });
const MID = await ins(M.Vendor, {
    _id: MID_ID, ...base('Mira'), businessType: 'Proprietorship', gstCertificate: refOf(MID_ID, 'g'), registrationProofUrl: refOf(MID_ID, 'r'),
    kyc: { version: 2, panCard: link(MID_ID, 'pan'), premises: { type: 'rented', addressProof: link(MID_ID, 'addr') },
        representatives: [{ name: 'Mira Rao', designation: 'Proprietor', panCard: link(MID_ID, 'rpan'), idProof: link(MID_ID, 'rid') }] },
});
// A vendor with everything
const FULL_ID = oid();
const FULL = await ins(M.Vendor, {
    _id: FULL_ID, ...base('Fay'), businessType: 'Proprietorship', gstCertificate: refOf(FULL_ID, 'g'), registrationProofUrl: refOf(FULL_ID, 'r'),
    kyc: { version: 2, panCard: link(FULL_ID, 'pan'), premises: { type: 'rented', addressProof: link(FULL_ID, 'addr') },
        representatives: [{ name: 'Fay Rao', designation: 'Proprietor', aadhaarLast4: '4321', panCard: link(FULL_ID, 'rpan'), idProof: link(FULL_ID, 'rid'), aadhaarCard: link(FULL_ID, 'raad') }] },
});
const T = (id) => signAccessToken({ id: String(id), role: 'vendor' });
const [TOLD, TMID, TFULL] = [T(OLD), T(MID), T(FULL)];
const vendorNow = (id) => M.Vendor.findById(id).select('+kyc +kycReview').lean();
console.log('In-memory DB ready.\n');

console.log('── The gate');
let r = await call(TFULL, 'GET', '/vendor/documents');
check('A vendor with every document works as before', r.status === 200, r.status);
r = await call(TOLD, 'GET', '/vendor/documents');
check('A vendor with documents missing is stopped (403 KYC_REQUIRED)', r.status === 403 && r.body?.data?.code === 'KYC_REQUIRED', `${r.status} ${r.body?.message}`);
const missingOld = (r.body?.data?.missing || []).map((m) => m.key);
check('...and told which: GST certificate, registration proof', missingOld.includes('gstCertificate') && missingOld.includes('registrationProof'), missingOld);
r = await call(TMID, 'GET', '/vendor/documents');
check('A vendor without the Aadhaar card is stopped too', r.status === 403 && (r.body?.data?.missing || []).some((m) => m.key === 'rep0_aadhaar'), `${r.status} ${JSON.stringify(r.body?.data?.missing?.map((m) => m.key))}`);
r = await call(TOLD, 'GET', '/vendor/auth/profile');
check('The profile stays open', r.status === 200, r.status);
r = await call(TOLD, 'GET', '/vendor/registration-documents');
check('The documents list stays open', r.status === 200 && Array.isArray(r.data), r.status);
r = await call(TOLD, 'GET', '/vendor/orders');
check('Orders are closed', r.status === 403, r.status);
r = await call(TOLD, 'GET', '/vendor/products');
check('Products are closed', r.status === 403, r.status);

console.log('\n── The documents list');
const gst = r2 => r2.data?.find((d) => d.key === 'gstCertificate');
r = await call(TOLD, 'GET', '/vendor/registration-documents');
check('Empty required slot: missing, can be uploaded', gst(r)?.status === 'missing' && gst(r).canUpload === true && gst(r).required === true, JSON.stringify(gst(r)));
r = await call(TFULL, 'GET', '/vendor/registration-documents');
check('Submitted document: shown, locked', gst(r)?.file?.url && gst(r).canUpload === false, JSON.stringify(gst(r)));
const keysFull = r.data.map((d) => d.key);
check('All KYC documents are listed (PAN, address, representative PAN / ID / Aadhaar)', ['panCard', 'addressProof', 'rep0_pan', 'rep0_id', 'rep0_aadhaar'].every((k) => keysFull.includes(k)), keysFull);
check('Locked documents link through the private-file route', r.data.filter((d) => d.file).every((d) => d.file.url.includes('/api/kyc-files/')) && !JSON.stringify(r.body).includes('kyc-private:'), 'links');

console.log('\n── Adding a missing document');
const n0 = uploads.length;
r = await call(TOLD, 'POST', '/vendor/registration-documents/gstCertificate', { form: form() });
check('Upload into an empty slot works', r.status === 200 && uploads.length === n0 + 1 && uploads.at(-1).id.includes(`vendors/kyc/${OLD}/`), `${r.status} ${r.body?.message}`);
check('...and is then pending review', gst(r)?.status === 'pending' && gst(r).canUpload === false, JSON.stringify(gst(r)));
r = await call(TOLD, 'POST', '/vendor/registration-documents/gstCertificate', { form: form() });
check('A second upload to the same slot is refused (409)', r.status === 409 && /cannot be changed/.test(r.body?.message || ''), `${r.status} ${r.body?.message}`);
r = await call(TFULL, 'POST', '/vendor/business-profile/upload-gst', { form: form() });
check('The old Business Profile route is locked the same way (409)', r.status === 409, r.status);
r = await call(TOLD, 'POST', '/vendor/registration-documents/nonsense', { form: form() });
check('An unknown document is refused (404)', r.status === 404, r.status);
r = await call(TOLD, 'POST', '/vendor/registration-documents/bankProof', { form: form() });
check('Bank proof is not handled here (400)', r.status === 400, r.status);
r = await call(TOLD, 'POST', '/vendor/registration-documents/registrationProof', { form: form() });
check('Second missing document: registration proof', r.status === 200, `${r.status} ${r.body?.message}`);
r = await call(TOLD, 'GET', '/vendor/orders');
check('Once everything is in, the vendor is let through', r.status !== 403, r.status);
const o = await vendorNow(OLD);
check('Uploaded documents are saved on the vendor', o.gstCertificate?.startsWith('kyc-private:') && o.kycReview.docs.gstCertificate.version === 1, o.gstCertificate);

console.log('\n── Admin sends a document back');
let docv = (await call(TA, 'GET', `/admin/vendors/${OLD}/kyc-review`)).data.documents.find((d) => d.key === 'gstCertificate');
r = await call(TA, 'PATCH', `/admin/vendors/${OLD}/kyc-review/gstCertificate`, { json: { status: 'resubmission_required', reason: 'Blurry copy', version: docv.version } });
check('Admin can ask an approved vendor for a document again', r.status === 200, `${r.status} ${r.body?.message}`);
r = await call(TOLD, 'GET', '/vendor/registration-documents');
check('The vendor sees why and can upload that one only', gst(r)?.canUpload === true && gst(r).reason === 'Blurry copy' && r.data.filter((d) => d.canUpload && d.file).length === 1, JSON.stringify(gst(r)));
r = await call(TOLD, 'GET', '/vendor/orders');
check('...and is stopped until they do', r.status === 403, r.status);
r = await call(TOLD, 'POST', '/vendor/registration-documents/gstCertificate', { form: form() });
check('Re-upload works', r.status === 200 && gst(r)?.status === 'pending' && gst(r).canUpload === false, `${r.status} ${r.body?.message}`);
const o2 = await vendorNow(OLD);
check('The earlier file is kept in the history, version goes up', o2.kycReview.docs.gstCertificate.version === 2 && o2.kycReview.docs.gstCertificate.history.length === 1, JSON.stringify(o2.kycReview.docs.gstCertificate.history?.length));
r = await call(TOLD, 'GET', '/vendor/orders');
check('Let through again', r.status !== 403, r.status);

console.log('\n── Aadhaar card');
r = await call(TMID, 'POST', '/vendor/registration-documents/rep0_aadhaar', { form: form() });
check('Without the last 4 digits (400)', r.status === 400 && /last 4 digits/.test(r.body?.message || ''), `${r.status} ${r.body?.message}`);
r = await call(TMID, 'POST', '/vendor/registration-documents/rep0_aadhaar', { form: form({ aadhaarLast4: '123456789012' }) });
check('A full Aadhaar number is refused (400)', r.status === 400, `${r.status} ${r.body?.message}`);
check('...and nothing is stored', !(await vendorNow(MID)).kyc.representatives[0].aadhaarCard, 'none');
r = await call(TMID, 'POST', '/vendor/registration-documents/rep0_aadhaar', { form: form({ aadhaarLast4: '9876' }) });
const m = await vendorNow(MID);
check('With 4 digits it is accepted', r.status === 200 && m.kyc.representatives[0].aadhaarLast4 === '9876' && m.kyc.representatives[0].aadhaarCard.url.startsWith('kyc-private:'), `${r.status} ${r.body?.message}`);
check('Only the last 4 digits are kept', !JSON.stringify(m.kyc).match(/\d{12}/), 'ok');
r = await call(TMID, 'GET', '/vendor/orders');
check('The vendor is let through', r.status !== 403, r.status);

console.log('\n── Nothing is wiped');
r = await call(TFULL, 'PUT', '/vendor/business-profile', { json: { gstRegistered: false, businessName: 'Fay Co', ownerName: 'Fay Rao', businessType: 'Proprietorship' } });
check('Saving the profile as non-GST succeeds', r.status === 200, `${r.status} ${r.body?.message}`);
check('...and keeps the uploaded certificates', (await vendorNow(FULL)).gstCertificate === refOf(FULL_ID, 'g'), 'kept');
r = await call(TFULL, 'PUT', '/vendor/business-profile', { json: { gstRegistered: false, businessName: 'Fay Co', ownerName: 'Fay Rao', businessType: 'Startup' } });
check('A retired business type cannot be chosen (400)', r.status === 400, `${r.status} ${r.body?.message}`);
await M.Vendor.updateOne({ _id: FULL }, { $set: { businessType: 'MSME' } });
r = await call(TFULL, 'PUT', '/vendor/business-profile', { json: { gstRegistered: false, businessName: 'Fay Co', ownerName: 'Fay Rao', businessType: 'MSME' } });
check('A vendor who already has a retired type can keep it', r.status === 200, `${r.status} ${r.body?.message}`);

console.log('\n── Switch');
process.env.VENDOR_KYC_GATE = 'off';
const OLD2 = await ins(M.Vendor, { ...base('Otto'), businessType: 'Proprietorship' });
r = await call(T(OLD2), 'GET', '/vendor/documents');
check('VENDOR_KYC_GATE=off lets everyone through', r.status === 200, r.status);
delete process.env.VENDOR_KYC_GATE;

console.log(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
await mongoose.disconnect();
server.close();
process.exit(fail ? 1 : 0);
