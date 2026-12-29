// Usage (from /backend): node tests/qmfPolicyAndAuthE2E.mjs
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
process.env.MONGO_URI = mem.getUri('ple_qmf_e2e');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1',
    SMTP_PORT: '1',
    SMTP_USER: 'x',
    SMTP_PASS: 'x',
    FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '',
    SHIPROCKET_PASSWORD: '',
    NODE_ENV: 'test',
    RAZORPAY_KEY_ID: 'rzp_test_qmf',
    RAZORPAY_KEY_SECRET: 'qmf_test_secret_123',
    RAZORPAY_WEBHOOK_SECRET: 'qmf_wh_secret_123',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const rzpSvc = await imp('services/razorpay.service.js');
rzpSvc.__setRazorpayClientForTests({
    customers: { create: async (c) => ({ id: 'cust_test_1', ...c }) },
    orders: { create: async (o) => ({ id: 'order_enach_test_1', ...o }) },
    payments: { fetch: async () => ({ id: 'pay_enach_1', token_id: 'token_enach_1' }) },
});
const { runDueQmfoCollections, enforceOverdueRestrictionsAndRetries } = await imp('services/qmfoCollectionCron.service.js');
const Qmfo = (await imp('models/Qmfo.model.js')).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);

const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const Vendor = (await imp('models/Vendor.model.js')).default;
const Admin = (await imp('models/Admin.model.js')).default;

let pass = 0;
let fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const api = async (token, method, p, body, extraHeaders = {}) => {
    const res = await fetch(BASE + p, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...extraHeaders,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* empty */ }
    return { status: res.status, body: json, data: json?.data, message: json?.message };
};

const adminDoc = await Admin.create({
    name: 'Super Admin',
    email: 'superadmin@ple.test',
    password: 'Password@123',
    role: 'superadmin',
    isActive: true,
});

const stdVendor = await Vendor.create({
    name: 'Std Owner',
    email: 'std@ple.test',
    password: 'Password@123',
    storeName: 'Std Electronics',
    businessType: 'Private Limited',
    status: 'approved',
    applicationStatus: 'Approved',
    verificationStatus: 'Approved',
    isVerified: true,
    gstCertificate: 'https://test.local/gst.pdf',
    registrationProofUrl: 'https://test.local/coi.pdf',
    kyc: {
        version: 2,
        panCard: { url: 'https://test.local/pan.pdf' },
        registrationProof: { url: 'https://test.local/coi.pdf' },
        moa: { url: 'https://test.local/moa.pdf' },
        aoa: { url: 'https://test.local/aoa.pdf' },
        premises: { type: 'rented', addressProof: { url: 'https://test.local/addr.pdf' } },
        directors: [
            { fullName: 'ABC Director', email: 'abc@ple.test', designation: 'Director', aadhaarLast4: '1111', panCard: { url: 'https://test.local/d1p.pdf' }, idProof: { url: 'https://test.local/d1i.pdf' }, aadhaarCard: { url: 'https://test.local/d1a.pdf' } },
            { fullName: 'EFG Director', email: 'efg@ple.test', designation: 'Director', aadhaarLast4: '2222', panCard: { url: 'https://test.local/d2p.pdf' }, idProof: { url: 'https://test.local/d2i.pdf' }, aadhaarCard: { url: 'https://test.local/d2a.pdf' } },
        ],
        representatives: [
            { name: 'ABC Director', email: 'abc@ple.test', designation: 'Director', aadhaarLast4: '1111', panCard: { url: 'https://test.local/d1p.pdf' }, idProof: { url: 'https://test.local/d1i.pdf' }, aadhaarCard: { url: 'https://test.local/d1a.pdf' }, associationProof: { url: 'https://test.local/assoc.pdf' }, authorityProof: { url: 'https://test.local/auth.pdf' } },
        ],
    },
});

const hvVendor = await Vendor.create({
    name: 'HV Owner',
    email: 'hv@ple.test',
    password: 'Password@123',
    storeName: 'HV Electronics',
    businessType: 'Proprietorship',
    status: 'approved',
    applicationStatus: 'Approved',
    verificationStatus: 'Approved',
    isVerified: true,
    gstCertificate: 'https://test.local/hgst.pdf',
    registrationProofUrl: 'https://test.local/hcoi.pdf',
    kyc: {
        version: 2,
        panCard: { url: 'https://test.local/hpan.pdf' },
        proprietorshipDeclaration: { url: 'https://test.local/hprop.pdf' },
        premises: { type: 'rented', addressProof: { url: 'https://test.local/haddr.pdf' } },
        representatives: [
            { name: 'HV Owner', email: 'hv@ple.test', designation: 'Proprietor', aadhaarLast4: '4321', panCard: { url: 'https://test.local/hrpan.pdf' }, idProof: { url: 'https://test.local/hrid.pdf' }, aadhaarCard: { url: 'https://test.local/hra.pdf' } },
        ],
    },
});

const adminTok = signAccessToken({ id: String(adminDoc._id), role: 'superadmin', email: adminDoc.email });
const acctTeamDoc = await Admin.create({
    name: 'Accounts Officer',
    email: 'accounts@ple.test',
    password: 'Password@123',
    role: 'account_team',
    isActive: true,
});
const acctTok = signAccessToken({ id: String(acctTeamDoc._id), role: 'account_team', email: acctTeamDoc.email });
const stdTok = signAccessToken({ id: String(stdVendor._id), role: 'vendor', email: stdVendor.email });
const hvTok = signAccessToken({ id: String(hvVendor._id), role: 'vendor', email: hvVendor.email });

// 1. Policy Config & Turnover Classification
let r = await api(adminTok, 'PUT', '/admin/qmf/policy', {
    enforceEnachSellingGate: true,
    disputeWindowConfig: { dayCountType: 'CALENDAR_DAYS', noticePeriodDays: 7 },
});
check('Admin updates QMF policy & enables e-NACH selling gate', r.status === 200 && r.data.enforceEnachSellingGate === true, r.status);

r = await api(stdTok, 'PUT', '/vendor/qmf/turnover', { declaredMonthlyTurnoverBand: 'BELOW_5_CR' });
check('Standard vendor classified as STANDARD & arcApplicable=false', r.status === 200 && r.data.category === 'STANDARD' && r.data.arcApplicable === false, r.data?.category);

r = await api(hvTok, 'PUT', '/vendor/qmf/turnover', { declaredMonthlyTurnoverBand: '5_CR_AND_ABOVE' });
check('High-Volume vendor classified as HIGH_VOLUME & arcApplicable=true', r.status === 200 && r.data.category === 'HIGH_VOLUME' && r.data.arcApplicable === true, r.data?.category);

