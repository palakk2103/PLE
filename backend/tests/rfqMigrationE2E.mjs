// Usage (from /backend): node tests/rfqMigrationE2E.mjs
// End-to-end for making the old, public vendor KYC files private (services/kycPrivateMigration.service.js
// and scripts/make-kyc-files-private.mjs).
// In-memory MongoDB; Cloudinary is a fake held in memory. Never touches Atlas or the real Cloudinary.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import { execFile } from 'child_process';
import http from 'http';
import path from 'path';
import fs from 'fs';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_rfq_migration');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', SMS_PROVIDER: '' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
cloudinary.config({ cloud_name: 'testcloud', api_key: 'x', api_secret: 'x' });

// ── fake Cloudinary
const store = new Map(); // "type|resourceType|publicId" -> { bytes, format, createdAt }
const key = (type, rt, id) => `${type}|${rt}|${id}`;
const LONG_AGO = new Date(Date.now() - 90 * 86400000).toISOString();
let beforeUpload = async () => {};
let corruptUploadsFor = null;
let renameFails = false;
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    await beforeUpload(filePath);
    let bytes = fs.readFileSync(filePath);
    if (corruptUploadsFor && bytes.toString().includes(corruptUploadsFor)) bytes = Buffer.concat([bytes, Buffer.from('!')]);
    const raw = opts.resource_type === 'raw';
    const id = `${opts.folder}/${raw ? opts.public_id : `img${++n}`}`;
    const format = raw ? undefined : path.extname(filePath).slice(1);
    store.set(key(opts.type || 'upload', raw ? 'raw' : 'image', id), { bytes, format, createdAt: new Date().toISOString() });
    return { secure_url: `https://res.cloudinary.com/testcloud/x/${id}`, public_id: id, resource_type: raw ? 'raw' : 'image', format };
};
cloudinary.uploader.destroy = async (id, opts = {}) => ({
    result: store.delete(key(opts.type || 'upload', opts.resource_type || 'image', id)) ? 'ok' : 'not found',
});
cloudinary.uploader.rename = async (from, to, opts) => {
    if (renameFails) throw new Error('storage is down');
    const src = key(opts.type, opts.resource_type, from);
    if (!store.has(src)) throw new Error('Resource not found');
    store.set(key(opts.to_type, opts.resource_type, to), store.get(src));
    store.delete(src);
    return { public_id: to };
};
cloudinary.api.resources = async ({ type, resource_type: rt, prefix }) => ({
    resources: [...store.entries()]
        .filter(([k]) => k.startsWith(key(type, rt, prefix)))
        .map(([k, v]) => ({ public_id: k.split('|')[2], format: v.format, created_at: v.createdAt })),
});
const files = http.createServer((req, res) => {
    const q = new URL(req.url, 'http://x').searchParams;
    const hit = store.get(key(q.get('type'), q.get('rt'), q.get('id')));
    res.writeHead(hit ? 200 : 404);
    res.end(hit?.bytes);
});
await new Promise((r) => files.listen(0, '127.0.0.1', r));
cloudinary.utils.private_download_url = (id, format, opts) =>
    `http://127.0.0.1:${files.address().port}/?${new URLSearchParams({ id, type: opts.type, rt: opts.resource_type })}`;

/** Puts a file in the fake as the OLD code would have: public. Returns the address stored in the database. */
const oldFile = (rt, id, format = '', createdAt = LONG_AGO) => {
    const bytes = Buffer.from(rt === 'raw' ? `%PDF-1.4 contents of ${id}` : `\xff\xd8 image ${id}`);
    store.set(key('upload', rt, id), { bytes, format, createdAt });
    return `https://res.cloudinary.com/testcloud/${rt}/upload/v1712345678/${id}${rt === 'raw' ? '' : `.${format}`}`;
};
const isPublic = (rt, id) => store.has(key('upload', rt, id));
const isPrivate = (rt, id) => store.has(key('authenticated', rt, id));

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;
process.env.PUBLIC_API_URL = ORIGIN;
const migration = await imp('services/kycPrivateMigration.service.js');

