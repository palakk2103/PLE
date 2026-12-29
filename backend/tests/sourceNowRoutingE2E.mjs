// Usage (from /backend): node tests/sourceNowRoutingE2E.mjs
// Procurement Requirements §5, §6, §15 + mandatory Tests 4 and 5:
//  - every SourceNow request reaches PLE Admin first; no vendor sees or acts on it before allocation
//  - General: Admin allocates to chosen vendors only (never broadcast to all approved vendors)
//  - Vendor-specific: Admin can allocate ONLY to the vendor the customer selected
//  - enforced at the API level; allocation/reassignment history recorded
// In-memory MongoDB, real Express app.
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
process.env.MONGO_URI = mem.getUri('ple_sourcenow_routing');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'test_secret_123' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Admin', 'ProductRequest', 'Notification', 'ManagedShop']) M[n] = (await imp(`models/${n}.model.js`)).default;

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

// ── seed
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@ple.test', password: pw, role: 'superadmin', userType: 'superadmin', isActive: true, status: 'active' });
const CUST = await ins(M.User, { name: 'Cara Customer', email: 'cara@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000001' });
const mkVendor = (name, status = 'approved') => ins(M.Vendor, { name, storeName: `${name} Store`, email: `${name.toLowerCase()}@example.com`, password: pw, status, isVerified: true, isActive: true });
const V1 = await mkVendor('Alpha');
const V2 = await mkVendor('Bravo');
const V3 = await mkVendor('Charlie');
const VP = await mkVendor('Pending', 'pending');

const T = {
    admin: signAccessToken({ id: String(ADMIN), role: 'superadmin', email: 'meera@ple.test' }),
    cust: signAccessToken({ id: String(CUST), role: 'customer', email: 'cara@example.com' }),
    v1: signAccessToken({ id: String(V1), role: 'vendor', email: 'alpha@example.com' }),
    v2: signAccessToken({ id: String(V2), role: 'vendor', email: 'bravo@example.com' }),
    v3: signAccessToken({ id: String(V3), role: 'vendor', email: 'charlie@example.com' }),
};
const visibleTo = async (tok, requestId) => {
    const r = await api(tok, 'GET', '/vendor/product-requests?limit=100');
    return (r.data?.requests || []).some((x) => x.requestId === requestId);
};
const vendorNotifs = async (vendorId, requestMongoId) => M.Notification.countDocuments({ recipientId: vendorId, recipientType: 'vendor', 'data.relatedId': String(requestMongoId) });

// ── Test 4: General SourceNow
console.log('\n— Test 4: General SourceNow (Admin first, then Admin-chosen vendors only)');
const g = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Industrial chiller 5TR', category: 'Machinery', quantity: 2, expectedBudget: 500000, description: 'Water cooled', requestType: 'GENERAL' });
check('Customer creates a general SourceNow request', g.status === 201, `${g.status} ${g.body?.message}`);
const G = g.data;
const adminNotif = await M.Notification.countDocuments({ recipientType: 'admin', 'data.relatedId': String(G._id) });
check('PLE Admin is notified first', adminNotif === 1, adminNotif);
check('No vendor is notified on submission', (await M.Notification.countDocuments({ recipientType: 'vendor', 'data.relatedId': String(G._id) })) === 0, 0);
check('Before allocation, vendor V1 cannot see it', !(await visibleTo(T.v1, G.requestId)), 'hidden');
const earlyAccept = await api(T.v1, 'POST', `/vendor/product-requests/${G.requestId}/accept-window`);
check('Before allocation, vendor V1 cannot accept it', earlyAccept.status === 403, `${earlyAccept.status} ${earlyAccept.body?.message}`);
const earlyRespond = await api(T.v1, 'PUT', `/vendor/product-requests/${G.requestId}/respond`, { responseType: 'Can Supply', message: 'hi' });
check('Before allocation, vendor V1 cannot respond', earlyRespond.status === 403, earlyRespond.status);

