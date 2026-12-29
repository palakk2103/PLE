// Usage (from /backend): node tests/customerAppBugsE2E.mjs
// B2C/B2B app bug fixes: B2B-only products and wholesale prices stay with business accounts,
// employees never receive company bank details, RFQ delivery dates can't be in the past, an RFQ
// order needs a city/state/PIN, the company activity feed, and the default wallet limit.
// In-memory MongoDB.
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
process.env.MONGO_URI = mem.getUri('ple_customer_app_bugs');
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development', RAZORPAY_KEY_ID: 'rzp_test_dummy', RAZORPAY_KEY_SECRET: 'x' });

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const jwt = reqB('jsonwebtoken');
const bcrypt = reqB('bcryptjs');
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);

const M = {};
for (const n of ['User', 'Vendor', 'Product', 'Category', 'Order', 'Wallet', 'WalletTransaction', 'WalletRequest', 'B2BCompany', 'RFQ', 'Campaign', 'Settings']) M[n] = (await imp(`models/${n}.model.js`)).default;

const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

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
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const pw = bcrypt.hashSync('Test@1234', 4);

const COMPANY = new mongoose.Types.ObjectId();
await ins(M.B2BCompany, {
    _id: COMPANY, companyName: 'QA Traders', businessEmail: 'qa@example.com', businessPhone: '9000000001', companyAddress: '1 MG Road, Pune',
    gstNumber: '27ABCDE1234F1Z5', verificationStatus: 'Approved', status: 'Active', ownerSecretKey: 'owner-secret',
    bankDetails: { accountNumber: '50100123456789', ifscCode: 'HDFC0001234', upiId: 'qa@hdfc', bankName: 'HDFC' },
    authorisedSignatory: { fullName: 'Secret Signatory' }, cancelledCheque: { url: 'https://example.com/cheque.pdf' },
});
const ADMIN = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const EMP = await ins(M.User, { name: 'Ravi Staff', email: 'ravi@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000011' });
const CUST = await ins(M.User, { name: 'Chitra', email: 'chitra@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000012' });
const tok = (id, role, companyId) => signAccessToken({ id: String(id), role, ...(companyId ? { companyId: String(companyId) } : {}) });
const TA = tok(ADMIN, 'b2bAdmin', COMPANY), TE = tok(EMP, 'b2bEmployee', COMPANY), TC = tok(CUST, 'customer');

const VEND = await ins(M.Vendor, { name: 'V', storeName: 'Volt Supplies', email: 'volt@example.com', password: pw, status: 'approved', isVerified: true, isActive: true, gstNumber: '27ABCDE1234F1Z5', shippingEnabled: false });
const CAT = await ins(M.Category, { name: 'Office', slug: 'office', isActive: true });
const product = (name, salesChannel, extra = {}) => ins(M.Product, {
    name, slug: name.toLowerCase().replace(/ /g, '-'), price: 12000, stockQuantity: 100, stock: 'in_stock', isActive: true, isVisible: true,
    approvalStatus: 'approved', gstMode: 'custom', gstRate: 18, vendorId: VEND, categoryId: CAT, listingType: 'vendor_direct',
    flashSale: true, isNewArrival: true, salesChannel, ...extra,
});
const wholesale = { b2bEnabled: true, b2bWholesalePrice: 10000, b2bBulkPricingSlabs: [{ minQty: 5, maxQty: 50, pricePerUnit: 9000 }] };
const P_B2B = await product('Office Printer', 'B2B', wholesale);
const P_BOTH = await product('Office Laptop', 'BOTH', wholesale);
const P_B2C = await product('Earbuds', 'B2C');
await ins(M.Campaign, { name: 'Sale', slug: 'sale', type: 'festival', isActive: true, productIds: [P_B2B, P_B2C] });

const lists = [
    ['/products', (d) => d.products], ['/flash-sale', (d) => d], ['/new-arrivals', (d) => d.products], ['/popular', (d) => d],
    [`/similar/${P_B2C}`, (d) => d], [`/vendors/${VEND}/products`, (d) => d.products], ['/products?channel=b2b', (d) => d.products],
    ['/campaigns/sale', (d) => d.products],
];
const names = (list) => (list || []).map((p) => p.name);