let pass = 0, fail = 0;
const check = (name, cond, actual = '') => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const db = mongoose.connection.db;
const vendors = db.collection('vendors');
const documents = db.collection('vendordocuments');
const { ObjectId } = mongoose.mongo;
const get = async (token, p) => {
    const res = await fetch(`${ORIGIN}/api${p}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: res.status, body: await res.json().catch(() => null) };
};
const open = async (link) => {
    const res = await fetch(link);
    return { status: res.status, text: Buffer.from(await res.arrayBuffer()).toString() };
};

const { ObjectId: Oid } = mongoose.mongo;
const rfqs = db.collection('rfqs');
const multis = db.collection('multiitemrfqs');
const directs = db.collection('directrfqs');
const orders = db.collection('orders');

try {
    // ── old data, as the code before Phase 1 would have stored it
    const specR = oldFile('raw', 'rfq/attachments/spec-r1.pdf');
    const quoteR = oldFile('raw', 'rfq/attachments/quote-r1.pdf');
    const chatR = oldFile('raw', 'rfq/attachments/chat-r1.pdf');
    const sharedR = oldFile('raw', 'rfq/attachments/shared-with-po.pdf');
    const multiM = oldFile('raw', 'rfq/attachments/multi-m1.pdf');
    const directD = oldFile('raw', 'rfq/attachments/direct-d1.pdf');
    const sourceNow = oldFile('image', 'rfq/attachments/source-now-photo', 'jpg');   // a product-request photo: must stay public
    const vendorGst = oldFile('raw', 'vendors/verification/gst/v-gst.pdf');
    const R1 = new Oid(), M1 = new Oid(), D1 = new Oid(), V1 = new Oid();
    await rfqs.insertOne({ _id: R1, rfqId: 'RFQ-1', attachment: specR, quotations: [{ attachments: [quoteR, sharedR] }, { attachments: [] }], negotiationMessages: [{ message: 'hi', attachments: [chatR] }] });
    await multis.insertOne({ _id: M1, attachments: [multiM] });
    await directs.insertOne({ _id: D1, attachment: directD, attachments: [], messages: [] });
    await orders.insertOne({ _id: new Oid(), note: 'copied from the RFQ', rfqAttachment: sharedR });
    await db.collection('sourcingrequests').insertOne({ _id: new Oid(), image: sourceNow });
    await db.collection('vendors').insertOne({ _id: V1, email: 'v@example.com', storeName: 'V', gstCertificate: vendorGst });

    console.log('\n── check (read only)');
    const before = JSON.stringify([await rfqs.find().toArray(), await multis.find().toArray(), await directs.find().toArray()]);
    const everything = await migration.inspect();
    check('a run for "everything" does not include RFQ files', !everything.byScope.some((s) => s.scope === 'rfq'), everything.byScope.map((s) => s.scope));
    const r = await migration.inspect({ only: 'rfq' });
    const mine = r.byScope.find((s) => s.scope === 'rfq');
    check('check finds the 6 public RFQ files', mine?.toMove === 6, mine);
    check('check changed nothing', JSON.stringify([await rfqs.find().toArray(), await multis.find().toArray(), await directs.find().toArray()]) === before);

    console.log('\n── move');
    const moveAll = await migration.move({});
    check('move without --only leaves RFQ files alone', moveAll.failed.length === 0 && (await rfqs.findOne({ _id: R1 })).attachment === specR);
    const m = await migration.move({ only: 'rfq' });
    check('6 fields moved, none failed', m.moved === 6 && m.failed.length === 0, m);
    const r1 = await rfqs.findOne({ _id: R1 });
    check('RFQ attachment is a private reference', r1.attachment.startsWith('kyc-private:'), r1.attachment);
    check('vendor quote documents are private references', r1.quotations[0].attachments.every((a) => a.startsWith('kyc-private:')));
    check('chat file is a private reference', r1.negotiationMessages[0].attachments[0].startsWith('kyc-private:'));
    check('multi-RFQ document is a private reference', (await multis.findOne({ _id: M1 })).attachments[0].startsWith('kyc-private:'));
    check('direct RFQ document is a private reference', (await directs.findOne({ _id: D1 })).attachment.startsWith('kyc-private:'));
    check('the private copy exists', isPrivate('raw', r1.attachment.split(':')[3]), r1.attachment);
    check('the old public copy still works until lock', isPublic('raw', 'rfq/attachments/spec-r1.pdf'));
    check('the normal run moved only the vendor KYC file', (await db.collection('vendors').findOne({ _id: V1 })).gstCertificate.startsWith('kyc-private:') && moveAll.moved === 1, moveAll);
    check('the Source Now photo was not touched', (await db.collection('sourcingrequests').findOne({})).image === sourceNow);
    const again = await migration.move({ only: 'rfq' });
    check('running move again does nothing', again.moved === 0 && again.failed.length === 0, again);

    console.log('\n── lock');
    const l = await migration.lock({ only: 'rfq' });
    check('the files only RFQs used are private now', l.locked === 5 && l.failed.length === 0, { locked: l.locked, failed: l.failed });
    check('spec is no longer public', !isPublic('raw', 'rfq/attachments/spec-r1.pdf') && isPrivate('raw', 'rfq/attachments/spec-r1.pdf'));
    check('a file another record still uses stays public', isPublic('raw', 'rfq/attachments/shared-with-po.pdf') && l.inUse.length === 1, l.inUse.map((f) => f.publicId));
    check('the Source Now photo is still public', isPublic('image', 'rfq/attachments/source-now-photo'));
    check('the vendor KYC file is still public', isPublic('raw', 'vendors/verification/gst/v-gst.pdf'));

    console.log('\n── unlock + undo');
    const u = await migration.unlock({ only: 'rfq' });
    check('unlock makes them public again', u.unlocked === 5 && isPublic('raw', 'rfq/attachments/spec-r1.pdf'), u);
    const d = await migration.undo({ only: 'rfq' });
    check('undo puts the original addresses back', d.restored === 6, d);
    const back = JSON.stringify([await rfqs.find().toArray(), await multis.find().toArray(), await directs.find().toArray()]);
    check('the database is exactly as before', back === before);
} catch (err) {
    fail += 1;
    console.log('❌ crashed:', err.stack);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
files.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
