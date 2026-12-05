// Usage (from /backend): node tests/rfqFlowBugsE2E.mjs
// Bugs found in the B2B RFQ flows (managed, owner-routed, Super Admin-raised, Direct RFQ), one check each.
// Real Express app + Socket.io + in-memory MongoDB.
process.env.TZ = 'UTC';
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const reqF = createRequire(path.resolve(BACKEND, '../frontend/package.json'));
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const { io: ioClient } = reqF('socket.io-client');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_rfq_flow_bugs');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { initSocket } = await imp('config/socket.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
initSocket(server);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}/api`;

const M = {};
for (const n of ['User', 'Admin', 'Vendor', 'Product', 'Notification', 'B2BCompany', 'RFQ', 'ManagedShop', 'DirectRFQ', 'PurchaseOrder']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sockets = [];
const connect = (token) => new Promise((resolve, reject) => {
    const s = ioClient(`http://127.0.0.1:${PORT}`, { auth: { token }, transports: ['websocket'], forceNew: true });
    s.events = [];
    s.onAny((ev, payload) => s.events.push({ ev, payload }));
    s.on('connect', () => resolve(s));
    s.on('connect_error', reject);
    sockets.push(s);
});
const got = async (s, ev, pred = () => true, ms = 1500) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
        const hit = s.events.find((e) => e.ev === ev && pred(e.payload));
        if (hit) return hit.payload;
        await sleep(50);
    }
    return null;
};
const notes = (filter) => M.Notification.find(filter).lean();

// ── seed
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', verificationStatus: 'Approved', status: 'Active' });
const NO_ADMIN_CO = await ins(M.B2BCompany, { companyName: 'Orphan Co', businessEmail: 'orphan@example.com', verificationStatus: 'Approved', status: 'Active' });
const B2B_ADMIN = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const EMP = await ins(M.User, { name: 'Ravi Staff', email: 'ravi@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000011' });
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@example.com', password: pw, role: 'admin', isActive: true, status: 'active' });
const mkVendor = (name) => ins(M.Vendor, { name: `${name} Owner`, storeName: name, email: `${name.replace(/\s/g, '').toLowerCase()}@example.com`, password: pw, status: 'approved', isVerified: true, isActive: true });
const V = await mkVendor('Volt Supplies');
const V3 = await mkVendor('Lumen Lighting');
const SHOP = await ins(M.ManagedShop, { name: 'PLE Electronics Hub', status: 'active' });
const mkProduct = (name, extra) => ins(M.Product, { name, slug: name.toLowerCase().replace(/\s/g, '-'), price: 500, stockQuantity: 100, isActive: true, isVisible: true, approvalStatus: 'approved', ...extra });
const P_V = await mkProduct('Office Chair', { vendorId: V });
const P_V3 = await mkProduct('Desk Lamp', { vendorId: V3 });
const P_SHOP = await mkProduct('Hub Router', { shopId: SHOP, listingType: 'admin_managed_listing' });

const tok = (id, role, extra = {}) => signAccessToken({ id: String(id), role, ...extra });
const T = {
    b2bAdmin: tok(B2B_ADMIN, 'b2bAdmin', { email: 'asha@example.com', companyId: String(COMPANY) }),
    emp: tok(EMP, 'b2bEmployee', { email: 'ravi@example.com', companyId: String(COMPANY) }),
    vendor: tok(V, 'vendor'),
    vendor3: tok(V3, 'vendor'),
    admin: tok(ADMIN, 'admin'),
};
const rfqBody = (extra) => ({ quantity: 10, targetPrice: 450, requirementDetails: 'Need for new office', status: 'Submitted', ...extra });

const PENDING_V = await ins(M.Vendor, { name: 'Pending Owner', storeName: 'Pending Store', email: 'pending@example.com', password: pw, status: 'pending', isActive: true });
const EMP2 = await ins(M.User, { name: 'Neha Colleague', email: 'neha@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000012' });
T.emp2 = tok(EMP2, 'b2bEmployee', { email: 'neha@example.com', companyId: String(COMPANY) });
console.log('In-memory DB ready.\n');

