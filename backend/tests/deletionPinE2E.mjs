// Usage (from /backend): node tests/deletionPinE2E.mjs
// A pending account-deletion request blocks new orders only, and made-up PIN codes are refused.
// In-memory MongoDB; the courier is not configured.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${BACKEND}/src/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_deletion_pin');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
    RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'x',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
const { PENDING_DELETION_MESSAGE } = await imp('middlewares/blockPendingDeletion.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const customer = { password: pw, role: 'customer', isActive: true, isVerified: true };
const PENDING = await ins(M.User, { ...customer, name: 'Pia', email: 'pia@example.com', phone: '9000000021', deletionStatus: 'PENDING' });
const NORMAL = await ins(M.User, { ...customer, name: 'Nia', email: 'nia@example.com', phone: '9000000022' });
const STORE = await ins(M.Vendor, { password: pw, status: 'approved', isVerified: true, isActive: true, shippingEnabled: true, defaultShippingRate: 80, name: 'D', storeName: 'Delhi Store', email: 'd@example.com', pincode: '110001' });
const LAMP = await ins(M.Product, { name: 'Lamp', slug: 'lamp', vendorId: STORE, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'custom', gstRate: 18, price: 500, stockQuantity: 10, listingType: 'vendor_direct' });

const call = async (userId, method, url, body) => {
    const res = await fetch(`${BASE}${url}`, {
        method,
        headers: { 'Content-Type': 'application/json', ...(userId ? { Authorization: `Bearer ${signAccessToken({ id: String(userId), role: 'customer' })}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json().catch(() => ({})) };
};

const address = { name: 'Home', fullName: 'Pia Roy', phone: '9000000021', address: '12 Market Road', city: 'Delhi', state: 'Delhi', zipCode: '110001', country: 'India' };
const order = { items: [{ productId: String(LAMP), quantity: 1 }], shippingAddress: { ...address, email: 'pia@example.com' }, paymentMethod: 'cod', shippingOption: 'standard' };

// New orders are refused while the deletion request is pending.
for (const [label, url, body] of [
    ['place order', '/user/orders', order],
    ['retry payment', '/user/payments/retry', { orderId: 'ORD-1' }],
    ['accept RFQ quote', `/user/rfq/${LAMP}/accept`, {}],
    ['accept consumer RFQ', `/user/consumer-rfq/${LAMP}/accept`, {}],
    ['convert consumer RFQ', `/user/consumer-rfq/${LAMP}/convert`, {}],
    ['confirm SourceNow proposal', '/user/product-requests/PR-1/confirm', {}],
    ['approve SourceNow quotation', '/user/product-requests/PR-1/approve-quotation', {}],
    ['confirm Transaction Box', '/user/product-requests/PR-1/transaction/confirm', {}],
    ['pay Transaction Box', '/user/product-requests/PR-1/transaction/pay', {}],
    ['chat proposal checkout', `/user/chat/vendor/threads/${LAMP}/proposal/${LAMP}/checkout`, {}],
]) {
    const r = await call(PENDING, 'POST', url, body);
    check(`pending deletion: ${label} refused`, r.status === 409 && r.body.message === PENDING_DELETION_MESSAGE, `${r.status} ${r.body.message}`);
}
check('pending deletion: no order was created', (await M.Order.countDocuments()) === 0, await M.Order.countDocuments());

// Everything else stays open.
for (const url of ['/user/orders', '/user/addresses', '/user/account-deletion-request/status']) {
    const r = await call(PENDING, 'GET', url);
    check(`pending deletion: GET ${url} still works`, r.status === 200, r.status);
}

const normal = await call(NORMAL, 'POST', '/user/orders', order);
check('customer without a request can order', normal.status === 201 || normal.status === 200, `${normal.status} ${normal.body.message}`);

await M.User.updateOne({ _id: PENDING }, { $set: { deletionStatus: 'NONE' } });
const again = await call(PENDING, 'POST', '/user/orders', order);
check('after cancelling the request the customer can order', again.status === 201 || again.status === 200, `${again.status} ${again.body.message}`);

// PIN codes
for (const pin of ['152262', '111116', '1111165', '123456']) {
    const r = await call(null, 'GET', `/products/${LAMP}/delivery-check?pincode=${pin}`);
    check(`delivery check refuses ${pin}`, r.status === 400, `${r.status} ${r.body.message}`);
}
for (const pin of ['560001', '110001', '744101']) {
    const r = await call(null, 'GET', `/products/${LAMP}/delivery-check?pincode=${pin}`);
    check(`delivery check accepts ${pin}`, r.status === 200 && r.body.data?.serviceable === true, `${r.status} ${r.body.message}`);
}
const badAddress = await call(NORMAL, 'POST', '/user/addresses', { ...address, zipCode: '152262' });
check('saving an address with a made-up PIN is refused', badAddress.status === 400, `${badAddress.status} ${badAddress.body.message}`);
const goodAddress = await call(NORMAL, 'POST', '/user/addresses', address);
check('saving an address with a real PIN works', goodAddress.status === 201 || goodAddress.status === 200, `${goodAddress.status} ${goodAddress.body.message}`);
const badOrder = await call(NORMAL, 'POST', '/user/orders', { ...order, shippingAddress: { ...order.shippingAddress, zipCode: '111116' } });
check('order to a made-up PIN is refused', badOrder.status >= 400 && badOrder.status < 500, `${badOrder.status} ${badOrder.body.message}`);

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