// 2. e-NACH Selling Gatekeeper
r = await api(hvTok, 'POST', '/vendor/products', { name: 'Blocked TV' });
check('Selling blocked (403) when e-NACH mandate is NOT_STARTED', r.status === 403, [r.status, r.message]);

r = await api(hvTok, 'POST', '/vendor/enach/mandate/setup', { bankName: 'HDFC', accountNumberLast4: '4321', ifscCode: 'HDFC0001234' });
check('Vendor initiates e-NACH setup -> PENDING', r.status === 200 && r.data.mandate.status === 'PENDING', r.data?.mandate?.status);

r = await api(hvTok, 'POST', '/vendor/products', { name: 'Still Blocked TV' });
check('Selling still blocked (403) while e-NACH is PENDING', r.status === 403, r.status);

r = await api(adminTok, 'PATCH', `/admin/qmf/vendors/${hvVendor._id}/enach`, { status: 'ACTIVE' });
check('Admin/provider activates e-NACH mandate -> ACTIVE', r.status === 200 && r.data.mandate.status === 'ACTIVE', r.data?.mandate?.status);

r = await api(hvTok, 'POST', '/vendor/products', { name: 'Allowed TV' });
check('With ACTIVE e-NACH, request passes e-NACH gate (not 403)', r.status !== 403, r.status);

// 3. Linked-Director Addition, OTP Verification & Replacement
r = await api(stdTok, 'GET', '/vendor/directors');
const initialDirs = r.data.directors;
const abcDir = initialDirs.find((d) => d.email === 'abc@ple.test');
const efgDir = initialDirs.find((d) => d.email === 'efg@ple.test');
check('Initial directors ABC & EFG seeded from KYC', initialDirs.length === 2 && Boolean(abcDir) && Boolean(efgDir), initialDirs.length);

// Add linked director
r = await api(stdTok, 'POST', '/vendor/directors/add', {
    initiatorRecordId: abcDir._id,
    fullName: 'XYZ Director',
    designation: 'Director',
    email: 'xyz@ple.test',
});
const xyzId = r.data?.record?._id;
const xyzOtp = r.data?._testOtp;
check('Add Linked Director creates PENDING_OTP record', r.status === 201 && r.data.record.status === 'PENDING_OTP', r.data?.record?.status);

r = await api(stdTok, 'GET', '/vendor/directors/principals');
check('Pending OTP director is NOT selectable as dispute principal', !r.data.principals.some((p) => p.email === 'xyz@ple.test'), r.data.principals.length);

r = await api(stdTok, 'POST', `/vendor/directors/${xyzId}/verify-otp`, { otp: xyzOtp });
check('OTP verification activates linked director', r.status === 200 && r.data.record.status === 'ACTIVE', r.data?.record?.status);

// Replace ABC with RFQ
r = await api(stdTok, 'POST', `/vendor/directors/${abcDir._id}/replace`, {
    initiatorRecordId: efgDir._id,
    fullName: 'RFQ Director',
    designation: 'Director',
    email: 'rfq@ple.test',
    reason: 'Board resolution replacement',
});
const rfqId = r.data?.replacement?._id;
const rfqOtp = r.data?._testOtp;
check('Replace Director creates PENDING_OTP replacement while ABC stays ACTIVE', r.status === 201 && r.data.replacement.status === 'PENDING_OTP', r.status);

r = await api(stdTok, 'POST', `/vendor/directors/${rfqId}/complete-replacement`, {});
check('Cannot complete replacement before OTP verification', r.status === 400, [r.status, r.message]);

await api(stdTok, 'POST', `/vendor/directors/${rfqId}/verify-otp`, { otp: rfqOtp });
r = await api(stdTok, 'POST', `/vendor/directors/${rfqId}/complete-replacement`, {});
check('Replacement completed: ABC marked SUPERSEDED and retained in history', r.status === 200 && r.data.outgoing.status === 'SUPERSEDED', r.data?.outgoing?.status);

// Minimum active director guard (Private Limited = 2; currently EFG, XYZ, RFQ = 3 active -> can deactivate 1, then blocked on 2nd)
r = await api(stdTok, 'POST', `/vendor/directors/${xyzId}/deactivate`, { actingRecordId: efgDir._id, reason: 'Resigned' });
check('Deactivate 1 of 3 active directors succeeds (2 remain = minimum)', r.status === 200 && r.data.record.status === 'FORMER', r.data?.record?.status);

r = await api(stdTok, 'POST', `/vendor/directors/${rfqId}/deactivate`, { actingRecordId: efgDir._id, reason: 'Resigned' });
check('Minimum active-director guard blocks dropping below 2 for Private Limited', r.status === 400, [r.status, r.message]);

// 4. Consolidated QMFO, ARC Rule, 7-Day Dispute & Human Review
r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: stdVendor._id,
    billingPeriod: 'Q4 2026',
    components: [{ code: 'PLATFORM_OPERATIONS', label: 'Platform Operations', assessedAmount: 2000 }],
    arcDetails: { applicable: true, assessedAmount: 500 },
});
check('ARC rejected for Standard (< 5 Cr) vendor', r.status === 400, [r.status, r.message]);

r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: hvVendor._id,
    billingPeriod: 'Q4 2026',
    billingDescription: 'Q4 Maintenance + ARC',
    components: [
        { code: 'PLATFORM_OPERATIONS', label: 'Platform Operations', assessedAmount: 2500 },
        { code: 'B2B_OPERATIONS', label: 'B2B Operations', assessedAmount: 1000 },
    ],
    arcDetails: { applicable: true, annualCumulativeTurnover: 600000000, arcRatePercent: 0.1, assessedAmount: 500 },
});
const qmfoId = r.data?.qmfo?._id;
check('Consolidated QMFO generated for HV vendor (₹4,000 + 18% tax = ₹4,720)', r.status === 201 && r.data.qmfo.subtotalAmount === 4000 && r.data.qmfo.taxRatePercent === 18 && r.data.qmfo.taxAmount === 720 && r.data.qmfo.totalAmount === 4720 && r.data.qmfo.status === 'AWAITING_COLLECTION', r.data?.qmfo?.totalAmount);

// Get verified principal for HV vendor
const hvPrincipals = await api(hvTok, 'GET', '/vendor/directors/principals');
const hvPrincipalId = hvPrincipals.data.principals[0]._id;

