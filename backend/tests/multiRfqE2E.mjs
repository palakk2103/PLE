// Usage (from /backend): node tests/multiRfqE2E.mjs
// Procurement Requirements §3, §12.1, §15 (Phase 4): Multi-item RFQ.
//  - RFQ cart: add / edit / remove lines; one master RFQ with line IDs (Test 2: 8 products, 1 vendor)
//  - each line routed only to its seller; vendors see only their lines (Test 3: 3 vendors)
//  - package quotations only by authorised vendors; partial quantities; versioned revisions
//  - per-line awards to different vendors → one PO + one order per vendor award
//  - duplicate submit / double award / over-award guards; history and audit log kept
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
process.env.MONGO_URI = mem.getUri('ple_multi_rfq');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
(await imp('config/socket.js')).initSocket(server);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Admin', 'Vendor', 'Product', 'Category', 'Notification', 'B2BCompany', 'ManagedShop', 'PurchaseOrder', 'Order', 'MultiItemRFQ', 'RfqCart', 'CompanyPO', 'POSignatory']) M[n] = (await imp(`models/${n}.model.js`)).default;
for (const n of ['Order', 'PurchaseOrder', 'MultiItemRFQ', 'RfqCart']) await M[n].init();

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
const COMPANY = await ins(M.B2BCompany, { companyName: 'Acme Traders', businessEmail: 'acme@example.com', businessPhone: '9000000099', companyAddress: '1 Industrial Area', addressDetails: { city: 'Pune', state: 'Maharashtra', pincode: '411001' }, verificationStatus: 'Approved', status: 'Active' });
const OTHER_CO = await ins(M.B2BCompany, { companyName: 'Other Co', businessEmail: 'other@example.com', verificationStatus: 'Approved', status: 'Active' });
const B2B_ADMIN = await ins(M.User, { name: 'Asha Admin', email: 'asha@example.com', password: pw, role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' });
const EMP = await ins(M.User, { name: 'Ravi Staff', email: 'ravi@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000011' });
const NOPERM = await ins(M.User, { name: 'Nina NoRFQ', email: 'nina@example.com', password: pw, role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000013', b2bPermissions: { rfq: false } });
const OTHER_ADMIN = await ins(M.User, { name: 'Otto Other', email: 'otto@example.com', password: pw, role: 'b2bAdmin', companyId: OTHER_CO, isActive: true, isVerified: true, phone: '9000000012' });
const ADMIN = await ins(M.Admin, { name: 'Meera Kapoor', email: 'meera@example.com', password: pw, role: 'admin', isActive: true, status: 'active' });
const mkVendor = (name, state) => ins(M.Vendor, { name: `${name} Owner`, storeName: name, email: `${name.replace(/\s/g, '').toLowerCase()}@example.com`, password: pw, status: 'approved', isVerified: true, isActive: true, phone: '9800000000', address: { state } });
const V1 = await mkVendor('Volt Supplies', 'Maharashtra');
const V2 = await mkVendor('Lumen Lighting', 'Karnataka');
const V3 = await mkVendor('Cable Kings', 'Maharashtra');
const SHOP = await ins(M.ManagedShop, { name: 'PLE Electronics Hub', status: 'active' });
const CAT = await ins(M.Category, { name: 'Electricals', slug: 'electricals', isActive: true });
const mkProduct = (name, extra) => ins(M.Product, { name, slug: name.toLowerCase().replace(/\s/g, '-'), price: 500, stockQuantity: 1000, isActive: true, isVisible: true, approvalStatus: 'approved', categoryId: CAT, ...extra });
const V1_PRODUCTS = [];
for (let i = 1; i <= 8; i++) V1_PRODUCTS.push(await mkProduct(`Volt Item ${i}`, { vendorId: V1 }));
const P_V2 = await mkProduct('LED Panel', { vendorId: V2 });
const P_V3 = await mkProduct('Copper Cable', { vendorId: V3 });
const P_SHOP = await mkProduct('Hub Router', { shopId: SHOP, listingType: 'admin_managed_listing' });
const P_HIDDEN = await mkProduct('Withdrawn Thing', { vendorId: V1, isActive: false });

const tok = (id, role, extra = {}) => signAccessToken({ id: String(id), role, ...extra });
const T = {
    b2bAdmin: tok(B2B_ADMIN, 'b2bAdmin', { email: 'asha@example.com', companyId: String(COMPANY) }),
    emp: tok(EMP, 'b2bEmployee', { email: 'ravi@example.com', companyId: String(COMPANY) }),
    noperm: tok(NOPERM, 'b2bEmployee', { email: 'nina@example.com', companyId: String(COMPANY) }),
    otherCo: tok(OTHER_ADMIN, 'b2bAdmin', { email: 'otto@example.com', companyId: String(OTHER_CO) }),
    v1: tok(V1, 'vendor'), v2: tok(V2, 'vendor'), v3: tok(V3, 'vendor'),
    admin: tok(ADMIN, 'admin'),
};
const delivery = { address: '7 Plant Road', city: 'Pune', state: 'Maharashtra', zipCode: '411019', requiredBy: new Date(Date.now() + 20 * 86400000).toISOString() };
const B = '/b2b-user/admin';
console.log('In-memory DB ready.\n');

// ── 1. RFQ cart
console.log('— RFQ cart');
{
    const n = await api(T.noperm, 'GET', `${B}/rfq-cart`);
    check('Employee without RFQ permission cannot use the RFQ cart', n.status === 403, n.status);
    const bad = await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(V1_PRODUCTS[0]), quantity: 0 });
    check('Quantity must be at least 1', bad.status === 400, bad.body?.message);
    const hidden = await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_HIDDEN), quantity: 2 });
    check('Inactive product cannot be added', hidden.status === 400, hidden.body?.message);
    const cust = await api(tok(V1, 'vendor'), 'GET', `${B}/rfq-cart`);
    check('A vendor token cannot use the B2B RFQ cart', [401, 403].includes(cust.status), cust.status);
    for (const [i, p] of V1_PRODUCTS.entries()) await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(p), quantity: 10 + i, specifications: `Spec ${i + 1}`, configuration: i === 0 ? '3-phase, 415V' : undefined });
    let cart = await api(T.emp, 'GET', `${B}/rfq-cart`);
    check('Eight products in the cart, each with seller shown', cart.data.count === 8 && cart.data.items.every((it) => it.sellerName === 'Volt Supplies' && it.available), cart.data.count);
    const again = await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(V1_PRODUCTS[0]), quantity: 50, specifications: 'Updated spec' });
    check('Adding the same product again updates its line instead of duplicating it', again.data.count === 8 && again.data.items[0].quantity === 50 && again.data.items[0].specifications === 'Updated spec', again.data.items[0]);
    const ed = await api(T.emp, 'PUT', `${B}/rfq-cart/items/${V1_PRODUCTS[1]}`, { quantity: 25, instructions: 'Pack separately' });
    check('Edit a line: quantity and instructions', ed.data.items[1].quantity === 25 && ed.data.items[1].instructions === 'Pack separately', ed.data.items[1]);
    await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V2), quantity: 3 });
    const rm = await api(T.emp, 'DELETE', `${B}/rfq-cart/items/${P_V2}`);
    check('Remove a line', rm.data.count === 8, rm.data.count);
    const adminCart = await api(T.b2bAdmin, 'GET', `${B}/rfq-cart`);
    check("Each user has their own cart (admin's is empty)", adminCart.data.count === 0, adminCart.data.count);
}