// 1. Sales channel
for (const [who, token] of [['Guest', null], ['B2C customer', TC]]) {
    for (const [url, pick] of lists) {
        const r = await api(token, 'GET', url);
        check(`${who}: ${url.replace(String(P_B2C), ':id').replace(String(VEND), ':id')} has no B2B-only product`, r.status === 200 && !names(pick(r.data)).includes('Office Printer'), `${r.status} ${names(pick(r.data || {}))}`);
        check(`${who}: … and no wholesale price`, !JSON.stringify(r.body).match(/b2bWholesalePrice|b2bBulkPricingSlabs/), 'checked');
    }
    const detail = await api(token, 'GET', `/products/${P_B2B}`);
    check(`${who}: B2B-only product page is 404`, detail.status === 404, detail.status);
    const both = await api(token, 'GET', `/products/${P_BOTH}`);
    check(`${who}: BOTH product opens without its wholesale price`, both.status === 200 && both.data.b2bWholesalePrice === undefined, both.status);
    const cmp = await api(token, 'GET', `/products/compare?ids=${P_B2B},${P_B2C}`);
    check(`${who}: compare leaves the B2B-only product out`, cmp.status === 200 && !names(cmp.data?.products).includes('Office Printer'), `${cmp.status} ${names(cmp.data?.products)}`);
}
for (const [who, token] of [['B2B admin', TA], ['B2B employee', TE]]) {
    const r = await api(token, 'GET', '/products');
    check(`${who}: sees the B2B-only product`, names(r.data?.products).includes('Office Printer'), names(r.data?.products));
    const d = await api(token, 'GET', `/products/${P_B2B}`);
    check(`${who}: gets the wholesale price`, d.status === 200 && d.data.b2bWholesalePrice === 10000, d.data?.b2bWholesalePrice);
}
{
    const expired = jwt.sign({ id: String(ADMIN), role: 'b2bAdmin', exp: Math.floor(Date.now() / 1000) - 10 }, process.env.JWT_SECRET);
    const r = await api(expired, 'GET', `/products/${P_B2B}`);
    check('Business buyer with an expired token still sees their catalogue', r.status === 200, r.status);
    const forged = jwt.sign({ id: String(ADMIN), role: 'b2bAdmin' }, 'not-the-secret');
    const f = await api(forged, 'GET', `/products/${P_B2B}`);
    check('A forged token sees nothing extra', f.status === 404, f.status);
}
const addr = { name: 'Chitra', email: 'chitra@example.com', phone: '9000000012', address: '1 MG Road', city: 'Pune', state: 'Maharashtra', zipCode: '411001', country: 'India' };
{
    const r = await api(TC, 'POST', '/user/orders', { items: [{ productId: String(P_B2B), quantity: 1 }], shippingAddress: addr, paymentMethod: 'cod' });
    check('B2C customer cannot order a B2B-only product', r.status === 400 && /business accounts only/.test(r.body?.message), `${r.status} ${r.body?.message}`);
    check('… and no order or stock change happened', !(await M.Order.exists({ userId: CUST })) && (await M.Product.findById(P_B2B).lean()).stockQuantity === 100, 'checked');
    const ok = await api(TC, 'POST', '/user/orders', { items: [{ productId: String(P_B2C), quantity: 1 }], shippingAddress: addr, paymentMethod: 'cod' });
    check('B2C customer can still order a B2C product', ok.status === 201, `${ok.status} ${ok.body?.message}`);
    const biz = await api(TA, 'POST', '/user/orders', { items: [{ productId: String(P_B2B), quantity: 1 }], shippingAddress: addr, paymentMethod: 'cod' });
    check('B2B admin can order the B2B-only product', biz.status === 201, `${biz.status} ${biz.body?.message}`);
}

// 2. Company record per role
const secret = /50100123456789|HDFC0001234|qa@hdfc|Secret Signatory|cheque\.pdf|owner-secret/;
{
    const e = await api(TE, 'GET', '/b2b-user/admin/company');
    check('Employee gets the company name and address', e.status === 200 && e.data.companyName === 'QA Traders', e.status);
    check('Employee gets no bank details, signatory or documents', !secret.test(JSON.stringify(e.body)), Object.keys(e.data || {}));
    const a = await api(TA, 'GET', '/b2b-user/admin/company');
    check('Admin still gets the bank details', a.data?.bankDetails?.accountNumber === '50100123456789', a.status);
    check('Admin does not get the owner secret key', !('ownerSecretKey' in (a.data || {})), Object.keys(a.data || {}));
    const login = await api(null, 'POST', '/b2b-user/auth/login', { email: 'ravi@example.com', password: 'Test@1234' });
    check('Employee login works', login.status === 200, `${login.status} ${login.body?.message}`);
    check('Employee login response carries no bank details or documents', !secret.test(JSON.stringify(login.body)), Object.keys(login.data?.company || {}));
    const adminLogin = await api(null, 'POST', '/b2b-user/auth/login', { email: 'asha@example.com', password: 'Test@1234' });
    check('Admin login response has no owner secret key', adminLogin.status === 200 && !JSON.stringify(adminLogin.body).includes('owner-secret'), adminLogin.status);
}

