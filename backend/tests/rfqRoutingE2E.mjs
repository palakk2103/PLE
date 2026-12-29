// Usage (from /backend): node tests/rfqRoutingE2E.mjs
// RFQ chat routing: participant-based conversations, real sender identity, Super Admin-raised RFQs,
// and the Super Admin's conversation inbox. Real Express app + Socket.io + in-memory MongoDB.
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
process.env.MONGO_URI = mem.getUri('ple_rfq_routing');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { initSocket } = await imp('config/socket.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const { oldCustomRfq } = await import('./helpers/legacyRfq.mjs');
const server = http.createServer(app);
initSocket(server);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;
const BASE = `http://127.0.0.1:${PORT}/api`;

const M = {};
for (const n of ['User', 'Admin', 'Vendor', 'Product', 'Notification', 'B2BCompany', 'RFQ', 'ManagedShop']) M[n] = (await imp(`models/${n}.model.js`)).default;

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
console.log('In-memory DB ready.\n');

// ── 1. RFQ for a vendor's product: the buyer talks straight to that vendor
let R1;
{
    const r = await api(T.emp, 'POST', '/b2b-user/admin/rfq', rfqBody({ productId: String(P_V) }));
    R1 = r.data?._id;
    const doc = await M.RFQ.findById(R1).lean();
    check('Vendor product RFQ: routed to the product owner', r.status === 201 && doc.targetType === 'vendor' && String(doc.sellerId) === String(V) && doc.status === 'Sent To Vendors', [r.status, doc?.targetType, doc?.status]);
    check('Records who raised it and the vendor it is for', doc.initiatedBy?.role === 'b2bEmployee' && doc.initiatedBy?.name === 'Ravi Staff' && doc.targetName === 'Volt Supplies', [doc.initiatedBy, doc.targetName]);
    check('Creation response tells the buyer who they are dealing with', r.data?.conversation?.mode === 'vendor' && r.data?.conversation?.targetName === 'Volt Supplies' && r.data?.conversation?.adminInThread === false, r.data?.conversation);

    const vs = await connect(T.vendor);
    vs.emit('join_rfq_room', R1);
    const bs = await connect(T.emp);
    bs.emit('join_rfq_room', R1);
    await sleep(300);

    const before = (await notes({ recipientType: 'admin' })).length;
    const m1 = await api(T.emp, 'POST', `/b2b-user/admin/rfq/${R1}/message`, { message: 'Can you do 15 days delivery?' });
    check('Buyer message saved with real name, role and company', m1.status === 200 && m1.data?.senderName === 'Ravi Staff' && m1.data?.senderRole === 'Company Employee' && m1.data?.senderOrg === 'Acme Traders', [m1.status, m1.data?.senderName, m1.data?.senderRole, m1.data?.senderOrg]);
    const vNote = await M.Notification.findOne({ recipientId: V, title: /New message on RFQ/ }).lean();
    check('The vendor is notified, naming the sender and role', /Ravi Staff \(Company Employee, Acme Traders\)/.test(vNote?.message || ''), vNote?.message);
    check('The Super Admin is NOT notified (not a participant)', (await notes({ recipientType: 'admin' })).length === before, 'no admin notification');
    check('Vendor gets the buyer message live over the socket', !!(await got(vs, 'new_internal_message', (p) => p.message?.senderName === 'Ravi Staff')), 'socket ok');

    const vl = await api(T.vendor, 'GET', '/vendor/rfq');
    const vr = vl.data?.find((x) => String(x._id) === String(R1));
    check('Vendor sees the buyer conversation and that it is a participant', vr?.negotiationMessages?.length === 1 && vr.conversation?.vendorInThread === true && vr.negotiationMessages[0].senderRole === 'Company Employee', [vr?.negotiationMessages?.length, vr?.conversation?.vendorInThread]);

    const m2 = await api(T.vendor, 'POST', `/vendor/rfq/${R1}/message`, { message: 'Yes, 15 days is fine.' });
    check('Vendor can reply before quoting; saved as the store, role Vendor', m2.status === 200 && m2.data?.senderType === 'Vendor' && m2.data?.senderName === 'Volt Supplies' && m2.data?.senderRole === 'Vendor', [m2.status, m2.body?.message, m2.data?.senderName]);
    const bNote = await M.Notification.findOne({ recipientId: EMP, title: /New message on RFQ/ }).lean();
    check('The buyer is notified of the vendor reply', /Volt Supplies \(Vendor/.test(bNote?.message || ''), bNote?.message);
    check('Buyer gets the vendor reply live', !!(await got(bs, 'new_internal_message', (p) => p.message?.senderType === 'Vendor')), 'socket ok');
    check('Still no Super Admin notification', (await notes({ recipientType: 'admin' })).length === before, 'none');

    const bd = await api(T.emp, 'GET', `/b2b-user/admin/rfq/${R1}`);
    check('Buyer sees the vendor as sender, not the Super Admin', bd.data?.negotiationMessages?.map((m) => `${m.senderName}/${m.senderRole}`).join(',') === 'Ravi Staff/Company Employee,Volt Supplies/Vendor', bd.data?.negotiationMessages?.map((m) => `${m.senderName}/${m.senderRole}`));

    const adm = await api(T.admin, 'POST', `/admin/rfq/${R1}/message`, { message: 'Hello from admin' });
    check('Super Admin cannot post in a buyer<->vendor conversation (403)', adm.status === 403 && /between Acme Traders and Volt Supplies/.test(adm.body?.message || ''), [adm.status, adm.body?.message]);
    const note = await api(T.admin, 'POST', `/admin/rfq/${R1}/message`, { message: 'Watch the delivery date', isInternalNote: true });
    check('Super Admin can still add an internal note', note.status === 200 && note.data?.senderName === 'Meera Kapoor', [note.status, note.data?.senderName]);
    const bd2 = await api(T.emp, 'GET', `/b2b-user/admin/rfq/${R1}`);
    const vr2 = (await api(T.vendor, 'GET', '/vendor/rfq')).data?.find((x) => String(x._id) === String(R1));
    check('The admin note is hidden from the buyer and the vendor', bd2.data?.negotiationMessages?.length === 2 && vr2?.negotiationMessages?.length === 2, [bd2.data?.negotiationMessages?.length, vr2?.negotiationMessages?.length]);
    const priv = await api(T.admin, 'POST', `/admin/rfq/${R1}/vendor/${V}/message`, { message: 'psst' });
    check('No private admin->vendor line on a vendor-routed RFQ (403)', priv.status === 403, priv.status);

    const q = await api(T.vendor, 'POST', `/vendor/rfq/${R1}/quote`, { unitPrice: 440, totalPrice: 4400, deliveryTime: '15 days' });
    check('Vendor quote goes to the buyer for approval', q.status === 200 && q.data?.status === 'Awaiting B2B Approval', [q.status, q.data?.status]);
    check('Super Admin not notified of the owner quote', !(await M.Notification.findOne({ recipientType: 'admin', title: 'New Vendor Quotation Received' }).lean()), 'none');

    const mon = await api(T.admin, 'GET', '/admin/rfq/conversations?scope=monitor');
    const part = await api(T.admin, 'GET', '/admin/rfq/conversations?scope=participant');
    const row = mon.data?.conversations?.find((c) => c.id === String(R1));
    check('Inbox: listed under "monitor" with buyer, vendor, RFQ ref and last sender', row?.companyName === 'Acme Traders' && row?.counterpart === 'Volt Supplies' && row?.rfqId && row?.lastMessage?.senderName === 'Meera Kapoor' && row?.adminRole === 'monitor', row && { c: row.counterpart, last: row.lastMessage?.senderName });
    check('Inbox: NOT listed under the admin\'s own conversations', !part.data?.conversations?.some((c) => c.id === String(R1)), 'absent');
}

// ── 2. Brokered RFQ (custom item, no owner): the Super Admin is the buyer's counterpart
let R2;
{
    const blocked = await api(T.b2bAdmin, 'POST', '/b2b-user/admin/rfq', rfqBody({ customProductName: 'Custom cable harness' }));
    const blockedRaise = await api(T.admin, 'POST', '/admin/rfq', { companyId: String(COMPANY), vendorId: String(V3), customProductName: 'x', quantity: 1, targetPrice: 5 });
    check('A new custom-item RFQ is refused (company and Super Admin)', blocked.status === 400 && blockedRaise.status === 400 && /Source Now/.test(blocked.body?.message || ''), [blocked.status, blockedRaise.status]);
    R2 = await oldCustomRfq(B2B_ADMIN, rfqBody({ customProductName: 'Custom cable harness' }));
    const r = await api(T.b2bAdmin, 'GET', `/b2b-user/admin/rfq/${R2}`);
    check('Custom-item RFQ is brokered by the Super Admin', r.status === 200 && r.data?.conversation?.mode === 'brokered' && r.data?.conversation?.adminInThread === true, r.data?.conversation?.mode);
    const before = (await notes({ recipientType: 'admin', title: /New message on RFQ/ })).length;
    const m = await api(T.b2bAdmin, 'POST', `/b2b-user/admin/rfq/${R2}/message`, { message: 'Any update on vendors?' });
    check('Company admin message labelled Company Admin', m.data?.senderRole === 'Company Admin' && m.data?.senderName === 'Asha Admin', [m.data?.senderRole, m.data?.senderName]);
    const an = await notes({ recipientType: 'admin', title: /New message on RFQ/ });
    check('Super Admin is notified on a brokered RFQ, with sender and role', an.length === before + 1 && /Asha Admin \(Company Admin, Acme Traders\)/.test(an[an.length - 1].message), an[an.length - 1]?.message);
    const rep = await api(T.admin, 'POST', `/admin/rfq/${R2}/message`, { message: 'Inviting vendors now.' });
    check('Super Admin reply carries their real name and the Super Admin role', rep.status === 200 && rep.data?.senderName === 'Meera Kapoor' && rep.data?.senderRole === 'Super Admin' && rep.data?.senderOrg === 'PLE', [rep.data?.senderName, rep.data?.senderRole]);

    await api(T.admin, 'POST', `/admin/rfq/${R2}/assign-vendors`, { vendorIds: [String(V3)] });
    await api(T.vendor3, 'POST', `/vendor/rfq/${R2}/quote`, { unitPrice: 100, totalPrice: 1000, deliveryTime: '7 days' });
    const vm = await api(T.vendor3, 'POST', `/vendor/rfq/${R2}/message`, { message: 'Can do 6 days.' });
    check('Invited vendor talks to the Super Admin on its private line', vm.status === 200 && vm.data?.senderRole === 'Vendor' && vm.data?.senderOrg === 'Lumen Lighting', [vm.status, vm.data?.senderOrg]);
    const v3 = (await api(T.vendor3, 'GET', '/vendor/rfq')).data?.find((x) => String(x._id) === String(R2));
    check('Invited vendor never sees the buyer conversation', v3?.negotiationMessages?.length === 0 && v3?.conversation?.vendorInThread === false, v3?.negotiationMessages?.length);
    const ap = await api(T.admin, 'POST', `/admin/rfq/${R2}/vendor/${V3}/message`, { message: 'Please confirm warranty.' });
    check('Super Admin private reply to the vendor uses their real name', ap.status === 200 && ap.data?.senderName === 'Meera Kapoor', [ap.status, ap.data?.senderName]);

    const part = await api(T.admin, 'GET', '/admin/rfq/conversations?scope=participant');
    const rows = part.data?.conversations?.filter((c) => c.id === String(R2)) || [];
    check('Inbox: brokered RFQ shows the buyer thread and the vendor line as separate rows', rows.some((c) => c.kind === 'main' && c.counterpart === 'Super Admin (sourcing)') && rows.some((c) => c.kind === 'vendor' && c.counterpart === 'Lumen Lighting' && c.lastMessage?.senderName === 'Meera Kapoor'), rows.map((c) => `${c.kind}:${c.counterpart}`));
    const search = await api(T.admin, 'GET', '/admin/rfq/conversations?scope=all&q=lumen');
    check('Inbox search by vendor name', search.data?.conversations?.length >= 1 && search.data.conversations.every((c) => /lumen/i.test(`${c.counterpart} ${c.item} ${c.companyName} ${c.lastMessage?.senderName}`)), search.data?.conversations?.length);
}

// ── 3. Super Admin raises an RFQ for a company with a chosen vendor
let R3;
{
    const opts = await api(T.admin, 'GET', '/admin/rfq/create-options');
    check('Create options list companies, vendors and shops', opts.data?.companies?.length === 2 && opts.data?.vendors?.length === 2 && opts.data?.shops?.length === 1, [opts.data?.companies?.length, opts.data?.vendors?.length, opts.data?.shops?.length]);
    const prods = await api(T.admin, 'GET', `/admin/rfq/create-options/products?vendorId=${V3}`);
    check('Products listed for the chosen vendor only', prods.data?.length === 1 && prods.data[0].name === 'Desk Lamp', prods.data?.map((p) => p.name));

    const base = { companyId: String(COMPANY), quantity: 20, targetPrice: 300 };
    const bad = await Promise.all([
        api(T.admin, 'POST', '/admin/rfq', { ...base, vendorId: String(V3), productId: String(P_V) }),
        api(T.admin, 'POST', '/admin/rfq', { ...base, vendorId: String(V3), shopId: String(SHOP), customProductName: 'x' }),
        api(T.admin, 'POST', '/admin/rfq', { ...base, companyId: String(NO_ADMIN_CO), vendorId: String(V3), customProductName: 'x' }),
        api(T.admin, 'POST', '/admin/rfq', { ...base, customProductName: 'x' }),
        api(T.emp, 'POST', '/admin/rfq', { ...base, vendorId: String(V3), customProductName: 'x' }),
    ]);
    check('Rejects: product of another vendor, vendor+shop, company without admin, no target', bad.slice(0, 4).every((r) => r.status === 400), bad.map((r) => `${r.status} ${r.body?.message}`));
    check('Only platform admins can raise one (B2B employee refused)', [401, 403].includes(bad[4].status), bad[4].status);

    const c = await api(T.admin, 'POST', '/admin/rfq', { ...base, vendorId: String(V3), productId: String(P_V3), message: 'Please quote your best price for 20 lamps.' });
    R3 = c.data?._id;
    const doc = await M.RFQ.findById(R3).lean();
    check('Admin RFQ: marked as raised by the Super Admin, routed to the vendor', c.status === 201 && doc.initiatedBy?.role === 'SuperAdmin' && doc.initiatedBy?.name === 'Meera Kapoor' && doc.targetType === 'vendor' && String(doc.sellerId) === String(V3) && doc.targetName === 'Lumen Lighting' && doc.status === 'Sent To Vendors', [c.status, c.body?.message, doc?.initiatedBy?.role, doc?.targetName]);
    check('Belongs to the company admin so they can approve the quote', String(doc.createdByAdminId) === String(B2B_ADMIN) && doc.companyName === 'Acme Traders', String(doc.createdByAdminId));
    const vn = await M.Notification.findOne({ recipientId: V3, title: 'New RFQ from PLE Super Admin' }).lean();
    check('Vendor notified that the Super Admin raised it, for which company', /Meera Kapoor \(Super Admin\) raised RFQ .* for Acme Traders/.test(vn?.message || ''), vn?.message);
    const cn = await M.Notification.findOne({ recipientId: B2B_ADMIN, title: 'RFQ raised for your company by PLE' }).lean();
    check('Company admin notified, naming the vendor', /with Lumen Lighting/.test(cn?.message || ''), cn?.message);

    const v3 = (await api(T.vendor3, 'GET', '/vendor/rfq')).data?.find((x) => String(x._id) === String(R3));
    check('Vendor sees "raised by Super Admin" and the opening message from the admin', v3?.conversation?.raisedBySuperAdmin === true && v3?.negotiationMessages?.[0]?.senderName === 'Meera Kapoor' && v3.negotiationMessages[0].senderRole === 'Super Admin', [v3?.conversation?.raisedBySuperAdmin, v3?.negotiationMessages?.[0]?.senderName]);
    const before = (await notes({ recipientType: 'admin', title: /New message on RFQ/ })).length;
    const reply = await api(T.vendor3, 'POST', `/vendor/rfq/${R3}/message`, { message: 'Rs 290 per lamp works.' });
    const an = await notes({ recipientType: 'admin', title: /New message on RFQ/ });
    check('Vendor reply reaches the Super Admin who raised it', reply.status === 200 && an.length === before + 1 && /Lumen Lighting \(Vendor/.test(an[an.length - 1].message), an[an.length - 1]?.message);
    check('...and the buyer company too', !!(await M.Notification.findOne({ recipientId: B2B_ADMIN, title: /New message on RFQ/, message: /Lumen Lighting/ }).lean()), 'notified');
    const ar = await api(T.admin, 'POST', `/admin/rfq/${R3}/message`, { message: 'Thanks, please send the quote.' });
    check('The Super Admin can post in the RFQ they raised', ar.status === 200, ar.status);

    const list = await api(T.b2bAdmin, 'GET', '/b2b-user/admin/rfq');
    const mine = list.data?.find((x) => String(x._id) === String(R3));
    check('Company sees it as raised by the Super Admin, for Lumen Lighting', mine?.conversation?.raisedBySuperAdmin === true && mine?.conversation?.targetName === 'Lumen Lighting' && mine?.conversation?.participants?.length === 3, mine?.conversation);
    const part = await api(T.admin, 'GET', '/admin/rfq/conversations?scope=participant');
    const row = part.data?.conversations?.find((x) => x.id === String(R3));
    check('Inbox: admin-raised RFQ in the admin\'s own conversations', row?.initiatedBy?.role === 'SuperAdmin' && row?.counterpart === 'Lumen Lighting' && row?.lastMessage?.senderName === 'Meera Kapoor', row && [row.initiatedBy, row.counterpart]);
}

// ── 4. Super Admin raises an RFQ for a PLE managed shop
{
    const c = await api(T.admin, 'POST', '/admin/rfq', { companyId: String(COMPANY), shopId: String(SHOP), productId: String(P_SHOP), quantity: 5, targetPrice: 900 });
    const doc = await M.RFQ.findById(c.data?._id).lean();
    check('Shop RFQ: routed to PLE (the shop), named after the shop', c.status === 201 && doc.targetType === 'admin' && String(doc.targetShopId) === String(SHOP) && doc.targetName === 'PLE Electronics Hub', [c.status, c.body?.message, doc?.targetName]);
    const other = await api(T.admin, 'POST', '/admin/rfq', { companyId: String(COMPANY), shopId: String(SHOP), productId: String(P_V), quantity: 5, targetPrice: 900 });
    check('Rejects a vendor product for a shop RFQ', other.status === 400, other.body?.message);
}

// ── 5. Source Now: never redirected to another store
{
    const r = await api(T.b2bAdmin, 'POST', '/user/product-requests', { productName: 'Speaker', category: 'Audio', quantity: 2, expectedBudget: 1000, requestType: 'SHOP_SPECIFIC', targetEntityType: 'Vendor', targetEntityId: '1' });
    check('Shop-specific request with an unknown shop id is refused, not rerouted', r.status === 400, `${r.status} ${r.body?.message}`);
}

for (const s of sockets) s.disconnect();
console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
