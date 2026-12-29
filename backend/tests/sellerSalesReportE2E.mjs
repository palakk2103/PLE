// Usage (from /backend): node tests/sellerSalesReportE2E.mjs
// Procurement Requirements §14 (Phase 6) — Test 13: seller sales reporting.
//  - regular orders, single-item RFQ, multi-item RFQ and SourceNow appear category-wise and in Total Seller Sales
//  - recognition policy: only confirmed payments (COD once delivered); pending / failed / cancelled / returned apart
//  - gross, GST, delivery, platform fee, gateway charges, refunds and seller net separately identifiable
//  - RFQ / SourceNow sales get their seller commission (on payment and on delivery), once
//  - repeated webhooks never double count; sellers see only their own sales; filters
//  - PLE Admin: every seller, PLE in-house apart, internal purchases never counted as seller sales
// In-memory MongoDB (replica set), real Express app.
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
process.env.MONGO_URI = mem.getUri('ple_seller_sales');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'test_secret_123', RAZORPAY_WEBHOOK_SECRET: 'whsec_test_456',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
const { handleOrderStatusTransition } = await imp('services/orderStatus.service.js');
const { ensureOrderCommissions } = await imp('services/commission.service.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Admin', 'Vendor', 'Order', 'Commission', 'VendorWallet', 'InternalPurchaseRequest', 'PaymentWebhookEvent']) M[n] = (await imp(`models/${n}.model.js`)).default;
await M.Order.init();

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
let evSeq = 0;
const webhook = async (event, payment, eventId = `evt_${++evSeq}`) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity: { currency: 'INR', method: 'upi', status: 'captured', ...payment } } } });
    const res = await fetch(`${BASE}/payments/razorpay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': crypto.createHmac('sha256', 'whsec_test_456').update(raw).digest('hex'), 'X-Razorpay-Event-Id': eventId },
        body: raw,
    });
    return { status: res.status, body: await res.json().catch(() => null) };
};

// ── seed
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const CUST = await ins(M.User, { name: 'Cara Customer', email: 'cara@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000001' });
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@example.com', password: pw, role: 'admin', isActive: true, status: 'active' });
const STAFF = await ins(M.Admin, { name: 'Esha Employee', email: 'esha@example.com', password: pw, role: 'account_team', isActive: true, status: 'active' });
const V1 = await ins(M.Vendor, { name: 'Volt Owner', storeName: 'Volt Supplies', email: 'volt@example.com', password: pw, status: 'approved', isVerified: true, phone: '9800000000', commissionRate: 10 });
const V2 = await ins(M.Vendor, { name: 'Lumen Owner', storeName: 'Lumen Lighting', email: 'lumen@example.com', password: pw, status: 'approved', isVerified: true, phone: '9800000001', commissionRate: 10 });
const T = {
    v1: signAccessToken({ id: String(V1), role: 'vendor' }),
    v2: signAccessToken({ id: String(V2), role: 'vendor' }),
    admin: signAccessToken({ id: String(ADMIN), role: 'admin' }),
    staff: signAccessToken({ id: String(STAFF), role: 'account_team' }),
    cust: signAccessToken({ id: String(CUST), role: 'customer' }),
};

let seq = 0;
const group = (vendorId, taxable, gst, shipping = 0, status = 'pending') => ({
    vendorId, vendorName: vendorId ? (String(vendorId) === String(V1) ? 'Volt Supplies' : 'Lumen Lighting') : 'PLE',
    items: [{ name: `Item ${++seq}`, price: taxable, quantity: 1, taxableAmount: taxable, gstAmount: gst, gstRate: Math.round((gst / taxable) * 100) }],
    subtotal: taxable, tax: gst, shipping, discount: 0, status,
});
const mkOrder = async (groups, extra = {}) => {
    const total = groups.reduce((s, g) => s + g.subtotal + g.tax + g.shipping, 0);
    return ins(M.Order, {
        orderId: `ORD-T13-${++seq}`, userId: CUST, items: groups.flatMap((g) => g.items.map((i) => ({ ...i, vendorId: g.vendorId }))), vendorItems: groups,
        subtotal: groups.reduce((s, g) => s + g.subtotal, 0), tax: groups.reduce((s, g) => s + g.tax, 0), shipping: groups.reduce((s, g) => s + g.shipping, 0), total,
        status: 'pending', paymentStatus: 'pending', paymentMethod: 'card', orderType: 'b2c', isDeleted: false, ...extra,
    });
};
const PAID = { paymentStatus: 'paid' };

// Regular eStore
const O1 = await mkOrder([group(V1, 1000, 180, 50)], { ...PAID, status: 'delivered' });           // sale 1230 (commission recorded at checkout)
await ins(M.Commission, { orderId: O1, vendorId: V1, vendorName: 'Volt Supplies', subtotal: 1000, commissionRate: 10, commission: 100, vendorEarnings: 900, status: 'pending', clearanceStatus: 'on_hold' });
await mkOrder([group(V1, 500, 90)]);                                                               // pending 590
await mkOrder([group(V1, 700, 126)], { paymentStatus: 'failed' });                                // failed
await mkOrder([group(V1, 2000, 360), group(V2, 1000, 180)], { ...PAID, status: 'processing' });   // V1 sale 2360, V2 sale 1180
await mkOrder([group(V1, 500, 90)], { paymentStatus: 'refunded', status: 'cancelled', refundDetails: { totalRefunded: 590, status: 'processed' } }); // cancelled, refunded 590
await mkOrder([group(V1, 1000, 180)], { ...PAID, status: 'returned', refundDetails: { totalRefunded: 1180, status: 'processed' } });             // returned, refunded 1180
await mkOrder([group(V1, 1000, 180)], { paymentMethod: 'cod', status: 'delivered' });           // COD delivered → sale 1180
await mkOrder([group(V1, 200, 36)], { paymentMethod: 'cod', status: 'shipped' });               // COD not delivered → pending 236
await mkOrder([group(V1, 1000, 0)], { ...PAID, status: 'delivered', createdAt: new Date('2025-01-10T10:00:00Z') }); // outside the date filter
// PLE's own product (no seller)
await mkOrder([group(null, 4000, 720)], { ...PAID, status: 'processing' });                       // PLE in-house 4720
// Single-item RFQ, paid by Razorpay webhook (bank details on order)
const O5 = await mkOrder([group(V1, 10000, 1800)], { orderType: 'rfq', rfqId: new mongoose.Types.ObjectId(), paymentDetails: { razorpayOrderId: 'order_RFQ1', amount: 11800, status: 'created', gatewayName: 'Razorpay' } });
// Multi-item RFQ, bank transfer confirmed, then delivered
const O6 = await mkOrder([group(V1, 3000, 540, 100)], { orderType: 'rfq', multiRfqId: new mongoose.Types.ObjectId(), paymentMethod: 'bank', ...PAID, status: 'shipped' });
// SourceNow: 30% advance received (pending), and one fully paid
await mkOrder([group(V1, 20000, 3600)], { orderType: 'product_request', requestProductId: new mongoose.Types.ObjectId(), paymentPlan: 'PARTIAL_ADVANCE', amountPaid: 7080 });
await mkOrder([group(V1, 10000, 1800)], { orderType: 'product_request', requestProductId: new mongoose.Types.ObjectId(), paymentPlan: 'FULL_ADVANCE', amountPaid: 11800, ...PAID, status: 'processing' });
// Internal PLE purchase from Volt: never a seller sale
await ins(M.InternalPurchaseRequest, { requestNumber: 'IPR-T13-1', origin: 'EMPLOYEE', requester: { adminId: STAFF, name: 'Esha Employee' }, supplier: { vendorId: V1, name: 'Volt Supplies' }, items: [{ description: 'Cables', quantity: 1, unitPrice: 42373, gstRate: 18 }], estimate: { subtotal: 42373, tax: 7627, total: 50000 }, justification: 'Office wiring', status: 'Issued to Supplier', po: { poNumber: 'PLE-IPO-T13', issueDate: new Date(), subtotal: 42373, tax: 7627, total: 50000 }, approvals: [], auditLog: [] });

const RANGE = '?from=2026-01-01';

// ── 1. payment and delivery feed the seller records
console.log('\n— Payment, delivery and commission records');
{
    const w1 = await webhook('payment.captured', { id: 'pay_RFQ1', order_id: 'order_RFQ1', amount: 1180000, fee: 23600, tax: 3600 });
    const o5 = await M.Order.findById(O5).lean();
    check('RFQ order paid by webhook; gateway fee and its GST recorded', w1.status === 200 && o5.paymentStatus === 'paid' && o5.gatewayCharges?.fee === 236 && o5.gatewayCharges?.tax === 36, [w1.status, o5.paymentStatus, o5.gatewayCharges]);
    const c5 = await M.Commission.find({ orderId: O5 }).lean();
    check('RFQ sale gets its seller commission on payment (10% platform fee, seller net 9,000 + 1,800 GST collected)', c5.length === 1 && c5[0].commission === 1000 && c5[0].gstCollected === 1800 && c5[0].vendorEarnings === 10800 && c5[0].clearanceStatus === 'pending_delivery', c5.map((c) => [c.commission, c.vendorEarnings]));
    const w2 = await webhook('payment.captured', { id: 'pay_RFQ1', order_id: 'order_RFQ1', amount: 1180000, fee: 23600, tax: 3600 });
    const o5b = await M.Order.findById(O5).lean();
    check('Repeated webhook: no second fee, no second commission', w2.status === 200 && o5b.gatewayCharges.fee === 236 && (await M.Commission.countDocuments({ orderId: O5 })) === 1, [o5b.gatewayCharges, await M.Commission.countDocuments({ orderId: O5 })]);

    const o6 = await M.Order.findById(O6);
    await handleOrderStatusTransition(o6, 'delivered', { updatedByRole: 'admin', notifyCustomer: false });
    const c6 = await M.Commission.find({ orderId: O6 }).lean();
    const wallet = await M.VendorWallet.findOne({ vendorId: V1 }).lean();
    check('Multi-item RFQ (bank transfer) delivered: commission created and seller earnings put on hold', c6.length === 1 && c6[0].vendorEarnings === 3240 && c6[0].clearanceStatus === 'on_hold' && wallet?.onHold === 3240, [c6.map((c) => c.clearanceStatus), wallet?.onHold]);
    const again = await ensureOrderCommissions(await M.Order.findById(O1).lean());
    check('Checkout order that already has its commission: nothing added', again === 0 && (await M.Commission.countDocuments({ orderId: O1 })) === 1, again);
}

// ── 2. seller dashboard (Test 13)
console.log('\n— Seller dashboard: category-wise and consolidated');
let R;
{
    R = (await api(T.v1, 'GET', `/vendor/sales-report${RANGE}`)).data;
    const c = R.categories;
    check('Regular eStore sales = 1,230 + 2,360 + 1,180 (COD delivered)', c.REGULAR.gross === 4770 && c.REGULAR.count === 3, c.REGULAR);
    check('Single-item RFQ sales = 11,800', c.SINGLE_RFQ.gross === 11800 && c.SINGLE_RFQ.count === 1, c.SINGLE_RFQ);
    check('Multi-item RFQ sales = 3,640 (incl. ₹100 delivery)', c.MULTI_RFQ.gross === 3640 && c.MULTI_RFQ.shipping === 100, c.MULTI_RFQ);
    check('SourceNow sales = 11,800 (the part-paid one is not counted)', c.SOURCENOW.gross === 11800 && c.SOURCENOW.count === 1, c.SOURCENOW);
    check('Total Seller Sales = sum of the four categories = 32,010', R.totalSales.gross === 32010 && R.totalSales.gross === c.REGULAR.gross + c.SINGLE_RFQ.gross + c.MULTI_RFQ.gross + c.SOURCENOW.gross, R.totalSales);
    check('Taxable value, GST and delivery kept apart', R.totalSales.taxable === 27000 && R.totalSales.gst === 4860 && R.totalSales.shipping === 150, R.totalSales);
    check('Counts: 12 orders, 6 sales, 3 completed (delivered), 3 pending, 1 failed, 1 cancelled, 1 returned', JSON.stringify(R.counts) === JSON.stringify({ orders: 12, sales: 6, completed: 3, pending: 3, failed: 1, cancelled: 1, returned: 1, refunded: 0 }), R.counts);
    check('Pending payments 24,426 tracked separately, 7,080 advance received', R.payments.pending === 24426 && R.payments.pendingReceived === 7080 && R.payments.successful === 32010 && R.payments.failedCount === 1, R.payments);
    check('Refunds 1,770; cancelled 590; returned 1,180', R.refundsAndCancellations.refunded === 1770 && R.refundsAndCancellations.cancelledValue === 590 && R.refundsAndCancellations.returnedValue === 1180, R.refundsAndCancellations);
    check('Platform fee 1,400 (commission ledger); gateway fee 236 incl. GST 36', R.charges.platformFee === 1400 && R.charges.gatewayFee === 236 && R.charges.gatewayTax === 36, R.charges);
    check('Sales without a commission record are flagged (older raw orders)', R.charges.salesWithoutCommissionRecord === 3, R.charges.salesWithoutCommissionRecord);
    check('Settlement: seller net 14,940 = awaiting delivery 10,800 + on hold 4,140 (earnings include GST collected)', R.settlement.sellerNet === 14940 && R.settlement.awaitingDelivery === 10800 && R.settlement.onHold === 4140, R.settlement);
    check('Wallet balances shown', R.wallet?.onHold === 3240, R.wallet);
    check('Internal PLE purchase from this vendor is not in its sales', R.totalSales.gross === 32010, R.totalSales.gross);
    check('Recognition policy is returned for display', Array.isArray(R.policy) && R.policy.length >= 4, R.policy?.length);
    const all = (await api(T.v1, 'GET', '/vendor/sales-report')).data;
    check('Without a date filter the 2025 order is included', all.categories.REGULAR.gross === 5770, all.categories.REGULAR.gross);
}

// ── 3. filters
console.log('\n— Filters');
{
    const sn = (await api(T.v1, 'GET', `/vendor/sales-report${RANGE}&category=SOURCENOW`)).data;
    check('Category filter: SourceNow only', sn.totalSales.gross === 11800 && sn.categories.REGULAR.gross === 0 && sn.counts.orders === 2, [sn.totalSales.gross, sn.counts.orders]);
    const del = (await api(T.v1, 'GET', `/vendor/sales-report${RANGE}&status=delivered`)).data;
    check('Order status filter: delivered', del.totalSales.gross === 1230 + 1180 + 3640 && del.counts.orders === 3, [del.totalSales.gross, del.counts]);
    const bad = await api(T.v1, 'GET', '/vendor/sales-report?category=GIFT');
    check('Unknown category refused', bad.status === 400, bad.body?.message);
    const badDate = await api(T.v1, 'GET', '/vendor/sales-report?from=not-a-date');
    check('Bad date refused', badDate.status === 400, badDate.body?.message);
    const tx = (await api(T.v1, 'GET', `/vendor/sales-report/transactions${RANGE}&limit=5`)).data;
    check('Transactions list: 12 lines, paginated', tx.total === 12 && tx.items.length === 5 && tx.pages === 3 && tx.items.every((r) => r.sellerId === String(V1)), [tx.total, tx.items.length, tx.pages]);
    const pend = (await api(T.v1, 'GET', `/vendor/sales-report/transactions${RANGE}&state=pending`)).data;
    const advance = pend.items.find((r) => r.category === 'SOURCENOW');
    check('Pending transactions, with the SourceNow advance received', pend.total === 3 && advance?.received === 7080 && advance?.gross === 23600, pend.items.map((r) => [r.category, r.gross, r.received]));
}

// ── 4. access
console.log('\n— Access');
{
    const v2 = (await api(T.v2, 'GET', '/vendor/sales-report')).data;
    check("Another seller sees only its own share of the shared order", v2.totalSales.gross === 1180 && v2.counts.orders === 1, [v2.totalSales.gross, v2.counts.orders]);
    const v2tx = (await api(T.v2, 'GET', '/vendor/sales-report/transactions')).data;
    check("Another seller's transaction list has only its line", v2tx.total === 1 && v2tx.items[0].gross === 1180, v2tx.total);
    const cust = await api(T.cust, 'GET', '/vendor/sales-report');
    check('Customer token refused', cust.status === 403, cust.status);
    const vAdmin = await api(T.v1, 'GET', '/admin/sales-report');
    check('Vendor cannot open the admin report', vAdmin.status === 403, vAdmin.status);
    const anon = await api(null, 'GET', '/admin/sales-report');
    check('No token: 401', anon.status === 401, anon.status);
}

// ── 5. PLE Admin
console.log('\n— PLE Admin reporting');
{
    const A = (await api(T.admin, 'GET', `/admin/sales-report${RANGE}`)).data;
    const volt = A.sellers.find((s) => s.sellerId === String(V1));
    const lumen = A.sellers.find((s) => s.sellerId === String(V2));
    check('Every seller listed, largest first, with names', A.sellers.length === 2 && A.sellers[0].sellerName === 'Volt Supplies' && lumen?.sellerName === 'Lumen Lighting', A.sellers.map((s) => s.sellerName));
    check('Seller figures match the seller dashboard', volt.totalSales.gross === R.totalSales.gross && JSON.stringify(volt.categories) === JSON.stringify(R.categories), volt.totalSales.gross);
    check('Consolidated seller sales = 33,190 across sellers', A.sellerTotals.totalSales.gross === 33190 && A.sellerTotals.categories.REGULAR.gross === 5950, A.sellerTotals.totalSales.gross);
    check('PLE in-house sales shown apart (4,720), not in seller totals', A.pleInHouse?.totalSales.gross === 4720, A.pleInHouse?.totalSales?.gross);
    check('Internal purchases separately classified (₹50,000, 1 from a PLE vendor), never seller sales', A.internalPurchases.total === 50000 && A.internalPurchases.toPleVendors === 1 && A.sellerTotals.totalSales.gross === 33190, A.internalPurchases);
    const one = (await api(T.admin, 'GET', `/admin/sales-report${RANGE}&vendorId=${V2}`)).data;
    check('Admin seller filter', one.sellers.length === 1 && one.sellers[0].totalSales.gross === 1180, one.sellers.map((s) => s.sellerName));
    const staff = await api(T.staff, 'GET', `/admin/sales-report${RANGE}&category=SINGLE_RFQ`);
    check('Account team can read it; category filter applies', staff.status === 200 && staff.data.sellerTotals.totalSales.gross === 11800, staff.data?.sellerTotals?.totalSales?.gross);
    const ple = (await api(T.admin, 'GET', `/admin/sales-report/transactions${RANGE}&vendorId=PLE`)).data;
    check("Admin transactions for PLE's own lines", ple.total === 1 && ple.items[0].gross === 4720 && ple.items[0].sellerId == null, ple.total);
    const allTx = (await api(T.admin, 'GET', `/admin/sales-report/transactions${RANGE}`)).data;
    check('Admin transactions: all 14 lines (12 Volt + 1 Lumen + 1 PLE)', allTx.total === 14, allTx.total);
}

console.log(`\n${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
