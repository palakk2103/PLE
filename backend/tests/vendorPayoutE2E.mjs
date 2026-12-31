import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import User from '../src/models/User.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Order from '../src/models/Order.model.js';
import Notification from '../src/models/Notification.model.js';
import {
  createOrSyncPayoutForDeliveredOrder,
  processVendorPayoutLifecycle,
  applyPartialRefundOrDisputeToPayout,
  initiateVendorPayoutAdmin,
  confirmVendorPayoutSettledAdmin,
  markVendorPayoutFailedAdmin,
  retryVendorPayoutAdmin,
  holdVendorPayoutAdmin,
  releaseVendorPayoutHoldAdmin,
  adjustVendorPayoutAdmin,
  getVendorPayoutDashboard,
  getAdminPayoutDashboard,
} from '../src/services/vendorPayout.service.js';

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
await mongoose.connect(server.getUri(), { dbName: 'vendor_payout_e2e' });

try {
  const buyer = await User.create({ name: 'Buyer', email: 'pbuyer@test.com', phone: '9777770001', password: 'pw' });
  const vendor = await Vendor.create({ name: 'Vendor', email: 'pvendor@test.com', phone: '9777770002', password: 'pw', storeName: 'ElectroHub', status: 'approved' });
  const adminId = new mongoose.Types.ObjectId();
  const prod1 = new mongoose.Types.ObjectId();
  const prod2 = new mongoose.Types.ObjectId();

  // Order 1: Delivered 2 days ago (inside 7-day window)
  const deliveredRecent = new Date(Date.now() - 2 * DAY_MS);
  const order1 = await Order.create({
    orderId: 'ORD-PAY-1001',
    orderType: 'b2c',
    userId: buyer._id,
    vendorId: vendor._id,
    status: 'delivered',
    deliveredAt: deliveredRecent,
    totalAmount: 100000,
    subtotal: 100000,
    total: 100000,
    items: [
      { productId: prod1, vendorId: vendor._id, name: 'Laptop', quantity: 1, price: 80000 },
      { productId: prod2, vendorId: vendor._id, name: 'Monitor', quantity: 1, price: 20000 },
    ],
  });

  const [p1] = await createOrSyncPayoutForDeliveredOrder(order1.toObject());
  check(
    'Order delivery auto-creates RETURN_WINDOW_ACTIVE payout with 7-day + 72h deadlines and 0 QMF deduction',
    p1.status === 'RETURN_WINDOW_ACTIVE' &&
      p1.grossAmount === 100000 &&
      p1.gatewayCharges === 2000 &&
      p1.qmfDeducted === 0 &&
      p1.netPayableAmount === 98000 &&
      Math.round((new Date(p1.payoutDeadlineAt) - new Date(p1.eligibilityExpiresAt)) / HOUR_MS) === 72
  );

  // 7-day window expires -> AWAITING_PAYOUT
  const after8Days = new Date(deliveredRecent.getTime() + 8 * DAY_MS);
  const lc = await processVendorPayoutLifecycle(after8Days);
  check('Lifecycle transitions expired 7-day window to AWAITING_PAYOUT', lc.transitionedToAwaiting === 1);

  // Initiate payout -> PAYOUT_PROCESSING (NOT PAID)
  const initiated = await initiateVendorPayoutAdmin({
    payoutId: p1.payoutId,
    adminId,
    paymentProviderRef: 'PROV-TXN-1001',
  });
  check(
    'Initiating payout sets PAYOUT_PROCESSING and does NOT mark PAID prematurely',
    initiated.status === 'PAYOUT_PROCESSING' && initiated.paidAt === null
  );

  // Partial settlement -> PARTIALLY_PAID, then remaining -> PAID
  const partial = await confirmVendorPayoutSettledAdmin({
    payoutId: p1.payoutId,
    adminId,
    settledAmount: 50000,
    bankSettlementRef: 'UTR-PART-1',
  });
  check('Partial confirmation sets PARTIALLY_PAID', partial.status === 'PARTIALLY_PAID' && partial.paidAmount === 50000);

  const settled = await confirmVendorPayoutSettledAdmin({
    payoutId: p1.payoutId,
    adminId,
    settledAmount: 48000,
    bankSettlementRef: 'UTR-FINAL-2',
  });
  check('Full confirmation sets PAID with bankSettlementRef & paidAt', settled.status === 'PAID' && settled.paidAmount === 98000 && Boolean(settled.paidAt));

  // Order 2: Partial refund/dispute isolation + Fail/Retry + Hold/Release
  const deliveredOld = new Date(Date.now() - 8 * DAY_MS);
  const order2 = await Order.create({
    orderId: 'ORD-PAY-1002',
    orderType: 'b2c',
    userId: buyer._id,
    vendorId: vendor._id,
    status: 'delivered',
    deliveredAt: deliveredOld,
    totalAmount: 50000,
    subtotal: 50000,
    total: 50000,
    items: [
      { productId: prod1, vendorId: vendor._id, name: 'Laptop', quantity: 1, price: 30000 },
      { productId: prod2, vendorId: vendor._id, name: 'Monitor', quantity: 1, price: 20000 },
    ],
  });
  const [p2] = await createOrSyncPayoutForDeliveredOrder(order2.toObject());
  check('Delivered >7d order starts in AWAITING_PAYOUT', p2.status === 'AWAITING_PAYOUT');

  // Partial refund of ₹20,000 on Monitor leaves ₹29,000 payable on Laptop
  const p2Adj = await applyPartialRefundOrDisputeToPayout({
    orderId: order2._id,
    vendorId: vendor._id,
    productId: prod2,
    refundAmount: 20000,
    reason: 'Monitor refunded',
    actorId: adminId,
  });
  check(
    'Partial refund adjusts only affected item while undisputed amount remains payable',
    p2Adj.status === 'REFUND_ADJUSTED' && p2Adj.netPayableAmount === 29000
  );

  // Fail -> Retry
  await initiateVendorPayoutAdmin({ payoutId: p2.payoutId, adminId, paymentProviderRef: 'PROV-2' });
  const failedP2 = await markVendorPayoutFailedAdmin({
    payoutId: p2.payoutId,
    adminId,
    failureReason: 'NEFT bank timeout',
  });
  check('Mark failed sets PAYOUT_FAILED and logs retryHistory', failedP2.status === 'PAYOUT_FAILED' && failedP2.retryHistory.length === 1);

  const retriedP2 = await retryVendorPayoutAdmin({ payoutId: p2.payoutId, adminId, paymentProviderRef: 'PROV-2R' });
  check('Retry transitions PAYOUT_FAILED back to PAYOUT_PROCESSING', retriedP2.status === 'PAYOUT_PROCESSING');

  // Hold & Release + Manual Adjustment
  const heldP2 = await holdVendorPayoutAdmin({ payoutId: p2.payoutId, adminId, reason: 'KYC check' });
  check('Hold sets ON_HOLD with activeHoldReason', heldP2.status === 'ON_HOLD' && heldP2.activeHoldReason === 'KYC check');

  const relP2 = await releaseVendorPayoutHoldAdmin({ payoutId: p2.payoutId, adminId, reason: 'KYC verified' });
  check('Release restores AWAITING_PAYOUT and netPayableAmount', relP2.status === 'AWAITING_PAYOUT' && relP2.netPayableAmount === 29000);

  const manAdj = await adjustVendorPayoutAdmin({ payoutId: p2.payoutId, adminId, amountDelta: -500, reason: 'Shipping recovery' });
  check('Manual adjustment updates netPayableAmount & adjustmentHistory', manAdj.netPayableAmount === 28500 && manAdj.adjustmentHistory.length === 1);

  // Dashboards & Notifications
  const vDash = await getVendorPayoutDashboard(vendor._id);
  const aDash = await getAdminPayoutDashboard({ vendorId: vendor._id });
  const notifCount = await Notification.countDocuments({ recipientId: vendor._id, recipientType: 'vendor' });
  check(
    'Vendor 7-card summary, Admin dashboard, and Vendor notifications populated',
    vDash.summary.totalSales === 150000 &&
      vDash.summary.paid === 98000 &&
      vDash.summary.awaitingPayout === 28500 &&
      aDash.payouts.length === 2 &&
      notifCount >= 5
  );

  console.log(`\nVendor Payout E2E Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await server.stop();
}