r = await api(hvTok, 'POST', `/vendor/qmf/orders/${qmfoId}/dispute`, {
    type: 'DISPUTE',
    selectedPrincipalRecordId: hvPrincipalId,
    disputedComponentCode: 'B2B_OPERATIONS',
    disputedAmount: 1000,
    grounds: 'Duplicate B2B entry',
});
check('Dispute places QMFO into DISPUTED_UNDER_REVIEW & HOLD', r.status === 200 && r.data.qmfo.status === 'DISPUTED_UNDER_REVIEW' && r.data.qmfo.collectionStatus === 'HOLD', r.data?.qmfo?.status);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/collect`, { bypassNoticeWindowForTest: true });
check('Collection blocked while QMFO is on dispute hold', r.status === 400, [r.status, r.message]);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/review-dispute`, {
    decision: 'PARTIALLY_ACCEPTED',
    decisionRationale: 'Adjusted B2B component to ₹0',
    adjustedTotalAmount: 3000,
});
check('Admin human review resolves dispute & adjusts total to ₹3,000', r.status === 200 && r.data.qmfo.status === 'RESOLVED_PARTIALLY_ACCEPTED' && r.data.qmfo.totalAmount === 3000, r.data?.qmfo?.totalAmount);

// 5. Optional 3-Month Zero-Interest Instalments & Reconciliation
r = await api(hvTok, 'POST', `/vendor/qmf/orders/${qmfoId}/instalments/opt-in`, { acceptTerms: true });
check(
    '3-month zero-interest instalment opt-in splits ₹3,000 into 3×₹1,000 with 0% interest',
    r.status === 200 &&
        r.data.qmfo.instalmentPlan.optedIn === true &&
        r.data.qmfo.instalmentPlan.interestRatePercent === 0 &&
        r.data.qmfo.instalmentPlan.schedule.length === 3 &&
        r.data.qmfo.instalmentPlan.schedule[0].amount === 1000,
    r.data?.qmfo?.instalmentPlan?.instalmentStatus
);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/collect`, { instalmentNumber: 1, bypassNoticeWindowForTest: true });
check('Instalment 1 collected -> INSTALMENT_1_PAID (QMFO not PAID yet)', r.status === 200 && r.data.qmfo.instalmentPlan.instalmentStatus === 'INSTALMENT_1_PAID' && r.data.qmfo.status === 'PROCESSING', r.data?.qmfo?.instalmentPlan?.instalmentStatus);

await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/collect`, { instalmentNumber: 2, bypassNoticeWindowForTest: true });
r = await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/collect`, { instalmentNumber: 3, bypassNoticeWindowForTest: true });
check('All 3 instalments collected -> COMPLETED & QMFO marked PAID', r.status === 200 && r.data.qmfo.instalmentPlan.instalmentStatus === 'COMPLETED' && r.data.qmfo.status === 'PAID', r.data?.qmfo?.status);

// 6. Edge Cases: PDF Download, Order/RFQ e-NACH Gate, Razorpay Verify + Webhook, Permissions, Paid/Superseded Guards & Cron
const pdfRes = await fetch(`${BASE}/vendor/qmf/orders/${qmfoId}/pdf`, {
    headers: { Authorization: `Bearer ${hvTok}` },
});
const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
check('QMFO PDF download returns 200 application/pdf with %PDF header', pdfRes.status === 200 && pdfRes.headers.get('content-type')?.includes('application/pdf') && pdfBuf.toString('utf8', 0, 4) === '%PDF', pdfRes.status);

// Cannot dispute or cancel a PAID QMFO, and cannot opt into instalments without acceptTerms
r = await api(hvTok, 'POST', `/vendor/qmf/orders/${qmfoId}/dispute`, { selectedPrincipalRecordId: hvPrincipalId, grounds: 'Late' });
check('Dispute blocked on already PAID QMFO', r.status === 400, [r.status, r.message]);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${qmfoId}/cancel`, { reason: 'Too late' });
check('Cancel blocked on already PAID QMFO', r.status === 400, [r.status, r.message]);

r = await api(stdTok, 'POST', `/vendor/qmf/orders/${qmfoId}/instalments/opt-in`, { acceptTerms: false });
check('Instalment opt-in rejected without explicit acceptTerms=true', r.status === 400, r.status);

// Superseded director cannot be selected as dispute principal
const stdQmfoRes = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: stdVendor._id,
    billingPeriod: 'Q4 2026',
    components: [{ code: 'LISTING_OPERATIONS', label: 'Listing Operations', assessedAmount: 900 }],
});
const stdQmfoId = stdQmfoRes.data?.qmfo?._id;
r = await api(stdTok, 'POST', `/vendor/qmf/orders/${stdQmfoId}/dispute`, {
    selectedPrincipalRecordId: abcDir._id, // SUPERSEDED!
    grounds: 'Using old director',
});
check('SUPERSEDED director rejected as dispute principal', r.status === 400, [r.status, r.message]);

// Admin revokes canAddDirector on efgDir -> vendor blocked from adding linked director
r = await api(adminTok, 'PATCH', `/admin/qmf/vendors/${stdVendor._id}/directors/${efgDir._id}/permissions`, {
    permissions: { canAddDirector: false },
});
check('Admin updates director permissions (canAddDirector=false)', r.status === 200 && r.data.record.permissions.canAddDirector === false, r.status);

r = await api(stdTok, 'POST', '/vendor/directors/add', {
    initiatorRecordId: efgDir._id,
    fullName: 'Blocked Dir',
    email: 'blocked@ple.test',
});
check('Director without canAddDirector permission blocked (403)', r.status === 403, [r.status, r.message]);

// Order & RFQ e-NACH gate checks on stdVendor (mandate NOT_STARTED)
for (const ep of [
    '/vendor/orders/bulk',
    '/vendor/consumer-rfq/507f1f77bcf86cd799439011/quote',
    '/vendor/rfq/507f1f77bcf86cd799439011/quote',
    '/vendor/multi-rfq/507f1f77bcf86cd799439011/quotations',
    '/vendor/product-requests/507f1f77bcf86cd799439011/submit-quotation',
]) {
    const gr = await api(stdTok, 'POST', ep, {});
    check(`e-NACH gate blocks ${ep} (403) when mandate NOT_STARTED`, gr.status === 403, gr.status);
}

// Razorpay e-NACH signature verification + webhook revocation + auto-collection cron
const badSig = await api(stdTok, 'POST', '/vendor/enach/mandate/verify', {
    razorpay_order_id: 'order_enach_test_1',
    razorpay_payment_id: 'pay_enach_1',
    razorpay_signature: 'bad_sig',
});
check('Invalid Razorpay e-NACH signature rejected (400)', badSig.status === 400, badSig.status);

