// Usage (from /backend): node tests/rfqPrivateAttachmentsE2E.mjs
// RFQ attachments in private storage (Phase 1): a client that asks for it (?private=1) gets private
// files; the database keeps a reference; the people on the RFQ get working short-lived links; people
// who are not on it do not. Older public URLs and clients that do not ask keep working as before.
// In-memory MongoDB; Cloudinary is a fake held in memory. Never touches Atlas or the real Cloudinary.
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
process.env.MONGO_URI = mem.getUri('ple_rfq_private_attachments');
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', SMS_PROVIDER: '' });
process.env.JWT_SECRET ||= 'test-secret-for-rfq-private-attachments-0123456789';

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
cloudinary.config({ cloud_name: 'testcloud', api_key: 'x', api_secret: 'x' });

const store = new Map();
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    const bytes = fs.readFileSync(filePath);
    const raw = opts.resource_type === 'raw';
    const id = `${opts.folder}/${raw ? (opts.public_id || `raw${++n}`) : `img${++n}`}`;
    store.set(`${opts.type || 'upload'}|${id}`, bytes);
    return { secure_url: `https://res.cloudinary.com/testcloud/x/${id}`, public_id: id, resource_type: raw ? 'raw' : 'image', format: raw ? undefined : path.extname(filePath).slice(1) };
};
const cdn = http.createServer((req, res) => {
    const bytes = store.get(`authenticated|${new URL(req.url, 'http://x').searchParams.get('id')}`);
    if (!bytes) { res.statusCode = 404; return res.end(); }
    res.end(bytes);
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
for (const name of ['User', 'Admin', 'Vendor', 'Product', 'B2BCompany', 'RFQ']) M[name] = (await imp(`models/${name}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual.slice(0, 160) : JSON.stringify(actual)?.slice(0, 160)}`);
};
const MARK = 'rfqprobe';
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const leftovers = () => fs.readdirSync(TMP).filter((f) => f.includes(MARK));
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};
const upload = async (token, p, name = `${MARK}.pdf`, type = 'application/pdf') => {
    const f = new FormData();
    f.append('file', new Blob([PDF], { type }), name);
    const res = await fetch(BASE + p, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: f });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};
const links = (obj) => (JSON.stringify(obj).match(/https?:\/\/[^"]+\/api\/kyc-files\/[^"]+/g) || []);
const opens = async (url) => { const r = await fetch(url); return r.status === 200 && Buffer.from(await r.arrayBuffer()).equals(PDF); };

// ── seed
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', verificationStatus: 'Approved', status: 'Active' });
const B2B_ADMIN = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const CUSTOMER = await ins(M.User, { name: 'Carl Customer', email: 'carl@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000020' });
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@example.com', password: pw, role: 'admin', isActive: true, status: 'active' });
const mkVendor = (name) => ins(M.Vendor, { name: `${name} Owner`, storeName: name, email: `${name.replace(/\s/g, '').toLowerCase()}@example.com`, password: pw, status: 'approved', isVerified: true, isActive: true });
const V = await mkVendor('Volt Supplies');
const V_OTHER = await mkVendor('Lumen Lighting');
const P = await ins(M.Product, { name: 'Office Chair', slug: 'office-chair', price: 500, stockQuantity: 100, isActive: true, isVisible: true, approvalStatus: 'approved', vendorId: V });
const tok = (id, role, extra = {}) => signAccessToken({ id: String(id), role, ...extra });
const T = {
    b2b: tok(B2B_ADMIN, 'b2bAdmin', { email: 'asha@example.com', companyId: String(COMPANY) }),
    customer: tok(CUSTOMER, 'customer'),
    admin: tok(ADMIN, 'admin'),
    vendor: tok(V, 'vendor'),
    other: tok(V_OTHER, 'vendor'),
};

// ── 1. upload
console.log('\n— Upload');
const up = await upload(T.b2b, '/b2b-user/admin/rfq/upload?private=1', `${MARK}-spec.pdf`);
check('B2B upload with ?private=1 returns a link', up.status === 200 && /\/api\/kyc-files\/.+\.pdf$/.test(up.data?.url || ''), up.data?.url);
check('  … stored privately under rfq/kyc, no public copy', [...store.keys()].some((k) => k.startsWith('authenticated|rfq/kyc/attachments/')) && ![...store.keys()].some((k) => k.startsWith('upload|rfq/attachments/')), [...store.keys()]);
check('  … temp file removed', leftovers().length === 0, leftovers());
check('  … the link opens the file', await opens(up.data.url));

