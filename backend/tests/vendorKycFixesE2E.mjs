// Usage (from /backend): node tests/vendorKycFixesE2E.mjs
// End-to-end for the vendor KYC fixes: private storage + short-lived links for KYC files, bank number
// masking for the `admin` role, and the checks before a vendor can be approved.
// In-memory MongoDB; Cloudinary is stubbed. Never touches Atlas / email.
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
process.env.MONGO_URI = mem.getUri('ple_vendor_kyc');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', VENDOR_KYC_GATE: 'off' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');

// Fake Cloudinary: uploads are kept in memory and served back by a local "download" server
const stored = new Map();
const uploads = [];
let n = 0;
const fs = reqB('fs');
cloudinary.uploader.upload = async (filePath, opts) => {
    n += 1;
    const raw = opts.resource_type === 'raw';
    const id = `${opts.folder}/${raw ? opts.public_id : `img${n}`}`;
    stored.set(id, fs.readFileSync(filePath));
    uploads.push({ id, type: opts.type });
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: raw ? 'raw' : 'image', format: raw ? undefined : 'png' };
};
const cdn = http.createServer((req, res) => {
    const body = stored.get(new URL(req.url, 'http://x').searchParams.get('id'));
    res.writeHead(body ? 200 : 404);
    res.end(body);
});
await new Promise((r) => cdn.listen(0, '127.0.0.1', r));
cloudinary.utils.private_download_url = (id) => `http://127.0.0.1:${cdn.address().port}/?id=${encodeURIComponent(id)}`;

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor', 'VendorDocument']) M[x] = (await imp(`models/${x}.model.js`)).default;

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
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const blob = (bytes, type) => new Blob([bytes], { type });
const open = async (link, query = '') => {
    const res = await fetch(link + query);
    return { status: res.status, type: res.headers.get('content-type'), disp: res.headers.get('content-disposition'), bytes: Buffer.from(await res.arrayBuffer()) };
};
const isLink = (v) => typeof v === 'string' && v.includes('/api/kyc-files/');

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const admin = async (role) => signAccessToken({ id: String(await ins(M.Admin, { name: role, email: `${role}@example.com`, password: pw, role, isActive: true, status: 'active' })), role });
const TA = await admin('admin');
const TS = await admin('superadmin');
const TAcc = await admin('account_team');
console.log('In-memory DB ready.\n');

// ── 1. Registration stores every KYC file privately
const f = new FormData();
for (const [k, v] of Object.entries({
    name: 'Kyc Vendor', email: 'kyc@example.com', password: 'secret123', phone: '9876543210', storeName: 'Kyc Store',
    businessType: 'Proprietorship', businessName: 'Kyc Pvt Ltd',
    kycVersion: '2', businessAddress: '12 MG Road', city: 'Pune', state: 'Maharashtra', pincode: '411001', premisesType: 'rented',
    representatives: JSON.stringify([{ name: 'Kyc Owner', designation: 'Proprietor', email: 'owner@example.com', phone: '9876543210', panNumber: 'ABCPK1234L', idProofType: 'Passport', aadhaarLast4: '1234' }]),
    declareAccurate: 'true', declareAuthentic: 'true', acceptPolicies: 'true', gstNumber: '27ABCDE1234F1Z5', panNumber: 'ABCDE1234F',
    bankAccountName: 'Kyc Pvt Ltd', bankAccountNumber: '123456789012', bankName: 'HDFC', bankIfscCode: 'HDFC0001234',
    bankAccountType: 'Current', bankProofType: 'cancelled_cheque',
    address: JSON.stringify({ street: '12 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India' }),
})) f.append(k, v);
f.append('gstCertificate', blob(PDF, 'application/pdf'), 'gst.pdf');
f.append('bankProof', blob(PNG, 'image/png'), 'cheque.png');
for (const name of ['registrationProof', 'panCard', 'addressProof', 'rep0_pan', 'rep0_id', 'rep0_aadhaar']) f.append(name, blob(PDF, 'application/pdf'), `${name}.pdf`);
const reg = await call(null, 'POST', '/vendor/auth/register', { form: f });
check('Registration succeeds', reg.status === 201, `${reg.status} ${reg.body?.message}`);
let v = await M.Vendor.findOne({ email: 'kyc@example.com' }).lean();
const VID = String(v._id);
check('All 8 files were uploaded as authenticated (private)', uploads.length === 8 && uploads.every((u) => u.type === 'authenticated'), uploads);
check("All 8 are in this vendor's own folder", uploads.every((u) => u.id.startsWith(`vendors/kyc/${VID}/`)), VID);
check('Database holds references, not public URLs', [v.gstCertificate, v.registrationProofUrl, v.bankDetails.bankProofUrl].every((x) => x.startsWith('kyc-private:')), v.gstCertificate);