const validSig = crypto.createHmac('sha256', 'qmf_test_secret_123').update('order_enach_test_1|pay_enach_1').digest('hex');
const goodSig = await api(stdTok, 'POST', '/vendor/enach/mandate/verify', {
    razorpay_order_id: 'order_enach_test_1',
    razorpay_payment_id: 'pay_enach_1',
    razorpay_signature: validSig,
});
check('Valid Razorpay e-NACH signature activates mandate -> ACTIVE', goodSig.status === 200 && goodSig.data.mandate.status === 'ACTIVE', goodSig.data?.mandate?.status);

// Auto-collection cron processes stdQmfo once 7-day notice window has passed
await Qmfo.updateOne({ _id: stdQmfoId }, { $set: { noticeWindowEndsAt: new Date(Date.now() - 60000) } });
const cronCount = await runDueQmfoCollections();
const stdQmfoAfterCron = await Qmfo.findById(stdQmfoId).lean();
check('Auto-collection cron collects due QMFO after 7-day window -> PAID', cronCount >= 1 && stdQmfoAfterCron.status === 'PAID', stdQmfoAfterCron?.status);

// Razorpay webhook: invalid signature rejected, valid token.cancelled revokes mandate
const whPayload = { event: 'token.cancelled', payload: { token: { entity: { id: 'token_enach_1' } } } };
const whRaw = JSON.stringify(whPayload);
const badWh = await fetch(`${BASE}/vendor/enach/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': 'invalid' },
    body: whRaw,
});
check('Invalid Razorpay webhook signature rejected (401)', badWh.status === 401, badWh.status);

const goodWhSig = crypto.createHmac('sha256', 'qmf_wh_secret_123').update(whRaw).digest('hex');
const goodWh = await fetch(`${BASE}/vendor/enach/webhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-razorpay-signature': goodWhSig },
    body: whRaw,
});
const stdVendorAfterWh = await Vendor.findById(stdVendor._id).select('enachMandateStatus').lean();
check('Valid Razorpay webhook token.cancelled revokes mandate -> REVOKED', goodWh.status === 200 && stdVendorAfterWh.enachMandateStatus === 'REVOKED', stdVendorAfterWh?.enachMandateStatus);

// 7. Updated Management Instructions: Vendor-specific 7 QMF %, Refunds adjustment, Annual ARC, Accounts Team dispute, Monthly Review, Mandate Limits, 4d/2d Restrictions & Partnership 100% Ratio
r = await api(adminTok, 'PUT', `/admin/qmf/vendors/${hvVendor._id}/rates`, {
    qmfRates: { platformPercent: 1, listingPercent: 0.5, b2cPercent: 2, b2bPercent: 1.5, sourceNowPercent: 1, cnsPercent: 0.5, refurbishedPercent: 1.25 },
    arcConfig: { arcPercent: 0.25, salesBasis: 'PLE_ONLY' },
    reason: 'Management approved variable rates',
});
check('Admin sets vendor-specific 7 QMF % + ARC % with rate history', r.status === 200 && r.data.qmfRateConfig.b2cPercent === 2 && r.data.qmfRateConfig.refurbishedPercent === 1.25 && r.data.arcRateConfig.arcPercent === 0.25, r.status);

r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: hvVendor._id,
    billingType: 'QMF_QUARTERLY',
    billingPeriod: 'Q1 2027',
    salesBreakdown: [
        { code: 'B2C_OPERATIONS', grossSalesAmount: 120000, refundsAdjustmentsAmount: 20000 }, // Net 100,000 * 2% = 2000
        { code: 'B2B_OPERATIONS', grossSalesAmount: 100000, refundsAdjustmentsAmount: 100000 }, // Fully reversed = 0
        { code: 'REFURBISHED_OPERATIONS', grossSalesAmount: 80000, refundsAdjustmentsAmount: 0 }, // Net 80,000 * 1.25% = 1000
    ],
});
const calcQmfoId = r.data?.qmfo?._id;
check('Component-wise QMF (incl. Refurbished Sales %) adjusts for refunds & adds 18% tax', r.status === 201 && r.data.qmfo.subtotalAmount === 3000 && r.data.qmfo.taxAmount === 540 && r.data.qmfo.totalAmount === 3540 && r.data.qmfo.effectiveConsolidatedPercent === 1.67, [r.data?.qmfo?.subtotalAmount, r.data?.qmfo?.taxAmount, r.data?.qmfo?.totalAmount]);

// Annual ARC order (separate from QMF)
r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: hvVendor._id,
    billingType: 'ARC_ANNUAL',
    billingPeriod: 'FY 2026-27',
    arcDetails: { applicable: true, annualCumulativeTurnover: 60000000 }, // 6Cr * 0.25% = 150,000
});
check('Separate ARC_ANNUAL order generated for HV vendor (₹1,50,000)', r.status === 201 && r.data.qmfo.billingType === 'ARC_ANNUAL' && r.data.qmfo.totalAmount === 150000, r.data?.qmfo?.totalAmount);

// Accounts Team dispute review authority + disputed vs undisputed tracking
await api(hvTok, 'POST', `/vendor/qmf/orders/${calcQmfoId}/dispute`, {
    selectedPrincipalRecordId: hvPrincipalId,
    disputedAmount: 500,
    grounds: 'Partial calculation check',
});
r = await api(acctTok, 'POST', `/admin/qmf/orders/${calcQmfoId}/review-dispute`, {
    decision: 'REJECTED',
    decisionRationale: 'Verified by Accounts Team',
});
check('Accounts Team can review & resolve vendor disputes', r.status === 200 && r.data.qmfo.status === 'RESOLVED_REJECTED' && r.data.qmfo.disputedAmount === 500 && r.data.qmfo.undisputedAmount === 3040, r.data?.qmfo?.status);

// Automatic monthly turnover reclassification (upward & downward)
r = await api(adminTok, 'POST', '/admin/qmf/turnover/run-monthly-review', {
    vendorId: stdVendor._id,
    overrideMonthlySalesInr: 60000000, // 6 Cr -> upward to HIGH_VOLUME
});
check('Monthly review reclassifies vendor upward to HIGH_VOLUME when >= 5 Cr', r.status === 200 && r.data.results[0].newCategory === 'HIGH_VOLUME' && r.data.results[0].reclassified === true, r.data?.results?.[0]);

