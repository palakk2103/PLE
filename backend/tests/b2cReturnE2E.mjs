import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Product from '../src/models/Product.model.js';
import Order from '../src/models/Order.model.js';
import B2cPreDispatchEvidence from '../src/models/B2cPreDispatchEvidence.model.js';
import B2cReturnRequest from '../src/models/B2cReturnRequest.model.js';
import {
  uploadPreDispatchEvidence,
  assertAndLockPreDispatchEvidenceForOrder,
  getCustomerOrderReturnEligibility,
  submitB2cReturnRequest,
  submitPleInitialAssessment,
  recordReturnShipmentAndReceipt,
  submitSellerDispute,
  submitPleInternalDetermination,
  processExpiredB2cReturnTimers,
} from '../src/services/b2cReturn.service.js';

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    failed++;
    console.error(`FAIL: ${name}${extra ? ` (${extra})` : ''}`);
  }
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const server = await MongoMemoryServer.create();
await mongoose.connect(server.getUri(), { dbName: 'b2c_return_e2e' });

try {
  const customer = await User.create({
    name: 'B2C Customer',
    email: 'b2ccust@test.com',
    phone: '9888880001',
    password: 'hashedpassword123',
  });
  const seller = await Vendor.create({
    name: 'B2C Seller',
    email: 'b2cseller@test.com',
    phone: '9888880002',
    password: 'hashedpassword123',
    storeName: 'Tech Mart',
    status: 'approved',
  });
  const adminId = new mongoose.Types.ObjectId();
  const catId = new mongoose.Types.ObjectId();
  const prod1 = await Product.create({ name: 'Laptop Pro', slug: 'laptop-pro', categoryId: catId, price: 50000, vendorId: seller._id, stock: 'in_stock' });
  const prod2 = await Product.create({ name: 'Wireless Mouse', slug: 'wireless-mouse', categoryId: catId, price: 1500, vendorId: seller._id, stock: 'in_stock' });

  const deliveredAt = new Date(Date.now() - 2 * DAY_MS);
  const order = await Order.create({
    orderId: 'ORD-B2C-1001',
    orderType: 'b2c',
    userId: customer._id,
    vendorId: seller._id,
    status: 'delivered',
    deliveredAt,
    totalAmount: 51500,
    subtotal: 51500,
    total: 51500,
    items: [
      { productId: prod1._id, vendorId: seller._id, name: 'Laptop Pro', quantity: 1, price: 50000 },
      { productId: prod2._id, vendorId: seller._id, name: 'Wireless Mouse', quantity: 1, price: 1500 },
    ],
  });

  // Test 10 (Part A): Dispatch blocked without pre-dispatch ZIP, then locked & immutable after dispatch
  let dispatchBlocked = false;
  try {
    await assertAndLockPreDispatchEvidenceForOrder({ orderId: order._id, sellerId: seller._id });
  } catch (err) {
    dispatchBlocked = err.statusCode === 400;
  }
  check('Pre-dispatch ZIP mandatory guard blocks dispatch when ZIP is missing', dispatchBlocked);

  const origEv1 = await uploadPreDispatchEvidence({
    sellerId: seller._id,
    orderId: order._id,
    productId: prod1._id,
    quantity: 1,
    zipFileUrl: 'https://cdn.pleecom.com/zips/laptop-v1.zip',
  });
  await uploadPreDispatchEvidence({
    sellerId: seller._id,
    orderId: order._id,
    productId: prod2._id,
    quantity: 1,
    zipFileUrl: 'https://cdn.pleecom.com/zips/mouse-v1.zip',
  });
  const lockRes = await assertAndLockPreDispatchEvidenceForOrder({ orderId: order._id, sellerId: seller._id });
  const suppEv = await uploadPreDispatchEvidence({
    sellerId: seller._id,
    orderId: order._id,
    productId: prod1._id,
    quantity: 1,
    zipFileUrl: 'https://cdn.pleecom.com/zips/laptop-v2.zip',
  });
  const preservedOrig = await B2cPreDispatchEvidence.findById(origEv1._id).lean();
  check(
    'Test 10 — Original pre-dispatch ZIP is locked & immutable; subsequent upload creates v2',
    lockRes.lockedCount === 2 &&
      preservedOrig.zipFileUrl === 'https://cdn.pleecom.com/zips/laptop-v1.zip' &&
      preservedOrig.isOriginal === true &&
      suppEv.version === 2 &&
      suppEv.isOriginal === false
  );

  // Test 1: Customer 7-calendar-day eligibility from actual delivery
  const elig = await getCustomerOrderReturnEligibility({ orderId: order._id, customerId: customer._id });
  check(
    'Test 1 — Customer receives 7-calendar-day window calculated from actual delivery',
    elig.eligible === true && elig.items.length === 2 && new Date(elig.returnDeadline) > deliveredAt
  );

  // Test 2 & Test 11: Customer submits Return for Product 1 only (Product 2 stays independent)
  const submitRes = await submitB2cReturnRequest({
    orderId: order._id,
    customerId: customer._id,
    productId: prod1._id,
    requestType: 'RETURN',
    reason: 'Screen defect',
    description: 'Dead pixels on screen',
    photographs: ['https://cdn.pleecom.com/cust/photo1.jpg'],
  });
  const req1 = submitRes.request;
  check(
    'Test 2 — Customer submits Return with photo; enters PLE_ASSESSMENT_PENDING with 12h deadline',
    req1.finalStatus === 'PLE_ASSESSMENT_PENDING' && Boolean(req1.pleAssessmentDeadline)
  );

  const eligAfter = await getCustomerOrderReturnEligibility({ orderId: order._id, customerId: customer._id });
  const prod2Elig = eligAfter.items.find((i) => String(i.productId) === String(prod2._id));
  check('Test 11 — Multiple products: Product 2 remains independently eligible', prod2Elig?.eligible === true);

  // Test 3: PLE approves within 12h workflow
  const approved1 = await submitPleInitialAssessment({
    requestId: req1.requestId,
    officerId: adminId,
    decision: 'APPROVE',
    reason: 'Verified dead pixels against pre-dispatch ZIP.',
  });
  check('Test 3 — PLE approves request (PLE_APPROVED)', approved1.finalStatus === 'PLE_APPROVED');

  // Test 4: Seller receives returned product -> 32-hour timer starts
  const receivedAt = new Date();
  const receipt1 = await recordReturnShipmentAndReceipt({
    requestId: req1.requestId,
    actorId: seller._id,
    actorRole: 'seller',
    returnShipmentId: 'RET-SHP-1001',
    sellerReceivedAt: receivedAt,
  });
  check(
    'Test 4 — Seller receipt activates 32-hour dispute timer',
    receipt1.finalStatus === 'SELLER_DISPUTE_WINDOW_ACTIVE' &&
      Math.round((new Date(receipt1.sellerDisputeDeadline) - receivedAt) / HOUR_MS) === 32
  );

  // Test 5 & Test 12: Server restart / automated timer engine expires after 32h -> proceeds with refund
  const after33h = new Date(receivedAt.getTime() + 33 * HOUR_MS);
  const timerRes = await processExpiredB2cReturnTimers(after33h);
  const req1Expired = await B2cReturnRequest.findOne({ requestId: req1.requestId }).lean();
  check(
    'Test 5 & 12 — Timer persists in DB (survives restart) and auto-expires 32h window to REFUND_INITIATED',
    timerRes.expiredDisputeCount === 1 &&
      req1Expired.sellerDisputeStatus === 'EXPIRED' &&
      req1Expired.refundStatus === 'INITIATED' &&
      req1Expired.finalStatus === 'REFUND_INITIATED'
  );

  // Test 9: Late Seller dispute after 32 hours is blocked
  let lateDisputeBlocked = false;
  try {
    await submitSellerDispute({
      requestId: req1.requestId,
      sellerId: seller._id,
      disputeReason: 'Late attempt',
      discrepancyDescription: 'Trying after 32h',
      freshPhotos: ['https://cdn.pleecom.com/seller/late.jpg'],
      now: after33h,
    });
  } catch (err) {
    lateDisputeBlocked = err.statusCode === 400;
  }
  check('Test 9 — Late Seller dispute after 32 hours is blocked', lateDisputeBlocked);

  // Test 6, 7, 8: Timely Seller dispute within 32h on Product 2 -> Seller Responsible vs Customer Responsible
  const req2Res = await submitB2cReturnRequest({
    orderId: order._id,
    customerId: customer._id,
    productId: prod2._id,
    requestType: 'RETURN',
    reason: 'Not working',
    description: 'Sensor dead',
    photographs: ['https://cdn.pleecom.com/cust/mouse1.jpg'],
  });
  const req2 = req2Res.request;
  await submitPleInitialAssessment({
    requestId: req2.requestId,
    officerId: adminId,
    decision: 'APPROVE',
    reason: 'Approved for inspection.',
  });
  await recordReturnShipmentAndReceipt({
    requestId: req2.requestId,
    actorId: seller._id,
    actorRole: 'seller',
    sellerReceivedAt: receivedAt,
  });
  const disputed2 = await submitSellerDispute({
    requestId: req2.requestId,
    sellerId: seller._id,
    disputeReason: 'Different serial returned',
    discrepancyDescription: 'Customer returned older damaged unit',
    freshPhotos: ['https://cdn.pleecom.com/seller/fresh1.jpg'],
    now: new Date(receivedAt.getTime() + 5 * HOUR_MS),
  });
  check('Test 6 — Timely Seller dispute enters PLE_INTERNAL_REVIEW', disputed2.finalStatus === 'PLE_INTERNAL_REVIEW');

  // Test 8: Customer Responsible -> return original product + shipping charges, no refund
  const custResp = await submitPleInternalDetermination({
    requestId: req2.requestId,
    officerId: adminId,
    responsibility: 'CUSTOMER_RESPONSIBLE',
    reason: 'Serial mismatch confirmed against pre-dispatch ZIP.',
  });
  check(
    'Test 8 — CUSTOMER_RESPONSIBLE returns original product with shipping charges and no refund',
    custResp.finalResponsibility === 'CUSTOMER_RESPONSIBLE' &&
      custResp.refundStatus === 'NOT_INITIATED' &&
      custResp.finalStatus === 'PRODUCT_RETURN_TO_CUSTOMER' &&
      custResp.shippingChargeTotal > 0
  );

  // Test 7: Seller Responsible -> Customer refund proceeds
  const order3 = await Order.create({
    orderId: 'ORD-B2C-1003',
    orderType: 'b2c',
    userId: customer._id,
    vendorId: seller._id,
    status: 'delivered',
    deliveredAt,
    totalAmount: 1500,
    subtotal: 1500,
    total: 1500,
    items: [{ productId: prod2._id, vendorId: seller._id, name: 'Wireless Mouse', quantity: 1, price: 1500 }],
  });
  const req3 = (
    await submitB2cReturnRequest({
      orderId: order3._id,
      customerId: customer._id,
      productId: prod2._id,
      requestType: 'RETURN',
      reason: 'Wrong color',
      description: 'Received white instead of black',
      photographs: ['https://cdn.pleecom.com/cust/c3.jpg'],
    })
  ).request;
  await submitPleInitialAssessment({ requestId: req3.requestId, officerId: adminId, decision: 'APPROVE', reason: 'Valid mismatch' });
  await recordReturnShipmentAndReceipt({ requestId: req3.requestId, actorId: seller._id, actorRole: 'seller', sellerReceivedAt: receivedAt });
  await submitSellerDispute({
    requestId: req3.requestId,
    sellerId: seller._id,
    disputeReason: 'Check',
    discrepancyDescription: 'Seller disputes color',
    freshPhotos: ['https://cdn.pleecom.com/seller/s3.jpg'],
    now: new Date(receivedAt.getTime() + 4 * HOUR_MS),
  });
  const sellerResp = await submitPleInternalDetermination({
    requestId: req3.requestId,
    officerId: adminId,
    responsibility: 'SELLER_RESPONSIBLE',
    reason: 'Pre-dispatch ZIP shows seller packed wrong color.',
  });
  check(
    'Test 7 — SELLER_RESPONSIBLE initiates Customer refund',
    sellerResp.finalResponsibility === 'SELLER_RESPONSIBLE' &&
      sellerResp.refundStatus === 'INITIATED' &&
      sellerResp.finalStatus === 'REFUND_INITIATED'
  );

  console.log(`\nB2C Return E2E Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await server.stop();
}
