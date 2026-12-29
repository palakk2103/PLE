// Usage (from /backend): node tests/uploadCleanupE2E.mjs
// Document storage hardening:
//  - rejected requests leave no temp file behind (validation, controller refusals, bad template key)
//  - the sweeper removes only old plain files in uploads/tmp, never anything else
//  - the guard never deletes a file outside the upload folders
//  - internal-purchase attachments are private (admin-only link), older public URLs keep working
//  - B2B pre-registration uploads are rate limited, and still work
// In-memory MongoDB; Cloudinary is a fake held in memory. Never touches Atlas or the real Cloudinary.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';
import fs from 'fs';
import os from 'os';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_upload_cleanup');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', SMS_PROVIDER: '' });
process.env.JWT_SECRET ||= 'test-secret-for-upload-cleanup-e2e-0123456789';

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
cloudinary.config({ cloud_name: 'testcloud', api_key: 'x', api_secret: 'x' });

// ── fake Cloudinary
const store = new Map(); // "type|publicId" -> bytes
let n = 0;
let failUploads = false;
cloudinary.uploader.upload = async (filePath, opts) => {
    const bytes = fs.readFileSync(filePath);
    if (failUploads) throw new Error('storage is down');
    const raw = opts.resource_type === 'raw';
    const id = `${opts.folder}/${raw ? (opts.public_id || `raw${++n}`) : `img${++n}`}`;
    store.set(`${opts.type || 'upload'}|${id}`, bytes);
    return { secure_url: `https://res.cloudinary.com/testcloud/x/${id}`, public_id: id, resource_type: raw ? 'raw' : 'image', format: raw ? undefined : path.extname(filePath).slice(1) };
};
const cdn = http.createServer((req, res) => {
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    const bytes = store.get(`authenticated|${id}`);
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
const ROOT = `http://127.0.0.1:${server.address().port}`;

const M = {};
for (const name of ['Admin', 'InternalPurchaseRequest', 'AgreementTemplate']) M[name] = (await imp(`models/${name}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

// temp files made by this test all carry this word in their name, so they can be counted exactly
const MARK = 'cleanupprobe';
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const leftovers = () => fs.readdirSync(TMP).filter((f) => f.includes(MARK));

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const send = async (url, { token, method = 'POST', fields = {}, file } = {}) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(fields)) f.append(k, v);
    for (const [field, name] of Object.entries(file || {})) f.append(field, new Blob([PDF], { type: 'application/pdf' }), name);
    const res = await fetch(ROOT + url, { method, headers: token ? { Authorization: `Bearer ${token}` } : {}, body: f });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data, headers: res.headers };
};
const json = async (token, method, url, body) => {
    const res = await fetch(ROOT + url, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let j = null;
    try { j = await res.json(); } catch { /* none */ }
    return { status: res.status, body: j, data: j?.data };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Arun Admin', email: 'arun@example.com', password: pw, role: 'admin', isActive: true, status: 'active', department: 'Operations', designation: 'Manager' });
const tok = signAccessToken({ id: String(ADMIN), role: 'admin' });
const CUSTOMER_TOKEN = signAccessToken({ id: String(new mongoose.Types.ObjectId()), role: 'customer' });

// ── 1. rejected requests leave nothing behind
console.log('\n— Rejected requests');
{
    const badKey = await send('/api/admin/b2b-users/agreement-templates', { token: tok, fields: { templateKey: 'NOPE' }, file: { file: `${MARK}-a.pdf` } });
    check('Agreement template: invalid templateKey is refused', badKey.status === 400, badKey.body?.message);
    check('  … and its temp file is gone', leftovers().length === 0, leftovers());

    const noKey = await send('/api/admin/b2b-users/agreement-templates', { token: tok, file: { file: `${MARK}-b.pdf` } });
    check('Agreement template: missing templateKey is refused', noKey.status === 400, noKey.body?.message);
    check('  … and its temp file is gone', leftovers().length === 0, leftovers());

    const noFile = await send('/api/admin/b2b-users/agreement-templates', { token: tok, fields: { templateKey: 'B2B_ACCEPTANCE_EXECUTION' } });
    check('Agreement template: missing file is refused', noFile.status === 400, noFile.body?.message);

    failUploads = true;
    const down = await send('/api/admin/b2b-users/agreement-templates', { token: tok, fields: { templateKey: 'B2B_ACCEPTANCE_EXECUTION' }, file: { file: `${MARK}-c.pdf` } });
    failUploads = false;
    check('Agreement template: storage failure gives an error', down.status >= 400, down.status);
    check('  … and its temp file is gone', leftovers().length === 0, leftovers());
    check('  … and no template was saved', (await M.AgreementTemplate.countDocuments()) === 0);

    const ok = await send('/api/admin/b2b-users/agreement-templates', { token: tok, fields: { templateKey: 'B2B_ACCEPTANCE_EXECUTION' }, file: { file: `${MARK}-d.pdf` } });
    check('Agreement template: a valid upload still works', ok.status === 201 && ok.data?.url?.startsWith('https://res.cloudinary.com/'), ok.status);
    check('  … saved with its file name and version, temp file removed', ok.data?.version === 1 && ok.data?.fileName === `${MARK}-d.pdf` && leftovers().length === 0, ok.data?.version);

    // Joi validation after multer (vendor registration): nothing kept
    const bad = await send('/api/vendor/auth/register', { fields: { name: 'x' }, file: { gstCertificate: `${MARK}-gst.pdf`, bankProof: `${MARK}-bank.pdf` } });
    check('Vendor registration: invalid body is refused', bad.status === 400, bad.body?.message);
    check('  … and both temp files are gone', leftovers().length === 0, leftovers());

    // Controller refuses before its own cleanup (delivery registration without the Aadhaar card)
    const dl = await send('/api/delivery/auth/register', { fields: { name: 'Dev Driver', email: 'dev@example.com', password: 'secret1', phone: '9800000000' }, file: { drivingLicense: `${MARK}-dl.pdf` } });
    check('Delivery registration: missing Aadhaar card is refused', dl.status === 400, dl.body?.message);
    check('  … and the licence temp file is gone', leftovers().length === 0, leftovers());

    // unauthorised: customer token on an admin upload (refused before multer, nothing written)
    const unauth = await send('/api/admin/internal-purchases/attachments', { token: CUSTOMER_TOKEN, file: { file: `${MARK}-u.pdf` } });
    check('Unauthorised upload is refused', unauth.status === 403 || unauth.status === 401, unauth.status);
    check('  … and nothing is left', leftovers().length === 0, leftovers());

    // invalid file type: refused by multer
    const form = new FormData();
    form.append('file', new Blob(['x'], { type: 'application/x-msdownload' }), `${MARK}.exe`);
    const exe = await fetch(`${ROOT}/api/admin/internal-purchases/attachments`, { method: 'POST', headers: { Authorization: `Bearer ${tok}` }, body: form });
    check('Invalid file type is refused', exe.status === 400, exe.status);
    check('  … and nothing is left', leftovers().length === 0, leftovers());
}

// ── 2. sweeper + guard
console.log('\n— Sweeper and guard');
{
    const { cleanupStaleTmpUploads, isTmpCleanupEnabled } = await imp('services/tmpUploadCleanup.service.js');
    const { cleanupRequestUploads } = await imp('middlewares/upload.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sweep-'));
    const touch = (name, ageMin) => {
        const p = path.join(dir, name);
        fs.writeFileSync(p, 'x');
        const t = new Date(Date.now() - ageMin * 60000);
        fs.utimesSync(p, t, t);
        return p;
    };
    touch('old.pdf', 120); touch('recent.pdf', 5); touch('almost.pdf', 59); touch('.gitkeep', 500);
    fs.mkdirSync(path.join(dir, 'sub')); fs.writeFileSync(path.join(dir, 'sub', 'inner-old.pdf'), 'x');
    const t = new Date(Date.now() - 500 * 60000); fs.utimesSync(path.join(dir, 'sub', 'inner-old.pdf'), t, t); fs.utimesSync(path.join(dir, 'sub'), t, t);
    const removed = await cleanupStaleTmpUploads({ dir });
    const left = fs.readdirSync(dir).sort();
    check('Sweeper removes only the file older than an hour', removed === 1 && !left.includes('old.pdf'), left);
    check('Recent files, .gitkeep and sub-folders are untouched', ['recent.pdf', 'almost.pdf', '.gitkeep', 'sub'].every((f) => left.includes(f)) && fs.existsSync(path.join(dir, 'sub', 'inner-old.pdf')), left);
    process.env.UPLOAD_TMP_MAX_AGE_MINUTES = '1';
    touch('five.pdf', 5);
    await cleanupStaleTmpUploads({ dir });
    check('A very short age setting is raised to the 15-minute floor', fs.existsSync(path.join(dir, 'five.pdf')));
    delete process.env.UPLOAD_TMP_MAX_AGE_MINUTES;
    check('Nothing runs outside production unless switched on', isTmpCleanupEnabled() === false);
    process.env.UPLOAD_TMP_CLEANUP = 'on';
    check('UPLOAD_TMP_CLEANUP=on switches it on', isTmpCleanupEnabled() === true);
    process.env.NODE_ENV = 'production'; process.env.UPLOAD_TMP_CLEANUP = 'off';
    check('UPLOAD_TMP_CLEANUP=off wins even in production', isTmpCleanupEnabled() === false);
    process.env.NODE_ENV = 'development'; delete process.env.UPLOAD_TMP_CLEANUP;
    check('A missing folder does not throw', (await cleanupStaleTmpUploads({ dir: path.join(dir, 'does-not-exist') })) === 0);

    const outside = path.join(dir, 'outside.pdf');
    fs.writeFileSync(outside, 'keep me');
    await cleanupRequestUploads({ file: { path: outside }, files: { a: [{ path: outside }] } });
    check('The request guard never deletes a file outside the upload folders', fs.existsSync(outside));
    const inside = path.join(TMP, `${Date.now()}-${MARK}-guard.pdf`);
    fs.writeFileSync(inside, 'x');
    await cleanupRequestUploads({ file: { path: inside }, files: [{ path: inside }, { path: path.join(TMP, 'missing-file.pdf') }] });
    check('… but removes a request\'s own temp files (and ignores missing ones)', !fs.existsSync(inside));
    await cleanupRequestUploads(undefined);
    fs.rmSync(dir, { recursive: true, force: true });
}

// ── 3. internal-purchase attachments are private
console.log('\n— Internal-purchase attachments');
{
    const up = await send('/api/admin/internal-purchases/attachments', { token: tok, file: { file: `${MARK}-quote.pdf` } });
    check('Upload works and returns a link', up.status === 201 && /\/api\/kyc-files\/.+\.pdf$/.test(up.data?.url || ''), up.data?.url);
    check('  … stored as a private (authenticated) asset in the admin folder', [...store.keys()].some((k) => k.startsWith('authenticated|admin/kyc/internal-purchases/')), [...store.keys()].filter((k) => k.includes('internal')));
    check('  … no public copy was made', ![...store.keys()].some((k) => k.startsWith('upload|internal-purchases/')));
    check('  … temp file removed', leftovers().length === 0, leftovers());
    const link = up.data.url;
    const open = await fetch(link);
    check('The link opens the file', open.status === 200 && Buffer.from(await open.arrayBuffer()).equals(PDF), open.status);

    const legacy = 'https://res.cloudinary.com/old/raw/upload/v1/internal-purchases/old-quote.pdf';
    const create = await json(tok, 'POST', '/api/admin/internal-purchases', {
        items: [{ description: 'Laptop', quantity: 1, unit: 'units', unitPrice: 50000, gstRate: 18 }],
        justification: 'A new hire needs a laptop for work.', supplier: { name: 'Any Supplier' },
        attachments: [{ url: link, name: 'quote.pdf' }, { url: legacy, name: 'old-quote.pdf' }],
    });
    check('A request with the new link and an older public URL is accepted', create.status === 201, create.body?.message);
    const saved = await M.InternalPurchaseRequest.findOne().lean();
    check('Database holds the private reference, not the expiring link', saved?.attachments?.[0]?.url?.startsWith('kyc-private:raw:') && !saved.attachments[0].url.includes('/api/kyc-files/'), saved?.attachments?.[0]?.url);
    check('Older public URL is kept as it was', saved?.attachments?.[1]?.url === legacy, saved?.attachments?.[1]?.url);

    const read = await json(tok, 'GET', `/api/admin/internal-purchases/${saved._id}`);
    const shown = read.data?.attachments?.[0]?.url || read.data?.request?.attachments?.[0]?.url || '';
    check('An admin reading the request gets a working link', /\/api\/kyc-files\//.test(shown), shown);
    check('  … and it opens the file', (await fetch(shown)).status === 200);
    const customerRead = await json(CUSTOMER_TOKEN, 'GET', `/api/admin/internal-purchases/${saved._id}`);
    check('A non-admin cannot read the request at all', customerRead.status === 403 || customerRead.status === 401, customerRead.status);
    const forged = await fetch(`${ROOT}/api/kyc-files/${'a'.repeat(20)}.${'b'.repeat(43)}/x.pdf`);
    check('A forged link is refused', forged.status === 403, forged.status);

    const foreign = await json(tok, 'POST', '/api/admin/internal-purchases', {
        items: [{ description: 'Laptop', quantity: 1, unit: 'units', unitPrice: 50000, gstRate: 18 }],
        justification: 'A new hire needs a laptop for work.', supplier: { name: 'Any Supplier' },
        attachments: [{ url: 'kyc-private:raw::vendors/kyc/abc/documents/x.pdf', name: 'x.pdf' }],
    });
    check('A reference to some other (vendor) file cannot be attached', foreign.status === 400, foreign.body?.message);
}

// ── 4. B2B pre-registration uploads
console.log('\n— B2B pre-registration uploads');
{
    const reg = await send('/api/b2b-user/auth/upload-registration-doc', { file: { file: `${MARK}-reg.pdf` } });
    check('Still works without signing in', reg.status === 200 && /\/api\/kyc-files\//.test(reg.data?.url || ''), reg.body?.message || reg.status);
    check('  … temp file removed', leftovers().length === 0, leftovers());
    const badType = new FormData();
    badType.append('file', new Blob(['x'], { type: 'text/plain' }), `${MARK}.txt`);
    const refused = await fetch(`${ROOT}/api/b2b-user/auth/upload-registration-doc`, { method: 'POST', body: badType });
    check('File type is still restricted', refused.status === 400, refused.status);
    const big = new FormData();
    big.append('file', new Blob([Buffer.alloc(5 * 1024 * 1024 + 10)], { type: 'application/pdf' }), `${MARK}-big.pdf`);
    const tooBig = await fetch(`${ROOT}/api/b2b-user/auth/upload-registration-doc`, { method: 'POST', body: big });
    check('File size is still limited (5 MB)', tooBig.status === 400, tooBig.status);
    check('  … nothing left after the oversized upload', leftovers().length === 0, leftovers());

    // The limiter, with production settings, in a small app of its own
    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    const { registrationUploadLimiter } = await import(`${pathToFileURL(`${SRC}/middlewares/rateLimiter.js`).href}?prod`);
    process.env.NODE_ENV = prevEnv;
    const express = reqB('express');
    const mini = express();
    mini.post('/u', registrationUploadLimiter, (req, res) => res.json({ ok: true }));
    const miniServer = http.createServer(mini);
    await new Promise((r) => miniServer.listen(0, '127.0.0.1', r));
    const miniUrl = `http://127.0.0.1:${miniServer.address().port}/u`;
    let last = 0;
    for (let i = 0; i < 100; i++) last = (await fetch(miniUrl, { method: 'POST' })).status;
    const next = await fetch(miniUrl, { method: 'POST' });
    check('Production: 100 uploads in 15 minutes are allowed, the next is refused', last === 200 && next.status === 429, next.status);
    miniServer.close();
    // and the real routes carry it
    const routes = fs.readFileSync(`${SRC}/modules/b2bUser/routes/auth.routes.js`, 'utf8');
    check('All three pre-registration routes use the limiter', (routes.match(/registrationUploadLimiter, upload/g) || []).length === 3);
}

console.log(`\n${pass} passed, ${fail} failed`);
for (const f of leftovers()) fs.unlinkSync(path.join(TMP, f));
server.close(); cdn.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