// ── 2. Test 2: eight products from one vendor → one master RFQ with eight lines
console.log('\n— Test 2: one master RFQ, eight lines, one vendor');
let R2;
{
    const noTitle = await api(T.emp, 'POST', `${B}/multi-rfq`, { delivery });
    check('Title is required', noTitle.status === 400, noTitle.body?.message);
    const noAddr = await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'Plant expansion', delivery: { city: 'Pune' } });
    check('Delivery address is required', noAddr.status === 400, noAddr.body?.message);
    const body = { title: 'Plant expansion', delivery, paymentPreference: '30 days credit', commonInstructions: 'Deliver to gate 2', submissionKey: 'sub-test2-1' };
    const [a, b] = await Promise.all([api(T.emp, 'POST', `${B}/multi-rfq`, body), api(T.emp, 'POST', `${B}/multi-rfq`, body)]);
    const created = [a, b].find((r) => r.status === 201) || a;
    R2 = created.data;
    check('Double submit creates exactly one master RFQ', (await M.MultiItemRFQ.countDocuments({ companyId: COMPANY })) === 1 && [a, b].filter((r) => r.status === 201).length <= 1, [a.status, b.status]);
    check('One master reference and eight line IDs', /^MRFQ-\d{8}-[A-Z0-9]{4}$/.test(R2.masterRfqId) && R2.lines.length === 8 && R2.lines.every((l, i) => l.lineId === `${R2.masterRfqId}-L${i + 1}`), R2.masterRfqId);
    check('Each line keeps its own quantity, configuration and specification', R2.lines[0].quantity === 50 && R2.lines[0].configuration === '3-phase, 415V' && R2.lines[1].instructions === 'Pack separately' && R2.lines[7].specifications === 'Spec 8', R2.lines[0]);
    check('All lines routed to the product seller', R2.lines.every((l) => String(l.vendorId) === String(V1) && l.sellerType === 'vendor' && l.categoryName === 'Electricals'), R2.lines.map((l) => l.sellerName));
    check('Common info saved; contact defaults to the submitter', R2.title === 'Plant expansion' && R2.contact.name === 'Ravi Staff' && R2.createdBy.role === 'b2bEmployee' && R2.paymentPreference === '30 days credit', R2.contact);
    const resubmit = await api(T.emp, 'POST', `${B}/multi-rfq`, body);
    check('Retry with the same submission key returns the same RFQ', resubmit.status === 200 && resubmit.data.duplicate && resubmit.data.masterRfqId === R2.masterRfqId, resubmit.status);
    const cart = await api(T.emp, 'GET', `${B}/rfq-cart`);
    check('Cart is cleared after submission', cart.data.count === 0, cart.data.count);
    const empty = await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'X', delivery });
    check('Empty cart cannot be submitted', empty.status === 400, empty.body?.message);
    const notesV1 = await M.Notification.countDocuments({ recipientId: V1, title: 'New Multi-item RFQ' });
    check('Vendor notified once for its eight lines', notesV1 === 1, notesV1);
    const vlist = await api(T.v1, 'GET', '/vendor/multi-rfq');
    check('Vendor sees the RFQ with its eight lines', vlist.data.items.length === 1 && vlist.data.items[0].lineCount === 8, vlist.data.items[0]);
    const v2list = await api(T.v2, 'GET', '/vendor/multi-rfq');
    check('Unrelated vendor does not see it', v2list.data.items.length === 0, v2list.data.items.length);
}

