// Usage (from /backend): node tests/sourceNowTransactionPaymentE2E.mjs
// Procurement Requirements §12.3, §16 (Phase 3): paying a confirmed SourceNow transaction.
//  - amount and instalments come only from the locked terms (100% advance, or advance + balance)
//  - exactly one Order per ticket, built from the locked terms; PO linked and updated
//  - checkout callback and Razorpay webhook are both idempotent and never double-process
//  - signed webhooks only; duplicate deliveries skipped; amount mismatches refused
//  - cancellation after payment refunds each instalment once (wallet if the gateway refuses)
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
process.env.MONGO_URI = mem.getUri('ple_sourcenow_pay');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'test_secret_123', RAZORPAY_WEBHOOK_SECRET: 'whsec_test_456',
});

// ── Razorpay stub
let rzpSeq = 0;
const rzpOrders = new Map(); // id -> amount (paise)
const paidAmountOverride = new Map(); // paymentId -> amount reported by payments.fetch
const refunds = [];
let refundFails = false;
const rzpSvc = await imp('services/razorpay.service.js');
rzpSvc.__setRazorpayClientForTests({
    orders: { create: async (o) => { const id = `order_SN${++rzpSeq}`; rzpOrders.set(id, o.amount); return { id, amount: o.amount, currency: 'INR' }; } },
    payments: {
        fetch: async (id) => ({ id, method: 'upi', amount: paidAmountOverride.get(id) ?? [...rzpOrders.values()].at(-1), status: 'captured' }),
        refund: async (paymentId, o) => {
            if (refundFails) throw { error: { description: 'stubbed refund outage' } };
            const r = { id: `rfnd_${refunds.length + 1}`, paymentId, amount: o.amount };
            refunds.push(r);
            return r;
        },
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
for (const n of ['User', 'Vendor', 'Admin', 'ProductRequest', 'PurchaseOrder', 'Address', 'Order', 'Invoice', 'PaymentWebhookEvent', 'B2BCompany', 'CompanyPO', 'POSignatory']) M[n] = (await imp(`models/${n}.model.js`)).default;
await M.Order.init(); // builds every Order index, including the checkout idempotency index
await M.PurchaseOrder.init();
await M.PaymentWebhookEvent.init();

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
const sign = (orderId, paymentId) => crypto.createHmac('sha256', 'test_secret_123').update(`${orderId}|${paymentId}`).digest('hex');
let evSeq = 0;
const webhook = async (event, payment, { eventId = `evt_${++evSeq}`, secret = 'whsec_test_456' } = {}) => {
    const raw = JSON.stringify({ event, payload: { payment: { entity: { currency: 'INR', method: 'upi', status: event === 'payment.failed' ? 'failed' : 'captured', ...payment } } } });
    const res = await fetch(`${BASE}/payments/razorpay/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': crypto.createHmac('sha256', secret).update(raw).digest('hex'), 'X-Razorpay-Event-Id': eventId },
        body: raw,
    });
    return { status: res.status, body: await res.json().catch(() => null), eventId };
};

// ── seed
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@ple.test', password: pw, role: 'superadmin', userType: 'superadmin', isActive: true, status: 'active' });
const CUST = await ins(M.User, { name: 'Cara Customer', email: 'cara@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000001' });
const OTHER = await ins(M.User, { name: 'Oscar Other', email: 'oscar@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000002' });
const ADDR = await ins(M.Address, { userId: CUST, name: 'Office', fullName: 'Cara Customer', phone: '9000000001', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', zipCode: '560001', country: 'India', isDefault: true });
const V1 = await ins(M.Vendor, { name: 'Alpha', storeName: 'Alpha Store', email: 'alpha@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, phone: '9800000001', gstNumber: '29ABCDE1234F1Z5' });
const T = {
    admin: signAccessToken({ id: String(ADMIN), role: 'superadmin', email: 'meera@ple.test' }),
    cust: signAccessToken({ id: String(CUST), role: 'customer', email: 'cara@example.com' }),
    other: signAccessToken({ id: String(OTHER), role: 'customer', email: 'oscar@example.com' }),
    v1: signAccessToken({ id: String(V1), role: 'vendor', email: 'alpha@example.com' }),
};
const load = (rid) => M.ProductRequest.findOne({ requestId: rid }).lean();
const txOf = async (rid) => (await api(T.cust, 'GET', `/user/product-requests/${rid}/transaction`)).data;

/** A ticket confirmed by both parties: PO issued, Payment Pending. Total ₹214900. */
const confirmedTicket = async (name, paymentTerms = { mode: 'FULL_ADVANCE' }) => {
    const c = await api(T.cust, 'POST', '/user/product-requests', { productName: name, category: 'Machinery', quantity: 4, expectedBudget: 200000, requestType: 'GENERAL' });
    const rid = c.data.requestId;
    await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
    await api(T.v1, 'POST', `/vendor/product-requests/${rid}/accept-window`);
    await api(T.v1, 'POST', `/vendor/product-requests/${rid}/proposals`, { kind: 'final', itemName: `${name} (custom)`, quantity: 4, unitPrice: 45000, gstRate: 18, deliveryCharge: 2500, deliveryEstimate: '10 days', paymentTerms });
    const tx = await txOf(rid);
    await api(T.cust, 'POST', `/user/product-requests/${rid}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version, addressId: String(ADDR) });
    const vc = await api(T.v1, 'POST', `/vendor/product-requests/${rid}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: tx.disclosure.version });
    if (vc.status !== 200) throw new Error(`setup failed for ${name}: ${vc.status} ${vc.body?.message}`);
    return rid;
};
const payViaCheckout = async (rid, paymentId) => {
    const start = await api(T.cust, 'POST', `/user/product-requests/${rid}/transaction/pay`);
    const oid = start.data.razorpayOrder.id;
    const v = await api(T.cust, 'POST', `/user/product-requests/${rid}/transaction/pay/verify`, { razorpay_order_id: oid, razorpay_payment_id: paymentId, razorpay_signature: sign(oid, paymentId) });
    return { start, verify: v, oid };
};

// ── A: 100% advance, paid through checkout
console.log('\n— 100% advance: payment from the Transaction Box');
const RA = await confirmedTicket('Chiller 5TR');
let tx = await txOf(RA);
check('Transaction Box shows the amount due and a Pay action', tx.payment?.nextDue?.instalment === 'FULL' && tx.payment.nextDue.amount === 214900 && tx.actions.pay === true, tx.payment?.nextDue);
const vendorPay = await api(T.v1, 'POST', `/user/product-requests/${RA}/transaction/pay`);
check('A vendor token cannot use the customer pay endpoint', [401, 403].includes(vendorPay.status), vendorPay.status);
const otherPay = await api(T.other, 'POST', `/user/product-requests/${RA}/transaction/pay`);
check('Another customer cannot pay this ticket', otherPay.status === 404, otherPay.status);

const [s1, s2] = await Promise.all([api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay`), api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay`)]);
check('Two simultaneous "Pay" clicks → same Razorpay order', s1.status === 200 && s2.status === 200 && s1.data.razorpayOrder.id === s2.data.razorpayOrder.id, [s1.data?.razorpayOrder?.id, s2.data?.razorpayOrder?.id]);
check('Amount comes from the locked terms (₹214900 in paise)', s1.data.razorpayOrder.amount === 21490000 && s1.data.instalment === 'FULL', s1.data.razorpayOrder.amount);
const s3 = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay`, { amount: 1 });
check('Paying again later resumes the same Razorpay order; client amount ignored', s3.data.razorpayOrder.id === s1.data.razorpayOrder.id && s3.data.amount === 214900, s3.data?.razorpayOrder?.id);
let docA = await load(RA);
const orders = await M.Order.find({ requestProductId: docA._id }).lean();
check('Exactly one Order, built from the locked terms', orders.length === 1 && orders[0].total === 214900 && orders[0].shipping === 2500 && orders[0].tax === 32400 && orders[0].items[0].name === 'Chiller 5TR (custom)' && !orders[0].items[0].productId && String(orders[0].vendorItems[0].vendorId) === String(V1) && orders[0].paymentPlan === 'FULL_ADVANCE', orders.map((o) => o.total));
check('Order is delivered to the confirmed address with GST split by place of supply', orders[0].shippingAddress.city === 'Bengaluru' && orders[0].items[0].supplyType === 'INTRA_STATE' && orders[0].items[0].cgstAmount === 16200, orders[0].items[0].supplyType);
const orderNo = orders[0].orderId;
const genericRetry = await api(T.cust, 'POST', '/user/payments/retry', { orderId: orderNo });
check('Generic checkout retry refuses Transaction Box orders', genericRetry.status === 409, genericRetry.status);
const genericVerify = await api(T.cust, 'POST', '/user/payments/verify', { orderId: orderNo, razorpay_order_id: 'x', razorpay_payment_id: 'y', razorpay_signature: 'z' });
check('Generic checkout verify refuses Transaction Box orders', genericVerify.status === 409, genericVerify.status);
const legacyConfirm = await api(T.cust, 'POST', `/user/product-requests/${RA}/confirm`, { addressId: String(ADDR) });
check('Legacy confirm-and-pay refuses Transaction Box requests', legacyConfirm.status === 409, legacyConfirm.status);

const oidA = s1.data.razorpayOrder.id;
const badSig = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay/verify`, { razorpay_order_id: oidA, razorpay_payment_id: 'pay_A0', razorpay_signature: 'deadbeef' });
check('Bad signature refused, nothing paid', badSig.status === 400 && (await load(RA)).transaction.amountPaid === 0, badSig.status);
const s4 = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay`);
check('After a failed attempt a new Razorpay order is opened', s4.data.razorpayOrder.id !== oidA, s4.data.razorpayOrder.id);
const oidA2 = s4.data.razorpayOrder.id;
paidAmountOverride.set('pay_Awrong', 100);
const wrongAmt = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay/verify`, { razorpay_order_id: oidA2, razorpay_payment_id: 'pay_Awrong', razorpay_signature: sign(oidA2, 'pay_Awrong') });
check('Paid amount different from the instalment is refused', wrongAmt.status === 400, wrongAmt.body?.message);
const foreign = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay/verify`, { razorpay_order_id: 'order_UNKNOWN', razorpay_payment_id: 'pay_x', razorpay_signature: sign('order_UNKNOWN', 'pay_x') });
check('A payment for another Razorpay order is refused', foreign.status === 400, foreign.body?.message);

