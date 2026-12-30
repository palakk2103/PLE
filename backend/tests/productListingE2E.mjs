import express from 'express';
import http from 'http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'listing-test-secret';
process.env.NODE_ENV = 'test';
process.env.VENDOR_KYC_GATE = 'off';

import Admin from '../src/models/Admin.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Brand from '../src/models/Brand.model.js';
import Category from '../src/models/Category.model.js';
import Product from '../src/models/Product.model.js';
import vendorRoutes from '../src/modules/vendor/routes/vendor.routes.js';
import adminRoutes from '../src/modules/admin/routes/admin.routes.js';

const errorHandler = (err, req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Server error' });
};

const mem = await MongoMemoryServer.create();
await mongoose.connect(mem.getUri());

const app = express();
app.use(express.json());
app.use('/api/vendor', vendorRoutes);
app.use('/api/admin', adminRoutes);
app.use(errorHandler);

const server = http.createServer(app);
await new Promise((res) => server.listen(0, '127.0.0.1', res));
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

const api = async (token, method, path, body) => {
    const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { status: res.status, ...json };
};

let pass = 0;
let fail = 0;
const check = (name, cond, detail = '') => {
    if (cond) {
        pass++;
        console.log(`✅ ${name}`);
    } else {
        fail++;
        console.error(`❌ ${name} →`, detail);
    }
};