// ── 3. Test 3: three vendors (+ a PLE line) → each sees only its lines
console.log('\n— Test 3: routing per line across vendors');
let R3;
{
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(V1_PRODUCTS[0]), quantity: 100 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(V1_PRODUCTS[1]), quantity: 40 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V2), quantity: 60 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V3), quantity: 500 });
    await api(T.b2bAdmin, 'POST', `${B}/rfq-cart/items`, { productId: String(P_SHOP), quantity: 5 });
    const badPkg = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq`, { title: 'Office fit-out', delivery, packageVendorIds: [String(new mongoose.Types.ObjectId())] });
    check('Only vendors in the RFQ can be authorised for the package', badPkg.status === 400, badPkg.body?.message);
    const r = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq`, { title: 'Office fit-out', delivery, packageVendorIds: [String(V1)] });
    R3 = r.data;
    check('Master RFQ with five lines across three vendors and PLE', r.status === 201 && R3.lines.length === 5 && R3.lines[4].sellerType === 'admin' && R3.lines[4].sellerName === 'PLE Electronics Hub', R3.lines.map((l) => l.sellerName));

    const v2 = await api(T.v2, 'GET', `/vendor/multi-rfq/${R3.masterRfqId}`);
    check('Vendor 2 sees only its own line', v2.status === 200 && v2.data.lines.length === 1 && v2.data.lines[0].productName === 'LED Panel' && !v2.data.packageAuthorised, v2.data.lines.map((l) => l.productName));
    const v3 = await api(T.v3, 'GET', `/vendor/multi-rfq/${R3._id}`);
    check('Vendor 3 sees only its own line', v3.data.lines.length === 1 && v3.data.lines[0].productName === 'Copper Cable', v3.data.lines.map((l) => l.productName));
    const v1 = await api(T.v1, 'GET', `/vendor/multi-rfq/${R3._id}`);
    check('Package-authorised vendor 1 sees all lines', v1.data.packageAuthorised && v1.data.lines.length === 5, v1.data.lines.length);
    check("Other sellers' identities are masked for the package vendor", v1.data.lines.filter((l) => l.otherSeller).every((l) => l.sellerName === 'Another seller' && !l.vendorId) && v1.data.lines.filter((l) => l.otherSeller).length === 3, v1.data.lines.map((l) => l.sellerName));
    const v2Other = await api(T.v2, 'GET', `/vendor/multi-rfq/${R2._id}`);
    check('Vendor cannot open an RFQ with none of its lines', v2Other.status === 404, v2Other.status);
    const n2 = await M.Notification.find({ recipientId: V2 }).lean();
    check('Vendor 2 notified about 1 product only', n2.length === 1 && /1 of your product/.test(n2[0].message), n2.map((n) => n.message));
    const n1pkg = await M.Notification.countDocuments({ recipientId: V1, title: 'Package quotation invited' });
    check('Package vendor told about the package invitation', n1pkg === 1, n1pkg);
    const otherCo = await api(T.otherCo, 'GET', `${B}/multi-rfq/${R3._id}`);
    check('Another company cannot open the RFQ', otherCo.status === 404, otherCo.status);
    const list = await api(T.b2bAdmin, 'GET', `${B}/multi-rfq`);
    check('Company list shows both RFQs to the company admin', list.data.total === 2, list.data.total);
}

const L = (i) => R3.lines[i].lineId; // 0,1 → V1   2 → V2   3 → V3   4 → PLE

