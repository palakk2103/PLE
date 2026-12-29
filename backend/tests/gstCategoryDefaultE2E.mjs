// Usage (from /backend): node tests/gstCategoryDefaultE2E.mjs
// End-to-end (in-memory MongoDB): a seller's store-wide GST rate applies only once the seller has
// set it, so the admin's category rate reaches that seller's products until then, and
// "Reset All Products to Category Default GST" clears the store-wide rate again.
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
process.env.MONGO_URI = mem.getUri('ple_gst_category_e2e');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '1';
process.env.SMTP_USER = 'nobody';
process.env.SMTP_PASS = 'nobody';
process.env.FIREBASE_SERVICE_ACCOUNT = '';
process.env.SHIPROCKET_EMAIL = '';
process.env.SHIPROCKET_PASSWORD = '';
process.env.NODE_ENV = 'development';

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Order', 'Category']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const CUST = (await M.User.collection.insertOne({ name: 'Buyer', email: 'catbuyer@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000002', createdAt: new Date() })).insertedId;
// An existing seller as they are stored today: 18 was written by the old schema default.
const V = (await M.Vendor.collection.insertOne({ name: 'Seller', storeName: 'Seller', email: 'catseller@e2e.test', password: pw, status: 'approved', isVerified: true, isActive: true, defaultGstRate: 18, shippingEnabled: false, createdAt: new Date() })).insertedId;
const CAT = (await M.Category.collection.insertOne({ name: 'Electronics', slug: 'electronics', gstRate: 5, isActive: true, createdAt: new Date() })).insertedId;
const P = (await M.Product.collection.insertOne({ name: 'Mouse', slug: 'mouse', price: 1000, categoryId: CAT, stockQuantity: 1000, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'category', gstRate: 18, taxRate: 18, taxIncluded: false, listingType: 'vendor_direct', vendorId: V, salesChannel: 'BOTH', createdAt: new Date() })).insertedId;

const T = signAccessToken({ id: String(CUST), role: 'customer', name: 'Buyer', email: 'catbuyer@example.com' });
const VT = signAccessToken({ id: String(V), role: 'vendor', name: 'Seller', email: 'catseller@e2e.test' });
const addr = { name: 'Buyer', email: 'catbuyer@example.com', phone: '9000000002', address: '1 Test Street', city: 'Bhopal', state: 'Madhya Pradesh', zipCode: '462001', country: 'India' };

const expectRate = async (name, rate) => {
    const r = await api(T, 'POST', '/user/orders', { items: [{ productId: String(P), quantity: 1 }], shippingAddress: addr, paymentMethod: 'cod' });
    const o = r.status < 300 ? await M.Order.findOne({ userId: CUST }).sort({ createdAt: -1, _id: -1 }).lean() : null;
    check(`${name}: order charges ${rate}%`, o?.items?.[0]?.gstRate === rate && o?.tax === rate * 10, o ? [o.items[0].gstRate, o.tax] : `${r.status} ${r.body?.message}`);
    const page = await api(null, 'GET', `/products/${P}`);
    check(`${name}: product page shows ${rate}%`, page.data?.gstRate === rate, page.data?.gstRate ?? `${page.status} ${page.body?.message}`);
    const s = await api(VT, 'GET', '/vendor/gst-settings');
    check(`${name}: seller's GST settings show ${rate}%`, s.data?.products?.[0]?.gstRate === rate, s.data?.products?.[0]?.gstRate ?? `${s.status} ${s.body?.message}`);
};
const post = async (p, body, method = 'POST') => {
    const r = await api(VT, method, `/vendor/gst-settings/${p}`, body);
    if (r.status >= 300) check(`${method} ${p}`, false, `${r.status} ${r.body?.message}`);
};

// Bug 1: admin category rate
await expectRate('existing seller, nothing set, admin category 5%', 5);
await M.Category.updateOne({ _id: CAT }, { $set: { gstRate: 12 } });
await expectRate('admin changes category to 12%', 12);
await M.Vendor.collection.updateOne({ _id: V }, { $unset: { defaultGstRate: 1 } });
await expectRate('seller with no stored rate at all', 12);
await M.Category.updateOne({ _id: CAT }, { $set: { gstRate: 5 } });

// A seller who set a non-18 rate before this fix keeps it
await M.Vendor.collection.updateOne({ _id: V }, { $set: { defaultGstRate: 28 } });
await expectRate('seller who had set 28% before the fix', 28);

// Bug 2: apply, then reset
await post('global', { gstRate: 12, applyToAll: true });
await expectRate('seller applies 12% to all', 12);
await post('global', { applyToAll: false, gstRate: 12 });
await expectRate('seller resets all to category default', 5);

// An explicit 18% is a real choice, not the old default
await post('global', { gstRate: 18, applyToAll: true });
await post('product', { productId: String(P), gstMode: 'category' }, 'PATCH');
await expectRate('seller applies 18%, product in category mode', 18);
await post('global', { applyToAll: false, gstRate: 18 });
await expectRate('reset after 18%', 5);

// The rest of the order of precedence is unchanged
await post('global', { gstRate: 12, applyToAll: true });
await post('category', { categoryId: String(CAT), gstRate: 28, gstMode: 'custom' });
await expectRate('seller category rate beats store rate', 28);
await post('product', { productId: String(P), gstMode: 'custom', gstRate: 0 }, 'PATCH');
await expectRate('product custom 0% beats everything', 0);
await post('category', { categoryId: String(CAT), gstMode: 'category' });
await expectRate('category rule removed, store rate 12% still set', 12);

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
