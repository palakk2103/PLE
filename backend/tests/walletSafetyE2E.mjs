// Usage (from /backend): node tests/walletSafetyE2E.mjs
// Wallet money can't appear or be spent by the wrong route: a frozen employee can't pay from the
// wallet, a balance can't be set through Add/Edit employee, the unpaid add/transfer/withdraw
// handlers stay gone, and one idempotency key can be credited only once. In-memory MongoDB.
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
process.env.MONGO_URI = mem.getUri('ple_wallet_safety');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'x' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order', 'Address', 'Wallet', 'WalletTransaction']) M[n] = (await imp(`models/${n}.model.js`)).default;
const T = M.WalletTransaction;

// Start like the live database: the old, non-unique index already exists under the default name.
await T.init().catch(() => {});
await T.collection.dropIndexes();
await T.collection.createIndex({ idempotencyKey: 1 }, { sparse: true });
const indexError = await T.createIndexes().then(() => null, (e) => e.codeName || e.message);

const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const COMPANY = new mongoose.Types.ObjectId();
const ADMIN = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const EMP = await ins(M.User, { name: 'Ravi Staff', email: 'ravi@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000011', b2bWalletBalance: 50000 });
await M.Wallet.create({ userId: EMP, balance: 50000 });
await M.Wallet.create({ userId: ADMIN, balance: 1000 });
const VEND = await ins(M.Vendor, { name: 'V', storeName: 'Volt Supplies', email: 'volt@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, gstNumber: '27ABCDE1234F1Z5', shippingEnabled: false });
const P = await ins(M.Product, { name: 'Office Chair', slug: 'office-chair', price: 1000, stockQuantity: 1000, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'custom', gstRate: 18, vendorId: VEND, listingType: 'vendor_direct' });

const TE = signAccessToken({ id: String(EMP), role: 'b2bEmployee', name: 'Ravi Staff', email: 'ravi@example.com', companyId: String(COMPANY) });
const TA = signAccessToken({ id: String(ADMIN), role: 'b2bAdmin', name: 'Asha Admin', email: 'asha@example.com', companyId: String(COMPANY) });
const addr = { name: 'Ravi', email: 'ravi@example.com', phone: '9000000011', address: '1 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India' };
const buy = (paymentMethod, extra = {}) => api(TE, 'POST', '/user/orders', { items: [{ productId: String(P), quantity: 1 }], shippingAddress: addr, paymentMethod, ...extra });
const balance = async () => (await M.User.findById(EMP).lean()).b2bWalletBalance;

// 1. Freezing an employee's wallet stops them spending from it
{
    await M.Wallet.updateOne({ userId: EMP }, { $set: { isFrozen: true } });
    const full = await buy('wallet');
    check('Frozen employee cannot pay fully from the wallet', full.status === 400 && /frozen/i.test(full.body?.message), `${full.status} ${full.body?.message}`);
    check('No money left the frozen wallet', (await balance()) === 50000, await balance());
    check('No order was created', (await M.Order.countDocuments({ userId: EMP })) === 0, await M.Order.countDocuments({ userId: EMP }));
    const part = await buy('card', { walletAmount: 100, walletAmountToUse: 100 });
    check('Frozen employee cannot pay partly from the wallet', part.status === 400 && /frozen/i.test(part.body?.message), `${part.status} ${part.body?.message}`);
    check('Still no money left the frozen wallet', (await balance()) === 50000, await balance());

    await M.Wallet.updateOne({ userId: EMP }, { $set: { isFrozen: false } });
    const before = await balance();
    const ok = await buy('wallet');
    check('After unfreezing, the employee can pay from the wallet', ok.status === 201 && (await balance()) < before, `${ok.status} ${ok.body?.message}`);
}

// 2. A balance can't be typed in through Add / Edit employee
{
    const before = await balance();
    await api(TA, 'PUT', `/b2b-user/admin/employees/${EMP}`, { designation: 'Buyer', b2bWalletBalance: 5.65e21 });
    check('Edit employee ignores a wallet balance in the request', (await balance()) === before, await balance());
    const cr = await api(TA, 'POST', '/b2b-user/admin/employees', { firstName: 'Neha', lastName: 'New', email: 'neha@example.com', b2bWalletBalance: 100000 });
    check('Add employee cannot start with more than the company wallet holds', cr.status === 400 && !(await M.User.exists({ email: 'neha@example.com' })), `${cr.status} ${cr.body?.message}`);
}

// 3. No wallet handler that moves money without a verified payment
{
    const controller = await imp('modules/user/controllers/wallet.controller.js');
    for (const name of ['addFunds', 'transferFunds', 'withdrawFunds']) check(`${name} handler does not exist`, !(name in controller), name in controller);
    for (const p of ['add', 'transfer', 'withdraw']) {
        const r = await api(TE, 'POST', `/user/wallet/${p}`, { amount: 99999 });
        check(`POST /user/wallet/${p} is not available`, r.status === 404, r.status);
    }
}

// 4. The database itself refuses a second credit with the same key
{
    check('Unique index builds next to the old index that live already has', indexError === null, indexError);
    const row = (idempotencyKey) => ({ walletId: new mongoose.Types.ObjectId(), userId: EMP, type: 'credit', transactionCategory: 'recharge', amount: 1, description: 't', idempotencyKey });
    await T.create(row('recharge_pay_same'));
    const second = await T.create(row('recharge_pay_same')).then(() => 'inserted', (e) => e.code);
    check('Second row with the same key is rejected', second === 11000, second);
    const keyless = await T.create(row(null)).then(() => T.create(row(null))).then(() => 'ok', (e) => e.message);
    check('Credits without a key still work, more than once', keyless === 'ok', keyless);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