// ── 4. quotations
console.log('\n— Quotations: own lines, partial, package, revision, PLE');
let QV2, QV3, QV1pkg, QPLE;
{
    const steal = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(3), unitPrice: 10 }] });
    check("Vendor cannot quote another vendor's line", steal.status === 403, steal.body?.message);
    const over = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2), quotedQty: 61, unitPrice: 900 }] });
    check('Quoted quantity cannot exceed the requested quantity', over.status === 400, over.body?.message);
    const noPrice = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2) }] });
    check('A unit price is required', noPrice.status === 400, noPrice.body?.message);
    const q1 = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2), unitPrice: 1000, gstRate: 18 }], deliveryCharge: 500, deliveryTime: '7 days', warranty: '2 years' });
    check('Vendor 2 quotes its line', q1.status === 201 && q1.data.quotations.length === 1 && q1.data.quotations[0].total === 71300, q1.data.quotations[0]?.total);
    const q2 = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2), unitPrice: 950, gstRate: 18 }], deliveryCharge: 500, deliveryTime: '7 days' });
    QV2 = q2.data.quotations.find((q) => q.status === 'active');
    check('Revision creates v2 and supersedes v1 (history kept)', q2.data.quotations.length === 2 && q2.data.quotations[0].status === 'superseded' && QV2.version === 2 && QV2.total === round(60 * 950 * 1.18 + 500), q2.data.quotations.map((q) => `${q.version}:${q.status}`));
    const q3 = await api(T.v3, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(3), quotedQty: 300, unitPrice: 80, gstRate: 18 }], remarks: 'Only 300 m in stock' });
    QV3 = q3.data.quotations[0];
    check('Vendor 3 quotes a partial quantity (300 of 500)', q3.status === 201 && QV3.lines[0].quotedQty === 300 && QV3.kind === 'LINES', QV3?.lines?.[0]);
    const pkg = await api(T.v1, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, {
        lines: [
            { lineId: L(0), unitPrice: 200, gstRate: 18 },
            { lineId: L(1), unitPrice: 300, gstRate: 18 },
            { lineId: L(2), unitPrice: 990, gstRate: 18 },
            { lineId: L(3), unitPrice: 85, gstRate: 18 },
        ],
        deliveryCharge: 1000, validUntil: new Date(Date.now() + 10 * 86400000).toISOString(),
    });
    QV1pkg = pkg.data.quotations[0];
    check('Authorised vendor submits a complete-package quotation', pkg.status === 201 && QV1pkg.kind === 'PACKAGE' && QV1pkg.lines.length === 4, QV1pkg?.kind);
    check('Vendor sees only its own quotations', pkg.data.quotations.every((q) => String(q.vendorId) === String(V1)), pkg.data.quotations.length);
    const v1view = await api(T.v1, 'GET', `/vendor/multi-rfq/${R3._id}`);
    check("Package vendor cannot tell whether competitors quoted other sellers' lines", v1view.data.lines.filter((l) => l.otherSeller).every((l) => l.status === 'Open'), v1view.data.lines.map((l) => l.status));
    const v2view = await api(T.v2, 'GET', `/vendor/multi-rfq/${R3._id}`);
    check("Vendor 2 never sees other vendors' prices", v2view.data.quotations.every((q) => String(q.vendorId) === String(V2)) && v2view.data.quotations.length === 2, v2view.data.quotations.length);
    const vendorOnPle = await api(T.v3, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(4), unitPrice: 1 }] });
    check("Vendor cannot quote PLE's line", vendorOnPle.status === 403, vendorOnPle.status);
    const adminOnVendor = await api(T.admin, 'POST', `/admin/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2), unitPrice: 1 }] });
    check("PLE Admin cannot quote a vendor's line", adminOnVendor.status === 403, adminOnVendor.status);
    const ple = await api(T.admin, 'POST', `/admin/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(4), unitPrice: 4500, gstRate: 18 }], deliveryTime: '3 days' });
    QPLE = ple.data.quotations.find((q) => q.sellerType === 'admin');
    check('PLE Admin quotes the PLE line', ple.status === 201 && QPLE.sellerName === 'PLE' && QPLE.total === 26550, QPLE?.total);
    const adminList = await api(T.admin, 'GET', '/admin/multi-rfq?pleLines=true');
    check('Admin monitor lists RFQs with PLE lines', adminList.data.items.length === 1 && adminList.data.items[0].masterRfqId === R3.masterRfqId, adminList.data.items.length);
    const empAdminView = await api(T.emp, 'GET', `${B}/multi-rfq/${R3._id}`);
    check('Company sees every quotation side by side', empAdminView.data.quotations.length === 5 && empAdminView.data.status === 'Quotations Received' && empAdminView.data.lines.every((l) => l.status === 'Quoted'), empAdminView.data.quotations.length);
    const wd = await api(T.v3, 'POST', `/vendor/multi-rfq/${R3._id}/quotations/${QV3.quotationId}/withdraw`);
    const re = await api(T.v3, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(3), quotedQty: 300, unitPrice: 80, gstRate: 18 }] });
    QV3 = re.data.quotations.find((q) => q.status === 'active');
    check('Withdraw and re-quote keep both records', wd.status === 200 && re.data.quotations.length === 2 && re.data.quotations[0].status === 'withdrawn' && QV3.version === 2, re.data.quotations.map((q) => q.status));
}
function round(n) { return Math.round(n * 100) / 100; }