// ── 2. Approval checks
let r = await call(TS, 'PATCH', `/admin/vendors/${VID}/status`, { json: { status: 'approved' } });
check('Approve with unverified email -> 400', r.status === 400 && /verified their email/.test(r.body?.message), `${r.status} ${r.body?.message}`);
r = await call(TS, 'PATCH', `/admin/vendors/${VID}/verify-business`);
check('verify-business with unverified email -> 400', r.status === 400, `${r.status} ${r.body?.message}`);
check('Vendor is still pending', (await M.Vendor.findById(VID).lean()).status === 'pending', 'pending');

const bare = await ins(M.Vendor, { name: 'Bare', storeName: 'Bare Store', email: 'bare@example.com', password: pw, status: 'pending', verificationStatus: 'Pending', isVerified: true });
r = await call(TA, 'PATCH', `/admin/vendors/${bare}/status`, { json: { status: 'approved' } });
check('Approve with no documents -> 400, names all three', r.status === 400 && /GST certificate/.test(r.body?.message) && /bank proof/.test(r.body?.message) && /registration proof/.test(r.body?.message), `${r.status} ${r.body?.message}`);
r = await call(TA, 'PATCH', `/admin/vendors/${bare}/status`, { json: { status: 'rejected', reason: 'incomplete' } });
check('Rejecting is not blocked', r.status === 200, r.status);
r = await call(TA, 'PATCH', `/admin/vendors/${bare}/status`, { json: { status: 'approved' } });
check('Rejected -> approved is checked too', r.status === 400, r.status);
const susp = await ins(M.Vendor, { name: 'Old', storeName: 'Old Store', email: 'old@example.com', password: pw, status: 'suspended', isVerified: true });
r = await call(TA, 'PATCH', `/admin/vendors/${susp}/status`, { json: { status: 'approved' } });
check('Lifting a suspension on an older vendor still works', r.status === 200, `${r.status} ${r.body?.message}`);

await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { isVerified: true } });

// ── 3. Admin opens the documents
r = await call(TA, 'GET', `/admin/vendors/${VID}`);
const links = { gst: r.data?.gstCertificate, coi: r.data?.registrationProofUrl, cheque: r.data?.bankDetails?.bankProofUrl };
check('Admin gets links for GST, COI and cheque', Object.values(links).every(isLink), links);
check('No raw reference reaches the client', !JSON.stringify(r.body).includes('kyc-private:'), 'ok');
check('PDF link ends in .pdf, image link in .png', /\.pdf$/.test(links.gst) && /\.png$/.test(links.cheque), [links.gst, links.cheque]);
let file = await open(links.gst);
check('GST link opens the actual PDF inline', file.status === 200 && file.type === 'application/pdf' && file.disp.startsWith('inline') && file.bytes.equals(PDF), `${file.status} ${file.type}`);
file = await open(links.cheque);
check('Cheque link opens the actual image', file.status === 200 && file.type === 'image/png' && file.bytes.equals(PNG), `${file.status} ${file.type}`);
file = await open(links.gst, '?download=1');
check('?download=1 downloads it', file.status === 200 && file.disp.startsWith('attachment'), file.disp);
file = await open(links.gst.replace(/kyc-files\/(.)/, (m, c) => `kyc-files/${c === 'A' ? 'B' : 'A'}`));
check('A tampered link is refused', file.status === 403, file.status);
const realNow = Date.now;
Date.now = () => realNow() + 2 * 60 * 60 * 1000;
file = await open(links.gst);
Date.now = realNow;
check('The same link is refused after it expires', file.status === 403, file.status);