paidAmountOverride.set('pay_A1', 21490000);
const okA = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay/verify`, { razorpay_order_id: oidA2, razorpay_payment_id: 'pay_A1', razorpay_signature: sign(oidA2, 'pay_A1') });
docA = await load(RA);
check('Verified payment → Payment Completed → Fulfilment in Progress', okA.status === 200 && docA.procurementState === 'FULFILMENT_IN_PROGRESS' && docA.stateHistory.some((h) => h.state === 'PAYMENT_COMPLETED') && docA.status === 'Confirmed', `${okA.status} ${docA.procurementState}`);
const orderA = await M.Order.findOne({ orderId: orderNo }).lean();
check('Order marked paid with the payment details', orderA.paymentStatus === 'paid' && orderA.paymentDetails.razorpayPaymentId === 'pay_A1' && orderA.amountPaid === 214900, orderA.paymentStatus);
const poA = await M.PurchaseOrder.findOne({ productRequestId: docA._id }).lean();
check('PO linked to the order and marked Paid', poA.paymentStatus === 'Paid' && String(poA.orderId) === String(orderA._id) && poA.amountPaid === 214900 && poA.paymentMethod === 'UPI', poA.paymentStatus);
check('Transaction Box shows it fully paid, no Pay action', okA.data.payment.fullyPaid === true && okA.data.payment.amountDue === 0 && okA.data.actions.pay === false && okA.data.payment.orderId === orderNo, okA.data.payment.status);
const invoicesBefore = await M.Invoice.countDocuments({ orderId: orderA._id });
const againA = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay/verify`, { razorpay_order_id: oidA2, razorpay_payment_id: 'pay_A1', razorpay_signature: sign(oidA2, 'pay_A1') });
check('Verifying the same payment again is harmless', againA.status === 200 && /already/i.test(againA.body.message), againA.body?.message);
const whA = await webhook('payment.captured', { id: 'pay_A1', order_id: oidA2, amount: 21490000 });
check('Webhook for an already-verified payment does not process it again', whA.status === 200 && whA.body.result === 'already_captured', whA.body);
check('Post-payment work ran once (invoice count unchanged)', (await M.Invoice.countDocuments({ orderId: orderA._id })) === invoicesBefore, invoicesBefore);
const payAgain = await api(T.cust, 'POST', `/user/product-requests/${RA}/transaction/pay`);
check('Nothing more to pay', payAgain.status === 409, payAgain.body?.message);
const fulfilA = await api(T.v1, 'POST', `/vendor/product-requests/${RA}/fulfill`, { note: 'Delivered and installed' });
check('Vendor can complete a fully paid purchase', fulfilA.status === 200 && (await load(RA)).procurementState === 'COMPLETED', fulfilA.status);

