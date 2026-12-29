// Usage (from /backend): node tests/b2bAgreementTemplateE2E.mjs
// B2B "download template -> sign -> upload" flow: admin publishes/changes the template, applicants always get
// the right (latest, B2B-only) one, the signed copy records which version it was signed against, and an
// applicant holding an outdated template is told to download the new one.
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
process.env.MONGO_URI = mem.getUri('ple_b2b_agreement');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

const realLog = console.log;
const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    const id = `${opts.folder}/f${n++}`;
    return { secure_url: `https://res.cloudinary.test/${id}`, public_id: id, resource_type: 'raw' };
};
cloudinary.uploader.destroy = async () => ({ result: 'ok' });

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;
const Admin = (await imp('models/Admin.model.js')).default;
const B2BCompany = (await imp('models/B2BCompany.model.js')).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    realLog(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const call = async (token, method, p, { json, form } = {}) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: form || (json ? JSON.stringify(json) : undefined),
    });
    let body = null;
    try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data, msg: `${res.status} ${body?.message}` };
};
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const TMP = path.join(BACKEND, 'uploads', 'tmp');
const tmpAtStart = fs.readdirSync(TMP).length;

const adminId = (await Admin.collection.insertOne({ name: 'sa', email: 'sa@example.com', password: 'x', role: 'superadmin', isActive: true, status: 'active' })).insertedId;
const TA = signAccessToken({ id: String(adminId), role: 'superadmin' });

const uploadTemplate = (key, name = 'tpl.pdf') => {
    const form = new FormData();
    form.append('templateKey', key);
    form.append('file', new Blob([PDF], { type: 'application/pdf' }), name);
    return call(TA, 'POST', '/admin/b2b-users/agreement-templates', { form });
};
const active = (key) => call(null, 'GET', `/agreement-template/active${key ? `?templateKey=${key}` : ''}`);
const uploadSigned = (templateId) => {
    const form = new FormData();
    if (templateId) form.append('templateId', templateId);
    form.append('file', new Blob([PDF], { type: 'application/pdf' }), 'signed.pdf');
    return call(null, 'POST', '/b2b-user/auth/upload-agreement', { form });
};

realLog('── No template yet');
let r = await active();
check('Public endpoint returns nothing', r.status === 200 && r.data === null, r.data);

realLog('\n── Admin publishes templates');
r = await uploadTemplate('B2B_ACCEPTANCE_EXECUTION', 'b2b-v1.pdf');
const T1 = r.data;
check('B2B template v1 published', r.status === 201 && T1.version === 1 && T1.status === 'Active', r.msg);
r = await uploadTemplate('VENDOR_AGREEMENT', 'vendor.pdf');
check('Vendor/Delivery tabs are gone: a Vendor template cannot be uploaded here', r.status === 400, r.msg);
const cfgs = await call(TA, 'GET', '/admin/b2b-users/agreement-templates/configs');
check('Only the B2B template is configurable on this page', cfgs.data.length === 1 && cfgs.data[0].key === 'B2B_ACCEPTANCE_EXECUTION', cfgs.data.map((c) => c.key));
r = await active();
check('B2B applicants get the B2B template', r.data?._id === T1._id, r.data?.fileName);

realLog('\n── Admin replaces it');
r = await uploadTemplate('B2B_ACCEPTANCE_EXECUTION', 'b2b-v2.pdf');
const T2 = r.data;
check('v2 published', r.status === 201 && T2.version === 2, r.msg);
r = await active();
check('Applicants now see v2', r.data?._id === T2._id && r.data.version === 2, r.data?.fileName);
const list = await call(TA, 'GET', '/admin/b2b-users/agreement-templates');
check('v1 kept, inactive; only one active', list.data.filter((t) => t.templateKey === 'B2B_ACCEPTANCE_EXECUTION' && t.status === 'Active').length === 1 && list.data.some((t) => t._id === T1._id && t.status === 'Inactive'), list.data.map((t) => `${t.templateKey}:${t.version}:${t.status}`));
r = await call(TA, 'PATCH', `/admin/b2b-users/agreement-templates/${T1._id}/status`, { json: { status: 'Active' } });
r = await active();
check('Admin can switch back to v1', r.data?._id === T1._id, r.data?.version);
await call(TA, 'PATCH', `/admin/b2b-users/agreement-templates/${T2._id}/status`, { json: { status: 'Active' } });

