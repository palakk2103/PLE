// Usage (from /backend): node tests/vendorAgreementE2E.mjs
// End-to-end for signing the PLE Vendor Agreement: admin publishes it, an applicant signs online
// (emailed code) or uploads a signed copy, admin reviews it, approval waits for it.
// In-memory MongoDB; Cloudinary is stubbed. Never touches Atlas / email.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_vendor_agreement');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

let lastCode = null;
const realLog = console.log;
console.log = (...args) => {
    const m = /vendor agreement signing for \S+: (\d{6})/.exec(String(args[0]));
    if (m) lastCode = m[1];
    realLog(...args);
};

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
const uploads = [];
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/f${uploads.length}`;
    uploads.push({ id, type: opts.type, bytes: fs.readFileSync(filePath) });
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};
cloudinary.uploader.destroy = async () => ({ result: 'ok' });

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor', 'VendorAgreement', 'Notification']) M[x] = (await imp(`models/${x}.model.js`)).default;
await M.VendorAgreement.init();

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    realLog(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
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
const blob = (bytes = PDF) => new Blob([bytes], { type: 'application/pdf' });
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const tmpCount = () => fs.readdirSync(TMP).length;
const tmpAtStart = tmpCount();

const admin = async (role) => {
    const id = (await M.Admin.collection.insertOne({ name: role, email: `${role}@example.com`, password: 'x', role, isActive: true, status: 'active' })).insertedId;
    return signAccessToken({ id: String(id), role });
};
const TA = await admin('admin');
const TAcc = await admin('account_team');

const bcrypt = reqB('bcryptjs');
const PASSWORD = 'secret123';
const file = (name) => ({ url: `kyc-private:raw::vendors/kyc/x/${name}.pdf`, name: `${name}.pdf` });
const makeVendor = async (email, { old = false } = {}) => {
    const doc = {
        name: 'Applicant', storeName: 'Applicant Store', businessName: 'Applicant Pvt Ltd', gstNumber: '27ABCDE1234F1Z5',
        email, password: bcrypt.hashSync(PASSWORD, 10), status: 'pending', verificationStatus: 'Pending', isVerified: true,
        businessType: 'Proprietorship', gstCertificate: file('gst').url, registrationProofUrl: file('reg').url, bankDetails: { bankProofUrl: file('cheque').url },
    };
    if (!old) doc.kyc = {
        version: 2, panCard: file('pan'), premises: { type: 'rented', addressProof: file('addr') }, otherAddresses: [],
        representatives: [{ name: 'Asha Rao', designation: 'Proprietor', idProofType: 'Passport', panCard: file('rpan'), idProof: file('rid'), aadhaarLast4: '1234', aadhaarCard: file('raad') }],
    };
    return String((await M.Vendor.collection.insertOne(doc)).insertedId);
};
const status = (email) => call(null, 'POST', '/vendor/auth/application/status', { json: { email, password: PASSWORD } });
const review = (id) => call(TA, 'GET', `/admin/vendors/${id}/kyc-review`);
const doc = async (id, key) => (await review(id)).data.documents.find((d) => d.key === key);
const decide = async (id, key, st, extra = {}) => call(TA, 'PATCH', `/admin/vendors/${id}/kyc-review/${key}`, { json: { status: st, version: (await doc(id, key))?.version ?? 0, ...extra } });
const verifyAll = async (id) => {
    for (const d of (await review(id)).data.documents.filter((x) => x.file && x.status !== 'verified')) await decide(id, d.key, 'verified');
};
const approve = (id) => call(TA, 'PATCH', `/admin/vendors/${id}/status`, { json: { status: 'approved' } });
const publish = (title, bytes = PDF, token = TA) => {
    const form = new FormData();
    if (title !== null) form.append('title', title);
    if (bytes) form.append('file', blob(bytes), 'agreement.pdf');
    return call(token, 'POST', '/admin/vendor-agreement', { form });
};

realLog('── Before anything is published');
let ID = await makeVendor('before@example.com');
let r = await status('before@example.com');
check('Applicant is not asked to sign', r.status === 200 && r.data.agreement === null, r.data?.agreement);
check('Admin review has no agreement row', !(await doc(ID, 'vendorAgreement')), 'none');
await verifyAll(ID);
r = await approve(ID);
check('Approval works as before', r.status === 200, r.msg);

realLog('\n── Publishing');
r = await publish('PLE Vendor Agreement', PDF, TAcc);
check('account_team cannot publish', r.status === 403, r.msg);
r = await publish('PLE Vendor Agreement', PDF, null);
check('Nobody can publish without logging in', r.status === 401, r.status);
r = await publish('   ');
check('A title is required', r.status === 400 && /title/.test(r.body.message), r.msg);
r = await publish('PLE Vendor Agreement', null);
check('A file is required', r.status === 400 && /PDF/.test(r.body.message), r.msg);
r = await publish('PLE Vendor Agreement', Buffer.from('this is not a pdf'));
check('A file that is not really a PDF is refused', r.status === 400 && /not a PDF/.test(r.body.message), r.msg);
check('...no version was created and no temp file left', (await M.VendorAgreement.countDocuments()) === 0 && tmpCount() === tmpAtStart, tmpCount());
r = await publish('PLE Vendor Agreement');
check('Admin publishes version 1', r.status === 201 && r.data.length === 1 && r.data[0].version === 1 && r.data[0].active, r.msg);
check('...stored privately, shown to the admin as a link', uploads.at(-1).type === 'authenticated' && r.data[0].file.includes('/api/kyc-files/'), r.data?.[0]?.file);
const V1 = r.data[0].id;
const stored = await M.VendorAgreement.findById(V1).lean();
check('...with the SHA-256 of the file', stored.sha256 === crypto.createHash('sha256').update(PDF).digest('hex'), stored.sha256);

realLog('\n── What the applicant sees');
ID = await makeVendor('online@example.com');
r = await status('online@example.com');
let TOKEN = r.data.token;
check('Asked to sign version 1', r.data.agreement?.status === 'not_signed' && r.data.agreement.canSign && r.data.agreement.version === 1, r.data.agreement);
check('With a link to read it', r.data.agreement.url.includes('/api/kyc-files/'), r.data.agreement.url);
check('And the representatives who can sign', JSON.stringify(r.data.agreement.signers) === JSON.stringify([{ name: 'Asha Rao', designation: 'Proprietor' }]), r.data.agreement.signers);
check('The agreement is not mixed into the document list', !r.data.documents.some((d) => d.key === 'vendorAgreement'), 'separate');

realLog('\n── Approval waits for the signature');
await verifyAll(ID);
r = await approve(ID);
check('All documents verified but unsigned -> cannot approve', r.status === 400 && /not signed the PLE Vendor Agreement/.test(r.body.message), r.msg);
r = await call(TA, 'PATCH', `/admin/vendors/${ID}/verify-business`);
check('Same through Verify Business', r.status === 400 && /not signed/.test(r.body.message), r.msg);
check('Admin review shows the agreement as not uploaded', (await doc(ID, 'vendorAgreement'))?.file === null, 'no file');

realLog('\n── Signing online');
const code = (body, token = TOKEN) => call(null, 'POST', '/vendor/auth/application/agreement/code', { json: body, headers: token ? { 'x-application-token': token } : {} });
const good = { agreementId: V1, signerName: 'Asha Rao', signature: 'Asha Rao', agree: true };
const sign = (over = {}, token = TOKEN) => call(null, 'POST', '/vendor/auth/application/agreement/sign', { json: { ...good, otp: lastCode || '000000', ...over }, headers: token ? { 'x-application-token': token } : {} });
const signedUrl = async () => (await M.Vendor.findById(ID).select('+vendorAgreement').lean()).vendorAgreement?.file?.url;
r = await code({ agreementId: V1 }, null);
check('No code without the applicant token', r.status === 401, r.msg);
r = await sign();
check('Cannot sign without asking for a code first', r.status === 400 && /expired|new code/.test(r.body.message), r.msg);
r = await code({ agreementId: V1 });
check('Code is sent', r.status === 200 && /^\d{6}$/.test(lastCode || ''), r.msg);
check('The code is not stored in readable form', !JSON.stringify((await M.Vendor.findById(ID).select('+agreementOtp').lean()).agreementOtp).includes(lastCode), 'hashed');
r = await sign({ agree: false });
check('Must tick that they accept it', r.status === 400 && /Tick/.test(r.body.message), r.msg);
r = await sign({ signerName: 'Somebody Else', signature: 'Somebody Else' });
check('Someone not named in the application cannot sign', r.status === 400 && /representatives/.test(r.body.message), r.msg);
r = await sign({ signature: 'A. Rao' });
check('The typed signature must match the name', r.status === 400 && /exactly/.test(r.body.message), r.msg);
const wrong = lastCode === '123456' ? '654321' : '123456';
r = await sign({ otp: wrong });
check('Wrong code is refused', r.status === 400 && /not correct/.test(r.body.message), r.msg);
check('...and nothing is signed', !(await signedUrl()), 'unsigned');
for (let i = 0; i < 4; i += 1) await sign({ otp: wrong });
r = await sign();
check('After five wrong tries even the right code is dead', r.status === 400 && /too many times/.test(r.body.message), r.msg);
await code({ agreementId: V1 });
const expiring = lastCode;
await M.Vendor.collection.updateOne({ email: 'online@example.com' }, { $set: { 'agreementOtp.expiresAt': new Date(Date.now() - 1000) } });
r = await sign({ otp: expiring });
check('An expired code is refused', r.status === 400 && /expired/.test(r.body.message), r.msg);
await code({ agreementId: V1 });
let before = uploads.length;
r = await sign({ signerName: '  asha   rao ', signature: 'ASHA RAO', designation: 'Emperor' });
check('Right code + right name -> signed (spacing and case do not matter)', r.status === 200, r.msg);
check('...applicant now sees it under review', r.data.agreement.status === 'pending' && !r.data.agreement.canSign, r.data?.agreement);
check('...a signature record PDF was generated and stored privately', uploads.length === before + 1 && uploads.at(-1).type === 'authenticated' && uploads.at(-1).bytes.subarray(0, 5).toString() === '%PDF-', uploads.at(-1)?.id);
let v = await M.Vendor.findById(ID).select('+vendorAgreement').lean();
check('...with the signer as named in the application, not as typed in the request', v.vendorAgreement.signer.name === 'Asha Rao' && v.vendorAgreement.signer.designation === 'Proprietor', v.vendorAgreement.signer);
check('...and which file they signed, when, and from where', v.vendorAgreement.version === 1 && v.vendorAgreement.sha256 === stored.sha256 && v.vendorAgreement.signedAt instanceof Date && Boolean(v.vendorAgreement.ip), v.vendorAgreement);
check('...no temp file left behind', tmpCount() === tmpAtStart, tmpCount());
await new Promise((x) => setTimeout(x, 300));
check('...admins are notified', Boolean(await M.Notification.findOne({ recipientType: 'admin', title: 'Vendor signed the Vendor Agreement' })), 'found');
r = await sign();
check('Cannot sign a second time', r.status === 409, r.msg);
r = await code({ agreementId: V1 });
check('...or ask for another code', r.status === 409, r.msg);

realLog('\n── Admin review');
r = await review(ID);
let row = r.data.documents.find((d) => d.key === 'vendorAgreement');
check('Admin sees the signed record as a document to verify', row?.status === 'pending' && row.file.url.includes('/api/kyc-files/'), row);
check('...with who signed, how, and the agreement they signed', r.data.agreement.method === 'online' && r.data.agreement.signer.name === 'Asha Rao' && r.data.agreement.version === 1 && r.data.agreement.file.includes('/api/kyc-files/'), r.data.agreement);
r = await approve(ID);
check('Signed but not yet verified -> cannot approve', r.status === 400 && /not been verified yet: Signed PLE Vendor Agreement/.test(r.body.message), r.msg);
r = await decide(ID, 'vendorAgreement', 'resubmission_required', { reason: 'Please sign with the company stamp' });
check('Admin can send it back', r.status === 200, r.msg);
r = await status('online@example.com');
TOKEN = r.data.token;
check('Applicant sees the reason and can sign again', r.data.agreement.status === 'resubmission_required' && r.data.agreement.reason === 'Please sign with the company stamp' && r.data.agreement.canSign, r.data.agreement);

realLog('\n── Uploading a signed copy');
const uploadCopy = (agreementId, name = 'stamped.pdf') => {
    const form = new FormData();
    form.append('document', 'vendorAgreement');
    if (agreementId) form.append('agreementId', agreementId);
    form.append('file', blob(), name);
    return call(null, 'POST', '/vendor/auth/application/upload', { form, headers: { 'x-application-token': TOKEN } });
};
r = await uploadCopy(null);
check('An upload must say which version was signed', r.status === 409, r.msg);
r = await uploadCopy(V1);
check('Signed copy is accepted', r.status === 200 && r.data.agreement.status === 'pending', r.msg);
v = await M.Vendor.findById(ID).select('+vendorAgreement +kycReview').lean();
check('...recorded as an upload', v.vendorAgreement.method === 'upload' && v.vendorAgreement.signer === null && v.vendorAgreement.file.name === 'stamped.pdf', v.vendorAgreement);
check('...the earlier signature is kept in history', v.kycReview.docs.vendorAgreement.history.length === 1 && /Signed Vendor Agreement v1/.test(v.kycReview.docs.vendorAgreement.history[0].name), v.kycReview.docs.vendorAgreement.history);
check('...no temp file left behind', tmpCount() === tmpAtStart, tmpCount());
r = await decide(ID, 'vendorAgreement', 'verified');
check('Admin verifies it', r.status === 200, r.msg);
r = await approve(ID);
check('Everything verified incl. the agreement -> approved', r.status === 200, r.msg);

realLog('\n── A new version of the agreement');
ID = await makeVendor('versions@example.com');
TOKEN = (await status('versions@example.com')).data.token;
await code({ agreementId: V1 });
const codeForV1 = lastCode;
r = await publish('PLE Vendor Agreement 2027', Buffer.from('%PDF-1.4\nsecond version\n%%EOF'));
check('Admin publishes version 2', r.status === 201 && r.data[0].version === 2 && r.data[0].active, r.msg);
check('Only one version is active', (await M.VendorAgreement.countDocuments({ active: true })) === 1, 1);
check('Version 1 is kept', r.data.some((a) => a.version === 1 && !a.active), r.data?.map((a) => a.version));
const V2 = r.data[0].id;
r = await sign({ otp: codeForV1 });
check('Signing the version that was open before it changed -> refused', r.status === 409 && /has been updated/.test(r.body.message), r.msg);
r = await sign({ agreementId: V2, otp: codeForV1 });
check('A code requested for version 1 cannot sign version 2', r.status === 400 && /not correct/.test(r.body.message), r.msg);
r = await uploadCopy(V1);
check('A signed copy of the old version is refused', r.status === 409 && /has been updated/.test(r.body.message), r.msg);
await code({ agreementId: V2 });
r = await sign({ agreementId: V2 });
check('Version 2 can be signed', r.status === 200, r.msg);
check('Admin sees it was version 2', (await review(ID)).data.agreement.version === 2, 2);

realLog('\n── Older application, no representatives on file');
ID = await makeVendor('old@example.com', { old: true });
r = await status('old@example.com');
TOKEN = r.data.token;
check('No signer list is offered', r.data.agreement.signers.length === 0 && r.data.agreement.canSign, r.data.agreement);
await code({ agreementId: V2 });
r = await sign({ agreementId: V2, signerName: '', signature: '' });
check('Name and designation must be typed', r.status === 400 && /name and designation/.test(r.body.message), r.msg);
r = await sign({ agreementId: V2, signerName: 'Ravi Kumar', designation: 'Owner', signature: 'Ravi Kumar' });
check('Signs with the typed name and designation', r.status === 200, r.msg);

realLog('\n── Taking the agreement down');
ID = await makeVendor('after@example.com');
r = await call(TAcc, 'DELETE', '/admin/vendor-agreement/active');
check('account_team cannot unpublish', r.status === 403, r.msg);
r = await call(TA, 'DELETE', '/admin/vendor-agreement/active');
check('Admin unpublishes', r.status === 200 && r.data.every((a) => !a.active), r.msg);
r = await status('after@example.com');
check('Applicants are no longer asked', r.data.agreement === null, r.data.agreement);
await verifyAll(ID);
r = await approve(ID);
check('...and approval no longer waits for it', r.status === 200, r.msg);

realLog(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
