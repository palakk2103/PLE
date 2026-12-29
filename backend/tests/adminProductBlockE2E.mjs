// Usage (from /backend): node tests/adminProductBlockE2E.mjs
// Admin blocks a vendor's product with a reason: it disappears for customers, cannot be bought or
// quoted, the vendor sees the reason and cannot undo it; unblocking restores it. In-memory DB only.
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
process.env.MONGO_URI = mem.getUri('ple_block');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
const { __setRazorpayClientForTests } = await imp('services/razorpay.service.js');
let gatewayOrders = 0;
__setRazorpayClientForTests({ orders: { create: async (o) => ({ id: `order_test_${++gatewayOrders}`, amount: o.amount, currency: 'INR' }) } });
for (const n of ['User', 'Admin', 'Vendor', 'Product', 'Category', 'Order', 'Notification', 'Wishlist', 'ProductRequest', 'B2BCompany']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data, msg: `${res.status} ${json?.message}` };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const ADMIN = await ins(M.Admin, { name: 'Boss', email: 'boss@e2e.test', password: pw, role: 'superadmin', isActive: true, status: 'active' });
const CUST = await ins(M.User, { name: 'Buyer', email: 'buyer@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000000' });
const V = await ins(M.Vendor, { name: 'Vee', storeName: 'Vee Store', email: 'vee@e2e.test', password: pw, status: 'approved', isVerified: true, isActive: true, state: 'Karnataka', defaultGstRate: 18, shippingEnabled: false });
const CAT = await ins(M.Category, { name: 'Laptops', slug: 'laptops', isActive: true, status: 'approved' });
const mk = (name, extra = {}) => ins(M.Product, { name, slug: name.toLowerCase().replace(/\s/g, '-'), price: 1000, stockQuantity: 50, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', categoryId: CAT, vendorId: V, listingType: 'vendor_direct', salesChannel: 'B2C', gstMode: 'custom', gstRate: 18, flashSale: true, isNewArrival: true, ...extra });
const P = await mk('Zephyr Laptop');
const OTHER = await mk('Control Laptop');
const SRC_P = await mk('Source Laptop', { isSourceProduct: true, listingType: 'managed_source' });
const LISTING = await mk('PLE Listing Laptop', { listingType: 'admin_managed_listing', sourceProductId: SRC_P });

const TA = signAccessToken({ id: String(ADMIN), role: 'superadmin' });
const TV = signAccessToken({ id: String(V), role: 'vendor' });
const TC = signAccessToken({ id: String(CUST), role: 'customer', name: 'Buyer', email: 'buyer@example.com' });

const listed = async (p, id = P) => {
    const r = await api(null, 'GET', p);
    const arr = Array.isArray(r.data) ? r.data : r.data?.products || [];
    return arr.some((x) => String(x._id || x.id) === String(id));
};
const buy = () => api(TC, 'POST', '/user/orders', {
    items: [{ productId: String(P), quantity: 1 }], paymentMethod: 'cod',
    shippingAddress: { name: 'Buyer', email: 'buyer@example.com', phone: '9000000000', address: '1 Test Street', city: 'Bengaluru', state: 'Karnataka', zipCode: '560001', country: 'India' },
});
const PUBLIC = ['/products', '/products?search=Zephyr', `/products?vendor=${V}`, '/products/flash-sale', '/products/new-arrivals', '/products/popular'];
const reason = 'Specifications are wrong: RAM is 8GB but the listing says 16GB.';

console.log('\n── Before the block');
for (const p of PUBLIC) check(`visible in ${p}`, await listed(p), 'listed');
check('detail opens', (await api(null, 'GET', `/products/${P}`)).status === 200, 'ok');
check('wishlist add works', (await api(TC, 'POST', '/user/wishlist', { productId: String(P) })).status === 201, 'ok');
let r = await buy();
check('customer can order it', r.status < 300, r.msg);

console.log('\n── Who may block, and validation');
r = await api(null, 'PATCH', `/admin/products/${P}/block`, { reason });
check('anonymous cannot block', r.status === 401, r.msg);
r = await api(TV, 'PATCH', `/admin/products/${P}/block`, { reason });
check('vendor cannot block', r.status === 403, r.msg);
r = await api(TC, 'PATCH', `/admin/products/${P}/block`, { reason });
check('customer cannot block', r.status === 403, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${P}/block`, {});
check('reason is required', r.status === 400, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${P}/block`, { reason: '     ' });
check('spaces-only reason refused', r.status === 400, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${P}/block`, { reason: 'x'.repeat(1001) });
check('over-long reason refused', r.status === 400, r.msg);
r = await api(TA, 'PATCH', '/admin/products/not-an-id/block', { reason });
check('bad id -> 404', r.status === 404, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${new mongoose.Types.ObjectId()}/block`, { reason });
check('unknown id -> 404', r.status === 404, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${P}/unblock`);
check('unblocking a product that is not blocked -> 409', r.status === 409, r.msg);

console.log('\n── Block');
r = await api(TA, 'PATCH', `/admin/products/${P}/block`, { reason });
check('admin blocks with a reason', r.status === 200 && r.data?.adminBlock?.isBlocked === true && r.data.adminBlock.reason === reason, r.msg);
await new Promise((z) => setTimeout(z, 300));
const note = await M.Notification.findOne({ recipientId: V, title: /blocked by Admin/ }).lean();
check('vendor gets a notification with the reason', note?.message?.includes(reason), note?.message || 'none');

console.log('\n── Customer side while blocked');
for (const p of PUBLIC) check(`hidden from ${p}`, !(await listed(p)), 'not listed');
check('another product of the same vendor is unaffected', await listed('/products', OTHER), 'listed');
check('detail -> 404', (await api(null, 'GET', `/products/${P}`)).status === 404, '404');
check('delivery check -> 404', (await api(null, 'GET', `/products/${P}/delivery-check?pincode=560001`)).status === 404, '404');
r = await api(null, 'GET', `/products/compare?ids=${P},${OTHER}`);
check('compare does not show it', !(r.data?.products || []).some((x) => x.id === String(P)), r.msg);
const ordersBefore = await M.Order.countDocuments();
r = await buy();
check('order is refused', r.status === 400 && /not available/i.test(r.body?.message), r.msg);
check('no order was created', (await M.Order.countDocuments()) === ordersBefore, ordersBefore);
r = await api(TC, 'GET', '/user/wishlist');
check('gone from the wishlist', r.status === 200 && r.data.length === 0, r.data);
r = await api(TC, 'POST', '/user/wishlist', { productId: String(P) });
check('cannot be wishlisted', r.status === 404, r.msg);
r = await api(TC, 'POST', '/user/chat/vendor/enquire', { productId: String(P) });
check('cannot start an enquiry chat', r.status === 404, r.msg);
r = await api(TC, 'POST', '/user/enquiries', { productId: String(P), subject: 'Stock?', question: 'Is this available?' });
check('cannot send a product enquiry', r.status === 404, r.msg);
r = await api(TC, 'POST', '/user/rfq', { productId: String(P), quantity: 5, expectedPrice: 900, targetPrice: 900 });
check('cannot raise an RFQ', r.status >= 400, r.msg);
const { assertNoBlockedProducts } = await imp('utils/productVisibility.js');
check('payment/award guard refuses it', await assertNoBlockedProducts([P]).then(() => false, (e) => e.statusCode === 409), '409');
check('payment/award guard allows other products', await assertNoBlockedProducts([OTHER]).then(() => true, () => false), 'ok');

console.log('\n── Paying for an order that was created before the block');
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme', businessEmail: 'acme@example.com', verificationStatus: 'Approved', status: 'Active' });
const BIZ = await ins(M.User, { name: 'Biz', email: 'biz@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000002' });
const TB = signAccessToken({ id: String(BIZ), role: 'b2bAdmin', companyId: String(COMPANY), email: 'biz@example.com' });
const unpaid = (orderId, userId, productId) => ins(M.Order, { orderId, userId, status: 'pending', paymentStatus: 'pending', paymentMethod: 'card', total: 1180, items: [{ productId, vendorId: V, name: 'x', price: 1000, quantity: 1 }], vendorItems: [] });
for (const [label, productId, blocked] of [['blocked', P, true], ['live', OTHER, false]]) {
    const before = gatewayOrders;
    await unpaid(`ORD-RETRY-${label}`, CUST, productId);
    r = await api(TC, 'POST', '/user/payments/retry', { orderId: `ORD-RETRY-${label}` });
    check(`order "Retry payment", ${label} product -> ${blocked ? 'refused' : 'allowed'}`, blocked ? r.status === 409 && gatewayOrders === before : r.status === 200 && gatewayOrders === before + 1, r.msg);
    const before2 = gatewayOrders;
    const oid = await unpaid(`ORD-SN-${label}`, BIZ, productId);
    await ins(M.ProductRequest, { requestId: `PR-${label}`, userId: BIZ, productName: 'x', quantity: 1, status: 'Final Proposal', associatedOrderId: oid });
    r = await api(TB, 'POST', `/user/product-requests/PR-${label}/confirm`, {});
    check(`SourceNow "pay again", ${label} product -> ${blocked ? 'refused' : 'allowed'}`, blocked ? r.status === 409 && gatewayOrders === before2 : r.status === 200 && gatewayOrders === before2 + 1, r.msg);
}

console.log('\n── Vendor side while blocked');
r = await api(TV, 'GET', '/vendor/products?limit=50');
let mine = r.data?.products?.find((x) => String(x._id) === String(P));
check('vendor still sees the product, with the reason', mine?.adminBlock?.isBlocked === true && mine.adminBlock.reason === reason, mine?.adminBlock);
r = await api(TV, 'GET', `/vendor/products/${P}`);
check('vendor edit screen gets the reason', r.data?.adminBlock?.reason === reason, r.msg);
r = await api(TV, 'PUT', `/vendor/products/${P}`, { description: 'RAM corrected to 8GB' });
check('vendor can edit to fix the problem', r.status === 200, r.msg);
r = await api(TV, 'PUT', `/vendor/products/${P}`, { isActive: true, isVisible: true, adminBlock: { isBlocked: false }, 'adminBlock.isBlocked': false });
let doc = await M.Product.findById(P).lean();
check('vendor cannot unblock through an edit', doc.adminBlock?.isBlocked === true && doc.adminBlock.reason === reason, doc.adminBlock);
check('still hidden after the vendor edits', !(await listed('/products')), 'not listed');
r = await api(TV, 'PATCH', `/vendor/stock/${P}`, { stockQuantity: 99 });
check('stock update does not unblock it', !(await listed('/products')), r.msg);
r = await api(TV, 'DELETE', `/vendor/products/${P}`);
check('vendor cannot delete it to get around the block', r.status === 403 && !!(await M.Product.exists({ _id: P })), r.msg);

console.log('\n── Admin side while blocked');
r = await api(TA, 'GET', '/admin/products?blocked=true');
check('admin "blocked" filter shows only blocked products', r.data?.products?.length === 1 && String(r.data.products[0]._id) === String(P), r.data?.products?.map((x) => x.name));
await M.Product.updateOne({ _id: P }, { $set: { isActive: false } });
r = await api(TA, 'GET', '/admin/products?blocked=true');
check('it stays in that filter even if switched inactive', r.data?.products?.length === 1, r.data?.products?.length);
await M.Product.updateOne({ _id: P }, { $set: { isActive: true } });
r = await api(TA, 'PATCH', `/admin/products/${P}/review`, { status: 'approved' });
check('re-approving the product does not lift the block', !(await listed('/products')), r.msg);
r = await api(TA, 'PATCH', `/admin/products/${P}/block`, { reason: 'Images belong to another brand.' });
check('admin can change the reason', r.data?.adminBlock?.reason === 'Images belong to another brand.', r.msg);

console.log('\n── Source product and its PLE listing');
check('listing is live first', await listed('/products', LISTING), 'listed');
r = await api(TA, 'PATCH', `/admin/products/${SRC_P}/block`, { reason: 'Supplier cannot prove warranty.' });
check('blocking the source hides its listing', r.status === 200 && !(await listed('/products', LISTING)), r.msg);
r = await api(TA, 'PATCH', `/admin/products/${LISTING}/unblock`);
check('listing cannot be unblocked while the source is blocked', r.status === 409, r.msg);
r = await api(TA, 'PATCH', `/admin/products/${SRC_P}/unblock`);
check('unblocking the source restores the listing', r.status === 200 && await listed('/products', LISTING), r.msg);
await api(TA, 'PATCH', `/admin/products/${LISTING}/block`, { reason: 'Listing price is wrong.' });
await api(TA, 'PATCH', `/admin/products/${SRC_P}/block`, { reason: 'Supplier paused.' });
await api(TA, 'PATCH', `/admin/products/${SRC_P}/unblock`);
doc = await M.Product.findById(LISTING).lean();
check('a listing blocked on its own stays blocked after the source is unblocked', doc.adminBlock?.isBlocked === true && doc.adminBlock.reason === 'Listing price is wrong.', doc.adminBlock);

console.log('\n── Unblock');
r = await api(TA, 'PATCH', `/admin/products/${P}/unblock`);
check('admin unblocks', r.status === 200 && r.data?.adminBlock?.isBlocked === false && !r.data.adminBlock.reason, r.msg);
await new Promise((z) => setTimeout(z, 300));
check('vendor is told it is unblocked', !!(await M.Notification.exists({ recipientId: V, title: /unblocked/ })), 'notified');
for (const p of PUBLIC) check(`visible again in ${p}`, await listed(p), 'listed');
r = await buy();
check('customer can order it again', r.status < 300, r.msg);
doc = await M.Product.findById(P).lean();
check('block history is kept in the audit log', doc.auditLog.filter((a) => a.action === 'blocked').length === 2 && doc.auditLog.some((a) => a.action === 'unblocked'), doc.auditLog.map((a) => a.action));

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