const admin = await Admin.create({
    name: 'Listing Admin',
    email: 'listing-admin@ple.test',
    password: 'Password@123',
    role: 'superadmin',
    identityId: 'PLE-SA-LST',
});
const adminTok = jwt.sign({ id: admin._id, role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const vendorA = await Vendor.create({
    name: 'Vendor A',
    storeName: 'Alpha Tech',
    email: 'va@ple.test',
    password: 'Password@123',
    status: 'approved',
    isVerified: true,
});
const tokA = jwt.sign({ id: vendorA._id, role: 'vendor' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const vendorB = await Vendor.create({
    name: 'Vendor B',
    storeName: 'Beta Retail',
    email: 'vb@ple.test',
    password: 'Password@123',
    status: 'approved',
    isVerified: true,
});
const tokB = jwt.sign({ id: vendorB._id, role: 'vendor' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const category = await Category.create({ name: 'Laptops', slug: 'laptops', status: 'approved', isActive: true });

// 1. Vendor A requests BAS Brand Allotment (with LOA) & CAS Category Allotment
let r = await api(tokA, 'POST', '/vendor/listings/allotments', {
    allotmentType: 'BAS_BRAND',
    requestedBrandName: 'ASUS',
    loaRequired: true,
    loaDocument: { fileUrl: 'https://cdn.ple.test/asus-loa.pdf', label: 'ASUS LOA' },
});
const basIdA = r.data?.allotment?._id;
const brandId = r.data?.allotment?.brandId;
const loaDocId = r.data?.allotment?.loaDocuments?.[0]?._id;
check('BAS Brand Allotment requested with LOA', r.status === 201 && Boolean(basIdA) && Boolean(loaDocId), r.message);

r = await api(tokA, 'POST', '/vendor/listings/allotments', {
    allotmentType: 'CAS_CATEGORY',
    categoryId: category._id,
    loaRequired: false,
});
const casIdA = r.data?.allotment?._id;
check('CAS Category Allotment requested', r.status === 201 && Boolean(casIdA), r.message);

// Admin verifies LOA (which also opens Brand in central list) & approves CAS
r = await api(adminTok, 'POST', `/admin/listings/allotments/${basIdA}/loas/${loaDocId}/verify`, {
    verificationStatus: 'VERIFIED',
    remarks: 'LOA verified',
});
const brandDoc = await Brand.findById(brandId).lean();
check('LOA verified & ASUS brand opened in central Brand list', r.status === 200 && brandDoc?.status === 'approved' && brandDoc?.isActive === true, brandDoc?.status);

await api(adminTok, 'POST', `/admin/listings/allotments/${casIdA}/review`, { status: 'APPROVED', loaRequired: false });

// 2. Vendor A creates Catalogue Product -> Child SKU -> 9-Step Draft -> Submit -> Admin Publish
r = await api(tokA, 'POST', '/vendor/listings/catalogue', {
    name: 'ASUS VivoBook 15',
    brandId,
    categoryId: category._id,
    manufacturer: 'ASUS',
    modelNumber: 'X1502',
    mpn: '90NB0X21',
    gtin: '4711081999999',
    description: '15.6 inch laptop',
});
const catId = r.data?.catalogue?._id;
check('Central Catalogue Product created', r.status === 201 && Boolean(catId), r.message);

r = await api(tokA, 'POST', `/vendor/listings/catalogue/${catId}/skus`, {
    title: 'ASUS VivoBook 15 (16GB / 512GB)',
    variantAttributes: [{ name: 'RAM / Storage', value: '16GB / 512GB' }],
});
const skuId = r.data?.childSku?._id;
check('Child SKU created under parent Catalogue', r.status === 201 && Boolean(skuId), r.message);

r = await api(tokA, 'POST', '/vendor/listings/offers/draft', {
    catalogueProductId: catId,
    childSkuId: skuId,
    currentStep: 6,
    sellingChannel: 'BOTH',
    b2cOffer: { enabled: true, mrp: 60000, sellingPrice: 54999, gstRate: 18, hsnCode: '8471' },
    b2bOffer: { enabled: true, basePrice: 52000, moq: 5, rfqEnabled: true },
    inventory: { physicalStock: 40, sharedChannelInventory: true },
});
const offerIdA = r.data?.offer?._id;
check('9-step draft saved (web/mobile synced)', r.status === 200 && r.data?.offer?.currentStep === 6, r.message);

r = await api(tokA, 'POST', `/vendor/listings/offers/${offerIdA}/submit`, {});
check('Listing submitted -> UNDER_REVIEW', r.status === 200 && r.data?.offer?.status === 'UNDER_REVIEW', r.data?.offer?.status);

r = await api(adminTok, 'POST', `/admin/listings/offers/${offerIdA}/review`, {
    decision: 'PUBLISH',
    adminRemarks: 'Approved and published',
});
const syncedProduct = await Product.findById(r.data?.offer?.linkedProductId).lean();
check(
    'Admin PUBLISH syncs SellerOffer into live Product for Cart/Orders/RFQ/CNS',
    r.status === 200 && r.data?.offer?.status === 'PUBLISHED' && syncedProduct?.price === 54999 && syncedProduct?.salesChannel === 'BOTH',
    [r.data?.offer?.status, syncedProduct?.price]
);

// 3. Duplicate Detection Check
r = await api(tokA, 'POST', '/vendor/listings/catalogue', {
    name: 'ASUS VivoBook 15 Duplicate',
    brandId,
    categoryId: category._id,
    gtin: '4711081999999',
});
check('Suspected duplicate GTIN flagged instead of silently merged', r.status === 201 && String(r.data?.catalogue?.suspectedDuplicateOf) === String(catId), r.data?.catalogue?.suspectedDuplicateOf);

// 4. Vendor B without BAS/CAS blocked from submitting, and can attach own Offer to same Child SKU
r = await api(tokB, 'GET', '/vendor/listings/catalogue/search?q=VivoBook');
check('Vendor B finds existing ASUS VivoBook 15 in Central Catalogue', r.status === 200 && r.data?.catalogues?.length >= 1, r.data?.catalogues?.length);

r = await api(tokB, 'POST', '/vendor/listings/offers/draft', {
    catalogueProductId: catId,
    childSkuId: skuId,
    sellingChannel: 'B2C',
    b2cOffer: { enabled: true, mrp: 60000, sellingPrice: 53500 },
    inventory: { physicalStock: 15, sharedChannelInventory: true },
});
const offerIdB = r.data?.offer?._id;
r = await api(tokB, 'POST', `/vendor/listings/offers/${offerIdB}/submit`, {});
check('Unauthorized Vendor B blocked from submitting without BAS/CAS (403)', r.status === 403, [r.status, r.message]);

// 5. Admin Migration & Dashboard
r = await api(adminTok, 'GET', '/admin/listings/dashboard');
check('Admin Listing Console dashboard returns summary & revisions', r.status === 200 && r.data?.summary?.PUBLISHED >= 1 && r.data?.revisions?.length >= 1, r.data?.summary);

console.log(`\nProduct Listing E2E Summary: ${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail > 0 ? 1 : 0);
