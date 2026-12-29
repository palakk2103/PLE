// Usage (from /backend): node tests/procurementAcceptanceE2E.mjs
// PLE Procurement Systems Development Requirements §17 — the mandatory end-to-end Tests 1–13, run as ONE
// connected story on one database through the real APIs (customer, business buyer, vendors, PLE Admin,
// PLE staff), checking backend behaviour and data consistency across RFQ, SourceNow, chat, PO, payment,
// order, commission and seller reporting records (§19: "do not consider a feature complete merely
// because its frontend interface is visible"). Test 14 (responsive UI) is a browser test.
// The focused suites (multiRfqE2E, sourceNow*E2E, internalPurchaseE2E, sellerSalesReportE2E) cover each
// area in depth; this suite proves they work together.
// In-memory MongoDB (replica set), real Express app, Razorpay stubbed with real HMAC signatures.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';
import crypto from 'crypto';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_procurement_acceptance');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'test_secret_123', RAZORPAY_WEBHOOK_SECRET: 'whsec_test_456',
});

// ── Razorpay stub: orders, and payments that report the gateway fee like Razorpay does
let rzpSeq = 0;
const rzpOrders = new Map();
const rzpSvc = await imp('services/razorpay.service.js');
rzpSvc.__setRazorpayClientForTests({
    orders: { create: async (o) => { const id = `order_ACC${++rzpSeq}`; rzpOrders.set(id, o.amount); return { id, amount: o.amount, currency: 'INR' }; } },
    payments: {
        fetch: async (id) => ({ id, method: 'upi', amount: [...rzpOrders.values()].at(-1), status: 'captured', fee: 50720, tax: 7737 }),
        refund: async (paymentId, o) => ({ id: `rfnd_${paymentId}`, paymentId, amount: o.amount }),
    },
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Admin', 'Vendor', 'Product', 'Category', 'Address', 'B2BCompany', 'Notification', 'ProductRequest', 'PurchaseOrder', 'Order', 'Commission', 'VendorWallet', 'MultiItemRFQ', 'RfqCart', 'RFQ', 'VendorChatThread', 'PaymentWebhookEvent', 'InternalPurchaseRequest']) M[n] = (await imp(`models/${n}.model.js`)).default;
for (const n of ['Order', 'PurchaseOrder', 'MultiItemRFQ', 'RfqCart', 'PaymentWebhookEvent', 'InternalPurchaseRequest']) await M[n].init();

let pass = 0, fail = 0;
const results = {};
let current = '';
const section = (name) => { current = name; results[name] = results[name] || { pass: 0, fail: 0 }; console.log(`\n— ${name}`); };
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    results[current][cond ? 'pass' : 'fail']++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};
const sign = (orderId, paymentId) => crypto.createHmac('sha256', 'test_secret_123').update(`${orderId}|${paymentId}`).digest('hex');
let evSeq = 0;
const webhook = async (event, payment, eventId = `evt_acc_${++evSeq}`) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity: { currency: 'INR', method: 'upi', status: 'captured', ...payment } } } });
    const res = await fetch(`${BASE}/payments/razorpay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': crypto.createHmac('sha256', 'whsec_test_456').update(raw).digest('hex'), 'X-Razorpay-Event-Id': eventId },
        body: raw,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
};

// ── seed: people and catalogue only. Everything else is created through the APIs below.
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@ple.test', password: pw, role: 'superadmin', userType: 'superadmin', isActive: true, status: 'active' });
const STAFF = await ins(M.Admin, { name: 'Esha Employee', email: 'esha@ple.test', password: pw, role: 'account_team', identityId: 'PLE-EMP-007', department: 'Operations', isActive: true, status: 'active' });
const REVIEWER = await ins(M.Admin, { name: 'Arun Admin', email: 'arun@ple.test', password: pw, role: 'admin', department: 'Operations', isActive: true, status: 'active' });
const SIGNER = await ins(M.Admin, { name: 'Sid Signatory', email: 'sid@ple.test', password: pw, role: 'admin', designation: 'Finance Director', isActive: true, status: 'active' });
const CUST = await ins(M.User, { name: 'Cara Customer', email: 'cara@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000001' });
const ADDR = await ins(M.Address, { userId: CUST, name: 'Office', fullName: 'Cara Customer', phone: '9000000001', address: '12 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India', isDefault: true });
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', businessPhone: '9000000099', companyAddress: '1 Industrial Area', addressDetails: { city: 'Pune', state: 'Maharashtra', pincode: '411001' }, verificationStatus: 'Approved', status: 'Active' });
const B2BA = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const B2BE = await ins(M.User, { name: 'Ravi Staff', email: 'ravi@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000011' });
const mkVendor = (name, state) => ins(M.Vendor, { name: `${name} Owner`, storeName: `${name} Store`, email: `${name.toLowerCase()}@example.com`, password: pw, status: 'approved', isVerified: true, isActive: true, phone: '9800000000', commissionRate: 10, address: { state }, gstNumber: '27ABCDE1234F1Z5' });
const V1 = await mkVendor('Alpha', 'Maharashtra');
const V2 = await mkVendor('Bravo', 'Karnataka');
const V3 = await mkVendor('Xyz', 'Maharashtra');      // "Vendor XYZ" of Test 5
const V4 = await mkVendor('Delta', 'Maharashtra');    // never allocated anything
const CAT = await ins(M.Category, { name: 'Electricals', slug: 'electricals', isActive: true });
const mkProduct = (name, vendorId, price = 500) => ins(M.Product, { name, slug: name.toLowerCase().replace(/\s/g, '-'), price, stockQuantity: 1000, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', categoryId: CAT, vendorId, listingType: 'vendor_direct', gstRate: 18 });
const P_SINGLE = await mkProduct('Smart Meter', V1, 500);
const P_SHELF = await mkProduct('Wall Switch', V1, 200);
const V1_EIGHT = [];
for (let i = 1; i <= 8; i++) V1_EIGHT.push(await mkProduct(`Alpha Item ${i}`, V1, 100 * i));
const P_V2 = await mkProduct('LED Panel', V2, 1000);
const P_V3 = await mkProduct('Copper Cable', V3, 80);

const tok = (id, role, extra = {}) => signAccessToken({ id: String(id), role, ...extra });
const T = {
    admin: tok(ADMIN, 'superadmin'), staff: tok(STAFF, 'account_team'), reviewer: tok(REVIEWER, 'admin'), signer: tok(SIGNER, 'admin'),
    cust: tok(CUST, 'customer'),
    b2bAdmin: tok(B2BA, 'b2bAdmin', { companyId: String(COMPANY) }), emp: tok(B2BE, 'b2bEmployee', { companyId: String(COMPANY) }),
    v1: tok(V1, 'vendor'), v2: tok(V2, 'vendor'), v3: tok(V3, 'vendor'), v4: tok(V4, 'vendor'),
};
const B = '/b2b-user/admin';
const delivery = { address: '7 Plant Road', city: 'Pune', state: 'Maharashtra', zipCode: '411019', requiredBy: new Date(Date.now() + 20 * 86400000).toISOString() };
const vendorOrderStatus = async (token, orderId, steps) => { for (const s of steps) await api(token, 'PATCH', `/vendor/orders/${orderId}/status`, { status: s }); };

// ═════════════ Test 1 — Single RFQ ═════════════
section('Test 1 — Single RFQ: only the associated vendor receives it');
let singleOrderId;
{
    const c = await api(T.cust, 'POST', '/user/consumer-rfq', { productId: String(P_SINGLE), quantity: 20, expectedPrice: 420, message: 'Bulk price for 20?', configuration: 'Three-phase, DIN rail', specifications: 'IS 16444 certified, RS485 port' });
    const id = c.data?._id || c.data?.id;
    check('Customer raises an RFQ on one listed product', c.status === 201 && !!id, c.status);
    const v1List = await api(T.v1, 'GET', '/vendor/consumer-rfq');
    const v2List = await api(T.v2, 'GET', '/vendor/consumer-rfq');
    const seen1 = (await api(T.v1, 'GET', `/vendor/consumer-rfq/${id}`)).data;
    check('The RFQ keeps its configuration and specifications, and the vendor sees them', seen1?.configuration === 'Three-phase, DIN rail' && seen1?.specifications === 'IS 16444 certified, RS485 port', [seen1?.configuration, seen1?.specifications]);
    const leak = await api(T.cust, 'POST', '/user/consumer-rfq', { productId: String(P_SHELF), quantity: 2, specifications: 'call 9876543210 for details' });
    check('Contact details in the specifications are blocked', leak.status === 400, leak.body?.message);
    check('The product\'s vendor receives it', (v1List.data?.items || []).some((r) => String(r._id) === String(id)), (v1List.data?.items || []).length);
    check('Other vendors do not', (v2List.data?.items || []).length === 0 && (await api(T.v2, 'GET', `/vendor/consumer-rfq/${id}`)).status >= 403, (v2List.data?.items || []).length);
    const notifiedOthers = await M.Notification.countDocuments({ recipientId: { $in: [V2, V3, V4] } });
    check('No other vendor was notified', notifiedOthers === 0, notifiedOthers);
    const q = await api(T.v1, 'POST', `/vendor/consumer-rfq/${id}/quote`, { price: 450, message: 'Can do 450 each.' });
    check('Vendor quotes', q.status === 200, q.status);
    const d = (await api(T.cust, 'GET', `/user/consumer-rfq/${id}`)).data;
    const acc = await api(T.cust, 'POST', `/user/consumer-rfq/${id}/accept`, { offerVersion: d.currentOffer?.version, shippingAddressId: String(ADDR) });
    singleOrderId = acc.data?.order?.orderId;
    const order = await M.Order.findOne({ orderId: singleOrderId }).lean();
    check('Customer accepts → one order with the vendor, linked to the RFQ', acc.status === 200 && order && String(order.vendorItems[0].vendorId) === String(V1) && order.rfqId && order.orderType === 'rfq', [acc.status, singleOrderId]);
    const again = await api(T.cust, 'POST', `/user/consumer-rfq/${id}/accept`, { offerVersion: d.currentOffer?.version, shippingAddressId: String(ADDR) });
    check('Accepting twice does not create a second order', again.status === 409 && (await M.Order.countDocuments({ rfqId: order.rfqId })) === 1, again.status);

    // Online payment only: until it is paid the seller does not get the order and no stock is taken.
    const stockOf = async () => (await M.Product.findById(P_SINGLE).lean()).stockQuantity;
    const stockBefore = await stockOf();
    const hidden = await api(T.v1, 'GET', `/vendor/orders/${singleOrderId}`);
    const forced = await api(T.v1, 'PATCH', `/vendor/orders/${singleOrderId}/status`, { status: 'processing' });
    check('Unpaid RFQ order: card payment due, hidden from the seller, cannot be processed', order.paymentMethod === 'card' && order.awaitingPayment === true && hidden.status === 404 && forced.status === 404, [order.paymentMethod, hidden.status, forced.status]);
    const start = await api(T.cust, 'POST', '/user/payments/retry', { orderId: singleOrderId });
    const rzpId = start.data?.id;
    const paid = await api(T.cust, 'POST', '/user/payments/verify', { orderId: singleOrderId, razorpay_order_id: rzpId, razorpay_payment_id: 'pay_ACC_RFQ1', razorpay_signature: sign(rzpId, 'pay_ACC_RFQ1') });
    const after = await M.Order.findOne({ orderId: singleOrderId }).lean();
    const shown = await api(T.v1, 'GET', `/vendor/orders/${singleOrderId}`);
    check('Paid online → the seller gets the order and stock is taken once', paid.status === 200 && after.paymentStatus === 'paid' && after.awaitingPayment === false && shown.status === 200 && (await stockOf()) === stockBefore - 20, [start.status, paid.status, shown.status, stockBefore, await stockOf()]);
}

// ═════════════ Test 2 — Multi-item RFQ, same vendor ═════════════
section('Test 2 — Multi-item RFQ, one vendor, eight products');
{
    for (const p of V1_EIGHT) await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(p), quantity: 10 });
    const r = await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'Plant spares', delivery, submissionKey: 'acc-t2' });
    check('One master RFQ with eight line items', r.status === 201 && r.data.lines.length === 8 && r.data.lines.every((l, i) => l.lineId === `${r.data.masterRfqId}-L${i + 1}`), r.data?.masterRfqId);
    check('All eight lines routed to the one vendor', r.data.lines.every((l) => String(l.vendorId) === String(V1)), 'Alpha');
    const v1 = await api(T.v1, 'GET', '/vendor/multi-rfq');
    const v2 = await api(T.v2, 'GET', '/vendor/multi-rfq');
    check('Vendor sees it with eight lines; other vendors see nothing', v1.data.items.some((x) => x.lineCount === 8) && v2.data.items.length === 0, [v1.data.items[0]?.lineCount, v2.data.items.length]);
}

// ═════════════ Test 3 — Multi-item RFQ, multiple vendors ═════════════
section('Test 3 — Multi-item RFQ, three vendors');
let R3;
{
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(V1_EIGHT[0]), quantity: 30 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V2), quantity: 10 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V3), quantity: 200 });
    const r = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq`, { title: 'Office fit-out', delivery, submissionKey: 'acc-t3' });
    R3 = r.data;
    check('One master RFQ across three vendors', r.status === 201 && R3.lines.length === 3 && new Set(R3.lines.map((l) => String(l.vendorId))).size === 3, R3?.lines?.map((l) => l.sellerName));
    const seen = {};
    for (const [k, t] of [['v1', T.v1], ['v2', T.v2], ['v3', T.v3]]) seen[k] = (await api(t, 'GET', `/vendor/multi-rfq/${R3._id}`)).data?.lines?.map((l) => l.productName);
    check('Each vendor receives only its own product', JSON.stringify(seen) === JSON.stringify({ v1: ['Alpha Item 1'], v2: ['LED Panel'], v3: ['Copper Cable'] }), seen);
    check('An unrelated vendor cannot open it', (await api(T.v4, 'GET', `/vendor/multi-rfq/${R3._id}`)).status === 404, 404);
    const q = {};
    q.v1 = (await api(T.v1, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: R3.lines[0].lineId, unitPrice: 95, gstRate: 18 }] })).data?.quotations?.[0];
    q.v2 = (await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: R3.lines[1].lineId, unitPrice: 950, gstRate: 18 }] })).data?.quotations?.[0];
    q.v3 = (await api(T.v3, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: R3.lines[2].lineId, unitPrice: 75, gstRate: 18 }] })).data?.quotations?.[0];
    const vendorSeesOthers = (await api(T.v2, 'GET', `/vendor/multi-rfq/${R3._id}`)).data;
    check("A vendor never sees competitors' quotations", !JSON.stringify(vendorSeesOthers).includes(String(q.v1?.quotationId)) && !JSON.stringify(vendorSeesOthers).includes(String(q.v3?.quotationId)), 'masked');
    const award = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: R3.lines.map((l, i) => ({ lineId: l.lineId, quotationId: [q.v1, q.v2, q.v3][i].quotationId })) });
    const pos = await M.PurchaseOrder.find({ multiRfqId: R3._id }).lean();
    const orders = await M.Order.find({ multiRfqId: R3._id }).lean();
    check('Award: one PO and one order per vendor, linked to the master RFQ', award.status === 200 && pos.length === 3 && orders.length === 3 && pos.every((p) => orders.some((o) => String(o._id) === String(p.orderId))), [pos.length, orders.length]);
    const reAward = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: R3.lines[0].lineId, quotationId: q.v1.quotationId }] });
    check('Awarding the same line again creates nothing', reAward.status >= 400 && (await M.PurchaseOrder.countDocuments({ multiRfqId: R3._id })) === 3, reAward.status);
}