// ── B: partial advance via webhook, balance via checkout
console.log('\n— 30% advance + balance; Razorpay webhook');
const RB = await confirmedTicket('Cooling tower', { mode: 'PARTIAL_ADVANCE', advancePercent: 30 });
tx = await txOf(RB);
check('Schedule: advance ₹64470 + balance ₹150430', tx.payment.schedule.map((s) => `${s.instalment}:${s.amount}`).join() === 'ADVANCE:64470,BALANCE:150430' && tx.payment.nextDue.instalment === 'ADVANCE', tx.payment.schedule);
const sb = await api(T.cust, 'POST', `/user/product-requests/${RB}/transaction/pay`);
const oidB1 = sb.data.razorpayOrder.id;
check('First instalment is the advance', sb.data.instalment === 'ADVANCE' && sb.data.razorpayOrder.amount === 6447000, sb.data.razorpayOrder.amount);
const unsigned = await webhook('payment.captured', { id: 'pay_B1', order_id: oidB1, amount: 6447000 }, { secret: 'wrong_secret' });
check('Webhook with a wrong signature is rejected', unsigned.status === 400 && (await load(RB)).transaction.amountPaid === 0, unsigned.status);
const wrongWh = await webhook('payment.captured', { id: 'pay_Bx', order_id: oidB1, amount: 100 });
check('Webhook with a wrong amount is not applied', wrongWh.body?.result === 'amount_mismatch' && (await load(RB)).transaction.amountPaid === 0, wrongWh.body?.result);
const wb = await webhook('payment.captured', { id: 'pay_B1', order_id: oidB1, amount: 6447000 }, { eventId: 'evt_B1' });
let docB = await load(RB);
check('Advance captured by webhook → Fulfilment in Progress, balance due', wb.body?.result === 'captured' && docB.procurementState === 'FULFILMENT_IN_PROGRESS' && docB.transaction.amountPaid === 64470, docB.procurementState);
const dupWh = await webhook('payment.captured', { id: 'pay_B1', order_id: oidB1, amount: 6447000 }, { eventId: 'evt_B1' });
check('Redelivered webhook (same event id) is skipped', dupWh.body?.status === 'duplicate', dupWh.body);
const paidEvt = await webhook('order.paid', { id: 'pay_B1', order_id: oidB1, amount: 6447000 });
check('order.paid for the same payment does not count it twice', paidEvt.body?.result === 'already_captured' && (await load(RB)).transaction.amountPaid === 64470, paidEvt.body?.result);
check('Every accepted event is logged once', (await M.PaymentWebhookEvent.countDocuments({ razorpayPaymentId: 'pay_B1' })) === 2, 2);
const poB = await M.PurchaseOrder.findOne({ productRequestId: docB._id }).lean();
const orderB = await M.Order.findOne({ requestProductId: docB._id }).lean();
check('PO Partially Paid; order not yet paid', poB.paymentStatus === 'Partially Paid' && poB.amountPaid === 64470 && orderB.paymentStatus === 'pending' && orderB.amountPaid === 64470, [poB.paymentStatus, orderB.paymentStatus]);
const earlyFulfil = await api(T.v1, 'POST', `/vendor/product-requests/${RB}/fulfill`, {});
check('Vendor cannot complete before the balance is paid', earlyFulfil.status === 409, earlyFulfil.body?.message);
paidAmountOverride.set('pay_B2', 15043000);
const balance = await payViaCheckout(RB, 'pay_B2');
docB = await load(RB);
check('Balance instalment ₹150430 paid → fully paid', balance.start.data.instalment === 'BALANCE' && balance.start.data.amount === 150430 && balance.verify.status === 200 && docB.transaction.amountPaid === 214900 && docB.status === 'Confirmed', docB.transaction.amountPaid);
check('Order paid and PO Paid after the balance', (await M.Order.findById(orderB._id).lean()).paymentStatus === 'paid' && (await M.PurchaseOrder.findById(poB._id).lean()).paymentStatus === 'Paid', 'paid');
check('Still exactly one order for the ticket', (await M.Order.countDocuments({ requestProductId: docB._id })) === 1, 1);