// ── 5. awards → POs
console.log('\n— Awards: per line to different vendors, one PO per vendor award');
{
    const empAward = await api(T.emp, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(2), quotationId: QV2.quotationId }] });
    check('Employees cannot award (company admin only)', empAward.status === 403, empAward.status);
    const old = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(2), quotationId: `${R3.masterRfqId}-Q1` }] });
    check('A superseded quotation cannot be awarded', old.status === 409, old.body?.message);
    const tooMany = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(3), quotationId: QV3.quotationId, quantity: 301 }] });
    check('Cannot award more than the vendor quoted', tooMany.status === 400, tooMany.body?.message);
    const notQuoted = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(0), quotationId: QV2.quotationId }] });
    check('Cannot award a line from a quotation that did not quote it', notQuoted.status === 400, notQuoted.body?.message);

    // Split: V1 lines from the package; LED panel to V2; copper cable 300 from V3 + 200 from V1's package; router to PLE.
    const awardBody = {
        awards: [
            { lineId: L(0), quotationId: QV1pkg.quotationId },
            { lineId: L(1), quotationId: QV1pkg.quotationId },
            { lineId: L(2), quotationId: QV2.quotationId },
            { lineId: L(3), quotationId: QV3.quotationId, quantity: 300 },
            { lineId: L(3), quotationId: QV1pkg.quotationId, quantity: 200 },
        ],
        note: 'Best price per line',
    };
    const [a1, a2] = await Promise.all([api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, awardBody), api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, awardBody)]);
    const ok = [a1, a2].filter((r) => r.status === 200);
    check('Two simultaneous award clicks → only one succeeds', ok.length === 1 && [a1, a2].some((r) => [400, 409].includes(r.status)), [a1.status, a2.status]);
    const res = ok[0].data;
    check('Three vendor awards created (V1, V2, V3)', res.awards.length === 3 && new Set(res.awards.map((a) => String(a.vendorId))).size === 3, res.awards.map((a) => a.sellerName));
    const pos = await M.PurchaseOrder.find({ multiRfqId: R3._id }).lean();
    check('One PO per vendor award, linked to the master RFQ', pos.length === 3 && pos.every((p) => p.sourceType === 'MultiRFQ' && p.multiRfqRef === R3.masterRfqId && p.awardId && String(p.companyId) === String(COMPANY)), pos.map((p) => p.poNumber));
    const poV1 = pos.find((p) => String(p.vendorId) === String(V1));
    check('V1 PO carries its awarded lines only (two own + 200 cable)', poV1.lineItems.length === 3 && poV1.lineItems.find((l) => l.lineId === L(3)).qty === 200 && poV1.pricing.deliveryCharge === 1000, poV1.lineItems.map((l) => `${l.name}×${l.qty}`));
    check('PO total = awarded lines + GST + delivery', poV1.pricing.total === round((100 * 200 + 40 * 300 + 200 * 85) * 1.18 + 1000), poV1.pricing.total);
    const orders = await M.Order.find({ multiRfqId: R3._id }).lean();
    check('One order per award, awaiting online payment, linked to its PO', orders.length === 3 && orders.every((o) => o.orderType === 'rfq' && o.awaitingPayment === true && o.paymentStatus === 'pending' && pos.some((p) => String(p.orderId) === String(o._id))), orders.map((o) => o.total));
    const oV2 = orders.find((o) => String(o.vendorItems[0].vendorId) === String(V2));
    check('Inter-state award (Karnataka → Maharashtra) charges IGST', oV2.items[0].supplyType === 'INTER_STATE' && oV2.shippingAddress.city === 'Pune' && oV2.shippingAddress.address === '7 Plant Road', oV2.items[0].supplyType);

    const after = (await api(T.b2bAdmin, 'GET', `${B}/multi-rfq/${R3._id}`)).data;
    const lineSt = after.lines.map((l) => l.status);
    check('Awarded lines marked Awarded; PLE line still open', lineSt.slice(0, 4).every((s) => s === 'Awarded') && lineSt[4] === 'Quoted' && after.lines[3].awardedQty === 500, lineSt);
    check('Master RFQ is Partially Awarded', after.status === 'Partially Awarded', after.status);
    check('Quotation statuses: V2 and V3 awarded; V1 package partially awarded (its LED panel price lost to V2)', after.quotations.find((q) => q.quotationId === QV2.quotationId).status === 'awarded' && after.quotations.find((q) => q.quotationId === QV3.quotationId).status === 'awarded' && after.quotations.find((q) => q.quotationId === QV1pkg.quotationId).status === 'partially_awarded', after.quotations.map((q) => `${q.quotationId.split('-').pop()}:${q.status}`));
    check('Award recorded in the audit log with POs', after.auditLog.some((e) => e.action === 'AWARDED' && /PO-MR-/.test(e.note)), after.auditLog.map((e) => e.action));

    const again = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(2), quotationId: QV2.quotationId }] });
    check('An awarded line cannot be awarded again', again.status === 409, again.body?.message);
    const reQuote = await api(T.v2, 'POST', `/vendor/multi-rfq/${R3._id}/quotations`, { lines: [{ lineId: L(2), unitPrice: 800 }] });
    check('Vendor cannot re-quote an awarded line', reQuote.status === 409, reQuote.body?.message);

    const vpo = await api(T.v2, 'GET', '/vendor/b2b/purchase-orders');
    const vpoRows = vpo.data?.purchaseOrders || vpo.data?.items || vpo.data || [];
    check('Vendor 2 sees its PO in its purchase orders', vpo.status === 200 && JSON.stringify(vpoRows).includes(pos.find((p) => String(p.vendorId) === String(V2)).poNumber), vpo.status);
    const v2Detail = (await api(T.v2, 'GET', `/vendor/multi-rfq/${R3._id}`)).data;
    check('Vendor 2 sees only its own award', v2Detail.awards.length === 1 && String(v2Detail.awards[0].vendorId) === String(V2), v2Detail.awards.length);
    const v2Notes = await M.Notification.countDocuments({ recipientId: V2, title: 'Multi-item RFQ awarded' });
    check('Awarded vendor notified', v2Notes === 1, v2Notes);
    const companyPos = await api(T.b2bAdmin, 'GET', `${B}/purchase-orders`);
    check('Company purchase-order list includes the Multi-RFQ POs', companyPos.status === 200 && pos.every((p) => JSON.stringify(companyPos.data).includes(p.poNumber)), companyPos.status);

    // PLE line awarded last → master RFQ fully Awarded, fourth PO.
    const plAward = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/award`, { awards: [{ lineId: L(4), quotationId: QPLE.quotationId }] });
    check('PLE line awarded → its own PO; RFQ fully Awarded', plAward.status === 200 && plAward.data.awards[0].sellerType === 'admin' && plAward.data.rfq.status === 'Awarded' && (await M.PurchaseOrder.countDocuments({ multiRfqId: R3._id })) === 4, plAward.data?.rfq?.status);
    const plOrder = await M.Order.findOne({ multiRfqId: R3._id, 'vendorItems.vendorId': SHOP }).lean();
    check('PLE award order goes to the managed shop', !!plOrder, !!plOrder);
    const closeAwarded = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R3._id}/close`);
    check('A fully awarded RFQ cannot be closed again', closeAwarded.status === 409, closeAwarded.status);
}