// ═════════════ Test 4 — General SourceNow ═════════════
section('Test 4 — General SourceNow: PLE Admin first, then allocation');
let RG;
{
    const c = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Industrial chiller 5TR', category: 'Machinery', quantity: 2, expectedBudget: 500000, description: 'Water cooled', requestType: 'GENERAL' });
    RG = c.data?.requestId;
    check('Customer raises a general SourceNow request', c.status === 201 && !!RG, c.status);
    const frac = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Half chiller', category: 'Machinery', quantity: 2.5, expectedBudget: 1000, requestType: 'GENERAL' });
    check('A fractional quantity is refused', frac.status === 400, frac.body?.message);
    const adminList = await api(T.admin, 'GET', '/admin/product-requests?limit=50');
    check('It reaches PLE Admin first', JSON.stringify(adminList.data).includes(RG), 'in admin queue');
    const vBefore = await Promise.all([T.v1, T.v2, T.v3, T.v4].map((t) => api(t, 'GET', '/vendor/product-requests')));
    check('No vendor sees it before allocation (no broadcast)', vBefore.every((r) => !JSON.stringify(r.data || {}).includes(RG)), vBefore.map((r) => r.status));
    const early = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/accept-window`);
    check('A vendor cannot act on it before allocation', early.status >= 400, early.status);
    const badWindows = [];
    for (const w of [0, -3, 2.5, 31]) badWindows.push((await api(T.admin, 'POST', `/admin/product-requests/${RG}/open-vendor-window`, { windowDays: w, vendorIds: [String(V1)] })).status);
    check('A vendor window of 0, negative, fractional or over 30 days is refused', badWindows.every((st) => st === 400), badWindows);
    const alloc = await api(T.admin, 'POST', `/admin/product-requests/${RG}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1), String(V2)], note: 'INTERNAL: Bravo is backup only' });
    check('Admin allocates it to suitable vendors', alloc.status === 200, alloc.status);
    const v1Sees = JSON.stringify((await api(T.v1, 'GET', '/vendor/product-requests')).data || {}).includes(RG);
    const v4Sees = JSON.stringify((await api(T.v4, 'GET', '/vendor/product-requests')).data || {}).includes(RG);
    check('Allocated vendors see it; others still do not', v1Sees && !v4Sees, [v1Sees, v4Sees]);
    const v4Acts = await api(T.v4, 'POST', `/vendor/product-requests/${RG}/accept-window`);
    check('A non-allocated vendor cannot accept it', v4Acts.status >= 400, v4Acts.status);
    const accepted = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/accept-window`);
    check('An allocated vendor accepts it', accepted.status === 200, accepted.status);
    const custView = (await api(T.cust, 'GET', `/user/product-requests/${RG}`)).data;
    const ah = custView?.allocationHistory || [];
    check('Customer sees the allocation history (vendors, when), without admin notes or IDs', ah.length >= 1 && ah[0].vendorNames?.includes('Alpha Store') && !JSON.stringify(ah).includes('performedBy') && !JSON.stringify(ah).includes('vendorIds') && !('note' in ah[0]), ah[0]);
    const custList = JSON.stringify((await api(T.cust, 'GET', '/user/product-requests')).data || {});
    check('The customer list also carries only the cleaned history', !custList.includes('performedByName') && !custList.includes('Meera Kapoor'), 'clean');
    const vList = JSON.stringify((await api(T.v1, 'GET', '/vendor/product-requests')).data || {});
    check("Vendors never receive the customer's phone or email (contact stays on PLE)", !vList.includes('9000000001') && !vList.includes('cara@example.com') && vList.includes('Cara Customer'), 'name only');
    const leaks = (text) => ['Bravo', 'INTERNAL', 'Meera', String(V2)].filter((x) => text.includes(x));
    const acceptedText = JSON.stringify(accepted.data || {});
    check('The vendor list and accept response carry no other vendor, admin name or admin note', !leaks(vList).length && !leaks(acceptedText).length, [leaks(vList), leaks(acceptedText)]);
}

// ═════════════ Test 5 — Vendor-specific SourceNow ═════════════
section('Test 5 — Vendor-specific SourceNow: exclusively to Vendor XYZ');
{
    const c = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Custom brass fittings', category: 'Hardware', quantity: 500, expectedBudget: 90000, requestType: 'SHOP_SPECIFIC', targetEntityType: 'Vendor', targetEntityId: String(V3) });
    const rid = c.data?.requestId;
    check('Customer picks Vendor XYZ', c.status === 201 && !!rid, c.status);
    const xyzBefore = JSON.stringify((await api(T.v3, 'GET', '/vendor/product-requests')).data || {}).includes(rid);
    check('It still reaches PLE Admin first (XYZ does not see it yet)', !xyzBefore, xyzBefore);
    const wrong = await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
    check('Admin cannot allocate it to another vendor', wrong.status >= 400, wrong.body?.message);
    const both = await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V3), String(V1)] });
    check('Admin cannot add other vendors alongside XYZ', both.status >= 400, both.status);
    const ok = await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V3)] });
    const xyzSees = JSON.stringify((await api(T.v3, 'GET', '/vendor/product-requests')).data || {}).includes(rid);
    const othersSee = (await Promise.all([T.v1, T.v2, T.v4].map((t) => api(t, 'GET', '/vendor/product-requests')))).some((r) => JSON.stringify(r.data || {}).includes(rid));
    check('Allocated exclusively to XYZ', ok.status === 200 && xyzSees && !othersSee, [ok.status, xyzSees, othersSee]);
}

// ═════════════ Test 6 — Regulated chat ═════════════
section('Test 6 — Regulated chat with the assigned vendor');
let threadId;
{
    const init = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/chat/initiate`);
    threadId = init.data?._id;
    check("Opening the chat does not hand the vendor the customer's phone or email", !JSON.stringify(init.data || {}).includes('9000000001') && !JSON.stringify(init.data || {}).includes('cara@example.com'), 'stripped');
    check('Assigned vendor opens the SourceNow chat', init.status === 200 && !!threadId, init.status);
    const notAssigned = await api(T.v2, 'POST', `/vendor/product-requests/${RG}/chat/initiate`);
    check('An allocated but not-accepted vendor cannot open it', notAssigned.status === 403, notAssigned.status);
    const custThreads = await api(T.cust, 'GET', '/user/chat/vendor/threads');
    check('Customer has the thread', JSON.stringify(custThreads.data || {}).includes(String(threadId)), custThreads.status);
    const m1 = await api(T.cust, 'POST', `/user/chat/vendor/threads/${threadId}/messages`, { message: 'Can you do 2 units with installation?' });
    const m2 = await api(T.v1, 'POST', `/vendor/chat/threads/${threadId}/messages`, { message: 'Yes, installation included. Final proposal coming in the Transaction Box.' });
    check('Customer and vendor exchange messages', [m1.status, m2.status].every((s) => s === 200 || s === 201), [m1.status, m2.status]);
    const blocked = await api(T.cust, 'POST', `/user/chat/vendor/threads/${threadId}/messages`, { message: 'call me on 98765 43210' });
    check('Contact details are blocked by moderation (payment stays on PLE)', blocked.status === 422, blocked.body?.code);
    const offer = await api(T.v1, 'POST', `/vendor/chat/threads/${threadId}/proposal`, { price: 100, quantity: 1 });
    check('Chat price offers are refused here: terms go through the Transaction Box', offer.status === 400 && /Transaction Box/.test(offer.body?.message), offer.body?.message);
    const tx = await api(T.cust, 'GET', `/user/product-requests/${RG}/transaction`);
    check('Transaction Box available to the customer', tx.status === 200 && !!tx.data, tx.status);
}

