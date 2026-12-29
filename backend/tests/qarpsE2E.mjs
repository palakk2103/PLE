import express from 'express';
import http from 'http';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'qarps-test-secret';
process.env.NODE_ENV = 'test';
process.env.VENDOR_KYC_GATE = 'off';

import Admin from '../src/models/Admin.model.js';
import User from '../src/models/User.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Order from '../src/models/Order.model.js';
import vendorRoutes from '../src/modules/vendor/routes/vendor.routes.js';
import userRoutes from '../src/modules/user/routes/user.routes.js';
import adminRoutes from '../src/modules/admin/routes/admin.routes.js';

const errorHandler = (err, req, res, _next) => {
    res.status(err.statusCode || 500).json({ success: false, message: err.message || 'Server error' });
};

const mem = await MongoMemoryServer.create();
await mongoose.connect(mem.getUri());

const app = express();
app.use(express.json());
app.use('/api/vendor', vendorRoutes);
app.use('/api/user', userRoutes);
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
    name: 'QARPS Admin',
    email: 'qarps-admin@ple.test',
    password: 'Password@123',
    role: 'superadmin',
    identityId: 'PLE-SA-QARPS',
});
const adminTok = jwt.sign({ id: admin._id, role: 'superadmin' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const buyer = await User.create({
    name: 'B2B Buyer',
    email: 'buyer@ple.test',
    password: 'Password@123',
    isVerified: true,
});
const buyerTok = jwt.sign({ id: buyer._id, role: 'customer' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const vendor = await Vendor.create({
    name: 'QARPS Seller',
    storeName: 'Alpha Electronics',
    email: 'seller@ple.test',
    password: 'Password@123',
    businessType: 'Private Limited',
    status: 'approved',
    applicationStatus: 'Approved',
    verificationStatus: 'Approved',
    isVerified: true,
    gstCertificate: 'https://test.local/gst.pdf',
    registrationProofUrl: 'https://test.local/coi.pdf',
    kyc: {
        version: 2,
        panCard: { url: 'https://test.local/pan.pdf' },
        registrationProof: { url: 'https://test.local/coi.pdf' },
    },
});
const vendorTok = jwt.sign({ id: vendor._id, role: 'vendor' }, process.env.JWT_SECRET, { expiresIn: '1h' });

const b2cOrder = await Order.create({
    orderId: 'ORD-B2C-001',
    userId: buyer._id,
    orderType: 'b2c',
    items: [{ vendorId: vendor._id, name: 'Phone', price: 1000, quantity: 1 }],
    vendorItems: [{ vendorId: vendor._id, vendorName: 'Alpha Electronics', items: [] }],
});

const b2bOrder = await Order.create({
    orderId: 'ORD-B2B-100',
    userId: buyer._id,
    orderType: 'b2b',
    items: [{ vendorId: vendor._id, name: 'Smartphone', price: 10000, quantity: 100 }],
    vendorItems: [{ vendorId: vendor._id, vendorName: 'Alpha Electronics', items: [] }],
});

// 1. B2C rejected, B2B activated
let r = await api(vendorTok, 'GET', `/vendor/qarps/orders/${b2cOrder._id}`);
check('B2C order rejected from QARPS (400)', r.status === 400, r.message);

r = await api(vendorTok, 'GET', `/vendor/qarps/orders/${b2bOrder._id}`);
check('Eligible B2B order activates QARPS', r.status === 200 && r.data?.qarps?.status === 'ACTIVATED', r.data?.qarps?.status);

// 2. Declare 100 items in 2 crates -> 100 codes
r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${b2bOrder._id}/declare-codes`, {
    totalPieces: 100,
    totalCrates: 2,
    crateAllocations: [
        { crateNumber: 1, productAllocations: [{ productName: 'Smartphone', quantity: 60 }] },
        { crateNumber: 2, productAllocations: [{ productName: 'Smartphone', quantity: 40 }] },
    ],
});
check(
    '100 items in 2 crates generates 100 unique QNT-CRT codes',
    r.status === 200 && r.data?.qarps?.items?.length === 100 && r.data?.qarps?.crates?.[0]?.crateCode === 'PLE-CRT1-ALPHA ELECTRONICS',
    [r.data?.qarps?.items?.length, r.data?.qarps?.crates?.[0]?.crateCode]
);

// 3. Bulk crate blocked on 2 crates / 100 items; individual item packed is irrevocable
r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${b2bOrder._id}/pack-crate-bulk`, { crateNumber: 1 });
check('Bulk crate packing blocked when <= 5 crates / <= 210 items (400)', r.status === 400, r.status);

r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${b2bOrder._id}/pack-item`, { assessmentCode: 'QNT-CRT1-01' });
check('Individual Item Packed succeeds', r.status === 200, r.message);

r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${b2bOrder._id}/pack-item`, { assessmentCode: 'QNT-CRT1-01' });
check('Irrevocable Item Packed blocks re-edit/reverse (400)', r.status === 400, r.message);

// 4. Bulk crate threshold boundary: 6 crates + 210 items (blocked) vs 6 crates + 211 items (allowed)
const bulk210Order = await Order.create({
    orderId: 'ORD-B2B-210',
    userId: buyer._id,
    orderType: 'b2b',
    items: [{ vendorId: vendor._id, name: 'Tablet', price: 5000, quantity: 210 }],
    vendorItems: [{ vendorId: vendor._id, vendorName: 'Alpha Electronics', items: [] }],
});
await api(vendorTok, 'GET', `/vendor/qarps/orders/${bulk210Order._id}`);
await api(vendorTok, 'POST', `/vendor/qarps/orders/${bulk210Order._id}/declare-codes`, {
    totalPieces: 210,
    totalCrates: 6,
    crateAllocations: [1, 2, 3, 4, 5, 6].map((n) => ({
        crateNumber: n,
        productAllocations: [{ productName: 'Tablet', quantity: 35 }],
    })),
});
r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${bulk210Order._id}/pack-crate-bulk`, { crateNumber: 1 });
check('6 crates AND 210 items: Bulk crate packing unavailable (400)', r.status === 400, r.status);

const bulk211Order = await Order.create({
    orderId: 'ORD-B2B-211',
    userId: buyer._id,
    orderType: 'b2b',
    items: [{ vendorId: vendor._id, name: 'Tablet', price: 5000, quantity: 211 }],
    vendorItems: [{ vendorId: vendor._id, vendorName: 'Alpha Electronics', items: [] }],
});
await api(vendorTok, 'GET', `/vendor/qarps/orders/${bulk211Order._id}`);
await api(vendorTok, 'POST', `/vendor/qarps/orders/${bulk211Order._id}/declare-codes`, {
    totalPieces: 211,
    totalCrates: 6,
    crateAllocations: [1, 2, 3, 4, 5, 6].map((n) => ({
        crateNumber: n,
        productAllocations: [{ productName: 'Tablet', quantity: n === 6 ? 36 : 35 }],
    })),
});
r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${bulk211Order._id}/pack-crate-bulk`, { crateNumber: 1 });
check('6 crates AND 211 items: Bulk Crate 1 packed (only Crate 1 items)', r.status === 200 && r.data?.qarps?.items?.filter((i) => i.packingStatus === 'PACKED').length === 35, r.message);

// 5. Complete packing with 4+1 photos on a clean 10-item order + Shipping 1 + Return + 75% vs 76% Replacement
const shipOrder = await Order.create({
    orderId: 'ORD-B2B-SHIP',
    userId: buyer._id,
    orderType: 'b2b',
    items: [{ vendorId: vendor._id, name: 'Monitor', price: 8000, quantity: 100 }],
    vendorItems: [{ vendorId: vendor._id, vendorName: 'Alpha Electronics', items: [] }],
});
await api(vendorTok, 'GET', `/vendor/qarps/orders/${shipOrder._id}`);
await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/declare-codes`, {
    totalPieces: 100,
    totalCrates: 1,
    crateAllocations: [{ crateNumber: 1, productAllocations: [{ productName: 'Monitor', quantity: 100 }] }],
});
// Pack all 100 items
for (let i = 1; i <= 100; i++) {
    await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/pack-item`, {
        assessmentCode: `QNT-CRT1-${String(i).padStart(2, '0')}`,
    });
}
r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/complete-packing`, {
    vulnerableArea1Url: 'https://cdn.ple.test/p1.jpg',
    vulnerableArea2Url: 'https://cdn.ple.test/p2.jpg',
    firstProductFirstCrateUrl: 'https://cdn.ple.test/p3.jpg',
    lastProductLastCrateUrl: 'https://cdn.ple.test/p4.jpg',
});
check('Packing Completed blocked without mandatory whole-lot photo (400)', r.status === 400, r.message);

r = await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/complete-packing`, {
    vulnerableArea1Url: 'https://cdn.ple.test/p1.jpg',
    vulnerableArea2Url: 'https://cdn.ple.test/p2.jpg',
    firstProductFirstCrateUrl: 'https://cdn.ple.test/p3.jpg',
    lastProductLastCrateUrl: 'https://cdn.ple.test/p4.jpg',
    wholeLotPhotoUrl: 'https://cdn.ple.test/lot.jpg',
});
check('Packing Completed with 4+1 photos -> shipping1 stays PACKING_COMPLETED (not DISPATCHED)', r.status === 200 && r.data?.qarps?.shipping1?.status === 'PACKING_COMPLETED', r.data?.qarps?.shipping1?.status);