// ── 6. partial award + close; cancel with no awards
console.log('\n— Close and cancel');
{
    const qa = await api(T.v1, 'POST', `/vendor/multi-rfq/${R2._id}/quotations`, { lines: R2.lines.slice(0, 3).map((l) => ({ lineId: l.lineId, unitPrice: 100 })), validUntil: new Date(Date.now() + 86400000).toISOString() });
    if (qa.status !== 201) console.log('quote failed:', qa.status, qa.body?.message);
    const q = qa.data.quotations[0];
    check('Vendor quotes 3 of its 8 lines', qa.status === 201 && q.lines.length === 3, q?.lines?.length);
    const aw = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R2._id}/award`, { awards: [{ lineId: R2.lines[0].lineId, quotationId: q.quotationId, quantity: 20 }] });
    check('Partial-quantity award (20 of 50)', aw.status === 200 && aw.data.rfq.lines[0].status === 'Partially Awarded' && aw.data.rfq.lines[0].awardedQty === 20, aw.data?.rfq?.lines?.[0]?.status);
    const aw2 = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R2._id}/award`, { awards: [{ lineId: R2.lines[0].lineId, quotationId: q.quotationId, quantity: 31 }] });
    check('Remaining award limited to what is left of the quote (30)', aw2.status === 400, aw2.body?.message);
    const aw3 = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R2._id}/award`, { awards: [{ lineId: R2.lines[0].lineId, quotationId: q.quotationId, quantity: 30 }] });
    check('Second award from the same quotation → second PO, no repeated delivery charge', aw3.status === 200 && aw3.data.awards[0].deliveryCharge === 0 && (await M.PurchaseOrder.countDocuments({ multiRfqId: R2._id })) === 2, aw3.data?.awards?.[0]?.poNumber);
    const empClose = await api(T.emp, 'POST', `${B}/multi-rfq/${R2._id}/close`);
    check('Employees cannot close an RFQ', empClose.status === 403, empClose.status);
    const cl = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${R2._id}/close`, { reason: 'Rest sourced elsewhere' });
    check('Close: unawarded lines become Not Awarded; RFQ Closed', cl.status === 200 && cl.data.status === 'Closed' && cl.data.lines.filter((l) => l.status === 'Not Awarded').length === 7 && cl.data.lines[0].status === 'Awarded', cl.data.lines.map((l) => l.status));
    const late = await api(T.v1, 'POST', `/vendor/multi-rfq/${R2._id}/quotations`, { lines: [{ lineId: R2.lines[5].lineId, unitPrice: 100 }] });
    check('No quotations after closing', late.status === 409, late.status);
    const pos = await M.PurchaseOrder.countDocuments({ multiRfqId: R2._id });
    check('Closing keeps the existing POs', pos === 2, pos);

    await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V2), quantity: 2 });
    const r = (await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'Small test', delivery })).data;
    const c = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/close`);
    check('Closing with no awards cancels the RFQ', c.data.status === 'Cancelled' && c.data.lines[0].status === 'Cancelled', c.data.status);
    const awC = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { awards: [{ lineId: r.lines[0].lineId, quotationId: 'x' }] });
    check('A cancelled RFQ cannot be awarded', awC.status === 409, awC.status);
}

// ── 7. expired quotation
console.log('\n— Expired quotation');
{
    await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V3), quantity: 10 });
    const r = (await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'Cable top-up', delivery })).data;
    const q = (await api(T.v3, 'POST', `/vendor/multi-rfq/${r._id}/quotations`, { lines: [{ lineId: r.lines[0].lineId, unitPrice: 90 }], validUntil: new Date(Date.now() + 60000).toISOString() })).data.quotations[0];
    await M.MultiItemRFQ.updateOne({ _id: r._id }, { $set: { 'quotations.0.validUntil': new Date(Date.now() - 1000) } });
    const aw = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { awards: [{ lineId: r.lines[0].lineId, quotationId: q.quotationId }] });
    check('An expired quotation cannot be awarded', aw.status === 409 && /expired/.test(aw.body?.message), aw.body?.message);
    const past = await api(T.v3, 'POST', `/vendor/multi-rfq/${r._id}/quotations`, { lines: [{ lineId: r.lines[0].lineId, unitPrice: 90 }], validUntil: new Date(Date.now() - 86400000).toISOString() });
    check('Validity date must be in the future', past.status === 400, past.body?.message);
}

// ── 8. company Purchase Order on awards
console.log('\n— Company Purchase Order on awards');
{
    await M.B2BCompany.updateOne({ _id: COMPANY }, { $set: { poRequired: true } });
    const SIG = await ins(M.POSignatory, { companyId: COMPANY, fullName: 'Dev Director', designation: 'Director', authorityBasis: 'board_resolution', effectiveFrom: new Date(Date.now() - 86400000), verificationStatus: 'verified', approvalLimit: null, scope: { departments: [], poTypes: [] } });
    const CPO = await ins(M.CompanyPO, { companyId: COMPANY, plePoId: 'PLE-PO-MR1', poNumber: 'ACME/PO/88', title: 'Cabling', poType: 'standard', issueDate: new Date(Date.now() - 86400000), originalValue: 100000, reservedAmount: 0, consumedAmount: 0, signatoryId: SIG, usagePolicy: 'multi_use', lifecycleStatus: 'active', allocation: { mode: 'company' }, documents: [{ version: 1, url: 'https://example.com/po.pdf', sha256: 'x' }], purchaseScope: { vendorIds: [], categories: [] }, history: [] });
    await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V3), quantity: 100 });
    const r = (await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'PO-backed cable', delivery })).data;
    const q = (await api(T.v3, 'POST', `/vendor/multi-rfq/${r._id}/quotations`, { lines: [{ lineId: r.lines[0].lineId, unitPrice: 100, gstRate: 18 }] })).data.quotations[0];
    const body = { awards: [{ lineId: r.lines[0].lineId, quotationId: q.quotationId }] };
    const noPo = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, body);
    check('Company requires a PO: award without one is refused, nothing created', noPo.status === 400 && /Purchase Order/.test(noPo.body?.message) && (await M.PurchaseOrder.countDocuments({ multiRfqId: r._id })) === 0, noPo.body?.message);
    const withPo = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { ...body, companyPoId: String(CPO) });
    const order = await M.Order.findOne({ multiRfqId: r._id }).lean();
    const po = await M.CompanyPO.findById(CPO).lean();
    check('Award with a PO: order carries the company PO and its total is reserved', withPo.status === 200 && order?.companyPo?.poNumber === 'ACME/PO/88' && po.reservedAmount === 11800, [withPo.status, po.reservedAmount]);
    await M.B2BCompany.updateOne({ _id: COMPANY }, { $set: { poRequired: false } });
}

// ── 9. re-quote (negotiation)
console.log('\n— Re-quote');
{
    await api(T.emp, 'POST', `${B}/rfq-cart/items`, { productId: String(P_V3), quantity: 10 });
    const r = (await api(T.emp, 'POST', `${B}/multi-rfq`, { title: 'Re-quote cable', delivery })).data;
    const line = r.lines[0].lineId;
    const quote = (unitPrice, extra = {}) => api(T.v3, 'POST', `/vendor/multi-rfq/${r._id}/quotations`, { lines: [{ lineId: line, unitPrice, gstRate: 18 }], ...extra });
    const q1 = (await quote(100, { deliveryCharge: 50 })).data.quotations.at(-1);
    const ask = (token, qid, body) => api(token, 'POST', `${B}/multi-rfq/${r._id}/quotations/${qid}/requote`, body);
    const body = { message: 'Please reduce the price', targets: [{ lineId: line, targetPrice: 90 }] };
    const byEmp = await ask(T.emp, q1.quotationId, body);
    const byOther = await ask(T.otherCo, q1.quotationId, body);
    check('Only the own company admin can ask for a re-quote', byEmp.status === 403 && byOther.status === 404, [byEmp.status, byOther.status]);
    const empty = await ask(T.b2bAdmin, q1.quotationId, { message: ' ' });
    const badTarget = await ask(T.b2bAdmin, q1.quotationId, { message: 'x', targets: [{ lineId: line, targetPrice: -1 }] });
    check('A re-quote needs a message and a positive target', empty.status === 400 && badTarget.status === 400, [empty.status, badTarget.status]);
    const contact = await ask(T.b2bAdmin, q1.quotationId, { message: 'Call me on 9876543210' });
    check('Contact details in a re-quote message are blocked', contact.status === 422, contact.status);
    const asked = await ask(T.b2bAdmin, q1.quotationId, body);
    const seen = (await api(T.v3, 'GET', `/vendor/multi-rfq/${r._id}`)).data.quotations.at(-1);
    check('Vendor sees the pending request and target price', asked.status === 200 && seen.requote?.status === 'pending' && seen.requote.targets[0].targetPrice === 90, [asked.status, seen.requote?.status]);
    const twice = await ask(T.b2bAdmin, q1.quotationId, body);
    check('A second request while one is pending is refused', twice.status === 409, twice.status);
    const foreign = await api(T.v2, 'POST', `/vendor/multi-rfq/${r._id}/quotations/${q1.quotationId}/requote/decline`, {});
    check('Another vendor cannot answer it', foreign.status === 404, foreign.status);
    const declined = await api(T.v3, 'POST', `/vendor/multi-rfq/${r._id}/quotations/${q1.quotationId}/requote/decline`, { reply: 'This is our best price' });
    check('Vendor keeps its price', declined.status === 200 && declined.data.quotations.at(-1).requote.status === 'declined' && declined.data.quotations.at(-1).status === 'active', declined.status);
    await ask(T.b2bAdmin, q1.quotationId, body);
    const q2 = (await quote(90)).data.quotations;
    check('A new version answers the request and replaces the old one', q2[0].status === 'superseded' && q2[0].requote.status === 'answered' && q2[1].status === 'active' && q2[1].version === 2, q2.map((q) => q.status));

    // part award, then re-quote the rest: the old price must close
    const part = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { awards: [{ lineId: line, quotationId: q2[1].quotationId, quantity: 6 }] });
    const again = await ask(T.b2bAdmin, q2[1].quotationId, { message: 'Better price for the remaining 4?' });
    const q3 = (await quote(80)).data.quotations.at(-1);
    const old = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { awards: [{ lineId: line, quotationId: q2[1].quotationId, quantity: 4 }] });
    const fresh = await api(T.b2bAdmin, 'POST', `${B}/multi-rfq/${r._id}/award`, { awards: [{ lineId: line, quotationId: q3.quotationId, quantity: 4 }] });
    check('After a re-quote of a part-awarded quotation only the new price can be awarded', part.status === 200 && again.status === 200 && old.status === 409 && fresh.status === 200 && fresh.data.rfq.status === 'Awarded', [part.status, again.status, old.status, fresh.status]);
    const done = await ask(T.b2bAdmin, q3.quotationId, body);
    check('An awarded RFQ cannot be re-quoted', done.status === 409, done.status);
}

// ── 10. Direct RFQ: company admin reopens or rejects a locked price
console.log('\n— Direct RFQ re-negotiation / reject');
{
    const DirectRFQ = (await imp('models/DirectRFQ.model.js')).default;
    const mk = async (n) => String((await DirectRFQ.create({ directRfqId: `DRFQ-90000${n}`, employeeId: EMP, companyId: COMPANY, vendorId: V1, productId: V1_PRODUCTS[0], quantity: 10, targetPrice: 9, status: 'Pending Admin Approval', finalAgreedPrice: 10 }))._id);
    const a = await mk(1), b = await mk(2);
    const emp = await api(T.emp, 'POST', `${B}/rfq/${a}/request-renegotiation`, { message: 'lower' });
    const other = await api(T.otherCo, 'POST', `${B}/rfq/${a}/request-renegotiation`, { message: 'lower' });
    check('Direct RFQ: only the own company admin', emp.status === 403 && other.status === 404, [emp.status, other.status]);
    const re = await api(T.b2bAdmin, 'POST', `${B}/rfq/${a}/request-renegotiation`, { message: 'Please do 9' });
    const da = await DirectRFQ.findById(a).lean();
    check('Direct RFQ: re-negotiation reopens the price', re.status === 200 && da.status === 'Negotiating' && da.finalAgreedPrice == null && /Please do 9/.test(da.messages.at(-1).message), [re.status, da.status]);
    const no = await api(T.b2bAdmin, 'POST', `${B}/rfq/${b}/reject`, { notes: 'Too high' });
    const db = await DirectRFQ.findById(b).lean();
    check('Direct RFQ: reject closes it', no.status === 200 && db.status === 'Rejected', [no.status, db.status]);
    const again = await api(T.b2bAdmin, 'POST', `${B}/rfq/${b}/reject`, {});
    check('Direct RFQ: cannot reject twice', again.status === 400, again.status);
}

console.log(`\n${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail ? 1 : 0);