// ═════════════ Test 9 — Mutual confirmation (needed before payment) ═════════════
section('Test 9 — Mutual confirmation → PO generated and linked');
let poRG;
{
    const p = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/proposals`, { kind: 'final', itemName: 'Industrial chiller 5TR (installed)', quantity: 2, unitPrice: 200000, gstRate: 18, deliveryCharge: 5000, deliveryEstimate: '14 days', paymentTerms: { mode: 'FULL_ADVANCE' } });
    check('Vendor submits the final proposal', p.status === 201 || p.status === 200, p.status);
    const vtx = (await api(T.v1, 'GET', `/vendor/product-requests/${RG}/transaction`)).data;
    check('The vendor allocation history shows only its own entries, never competitors', (vtx.allocationHistory || []).length >= 1 && !JSON.stringify(vtx.allocationHistory).includes('Bravo'), vtx.allocationHistory);
    check('The vendor Transaction Box carries no other vendor, admin name or admin note', !['Bravo', 'INTERNAL', 'Meera', String(V2)].some((x) => JSON.stringify(vtx).includes(x)), vtx.stateHistory);
    const tx = (await api(T.cust, 'GET', `/user/product-requests/${RG}/transaction`)).data;
    check('Server computes the total (₹4,77,000)', tx.proposals?.at?.(-1)?.totals?.total === 477000 || JSON.stringify(tx).includes('477000'), 'total');
    const early = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version });
    check('Vendor cannot confirm before the customer', early.status >= 400 && !(await M.PurchaseOrder.exists({ productRequestId: (await M.ProductRequest.findOne({ requestId: RG }))._id })), early.status);
    const cc = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version, addressId: String(ADDR) });
    const [vc1, vc2] = await Promise.all([
        api(T.v1, 'POST', `/vendor/product-requests/${RG}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version }),
        api(T.v1, 'POST', `/vendor/product-requests/${RG}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version }),
    ]);
    const doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    const pos = await M.PurchaseOrder.find({ productRequestId: doc._id }).lean();
    poRG = pos[0];
    check('Both confirm → transaction confirmed, exactly one PO (even with a double tap)', cc.status === 200 && [vc1.status, vc2.status].includes(200) && pos.length === 1 && doc.procurementState === 'PAYMENT_PENDING', [cc.status, vc1.status, vc2.status, pos.length, doc.procurementState]);
    check('PO linked to the ticket and the confirmed version', String(doc.transaction.purchaseOrderId) === String(poRG._id) && poRG.poNumber === doc.transaction.poNumber && /^PO-SN-/.test(poRG.poNumber), poRG?.poNumber);
    const change = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/proposals`, { kind: 'final', itemName: 'x', quantity: 2, unitPrice: 1, gstRate: 18, paymentTerms: { mode: 'FULL_ADVANCE' } });
    check('Locked terms cannot be changed afterwards', change.status >= 400, change.status);
}

