// Usage (from /backend): node tests/internalPurchaseE2E.mjs
// Procurement Requirements §13 (Phase 5): Internal Purchase Requests → Internal POs.
//  - Test 11: employee request → admin review → authorised signatory approves → PO generated → issued → closed
//  - Test 12: admin-initiated request; no self-approval; signatory ≠ reviewer; signatory limit enforced
//  - visibility (employees see only their own), duplicate submit, concurrent approvals, cancel rules,
//    signatory authority managed by a super admin only, audit trail kept.
// In-memory MongoDB (replica set), real Express app.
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
process.env.MONGO_URI = mem.getUri('ple_internal_po');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api/admin/internal-purchases`;

const M = {};
for (const n of ['Admin', 'Vendor', 'Notification', 'InternalPurchaseRequest']) M[n] = (await imp(`models/${n}.model.js`)).default;
await M.InternalPurchaseRequest.init();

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
const mkAdmin = (name, role, extra = {}) => ins(M.Admin, { name, email: `${name.split(' ')[0].toLowerCase()}@example.com`, password: pw, role, isActive: true, status: 'active', department: 'Operations', designation: role === 'account_team' ? 'Executive' : 'Manager', ...extra });
const EMP = await mkAdmin('Esha Employee', 'account_team', { identityId: 'PLE-EMP-001' });
const EMP2 = await mkAdmin('Eli Employee', 'account_team');
const ADMIN_A = await mkAdmin('Arun Admin', 'admin');
const ADMIN_B = await mkAdmin('Bina Admin', 'admin');
const SUPER = await mkAdmin('Sara Super', 'superadmin');
const SIGNER = await mkAdmin('Sid Signatory', 'admin');         // made a signatory by the super admin below
const SMALL_SIGNER = await mkAdmin('Tara Limited', 'account_team'); // signatory with a ₹50,000 limit
const INACTIVE = await mkAdmin('Ivan Inactive', 'admin', { isActive: false, status: 'inactive' });
const VENDOR = await ins(M.Vendor, { name: 'Volt Owner', storeName: 'Volt Supplies', email: 'volt@example.com', password: pw, status: 'approved', isVerified: true, phone: '9800000000', gstNumber: '27ABCDE1234F1Z5' });
const PENDING_VENDOR = await ins(M.Vendor, { name: 'New Owner', storeName: 'New Shop', email: 'new@example.com', password: pw, status: 'pending', phone: '9800000001' });

const tok = (id, role) => signAccessToken({ id: String(id), role });
const T = {
    emp: tok(EMP, 'account_team'), emp2: tok(EMP2, 'account_team'),
    a: tok(ADMIN_A, 'admin'), b: tok(ADMIN_B, 'admin'), sup: tok(SUPER, 'superadmin'),
    signer: tok(SIGNER, 'admin'), small: tok(SMALL_SIGNER, 'account_team'), inactive: tok(INACTIVE, 'admin'),
};
const items = [
    { description: 'Laptop (i5, 16 GB)', quantity: 2, unit: 'units', unitPrice: 50000, gstRate: 18 },
    { description: 'Laptop bag', quantity: 2, unit: 'units', unitPrice: 1500, gstRate: 12 },
];
const base = { items, justification: 'Two new hires in the operations team need laptops.', department: 'Operations', costCentre: 'OPS-01', requiredBy: new Date(Date.now() + 7 * 86400000).toISOString(), paymentTerms: '30 days after delivery' };

// ── 0. signatory authority: super admin only
console.log('\n— Signatory authority');
{
    const byAdmin = await api(T.a, 'PUT', `/signatories/${SIGNER}`, { enabled: true });
    check('An admin cannot grant signatory authority', byAdmin.status === 403, byAdmin.body?.message);
    const byEmp = await api(T.emp, 'GET', '/signatories');
    check('An account team member cannot list signatories', byEmp.status === 403, byEmp.status);
    const g1 = await api(T.sup, 'PUT', `/signatories/${SIGNER}`, { enabled: true, approvalLimit: '' });
    check('Super admin grants unlimited authority', g1.status === 200 && g1.data.internalPoSignatory.enabled === true && g1.data.internalPoSignatory.approvalLimit === null, g1.data?.internalPoSignatory);
    const g2 = await api(T.sup, 'PUT', `/signatories/${SMALL_SIGNER}`, { enabled: true, approvalLimit: 50000 });
    check('Super admin grants a ₹50,000 limit', g2.status === 200 && g2.data.internalPoSignatory.approvalLimit === 50000, g2.data?.internalPoSignatory);
    const bad = await api(T.sup, 'PUT', `/signatories/${ADMIN_B}`, { enabled: true, approvalLimit: -5 });
    check('Negative limit refused', bad.status === 400, bad.body?.message);
    const inact = await api(T.sup, 'PUT', `/signatories/${INACTIVE}`, { enabled: true });
    check('Inactive account cannot be a signatory', inact.status === 400, inact.body?.message);
    const list = await api(T.sup, 'GET', '/signatories');
    check('Signatory list shows the two signatories first', list.status === 200 && list.data.filter((x) => x.internalPoSignatory?.enabled).length === 2, list.data?.length);
    const me = await api(T.signer, 'GET', '/me');
    check('/me reports signatory status', me.data?.signatory?.enabled === true && me.data.isAdmin === true, me.data);
}

// ── Test 11: employee → admin review → signatory → PO → issued → closed
console.log('\n— Test 11: employee purchase request to issued PO');
let R1;
{
    const noJust = await api(T.emp, 'POST', '', { ...base, justification: ' ', supplier: { name: 'X' } });
    check('Justification required', noJust.status === 400, noJust.body?.message);
    const noItems = await api(T.emp, 'POST', '', { ...base, items: [], supplier: { name: 'X' } });
    check('At least one item required', noItems.status === 400, noItems.body?.message);
    const badGst = await api(T.emp, 'POST', '', { ...base, items: [{ description: 'x', quantity: 1, unitPrice: 1, gstRate: 7 }], supplier: { name: 'X' } });
    check('Invalid GST rate refused', badGst.status === 400, badGst.body?.message);
    const pendV = await api(T.emp, 'POST', '', { ...base, supplier: { vendorId: String(PENDING_VENDOR) } });
    check('Unapproved PLE vendor refused as supplier', pendV.status === 400, pendV.body?.message);

    const body = { ...base, supplier: { vendorId: String(VENDOR) }, submissionKey: 'emp-k1' };
    const [c1, c2] = await Promise.all([api(T.emp, 'POST', '', body), api(T.emp, 'POST', '', body)]);
    const count = await M.InternalPurchaseRequest.countDocuments({ 'requester.adminId': EMP });
    check('Double submit creates one request', count === 1 && [c1.status, c2.status].sort().join() === '200,201', [c1.status, c2.status, count]);
    R1 = (c1.status === 201 ? c1 : c2).data;
    check('Employee request: origin, number, supplier from vendor, estimate', R1.origin === 'EMPLOYEE' && /^IPR-\d{8}-[A-Z0-9]{4}$/.test(R1.requestNumber) && R1.supplier.name === 'Volt Supplies' && R1.supplier.email === 'volt@example.com' && R1.estimate.total === 121360 && R1.status === 'Pending Admin Review', [R1.requestNumber, R1.estimate]);
    check('Requester identity recorded (employee ID, department)', R1.requester.employeeId === 'PLE-EMP-001' && R1.requester.department === 'Operations', R1.requester);
    const nA = await M.Notification.countDocuments({ recipientId: { $in: [ADMIN_A, ADMIN_B, SUPER] } });
    check('Admins notified of the new request', nA >= 3, nA);

    const other = await api(T.emp2, 'GET', `/${R1._id}`);
    check('Another employee cannot open it', other.status === 404, other.status);
    const otherList = await api(T.emp2, 'GET', '');
    check("Another employee's list does not show it", otherList.data.total === 0, otherList.data.total);
    const own = await api(T.emp, 'GET', `/${R1._id}`);
    check('Requester sees it; cannot review it', own.status === 200 && own.data.permissions.review === false && own.data.permissions.cancel === true, own.data?.permissions);

    const empReview = await api(T.emp2, 'POST', `/${R1._id}/review`, { decision: 'APPROVED' });
    check('An account team member cannot do the admin review', empReview.status === 404 || empReview.status === 403, empReview.status);
    const earlySign = await api(T.signer, 'POST', `/${R1._id}/sign`, { decision: 'APPROVED' });
    check('Signatory cannot sign before admin review', earlySign.status === 409, earlySign.body?.message);
    const noReason = await api(T.a, 'POST', `/${R1._id}/review`, { decision: 'REJECTED' });
    check('Rejection needs a reason', noReason.status === 400, noReason.body?.message);

    const [r1, r2] = await Promise.all([
        api(T.a, 'POST', `/${R1._id}/review`, { decision: 'APPROVED', note: 'Budget available' }),
        api(T.b, 'POST', `/${R1._id}/review`, { decision: 'APPROVED', note: 'ok' }),
    ]);
    const after = await M.InternalPurchaseRequest.findById(R1._id).lean();
    check('Two admins approving at once: exactly one review recorded', [r1.status, r2.status].filter((s) => s === 200).length === 1 && after.approvals.length === 1 && after.status === 'Pending Signatory', [r1.status, r2.status, after.approvals.length]);
    const reviewerId = String(after.approvals[0].by.adminId);
    const reviewerTok = reviewerId === String(ADMIN_A) ? T.a : T.b;

    const notSig = await api(T.sup, 'POST', `/${R1._id}/sign`, { decision: 'APPROVED' });
    check('A super admin who is not a signatory cannot sign', notSig.status === 403, notSig.body?.message);
    const small = await api(T.small, 'POST', `/${R1._id}/sign`, { decision: 'APPROVED' });
    check('Signatory limit enforced (₹1,21,360 > ₹50,000)', small.status === 403 && /limit/.test(small.body?.message), small.body?.message);
    const view = await api(T.small, 'GET', `/${R1._id}`);
    check('Limited signatory sees why they cannot sign', view.data.permissions.sign === false && view.data.permissions.signBlockedReasons.some((x) => /limit/.test(x)), view.data?.permissions?.signBlockedReasons);
    const sigQueue = await api(T.signer, 'GET', '?view=sign');
    check('Request appears in the signatory queue', sigQueue.data.items.some((x) => x._id === R1._id), sigQueue.data.total);

    const finalItems = [{ ...items[0], unitPrice: 48000 }, items[1]];
    const signed = await api(T.signer, 'POST', `/${R1._id}/sign`, { decision: 'APPROVED', items: finalItems, paymentTerms: '45 days', deliveryAddress: 'PLE Office, Pune', note: 'Negotiated price' });
    check('Signatory approves final pricing and generates the PO', signed.status === 200 && signed.data.status === 'PO Generated' && /^PLE-IPO-\d{8}-[A-Z0-9]{4}$/.test(signed.data.po.poNumber) && signed.data.po.total === 116640 && signed.data.po.paymentTerms === '45 days' && signed.data.po.signatory.name === 'Sid Signatory', signed.data?.po && [signed.data.po.poNumber, signed.data.po.total]);
    check('Original estimate kept alongside the PO', signed.data.estimate.total === 121360 && signed.data.approvals.length === 2 && signed.data.approvals[1].authorityLimit === null, signed.data?.estimate);
    const again = await api(T.signer, 'POST', `/${R1._id}/sign`, { decision: 'APPROVED' });
    check('PO cannot be generated twice', again.status === 409, again.body?.message);

    const empIssue = await api(T.emp, 'POST', `/${R1._id}/issue`, {});
    check('Requester cannot issue their own PO', empIssue.status === 403, empIssue.body?.message);
    const issued = await api(reviewerTok, 'POST', `/${R1._id}/issue`, {});
    check('Admin issues the PO; supplier email attempted and status recorded', issued.status === 200 && issued.data.status === 'Issued to Supplier' && ['sent', 'failed'].includes(issued.data.po.supplierEmailStatus) && issued.data.po.issuedToSupplierAt, issued.data?.po?.supplierEmailStatus);
    const cancelIssued = await api(T.a, 'POST', `/${R1._id}/cancel`, { reason: 'x' });
    check('Issued PO cannot be cancelled', cancelIssued.status === 409, cancelIssued.body?.message);
    const closed = await api(T.signer, 'POST', `/${R1._id}/close`, { note: 'Delivered and invoiced' });
    check('PO closed', closed.status === 200 && closed.data.status === 'Closed', closed.data?.status);
    const actions = closed.data.auditLog.map((x) => x.action);
    check('Audit trail covers every step', ['SUBMITTED', 'ADMIN_APPROVED', 'PO_GENERATED', 'ISSUED_TO_SUPPLIER', 'CLOSED'].every((a) => actions.includes(a)), actions);
    const nEmp = await M.Notification.countDocuments({ recipientId: EMP });
    check('Requester notified at each step (approved, PO, issued)', nEmp >= 3, nEmp);
}

// ── Test 12: admin-initiated request
console.log('\n— Test 12: admin-initiated purchase request');
{
    const c = await api(T.signer, 'POST', '', { ...base, items: [{ description: 'Office chairs', quantity: 10, unitPrice: 4000, gstRate: 18 }], supplier: { name: 'Comfort Furniture', email: 'sales@comfort.example.com', gstin: '27aaaaa0000a1z5' } });
    const R2 = c.data;
    check('Admin request: origin ADMIN, external supplier', c.status === 201 && R2.origin === 'ADMIN' && R2.supplier.name === 'Comfort Furniture' && R2.supplier.gstin === '27AAAAA0000A1Z5' && R2.estimate.total === 47200, [R2?.origin, R2?.estimate]);
    const selfReview = await api(T.signer, 'POST', `/${R2._id}/review`, { decision: 'APPROVED' });
    check('Admin cannot review their own request', selfReview.status === 403 && /own/.test(selfReview.body?.message), selfReview.body?.message);
    const ownView = await api(T.signer, 'GET', `/${R2._id}`);
    check('Own request explains why review is blocked', ownView.data.permissions.review === false && /own/.test(ownView.data.permissions.reviewBlockedReason), ownView.data?.permissions?.reviewBlockedReason);
    const rq = await api(T.signer, 'GET', '?view=review');
    check('Own request is not in their review queue', !rq.data.items.some((x) => x._id === R2._id), rq.data.total);

    await api(T.sup, 'PUT', `/signatories/${ADMIN_B}`, { enabled: true, approvalLimit: 1000000 });
    const rev = await api(T.b, 'POST', `/${R2._id}/review`, { decision: 'APPROVED' });
    check('Another admin reviews it', rev.status === 200 && rev.data.status === 'Pending Signatory', rev.data?.status);
    const selfSign = await api(T.signer, 'POST', `/${R2._id}/sign`, { decision: 'APPROVED' });
    check('Requester (a signatory) cannot sign their own request', selfSign.status === 403 && /own/.test(selfSign.body?.message), selfSign.body?.message);
    const reviewerSign = await api(T.b, 'POST', `/${R2._id}/sign`, { decision: 'APPROVED' });
    check('The admin reviewer (also a signatory) cannot sign the same request', reviewerSign.status === 403 && /reviewer/.test(reviewerSign.body?.message), reviewerSign.body?.message);
    const overLimit = await api(T.small, 'POST', `/${R2._id}/sign`, { decision: 'APPROVED', items: [{ description: 'Office chairs', quantity: 12, unitPrice: 4000, gstRate: 18 }] });
    check('Signatory cannot raise the final total above their limit', overLimit.status === 403 && /limit/.test(overLimit.body?.message), overLimit.body?.message);
    const ok = await api(T.small, 'POST', `/${R2._id}/sign`, { decision: 'APPROVED' });
    check('A different signatory within the limit signs it', ok.status === 200 && ok.data.status === 'PO Generated' && ok.data.approvals[1].authorityLimit === 50000, ok.data?.status);
    const issue = await api(T.a, 'POST', `/${R2._id}/issue`, {});
    check('Issued to an external supplier', issue.status === 200 && issue.data.status === 'Issued to Supplier', issue.data?.po?.supplierEmailStatus);
    const poNumbers = (await M.InternalPurchaseRequest.find({ 'po.poNumber': { $exists: true } }).lean()).map((x) => x.po.poNumber);
    check('PO numbers are unique', new Set(poNumbers).size === poNumbers.length && poNumbers.length === 2, poNumbers);
}

// ── rejection and cancellation
console.log('\n— Rejection and cancellation');
{
    const mk = async (tokn, key) => (await api(tokn, 'POST', '', { ...base, supplier: { name: 'Paper Co' }, submissionKey: key })).data;
    const r3 = await mk(T.emp, 'k3');
    const rej = await api(T.a, 'POST', `/${r3._id}/review`, { decision: 'REJECTED', note: 'Use existing stock' });
    check('Admin rejection with a reason', rej.status === 200 && rej.data.status === 'Rejected', rej.data?.status);
    const late = await api(T.signer, 'POST', `/${r3._id}/sign`, { decision: 'APPROVED' });
    check('Rejected request cannot be signed', late.status === 409, late.body?.message);

    const r4 = await mk(T.emp, 'k4');
    await api(T.a, 'POST', `/${r4._id}/review`, { decision: 'APPROVED' });
    const sRej = await api(T.signer, 'POST', `/${r4._id}/sign`, { decision: 'REJECTED', note: 'Over budget this quarter' });
    check('Signatory rejection', sRej.status === 200 && sRej.data.status === 'Rejected' && sRej.data.auditLog.some((x) => x.action === 'SIGNATORY_REJECTED'), sRej.data?.status);

    const r5 = await mk(T.emp, 'k5');
    const otherCancel = await api(T.emp2, 'POST', `/${r5._id}/cancel`, { reason: 'x' });
    check('Another employee cannot cancel it', otherCancel.status === 404, otherCancel.status);
    const noWhy = await api(T.emp, 'POST', `/${r5._id}/cancel`, {});
    check('Cancel needs a reason', noWhy.status === 400, noWhy.body?.message);
    const can = await api(T.emp, 'POST', `/${r5._id}/cancel`, { reason: 'No longer needed' });
    check('Requester cancels before approval', can.status === 200 && can.data.status === 'Cancelled', can.data?.status);

    const r6 = await mk(T.emp, 'k6');
    await api(T.a, 'POST', `/${r6._id}/review`, { decision: 'APPROVED' });
    await api(T.signer, 'POST', `/${r6._id}/sign`, { decision: 'APPROVED' });
    const empCancel = await api(T.emp, 'POST', `/${r6._id}/cancel`, { reason: 'x' });
    check('Requester cannot cancel once the PO is generated', empCancel.status === 403, empCancel.body?.message);
    const admCancel = await api(T.b, 'POST', `/${r6._id}/cancel`, { reason: 'Supplier unavailable' });
    check('Admin cancels a generated PO before issue (kept in history)', admCancel.status === 200 && admCancel.data.status === 'Cancelled' && admCancel.data.po.poNumber && admCancel.data.auditLog.some((x) => x.action === 'PO_CANCELLED'), admCancel.data?.status);
}

// ── access
console.log('\n— Access');
{
    const inactive = await api(T.inactive, 'GET', '');
    check('Inactive admin blocked', inactive.status === 403, inactive.status);
    const anon = await api(null, 'GET', '');
    check('No token: 401', anon.status === 401, anon.status);
    const vendor = await api(tok(VENDOR, 'vendor'), 'GET', '');
    check('Vendor token refused', vendor.status === 403, vendor.status);
    const empList = await api(T.emp, 'GET', '');
    check('Employee lists only their own requests', empList.data.items.every((x) => x.requester.adminId === String(EMP)) && empList.data.total === 5, empList.data.total);
    const all = await api(T.a, 'GET', '');
    check('Admin sees all requests', all.data.total === 6, all.data.total);
    const q = await api(T.a, 'GET', '?q=Comfort');
    check('Search by supplier', q.data.total === 1, q.data.total);
    const sup = await api(T.emp, 'GET', '/suppliers?q=volt');
    check('Supplier search lists approved vendors only', sup.status === 200 && sup.data.length === 1 && sup.data[0].storeName === 'Volt Supplies', sup.data?.length);
    const badId = await api(T.a, 'GET', '/not-an-id');
    check('Bad id: 404', badId.status === 404, badId.status);
    const revoke = await api(T.sup, 'PUT', `/signatories/${SMALL_SIGNER}`, { enabled: false });
    check('Super admin revokes authority', revoke.status === 200 && revoke.data.internalPoSignatory.enabled === false, revoke.data?.internalPoSignatory);
}

console.log(`\n${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