const noVendors = await api(T.admin, 'POST', `/admin/product-requests/${G.requestId}/open-vendor-window`, { windowDays: 7 });
check('Opening a window with no vendors selected is refused (no broadcast)', noVendors.status === 400, `${noVendors.status} ${noVendors.body?.message}`);
const pendingVendor = await api(T.admin, 'POST', `/admin/product-requests/${G.requestId}/open-vendor-window`, { windowDays: 7, vendorIds: [String(VP)] });
check('A non-approved vendor cannot be allocated', pendingVendor.status === 400, `${pendingVendor.status} ${pendingVendor.body?.message}`);
const open = await api(T.admin, 'POST', `/admin/product-requests/${G.requestId}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1), String(V2)], note: 'Chiller specialists' });
check('Admin allocates to V1 + V2 and opens the window', open.status === 200, `${open.status} ${open.body?.message}`);
check('Allocation recorded in allocationHistory', open.data?.allocationHistory?.length === 1 && open.data.allocationHistory[0].action === 'ALLOCATED' && open.data.allocationHistory[0].vendorIds.length === 2, open.data?.allocationHistory?.map((h) => h.action));
check('Allocation history names the admin who allocated', open.data?.allocationHistory?.[0]?.performedByName === 'Meera Kapoor', open.data?.allocationHistory?.[0]?.performedByName);
check('Only V1 and V2 notified (not V3)', (await vendorNotifs(V1, G._id)) === 1 && (await vendorNotifs(V2, G._id)) === 1 && (await vendorNotifs(V3, G._id)) === 0, [await vendorNotifs(V1, G._id), await vendorNotifs(V2, G._id), await vendorNotifs(V3, G._id)]);
check('V1 and V2 can see it', (await visibleTo(T.v1, G.requestId)) && (await visibleTo(T.v2, G.requestId)), 'visible');
check('Unallocated V3 cannot see it even though the window is open', !(await visibleTo(T.v3, G.requestId)), 'hidden');
const v3Accept = await api(T.v3, 'POST', `/vendor/product-requests/${G.requestId}/accept-window`);
check('Unallocated V3 cannot accept it', v3Accept.status === 403, `${v3Accept.status} ${v3Accept.body?.message}`);
const v1Accept = await api(T.v1, 'POST', `/vendor/product-requests/${G.requestId}/accept-window`);
check('Allocated V1 accepts it', v1Accept.status === 200, `${v1Accept.status} ${v1Accept.body?.message}`);
const v2Accept = await api(T.v2, 'POST', `/vendor/product-requests/${G.requestId}/accept-window`);
check('V2 cannot take it once V1 locked it', v2Accept.status === 409, v2Accept.status);
const v2Respond = await api(T.v2, 'PUT', `/vendor/product-requests/${G.requestId}/respond`, { responseType: 'Need Info', message: 'still available?' });
check('V2 cannot respond once V1 locked it', v2Respond.status === 409, `${v2Respond.status} ${v2Respond.body?.message}`);
check('Request stays accepted by V1 after the refused response', (await M.ProductRequest.findById(G._id)).status === 'Vendor Accepted', 'Vendor Accepted');

// ── General SourceNow with the explicit "Send to all vendors" option
console.log('\n— General SourceNow, Admin chooses "Send to all vendors"');
const a = await api(T.cust, 'POST', '/user/product-requests', { productName: 'LED high-bay lights', category: 'Electrical', quantity: 100, expectedBudget: 200000, requestType: 'GENERAL' });
const A = a.data;
const all = await api(T.admin, 'POST', `/admin/product-requests/${A.requestId}/open-vendor-window`, { windowDays: 7, allVendors: true });
check('Admin opens the window for all vendors', all.status === 200 && all.data?.assignedVendors?.length === 3, `${all.status} ${all.data?.assignedVendors?.length}`);
check('All approved vendors are notified', (await vendorNotifs(V1, A._id)) === 1 && (await vendorNotifs(V2, A._id)) === 1 && (await vendorNotifs(V3, A._id)) === 1, 'V1 V2 V3');
check('Pending vendor is not notified', (await vendorNotifs(VP, A._id)) === 0, 0);
check('All approved vendors can see it', (await visibleTo(T.v1, A.requestId)) && (await visibleTo(T.v2, A.requestId)) && (await visibleTo(T.v3, A.requestId)), 'visible');
const sa = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Store-only item', category: 'Hardware', quantity: 5, expectedBudget: 5000, requestType: 'SHOP_SPECIFIC', targetEntityType: 'Vendor', targetEntityId: String(V1) });
const saAll = await api(T.admin, 'POST', `/admin/product-requests/${sa.data.requestId}/open-vendor-window`, { windowDays: 7, allVendors: true });
check('A vendor-specific request cannot be sent to all vendors', saAll.status === 403, saAll.status);

// ── Test 5: Vendor-specific SourceNow
console.log('\n— Test 5: Vendor-specific SourceNow (Admin first, then ONLY the selected vendor)');
const s = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Custom brass fittings', category: 'Hardware', quantity: 500, expectedBudget: 90000, requestType: 'SHOP_SPECIFIC', targetEntityType: 'Vendor', targetEntityId: String(V2) });
check('Customer creates a request from Bravo\'s store', s.status === 201, `${s.status} ${s.body?.message}`);
const S = s.data;
check('Selected vendor id is kept on the request', String(S.targetEntityId) === String(V2), S.targetEntityId);
check('Selected vendor is NOT notified before Admin review', (await vendorNotifs(V2, S._id)) === 0, 0);
check('Selected vendor cannot see it before Admin allocation', !(await visibleTo(T.v2, S.requestId)), 'hidden');
const v2Early = await api(T.v2, 'PUT', `/vendor/product-requests/${S.requestId}/respond`, { responseType: 'Can Supply', message: 'yes' });
check('Selected vendor cannot respond before allocation', v2Early.status === 403, v2Early.status);
const wrong = await api(T.admin, 'POST', `/admin/product-requests/${S.requestId}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
check('Admin cannot allocate it to another vendor', wrong.status === 403, `${wrong.status} ${wrong.body?.message}`);
const extra = await api(T.admin, 'POST', `/admin/product-requests/${S.requestId}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V2), String(V3)] });
check('Admin cannot add other vendors next to the selected one', extra.status === 403, extra.status);
const ok = await api(T.admin, 'POST', `/admin/product-requests/${S.requestId}/open-vendor-window`, { windowDays: 7 });
check('Admin allocates it (defaults to the selected vendor)', ok.status === 200 && ok.data?.assignedVendors?.length === 1 && String(ok.data.assignedVendors[0].vendorId) === String(V2), `${ok.status} ${ok.body?.message}`);
check('Only the selected vendor is notified', (await vendorNotifs(V2, S._id)) === 1 && (await vendorNotifs(V1, S._id)) === 0 && (await vendorNotifs(V3, S._id)) === 0, 'V2 only');
check('Other vendors cannot see it', !(await visibleTo(T.v1, S.requestId)) && !(await visibleTo(T.v3, S.requestId)), 'hidden');
const v1Try = await api(T.v1, 'POST', `/vendor/product-requests/${S.requestId}/accept-window`);
check('Another vendor cannot accept it', v1Try.status === 403, v1Try.status);
const v2Ok = await api(T.v2, 'POST', `/vendor/product-requests/${S.requestId}/accept-window`);
check('Selected vendor accepts it', v2Ok.status === 200, `${v2Ok.status} ${v2Ok.body?.message}`);
check('Selected vendor id still attached after acceptance', String((await M.ProductRequest.findById(S._id)).targetEntityId) === String(V2), 'kept');

// assign-sourcing path + final proposal guard
const s2 = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Laser-cut panels', category: 'Hardware', quantity: 40, expectedBudget: 40000, requestType: 'SHOP_SPECIFIC', targetEntityType: 'Vendor', targetEntityId: String(V3) });
const S2 = s2.data;
const asWrong = await api(T.admin, 'POST', `/admin/product-requests/${S2.requestId}/assign-sourcing`, { fulfillmentType: 'VENDOR', vendors: [{ vendorId: String(V1) }] });
check('assign-sourcing also refuses an unrelated vendor', asWrong.status === 403, asWrong.status);
const asOk = await api(T.admin, 'POST', `/admin/product-requests/${S2.requestId}/assign-sourcing`, { fulfillmentType: 'VENDOR', vendors: [{ vendorId: String(V3) }] });
check('assign-sourcing allocates to the selected vendor', asOk.status === 200 && asOk.data?.allocationHistory?.length === 1, asOk.status);
const stray = await api(T.admin, 'POST', `/admin/product-requests/${S2.requestId}/select-fulfillment`, { vendors: [{ vendorId: String(V1), quantity: 40, price: 900 }], finalPrice: 36000 });
check('Final proposal cannot include an unallocated vendor', stray.status === 403, stray.status);
const v3Resp = await api(T.v3, 'PUT', `/vendor/product-requests/${S2.requestId}/respond`, { responseType: 'Need Info', message: 'Need drawings' });
check('Allocated vendor can respond', v3Resp.status === 200, `${v3Resp.status} ${v3Resp.body?.message}`);

// reassignment of a general request is recorded
const g2 = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Solar inverter 10kW', category: 'Electrical', quantity: 3, expectedBudget: 300000, requestType: 'GENERAL' });
const G2 = g2.data;
await api(T.admin, 'POST', `/admin/product-requests/${G2.requestId}/assign-sourcing`, { fulfillmentType: 'VENDOR', vendors: [{ vendorId: String(V1) }] });
const re = await api(T.admin, 'POST', `/admin/product-requests/${G2.requestId}/assign-sourcing`, { fulfillmentType: 'VENDOR', vendors: [{ vendorId: String(V2) }], note: 'V1 lacks capacity' });
const hist = re.data?.allocationHistory || [];
check('Reassignment recorded with removed/added vendors', hist.length === 2 && hist[1].action === 'REASSIGNED' && String(hist[1].removedVendorIds[0]) === String(V1) && String(hist[1].addedVendorIds[0]) === String(V2), hist.map((h) => h.action));
check('Removed vendor loses access', !(await visibleTo(T.v1, G2.requestId)) && (await visibleTo(T.v2, G2.requestId)), 'V2 only');

// admin list exposes allocation + names
const list = await api(T.admin, 'GET', '/admin/product-requests?limit=50');
const row = (list.data?.requests || []).find((r) => r.id === G2.requestId);
check('Admin list includes allocation history and vendor names', row?.allocationHistory?.length === 2 && row.assignedVendors[0].vendorName === 'Bravo Store', row?.assignedVendors?.[0]?.vendorName);

// legacy: a vendor already working on a request before allocation existed keeps access
const LEG = await ins(M.ProductRequest, { requestId: 'REQ-LEGACY1', userId: CUST, productName: 'Old item', category: 'Misc', quantity: 1, expectedBudget: 100, status: 'Vendor Accepted', windowStatus: 'VENDOR_LOCKED', acceptedVendorId: V3, assignedVendors: [], timeline: [], auditLog: [] });
check('Legacy accepted vendor keeps access', await visibleTo(T.v3, 'REQ-LEGACY1'), 'visible');
check('Legacy request not visible to others', !(await visibleTo(T.v1, 'REQ-LEGACY1')), 'hidden');

// the expiry job's System audit entries no longer break later saves
await M.ProductRequest.updateOne({ _id: LEG }, { $push: { auditLog: { action: 'WINDOW_EXPIRED_AUTO', performedBy: null, performerType: 'System', timestamp: new Date(), reason: 'test' } } });
let saveErr = null;
try { const d = await M.ProductRequest.findById(LEG); d.status = 'Expired'; await d.save(); } catch (e) { saveErr = e.message; }
check('Request with a System audit entry can still be saved', !saveErr, saveErr || 'saved');

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