await api(vendorTok, 'PATCH', `/vendor/qarps/orders/${shipOrder._id}/shipping1`, { status: 'DISPATCHED', trackingRef: 'TRK-1' });
await api(vendorTok, 'PATCH', `/vendor/qarps/orders/${shipOrder._id}/shipping1`, { status: 'DELIVERED' });

// Duplicate sticker refusal: 5 items crate refusal blocked, 6 allowed; 76% triggers new replacement crate
r = await api(buyerTok, 'POST', `/user/qarps/orders/${shipOrder._id}/returns`, {
    scope: 'CRATE',
    affectedCodes: ['QNT-CRT1-01', 'QNT-CRT1-02', 'QNT-CRT1-03', 'QNT-CRT1-04', 'QNT-CRT1-05'],
    reasonCategory: 'DUPLICATE_STICKERS',
    reasonDetails: '5 items have duplicate stickers',
    evidenceZipUrl: 'https://cdn.ple.test/ev.zip',
});
check('Duplicate stickers <= 5 items in crate blocks whole-crate refusal (400)', r.status === 400, r.message);

const codes76 = Array.from({ length: 76 }, (_, i) => `QNT-CRT1-${String(i + 1).padStart(2, '0')}`);
r = await api(buyerTok, 'POST', `/user/qarps/orders/${shipOrder._id}/returns`, {
    scope: 'CRATE',
    affectedCodes: codes76,
    reasonCategory: 'DAMAGED_DEFECTIVE',
    reasonDetails: '76 items damaged',
    evidenceZipUrl: 'https://cdn.ple.test/ev76.zip',
    requestType: 'REPLACEMENT',
});
const reqId = r.data?.qarps?.returnRequests?.[0]?._id;
check('7-day return/replacement with ZIP submitted', r.status === 201 && Boolean(reqId), r.message);