// Brokered RFQ with two invited vendors; Lumen declines (a Rs 0 "Rejected" entry), Volt quotes.
const br = (await api(T.b2bAdmin, 'POST', '/b2b-user/admin/rfq', rfqBody({ customProductName: 'Brokered widget' }))).data;
await api(T.admin, 'POST', `/admin/rfq/${br._id}/assign-vendors`, { vendorIds: [String(V), String(V3)] });
await api(T.vendor, 'POST', `/vendor/rfq/${br._id}/quote`, { unitPrice: 100, totalPrice: 1000, deliveryTime: '7 days' });
await api(T.vendor3, 'POST', `/vendor/rfq/${br._id}/reject`, { notes: 'No capacity' });

// 1. Admin can pick a vendor that declined (its Rs 0 entry) as the winning quote
{
    const r = await api(T.admin, 'POST', `/admin/rfq/${br._id}/select-vendor`, { vendorId: String(V3) });
    check('BUG-1 Super Admin cannot select a declined (Rs 0) quote', r.status === 400, `${r.status} ${r.body?.message}`);
}

// 2. Admin can "select a vendor" on an RFQ routed to the product owner (only the owner quotes there)
const own = (await api(T.emp, 'POST', '/b2b-user/admin/rfq', rfqBody({ productId: String(P_V) }))).data;
await api(T.vendor, 'POST', `/vendor/rfq/${own._id}/quote`, { unitPrice: 440, totalPrice: 4400, deliveryTime: '5 days' });
{
    const r = await api(T.admin, 'POST', `/admin/rfq/${own._id}/select-vendor`, { vendorId: String(V) });
    check('BUG-2 Super Admin cannot run vendor selection on an owner-routed RFQ', r.status === 400, `${r.status} ${r.body?.message}`);
}

// 3. Admin status endpoint accepts any status: can mark "Purchase Order Generated" with no PO, or approve an owner-routed RFQ
{
    const po = await api(T.admin, 'POST', `/admin/rfq/${br._id}/status`, { status: 'Purchase Order Generated' });
    check('BUG-3a Super Admin cannot jump an RFQ to "Purchase Order Generated" by hand', po.status === 400, `${po.status} ${po.body?.message}`);
    const ap = await api(T.admin, 'POST', `/admin/rfq/${own._id}/status`, { status: 'Approved' });
    check('BUG-3b Super Admin cannot "approve" an RFQ routed to a vendor', ap.status === 400, `${ap.status} ${ap.body?.message}`);
    const junk = await api(T.admin, 'POST', `/admin/rfq/${br._id}/status`, { status: 'Whatever' });
    check('BUG-3c Unknown status refused with 400', junk.status === 400, `${junk.status}`);
}

// 4. A selected vendor can still decline afterwards, and the company's confirm then silently buys from another vendor
{
    await api(T.admin, 'POST', `/admin/rfq/${br._id}/select-vendor`, { vendorId: String(V) });
    await api(T.admin, 'POST', `/admin/rfq/${br._id}/submit-b2b-approval`);
    const r = await api(T.vendor, 'POST', `/vendor/rfq/${br._id}/reject`, { notes: 'changed my mind' });
    check('BUG-4 A vendor cannot decline once its quote is selected for the buyer', r.status === 409, `${r.status} ${r.body?.message}`);
}

// 5. confirm-quote falls back to "cheapest quote" when none is selected
{
    const doc = await M.RFQ.findById(br._id);
    doc.quotations.forEach((q) => { if (q.status === 'Selected') q.status = 'Submitted'; });
    doc.status = 'Awaiting B2B Approval';
    await doc.save();
    const r = await api(T.b2bAdmin, 'POST', `/b2b-user/admin/rfq/${br._id}/confirm-quote`, {});
    check('BUG-5 Confirming with no selected quote is refused (no silent cheapest pick)', r.status === 400 && !(await M.PurchaseOrder.exists({ rfqId: br._id })), `${r.status} ${r.body?.message}`);
}