realLog('\n── Signed copy upload');
const before = fs.readdirSync(TMP).length;
r = await uploadSigned(T1._id);
check('Applicant holding the OLD template is told to download again', r.status === 409 && /updated/.test(r.body?.message), r.msg);
check('...and no temp file is left behind', fs.readdirSync(TMP).length === before, fs.readdirSync(TMP).length - before);
r = await uploadSigned(T2._id);
check('Applicant with the current template is accepted', r.status === 200 && r.data?.templateVersion === 2 && String(r.data?.templateId) === T2._id, r.msg);
const signedDoc = r.data;
r = await uploadSigned(null);
check('Older client with no templateId still works, stamped with current', r.status === 200 && r.data?.templateVersion === 2, r.msg);

realLog('\n── Registration records the version');
const registerBody = (email, doc) => ({
    companyData: { companyName: 'Acme Traders', gstNumber: '27ABCDE1234F1Z5', businessEmail: email, businessPhone: '9876543210', businessAddress: '1 Main Rd, Pune', businessType: 'Proprietorship', secretKey: 'S3cr3t!', acceptanceExecutionDocument: doc },
    adminData: { adminName: 'Asha Rao', adminEmail: `admin-${email}`, adminPhone: '9876543211', password: 'Secret#123' },
    employees: [],
});
r = await call(null, 'POST', '/b2b-user/auth/register', { json: registerBody('acme@example.com', { ...signedDoc, templateVersion: 99, templateUrl: 'https://evil.example.com/x.pdf' }) });
check('Registration accepted', r.status === 201 || r.status === 200, r.msg + ' ' + JSON.stringify(r.body?.errors));
let company = await B2BCompany.findOne({ businessEmail: 'acme@example.com' }).lean();
check('Company stores template v2 from OUR records, not what the client claimed', company?.acceptanceExecutionDocument?.templateVersion === 2 && company.acceptanceExecutionDocument.templateUrl === T2.url, company?.acceptanceExecutionDocument);

realLog('\n── Admin changes the template after signing');
const T3 = (await uploadTemplate('B2B_ACCEPTANCE_EXECUTION', 'b2b-v3.pdf')).data;
r = await active();
check('New applicants get v3', r.data?._id === T3._id, r.data?.version);
company = await B2BCompany.findOne({ businessEmail: 'acme@example.com' }).lean();
check('Acme still shows it signed v2 (admin can open the exact file)', company.acceptanceExecutionDocument.templateVersion === 2 && !!company.acceptanceExecutionDocument.templateUrl, company.acceptanceExecutionDocument.templateVersion);

realLog('\n── Template switched off / deleted: no wrong stand-in');
await call(TA, 'PATCH', `/admin/b2b-users/agreement-templates/${T3._id}/status`, { json: { status: 'Inactive' } });
r = await active();
check('No B2B template active -> nothing returned (NOT the Vendor agreement)', r.status === 200 && r.data === null, r.data?.templateKey);
r = await uploadSigned(T3._id);
check('Signed upload with no active template still works (nothing to compare)', r.status === 200, r.msg);

realLog('\n── Documents must be files we hold');
r = await call(null, 'POST', '/b2b-user/auth/register', { json: registerBody('outside@example.com', { url: 'https://evil.example.com/fake.pdf', fileName: 'fake.pdf' }) });
check('A link to some outside website is refused', r.status === 400 && /could not be verified/.test(r.body?.message), r.msg);
check('...and no company was created', !(await B2BCompany.findOne({ businessEmail: 'outside@example.com' })), 'none');
r = await call(null, 'POST', '/b2b-user/auth/register', { json: registerBody('http@example.com', { url: 'http://res.cloudinary.com/x/raw/upload/a.pdf', fileName: 'a.pdf' }) });
check('Plain http is refused too', r.status === 400, r.msg);
r = await call(null, 'POST', '/b2b-user/auth/register', { json: registerBody('legacy@example.com', { url: 'https://res.cloudinary.com/demo/raw/upload/old/a.pdf', fileName: 'a.pdf' }) });
check('A file on our own media host (uploaded before private storage) is still accepted', r.status === 201, r.msg);

realLog('\n── Admin deletes a version');
r = await call(TA, 'DELETE', `/admin/b2b-users/agreement-templates/${T1._id}`);
check('Delete works', r.status === 200, r.msg);

check('No temp files left behind overall', fs.readdirSync(TMP).length === tmpAtStart, fs.readdirSync(TMP).length - tmpAtStart);
realLog(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
server.close(); await mongoose.disconnect(); await mem.stop(); process.exit(fail ? 1 : 0);
