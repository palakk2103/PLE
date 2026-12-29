// Usage (from /backend): node tests/sourceNowTransactionE2E.mjs
// Procurement Requirements §8, §11, §12.2, §16 + mandatory Tests 9 and 10:
//  - versioned Transaction Box proposals (never silently overwritten)
//  - quotation ≠ purchase; vendor FINAL proposal → customer confirms → vendor confirms
//  - mutual confirmation locks terms, records obligations and issues exactly one linked PO
//  - no unilateral cancellation after confirmation; mutual / admin-approved cancellation; disputes
//  - state machine + legacy status mapping; access enforced at the API
// In-memory MongoDB (replica set for transactions), real Express app.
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
process.env.MONGO_URI = mem.getUri('ple_sourcenow_tx');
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
for (const n of ['User', 'Vendor', 'Admin', 'ProductRequest', 'PurchaseOrder', 'Address', 'VendorChatMessage', 'VendorChatThread', 'Notification']) M[n] = (await imp(`models/${n}.model.js`)).default;
await M.PurchaseOrder.init(); // build the unique SourceNow-PO index before concurrency checks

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
const OTHER = await ins(M.User, { name: 'Oscar Other', email: 'oscar@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000002' });
const ADDR = await ins(M.Address, { userId: CUST, name: 'Office', fullName: 'Cara Customer', phone: '9000000001', address: '12 MG Road', city: 'Bengaluru', state: 'Karnataka', zipCode: '560001', country: 'India', isDefault: true });
const V1 = await ins(M.Vendor, { name: 'Alpha', storeName: 'Alpha Store', email: 'alpha@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, phone: '9800000001' });
const V2 = await ins(M.Vendor, { name: 'Bravo', storeName: 'Bravo Store', email: 'bravo@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, phone: '9800000002' });
const T = {
    admin: signAccessToken({ id: String(ADMIN), role: 'superadmin', email: 'meera@ple.test' }),
    cust: signAccessToken({ id: String(CUST), role: 'customer', email: 'cara@example.com' }),
    other: signAccessToken({ id: String(OTHER), role: 'customer', email: 'oscar@example.com' }),
    v1: signAccessToken({ id: String(V1), role: 'vendor', email: 'alpha@example.com' }),
    v2: signAccessToken({ id: String(V2), role: 'vendor', email: 'bravo@example.com' }),
};

const states = async (rid) => (await M.ProductRequest.findOne({ requestId: rid }).lean());
/** customer request → admin allocates to V1 → V1 accepts */
const ticketReadyForProposals = async (name) => {
    const c = await api(T.cust, 'POST', '/user/product-requests', { productName: name, category: 'Machinery', quantity: 4, expectedBudget: 200000, description: 'Spec sheet attached', requestType: 'GENERAL' });
    const rid = c.data.requestId;
    await api(T.admin, 'POST', `/admin/product-requests/${rid}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
    const acc = await api(T.v1, 'POST', `/vendor/product-requests/${rid}/accept-window`);
    if (acc.status !== 200) throw new Error(`accept failed ${acc.status} ${acc.body?.message}`);
    return rid;
};
const FINAL = { kind: 'final', itemName: 'Chiller 5TR (custom)', specifications: 'Water cooled, R410A', quantity: 4, unit: 'units', unitPrice: 45000, gstRate: 18, deliveryCharge: 2500, warranty: '2 years onsite', deliveryEstimate: '10-14 days', deliveryTerms: 'Door delivery, unloading included', paymentTerms: { mode: 'FULL_ADVANCE' }, otherTerms: 'Installation included', totalPrice: 1 };
const confirmBody = (tx) => ({ proposalVersion: tx.currentProposal.version, disclosureVersion: tx.disclosure.version, addressId: String(ADDR) });

// ── Lifecycle states
console.log('\n— States from ticket creation to vendor response');
const c0 = await api(T.cust, 'POST', '/user/product-requests', { productName: 'Chiller 5TR', category: 'Machinery', quantity: 4, expectedBudget: 200000, requestType: 'GENERAL' });
const R = c0.data.requestId;
let doc = await states(R);
check('New ticket: Ticket Created → Awaiting Admin Review', doc.procurementState === 'AWAITING_ADMIN_REVIEW' && doc.stateHistory.map((h) => h.state).join() === 'TICKET_CREATED,AWAITING_ADMIN_REVIEW', doc.stateHistory.map((h) => h.state));
await api(T.admin, 'POST', `/admin/product-requests/${R}/open-vendor-window`, { windowDays: 7, vendorIds: [String(V1)] });
check('Admin allocation → Vendor Assigned', (await states(R)).procurementState === 'VENDOR_ASSIGNED', (await states(R)).procurementState);
await api(T.v1, 'POST', `/vendor/product-requests/${R}/accept-window`);
check('Vendor accepts → Vendor Responded', (await states(R)).procurementState === 'VENDOR_RESPONDED', (await states(R)).procurementState);

// ── Access
const v2tx = await api(T.v2, 'GET', `/vendor/product-requests/${R}/transaction`);
check('Another vendor cannot open the Transaction Box', v2tx.status === 403, v2tx.status);
const otx = await api(T.other, 'GET', `/user/product-requests/${R}/transaction`);
check('Another customer cannot open the Transaction Box', otx.status === 404, otx.status);

// ── Quotation is not a purchase; versioning
console.log('\n— Test 9: proposals, versioning and mutual confirmation');
const q1 = await api(T.v1, 'POST', `/vendor/product-requests/${R}/proposals`, { kind: 'quotation', unitPrice: 50000, quantity: 4, gstRate: 18 });
check('Vendor sends a quotation (v1) → Negotiation in Progress', q1.status === 200 && (await states(R)).procurementState === 'NEGOTIATION_IN_PROGRESS', `${q1.status} ${q1.body?.message}`);
let tx = (await api(T.cust, 'GET', `/user/product-requests/${R}/transaction`)).data;
const earlyConfirm = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/confirm`, confirmBody(tx));
check('A quotation cannot be confirmed as a purchase', earlyConfirm.status === 409, `${earlyConfirm.status} ${earlyConfirm.body?.message}`);
const legacyApprove = await api(T.cust, 'POST', `/user/product-requests/${R}/approve-quotation`);
check('Legacy one-click "approve quotation" is blocked for Transaction Box requests', legacyApprove.status === 409, legacyApprove.status);
const chg = await api(T.cust, 'POST', `/user/product-requests/${R}/request-changes`, { message: 'Can you do 45k per unit?', desiredPrice: 45000 });
check('Customer requests changes → v1 marked rejected', chg.status === 200 && (await states(R)).transactionProposals[0].status === 'rejected', chg.status);

const f2 = await api(T.v1, 'POST', `/vendor/product-requests/${R}/proposals`, FINAL);
doc = await states(R);
const p2 = doc.transactionProposals.find((p) => p.version === 2);
check('Vendor sends FINAL proposal v2 → Awaiting Customer Confirmation', f2.status === 200 && doc.procurementState === 'AWAITING_CUSTOMER_CONFIRMATION' && doc.stateHistory.some((h) => h.state === 'FINAL_PROPOSAL_SUBMITTED'), `${f2.status} ${doc.procurementState}`);
check('Totals computed on the server (client total ignored)', p2.subtotal === 180000 && p2.taxAmount === 32400 && p2.deliveryCharge === 2500 && p2.totalAmount === 214900, [p2.subtotal, p2.taxAmount, p2.totalAmount]);
check('Earlier version kept, not overwritten', doc.transactionProposals.length === 2 && doc.transactionProposals[0].unitPrice === 50000, doc.transactionProposals.map((p) => `${p.version}:${p.status}`));
const chatMsgs = await M.VendorChatMessage.find({ threadId: doc.chatThreadId, senderType: 'system' });
check('Proposal events are posted to the ticket chat', chatMsgs.some((m) => /final proposal v2/.test(m.message)), chatMsgs.length);

tx = (await api(T.cust, 'GET', `/user/product-requests/${R}/transaction`)).data;
check('Transaction Box shows terms, disclosure and the confirm action', tx.currentProposal?.version === 2 && tx.currentProposal.warranty === '2 years onsite' && tx.currentProposal.paymentTermsText.includes('100% advance') && tx.disclosure?.version === 1 && tx.disclosure.cancellationPolicy && tx.actions.confirm === true, { v: tx.currentProposal?.version, a: tx.actions });
check('Ticket view lists parties and state label', tx.parties.vendor?.name === 'Alpha Store' && tx.parties.customer.name === 'Cara Customer' && tx.stateLabel === 'Awaiting Customer Confirmation', tx.stateLabel);

const vEarly = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 1 });
check('Vendor cannot confirm before the customer', vEarly.status === 409, vEarly.status);
const wrongVer = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/confirm`, { ...confirmBody(tx), proposalVersion: 1 });
check('Customer confirming an outdated version is refused', wrongVer.status === 409, wrongVer.body?.message);
const wrongDisc = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/confirm`, { ...confirmBody(tx), disclosureVersion: 99 });
check('Confirming without the current disclosure is refused', wrongDisc.status === 409, wrongDisc.body?.message);
const noAddr = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 1 });
check('Customer must give a delivery address', noAddr.status === 400, noAddr.body?.message);
const cc = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/confirm`, confirmBody(tx));
check('Customer confirms v2 → Awaiting Vendor Confirmation', cc.status === 200 && cc.data.state === 'AWAITING_VENDOR_CONFIRMATION' && cc.data.confirmation.customer?.at, `${cc.status} ${cc.data?.state}`);
check('No PO yet (only one party confirmed)', (await M.PurchaseOrder.countDocuments({ productRequestId: doc._id })) === 0, 0);

// legal wording change → new disclosure version
const terms = await api(T.admin, 'PUT', '/admin/sourcenow/terms', { cancellationPolicy: 'Updated policy text from legal.' });
check('Admin updates legal wording → version 2', terms.status === 200 && terms.data.version === 2, terms.data?.version);
const vOld = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 1 });
check('Vendor must see the current disclosure', vOld.status === 409, vOld.body?.message);
const vWrongVer = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: 2 });
check('Vendor confirming a different version is refused', vWrongVer.status === 409, vWrongVer.status);
const vc = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 2 });
check('Vendor confirms → transaction binding', vc.status === 200 && vc.data.binding === true, `${vc.status} ${vc.body?.message}`);
doc = await states(R);
check('States: Transaction Confirmed → PO Generated → Payment Pending', ['TRANSACTION_CONFIRMED', 'PO_GENERATED', 'PAYMENT_PENDING'].every((s) => doc.stateHistory.some((h) => h.state === s)) && doc.procurementState === 'PAYMENT_PENDING', doc.procurementState);
check('Both confirmation timestamps and accepted version recorded', doc.transaction.customerConfirmation.at && doc.transaction.vendorConfirmation.at && doc.transaction.lockedTerms.proposalVersion === 2 && doc.transactionProposals[1].status === 'accepted', doc.transaction.lockedTerms.proposalVersion);
check('Obligations of both parties recorded', /₹214900/.test(doc.transaction.obligations.customer) && /Chiller 5TR/.test(doc.transaction.obligations.vendor), doc.transaction.obligations);
const po = await M.PurchaseOrder.findOne({ productRequestId: doc._id }).lean();
check('PO generated and linked to ticket + version', po && po.sourceType === 'SourceNow' && po.poNumber === `PO-SN-${R}` && po.proposalVersion === 2 && String(po.vendorId) === String(V1) && po.pricing.total === 214900 && po.pricing.deliveryCharge === 2500, po?.poNumber);
check('Ticket holds the PO reference', doc.transaction.poNumber === po.poNumber && String(doc.transaction.purchaseOrderId) === String(po._id), doc.transaction.poNumber);
check('PO keeps the cancellation policy shown at confirmation', /Updated policy text from legal/.test(po.terms.termsConditions), 'policy in PO');
tx = (await api(T.cust, 'GET', `/user/product-requests/${R}/transaction`)).data;
check('Transaction Box shows PO and payment due', tx.purchaseOrder?.poNumber === po.poNumber && tx.payment.amountDue === 214900 && tx.stateLabel === 'Payment Pending', tx.purchaseOrder);
const vendorPos = await api(T.v1, 'GET', '/vendor/b2b/purchase-orders');
check('PO is visible to the vendor', (vendorPos.data || []).some((p) => p.poNumber === po.poNumber), (vendorPos.data || []).length);
const again = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 2 });
check('Confirming again does not issue a second PO', again.status === 409 && (await M.PurchaseOrder.countDocuments({ productRequestId: doc._id })) === 1, again.status);

// ── locked after confirmation
console.log('\n— Terms locked after mutual confirmation');
const lockProp = await api(T.v1, 'POST', `/vendor/product-requests/${R}/proposals`, { ...FINAL, unitPrice: 60000 });
check('Vendor cannot change terms', lockProp.status === 409, lockProp.status);
const lockChg = await api(T.cust, 'POST', `/user/product-requests/${R}/request-changes`, { message: 'cheaper please' });
check('Customer cannot reopen negotiation', lockChg.status === 400, lockChg.status);
const lockRel = await api(T.v1, 'POST', `/vendor/product-requests/${R}/release`, { reason: 'changed my mind' });
check('Vendor cannot release a binding transaction', lockRel.status === 409, lockRel.body?.message);
const lockFul = await api(T.v1, 'POST', `/vendor/product-requests/${R}/fulfill`, {});
check('Vendor cannot mark it fulfilled before payment', lockFul.status === 409, lockFul.status);
const lockAdm = await api(T.admin, 'PUT', `/admin/product-requests/${R}/status`, { status: 'Rejected' });
check('Admin cannot silently change a binding transaction status', lockAdm.status === 400, lockAdm.status);
const lockSel = await api(T.admin, 'POST', `/admin/product-requests/${R}/select-fulfillment`, { vendors: [{ vendorId: String(V1), quantity: 4, price: 1 }], finalPrice: 4 });
check('Admin cannot overwrite it with another proposal', lockSel.status === 409, lockSel.status);

// ── Test 10: cancellation
console.log('\n— Test 10: cancellation before / after confirmation, disputes');
const c1 = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/cancel`, { reason: 'Changed my mind', category: 'OTHER' });
doc = await states(R);
check('After confirmation, customer cancel is only a REQUEST (still binding)', c1.status === 200 && doc.transaction.cancellation.status === 'REQUESTED' && doc.procurementState === 'PAYMENT_PENDING', doc.procurementState);
const dup = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/cancel`, { reason: 'again' });
check('Second request while one is pending is refused', dup.status === 409, dup.status);
const selfAgree = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/cancellation-response`, { agree: true });
check('Requesting party cannot approve its own cancellation', selfAgree.status === 403, selfAgree.status);
const decline = await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/cancellation-response`, { agree: false });
check('Vendor declines → transaction stays binding', decline.status === 200 && decline.data.state === 'PAYMENT_PENDING', decline.data?.state);
const admReject = await api(T.admin, 'POST', `/admin/product-requests/${R}/transaction/cancellation-decision`, { approve: false, note: 'No legal ground' });
check('Admin rejects the cancellation → still binding', admReject.status === 200 && admReject.data.state === 'PAYMENT_PENDING' && admReject.data.cancellation.status === 'REJECTED', admReject.data?.cancellation?.status);
await api(T.v1, 'POST', `/vendor/product-requests/${R}/transaction/cancel`, { reason: 'Factory fire, cannot supply', category: 'VENDOR_UNABLE_TO_SUPPLY' });
const agree = await api(T.cust, 'POST', `/user/product-requests/${R}/transaction/cancellation-response`, { agree: true });
check('Mutual agreement → Cancelled', agree.status === 200 && agree.data.state === 'CANCELLED', agree.data?.state);
check('Linked PO cancelled, history kept', (await M.PurchaseOrder.findOne({ productRequestId: doc._id }).lean()).status === 'Cancelled' && (await states(R)).transactionProposals.length === 2, 'PO Cancelled');

// pre-confirmation withdrawal
const R2 = await ticketReadyForProposals('Hydraulic press');
const vPre = await api(T.v1, 'POST', `/vendor/product-requests/${R2}/transaction/cancel`, { reason: 'no' });
check('Before confirmation the vendor releases instead of cancelling', vPre.status === 403, vPre.status);
const wd = await api(T.cust, 'POST', `/user/product-requests/${R2}/transaction/cancel`, { reason: 'Found elsewhere' });
check('Before confirmation the customer can withdraw freely', wd.status === 200 && wd.data.state === 'CANCELLED', wd.data?.state);

// revision after customer confirmation voids it
const R3 = await ticketReadyForProposals('Cooling tower');
await api(T.v1, 'POST', `/vendor/product-requests/${R3}/proposals`, FINAL);
let tx3 = (await api(T.cust, 'GET', `/user/product-requests/${R3}/transaction`)).data;
await api(T.cust, 'POST', `/user/product-requests/${R3}/transaction/confirm`, confirmBody(tx3));
await api(T.v1, 'POST', `/vendor/product-requests/${R3}/proposals`, { ...FINAL, unitPrice: 47000 });
tx3 = (await api(T.cust, 'GET', `/user/product-requests/${R3}/transaction`)).data;
check('A revised final proposal voids the earlier customer confirmation', tx3.state === 'AWAITING_CUSTOMER_CONFIRMATION' && !tx3.confirmation.customer && tx3.currentProposal.version === 2, tx3.state);
const vStale = await api(T.v1, 'POST', `/vendor/product-requests/${R3}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 2 });
check('Vendor cannot confirm a version the customer has not confirmed', vStale.status === 409, vStale.status);