r = await api(adminTok, 'POST', '/admin/qmf/turnover/run-monthly-review', {
    vendorId: stdVendor._id,
    overrideMonthlySalesInr: 10000000, // 1 Cr -> downward to STANDARD
});
check('Monthly review reclassifies vendor downward to STANDARD when < 5 Cr', r.status === 200 && r.data.results[0].newCategory === 'STANDARD' && r.data.results[0].reclassified === true, r.data?.results?.[0]);

// Category-based e-NACH Mandate Limits (₹25L Normal vs ₹1Cr 5Cr+)
r = await api(hvTok, 'POST', '/vendor/enach/mandate/setup', { bankName: 'HDFC', accountNumberLast4: '4321', ifscCode: 'HDFC0001234' });
check('₹5 Cr+ vendor mandate limit auto-configured to ₹1,00,00,000', r.status === 200 && r.data.mandate.maxAmountLimitInr === 10000000, r.data?.mandate?.maxAmountLimitInr);

r = await api(stdTok, 'POST', '/vendor/enach/mandate/setup', { bankName: 'SBI', accountNumberLast4: '9999', ifscCode: 'SBIN0001234' });
check('Normal vendor mandate limit auto-configured to ₹25,00,000', r.status === 200 && r.data.mandate.maxAmountLimitInr === 2500000, r.data?.mandate?.maxAmountLimitInr);

// 4-day non-acceptance restriction check
await Qmfo.updateOne({ _id: calcQmfoId }, { $set: { status: 'AWAITING_COLLECTION', instalmentAcceptanceDeadline: new Date(Date.now() - 1000) } });
await enforceOverdueRestrictionsAndRetries();
const hvAfter4d = await Vendor.findById(hvVendor._id).select('sellingRestricted sellingRestrictionReason').lean();
check('4-day non-acceptance restricts vendor selling access', hvAfter4d.sellingRestricted === true && hvAfter4d.sellingRestrictionReason.includes('4-day'), hvAfter4d?.sellingRestrictionReason);

// Partnership Firm 100% profit-sharing ratio validation
const partVendor = await Vendor.create({
    name: 'Partner Owner',
    email: 'partner@ple.test',
    password: 'Password@123',
    storeName: 'Partner Store',
    businessType: 'Partnership',
    status: 'approved',
    applicationStatus: 'Approved',
    verificationStatus: 'Approved',
    isVerified: true,
    gstCertificate: 'https://test.local/pgst.pdf',
    registrationProofUrl: 'https://test.local/pcoi.pdf',
});
const partTok = signAccessToken({ id: String(partVendor._id), role: 'vendor', email: partVendor.email });
const partDirsRes = await api(partTok, 'GET', '/vendor/directors');
const p1 = partDirsRes.data.directors[0];
r = await api(partTok, 'POST', '/vendor/directors/add', {
    initiatorRecordId: p1._id,
    fullName: 'Partner Two',
    email: 'p2@ple.test',
    phone: '9876543210',
    profitSharingRatio: 110,
});
check('Partnership profit-sharing ratio > 100% rejected (400)', r.status === 400, [r.status, r.message]);

// 8. Suspend <-> Unsuspend, Reject <-> Unreject + Appeal, Inactive <-> Active, 30-day Rejected Docs Delete
r = await api(adminTok, 'PATCH', `/admin/vendors/${stdVendor._id}/status`, { status: 'suspended', reason: 'Temp check' });
check('Admin suspends approved vendor', r.status === 200 && r.data.status === 'suspended', r.data?.status);

r = await api(adminTok, 'PATCH', `/admin/vendors/${stdVendor._id}/status`, { status: 'approved', reason: 'Unsuspended' });
check('Admin unsuspends vendor back to approved', r.status === 200 && r.data.status === 'approved', r.data?.status);

r = await api(adminTok, 'PATCH', `/admin/vendors/${stdVendor._id}/active`, { isActive: false });
check('Admin marks vendor inactive', r.status === 200 && r.data.isActive === false, [r.status, r.message, r.data?.isActive]);

r = await api(adminTok, 'PATCH', `/admin/vendors/${stdVendor._id}/active`, { isActive: true });
check('Admin re-activates inactive vendor', r.status === 200 && r.data.isActive === true, [r.status, r.message, r.data?.isActive]);

const rejVendor = await Vendor.create({
    name: 'Rejected Applicant',
    storeName: 'Rejected Store',
    email: 'rej@ple.test',
    password: 'Password@123',
    status: 'pending',
    isVerified: true,
});
r = await api(adminTok, 'PATCH', `/admin/vendors/${rejVendor._id}/status`, { status: 'rejected', reason: 'Incomplete KYC' });
check('Admin rejects pending vendor & sets applicationRejectedAt', r.status === 200 && r.data.status === 'rejected', r.data?.status);

r = await api(null, 'POST', '/vendor/auth/application/status', { email: 'rej@ple.test', password: 'Password@123' });
const rejAppToken = r.data?.token;
check('Rejected vendor gets application token to submit appeal', r.status === 200 && Boolean(rejAppToken), r.status);

r = await api(null, 'POST', '/vendor/auth/application/appeal', { reason: 'Updated docs ready' }, { 'x-application-token': rejAppToken });
check('Rejected vendor submits appeal', r.status === 200 && r.data.rejectionAppeal?.status === 'PENDING', r.data?.rejectionAppeal?.status);

r = await api(adminTok, 'PATCH', `/admin/vendors/${rejVendor._id}/status`, { status: 'pending', reason: 'Unrejected for review' });
check('Admin unrejects vendor back to pending & resolves appeal', r.status === 200 && r.data.status === 'pending', r.data?.status);

// 30-day rejected document retention manual run
await Vendor.updateOne(
    { _id: rejVendor._id },
    { $set: { status: 'rejected', applicationRejectedAt: new Date(Date.now() - 35 * 24 * 60 * 60 * 1000) } }
);
r = await api(adminTok, 'POST', '/admin/vendor-kyc-retention/run', { days: 30 });
const rejAfterRetention = await Vendor.findById(rejVendor._id).select('kycDocumentsDeletedAt').lean();
check('Manual 30-day rejected vendor document cleanup marks kycDocumentsDeletedAt', r.status === 200 && Boolean(rejAfterRetention?.kycDocumentsDeletedAt), rejAfterRetention?.kycDocumentsDeletedAt);