// ── C: cancellation after payment → refund once
console.log('\n— Cancellation after payment: refunds');
const RC = await confirmedTicket('Air handling unit');
paidAmountOverride.set('pay_C1', 21490000);
await payViaCheckout(RC, 'pay_C1');
await api(T.v1, 'POST', `/vendor/product-requests/${RC}/transaction/cancel`, { reason: 'Factory fire', category: 'VENDOR_UNABLE_TO_SUPPLY' });
const agreeC = await api(T.cust, 'POST', `/user/product-requests/${RC}/transaction/cancellation-response`, { agree: true });
const docC = await load(RC);
check('Mutual cancellation of a paid purchase → Refunded', agreeC.status === 200 && docC.procurementState === 'REFUNDED' && agreeC.data.state === 'REFUNDED', docC.procurementState);
check('Gateway refund issued once for the full amount', refunds.filter((r) => r.paymentId === 'pay_C1').length === 1 && refunds.find((r) => r.paymentId === 'pay_C1').amount === 21490000, refunds.length);
check('Order cancelled + refunded; PO Cancelled + Refunded', (await M.Order.findOne({ requestProductId: docC._id }).lean()).paymentStatus === 'refunded' && (await M.PurchaseOrder.findOne({ productRequestId: docC._id }).lean()).paymentStatus === 'Refunded', 'refunded');
const { settleCancelledTransaction } = await imp('services/sourceNowPayment.service.js');
await settleCancelledTransaction(await M.ProductRequest.findById(docC._id), { reason: 'rerun' });
check('Running the settlement again does not refund twice', refunds.filter((r) => r.paymentId === 'pay_C1').length === 1, refunds.length);

