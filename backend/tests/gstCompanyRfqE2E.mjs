// Usage (from /backend): node tests/gstCompanyRfqE2E.mjs
// End-to-end (in-memory MongoDB): the GST on the order a company gets when it approves an RFQ
// quotation follows the product's GST settings, including the admin's category rate, and is
// charged even when the seller left the quotation's tax field empty.
process.env.TZ = 'UTC';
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
process.env.MONGO_URI = mem.getUri('ple_gst_company_rfq');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', NODE_ENV: 'development' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { initSocket } = await imp('config/socket.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
initSocket(server);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Category', 'B2BCompany', 'RFQ', 'Order', 'PurchaseOrder']) M[n] = (await imp(`models/${n}.model.js`)).default;

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};

const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', businessPhone: '9000000020', companyAddress: '1 Test Street', addressDetails: { city: 'Ahmedabad', state: 'Gujarat', pincode: '380001' }, verificationStatus: 'Approved', status: 'Active' });
const USER = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const V = await ins(M.Vendor, { name: 'Volt Owner', storeName: 'Volt', email: 'volt@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, defaultGstRate: 18 });
const CAT = await ins(M.Category, { name: 'Electronics', slug: 'electronics', gstRate: 5, isActive: true });
const P = await ins(M.Product, { name: 'Mouse', slug: 'mouse', price: 1000, categoryId: CAT, stockQuantity: 100, isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'category', gstRate: 18, taxIncluded: false, vendorId: V });
const T = signAccessToken({ id: String(USER), role: 'b2bAdmin', email: 'asha@example.com', companyId: String(COMPANY) });

let n = 0;
const expectOrder = async (name, taxDetails, { tax, total }, { custom = false } = {}) => {
    const id = await ins(M.RFQ, {
        rfqId: `RFQ-GST-${++n}`, companyId: COMPANY, companyName: 'Acme Traders', createdByAdminId: USER,
        ...(custom ? { customProductName: 'Custom widget' } : { productId: P }),
        quantity: 1, targetPrice: 1000, status: 'Awaiting B2B Approval',
        quotations: [{ _id: new mongoose.Types.ObjectId(), vendorId: V, vendorName: 'Volt', unitPrice: 1000, totalPrice: 1000, deliveryTime: '5 days', status: 'Selected', ...(taxDetails === undefined ? {} : { taxDetails }) }],
    });
    const shown = (await api(T, 'GET', `/b2b-user/admin/rfq/${id}`)).data?.approvalPricing;
    check(`${name}: approve screen shows the same amounts beforehand`, shown?.tax === tax && shown?.total === total && Math.abs(shown.subtotal + shown.tax - total) < 0.01, shown);
    const r = await api(T, 'POST', `/b2b-user/admin/rfq/${id}/approve`, {});
    const o = r.status < 300 ? await M.Order.findOne({ rfqId: id }).lean() : null;
    check(`${name}: GST ₹${tax}, total ₹${total}`, o?.tax === tax && o?.total === total, o ? [o.tax, o.total] : `${r.status} ${r.body?.message}`);
    const po = o ? await M.PurchaseOrder.findOne({ rfqId: id }).lean() : null;
    check(`${name}: purchase order shows the same amounts`, po?.pricing?.tax === tax && po?.pricing?.total === total, po?.pricing);
};
const vendorSet = (update) => M.Vendor.collection.updateOne({ _id: V }, { $set: update });
const productSet = (update) => M.Product.collection.updateOne({ _id: P }, { $set: update });

await expectOrder('admin category 5%, "GST extra"', 'GST extra', { tax: 50, total: 1050 });
await expectOrder('admin category 5%, tax field empty', '', { tax: 50, total: 1050 });
await expectOrder('admin category 5%, tax field missing', undefined, { tax: 50, total: 1050 });
await expectOrder('admin category 5%, "inclusive of GST"', 'Inclusive of GST', { tax: 47.62, total: 1000 });

await productSet({ taxIncluded: true });
await expectOrder('tax-inclusive product, tax field empty', '', { tax: 47.62, total: 1000 });
await productSet({ taxIncluded: false });

await vendorSet({ defaultGstRate: 12, defaultGstRateSet: true });
await expectOrder('seller Global 12%, tax field empty', '', { tax: 120, total: 1120 });

await vendorSet({ categoryGstRates: [{ categoryId: CAT, gstRate: 15 }] });
await expectOrder('seller category 15%, tax field empty', '', { tax: 150, total: 1150 });

await productSet({ gstMode: 'custom', gstRate: 28 });
await expectOrder('product custom 28%, tax field empty', '', { tax: 280, total: 1280 });

await productSet({ gstMode: 'custom', gstRate: 0 });
await expectOrder('product custom 0%, tax field empty', '', { tax: 0, total: 1000 });

// No catalogue product: there is no configured rate, so only what the seller wrote counts.
await expectOrder('custom item, tax field empty', '', { tax: 0, total: 1000 }, { custom: true });
await expectOrder('custom item, "18% GST extra"', '18% GST extra', { tax: 180, total: 1180 }, { custom: true });

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
