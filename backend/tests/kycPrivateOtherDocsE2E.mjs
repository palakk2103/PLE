// Usage (from /backend): node tests/kycPrivateOtherDocsE2E.mjs
// End-to-end for private storage of delivery partners' Aadhaar cards and licences, B2B companies'
// documents and customers' GST certificates: new uploads, who can open them, and moving the old public ones.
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
process.env.MONGO_URI = mem.getUri('ple_kyc_other_docs');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', SMS_PROVIDER: '' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
cloudinary.config({ cloud_name: 'testcloud', api_key: 'x', api_secret: 'x' });

// ── fake Cloudinary
const store = new Map(); // "type|resourceType|publicId" -> { bytes, format, createdAt }
const key = (type, rt, id) => `${type}|${rt}|${id}`;
const ago = (days) => new Date(Date.now() - days * 86400000).toISOString();
let failUploadsContaining = null;
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    const bytes = fs.readFileSync(filePath);
    if (failUploadsContaining && bytes.toString().includes(failUploadsContaining)) {
        await new Promise((r) => setTimeout(r, 300));
        throw new Error('storage is down');
    }
    const raw = opts.resource_type === 'raw';
    const id = `${opts.folder}/${raw ? (opts.public_id || `raw${++n}`) : `img${++n}`}`;
    const format = raw ? undefined : path.extname(filePath).slice(1);
    store.set(key(opts.type || 'upload', raw ? 'raw' : 'image', id), { bytes, format, createdAt: new Date().toISOString() });
    return { secure_url: `https://res.cloudinary.com/testcloud/x/${id}`, public_id: id, resource_type: raw ? 'raw' : 'image', format };
};
cloudinary.uploader.destroy = async (id, opts = {}) => ({
    result: store.delete(key(opts.type || 'upload', opts.resource_type || 'image', id)) ? 'ok' : 'not found',
});
cloudinary.uploader.rename = async (from, to, opts) => {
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
const oldFile = (id, createdAt = ago(90)) => {
    store.set(key('upload', 'raw', id), { bytes: Buffer.from(`%PDF-1.4 contents of ${id}`), format: '', createdAt });
    return `https://res.cloudinary.com/testcloud/raw/upload/v1712345678/${id}`;
};
const isPublic = (id) => store.has(key('upload', 'raw', id));
const publicCount = () => [...store.keys()].filter((k) => k.startsWith('upload|')).length;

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
const { ObjectId } = mongoose.mongo;
const api = async (method, p, { token, json, form } = {}) => {
    const res = await fetch(`${ORIGIN}/api${p}`, {
        method,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: json !== undefined ? JSON.stringify(json) : form,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
};
const open = async (link) => {
    const res = await fetch(link);
    return { status: res.status, text: Buffer.from(await res.arrayBuffer()).toString() };
};
const pdf = (text) => new Blob([`%PDF-1.4 ${text}`], { type: 'application/pdf' });
const isLink = (v) => typeof v === 'string' && v.startsWith(`${ORIGIN}/api/kyc-files/`);
const opens = async (link, text) => {
    if (!isLink(link)) return false;
    const f = await open(link);
    return f.status === 200 && f.text.includes(text);
};
const later = async (ms, fn) => {
    const real = Date.now;
    Date.now = () => real() + ms;
    try { return await fn(); } finally { Date.now = real; }
};

try {
    const adminId = (await db.collection('admins').insertOne({ name: 'admin', email: 'admin@example.com', password: 'x', role: 'superadmin', isActive: true, status: 'active' })).insertedId;
    const TA = signAccessToken({ id: String(adminId), role: 'superadmin' });

    // ═════════ the /uploads folder
    console.log('\n── files on the server’s own disk');
    {
        const name = `zz-test-${process.pid}.txt`;
        const made = [`${BACKEND}/uploads/delivery-docs/${name}`, `${BACKEND}/uploads/tmp/${name}`];
        for (const f of made) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'DUMMY'); }
        // http.get, because fetch() would tidy "x/.." away before sending it
        const raw = (p) => new Promise((ok) => http.get({ host: '127.0.0.1', port: server.address().port, path: p }, (res) => {
            let b = ''; res.on('data', (d) => (b += d)); res.on('end', () => ok({ status: res.statusCode, served: b.includes('DUMMY') }));
        }));
        try {
            for (const p of [
                `/uploads/delivery-docs/${name}`, `/uploads/%64elivery-docs/${name}`, `/uploads//delivery-docs/${name}`,
                `/uploads/delivery-docs%2f${name}`, `/uploads/x/../delivery-docs/${name}`, `/uploads/x/%2e%2e/delivery-docs/${name}`,
                `/uploads/DELIVERY-DOCS/${name}`, `/uploads/tmp/${name}`, `/uploads/%74mp/${name}`, `/uploads/x/../tmp/${name}`,
            ]) {
                const r = await raw(p);
                check(`not served without a token: ${p.replace(name, '<file>')}`, !r.served, r.status);
            }
        } finally { made.forEach((f) => fs.unlinkSync(f)); }
    }

    // ═════════ delivery partners
    console.log('\n── a delivery partner registers');
    const registerDelivery = (email, tag) => {
        const form = new FormData();
        for (const [k, v] of Object.entries({ name: 'Ravi', email, password: 'secret123', phone: '9876543210' })) form.append(k, v);
        form.append('drivingLicense', pdf(`licence of ${tag}`), 'licence.pdf');
        form.append('aadharCard', pdf(`aadhaar of ${tag}`), 'aadhaar.pdf');
        return api('POST', '/delivery/auth/register', { form });
    };
    let res = await registerDelivery('ravi@example.com', 'ravi');
    check('registration works', res.status === 201, res);
    let ravi = await db.collection('deliveryboys').findOne({ email: 'ravi@example.com' });
    check('the Aadhaar card is stored as a private reference', ravi?.documents?.aadharCard?.startsWith('kyc-private:') && ravi.documents.aadharCard.includes(`:delivery/kyc/${ravi._id}/aadhar-card/`), ravi?.documents?.aadharCard);
    check('so is the driving licence', ravi?.documents?.drivingLicense?.includes(`:delivery/kyc/${ravi._id}/driving-license/`), ravi?.documents?.drivingLicense);
    check('nothing was uploaded publicly', publicCount() === 0, [...store.keys()]);

    res = await api('GET', '/admin/delivery-boys', { token: TA });
    let row = res.body?.data?.deliveryBoys?.find((b) => b.email === 'ravi@example.com');
    check('admin opens the Aadhaar card from the list', await opens(row?.documentUrls?.aadharCard, 'aadhaar of ravi'), row?.documentUrls);
    check('admin opens the licence from the list', await opens(row?.documentUrls?.drivingLicense, 'licence of ravi'));
    check('no raw reference reaches the admin’s browser', !JSON.stringify(res.body).includes('kyc-private'));
    res = await api('GET', `/admin/delivery-boys/${ravi._id}`, { token: TA });
    check('admin opens it from the detail view too', await opens(res.body?.data?.documentUrls?.aadharCard, 'aadhaar of ravi'), res.status);

    const aadhaarLink = row.documentUrls.aadharCard;
    check('a link with one character changed does not open', (await open(aadhaarLink.replace(/(kyc-files\/[\w-]+\.)(.)/, (m, a, c) => `${a}${c === 'A' ? 'B' : 'A'}`))).status === 403);
    check('the link stops working after an hour', (await later(61 * 60 * 1000, () => open(aadhaarLink))).status === 403);

    await db.collection('deliveryboys').updateOne({ _id: ravi._id }, { $set: { applicationStatus: 'approved', isActive: true } });
    res = await api('GET', '/delivery/auth/profile', { token: signAccessToken({ id: String(ravi._id), role: 'delivery' }) });
    check('the partner can open their own Aadhaar card', await opens(res.body?.data?.documents?.aadharCard, 'aadhaar of ravi'), res);
    res = await registerDelivery('amit@example.com', 'amit');
    const amit = await db.collection('deliveryboys').findOneAndUpdate({ email: 'amit@example.com' }, { $set: { applicationStatus: 'approved', isActive: true, name: ravi.documents.aadharCard } }, { returnDocument: 'after' });
    res = await api('GET', '/delivery/auth/profile', { token: signAccessToken({ id: String(amit._id), role: 'delivery' }) });
    check('another partner who puts Ravi’s reference in their name gets no link to it', res.status === 200 && res.body.data.name === '', res.body?.data?.name);

    console.log('\n── one of the two uploads fails');
    let before = store.size;
    failUploadsContaining = 'aadhaar of unlucky';
    res = await registerDelivery('unlucky@example.com', 'unlucky');
    failUploadsContaining = null;
    check('registration fails', res.status >= 400, res.status);
    check('no account is left behind', !(await db.collection('deliveryboys').findOne({ email: 'unlucky@example.com' })));
    check('the licence that did upload is removed', store.size === before, [...store.keys()]);

    // ═════════ B2B companies
    console.log('\n── a company registers');
    const upload = async (route, text) => {
        const form = new FormData();
        form.append('file', pdf(text), 'doc.pdf');
        return api('POST', `/b2b-user/auth/${route}`, { form });
    };
    const doc = async (text, route = 'upload-registration-doc') => (await upload(route, text)).body?.data;
    const agreement = await doc('agreement of acme', 'upload-agreement');
    check('the signed agreement comes back as a private link', isLink(agreement?.url), agreement);
    check('the applicant can preview it', await opens(agreement?.url, 'agreement of acme'));
    check('the older proof endpoint is private too', isLink((await doc('old endpoint', 'upload-document'))?.url));
    const d = {};
    for (const k of ['proof', 'gst', 'address', 'cheque', 'identity', 'authorisation']) d[k] = await doc(`${k} of acme`);
    check('every registration upload comes back as a private link', Object.values(d).every((x) => isLink(x?.url)), d);
    check('nothing was uploaded publicly', publicCount() === 0, [...store.keys()]);

    const payload = (slug, docs) => ({
        version: 2,
        companyData: {
            companyName: `${slug} Ltd`, businessType: 'Private Limited Company', companyRegistrationNumber: 'U12345',
            businessEmail: `${slug}@example.com`, businessPhone: '9876543210', secretKey: 'secret123',
            addressDetails: { line1: '1 Road', country: 'India', state: 'Gujarat', city: 'Surat', pincode: '395001' },
            addressProof: docs.address,
            bankDetails: { accountHolderName: slug, bankName: 'SBI', accountNumber: '123456789012', ifscCode: 'SBIN0001234', branchName: 'Main', accountType: 'Current' },
            bankDocumentType: 'cancelled_cheque', bankDocument: docs.cheque,
            gstRegistered: true, gstNumber: '24ABCDE1234F1Z5', gstDetails: { legalName: slug }, gstCertificate: docs.gst,
            companyRegistrationProof: docs.proof, acceptanceExecutionDocument: docs.agreement,
        },
        signatoryData: { fullName: 'Asha', designation: 'Director', email: `${slug}@example.com`, mobile: '9876543210', identityDocument: docs.identity, authorisationDocument: docs.authorisation, declarationAccepted: true },
        adminData: { adminName: 'Asha', adminEmail: `admin-${slug}@example.com`, adminPhone: '9876543210', password: 'Passw0rd1', confirmPassword: 'Passw0rd1' },
    });
    const acmeDocs = { ...d, agreement };
    res = await api('POST', '/b2b-user/auth/register', { json: payload('acme', acmeDocs) });
    check('registration with the links works', res.status === 201, res);
    check('the response to the applicant carries no reference', !JSON.stringify(res.body).includes('kyc-private'));
    let acme = await db.collection('b2bcompanies').findOne({ businessEmail: 'acme@example.com' });
    const companyUrls = (c) => [c.acceptanceExecutionDocument, c.gstCertificate, c.companyRegistrationProof, c.cancelledCheque, c.addressProof, c.authorisedSignatory?.identityDocument, c.authorisedSignatory?.authorisationDocument].map((x) => x?.url);
    check('all seven documents are stored as private references', companyUrls(acme).every((u) => u?.startsWith('kyc-private:') && u.includes(':b2b/kyc/')), companyUrls(acme));

    res = await api('GET', `/admin/b2b-users/${acme._id}`, { token: TA });
    let c = res.body?.data?.company;
    check('admin opens the cancelled cheque', await opens(c?.cancelledCheque?.url, 'cheque of acme'), res.status);
    check('admin opens the GST certificate', await opens(c?.gstCertificate?.url, 'gst of acme'));
    check('admin opens the registration proof', await opens(c?.companyRegistrationProof?.url, 'proof of acme'));
    check('admin opens the address proof', await opens(c?.addressProof?.url, 'address of acme'));
    check('admin opens the signatory’s identity document', await opens(c?.authorisedSignatory?.identityDocument?.url, 'identity of acme'));
    check('admin opens the authorisation document', await opens(c?.authorisedSignatory?.authorisationDocument?.url, 'authorisation of acme'));
    check('admin opens the signed agreement', await opens(c?.acceptanceExecutionDocument?.url, 'agreement of acme'));
    res = await api('GET', '/admin/b2b-users', { token: TA });
    check('admin’s list has working links too', await opens(res.body?.data?.b2bUsers?.[0]?.cancelledCheque?.url, 'cheque of acme'), res.status);

    console.log('\n── who can open a company’s files');
    const acmeAdmin = await db.collection('users').findOne({ email: 'admin-acme@example.com' });
    const TB = signAccessToken({ id: String(acmeAdmin._id), role: 'b2bAdmin', companyId: String(acme._id) });
    await db.collection('b2bcompanies').updateOne({ _id: acme._id }, { $set: { verificationStatus: 'Approved' } });
    res = await api('GET', '/b2b-user/admin/company', { token: TB });
    check('the company’s admin opens their own cheque', await opens(res.body?.data?.cancelledCheque?.url, 'cheque of acme'), res);
    check('and their signatory’s identity document', await opens(res.body?.data?.authorisedSignatory?.identityDocument?.url, 'identity of acme'));

    const empId = (await db.collection('users').insertOne({ name: 'Emp', email: 'emp@example.com', password: 'x', role: 'b2bEmployee', companyId: acme._id, isActive: true, isVerified: true })).insertedId;
    res = await api('GET', '/b2b-user/admin/company', { token: signAccessToken({ id: String(empId), role: 'b2bEmployee', companyId: String(acme._id) }) });
    check('an employee of the company gets no document or link', !/kyc-private|kyc-files/.test(JSON.stringify(res.body)), res.status);

    const otherDocs = {};
    for (const k of ['proof', 'gst', 'address', 'cheque', 'identity', 'authorisation']) otherDocs[k] = await doc(`${k} of other`);
    otherDocs.agreement = await doc('agreement of other', 'upload-agreement');
    res = await api('POST', '/b2b-user/auth/register', { json: payload('other', otherDocs) });
    check('a second company registers', res.status === 201, res.status);
    let other = await db.collection('b2bcompanies').findOne({ businessEmail: 'other@example.com' });
    res = await api('PUT', '/b2b-user/admin/company', { token: TB, json: { settings: { note: other.cancelledCheque.url } } });
    check('saving another company’s reference into your own settings gives no link to it', res.status === 200 && res.body.data.settings.note === '', res.body?.data?.settings);

    console.log('\n── registering with someone else’s file');
    const tryWith = async (slug, url) => {
        const fresh = {};
        for (const k of ['proof', 'gst', 'address', 'cheque', 'identity', 'authorisation']) fresh[k] = await doc(`${k} of ${slug}`);
        fresh.agreement = await doc(`agreement of ${slug}`, 'upload-agreement');
        fresh.cheque = { ...fresh.cheque, url };
        return api('POST', '/b2b-user/auth/register', { json: payload(slug, fresh) });
    };
    res = await tryWith('thief1', acme.cancelledCheque.url);
    check('a raw reference is refused', res.status === 400 && /upload it again/.test(res.body?.message), res);
    res = await tryWith('thief2', d.cheque.url);
    check('a link to a file another company has already claimed is refused', res.status === 400, res.status);
    res = await tryWith('thief3', [acme.cancelledCheque.url]);
    check('a reference hidden in an array is refused', res.status === 400, res.status);
    res = await tryWith('thief4', `${ORIGIN}/api/kyc-files/${Buffer.from(JSON.stringify({ ref: acme.cancelledCheque.url, exp: 9999999999 })).toString('base64url')}.forged/x.pdf`);
    check('a link we did not sign is refused', res.status === 400, res.status);
    res = await tryWith('thief5', aadhaarLink);
    check('a valid link to a delivery partner’s Aadhaar card is refused', res.status === 400, res.status);
    check('none of them created a company', (await db.collection('b2bcompanies').countDocuments({ businessEmail: /^thief/ })) === 0);

    console.log('\n── replacing a document from the company portal');
    let form = new FormData();
    form.append('docType', 'cancelledCheque');
    form.append('file', pdf('new cheque of acme'), 'cheque2.pdf');
    res = await api('PUT', '/b2b-user/admin/company/legal-document', { token: TB, form });
    check('the replacement uploads and comes back as a working link', res.status === 200 && await opens(res.body?.data?.cancelledCheque?.url, 'new cheque of acme'), res);
    acme = await db.collection('b2bcompanies').findOne({ _id: acme._id });
    check('it is stored as a private reference', acme.cancelledCheque.url.includes(':b2b/kyc/documents/cancelledCheque/'), acme.cancelledCheque.url);
    check('still nothing public', publicCount() === 0);

    console.log('\n── a saved draft, resumed later');
    const draftDoc = await doc('proof of draftco');
    res = await api('POST', '/b2b-user/auth/draft/save', { json: { email: 'draftco@example.com', currentStep: 2, data: { form: {}, docs: { companyRegistrationProof: draftDoc } } } });
    check('the draft saves', res.status === 201, res);
    const draftToken = res.body?.data?.draftToken;
    await later(3 * 86400000, async () => {
        const r = await api('POST', '/b2b-user/auth/draft/load', { json: { email: 'draftco@example.com', draftToken } });
        const link = r.body?.data?.data?.docs?.companyRegistrationProof?.url;
        check('three days later the draft comes back with a new link', isLink(link) && link !== draftDoc.url, link);
        check('and the preview opens', await opens(link, 'proof of draftco'));
        check('the link from three days ago does not', (await open(draftDoc.url)).status === 403);
        const late = {};
        for (const k of ['gst', 'address', 'cheque', 'identity', 'authorisation']) late[k] = await doc(`${k} of draftco`);
        late.agreement = await doc('agreement of draftco', 'upload-agreement');
        late.proof = draftDoc; // exactly as saved, expired link and all
        const reg = await api('POST', '/b2b-user/auth/register', { json: payload('draftco', late) });
        check('the applicant can still submit with the file from the draft', reg.status === 201, reg);
    });
    res = await api('POST', '/b2b-user/auth/draft/save', { json: { email: 'snoop@example.com', currentStep: 2, data: { form: {}, docs: { x: { url: aadhaarLink }, y: { url: acme.cancelledCheque.url } } } } });
    const snoopToken = res.body?.data?.draftToken;
    await later(2 * 3600000, async () => {
        const r = await api('POST', '/b2b-user/auth/draft/load', { json: { email: 'snoop@example.com', draftToken: snoopToken } });
        const got = r.body?.data?.data?.docs;
        check('a draft cannot be used to renew a link to an Aadhaar card', got?.x?.url === aadhaarLink, got?.x);
        check('or to get a link to a company’s cheque', !isLink(got?.y?.url), got?.y);
    });

    // ═════════ customers
    console.log('\n── a customer registers with a GST certificate');
    form = new FormData();
    for (const [k, v] of Object.entries({ name: 'Meena', email: 'meena@example.com', password: 'Passw0rd1', companyName: 'Meena Stores', gstNumber: '24ABCDE1234F1Z5' })) form.append(k, v);
    form.append('gstCertificate', pdf('gst of meena'), 'gst.pdf');
    res = await api('POST', '/user/auth/register-b2b', { form });
    let meena = await db.collection('users').findOne({ email: 'meena@example.com' });
    check('the account is created', res.status === 201 && meena, res);
    const stored = [...store.keys()].find((k) => k.includes(`|users/kyc/${meena._id}/gst-certificate/`));
    check('the certificate is uploaded privately, into the customer’s own folder', stored?.startsWith('authenticated|'), stored);
    check('nothing was uploaded publicly', publicCount() === 0);
    // the User schema has no gstCertificate field; existing records carry it as a plain database field
    const [, rt, id] = stored.split('|');
    meena.gstCertificate = `kyc-private:${rt}::${id}`;
    await db.collection('users').updateOne({ _id: meena._id }, { $set: { isVerified: true, isActive: true, gstCertificate: meena.gstCertificate } });
    res = await api('GET', '/user/auth/profile', { token: signAccessToken({ id: String(meena._id), role: 'customer' }) });
    check('so does their profile', await opens(res.body?.data?.gstCertificate, 'gst of meena'), res);
    const nosyId = (await db.collection('users').insertOne({ name: meena.gstCertificate, email: 'nosy@example.com', password: 'x', role: 'customer', isActive: true, isVerified: true })).insertedId;
    res = await api('GET', '/user/auth/profile', { token: signAccessToken({ id: String(nosyId), role: 'customer' }) });
    check('another customer who puts the reference in their name gets no link', res.status === 200 && res.body.data.name === '', res.body?.data?.name);

    // ═════════ the old public files
    console.log('\n── the database as it looks today, before the change');
    const old = {
        aadhaar: oldFile('delivery/aadhar_card/old-aadhaar.pdf'),
        licence: oldFile('delivery/driving_license/old-licence.pdf'),
        cheque: oldFile('b2b/registration_docs/old-cheque.pdf'),
        identity: oldFile('b2b/registration_docs/old-identity.pdf'),
        agreement: oldFile('b2b/agreements/old-agreement.pdf'),
        proof: oldFile('b2b/registration_proofs/old-proof.pdf'),
        gst: oldFile('b2b/documents/gstCertificate/old-gst.pdf'),
        draft: oldFile('b2b/registration_docs/old-draft.pdf'),
        customer: oldFile('users/gst_certificates/old-customer.pdf'),
    };
    oldFile('b2b/registration_docs/abandoned-long-ago.pdf');
    oldFile('b2b/registration_docs/form-still-open.pdf', ago(2));
    oldFile('delivery/aadhar_card/deleted-partner.pdf');
    oldFile('b2b/logos/x/logo.png');
    const oldBoy = new ObjectId(), oldCo = new ObjectId(), oldUser = new ObjectId();
    await db.collection('deliveryboys').insertOne({ _id: oldBoy, name: 'Old', email: 'old@example.com', password: 'x', phone: '1', applicationStatus: 'approved', isActive: true, documents: { aadharCard: old.aadhaar, drivingLicense: old.licence } });
    await db.collection('b2bcompanies').insertOne({
        _id: oldCo, companyName: 'Old Co', businessEmail: 'oldco@example.com', createdAt: new Date(),
        cancelledCheque: { url: old.cheque }, gstCertificate: { url: old.gst }, companyRegistrationProof: { url: old.proof },
        acceptanceExecutionDocument: { url: old.agreement }, authorisedSignatory: { identityDocument: { url: old.identity } },
    });
    await db.collection('b2bregistrationdrafts').insertOne({ email: 'olddraft@example.com', status: 'Draft', data: { docs: { addressProof: { url: old.draft, fileName: 'a.pdf' } } }, expiresAt: new Date(Date.now() + 86400000 * 20) });
    await db.collection('users').insertOne({ _id: oldUser, name: 'Old User', email: 'olduser@example.com', password: 'x', role: 'customer', isActive: true, isVerified: true, gstCertificate: old.customer });
    const snapshot = async () => JSON.stringify([
        await db.collection('deliveryboys').find().sort({ _id: 1 }).toArray(),
        await db.collection('b2bcompanies').find().sort({ _id: 1 }).toArray(),
        await db.collection('b2bregistrationdrafts').find().sort({ _id: 1 }).toArray(),
        await db.collection('users').find().sort({ _id: 1 }).toArray(),
    ]);
    const original = await snapshot();
    const originalStore = new Set(store.keys());

    console.log('\n── check');
    let r = await migration.inspect();
    const scope = (name) => r.byScope.find((s) => s.scope === name);
    check('two public files for delivery partners', scope('delivery').toMove === 2, scope('delivery'));
    check('six for B2B, including the one in a saved draft', scope('b2b').toMove === 6, scope('b2b'));
    check('one for customers', scope('customers').toMove === 1, scope('customers'));
    check('one unused Aadhaar card from a deleted partner', scope('delivery').unreferenced === 1, scope('delivery'));
    check('only the old abandoned B2B file counts as unused, not the two-day-old one', JSON.stringify(r.unreferenced.filter((f) => f.scope === 'b2b').map((f) => f.publicId)) === '["b2b/registration_docs/abandoned-long-ago.pdf"]', r.unreferenced);
    check('checking changed nothing', (await snapshot()) === original && store.size === originalStore.size);

    console.log('\n── Aadhaar cards and licences first');
    let s = await migration.move({ only: 'delivery' });
    check('both move', s.failed.length === 0 && s.moved === 2, s);
    let boy = await db.collection('deliveryboys').findOne({ _id: oldBoy });
    check('the Aadhaar card is private now', boy.documents.aadharCard.includes(`:delivery/kyc/${oldBoy}/migrated/`), boy.documents.aadharCard);
    check('B2B was not touched', (await db.collection('b2bcompanies').findOne({ _id: oldCo })).cancelledCheque.url === old.cheque);
    check('customers were not touched', (await db.collection('users').findOne({ _id: oldUser })).gstCertificate === old.customer);
    res = await api('GET', `/admin/delivery-boys/${oldBoy}`, { token: TA });
    check('admin opens the moved Aadhaar card', await opens(res.body?.data?.documentUrls?.aadharCard, 'old-aadhaar.pdf'), res.status);
    s = await migration.lock({ only: 'delivery' });
    check('lock works for delivery alone, while B2B is still waiting', s.failed.length === 0 && s.locked === 3, s);
    check('the old public Aadhaar link is dead', !isPublic('delivery/aadhar_card/old-aadhaar.pdf'));
    check('so is the old licence link', !isPublic('delivery/driving_license/old-licence.pdf'));
    check('so is the Aadhaar card of the deleted partner', !isPublic('delivery/aadhar_card/deleted-partner.pdf'));
    check('B2B files are still public', isPublic('b2b/registration_docs/old-cheque.pdf') && isPublic('b2b/registration_docs/abandoned-long-ago.pdf'));
    res = await api('GET', `/admin/delivery-boys/${oldBoy}`, { token: TA });
    check('admin still opens it after the lock', await opens(res.body?.data?.documentUrls?.aadharCard, 'old-aadhaar.pdf'));

    console.log('\n── then B2B');
    let error = await migration.lock({ only: 'b2b' }).then(() => null, (e) => e.message);
    check('lock is refused before B2B is moved', error?.includes('have not been moved yet'), error);
    s = await migration.move({ only: 'b2b' });
    check('all six move', s.failed.length === 0 && s.moved === 6, s);
    res = await api('GET', `/admin/b2b-users/${oldCo}`, { token: TA });
    c = res.body?.data?.company;
    check('admin opens the moved cheque', await opens(c?.cancelledCheque?.url, 'old-cheque.pdf'), res.status);
    check('admin opens the moved GST certificate', await opens(c?.gstCertificate?.url, 'old-gst.pdf'));
    check('admin opens the moved registration proof', await opens(c?.companyRegistrationProof?.url, 'old-proof.pdf'));
    check('admin opens the moved agreement', await opens(c?.acceptanceExecutionDocument?.url, 'old-agreement.pdf'));
    check('admin opens the moved identity document', await opens(c?.authorisedSignatory?.identityDocument?.url, 'old-identity.pdf'));
    let draft = await db.collection('b2bregistrationdrafts').findOne({ email: 'olddraft@example.com' });
    check('the file in the saved draft is private too', draft.data.docs.addressProof.url.startsWith('kyc-private:'), draft.data.docs);
    // resume that draft the way the app does
    const { createHash } = await import('crypto');
    await db.collection('b2bregistrationdrafts').updateOne({ _id: draft._id }, { $set: { tokenHash: createHash('sha256').update('resume-me').digest('hex') } });
    res = await api('POST', '/b2b-user/auth/draft/load', { json: { email: 'olddraft@example.com', draftToken: 'resume-me' } });
    check('resuming that draft gives a working preview', await opens(res.body?.data?.data?.docs?.addressProof?.url, 'old-draft.pdf'), res);
    await db.collection('b2bregistrationdrafts').updateOne({ _id: draft._id }, { $unset: { tokenHash: '' } });
    s = await migration.lock({ only: 'b2b' });
    check('lock works', s.failed.length === 0 && s.locked === 7, s);
    check('the abandoned file is private', !isPublic('b2b/registration_docs/abandoned-long-ago.pdf'));
    check('the file from a form that may still be open is left alone', isPublic('b2b/registration_docs/form-still-open.pdf') && s.tooNew === 1, s.tooNew);
    check('the company logo is left alone', isPublic('b2b/logos/x/logo.png'));

    console.log('\n── then customers');
    s = await migration.move({ only: 'customers' });
    check('the certificate moves', s.failed.length === 0 && s.moved === 1, s);
    res = await api('GET', '/user/auth/profile', { token: signAccessToken({ id: String(oldUser), role: 'customer' }) });
    check('the customer opens the moved certificate', await opens(res.body?.data?.gstCertificate, 'old-customer.pdf'), res);
    s = await migration.lock({ only: 'customers' });
    check('the old public link is dead', s.failed.length === 0 && !isPublic('users/gst_certificates/old-customer.pdf'), s);

    console.log('\n── all of it can be taken back');
    error = await migration.undo({ only: 'delivery' }).then(() => null, (e) => e.message);
    check('undo is refused while locked', error?.includes('Run "unlock" first'), error);
    s = await migration.unlock({ only: 'delivery' });
    check('unlocking delivery touches only delivery', s.unlocked === 3 && !isPublic('b2b/registration_docs/old-cheque.pdf') && !isPublic('users/gst_certificates/old-customer.pdf'), s);
    await migration.unlock();
    check('unlock makes every original public again', [...originalStore].every((k) => store.has(k)));
    await migration.undo();
    check('undo puts the database back exactly as it was', (await snapshot()) === original);
    check('and removes the private copies', store.size === originalStore.size, [...store.keys()].filter((k) => !originalStore.has(k)));

    console.log('\n── the command line');
    const run = (...args) => new Promise((resolve) => {
        execFile(process.execPath, ['scripts/make-kyc-files-private.mjs', ...args], {
            cwd: BACKEND, timeout: 60000,
            env: { ...process.env, CLOUDINARY_CLOUD_NAME: 'testcloud', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x', CLOUDINARY_URL: '' },
        }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, out: `${stdout}\n${stderr}` }));
    });
    // without --confirm, so it stops before it would list the (fake) Cloudinary account
    let cli = await run('move', '--only=delivery');
    check('--only=delivery says which files it is about to work on', cli.code === 1 && cli.out.includes("Delivery partners' Aadhaar cards and licences") && cli.out.includes('Nothing was done'), cli.out);
    cli = await run('move', '--confirm', '--only=everything', `--api=${ORIGIN}`);
    check('a mistyped --only is refused, not treated as everything', cli.code === 1 && cli.out.includes('Usage:'), cli.out);
    cli = await run('move', '--confirm', '--only=b2b', '--vendor=a@example.com', `--api=${ORIGIN}`);
    check('--only and --vendor together are refused', cli.code === 1 && cli.out.includes('Usage:'), cli.out);
    const vendorOnlyServer = http.createServer((req, res2) => { res2.writeHead(403, { 'Content-Type': 'application/json' }); res2.end('{"message":"This link has expired."}'); });
    await new Promise((r2) => vendorOnlyServer.listen(0, '127.0.0.1', r2));
    cli = await run('move', '--confirm', '--only=delivery', `--api=http://127.0.0.1:${vendorOnlyServer.address().port}`);
    check('move is refused against a server that only knows about vendor files', cli.code === 1 && cli.out.includes('Deploy the new backend first'), cli.out);
    vendorOnlyServer.close();
    check('none of that changed the database', (await snapshot()) === original);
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