r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/returns/${reqId}/approve-replacement`, {});
check(
    '76% replaced -> new replacement crate triggered + (RPL) codes + Shipping 2 active',
    r.status === 200 &&
        r.data?.qarps?.shipping2?.active === true &&
        r.data?.qarps?.shipping2?.replacementCrates?.[0]?.newCrateTriggered === true &&
        r.data?.qarps?.items?.[0]?.replacementCode === 'QNT-CRT1-01 (RPL)',
    r.data?.qarps?.shipping2
);

// 6. Embedded dispute, Colour Pill (grey -> pink), Slow-Slot & ₹10/day billing
r = await api(buyerTok, 'POST', `/user/qarps/orders/${shipOrder._id}/disputes`, {
    affectedCodes: ['QNT-CRT1-01'],
    reason: 'Transit damage dispute',
});
const dsp = r.data?.qarps?.disputes?.[0];
check('Embedded dispute opens with grey pill & HIGH_SPEED', r.status === 201 && dsp?.assignedPersonnel?.pillColor === 'grey' && dsp?.prioritySlot === 'HIGH_SPEED', dsp?.assignedPersonnel);

r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/assign-personnel`, {
    personnelName: 'Priya',
    gender: 'FEMALE',
});
check('Female PLE personnel sets pink pill', r.status === 200 && r.data?.qarps?.disputes?.[0]?.assignedPersonnel?.pillColor === 'pink', r.data?.qarps?.disputes?.[0]?.assignedPersonnel);

// Check Day 20 is fee-free (₹0)
await mongoose.connection.db.collection('qarpsassessments').updateOne(
    { _id: new mongoose.Types.ObjectId(r.data.qarps._id), 'disputes._id': new mongoose.Types.ObjectId(dsp._id) },
    { $set: { 'disputes.$.openedAt': new Date(Date.now() - 19 * 24 * 60 * 60 * 1000) } }
);
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/accrue-billing`, {});
check(
    'First 30 days fee-free: Day 20 -> HIGH_SPEED & ₹0 buyer + ₹0 seller',
    r.status === 200 && r.data?.qarps?.disputes?.[0]?.prioritySlot === 'HIGH_SPEED' && r.data?.qarps?.disputes?.[0]?.billing?.buyerDueInr === 0,
    r.data?.qarps?.disputes?.[0]?.billing
);

// Simulate Day 45 (44*24h elapsed = Day 45 -> 15 chargeable days from Day 31) -> Slow-Slot + ₹150 each
await mongoose.connection.db.collection('qarpsassessments').updateOne(
    { _id: new mongoose.Types.ObjectId(r.data.qarps._id), 'disputes._id': new mongoose.Types.ObjectId(dsp._id) },
    { $set: { 'disputes.$.openedAt': new Date(Date.now() - 44 * 24 * 60 * 60 * 1000) } }
);
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/accrue-billing`, {});
const billedDsp = r.data?.qarps?.disputes?.[0];
check(
    'Day 45 -> SLOW_SLOT & ₹150 buyer + ₹150 seller (Day 31+ ₹10/day)',
    r.status === 200 && billedDsp?.prioritySlot === 'SLOW_SLOT' && billedDsp?.billing?.buyerDueInr === 150 && billedDsp?.billing?.sellerDueInr === 150,
    [billedDsp?.prioritySlot, billedDsp?.billing]
);