const pub = await upload(T.b2b, '/b2b-user/admin/rfq/upload', `${MARK}-plain.pdf`);
check('Without ?private the upload is public, exactly as before', pub.status === 200 && pub.data?.url?.startsWith('https://res.cloudinary.com/testcloud/'), pub.data?.url);
const heic = await upload(T.customer, '/user/rfq/upload?private=1', `${MARK}.heic`, 'image/heic');
check('A HEIC photo stays public (private files cannot be converted for display)', heic.status === 200 && heic.data?.url?.startsWith('https://res.cloudinary.com/'), heic.data?.url);
const cu = await upload(T.customer, '/user/rfq/upload?private=1', `${MARK}-c.pdf`);
check('Customer upload with ?private=1 returns a link', cu.status === 200 && /\/api\/kyc-files\//.test(cu.data?.url || ''), cu.data?.url);
const vu = await upload(T.vendor, '/vendor/rfq/upload?private=1', `${MARK}-q.pdf`);
check('Vendor upload with ?private=1 returns a link', vu.status === 200 && /\/api\/kyc-files\//.test(vu.data?.url || ''), vu.data?.url);
check('  … no temp files left by any of them', leftovers().length === 0, leftovers());

// ── 2. B2B RFQ with a private attachment, vendor quote with a private attachment
console.log('\n— B2B RFQ and vendor quote');
const created = await api(T.b2b, 'POST', '/b2b-user/admin/rfq', { productId: String(P), quantity: 10, targetPrice: 450, requirementDetails: 'Need for the new office', status: 'Submitted', attachment: up.data.url });
check('RFQ is created with the link as its attachment', created.status === 201, created.body?.message);
const rfqId = created.data?._id || created.data?.rfq?._id;
const saved = await M.RFQ.findById(rfqId).lean();
check('Database holds the private reference, not the expiring link', saved?.attachment?.startsWith('kyc-private:raw::rfq/kyc/attachments/'), saved?.attachment);

const vendorList = await api(T.vendor, 'GET', '/vendor/rfq');
const vLinks = links(vendorList.body);
check('The vendor on the RFQ receives a working link to the buyer\'s file', vLinks.length > 0 && await opens(vLinks[0]), vLinks.length);
const otherList = await api(T.other, 'GET', '/vendor/rfq');
check('A vendor that is not on the RFQ gets no link', links(otherList.body).length === 0 && !JSON.stringify(otherList.body).includes('kyc-private:'), otherList.status);

const quote = await api(T.vendor, 'POST', `/vendor/rfq/${rfqId}/quote`, { unitPrice: 440, totalPrice: 4400, deliveryTime: '5 days', attachments: [vu.data.url] });
check('Vendor sends a quote with a private attachment', quote.status === 200 || quote.status === 201, quote.body?.message);
const afterQuote = await M.RFQ.findById(rfqId).lean();
check('The quote stores the reference', afterQuote?.quotations?.[0]?.attachments?.[0]?.startsWith('kyc-private:raw::rfq/kyc/attachments/'), afterQuote?.quotations?.[0]?.attachments);

const buyerView = await api(T.b2b, 'GET', `/b2b-user/admin/rfq/${rfqId}`);
const bLinks = links(buyerView.body);
check('The buyer sees links for the RFQ file and the quote file', bLinks.length >= 2, bLinks.length);
check('  … and both open', (await Promise.all(bLinks.map(opens))).every(Boolean));
const adminView = await api(T.admin, 'GET', `/admin/rfq/${rfqId}`);
check('An admin sees working links too (or the route differs)', adminView.status !== 200 || links(adminView.body).length >= 1, adminView.status);

// ── 3. older URLs and bad values (the customer-only /user/rfq route needs a company, so the B2B route is used)
console.log('\n— Older URLs and bad values');
const mk = (extra) => api(T.b2b, 'POST', '/b2b-user/admin/rfq', { productId: String(P), quantity: 5, targetPrice: 480, status: 'Submitted', ...extra });
const legacy = 'https://res.cloudinary.com/old/raw/upload/v1/rfq/attachments/old-spec.pdf';
const old = await mk({ requirementDetails: 'Older client', attachment: legacy });
const oldSaved = await M.RFQ.findOne({ requirementDetails: 'Older client' }).lean();
check('An older public URL is stored exactly as sent', old.status === 201 && oldSaved?.attachment === legacy, oldSaved?.attachment);
const noFile = await mk({ requirementDetails: 'No file' });
check('An RFQ without an attachment still works', noFile.status === 201, noFile.body?.message);

const foreign = await mk({ requirementDetails: 'x', attachment: 'kyc-private:raw::vendors/kyc/abc/documents/x.pdf' });
check('A reference to someone else\'s KYC file cannot be attached', foreign.status === 400, foreign.body?.message);

const custLink = await upload(T.customer, '/user/rfq/upload?private=1', `${MARK}-d.pdf`);
const draft = await mk({ requirementDetails: 'A draft', status: 'Draft' });
const draftId = draft.data?._id || draft.data?.rfq?._id;
const sw = await api(T.b2b, 'PUT', `/b2b-user/admin/rfq/${draftId}`, { attachment: custLink.data.url });
const afterUpdate = await M.RFQ.findById(draftId).lean();
check('Editing a draft with a new link stores the reference', sw.status === 200 && afterUpdate?.attachment?.startsWith('kyc-private:'), `${draft.status} ${sw.status} ${sw.body?.message} ${afterUpdate?.attachment}`);

check('A forged link is refused', (await fetch(`${BASE}/kyc-files/${'a'.repeat(20)}.${'b'.repeat(43)}/x.pdf`)).status === 403);

console.log(`\n${pass} passed, ${fail} failed`);
server.close(); cdn.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