// 6. Super Admin sees company drafts (not yet sent to anyone)
const draft = (await api(T.b2bAdmin, 'POST', '/b2b-user/admin/rfq', rfqBody({ customProductName: 'Private draft', status: 'Draft' }))).data;
{
    const list = await api(T.admin, 'GET', '/admin/rfq');
    const det = await api(T.admin, 'GET', `/admin/rfq/${draft._id}`);
    check('BUG-6 Company drafts are not shown to the Super Admin', !list.data?.some((r) => String(r._id) === String(draft._id)) && det.status === 404, `${det.status}`);
}

// 7. Messages can be posted on a draft (nobody is routed yet) or a rejected RFQ
{
    const d = await api(T.b2bAdmin, 'POST', `/b2b-user/admin/rfq/${draft._id}/message`, { message: 'hello?' });
    const rej = (await api(T.b2bAdmin, 'POST', '/b2b-user/admin/rfq', rfqBody({ customProductName: 'To reject' }))).data;
    await api(T.admin, 'POST', `/admin/rfq/${rej._id}/status`, { status: 'Rejected' });
    const r = await api(T.b2bAdmin, 'POST', `/b2b-user/admin/rfq/${rej._id}/message`, { message: 'still there?' });
    check('BUG-7 No messages on a draft or a rejected RFQ', d.status === 400 && r.status === 400, [d.status, r.status]);
}

// 8. The company can edit / withdraw an RFQ the Super Admin raised for it, silently re-routing it
const raised = (await api(T.admin, 'POST', '/admin/rfq', { companyId: String(COMPANY), shopId: String(SHOP), productId: String(P_SHOP), quantity: 5, targetPrice: 900 })).data;
{
    const e = await api(T.b2bAdmin, 'PUT', `/b2b-user/admin/rfq/${raised._id}`, { productId: String(P_V), quantity: 9 });
    const w = await api(T.b2bAdmin, 'POST', `/b2b-user/admin/rfq/${raised._id}/withdraw`);
    const doc = await M.RFQ.findById(raised._id).lean();
    check('BUG-8 Company cannot edit a Super Admin-raised RFQ; withdrawing cancels it instead of turning it into a company draft', e.status === 400 && w.status === 200 && doc.targetName === 'PLE Electronics Hub' && doc.status === 'Rejected' && doc.initiatedBy?.role === 'SuperAdmin', [e.status, w.status, doc.targetName, doc.status]);
    check('  the Super Admin is told the buyer cancelled it', !!(await M.Notification.findOne({ recipientType: 'admin', title: 'RFQ cancelled by buyer' }).lean()), 'notified');
}

// 9. Spam flag is only kept in the browser; there is no way to save it
{
    const r = await api(T.admin, 'POST', `/admin/rfq/${own._id}/flag`, { flagged: true, reason: 'Fake buyer' });
    const doc = await M.RFQ.findById(own._id).lean();
    check('BUG-9 Super Admin can flag an RFQ as spam and it is saved', r.status === 200 && doc.spamFlag?.flagged === true && doc.spamFlag?.reason === 'Fake buyer', [r.status, doc.spamFlag]);
    const b = await api(T.emp, 'GET', `/b2b-user/admin/rfq/${own._id}`);
    const v = (await api(T.vendor, 'GET', '/vendor/rfq')).data?.find((x) => String(x._id) === String(own._id));
    const leaks = (o) => !!o?.spamFlag || JSON.stringify(o?.approvalHistory || []).includes('Fake buyer');
    check('BUG-9b The spam flag and its reason are hidden from the buyer and the vendor', b.status === 200 && !leaks(b.data) && v && !leaks(v), [leaks(b.data), leaks(v)]);
}