// gateway refuses → PLE wallet
const RD = await confirmedTicket('Pump set', { mode: 'PARTIAL_ADVANCE', advancePercent: 50 });
const sd = await api(T.cust, 'POST', `/user/product-requests/${RD}/transaction/pay`);
await webhook('payment.captured', { id: 'pay_D1', order_id: sd.data.razorpayOrder.id, amount: sd.data.razorpayOrder.amount });
await api(T.cust, 'POST', `/user/product-requests/${RD}/transaction/dispute`, { reason: 'Wrong model supplied' });
refundFails = true;
const resD = await api(T.admin, 'POST', `/admin/product-requests/${RD}/transaction/dispute-resolution`, { resolution: 'CANCEL', note: 'Vendor at fault' });
refundFails = false;
const docD = await load(RD);
const pD = docD.transaction.payments.find((p) => p.status === 'captured');
check('Dispute resolved by cancellation: advance refunded (wallet when the gateway refuses)', resD.status === 200 && docD.procurementState === 'REFUNDED' && ['WALLET', 'FAILED'].includes(pD.refund.status), `${docD.procurementState} ${pD.refund.status}`);
check('Refund outcome recorded on the instalment', pD.refund.status === 'WALLET' ? !!pD.refund.at : !!pD.refund.error, pD.refund);

// payment arriving after cancellation is refunded
const RE = await confirmedTicket('Compressor');
const se = await api(T.cust, 'POST', `/user/product-requests/${RE}/transaction/pay`);
await api(T.cust, 'POST', `/user/product-requests/${RE}/transaction/cancel`, { reason: 'Budget cut', category: 'OTHER' });
const blocked = await api(T.cust, 'POST', `/user/product-requests/${RE}/transaction/pay`);
check('Pay is paused while a cancellation request is pending', blocked.status === 409, blocked.body?.message);
await api(T.admin, 'POST', `/admin/product-requests/${RE}/transaction/cancellation-decision`, { approve: true, note: 'Approved' });
check('Approved cancellation with nothing paid → Cancelled (no refund)', (await load(RE)).procurementState === 'CANCELLED', (await load(RE)).procurementState);
const late = await webhook('payment.captured', { id: 'pay_E1', order_id: se.data.razorpayOrder.id, amount: se.data.razorpayOrder.amount });
check('A payment that lands after cancellation is refunded automatically', late.body?.result === 'captured' && (await load(RE)).procurementState === 'REFUNDED' && refunds.some((r) => r.paymentId === 'pay_E1'), (await load(RE)).procurementState);