// 3. Past delivery dates
const rfqBody = (date) => ({ title: 'Laptops', productId: String(P_BOTH), quantity: 10, targetPrice: 9000, expectedDeliveryDate: date, status: 'Draft' });
{
    const past = await api(TA, 'POST', '/b2b-user/admin/rfq', rfqBody('2020-01-01'));
    check('RFQ with a past delivery date is refused', past.status === 400 && /past/.test(past.body?.message), `${past.status} ${past.body?.message}`);
    const none = await api(TA, 'POST', '/b2b-user/admin/rfq', rfqBody(''));
    check('RFQ without a date is fine', none.status === 201, `${none.status} ${none.body?.message}`);
    const future = await api(TA, 'POST', '/b2b-user/admin/rfq', rfqBody('2099-01-01'));
    check('RFQ with a future date is fine', future.status === 201, `${future.status} ${future.body?.message}`);
    const id = future.data?._id;
    const edit = await api(TA, 'PUT', `/b2b-user/admin/rfq/${id}`, { expectedDeliveryDate: '2020-01-01' });
    check('Editing the date into the past is refused', edit.status === 400, `${edit.status} ${edit.body?.message}`);
    await M.RFQ.collection.updateOne({ _id: new mongoose.Types.ObjectId(id) }, { $set: { expectedDeliveryDate: new Date('2020-01-01') } });
    const submit = await api(TA, 'POST', `/b2b-user/admin/rfq/${id}/submit`);
    check('A draft whose date has passed cannot be submitted as is', submit.status === 400 && /past/.test(submit.body?.message), `${submit.status} ${submit.body?.message}`);
}

// 4. RFQ order address
{
    const { createRfqOrder } = await imp('services/rfqOrder.service.js');
    const company = await M.B2BCompany.findById(COMPANY);
    const err = await createRfqOrder({ company }).then(() => null, (e) => e);
    check('No RFQ order is created while city/state/PIN are missing', err?.statusCode === 400 && /city, state, PIN code missing/.test(err.message), err?.message);
    const bad = await api(TA, 'PUT', '/b2b-user/admin/company', { addressDetails: { pincode: '000000' } });
    check('An impossible PIN code is refused', bad.status === 400, `${bad.status} ${bad.body?.message}`);
    const emp = await api(TE, 'PUT', '/b2b-user/admin/company', { addressDetails: { city: 'Elsewhere' } });
    check('An employee cannot change the company address', emp.status === 403, emp.status);
    // This company has no companyType, like older accounts; the form sends it as ''.
    const ok = await api(TA, 'PUT', '/b2b-user/admin/company', { companyType: '', addressDetails: { city: 'Pune', state: 'Maharashtra', pincode: '411001' } });
    check('Admin can save city, state and PIN', ok.status === 200 && ok.data.addressDetails?.pincode === '411001', `${ok.status} ${ok.body?.message}`);
    const { companyShippingAddress } = await imp('services/rfqOrder.service.js');
    const address = companyShippingAddress(await M.B2BCompany.findById(COMPANY));
    check('The RFQ shipping address is now complete', address.city === 'Pune' && address.state === 'Maharashtra' && address.zipCode === '411001', address);
}

// 5. Activity feed
{
    await ins(M.WalletRequest, { requestNumber: 'WR-1', companyId: COMPANY, employeeId: EMP, amount: 3000, reason: 'cables', status: 'pending' });
    const other = new mongoose.Types.ObjectId();
    await ins(M.WalletRequest, { requestNumber: 'WR-OTHER', companyId: other, employeeId: new mongoose.Types.ObjectId(), amount: 1, reason: 'x', status: 'pending' });
    const r = await api(TA, 'GET', '/b2b-user/admin/activity-logs');
    const text = JSON.stringify(r.data);
    check('Admin sees the company order in the feed', r.status === 200 && /Placed order ORD-/.test(text), r.status);
    check('… the RFQ', /Raised RFQ/.test(text), 'checked');
    check('… the wallet request and the employee', /WR-1/.test(text) && /Joined the company/.test(text), 'checked');
    check('… nothing from another company or from a B2C customer', !/WR-OTHER|Chitra/.test(text), 'checked');
    const e = await api(TE, 'GET', '/b2b-user/admin/activity-logs');
    check('Employees cannot read the feed', e.status === 403, e.status);
}

// 6. Default wallet limit
{
    const r = await api(TA, 'GET', '/wallet/settings');
    check('Default maximum wallet balance is ₹10,00,000', r.status === 200 && r.data.maxBalance === 1000000, r.data);
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