// ── 4. Bank account number by role
const num = async (token, p, pick) => pick((await call(token, 'GET', p)).data);
const fromList = (d) => d.vendors.find((x) => x.id === VID).bankDetails.accountNumber;
check('admin: detail is masked', r.data.bankDetails.accountNumber === 'XXXXXXXX9012', r.data.bankDetails.accountNumber);
let got = await num(TA, '/admin/vendors?limit=50', fromList);
check('admin: list is masked', got === 'XXXXXXXX9012', got);
got = await num(TS, `/admin/vendors/${VID}`, (d) => d.bankDetails.accountNumber);
check('superadmin: full number', got === '123456789012', got);
got = await num(TAcc, `/admin/vendors/${VID}`, (d) => d.bankDetails.accountNumber);
check('account_team: full number', got === '123456789012', got);
await M.Vendor.collection.updateOne({ _id: v._id }, { $set: { bankAccounts: [{ _id: new mongoose.Types.ObjectId(), accountNumber: '123456789012', ifscCode: 'HDFC0001234', isPreferred: true }] } });
let body = JSON.stringify((await call(TA, 'GET', `/admin/vendors/${VID}`)).body);
check('admin: full number is nowhere in the detail response (bankAccounts too)', !body.includes('123456789012'), 'ok');
const verifyAllDocuments = async (token, vendorId) => {
    const review = await call(token, 'GET', `/admin/vendors/${vendorId}/kyc-review`);
    for (const doc of review.data.documents.filter((d) => d.file)) {
        await call(token, 'PATCH', `/admin/vendors/${vendorId}/kyc-review/${doc.key}`, { json: { status: 'verified', version: doc.version } });
    }
};
await verifyAllDocuments(TA, VID);
r = await call(TA, 'PATCH', `/admin/vendors/${VID}/status`, { json: { status: 'approved' } });
check('Complete + verified vendor is approved', r.status === 200 && r.data?.status === 'approved', `${r.status} ${r.body?.message}`);
check('admin: approve response is masked too', !JSON.stringify(r.body).includes('123456789012'), 'ok');
r = await call(TA, 'GET', '/admin/ple-shop/my-shops');
check('admin: PLE shop list carries no bank details', r.status === 200 && !JSON.stringify(r.body).includes('123456789012'), r.status);

// ── 5. The vendor's own uploads
const TV = signAccessToken({ id: VID, role: 'vendor' });
const otherId = await ins(M.Vendor, { name: 'Other', storeName: 'Other Store', email: 'other@example.com', password: pw, status: 'approved', isVerified: true });
const TO = signAccessToken({ id: String(otherId), role: 'vendor' });

r = await call(TV, 'GET', '/vendor/business-profile');
check('Vendor sees working links to their own documents', isLink(r.data?.gstCertificate) && (await open(r.data.gstCertificate)).status === 200, r.data?.gstCertificate);

for (const [route, field] of [['upload-gst', 'gstCertificate'], ['upload-msme', 'msmeCertificate'], ['upload-identity', 'identityProof'], ['upload-registration', 'registrationProofUrl'], ['upload-partnership', 'partnershipAgreementUrl'], ['upload-business-letter', 'businessLetterUrl']]) {
    const up = new FormData();
    up.append('file', blob(PDF, 'application/pdf'), 'doc.pdf');
    r = await call(TV, 'POST', `/vendor/business-profile/${route}`, { form: up });
    const saved = (await M.Vendor.findById(VID).lean())[field];
    // Documents submitted at registration are final; only an empty slot takes a file
    if (['gstCertificate', 'registrationProofUrl'].includes(field)) {
        check(`${route}: already submitted at registration, so it is refused (409) and nothing is uploaded`, r.status === 409 && saved.startsWith('kyc-private:'), `${r.status} ${r.body?.message}`);
        continue;
    }
    check(`${route}: empty slot takes the file, stored privately, link returned`, r.status === 200 && uploads.at(-1).type === 'authenticated' && saved.startsWith('kyc-private:') && isLink(r.data?.[field]), `${r.status} ${r.body?.message}`);
}

