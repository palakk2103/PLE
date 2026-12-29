// Usage (from /backend): node tests/chatReportAndRoutingE2E.mjs
// Verifies unique Chat IDs (chatCode), chat report -> admin notification & dashboard visibility,
// phone-number moderation -> violation & notification, and category-wise email routing.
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
process.env.MONGO_URI = mem.getUri('ple_chat_report_routing');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: 'x',
    SMTP_PASS: 'x',
    FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '',
    SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'development',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Admin', 'Vendor', 'User', 'VendorChatThread', 'AdminManagedVendorThread', 'ManagedVendorUser', 'Notification', 'ChatReport', 'ChatViolation']) {
    M[x] = (await imp(`models/${x}.model.js`)).default;
}

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const req = async (method, token, p, body) => {
    const res = await fetch(BASE + p, {
        method,
        headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, body: json, data: json?.data };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const adminDoc = await M.Admin.create({ name: 'Super Admin', email: 'super@ple.test', password: pw, role: 'superadmin', isActive: true });
const vendorDoc = await M.Vendor.create({ name: 'All is well Owner', email: 'alliswell@ple.test', password: pw, storeName: 'All is well', status: 'approved', isActive: true });
const userDoc = await M.User.create({ name: 'Test Customer', email: 'cust@ple.test', password: pw, role: 'customer', isActive: true, isVerified: true });

const adminToken = signAccessToken({ id: String(adminDoc._id), role: 'superadmin', email: adminDoc.email });
const userToken = signAccessToken({ id: String(userDoc._id), role: 'customer', email: userDoc.email });

// 1. Unique chatCode on VendorChatThread
const thread = await M.VendorChatThread.create({
    vendorId: vendorDoc._id,
    customerUserId: userDoc._id,
    customerName: 'Test Customer',
});
check('VendorChatThread auto-generates CHT-xxxxxx chatCode', /^CHT-\d{6}$/.test(thread.chatCode || ''), thread.chatCode);

// 2. Unique chatCode on AdminManagedVendorThread
const mvUser = await M.ManagedVendorUser.create({
    name: 'MV',
    phone: '9999999999',
    username: 'mv1',
    password: pw,
    shopId: new mongoose.Types.ObjectId(),
    createdBy: adminDoc._id,
});
const mvThread = await M.AdminManagedVendorThread.create({ adminId: adminDoc._id, managedVendorId: mvUser._id });
check('AdminManagedVendorThread auto-generates MCH-xxxxxx chatCode', /^MCH-\d{6}$/.test(mvThread.chatCode || ''), mvThread.chatCode);

// 3. Phone number blocked + logged + admin notification
const blockRes = await req('POST', userToken, `/user/chat/vendor/threads/${thread._id}/messages`, { message: '9844543555' });
check('Phone number 9844543555 blocked with 422', blockRes.status === 422 && blockRes.body?.code === 'MESSAGE_BLOCKED', { status: blockRes.status, body: blockRes.body });

const violRes = await req('GET', adminToken, '/admin/chat-moderation/violations');
check('Violation returned in admin list with chatCode', violRes.status === 200 && violRes.data?.violations?.length === 1 && violRes.data.violations[0].chatCode === thread.chatCode, violRes.data?.violations?.[0]?.chatCode);

// 4. Customer submits chat report -> appears in admin reports + stats + notification
const repSubmit = await req('POST', userToken, `/user/chat/vendor/threads/${thread._id}/report`, {
    reason: 'SCAM_FRAUD',
    details: 'Suspected scam or fake product test',
});
check('Customer report submitted (201)', repSubmit.status === 201, repSubmit.status);

// Allow async notification creation
await new Promise((r) => setTimeout(r, 150));

const repList = await req('GET', adminToken, '/admin/chat-moderation/reports');
const firstReport = repList.data?.reports?.[0];
check('Report appears in admin reports with chatCode and storeName', repList.status === 200 && firstReport?.chatCode === thread.chatCode && firstReport?.storeName === 'All is well', {
    chatCode: firstReport?.chatCode,
    storeName: firstReport?.storeName,
    reason: firstReport?.reason,
});

const statsRes = await req('GET', adminToken, '/admin/chat-moderation/stats');
check('Stats openReports = 1 and totalViolations = 1', statsRes.status === 200 && statsRes.data?.openReports === 1 && statsRes.data?.totalViolations === 1, statsRes.data);

const adminNotifs = await M.Notification.find({ recipientType: 'admin', type: 'chat' }).lean();
check('Admin notifications created for report & violation', adminNotifs.length >= 2, adminNotifs.length);

// 5. Search thread by chatCode in Admin Chat Hub
const hubSearch = await req('GET', adminToken, `/admin/chat-hub/threads?search=${encodeURIComponent(thread.chatCode)}`);
check('Admin Chat Hub finds thread by chatCode', hubSearch.status === 200 && hubSearch.data?.threads?.length === 1 && hubSearch.data.threads[0].chatCode === thread.chatCode, hubSearch.data?.threads?.[0]?.chatCode);

// 6. Email Routing GET / PUT
const putRouting = await req('PUT', adminToken, '/admin/chat-moderation/routing', {
    defaultEmails: 'compliance@ple.com',
    categoryEmails: {
        SCAM_FRAUD: 'fraud@ple.com, legal@ple.com',
        SPAM: 'spam@ple.com',
    },
});
check('Moderation email routing saved (200)', putRouting.status === 200, putRouting.status);

const getRouting = await req('GET', adminToken, '/admin/chat-moderation/routing');
check('Moderation email routing retrieved accurately', getRouting.status === 200 && getRouting.data?.defaultEmails?.[0] === 'compliance@ple.com' && getRouting.data?.categoryEmails?.SCAM_FRAUD?.length === 2, getRouting.data);

console.log(`\nSUMMARY ${JSON.stringify({ PASS: pass, FAIL: fail })}`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail > 0 ? 1 : 0);