// dispute pauses payment
const RF = await confirmedTicket('Transformer');
await api(T.v1, 'POST', `/vendor/product-requests/${RF}/transaction/dispute`, { reason: 'Site not ready' });
const payDisputed = await api(T.cust, 'POST', `/user/product-requests/${RF}/transaction/pay`);
check('Pay is paused while a dispute is open', payDisputed.status === 409, payDisputed.body?.message);

// ── G: webhook for an ordinary checkout order, then the late checkout callback
console.log('\n— Webhook for ordinary orders');
const genId = await ins(M.Order, { orderId: 'ORD-WEBHOOK-1', userId: CUST, items: [], vendorItems: [], subtotal: 1000, tax: 0, total: 1000, status: 'pending', paymentStatus: 'pending', paymentMethod: 'card', orderType: 'b2c', paymentDetails: { razorpayOrderId: 'order_GEN1', amount: 1000, status: 'created', gatewayName: 'Razorpay' } });
const g1 = await webhook('payment.captured', { id: 'pay_G1', order_id: 'order_GEN1', amount: 100000 });
check('Webhook marks an unpaid checkout order paid', g1.body?.target === 'Order' && g1.body?.result === 'paid' && (await M.Order.findById(genId).lean()).paymentStatus === 'paid', g1.body);
const gv = await api(T.cust, 'POST', '/user/payments/verify', { orderId: 'ORD-WEBHOOK-1', razorpay_order_id: 'order_GEN1', razorpay_payment_id: 'pay_G1', razorpay_signature: sign('order_GEN1', 'pay_G1') });
check('The late checkout callback sees it already verified', gv.status === 200 && /already/i.test(gv.body?.message), gv.body?.message);
const g2 = await webhook('payment.captured', { id: 'pay_G2', order_id: 'order_GEN1', amount: 100000 });
check('A second, different payment is not applied again and PLE finance is alerted', g2.body?.result === 'duplicate_payment_alerted' && (await M.Order.findById(genId).lean()).paymentDetails.razorpayPaymentId === 'pay_G1', g2.body?.result);
const g2b = await webhook('order.paid', { id: 'pay_G1', order_id: 'order_GEN1', amount: 100000 });
check('order.paid for the same payment is a no-op', g2b.body?.result === 'already_paid', g2b.body?.result);
const genId2 = await ins(M.Order, { orderId: 'ORD-WEBHOOK-2', userId: CUST, items: [], vendorItems: [], subtotal: 500, tax: 0, total: 500, status: 'pending', paymentStatus: 'pending', paymentMethod: 'card', orderType: 'b2c', paymentDetails: { razorpayOrderId: 'order_GEN2', amount: 500, status: 'created', gatewayName: 'Razorpay' } });
const g3 = await webhook('payment.captured', { id: 'pay_G3', order_id: 'order_GEN2', amount: 100 });
check('Ordinary order: wrong amount is not marked paid', g3.body?.result === 'amount_mismatch' && (await M.Order.findById(genId2).lean()).paymentStatus === 'pending', g3.body?.result);
const g4 = await webhook('payment.failed', { id: 'pay_G4', order_id: 'order_GEN2', amount: 50000 });
check('payment.failed marks an unpaid order failed', g4.body?.result === 'marked_failed' && (await M.Order.findById(genId2).lean()).paymentStatus === 'failed', g4.body?.result);
const g5 = await webhook('refund.processed', { id: 'pay_G1', order_id: 'order_GEN1', amount: 100000 });
check('Unhandled events are acknowledged and ignored', g5.status === 200 && g5.body?.status === 'ignored', g5.body);

