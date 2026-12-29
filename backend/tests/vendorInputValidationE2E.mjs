// Usage (from /backend): node tests/vendorInputValidationE2E.mjs
// Vendor input checks: product price must be above 0, at most Rs 1 crore, original price not below the
// selling price (create, update, price-only edit, bulk); profile fields are checked before the OTP is sent.
// In-memory MongoDB; never touches Atlas / email.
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
process.env.MONGO_URI = mem.getUri('ple_vendor_validation');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', STORE_IMAGE_URL_PREFIXES: 'https://res.cloudinary.test/' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const x of ['Vendor', 'Category']) M[x] = (await imp(`models/${x}.model.js`)).default;
let pass = 0, fail = 0;
const check = (name, cond, actual) => { cond ? pass++ : fail++; console.log(`${cond ? '✅' : '❌'} ${name} → ${JSON.stringify(actual)}`); };
const call = async (token, method, p, json) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: json ? JSON.stringify(json) : undefined });
    let body = null; try { body = await res.json(); } catch { /* none */ }
    return { status: res.status, body, data: body?.data };
};
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const now = new Date();
const V = (await M.Vendor.collection.insertOne({ name: 'Val Vendor', storeName: 'Val Store', email: 'val@example.com', password: pw, phone: '9876501234', status: 'approved', isVerified: true, isActive: true, createdAt: now, updatedAt: now })).insertedId;
const C = (await M.Category.collection.insertOne({ name: 'Phones', slug: 'phones', isActive: true, status: 'approved', parentId: null, gstRate: 18, createdAt: now, updatedAt: now })).insertedId;
const T = signAccessToken({ id: String(V), role: 'vendor', email: 'val@example.com' });
const base = { name: 'Val Phone', categoryId: String(C), price: 100, stockQuantity: 5, stock: 'in_stock' };

const mk = (over) => call(T, 'POST', '/vendor/products', { ...base, ...over });
check('price 0 rejected', (await mk({ price: 0 })).status === 400, 0);
check('negative price rejected', (await mk({ price: -1 })).status === 400, -1);
check('price over 1 crore rejected', (await mk({ price: 99999999999 })).status === 400, 'huge');
check('original below price rejected', (await mk({ price: 500, originalPrice: 100 })).status === 400, 'orig<price');
const ok = await mk({ price: 500, originalPrice: 600 });
check('valid price + original accepted', ok.status === 201, ok.status);
check('original 0 means no discount', (await mk({ name: 'No Disc', price: 500, originalPrice: 0 })).status === 201, 'orig 0');
check('price equal to original accepted', (await mk({ name: 'Equal', price: 500, originalPrice: 500 })).status === 201, 'equal');
const id = ok.data._id;
check('update price 0 rejected', (await call(T, 'PUT', `/vendor/products/${id}`, { price: 0 })).status === 400, 0);
check('update original below price rejected', (await call(T, 'PUT', `/vendor/products/${id}`, { price: 500, originalPrice: 100 })).status === 400, 'upd');
check('price-only edit above stored original rejected', (await call(T, 'PUT', `/vendor/products/${id}`, { price: 700 })).status === 400, 'price-only');
check('price-only edit within stored original accepted', (await call(T, 'PUT', `/vendor/products/${id}`, { price: 550 })).status === 200, 'price-only ok');
const bulk = await call(T, 'POST', '/vendor/products/bulk', { products: [
    { name: 'B zero', price: 0, categoryId: String(C), stockQuantity: 1 },
    { name: 'B orig', price: 50, originalPrice: 10, categoryId: String(C), stockQuantity: 1 },
    { name: 'B good', price: 50, originalPrice: 80, categoryId: String(C), stockQuantity: 1 },
] });
check('bulk: only the valid row is created', bulk.data?.successCount === 1 && bulk.data?.failedCount === 2, [bulk.data?.successCount, bulk.data?.failedCount]);

const prof = (b) => call(T, 'PUT', '/vendor/auth/profile', b);
for (const [n, b] of [['empty name', { name: '' }], ['empty store name', { storeName: '' }], ['store name 500 chars', { storeName: 'x'.repeat(500) }], ['phone abc', { phone: 'abc' }], ['phone 9 digits', { phone: '123456789' }], ['negative shipping rate', { defaultShippingRate: -50 }], ['negative free threshold', { freeShippingThreshold: -1 }], ['handling 99 days', { handlingTime: 99 }], ['address bad PIN', { address: { street: '12 MG Road, Camp', city: 'Pune', state: 'Maharashtra', zipCode: '0123' } }], ['address no state', { address: { street: '12 MG Road, Camp', city: 'Pune', state: '', zipCode: '411001' } }]]) {
    check(`profile: ${n} rejected before OTP`, (await prof(b)).status === 400, n);
}
check('profile: good values reach the OTP step', (await prof({ storeName: 'New Name', phone: '9123456780', storeDescription: 'ok', defaultShippingRate: 40, address: { street: '12 MG Road, Camp', city: 'Pune', state: 'Maharashtra', zipCode: '411001' } })).status === 200, 'good');
check('profile: +91 phone accepted', (await prof({ phone: '+91 9123456780' })).status === 200, '+91');

console.log(`\n${pass} passed, ${fail} failed`);
server.close(); await mongoose.disconnect(); await mem.stop();
process.exit(fail ? 1 : 0);