// ═════════════ Test 10 — Cancellation restrictions ═════════════
section('Test 10 — Cancellation before / after confirmation');
{
    const c = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/cancel`, { reason: 'Changed my mind', category: 'OTHER' });
    let doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    check('After confirmation the customer can only REQUEST cancellation', c.status === 200 && doc.transaction.cancellation.status === 'REQUESTED' && doc.procurementState === 'PAYMENT_PENDING', doc.transaction.cancellation.status);
    const self = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/cancellation-response`, { agree: true });
    check('The requesting party cannot approve its own request', self.status === 403, self.status);
    const no = await api(T.v1, 'POST', `/vendor/product-requests/${RG}/transaction/cancellation-response`, { agree: false });
    check('Vendor declines → still binding', no.status === 200 && no.data.state === 'PAYMENT_PENDING', no.data?.state);
    const adm = await api(T.admin, 'POST', `/admin/product-requests/${RG}/transaction/cancellation-decision`, { approve: false, note: 'No contractual ground' });
    doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    check('PLE Admin rejects it → still binding, decision recorded', adm.status === 200 && doc.transaction.cancellation.status === 'REJECTED', doc.transaction.cancellation.status);
    // Before confirmation: free withdrawal (Test 5's ticket is unconfirmed)
    const pre = await M.ProductRequest.findOne({ productName: 'Custom brass fittings' }).lean();
    const wd = await api(T.cust, 'POST', `/user/product-requests/${pre.requestId}/transaction/cancel`, { reason: 'Found elsewhere' });
    check('Before confirmation the customer can withdraw freely', wd.status === 200 && wd.data.state === 'CANCELLED', wd.data?.state);
}