// concurrency: double vendor confirmation → exactly one PO
await api(T.cust, 'POST', `/user/product-requests/${R3}/transaction/confirm`, confirmBody(tx3));
const [a1, a2] = await Promise.all([
    api(T.v1, 'POST', `/vendor/product-requests/${R3}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 2 }),
    api(T.v1, 'POST', `/vendor/product-requests/${R3}/transaction/confirm`, { proposalVersion: 2, disclosureVersion: 2 }),
]);
const r3doc = await states(R3);
check('Two simultaneous vendor confirmations → one succeeds, one PO', [a1.status, a2.status].sort().join() === '200,409' && (await M.PurchaseOrder.countDocuments({ productRequestId: r3doc._id })) === 1, [a1.status, a2.status]);

// disputes
const d1 = await api(T.v1, 'POST', `/vendor/product-requests/${R3}/transaction/dispute`, { reason: 'Customer changed the site address' });
check('Vendor raises a dispute → Disputed', d1.status === 200 && d1.data.state === 'DISPUTED', d1.data?.state);
const relDisp = await api(T.v1, 'POST', `/vendor/product-requests/${R3}/release`, { reason: 'leaving' });
check('Release blocked while disputed', relDisp.status === 409, relDisp.status);
const res1 = await api(T.admin, 'POST', `/admin/product-requests/${R3}/transaction/dispute-resolution`, { resolution: 'RESUME', note: 'Address clarified' });
check('Admin resolves (resume) → back to Payment Pending', res1.status === 200 && res1.data.state === 'PAYMENT_PENDING', res1.data?.state);
await api(T.cust, 'POST', `/user/product-requests/${R3}/transaction/dispute`, { reason: 'Specs wrong' });
const res2 = await api(T.admin, 'POST', `/admin/product-requests/${R3}/transaction/dispute-resolution`, { resolution: 'CANCEL', note: 'Spec mismatch confirmed' });
check('Admin resolves (cancel) → Cancelled, PO cancelled', res2.data?.state === 'CANCELLED' && (await M.PurchaseOrder.findOne({ productRequestId: r3doc._id }).lean()).status === 'Cancelled', res2.data?.state);

// chat offers in SourceNow chats are refused (must use the Transaction Box)
const R4 = await ticketReadyForProposals('Air compressor');
const r4 = await states(R4);
const offer = await api(T.v1, 'POST', `/vendor/chat/threads/${r4.chatThreadId}/proposal`, { productId: String(new mongoose.Types.ObjectId()), unitPrice: 10, quantity: 1 });
check('Catalogue chat offer refused inside a SourceNow chat', offer.status === 400 && /Transaction Box/.test(offer.body?.message || ''), offer.body?.message);

// binding transaction is never auto-released by the deadline job
const R5 = await ticketReadyForProposals('Generator 50kVA');
await api(T.v1, 'POST', `/vendor/product-requests/${R5}/proposals`, FINAL);
const tx5 = (await api(T.cust, 'GET', `/user/product-requests/${R5}/transaction`)).data;
await api(T.cust, 'POST', `/user/product-requests/${R5}/transaction/confirm`, confirmBody(tx5));
await api(T.v1, 'POST', `/vendor/product-requests/${R5}/transaction/confirm`, { proposalVersion: 1, disclosureVersion: 2 });
await M.ProductRequest.updateOne({ requestId: R5 }, { $set: { vendorFulfillmentExpiresAt: new Date(Date.now() - 86400000), vendorFulfillmentStatus: 'IN_PROGRESS', windowStatus: 'VENDOR_LOCKED' } });
const { startProductRequestExpiryService } = await imp('services/productRequestExpiry.service.js');
startProductRequestExpiryService();
await new Promise((r) => setTimeout(r, 2500));
const r5 = await states(R5);
check('Deadline job does not auto-release a binding transaction', String(r5.acceptedVendorId) === String(V1) && r5.procurementState === 'PAYMENT_PENDING', r5.procurementState);

// legacy records map onto the new states
await ins(M.ProductRequest, { requestId: 'REQ-LEGACY9', userId: CUST, productName: 'Old', category: 'Misc', quantity: 1, expectedBudget: 1, status: 'Quotation Submitted', timeline: [], auditLog: [] });
const leg = await api(T.cust, 'GET', '/user/product-requests/REQ-LEGACY9');
check('Legacy request gets a canonical state', leg.data?.procurementState === 'NEGOTIATION_IN_PROGRESS' && leg.data?.procurementStateLabel === 'Negotiation in Progress', leg.data?.procurementState);

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
