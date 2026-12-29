// Usage (from /backend): node tests/accountDeletionFlowE2E.mjs
// B2C: 30-day restore window, then automatic erase. B2B and vendors: locked until the Admin approves.
// In-memory MongoDB only.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${BACKEND}/src/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_account_deletion');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
    RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'x',
    JWT_SECRET: 'test-access', JWT_REFRESH_SECRET: 'test-refresh',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const bcrypt = reqB('bcryptjs');
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
const svc = await imp('services/accountDeletion.service.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order', 'Invoice', 'Admin', 'Wallet', 'VendorWallet', 'Address', 'B2BCompany', 'AccountDeletionRequest', 'ReturnRequest']) {
    M[n] = (await imp(`models/${n}.model.js`)).default;
}

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const password = 'Secret123!';
const hash = bcrypt.hashSync(password, 4);
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const person = (name, email, extra = {}) => ins(M.User, { name, email, password: hash, role: 'customer', isActive: true, isVerified: true, phone: '9000000001', deletionStatus: 'NONE', isDeleted: false, ...extra });

const call = async (who, method, url, body) => {
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(who ? { Authorization: `Bearer ${signAccessToken({ id: String(who.id), role: who.role })}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
};
const ask = (who, base = '/user') => call(who, 'POST', `${base}/account-deletion-request`, { password, reason: 'Privacy concerns' });
const DAY = 86400000;
const inDays = (n) => new Date(Date.now() + n * DAY);

const admin = { id: await ins(M.Admin, { name: 'Boss', email: 'boss@example.com', password: hash, role: 'superadmin', isActive: true }), role: 'superadmin' };
const approve = (id, body = {}) => call(admin, 'POST', `/admin/account-deletion-requests/${id}/approve`, body);

console.log('\n── B2C ──');
const rahul = { id: await person('Rahul Sharma', 'rahul@example.com'), role: 'customer' };
await ins(M.Address, { userId: rahul.id, fullName: 'Rahul Sharma', address: '12 MG Road', city: 'Pune' });
const open = await ins(M.Order, { orderId: 'ORD-OPEN', userId: rahul.id, status: 'processing', total: 100 });
let r = await ask(rahul);
check('open order blocks the request', r.status === 409 && /1 order not yet delivered/.test(r.body.message), `${r.status} ${r.body.message}`);
await M.Order.deleteOne({ _id: open });
const w = await ins(M.Wallet, { userId: rahul.id, balance: 250 });
r = await ask(rahul);
check('wallet balance blocks the request', r.status === 409 && /250/.test(r.body.message), `${r.status} ${r.body.message}`);
await M.Wallet.deleteOne({ _id: w });
const delivered = await ins(M.Order, {
    orderId: 'ORD-5000', userId: rahul.id, status: 'delivered', paymentStatus: 'paid', paymentMethod: 'cod', total: 5000, subtotal: 5000,
    shippingAddress: { name: 'Rahul Sharma', email: 'rahul@example.com', phone: '9000000001', address: '12 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India' },
    items: [{ name: 'Speaker', price: 5000, quantity: 1 }],
});
r = await ask(rahul);
check('request accepted once nothing is open', r.status === 201, `${r.status} ${r.body.message}`);
let request = await M.AccountDeletionRequest.findOne({ requesterId: rahul.id });
const days = (request.scheduledFor - Date.now()) / DAY;
check('deletion is scheduled 30 days out', days > 29.9 && days < 30.1, days.toFixed(2));
r = await call(rahul, 'GET', '/user/account-deletion-request/status');
check('status returns the deletion date', Boolean(r.body.data?.request?.scheduledFor), r.body.data?.request?.scheduledFor);
r = await approve(request._id);
check('Admin cannot approve a scheduled B2C request early', r.status === 400 && /deletes itself/.test(r.body.message), `${r.status} ${r.body.message}`);
r = await call(rahul, 'POST', '/user/rfq', {});
check('cannot start an RFQ while leaving', r.status === 409, `${r.status} ${r.body.message}`);
check('job does nothing on day 29', (await svc.runDueDeletions(inDays(29))) === 0, 0);
r = await call(rahul, 'POST', '/user/account-deletion-request/cancel');
check('restore inside 30 days, no reason needed', r.status === 200, `${r.status} ${r.body.message}`);
check('account is normal again', (await M.User.findById(rahul.id)).deletionStatus === 'NONE', 'NONE');
check('a restored account is not deleted on day 31', (await svc.runDueDeletions(inDays(31))) === 0, 0);

r = await ask(rahul);
check('can request again after restoring', r.status === 201, r.status);
request = await M.AccountDeletionRequest.findOne({ requesterId: rahul.id, status: 'PENDING' });
check('no invoice exists yet for the old order', !(await M.Invoice.exists({ orderId: delivered })), true);
check('job deletes the account on day 31', (await svc.runDueDeletions(inDays(31))) === 1, 1);
let u = await M.User.findById(rahul.id).lean();
check('name erased', u.name === 'Deleted User', u.name);
check('email erased', u.email === `deleted-${rahul.id}@deleted.invalid`, u.email);
check('phone erased', !u.phone, u.phone ?? 'none');
check('addresses erased', (await M.Address.countDocuments({ userId: rahul.id })) === 0, 0);
check('order kept', Boolean(await M.Order.exists({ _id: delivered })), true);
const invoice = await M.Invoice.findOne({ orderId: delivered }).lean();
check('invoice kept, with the real name on it', invoice?.customer?.name === 'Rahul Sharma', invoice?.customer);
r = await call(null, 'POST', '/user/auth/login', { email: 'rahul@example.com', password });
check('old login no longer works', r.status === 401, `${r.status} ${r.body.message}`);
check('the same email is free to register again', !(await M.User.exists({ email: 'rahul@example.com' })), true);
request = await M.AccountDeletionRequest.findById(request._id);
check('request is closed and scrubbed', request.status === 'APPROVED' && !request.requesterInfo.email, request.requesterInfo);
check('job is idempotent', (await svc.runDueDeletions(inDays(32))) === 0, 0);

const late = { id: await person('Late Refund', 'late@example.com'), role: 'customer' };
await ask(late);
await ins(M.Wallet, { userId: late.id, balance: 99 });
await svc.runDueDeletions(inDays(31));
request = await M.AccountDeletionRequest.findOne({ requesterId: late.id });
check('money arriving during the 30 days hands the request to the Admin', request.status === 'PENDING' && !request.scheduledFor && /99/.test(request.adminRemarks), request.adminRemarks);
check('…and nothing was erased', (await M.User.findById(late.id)).name === 'Late Refund', 'Late Refund');

const expired = { id: await person('Too Late', 'toolate@example.com'), role: 'customer' };
await ask(expired);
await M.AccountDeletionRequest.updateOne({ requesterId: expired.id }, { scheduledFor: inDays(-1) });
r = await call(expired, 'POST', '/user/account-deletion-request/cancel');
check('cannot restore after the 30 days', r.status === 410, `${r.status} ${r.body.message}`);

const old = { id: await person('Old Request', 'old@example.com', { deletionStatus: 'PENDING' }), role: 'customer' };
await ins(M.AccountDeletionRequest, { requesterId: old.id, requesterModel: 'User', role: 'customer', reason: 'x', status: 'PENDING' });
await svc.runDueDeletions(inDays(365));
check('a request made before this feature is never auto-deleted', (await M.User.findById(old.id)).name === 'Old Request', 'Old Request');

console.log('\n── Seller / public visibility ──');
const sellerId = await ins(M.Vendor, { name: 'Seller', storeName: 'ABC Traders', email: 'abc@example.com', password: hash, status: 'approved', isVerified: true, deletionStatus: 'NONE', phone: '9000000009', bankDetails: { accountNumber: '123456789' } });
const seller = { id: sellerId, role: 'vendor' };
const stay = await person('Stays Here', 'stay@example.com');
const goes = await person('Goes Away', 'goes@example.com', { deletionStatus: 'PENDING' });
for (const [i, id] of [stay, goes].entries()) {
    await ins(M.Order, { orderId: `ORD-V${i}`, userId: id, status: 'delivered', shippingAddress: { name: i ? 'Goes Away' : 'Stays Here' }, vendorItems: [{ vendorId: sellerId, status: 'delivered', subtotal: 10 }] });
}
r = await call(seller, 'GET', '/vendor/customers');
const names = (r.body.data?.customers || []).map((c) => c.name);
check('seller no longer sees the leaving customer', names.includes('Stays Here') && !names.includes('Goes Away'), names);
const productId = await ins(M.Product, { name: 'Lamp', slug: 'lamp', vendorId: sellerId, isActive: true });
const Review = (await imp('models/Review.model.js')).default;
await ins(Review, { productId, userId: goes, rating: 5, comment: 'ok', isApproved: true });
r = await call(null, 'GET', `/user/reviews/product/${productId}`);
check('public review hides the leaving customer’s name', r.body.data?.reviews?.[0]?.userId?.name === 'PLE Customer', r.body.data?.reviews?.[0]?.userId);

console.log('\n── B2B company ──');
const companyId = await ins(M.B2BCompany, { companyName: 'Acme Pvt Ltd', status: 'Active' });
const owner = { id: await person('Asha Owner', 'owner@acme.com', { role: 'b2bAdmin', companyId }), role: 'b2bAdmin' };
const emp = { id: await person('Emp One', 'emp@acme.com', { role: 'b2bEmployee', companyId }), role: 'b2bEmployee' };
const empOrder = await ins(M.Order, { orderId: 'ORD-B2B', userId: emp.id, companyId, status: 'shipped', total: 50000 });
r = await ask(owner);
check('company can request deletion even with open orders', r.status === 201, `${r.status} ${r.body.message}`);
request = await M.AccountDeletionRequest.findOne({ requesterId: owner.id });
check('no 30-day timer for B2B', request.scheduledFor === null, request.scheduledFor);
await svc.runDueDeletions(inDays(365));
check('never auto-deleted, even a year later', (await M.User.findById(owner.id)).name === 'Asha Owner', 'Asha Owner');
for (const [label, who, url] of [
    ['owner: new RFQ', owner, '/b2b-user/admin/rfq'],
    ['owner: new company PO', owner, '/b2b-user/admin/company-pos'],
    ['owner: new employee', owner, '/b2b-user/admin/employees'],
    ['owner: place order', owner, '/user/orders'],
    ['owner: wallet top-up', owner, '/wallet/recharge'],
    ['employee: place order', emp, '/user/orders'],
    ['employee: PO request', emp, '/b2b-user/employee/po-requests'],
    ['employee: Source Now', emp, '/user/product-requests'],
    ['employee: vendor chat', emp, '/user/chat/vendor/initiate'],
]) {
    r = await call(who, 'POST', url, {});
    check(`${label} is locked`, r.status === 409 && /delet/i.test(r.body.message), `${r.status} ${r.body.message}`);
}
r = await call(owner, 'GET', '/user/orders');
check('owner can still see orders', r.status === 200, r.status);
r = await call(emp, 'GET', '/user/account-deletion-request/status');
check('employee is told the company is locked', r.body.data?.companyLocked === true, r.body.data?.companyLocked);

r = await call(owner, 'POST', '/user/account-deletion-request/cancel');
check('withdrawing needs a reason', r.status === 400 && /why/.test(r.body.message), `${r.status} ${r.body.message}`);
r = await call(owner, 'POST', '/user/account-deletion-request/cancel', { reason: 'We won a new contract' });
check('withdrawing with a reason works', r.status === 200, r.status);
check('reason is stored for the Admin', (await M.AccountDeletionRequest.findById(request._id)).withdrawReason === 'We won a new contract', 'stored');
r = await call(emp, 'POST', '/b2b-user/employee/po-requests', {});
check('employee is unlocked after the withdrawal', !(r.status === 409 && /delet/i.test(r.body.message || '')), `${r.status} ${r.body.message}`);

r = await ask(owner);
request = await M.AccountDeletionRequest.findOne({ requesterId: owner.id, status: 'PENDING' });
r = await call(admin, 'GET', '/admin/account-deletion-requests?status=pending&limit=50');
let row = r.body.data?.requests?.find((x) => String(x._id) === String(request._id));
check('Admin sees the due-diligence checklist', row?.blockers?.includes('1 order not yet delivered or cancelled'), row?.blockers);
r = await approve(request._id);
check('approval refused while an order is open', r.status === 409 && /Due diligence/.test(r.body.message), `${r.status} ${r.body.message}`);
await M.Order.updateOne({ _id: empOrder }, { status: 'delivered' });
r = await approve(request._id);
check('approval works once everything is settled', r.status === 200, `${r.status} ${r.body.message}`);
check('company is closed', (await M.B2BCompany.findById(companyId)).status === 'Inactive', 'Inactive');
check('company name is kept', (await M.B2BCompany.findById(companyId)).companyName === 'Acme Pvt Ltd', 'Acme Pvt Ltd');
check('owner’s details erased', (await M.User.findById(owner.id)).name === 'Deleted User', 'Deleted User');
check('employee logins erased', (await M.User.findById(emp.id)).isDeleted === true, true);
check('company order kept', Boolean(await M.Order.exists({ _id: empOrder })), true);
// Tokens issued before the approval must stop working on the business dashboard too.
for (const [label, who, method, path] of [
    ['owner: view employees', owner, 'GET', '/b2b-user/admin/employees'],
    ['owner: add an employee', owner, 'POST', '/b2b-user/admin/employees'],
    ['owner: view RFQs', owner, 'GET', '/b2b-user/admin/rfq'],
    ['employee: view PO requests', emp, 'GET', '/b2b-user/employee/po-requests'],
]) {
    r = await call(who, method, path, method === 'POST' ? {} : undefined);
    check(`${label} is refused with the old token`, r.status === 403 && /permanently closed/.test(r.body.message), `${r.status} ${r.body.message}`);
}

console.log('\n── Vendor ──');
r = await ask(seller, '/vendor');
check('vendor can request deletion', r.status === 201, `${r.status} ${r.body.message}`);
request = await M.AccountDeletionRequest.findOne({ requesterId: sellerId });
for (const [label, method, url] of [['new product', 'POST', '/vendor/products'], ['quote an RFQ', 'POST', `/vendor/rfq/${productId}/quote`], ['accept a Source Now window', 'POST', '/vendor/product-requests/PR-1/accept-window']]) {
    r = await call(seller, method, url, {});
    check(`vendor: ${label} is locked`, r.status === 409 && /delete your store/.test(r.body.message), `${r.status} ${r.body.message}`);
}
r = await call(seller, 'PATCH', `/vendor/orders/${productId}/status`, { status: 'shipped' });
check('vendor can still work on existing orders', !(r.status === 409 && /delete your store/.test(r.body.message || '')), `${r.status} ${r.body.message}`);
const buyer = { id: stay, role: 'customer' };
r = await call(buyer, 'POST', '/user/orders', { items: [{ productId: String(productId), quantity: 1 }] });
check('customers cannot place new orders with a closing seller', r.status === 409 && /closing their store/.test(r.body.message), `${r.status} ${r.body.message}`);
const vw = await ins(M.VendorWallet, { vendorId: sellerId, available: 50000 });
r = await approve(request._id);
check('approval refused while the vendor is owed money', r.status === 409 && /50,000/.test(r.body.message), `${r.status} ${r.body.message}`);
r = await call(seller, 'POST', '/vendor/account-deletion-request/cancel');
check('vendor withdrawal needs a reason', r.status === 400, `${r.status} ${r.body.message}`);
r = await approve(request._id, { overrideChecks: true, adminRemarks: 'Settled by bank transfer' });
check('Admin can override the checklist deliberately', r.status === 200, `${r.status} ${r.body.message}`);
let v = await M.Vendor.findById(sellerId).lean();
check('vendor email and phone erased', v.email === `deleted-${sellerId}@deleted.invalid` && !v.phone, v.email);
check('vendor bank details erased', !v.bankDetails?.accountNumber, v.bankDetails);
check('store name kept for invoices', v.storeName === 'ABC Traders', v.storeName);
check('store is closed', v.status === 'deleted', v.status);
check('products are unpublished', (await M.Product.findById(productId)).isActive === false, false);
check('payout record kept', Boolean(await M.VendorWallet.exists({ _id: vw })), true);

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