// ═════════════ Test 7 — Payment through chat (Transaction Box) ═════════════
section('Test 7 — Payment in the Transaction Box updates every record');
let orderRG, payOid;
{
    const start = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/pay`, { amount: 1 });
    payOid = start.data?.razorpayOrder?.id;
    check('Pay starts for the locked amount (client amount ignored)', start.status === 200 && start.data.razorpayOrder.amount === 47700000, start.data?.razorpayOrder?.amount);
    const v = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/pay/verify`, { razorpay_order_id: payOid, razorpay_payment_id: 'pay_ACC_SN1', razorpay_signature: sign(payOid, 'pay_ACC_SN1') });
    const doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    orderRG = await M.Order.findOne({ requestProductId: doc._id }).lean();
    const po = await M.PurchaseOrder.findById(poRG._id).lean();
    const comm = await M.Commission.find({ orderId: orderRG?._id }).lean();
    check('Verified payment → SourceNow ticket paid and in fulfilment', v.status === 200 && doc.procurementState === 'FULFILMENT_IN_PROGRESS' && doc.transaction.amountPaid === 477000, doc.procurementState);
    check('One order, paid, for the vendor, from the locked terms', orderRG?.paymentStatus === 'paid' && orderRG.total === 477000 && String(orderRG.vendorItems[0].vendorId) === String(V1), orderRG?.paymentStatus);
    check('PO linked to the order and marked Paid', po.paymentStatus === 'Paid' && String(po.orderId) === String(orderRG._id), po.paymentStatus);
    check('Seller record: commission (platform fee) and seller earnings (incl. GST collected) created', comm.length === 1 && comm[0].commission === 40000 && comm[0].gstCollected === 72000 && comm[0].vendorEarnings === 432000, comm.map((c) => [c.commission, c.vendorEarnings]));
    check('Gateway charges recorded separately', orderRG.gatewayCharges?.fee === 507.2 && orderRG.gatewayCharges?.tax === 77.37, orderRG.gatewayCharges);
    const vendorView = await api(T.v1, 'GET', `/vendor/product-requests/${RG}/transaction`);
    const ptx = (await api(T.cust, 'GET', `/user/product-requests/${RG}/transaction`)).data;
    const paid = ptx.payment?.schedule?.find((x) => x.status === 'paid');
    const hist = ptx.payment?.history || [];
    check('Transaction Box gives the payment reference and a payment history', paid?.razorpayPaymentId === 'pay_ACC_SN1' && hist.some((h) => h.razorpayPaymentId === 'pay_ACC_SN1' && h.status === 'captured' && h.amount === 477000), [paid?.razorpayPaymentId, hist.length]);
    check('Vendor sees the payment in its Transaction Box', JSON.stringify(vendorView.data?.payment || {}).includes('477000'), vendorView.status);
}

