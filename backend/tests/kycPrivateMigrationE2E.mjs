// Usage (from /backend): node tests/kycPrivateMigrationE2E.mjs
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
process.env.MONGO_URI = mem.getUri('ple_kyc_migration');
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
const snapshot = async () => JSON.stringify([
    await vendors.find().sort({ _id: 1 }).toArray(),
    await documents.find().sort({ _id: 1 }).toArray(),
]);

try {
    console.log('\n── reading a Cloudinary address');
    const parse = migration.parsePublicUrl;
    check('pdf stored as raw', JSON.stringify(parse('https://res.cloudinary.com/testcloud/raw/upload/v1/vendors/documents/a.pdf')) === JSON.stringify({ resourceType: 'raw', publicId: 'vendors/documents/a.pdf', format: '' }));
    check('image', JSON.stringify(parse('https://res.cloudinary.com/testcloud/image/upload/v1/vendors/verification/gst/a.JPG')) === JSON.stringify({ resourceType: 'image', publicId: 'vendors/verification/gst/a', format: 'jpg' }));
    check('with a download transformation', parse('https://res.cloudinary.com/testcloud/image/upload/fl_attachment/v1/vendors/verification/gst/a.pdf')?.publicId === 'vendors/verification/gst/a');
    check('someone else’s Cloudinary account is ignored', parse('https://res.cloudinary.com/other/raw/upload/v1/a.pdf') === null);
    check('another website is ignored', parse('https://example.com/raw/upload/v1/a.pdf') === null);
    check('an already private reference is ignored', parse('kyc-private:raw::vendors/kyc/1/gst/a.pdf') === null);
    check('a GST number is ignored', parse('27ABCDE1234F1Z5') === null);

    // ── the database as it looks today on an old vendor
    const A = new ObjectId(), B = new ObjectId(), C = new ObjectId();
    const gstA = oldFile('raw', 'vendors/verification/gst/a-gst.pdf');
    const msmeA = oldFile('image', 'vendors/verification/msme/a-msme', 'jpg');
    const bankA = oldFile('raw', 'vendors/verification/bank_proof/a-cheque.pdf');
    const panA = oldFile('raw', 'vendors/verification/registration_proof/a-pan.pdf');
    const histA = oldFile('raw', 'vendors/verification/registration/a-earlier.pdf');
    const b2bA = oldFile('image', 'vendors/b2b-gst-certificates/a-b2b', 'png');
    const loaA = oldFile('raw', 'vendors/documents/a-loa.pdf');
    const logoA = oldFile('image', 'vendors/logos/a-logo', 'png');
    const idB = oldFile('raw', 'vendors/verification/identity/b-id.pdf');
    const lostB = 'https://res.cloudinary.com/testcloud/raw/upload/v1/vendors/verification/registration/b-lost.pdf';
    const privateC = `kyc-private:raw::vendors/kyc/${C}/gst/c-gst.pdf`;
    store.set(key('authenticated', 'raw', `vendors/kyc/${C}/gst/c-gst.pdf`), { bytes: Buffer.from('c') });
    await vendors.insertMany([
        {
            _id: A, name: 'A', storeName: 'Store A', email: 'a@example.com', status: 'approved', isVerified: true, storeLogo: logoA,
            gstCertificate: gstA, msmeCertificate: msmeA, b2bSellingGstCertificate: b2bA, documents: { gst: gstA },
            bankDetails: { bankProofUrl: bankA }, bankAccounts: [{ _id: new ObjectId(), proofUrl: bankA, isPreferred: true }],
            kyc: { version: 2, panCard: { url: panA, name: 'pan.pdf' }, representatives: [] },
            kycReview: { docs: { registrationProof: { history: [{ url: histA, name: 'earlier.pdf' }] } } },
        },
        { _id: B, name: 'B', storeName: 'Store B', email: 'b@example.com', status: 'pending', identityProof: idB, registrationProofUrl: lostB },
        { _id: C, name: 'C', storeName: 'Store C', email: 'c@example.com', status: 'approved', gstCertificate: privateC, documents: { gst: '27ABCDE1234F1Z5' } },
    ]);
    const loaId = new ObjectId();
    await documents.insertOne({ _id: loaId, vendorId: A, name: 'LOA', category: 'LOA', fileUrl: loaA, filePublicId: 'vendors/documents/a-loa.pdf', fileName: 'loa.pdf', fileType: 'application/pdf', status: 'approved' });
    // files nobody points at any more
    oldFile('raw', 'vendors/verification/identity/replaced-long-ago.pdf');
    oldFile('image', 'vendors/documents/deleted-doc', 'jpg');
    oldFile('raw', 'vendors/verification/gst/just-now.pdf', '', new Date().toISOString());
    const shared = oldFile('image', 'vendors/documents/also-a-banner', 'jpg');
    await db.collection('banners').insertOne({ title: 'x', image: shared });
    await db.collection('auditlogs').insertOne({ note: `opened ${gstA}` });
    oldFile('image', 'vendors/products/a-phone', 'jpg');
    const original = await snapshot();
    const originalStore = new Set(store.keys());

    console.log('\n── check');
    let r = await migration.inspect();
    check('finds the public files the database uses', r.toMove.length === 9, r.toMove.map((g) => g.source.publicId));
    check('for the two vendors that have them', r.vendorsAffected === 2, r.vendorsAffected);
    check('a file used in two fields is counted once', r.toMove.find((g) => g.source.publicId.endsWith('a-cheque.pdf')).places.length === 2);
    check('the store logo is not on the list', !r.toMove.some((g) => g.source.publicId.includes('logos')));
    check('finds the two unreferenced files', JSON.stringify(r.unreferenced.map((f) => f.publicId).sort()) === JSON.stringify(['vendors/documents/deleted-doc', 'vendors/verification/identity/replaced-long-ago.pdf']), r.unreferenced);
    check('checking changed nothing in the database', (await snapshot()) === original);
    check('checking changed nothing in storage', store.size === originalStore.size);

    console.log('\n── move one vendor first');
    let s = await migration.move({ vendorId: A });
    check('all of vendor A moves', s.failed.length === 0 && s.moved === 9, s);
    let a = await vendors.findOne({ _id: A });
    const isRef = (v) => typeof v === 'string' && v.startsWith(`kyc-private:`) && v.includes(`:vendors/kyc/${A}/migrated/`);
    check('GST certificate is private', isRef(a.gstCertificate), a.gstCertificate);
    check('the same file in documents.gst points at the same copy', a.documents.gst === a.gstCertificate);
    check('MSME image is private', isRef(a.msmeCertificate));
    check('B2B GST certificate is private', isRef(a.b2bSellingGstCertificate));
    check('bank proof is private in both places, one copy', isRef(a.bankDetails.bankProofUrl) && a.bankDetails.bankProofUrl === a.bankAccounts[0].proofUrl);
    check('file inside kyc is private', isRef(a.kyc.panCard.url));
    check('earlier version in the review history is private', isRef(a.kycReview.docs.registrationProof.history[0].url));
    let loa = await documents.findOne({ _id: loaId });
    check('LOA is private, with its new public id', isRef(loa.fileUrl) && loa.filePublicId.startsWith(`vendors/kyc/${A}/migrated/`), loa.filePublicId);
    check('the logo is untouched', a.storeLogo === logoA);
    check('vendor B is untouched', (await vendors.findOne({ _id: B })).identityProof === idB);
    check('the public originals are all still there', [...originalStore].every((k) => store.has(k)));

    console.log('\n── the app can open them');
    const adminId = (await db.collection('admins').insertOne({ name: 'admin', email: 'admin@example.com', password: 'x', role: 'admin', isActive: true, status: 'active' })).insertedId;
    const TA = signAccessToken({ id: String(adminId), role: 'admin' });
    const TV = signAccessToken({ id: String(A), role: 'vendor' });
    let res = await get(TA, `/admin/vendors/${A}/kyc-review`);
    const slot = (k) => res.body?.data?.documents?.find((d) => d.key === k)?.file?.url;
    check('admin gets a signed link for the GST certificate', slot('gstCertificate')?.startsWith(`${ORIGIN}/api/kyc-files/`), res.status);
    let file = await open(slot('gstCertificate'));
    check('...and it opens the same file', file.status === 200 && file.text === '%PDF-1.4 contents of vendors/verification/gst/a-gst.pdf', file);
    file = await open(slot('bankProof'));
    check('bank proof opens', file.status === 200 && file.text.includes('a-cheque.pdf'), file.status);
    res = await get(TV, '/vendor/documents');
    const loaLink = res.body?.data?.[0]?.fileUrl;
    check('the vendor gets a signed link for their own LOA', loaLink?.startsWith(`${ORIGIN}/api/kyc-files/`), res.status);
    file = await open(loaLink);
    check('...and it opens', file.status === 200 && file.text.includes('a-loa.pdf'), file.status);
    res = await get(null, `/vendors/${A}`);
    check('the public seller page has no trace of the documents', res.status === 200 && !/kyc-private|kyc-files|a-gst|a-cheque/.test(JSON.stringify(res.body)), res.status);

    console.log('\n── running it again, and a file that is missing');
    s = await migration.move();
    check('the second run moves only what was left', s.moved === 1, s);
    check('the file that is gone from Cloudinary is reported', s.failed.length === 1 && s.failed[0].file.endsWith('b-lost.pdf') && s.failed[0].reason.includes('not in Cloudinary'), s.failed);
    check('...and its address is left exactly as it was', (await vendors.findOne({ _id: B })).registrationProofUrl === lostB);
    check('vendor A was not copied a second time', (await vendors.findOne({ _id: A })).gstCertificate === a.gstCertificate);

    console.log('\n── lock waits until everything is moved');
    let error = await migration.lock().then(() => null, (e) => e.message);
    check('refused while a file has not been moved', error?.includes('have not been moved yet'), error);
    check('nothing was locked', isPublic('raw', 'vendors/verification/gst/a-gst.pdf'));
    await vendors.updateOne({ _id: B }, { $unset: { registrationProofUrl: '' } });

    console.log('\n── undo');
    s = await migration.undo();
    await vendors.updateOne({ _id: B }, { $set: { registrationProofUrl: lostB } });
    const restored = JSON.parse(await snapshot());
    const before = JSON.parse(original);
    // (applicationRef and updatedAt are set when the admin opened the review page above; nothing to do with the move)
    for (const list of [restored[0], before[0]]) list.forEach((v) => { delete v.registrationProofUrl; delete v.applicationRef; delete v.updatedAt; });
    check('the database is exactly as it was before the move', JSON.stringify(restored) === JSON.stringify(before), s);
    check('the private copies are gone', ![...store.keys()].some((k) => k.includes('/migrated/')));
    check('storage is exactly as it was', store.size === originalStore.size && [...originalStore].every((k) => store.has(k)));
    await vendors.updateOne({ _id: B }, { $unset: { registrationProofUrl: '' } });

    console.log('\n── a copy that comes back different');
    corruptUploadsFor = 'b-id.pdf';
    s = await migration.move({ vendorId: B });
    check('it is not accepted', s.moved === 0 && s.failed[0]?.reason.includes('not identical'), s);
    check('the database still points at the original', (await vendors.findOne({ _id: B })).identityProof === idB);
    check('the bad copy was removed', ![...store.keys()].some((k) => k.includes(`vendors/kyc/${B}/`)));
    corruptUploadsFor = null;

    console.log('\n── a vendor replaces a document while the move is running');
    const newer = `kyc-private:raw::vendors/kyc/${B}/identity/new.pdf`;
    beforeUpload = async () => { await vendors.updateOne({ _id: B }, { $set: { identityProof: newer } }); };
    s = await migration.move({ vendorId: B });
    check('the new document is not overwritten', (await vendors.findOne({ _id: B })).identityProof === newer, s);
    check('and it is reported as changed', s.changedMeanwhile === 1 && s.moved === 0, s);
    beforeUpload = async () => {};
    await migration.undo({ vendorId: B });
    check('undo does not touch the new document either', (await vendors.findOne({ _id: B })).identityProof === newer);

    console.log('\n── move everything, lock');
    s = await migration.move();
    check('everything moves', s.failed.length === 0 && s.moved === 9, s);
    renameFails = true;
    s = await migration.lock();
    check('storage down during lock: failures are reported', s.locked === 0 && s.failed.length > 0, s.failed.length);
    check('...and the files are still public', isPublic('raw', 'vendors/verification/gst/a-gst.pdf'));
    renameFails = false;
    s = await migration.lock();
    check('lock succeeds on the retry', s.failed.length === 0, s);
    for (const [rt, id] of [['raw', 'vendors/verification/gst/a-gst.pdf'], ['image', 'vendors/verification/msme/a-msme'], ['raw', 'vendors/verification/bank_proof/a-cheque.pdf'], ['raw', 'vendors/verification/registration_proof/a-pan.pdf'], ['raw', 'vendors/verification/registration/a-earlier.pdf'], ['image', 'vendors/b2b-gst-certificates/a-b2b'], ['raw', 'vendors/documents/a-loa.pdf']]) {
        check(`no longer public: ${id}`, !isPublic(rt, id) && isPrivate(rt, id));
    }
    check('no longer public: a document that was replaced long ago', !isPublic('raw', 'vendors/verification/identity/replaced-long-ago.pdf'));
    check('no longer public: a document that was deleted from the app', !isPublic('image', 'vendors/documents/deleted-doc'));
    check('left public: a file that a banner also uses', isPublic('image', 'vendors/documents/also-a-banner'));
    check('...and it says who uses it', s.inUse.some((f) => f.publicId === 'vendors/documents/also-a-banner' && f.usedBy.startsWith('banners/')), s.inUse);
    check('left public: a file uploaded minutes ago', isPublic('raw', 'vendors/verification/gst/just-now.pdf') && s.tooNew === 1, s.tooNew);
    check('left public: the store logo', isPublic('image', 'vendors/logos/a-logo'));
    check('left public: a product photo', isPublic('image', 'vendors/products/a-phone'));
    check('not one file was deleted', [...originalStore].every((k) => store.has(k) || store.has(k.replace(/^upload\|/, 'authenticated|'))));
    res = await get(TA, `/admin/vendors/${A}/kyc-review`);
    file = await open(slot('gstCertificate'));
    check('admin can still open the GST certificate after lock', file.status === 200 && file.text.includes('a-gst.pdf'), file.status);
    r = await migration.inspect();
    check('check now shows nothing left to do', r.toMove.length === 0 && r.unreferenced.length === 0, { toMove: r.toMove.length, unreferenced: r.unreferenced });

    console.log('\n── unlock, then undo');
    error = await migration.undo().then(() => null, (e) => e.message);
    check('undo is refused while locked', error?.includes('Run "unlock" first'), error);
    s = await migration.unlock();
    check('unlock makes every original public again', s.failed.length === 0 && [...originalStore].every((k) => store.has(k)), s);
    await migration.undo();
    a = await vendors.findOne({ _id: A });
    check('and undo puts the original addresses back', a.gstCertificate === gstA && a.bankAccounts[0].proofUrl === bankA && a.kyc.panCard.url === panA);
    loa = await documents.findOne({ _id: loaId });
    check('including the LOA and its public id', loa.fileUrl === loaA && loa.filePublicId === 'vendors/documents/a-loa.pdf');

    console.log('\n── the command line');
    const run = (...args) => new Promise((resolve) => {
        execFile(process.execPath, ['scripts/make-kyc-files-private.mjs', ...args], {
            cwd: BACKEND, timeout: 60000,
            env: { ...process.env, CLOUDINARY_CLOUD_NAME: 'testcloud', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x', CLOUDINARY_URL: '' },
        }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: `${stdout}\n${stderr}` }));
    });
    const beforeCli = await snapshot();
    let cli = await run('check', '--vendor=a@example.com');
    check('check works and says so', cli.code === 0 && cli.out.includes('This was only a check. Nothing was changed.'), cli.out);
    check('it names the database it is looking at', cli.out.includes('ple_kyc_migration'), cli.out);
    for (const command of ['move', 'lock', 'unlock', 'undo']) {
        cli = await run(command);
        check(`${command} without --confirm does nothing`, cli.code === 1 && cli.out.includes('Nothing was done'), cli.out);
    }
    cli = await run('move', '--confirm');
    check('move without --api is refused', cli.code === 1 && cli.out.includes('Add --api'), cli.out);
    const oldServer = http.createServer((req, res2) => { res2.writeHead(404, { 'Content-Type': 'application/json' }); res2.end('{"message":"Not found"}'); });
    await new Promise((r2) => oldServer.listen(0, '127.0.0.1', r2));
    cli = await run('move', '--confirm', `--api=http://127.0.0.1:${oldServer.address().port}`);
    check('move is refused if the live server has not been updated', cli.code === 1 && cli.out.includes('Deploy the new backend first'), cli.out);
    oldServer.close();
    cli = await run('move', '--confirm', '--vendor=nobody@example.com', `--api=${ORIGIN}`);
    check('a mistyped vendor email is refused, not treated as everyone', cli.code === 1 && cli.out.includes('No vendor with the email'), cli.out);
    cli = await run('move', '--confirm', '--vendr=a@example.com', `--api=${ORIGIN}`);
    check('a mistyped option is refused too', cli.code === 1 && cli.out.includes('Usage:'), cli.out);
    check('none of the refused commands changed the database', (await snapshot()) === beforeCli);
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
