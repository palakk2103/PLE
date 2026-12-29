// Usage (from /backend): node tests/checkoutCancelE2E.mjs
// Cancelled online payment (stock, coupon, points and wallet returned, no pending order) and the
// same-city express rule. In-memory MongoDB; Razorpay and the courier are stubbed.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${BACKEND}/src/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_checkout_cancel');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
    RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'x',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const rzp = await imp('services/razorpay.service.js');
let seq = 0;
const gateway = { paid: 0, attempts: [] };
rzp.__setRazorpayClientForTests({
    orders: {
        create: async ({ amount }) => ({ id: `order_T${++seq}`, amount, currency: 'INR' }),
        fetch: async (id) => ({ id, status: gateway.paid ? 'paid' : 'created', amount_paid: gateway.paid }),
        fetchPayments: async () => ({ items: gateway.attempts }),
    },
});
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order', 'Coupon', 'Wallet', 'B2BCompany']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const CUST = await ins(M.User, { name: 'Cara', email: 'cara@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000012', loyaltyPointsBalance: 500 });
const STRANGER = await ins(M.User, { name: 'Sam', email: 'sam@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000013' });
const vendorBase = { password: pw, status: 'approved', isVerified: true, isActive: true, shippingEnabled: true, defaultShippingRate: 80 };
const DELHI = await ins(M.Vendor, { ...vendorBase, name: 'D', storeName: 'Delhi Store', email: 'd@example.com', pincode: '110001' });
const PUNE = await ins(M.Vendor, { ...vendorBase, name: 'P', storeName: 'Pune Store', email: 'p@example.com', pincode: '411001' });
const NOPIN = await ins(M.Vendor, { ...vendorBase, name: 'N', storeName: 'No Pin Store', email: 'n@example.com' });
const base = { stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'custom', gstRate: 18, price: 500, stockQuantity: 10, listingType: 'vendor_direct' };
const LAMP = await ins(M.Product, { ...base, name: 'Lamp', slug: 'lamp', vendorId: DELHI });
const FAN = await ins(M.Product, { ...base, name: 'Fan', slug: 'fan', vendorId: PUNE });
const MUG = await ins(M.Product, { ...base, name: 'Mug', slug: 'mug', vendorId: NOPIN });
const COUPON = await ins(M.Coupon, { code: 'SAVE50', type: 'fixed', value: 50, isActive: true, usedCount: 0, usageLimit: 5, minOrderValue: 0 });