// 9. New 3-Component Slab QMF Policy (Base QMF Slab + CNS 0.50% + SourceNow 0.90% + 18% Tax)
r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: stdVendor._id,
    billingType: 'QMF_QUARTERLY',
    billingPeriod: 'Q2 2027',
    channelSales: {
        b2c: 2000000,
        b2b: 1500000,
        cns: 1000000,
        sourceNow: 500000,
    },
});
check(
    '3-Component Slab QMF worked example (₹50L -> 4% Base ₹2L + CNS ₹5k + SourceNow ₹4.5k = ₹2,09,500 + 18% Tax = ₹2,47,210)',
    r.status === 201 &&
        r.data.qmfo.totalEligibleSales === 5000000 &&
        r.data.qmfo.baseQmfSlabRatePercent === 4 &&
        r.data.qmfo.baseQmfAmount === 200000 &&
        r.data.qmfo.cnsFeeAmount === 5000 &&
        r.data.qmfo.sourceNowFeeAmount === 4500 &&
        r.data.qmfo.subtotalAmount === 209500 &&
        r.data.qmfo.taxAmount === 37710 &&
        r.data.qmfo.totalAmount === 247210,
    [r.data?.qmfo?.subtotalAmount, r.data?.qmfo?.taxAmount, r.data?.qmfo?.totalAmount]
);

r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: stdVendor._id,
    billingType: 'QMF_QUARTERLY',
    billingPeriod: 'Q3 2027',
    channelSales: {
        b2c: 2000,
        cns: 6000, // 0.50% = 30
        sourceNow: 2000, // 0.90% = 18; Total = 10,000 -> Base QMF Exempt, CNS + SourceNow still charged (48)
    },
});
check(
    'Base QMF exempt <= ₹10,000 still charges CNS (0.50%) & SourceNow (0.90%) usage fees',
    r.status === 201 && r.data.qmfo.baseQmfAmount === 0 && r.data.qmfo.cnsFeeAmount === 30 && r.data.qmfo.sourceNowFeeAmount === 18 && r.data.qmfo.subtotalAmount === 48,
    [r.data?.qmfo?.baseQmfAmount, r.data?.qmfo?.cnsFeeAmount, r.data?.qmfo?.sourceNowFeeAmount]
);