// 10. Company admin never sees employees' Direct RFQs, so it cannot approve them
const d1 = (await api(T.emp, 'POST', '/b2b-user/employee/direct-rfq', { vendorId: String(V), customProductName: 'Cables', quantity: 10, targetPrice: 50 })).data;
{
    const mine = await api(T.b2bAdmin, 'GET', '/b2b-user/employee/direct-rfq');
    check('BUG-10 Company admin sees the Direct RFQs of the company\'s employees', mine.data?.some((x) => String(x._id) === String(d1?._id)), mine.data?.length);
    const other = await api(T.emp2, 'GET', '/b2b-user/employee/direct-rfq');
    check('  (a colleague still only sees their own)', !other.data?.some((x) => String(x._id) === String(d1?._id)), other.data?.length);
}

// 11. Direct RFQ to a bad / unapproved vendor
{
    const bad = await api(T.emp, 'POST', '/b2b-user/employee/direct-rfq', { vendorId: 'nope', customProductName: 'x', quantity: 1, targetPrice: 5 });
    const pend = await api(T.emp, 'POST', '/b2b-user/employee/direct-rfq', { vendorId: String(PENDING_V), customProductName: 'x', quantity: 1, targetPrice: 5 });
    const ghost = await api(T.emp, 'POST', '/b2b-user/employee/direct-rfq', { vendorId: String(new mongoose.Types.ObjectId()), customProductName: 'x', quantity: 1, targetPrice: 5 });
    check('BUG-11 Direct RFQ only to an existing, approved vendor', bad.status === 400 && pend.status === 400 && ghost.status === 400, [bad.status, pend.status, ghost.status]);
    const noPrice = await api(T.emp, 'POST', '/b2b-user/employee/direct-rfq', { vendorId: String(V), customProductName: 'x', quantity: 1 });
    check('BUG-11b Missing target price gives a clear 400', noPrice.status === 400 && /target price/i.test(noPrice.body?.message || ''), `${noPrice.status} ${noPrice.body?.message}`);
}

// 12. Direct RFQ live message has no id/time (screens cannot de-duplicate it) and a company admin is labelled "Employee"
{
    const vs = await connect(T.vendor);
    vs.emit('join_rfq_room', String(d1._id));
    await sleep(300);
    const r = await api(T.b2bAdmin, 'POST', `/b2b-user/employee/direct-rfq/${d1._id}/message`, { message: 'Admin here, any update?' });
    const live = await got(vs, 'new_message', (p) => /Admin here/.test(p.message?.message || ''));
    check('BUG-12a Live Direct RFQ message carries its id and time', !!live?.message?._id && !!live?.message?.createdAt, live?.message && Object.keys(live.message));
    check('BUG-12b A company admin\'s Direct RFQ message is labelled Company Admin', r.data?.senderRole === 'Company Admin' && r.data?.senderOrg === 'Acme Traders', [r.data?.senderRole, r.data?.senderOrg]);
    const v = await api(T.vendor, 'POST', `/vendor/direct-rfq/${d1._id}/message`, { message: 'Will update soon' });
    check('BUG-12c Vendor Direct RFQ message labelled Vendor', v.data?.senderRole === 'Vendor', v.data?.senderRole);
}

// 13. A vendor can reply on a buyer<->vendor RFQ after the RFQ was rejected
{
    const r2 = (await api(T.emp, 'POST', '/b2b-user/admin/rfq', rfqBody({ productId: String(P_V) }))).data;
    await api(T.vendor, 'POST', `/vendor/rfq/${r2._id}/reject`, { notes: 'Out of stock' });
    const m = await api(T.vendor, 'POST', `/vendor/rfq/${r2._id}/message`, { message: 'actually...' });
    check('BUG-13 No vendor messages on a rejected RFQ', m.status === 400, `${m.status} ${m.body?.message}`);
}

for (const s of sockets) s.disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