// ═════════════ Test 8 — Duplicate payment callbacks ═════════════
section('Test 8 — Duplicate gateway notifications');
{
    const before = { orders: await M.Order.countDocuments({}), comm: await M.Commission.countDocuments({}), fee: (await M.Order.findById(orderRG._id).lean()).gatewayCharges.fee };
    const w1 = await webhook('payment.captured', { id: 'pay_ACC_SN1', order_id: payOid, amount: 47700000, fee: 50720, tax: 7737 });
    const w2 = await webhook('payment.captured', { id: 'pay_ACC_SN1', order_id: payOid, amount: 47700000, fee: 50720, tax: 7737 }, 'evt_acc_dup');
    const w3 = await webhook('payment.captured', { id: 'pay_ACC_SN1', order_id: payOid, amount: 47700000, fee: 50720, tax: 7737 }, 'evt_acc_dup');
    const verifyAgain = await api(T.cust, 'POST', `/user/product-requests/${RG}/transaction/pay/verify`, { razorpay_order_id: payOid, razorpay_payment_id: 'pay_ACC_SN1', razorpay_signature: sign(payOid, 'pay_ACC_SN1') });
    const after = { orders: await M.Order.countDocuments({}), comm: await M.Commission.countDocuments({}), fee: (await M.Order.findById(orderRG._id).lean()).gatewayCharges.fee };
    check('Webhook after checkout, repeated deliveries and a repeated verify all accepted quietly', [w1.status, w2.status, w3.status, verifyAgain.status].every((s) => s === 200), [w1.status, w2.status, w3.status, verifyAgain.status]);
    check('No duplicate order, commission or gateway fee', JSON.stringify(before) === JSON.stringify(after), after);
    const doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    check('Ticket ledger has the one payment', doc.transaction.payments.filter((p) => p.status === 'captured').length === 1 && doc.transaction.amountPaid === 477000, doc.transaction.amountPaid);
    check('Webhook event stored once (replays skipped)', (await M.PaymentWebhookEvent.countDocuments({ eventId: 'evt_acc_dup' })) === 1, 1);
}