let up = new FormData();
up.append('category', 'LOA');
up.append('file', blob(PDF, 'application/pdf'), 'loa.pdf');
r = await call(TV, 'POST', '/vendor/documents', { form: up });
check('Documents page (LOA): stored privately, link returned', r.status === 201 && uploads.at(-1).type === 'authenticated' && isLink(r.data?.fileUrl), `${r.status} ${r.body?.message}`);
r = await call(TA, 'GET', `/admin/vendors/${VID}/documents`);
check('Admin can open the LOA', isLink(r.data?.[0]?.fileUrl) && (await open(r.data[0].fileUrl)).status === 200, r.data?.[0]?.fileUrl);

// ── 6. B2B application: the client sends the link back on submit
up = new FormData();
up.append('file', blob(PDF, 'application/pdf'), 'b2b.pdf');
r = await call(TV, 'POST', '/vendor/b2b-application/upload-document', { form: up });
const b2bLink = r.data?.fileUrl;
check('B2B certificate: stored privately, link returned', r.status === 200 && uploads.at(-1).type === 'authenticated' && isLink(b2bLink), `${r.status} ${r.body?.message}`);
const application = { gstStatus: 'gst_registered', gstNumber: '27ABCDE1234F1Z5', legalName: 'Kyc Pvt Ltd', panNumber: 'ABCDE1234F' };
r = await call(TO, 'POST', '/vendor/b2b-application', { json: { ...application, gstCertificate: b2bLink } });
check("Another vendor cannot attach this vendor's file to their application", r.status === 400, `${r.status} ${r.body?.message}`);
r = await call(TO, 'POST', '/vendor/b2b-application', { json: { ...application, gstCertificate: (await M.Vendor.findById(VID).lean()).gstCertificate } });
check('...nor by sending the raw reference', r.status === 400, `${r.status} ${r.body?.message}`);
r = await call(TV, 'POST', '/vendor/b2b-application', { json: { ...application, gstCertificate: b2bLink } });
v = await M.Vendor.findById(VID).lean();
check('Submitting with the link stores the reference, not the expiring link', r.status === 200 && v.b2bSellingGstCertificate.startsWith('kyc-private:'), `${r.status} ${v.b2bSellingGstCertificate}`);
r = await call(TA, 'GET', `/admin/vendors/b2b-applications/${VID}`);
check('Admin can open the B2B certificate', isLink(r.data?.b2bSellingGstCertificate) && (await open(r.data.b2bSellingGstCertificate)).status === 200, r.status);

// ── 7. Files uploaded before this change keep working
const legacyUrl = 'https://res.cloudinary.com/demo/image/upload/v1/old-gst.pdf';
await M.Vendor.collection.updateOne({ _id: otherId }, { $set: { gstCertificate: legacyUrl } });
r = await call(TA, 'GET', `/admin/vendors/${otherId}`);
check('An old public URL is returned unchanged', r.data?.gstCertificate === legacyUrl, r.data?.gstCertificate);

// ── 8. Public seller API shows none of it
r = await call(null, 'GET', `/vendors/${VID}`);
body = JSON.stringify(r.body);
check('Public seller page has no KYC links or references', r.status === 200 && !body.includes('kyc-'), r.status);

console.log(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
await mongoose.disconnect();
server.close();
cdn.close();
await mem.stop();
process.exit(fail ? 1 : 0);