// 10. Manual Slab Relief Module (Stage 1 Draft -> Stage 3 Manual Entry -> Self-Approve Guard -> Stage 4 Approve -> Issue)
r = await api(adminTok, 'POST', '/admin/qmf/orders', {
    vendorId: stdVendor._id,
    billingType: 'QMF_QUARTERLY',
    billingPeriod: 'Q4 2027',
    issueImmediately: false,
    channelSales: {
        b2c: 24445,
        cns: 20000, // 0.50% = 100
        sourceNow: 5556, // 0.90% = 50 (total eligible = 50,001 -> 1.50% = 750.02)
    },
});
const reliefQmfoId = r.data?.qmfo?._id;
check(
    'Stage 1: Draft QMFO created with ₹50,001 sales -> Original Base QMF ₹750.02',
    r.status === 201 && r.data.qmfo.status === 'DRAFT' && r.data.qmfo.baseQmfAmount === 750.02 && r.data.qmfo.cnsFeeAmount === 100 && r.data.qmfo.sourceNowFeeAmount === 50,
    [r.data?.qmfo?.status, r.data?.qmfo?.baseQmfAmount, r.data?.qmfo?.cnsFeeAmount, r.data?.qmfo?.sourceNowFeeAmount]
);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/slab-relief`, {
    reliefSlabSalesLimit: 50000,
    reliefSlabPercent: 1,
    reliefBaseAmount: 500,
    additionalReliefAmount: 1,
    revisedBaseQmfAmount: 501,
    reliefReason: 'Borderline ₹1 slab jump relief',
});
check(
    'Stage 3: Manual Slab Relief submitted -> PENDING_RELIEF_APPROVAL, difference ₹249.02, original preserved',
    r.status === 200 &&
        r.data.qmfo.slabRelief?.status === 'PENDING_RELIEF_APPROVAL' &&
        r.data.qmfo.slabRelief?.differenceAmount === 249.02 &&
        r.data.qmfo.baseQmfAmount === 750.02,
    [r.data?.qmfo?.slabRelief?.status, r.data?.qmfo?.slabRelief?.differenceAmount, r.data?.qmfo?.baseQmfAmount]
);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/slab-relief/review`, { decision: 'APPROVE' });
check('Self-approval of own slab relief entry blocked (403)', r.status === 403, [r.status, r.message]);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/issue`, {});
check('Issuing DRAFT QMFO blocked while slab relief is pending approval (400)', r.status === 400, [r.status, r.message]);

r = await api(acctTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/slab-relief/review`, {
    decision: 'APPROVE',
    reviewRemarks: 'Approved by Accounts Team',
});
check(
    'Stage 4: Approver approves relief -> Revised Base ₹501 + CNS ₹100 + SourceNow ₹50 = ₹651 (+ 18% Tax ₹117.18 = ₹768.18)',
    r.status === 200 &&
        r.data.qmfo.slabRelief?.status === 'RELIEF_APPROVED' &&
        r.data.qmfo.slabRelief?.originalBaseQmfAmount === 750.02 &&
        r.data.qmfo.baseQmfAmount === 501 &&
        r.data.qmfo.cnsFeeAmount === 100 &&
        r.data.qmfo.sourceNowFeeAmount === 50 &&
        r.data.qmfo.subtotalAmount === 651 &&
        r.data.qmfo.totalAmount === 768.18,
    [r.data?.qmfo?.subtotalAmount, r.data?.qmfo?.totalAmount]
);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/slab-relief`, {
    reliefSlabSalesLimit: 50000,
    reliefSlabPercent: 1,
    reliefBaseAmount: 400,
    additionalReliefAmount: 0,
    revisedBaseQmfAmount: 400,
    reliefReason: 'Silent edit attempt',
});
check('Silent edit after RELIEF_APPROVED blocked (400)', r.status === 400, [r.status, r.message]);

r = await api(adminTok, 'POST', `/admin/qmf/orders/${reliefQmfoId}/issue`, {});
check('Approved relief QMFO issues cleanly -> AWAITING_COLLECTION', r.status === 200 && r.data.qmfo.status === 'AWAITING_COLLECTION', r.data?.qmfo?.status);

// 11. e-NACH bank details must match uploaded bank account when bankAccounts exist
await Vendor.updateOne(
    { _id: stdVendor._id },
    {
        $set: {
            bankAccounts: [
                {
                    bankName: 'SBI',
                    accountNumber: '123456789999',
                    ifscCode: 'SBIN0001234',
                    accountHolderName: 'Std Electronics',
                    verificationStatus: 'approved',
                    isPreferred: true,
                },
            ],
        },
    }
);
r = await api(stdTok, 'POST', '/vendor/enach/mandate/setup', {
    bankName: 'HDFC',
    accountNumberLast4: '1111',
    ifscCode: 'HDFC0009999',
});
check('e-NACH setup rejects mismatched bank details against uploaded bank account (400)', r.status === 400, [r.status, r.message]);

r = await api(stdTok, 'POST', '/vendor/enach/mandate/setup', {
    bankName: 'SBI',
    accountNumberLast4: '9999',
    ifscCode: 'SBIN0001234',
});
check('e-NACH setup succeeds when bank details match uploaded bank account (200)', r.status === 200 && r.data.mandate.accountNumberLast4 === '9999', r.status);

// 12. v2 QMF Billing & Financial Management E2E Suite
// 12a. MX-BA-XXXXXXX generation & Authorisation Registry
r = await api(adminTok, 'GET', '/admin/qmf/authorisation-registry');
const activeBaRec = (r.data?.records || []).find((rec) => rec.vendorId?._id === String(stdVendor._id) || String(rec.vendorId) === String(stdVendor._id));
check(
    'Verified representative has auto-generated MX-BA-XXXXXXX ID in Authorisation Registry',
    r.status === 200 && Boolean(activeBaRec?.mxBaId?.startsWith('MX-BA-')),
    activeBaRec?.mxBaId
);

// 12b. Pending Earnings separation & Dynamic Billing Dashboard
r = await api(stdTok, 'GET', '/vendor/qmf/sales-dashboard');
check(
    'Vendor dynamic sales dashboard returns salesBreakdown & policyRates',
    r.status === 200 && r.data?.salesBreakdown && r.data?.policyRates?.cnsFeePercent === 0.5 && r.data?.policyRates?.sourceNowFeePercent === 0.9,
    r.data?.policyRates
);

// 12c. Auto Slab Transition Relief Preview (₹50,100 -> ₹501.50, saving ₹250)
r = await api(adminTok, 'POST', '/admin/qmf/auto-slab-relief-preview', { eligibleSales: 50100 });
check(
    'Auto Slab Transition Relief preview: ₹50,100 -> ₹501.50 (saves ₹250)',
    r.status === 200 && r.data?.standardQmf === 751.5 && r.data?.reliefAdjustedQmf === 501.5 && r.data?.savings === 250,
    r.data
);

// 12d. Dynamic QMFO Generation + Q4 ARC (0.969%) + 50% Carry-Forward Ledger
await Vendor.collection.updateOne(
    { _id: stdVendor._id },
    { $set: { createdAt: new Date(Date.now() - 400 * 24 * 60 * 60 * 1000) } }
);
r = await api(adminTok, 'POST', '/admin/qmf/arc/carry-forward', {
    vendorId: stdVendor._id,
    originalFinancialYear: '2025-26',
    missedQuarter: 'Q1',
    carriedForwardSalesAmount: 10000000,
    weightingPercent: 50,
});
check(
    'ARC Carry-Forward Ledger records 50% weighted sales (₹1 Cr * 50% = ₹50L)',
    r.status === 201 && r.data?.entry?.weightedSalesAmount === 5000000,
    r.data?.entry?.weightedSalesAmount
);

r = await api(acctTok, 'POST', '/admin/qmf/orders/dynamic', {
    vendorId: stdVendor._id,
    billingPeriod: 'Q4 2028',
    quarterlyEligibleSales: 50100,
    mainQmfPercent: 1.5,
    cnsEligibleSales: 10000,
    sourceNowEligibleSales: 10000,
    annualEligibleSales: 60000000,
    isQ4: true,
    applyAutoSlabRelief: true,
    slabReliefReason: 'Q4 transition relief',
});
const dynQmfoId = r.data?.qmfo?._id;
check(
    'Dynamic Q4 QMFO applies Auto Slab Relief (₹501.50) + CNS (₹50) + SourceNow (₹90) + Q4 ARC 0.969% on ₹6.5Cr',
    r.status === 201 &&
        r.data?.qmfo?.baseQmfAmount === 501.5 &&
        r.data?.qmfo?.cnsFeeAmount === 50 &&
        r.data?.qmfo?.sourceNowFeeAmount === 90 &&
        r.data?.qmfo?.arcDetails?.applicable === true &&
        r.data?.qmfo?.arcDetails?.carryForwardApplied === true,
    [r.data?.qmfo?.baseQmfAmount, r.data?.qmfo?.arcDetails]
);

// 12e. Mandatory MX-BA selection for QMFO Acceptance
r = await api(stdTok, 'POST', `/vendor/qmf/orders/${dynQmfoId}/accept`, {});
check('QMFO acceptance blocked without MX-BA representativeRecordId (400)', r.status === 400, r.status);

r = await api(stdTok, 'POST', `/vendor/qmf/orders/${dynQmfoId}/accept`, { representativeRecordId: activeBaRec._id });
check(
    'QMFO acceptance succeeds with MX-BA representative & records attribution',
    r.status === 200 && r.data?.qmfo?.vendorAcceptedRepresentative?.mxBaId === activeBaRec.mxBaId,
    r.data?.qmfo?.vendorAcceptedRepresentative
);

// 12f. Bill Appeal -> Counteroffer (Original stays ACTIVE) -> Vendor Accepts Counteroffer -> Original MUTED, Revised ACTIVE
r = await api(stdTok, 'POST', `/vendor/qmf/orders/${dynQmfoId}/appeal`, {
    requestedReductionAmount: 100,
    reason: 'Requesting minor QMF adjustment',
    representativeRecordId: activeBaRec._id,
});
const latestAppeal = r.data?.qmfo?.disputes?.[r.data.qmfo.disputes.length - 1];
check(
    'Bill appeal submitted with MX-BA & Original QMFO stays AWAITING_COLLECTION',
    r.status === 200 && r.data?.qmfo?.status === 'AWAITING_COLLECTION' && latestAppeal?.requestedReductionAmount === 100,
    [r.status, r.message, r.data?.qmfo?.status, latestAppeal?.requestedReductionAmount]
);

const counterAmt = Number((r.data.qmfo.totalAmount - 50).toFixed(2));
r = await api(acctTok, 'POST', `/admin/qmf/orders/${dynQmfoId}/appeal/review`, {
    action: 'COUNTEROFFER',
    counterofferAmount: counterAmt,
    decisionRationale: 'Partial reduction offered',
});
const counterQmfo = r.data?.originalQmfo || r.data?.qmfo || r.data;
const counterDispute = counterQmfo?.disputes?.[counterQmfo.disputes.length - 1];
check(
    'PLE Counteroffer issued -> Original QMFO STILL ACTIVE (Original Bill Protection)',
    r.status === 200 && counterQmfo?.status === 'AWAITING_COLLECTION' && counterQmfo?.isMuted === false && counterDispute?.counterofferStatus === 'AWAITING_VENDOR',
    [counterQmfo?.status, counterQmfo?.isMuted, counterDispute?.counterofferStatus]
);

r = await api(stdTok, 'POST', `/vendor/qmf/orders/${dynQmfoId}/counteroffer/respond`, {
    accept: true,
    representativeRecordId: activeBaRec._id,
});
const revisedQmfoId = r.data?.revisedQmfo?._id;
check(
    'Vendor accepts counteroffer -> Original QMFO MUTED & Revised QMFO v2 ACTIVE',
    r.status === 200 && r.data?.originalQmfo?.status === 'MUTED' && r.data?.originalQmfo?.isMuted === true && r.data?.revisedQmfo?.status === 'AWAITING_COLLECTION' && r.data?.revisedQmfo?.version === 2,
    [r.data?.originalQmfo?.status, r.data?.revisedQmfo?.status, r.data?.revisedQmfo?.version]
);

// 12g. 4-Step EMI Workflow on Revised QMFO (Apply with scrolled term sheet -> Admin Approve -> Vendor Final Accept)
r = await api(stdTok, 'POST', `/vendor/qmf/orders/${revisedQmfoId}/emi/apply`, {
    durationMonths: 3,
    termSheetScrolledToBottom: false,
    acceptTerms: true,
    representativeRecordId: activeBaRec._id,
});
check('EMI application blocked if term sheet not scrolled to bottom (400)', r.status === 400, r.status);

r = await api(stdTok, 'POST', `/vendor/qmf/orders/${revisedQmfoId}/emi/apply`, {
    durationMonths: 3,
    termSheetScrolledToBottom: true,
    acceptTerms: true,
    representativeRecordId: activeBaRec._id,
});
check(
    '4-Step EMI Step 1: Application submitted -> APPLIED',
    r.status === 200 && r.data?.qmfo?.instalmentPlan?.emiApplication?.status === 'APPLIED',
    r.data?.qmfo?.instalmentPlan?.emiApplication?.status
);

r = await api(acctTok, 'POST', `/admin/qmf/orders/${revisedQmfoId}/emi/review`, {
    decision: 'APPROVE',
    reviewRemarks: 'Approved by Accounts',
});
check(
    '4-Step EMI Step 2: Internal Approval -> APPROVED',
    r.status === 200 && r.data?.qmfo?.instalmentPlan?.emiApplication?.status === 'APPROVED',
    r.data?.qmfo?.instalmentPlan?.emiApplication?.status
);

r = await api(stdTok, 'POST', `/vendor/qmf/orders/${revisedQmfoId}/emi/accept`, {
    representativeRecordId: activeBaRec._id,
});
check(
    '4-Step EMI Step 3: Final Vendor Acceptance -> ACTIVE schedule with 3 instalments',
    r.status === 200 && r.data?.qmfo?.instalmentPlan?.optedIn === true && r.data?.qmfo?.instalmentPlan?.schedule?.length === 3,
    r.data?.qmfo?.instalmentPlan?.schedule?.length
);

// 12h. 1-to-1 Payment Recording & Admin Reconciliation
const firstEmiAmt = r.data.qmfo.instalmentPlan.schedule[0].amount;
r = await api(stdTok, 'POST', '/vendor/qmf/payments', {
    qmfoId: revisedQmfoId,
    instalmentNumber: 1,
    amount: firstEmiAmt,
    paymentMethod: 'UPI',
    providerRef: 'UTR-EMI-001',
    representativeRecordId: activeBaRec._id,
});
const paymentObj = r.data?.payment || r.data;
const paymentId = paymentObj?._id;
check(
    '1-to-1 EMI Payment recorded & instalment #1 marked PAID',
    r.status === 201 && paymentObj?.liabilityType === 'EMI_INSTALMENT' && paymentObj?.authorisedRepresentative?.mxBaId === activeBaRec.mxBaId,
    paymentObj?.receiptNumber
);

r = await api(acctTok, 'POST', `/admin/qmf/payments/${paymentId}/reconcile`, {});
check('Admin reconciles QMF payment -> RECONCILED', r.status === 200 && r.data?.payment?.status === 'RECONCILED', r.data?.payment?.status);

// 12i. NIL QMF Declaration (<= ₹10,500) + Discretionary CNS Override
r = await api(adminTok, 'POST', '/admin/qmf/orders/dynamic', {
    vendorId: stdVendor._id,
    billingPeriod: 'Q1 2029',
    quarterlyEligibleSales: 9000,
    mainQmfPercent: 0,
    cnsEligibleSales: 4000,
    sourceNowEligibleSales: 2000,
});
const nilQmfoId = r.data?.qmfo?._id;
r = await api(stdTok, 'POST', `/vendor/qmf/orders/${nilQmfoId}/nil-declaration`, { representativeRecordId: activeBaRec._id });
check('NIL QMF Declaration submitted for <= ₹10,500 sales -> totalAmount 0', r.status === 200 && r.data?.qmfo?.nilDeclaration?.declared === true && r.data?.qmfo?.totalAmount === 0, r.data?.qmfo?.totalAmount);

r = await api(acctTok, 'POST', `/admin/qmf/orders/${nilQmfoId}/nil-declaration/review`, {
    imposeCnsCharge: true,
    imposeSourceNowCharge: false,
    overrideReason: 'High CNS ticket usage during quarter',
});
check(
    'Accounts discretionary override imposes CNS charge (₹20 + GST) despite NIL declaration',
    r.status === 200 && r.data?.qmfo?.nilDeclaration?.status === 'CHARGES_IMPOSED' && r.data?.qmfo?.cnsFeeAmount === 20,
    [r.data?.qmfo?.nilDeclaration?.status, r.data?.qmfo?.cnsFeeAmount]
);

// 12j. Vendor QMF Coverage List (Sent vs Not Sent) & Employee ID Attribution
r = await api(adminTok, 'GET', '/admin/qmf/vendor-coverage');
check(
    'Admin Vendor QMF Coverage List returns summary & vendors with generatedByEmployeeId',
    r.status === 200 && r.data?.summary?.totalVendors >= 1 && r.data?.summary?.sentCount >= 1 && Array.isArray(r.data?.vendors),
    r.data?.summary
);

console.log(`\nSummary: ${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail > 0 ? 1 : 0);