await api(buyerTok, 'POST', `/user/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/pay`, { amount: 150 });
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/close`, { resolutionOutcome: 'Settled' });
check('Voluntary closure blocked while Seller balance unpaid (400)', r.status === 400, r.message);

await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/pay`, { amount: 150 });
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp._id}/close`, { resolutionOutcome: 'Settled' });
check('Dispute closes cleanly once both Buyer & Seller pay ₹150', r.status === 200 && r.data?.qarps?.disputes?.[0]?.status === 'CLOSED', r.data?.qarps?.disputes?.[0]?.status);

// 7. 2-Day Seller Non-Response Deemed Acceptance, 2-Day Post-Return Auto-Accept, PLE Binding Closure & QMF Adjustment
r = await api(buyerTok, 'POST', `/user/qarps/orders/${shipOrder._id}/disputes`, {
    affectedCodes: ['QNT-CRT1-02'],
    reason: 'Second dispute for 2-day & PLE binding closure test',
});
const dsp2 = r.data?.qarps?.disputes?.[1];
await mongoose.connection.db.collection('qarpsassessments').updateOne(
    { _id: new mongoose.Types.ObjectId(r.data.qarps._id), 'disputes._id': new mongoose.Types.ObjectId(dsp2._id) },
    {
        $set: {
            'disputes.$.openedAt': new Date(Date.now() - 35 * 24 * 60 * 60 * 1000),
            'disputes.$.sellerResponseDeadlineAt': new Date(Date.now() - 33 * 24 * 60 * 60 * 1000),
        },
    }
);
await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp2._id}/accrue-billing`, {});
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/evaluate-deadlines`, {});
check(
    '2-Day Seller Non-Response triggers automatic Deemed Acceptance',
    r.status === 200 && Boolean(r.data?.qarps?.disputes?.[1]?.autoDeemedAcceptedAt),
    r.data?.qarps?.disputes?.[1]?.status
);

r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/disputes/${dsp2._id}/close`, {
    resolutionOutcome: 'PLE Binding Closure',
    isPleDirected: true,
});
check(
    'PLE Binding Closure succeeds even with unpaid dispute fees (fees remain recorded)',
    r.status === 200 && r.data?.qarps?.disputes?.[1]?.status === 'CLOSED' && r.data?.qarps?.disputes?.[1]?.closedByPleDirected === true && r.data?.qarps?.disputes?.[1]?.billing?.buyerDueInr === 60,
    r.data?.qarps?.disputes?.[1]?.billing
);

// 2-Day Post-Return-Receipt Missed Objection Auto-Accept + Return Financial Adjustment
await api(vendorTok, 'POST', `/vendor/qarps/orders/${shipOrder._id}/returns/${reqId}/physical-receipt`, {
    receivedAt: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
});
r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/evaluate-deadlines`, {});
check(
    '2-Day Post-Return-Receipt missed objection auto-accepts return & initiates refund',
    r.status === 200 && Boolean(r.data?.qarps?.returnRequests?.[0]?.autoAcceptedAt) && r.data?.qarps?.returnRequests?.[0]?.settlementStatus === 'REFUND_INITIATED',
    r.data?.qarps?.returnRequests?.[0]?.settlementStatus
);

r = await api(adminTok, 'POST', `/admin/qarps/orders/${shipOrder._id}/returns/${reqId}/financial-adjustment`, {
    eligibleSalesReversedInr: 10000,
    commissionReversedInr: 500,
    refundAmount: 10000,
});
check(
    'Replacement financial adjustment records isReplacementNoCharge=true (no duplicate QMF/commission)',
    r.status === 200 && r.data?.qarps?.returnRequests?.[0]?.qmfAdjustmentRecord?.isReplacementNoCharge === true && r.data?.qarps?.returnRequests?.[0]?.qmfAdjustmentRecord?.eligibleSalesReversedInr === 0,
    r.data?.qarps?.returnRequests?.[0]?.qmfAdjustmentRecord
);

console.log(`\nQARPS E2E Summary: ${pass} passed, ${fail} failed`);
await mongoose.disconnect();
server.close();
await mem.stop();
process.exit(fail > 0 ? 1 : 0);