// Wallet payment exists for business accounts only.
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme', businessEmail: 'acme@example.com', verificationStatus: 'Approved' });
const B2B = await ins(M.User, { name: 'Asha', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const token = (id) => signAccessToken({ id: String(id), role: String(id) === String(B2B) ? 'b2bAdmin' : 'customer' });
const api = async (user, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${token(user)}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};
const address = (zipCode, city = 'New Delhi', state = 'Delhi') => ({ name: 'Cara', email: 'cara@example.com', phone: '9000000012', address: '1 Road', city, state, zipCode, country: 'India' });
const order = (body = {}, product = LAMP) => api(CUST, 'POST', '/user/orders', { items: [{ productId: String(product), quantity: 2 }], shippingAddress: address('110002'), paymentMethod: 'card', ...body });
const stock = async () => (await M.Product.findById(LAMP).lean()).stockQuantity;
const points = async () => (await M.User.findById(CUST).lean()).loyaltyPointsBalance;
const used = async () => (await M.Coupon.findById(COUPON).lean()).usedCount;
const load = (orderId) => M.Order.findOne({ orderId }).lean();
const cancel = (orderId, user = CUST) => api(user, 'POST', '/user/payments/cancel', { orderId });

// 1. Closing the payment window
{
    const o = await order({ couponCode: 'SAVE50', loyaltyPointsToRedeem: 100 });
    const id = o.data?.orderId;
    check('Online order reserves stock, coupon and points', o.status === 201 && await stock() === 8 && await used() === 1 && await points() === 400, `${o.status} ${o.body?.message} stock=${await stock()} coupon=${await used()} points=${await points()}`);

    const other = await cancel(id, STRANGER);
    check('Another customer cannot cancel it', other.status === 404 && (await load(id)).status === 'pending', `${other.status}`);

    const res = await cancel(id);
    const doc = await load(id);
    check('Cancel: order cancelled, not left pending', res.data?.cancelled === true && doc.status === 'cancelled', `${res.status} ${doc.status} ${doc.cancellationReason}`);
    check('Cancel: stock, coupon and points come back', await stock() === 10 && await used() === 0 && await points() === 500, `stock=${await stock()} coupon=${await used()} points=${await points()}`);
    const again = await cancel(id);
    check('Second call changes nothing', again.data?.cancelled === false && await stock() === 10, `${again.status} stock=${await stock()}`);
}

// 2. Wallet part of a mixed payment goes back
{
    await ins(M.Wallet, { userId: B2B, balance: 300, transactions: [] });
    const balance = async () => (await M.Wallet.findOne({ userId: B2B }).lean())?.balance;
    const o = await api(B2B, 'POST', '/user/orders', { items: [{ productId: String(LAMP), quantity: 2 }], shippingAddress: address('110002'), paymentMethod: 'mixed', walletAmountToUse: 300 });
    const during = await balance();
    const res = await cancel(o.data?.orderId, B2B);
    check('Wallet money is returned', o.status === 201 && during === 0 && res.data?.cancelled === true && await balance() === 300, `${o.status} ${o.body?.message} during=${during} after=${await balance()} cancel=${res.status}`);
    check('Stock is back after the mixed payment', await stock() === 10, await stock());
}

// 3. Money paid or on its way: keep the order
{
    const o = await order();
    const id = o.data?.orderId;
    gateway.attempts = [{ status: 'authorized' }];
    const pending = await cancel(id);
    check('Payment still in progress: order kept', pending.data?.cancelled === false && (await load(id)).status === 'pending', `${pending.status} ${pending.body?.message}`);
    gateway.attempts = [{ status: 'failed' }];
    gateway.paid = 100000;
    const paid = await cancel(id);
    check('Money at the gateway: order kept', paid.data?.cancelled === false && (await load(id)).status === 'pending', `${paid.status}`);
    gateway.paid = 0;
    const failed = await cancel(id);
    check('Only failed attempts: order cancelled', failed.data?.cancelled === true && await stock() === 10, `${failed.status} stock=${await stock()}`);
}

// 4. Cash on Delivery is never touched
{
    const o = await order({ paymentMethod: 'cod' });
    const res = await cancel(o.data?.orderId);
    check('COD order is not cancelled by this call', res.data?.cancelled === false && (await load(o.data?.orderId)).status === 'pending', `${o.status} ${res.status}`);
}

// 5. Same-city express
{
    const estimate = async (productIds, zip) => (await api(CUST, 'POST', '/shipping/estimate', { items: productIds.map((p) => ({ productId: String(p), quantity: 1 })), shippingAddress: address(zip), shippingOption: 'express' })).data;
    check('Seller and buyer in the same district: offered', (await estimate([LAMP], '110092'))?.isExpressAvailable === true, '110001 → 110092');
    check('Seller in another city: not offered', (await estimate([FAN], '110092'))?.isExpressAvailable === false, '411001 → 110092');
    check('One seller far away: not offered', (await estimate([LAMP, FAN], '110092'))?.isExpressAvailable === false, 'Delhi + Pune');
    check('Seller without a PIN: not offered', (await estimate([MUG], '110092'))?.isExpressAvailable === false, 'no pickup PIN');
    check('Impossible PIN: not offered', (await estimate([LAMP], '110'))?.isExpressAvailable === false, '110');

    const refused = await order({ shippingOption: 'express', paymentMethod: 'cod', shippingAddress: address('411002', 'Pune', 'Maharashtra') });
    check('Server refuses express from another city', refused.status === 400 && /Same-city express/.test(refused.body?.message), `${refused.status} ${refused.body?.message}`);
    const ok = await order({ shippingOption: 'express', paymentMethod: 'cod' });
    check('Server accepts express in the same city', ok.status === 201, `${ok.status} ${ok.body?.message}`);
}

// 6. A new customer's wallet asked for by several parts of the page at once
{
    await M.Wallet.init();
    const all = await Promise.all([1, 2, 3, 4, 5].map(() => api(STRANGER, 'GET', '/wallet')));
    const count = await M.Wallet.countDocuments({ userId: STRANGER });
    check('Simultaneous wallet requests: no "already exists" error', all.every((r) => r.status === 200) && count === 1, `${all.map((r) => r.status)} wallets=${count}`);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