// ── Business buyer: the company Purchase Order rule applies to Transaction Box payments too
console.log('\n— Business buyer: company Purchase Order');
{
    const CO = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', verificationStatus: 'Approved', status: 'Active', poRequired: true });
    const BA = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: CO, isActive: true, isVerified: true, phone: '9000000010' });
    const BADDR = await ins(M.Address, { userId: BA, name: 'Plant', fullName: 'Asha Admin', phone: '9000000010', address: '7 Plant Road', city: 'Pune', state: 'Maharashtra', zipCode: '411019', country: 'India', isDefault: true });
    const SIG = await ins(M.POSignatory, { companyId: CO, fullName: 'Dev Director', designation: 'Director', authorityBasis: 'board_resolution', effectiveFrom: new Date(Date.now() - 86400000), verificationStatus: 'verified', approvalLimit: null, scope: { departments: [], poTypes: [] } });
    const CPO = await ins(M.CompanyPO, { companyId: CO, plePoId: 'PLE-PO-T1', poNumber: 'ACME/PO/77', title: 'Plant capex', poType: 'standard', issueDate: new Date(Date.now() - 86400000), originalValue: 500000, reservedAmount: 0, consumedAmount: 0, signatoryId: SIG, usagePolicy: 'multi_use', lifecycleStatus: 'active', allocation: { mode: 'company' }, documents: [{ version: 1, url: 'https://example.com/po.pdf', sha256: 'x' }], purchaseScope: { vendorIds: [], categories: [] }, history: [] });
    const tb = signAccessToken({ id: String(BA), role: 'b2bAdmin', email: 'asha@example.com', companyId: String(CO) });
    const c = await api(tb, 'POST', '/user/product-requests', { productName: 'Compressor 10HP', category: 'Machinery', quantity: 4, expectedBudget: 200000, requestType: 'GENERAL' });
    const rid = c.data?.requestId;
    await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
    await api(T.v1, 'POST', `/vendor/product-requests/${rid}/accept-window`);
    await api(T.v1, 'POST', `/vendor/product-requests/${rid}/proposals`, { kind: 'final', itemName: 'Compressor 10HP', quantity: 4, unitPrice: 45000, gstRate: 18, deliveryCharge: 2500, deliveryEstimate: '10 days', paymentTerms: { mode: 'FULL_ADVANCE' } });
    let btx = (await api(tb, 'GET', `/user/product-requests/${rid}/transaction`)).data;
    await api(tb, 'POST', `/user/product-requests/${rid}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: btx.disclosure.version, addressId: String(BADDR) });
    const vc = await api(T.v1, 'POST', `/vendor/product-requests/${rid}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: btx.disclosure.version });
    check('Business buyer ticket confirmed by both sides', vc.status === 200, vc.body?.message);
    btx = (await api(tb, 'GET', `/user/product-requests/${rid}/transaction`)).data;
    check('Transaction Box tells a business buyer to choose a company PO', btx.payment?.companyPo?.applicable === true && btx.payment.companyPo.canChoose === true, btx.payment?.companyPo);
    const noPo = await api(tb, 'POST', `/user/product-requests/${rid}/transaction/pay`);
    const reqDoc = await load(rid);
    check('Company requires a PO: paying without one is refused and no order is created', noPo.status === 400 && /Purchase Order/.test(noPo.body?.message) && (await M.Order.countDocuments({ requestProductId: reqDoc._id })) === 0, noPo.body?.message);
    const [p1, p2] = await Promise.all([
        api(tb, 'POST', `/user/product-requests/${rid}/transaction/pay`, { companyPoId: String(CPO) }),
        api(tb, 'POST', `/user/product-requests/${rid}/transaction/pay`, { companyPoId: String(CPO) }),
    ]);
    const orders = await M.Order.find({ requestProductId: reqDoc._id }).lean();
    const po = await M.CompanyPO.findById(CPO).lean();
    check('With a PO: one order, carrying the company PO', [p1.status, p2.status].includes(200) && orders.length === 1 && orders[0].companyPo?.poNumber === 'ACME/PO/77' && String(orders[0].companyId) === String(CO), [p1.status, p2.status, orders.length]);
    check('PO balance reserved exactly once despite two simultaneous clicks', po.reservedAmount === 214900, po.reservedAmount);
    btx = (await api(tb, 'GET', `/user/product-requests/${rid}/transaction`)).data;
    check('Transaction Box shows the PO used; it can no longer be changed', btx.payment.companyPo.poNumber === 'ACME/PO/77' && btx.payment.companyPo.canChoose === false, btx.payment.companyPo);
    const custTx = await txOf(RA);
    check('Retail customer sees no company-PO step', custTx.payment?.companyPo === null, custTx.payment?.companyPo);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