// ═════════════ Test 11 — Employee Internal PO ═════════════
section('Test 11 — Employee Internal PO');
{
    await api(T.admin, 'PUT', `/admin/internal-purchases/signatories/${SIGNER}`, { enabled: true, approvalLimit: 500000 });
    const c = await api(T.staff, 'POST', '/admin/internal-purchases', { items: [{ description: 'Laptop', quantity: 2, unitPrice: 50000, gstRate: 18 }], supplier: { vendorId: String(V1) }, justification: 'New hires', submissionKey: 'acc-ipr-1' });
    const id = c.data?._id;
    check('Employee submits a purchase request', c.status === 201 && c.data.origin === 'EMPLOYEE' && c.data.status === 'Pending Admin Review', c.data?.status);
    const self = await api(T.staff, 'POST', `/admin/internal-purchases/${id}/review`, { decision: 'APPROVED' });
    check('Employee cannot approve it', self.status === 403 || self.status === 404, self.status);
    const r = await api(T.reviewer, 'POST', `/admin/internal-purchases/${id}/review`, { decision: 'APPROVED', note: 'Budget OK' });
    check('Admin reviews it', r.status === 200 && r.data.status === 'Pending Signatory', r.data?.status);
    const revSign = await api(T.reviewer, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('The reviewer is not a signatory and cannot sign', revSign.status === 403, revSign.status);
    const s = await api(T.signer, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('Authorised signatory approves → official PO generated', s.status === 200 && s.data.status === 'PO Generated' && /^PLE-IPO-/.test(s.data.po.poNumber) && s.data.po.signatory.name === 'Sid Signatory', s.data?.po?.poNumber);
    const iss = await api(T.reviewer, 'POST', `/admin/internal-purchases/${id}/issue`, {});
    check('PO issued to the supplier', iss.status === 200 && iss.data.status === 'Issued to Supplier', iss.data?.status);
}

// ═════════════ Test 12 — Admin Internal PO ═════════════
section('Test 12 — Admin Internal PO: approval controls and no self-approval');
{
    const c = await api(T.signer, 'POST', '/admin/internal-purchases', { items: [{ description: 'Office chairs', quantity: 10, unitPrice: 4000, gstRate: 18 }], supplier: { name: 'Comfort Furniture', email: 'sales@comfort.example.com' }, justification: 'New floor' });
    const id = c.data?._id;
    check('Admin initiates a purchase', c.status === 201 && c.data.origin === 'ADMIN', c.data?.origin);
    const selfReview = await api(T.signer, 'POST', `/admin/internal-purchases/${id}/review`, { decision: 'APPROVED' });
    check('Admin cannot review their own request', selfReview.status === 403, selfReview.body?.message);
    await api(T.reviewer, 'POST', `/admin/internal-purchases/${id}/review`, { decision: 'APPROVED' });
    const selfSign = await api(T.signer, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('Requester (a signatory) cannot sign their own request', selfSign.status === 403, selfSign.body?.message);
    await api(T.admin, 'PUT', `/admin/internal-purchases/signatories/${REVIEWER}`, { enabled: true, approvalLimit: 1000000 });
    const reviewerSign = await api(T.reviewer, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('The admin who reviewed it cannot also sign it', reviewerSign.status === 403, reviewerSign.body?.message);
    await api(T.admin, 'PUT', `/admin/internal-purchases/signatories/${STAFF}`, { enabled: true, approvalLimit: 20000 });
    const overLimit = await api(T.staff, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('A signatory cannot sign above their limit', overLimit.status === 403 && /limit/.test(overLimit.body?.message), overLimit.body?.message);
    await api(T.admin, 'PUT', `/admin/internal-purchases/signatories/${STAFF}`, { enabled: true, approvalLimit: 100000 });
    const ok = await api(T.staff, 'POST', `/admin/internal-purchases/${id}/sign`, { decision: 'APPROVED' });
    check('A different signatory within the limit signs it', ok.status === 200 && ok.data.status === 'PO Generated', ok.data?.status);
}

// ═════════════ Test 13 — Seller sales reporting ═════════════
section('Test 13 — Seller sales: category-wise and consolidated');
{
    // A regular catalogue order (cash on delivery) from Alpha, delivered.
    const addr = { name: 'Cara Customer', email: 'cara@example.com', phone: '9000000001', address: '12 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India' };
    const placed = await api(T.cust, 'POST', '/user/orders', { shippingAddress: addr, paymentMethod: 'cod', shippingOption: 'standard', items: [{ productId: String(P_SHELF), quantity: 5 }] });
    const regular = placed.data?.orderId || placed.data?.order?.orderId || placed.data?.orders?.[0]?.orderId;
    check('Regular checkout order placed', [200, 201].includes(placed.status) && !!regular, [placed.status, placed.body?.message]);
    await vendorOrderStatus(T.v1, regular, ['processing', 'shipped', 'delivered']);
    // The single-item RFQ order (Test 1, paid online) delivered by Alpha.
    await vendorOrderStatus(T.v1, singleOrderId, ['processing', 'shipped', 'delivered']);
    // Multi-item RFQ: the company pays online (wallet), then Alpha delivers.
    const alphaPo = await M.PurchaseOrder.findOne({ multiRfqId: R3._id, vendorId: V1 }).lean() || (await M.PurchaseOrder.find({ multiRfqId: R3._id }).lean()).find(async (p) => String((await M.Order.findById(p.orderId).lean()).vendorItems[0].vendorId) === String(V1));
    const alphaMultiOrder = await M.Order.findById(alphaPo.orderId).lean();
    const walletService = await imp('services/wallet.service.js');
    const wallet = await walletService.getOrCreateWallet(B2BA);
    wallet.balance = 10000000;
    await wallet.save();
    const paid = await api(T.b2bAdmin, 'POST', `${B}/rfq-payments`, { orderIds: [String(alphaPo.orderId)], method: 'wallet' });
    check('The company pays the multi-item RFQ order online', paid.status === 200 && (await M.Order.findById(alphaPo.orderId).lean()).paymentStatus === 'paid', paid.status);
    await vendorOrderStatus(T.v1, alphaMultiOrder.orderId, ['processing', 'shipped', 'delivered']);

    const regularOrder = await M.Order.findOne({ orderId: regular }).lean();
    const singleOrder = await M.Order.findOne({ orderId: singleOrderId }).lean();
    const gross = (o) => o.vendorItems.filter((g) => String(g.vendorId) === String(V1)).reduce((s, g) => s + g.items.reduce((a, i) => a + (i.taxableAmount || i.price * i.quantity) + (i.gstAmount || 0), 0) + (g.shipping || 0), 0);
    const expected = { REGULAR: gross(regularOrder), SINGLE_RFQ: gross(singleOrder), MULTI_RFQ: gross(alphaMultiOrder), SOURCENOW: gross(orderRG) };
    const R = (await api(T.v1, 'GET', '/vendor/sales-report')).data;
    const got = Object.fromEntries(Object.keys(expected).map((k) => [k, R.categories[k].gross]));
    const round = (n) => Math.round(n * 100) / 100;
    check('Every route appears in its own category', Object.keys(expected).every((k) => round(got[k]) === round(expected[k]) && got[k] > 0), { expected, got });
    check('Total Seller Sales = sum of the categories', round(R.totalSales.gross) === round(Object.values(expected).reduce((a, b) => a + b, 0)), R.totalSales.gross);
    check('Every sale has its seller commission record (none missing)', R.charges.salesWithoutCommissionRecord === 0 && R.charges.platformFee > 0, R.charges);
    check('Delivered sales reached the seller wallet (on hold during the return window)', R.wallet?.onHold > 0 && R.settlement.onHold > 0, [R.wallet?.onHold, R.settlement.onHold]);
    check('SourceNow sale is in fulfilment (awaiting delivery), counted once', R.categories.SOURCENOW.count === 1 && R.settlement.awaitingDelivery === 432000, R.settlement.awaitingDelivery);
    check('Gateway charges reported separately (SourceNow + single RFQ online payments)', R.charges.gatewayFee === 1014.4, R.charges.gatewayFee);
    const A = (await api(T.admin, 'GET', '/admin/sales-report')).data;
    const alpha = A.sellers.find((s) => s.sellerId === String(V1));
    check('PLE Admin sees the same Alpha figures', alpha && alpha.totalSales.gross === R.totalSales.gross, alpha?.totalSales?.gross);
    check('Internal PLE purchases (incl. one from Alpha) are separate, never seller sales', A.internalPurchases.count === 2 && A.internalPurchases.toPleVendors === 1 && alpha.totalSales.gross === R.totalSales.gross, A.internalPurchases);
    const otherVendors = ['v2', 'v3'].map((k) => k);
    const v2 = (await api(T.v2, 'GET', '/vendor/sales-report')).data;
    check('Bravo sees only its own (unpaid) multi-item RFQ order as pending', v2.totalSales.gross === 0 && v2.counts.pending === 1, [v2.totalSales.gross, v2.counts.pending, otherVendors.length]);
}

// ═════════════ consistency ═════════════
section('Consistency across records (§19)');
{
    const doc = await M.ProductRequest.findOne({ requestId: RG }).lean();
    const po = await M.PurchaseOrder.findById(doc.transaction.purchaseOrderId).lean();
    const order = await M.Order.findById(doc.transaction.orderId).lean();
    check('SourceNow ticket ↔ PO ↔ order reference each other', String(po.productRequestId) === String(doc._id) && String(po.orderId) === String(order._id) && String(order.requestProductId) === String(doc._id) && doc.transaction.orderNumber === order.orderId, [doc.requestId, po.poNumber, order.orderId]);
    const dupPo = await M.PurchaseOrder.aggregate([{ $match: { productRequestId: { $ne: null } } }, { $group: { _id: '$productRequestId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
    const dupComm = await M.Commission.aggregate([{ $group: { _id: { o: '$orderId', v: '$vendorId' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
    const dupOrders = await M.Order.aggregate([{ $match: { requestProductId: { $ne: null } } }, { $group: { _id: '$requestProductId', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
    check('No duplicate PO, order or commission anywhere', dupPo.length === 0 && dupComm.length === 0 && dupOrders.length === 0, [dupPo.length, dupOrders.length, dupComm.length]);
    check('Audit trail kept on the ticket', (doc.auditLog || []).length >= 5 && (doc.stateHistory || []).some((h) => h.state === 'PO_GENERATED') && (doc.stateHistory || []).some((h) => h.state === 'PAYMENT_COMPLETED'), (doc.auditLog || []).length);
}

console.log('\nSummary by test:');
for (const [k, v] of Object.entries(results)) console.log(`  ${v.fail ? '❌' : '✅'} ${k}: ${v.pass}/${v.pass + v.fail}`);
console.log(`\n${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
