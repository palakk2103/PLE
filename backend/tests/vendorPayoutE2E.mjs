import EmailLog from '../src/models/EmailLog.model.js';
import Admin from '../src/models/Admin.model.js';
import Commission from '../src/models/Commission.model.js';
import ReturnRequest from '../src/models/ReturnRequest.model.js';
import VendorOrderPayout from '../src/models/VendorOrderPayout.model.js';
import { requirePayoutAccess } from '../src/modules/shared/controllers/vendorPayout.controller.js';
import { returnWindowEnd } from '../src/utils/returnWindow.js';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import User from '../src/models/User.model.js';
import Vendor from '../src/models/Vendor.model.js';
import Order from '../src/models/Order.model.js';
import Notification from '../src/models/Notification.model.js';
import {
  syncOrderPayoutReturns,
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

// Never send real email from this suite, including when a local .env has SMTP details.
process.env.NODE_ENV = 'test';
process.env.EMAIL_TEST_MODE = 'true';
process.env.EMAIL_TEST_RECIPIENT = '';
process.env.SMTP_PASS = '';
const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(server.getUri(), { dbName: 'vendor_payout_e2e' });

try {
  const buyer = await User.create({ name: 'Buyer', email: 'pbuyer@test.com', phone: '9777770001', password: 'pw' });
  const vendor = await Vendor.create({ name: 'Vendor', email: 'pvendor@test.com', phone: '9777770002', password: 'pw', storeName: 'ElectroHub', status: 'approved' });
  const adminId = new mongoose.Types.ObjectId();
  const prod1 = new mongoose.Types.ObjectId();
  const prod2 = new mongoose.Types.ObjectId();

  // Order 1: Delivered 2 days ago (inside 7-day window)
  const deliveredRecent = new Date(Date.now() - 8 * DAY_MS);
  const rejects = async (name, promise, code = 400) => {
    try { await promise; check(name, false); }
    catch (err) { check(name, err.statusCode === code, err.message); }
  };
  check('Day one starts in IST, including UTC date rollover',
    returnWindowEnd('2026-12-31T18:30:00Z').toISOString() === '2027-01-07T18:29:59.999Z');
  const order1 = await Order.create({
    orderId: 'ORD-PAY-1001',
    orderType: 'b2c',
    userId: buyer._id,
    vendorId: vendor._id,
    status: 'delivered',
    deliveredAt: deliveredRecent,
    gatewayCharges: { fee: 2000 },
    totalAmount: 100000,
    subtotal: 100000,
    total: 100000,
    items: [
      { productId: prod1, vendorId: vendor._id, name: 'Laptop', quantity: 1, price: 80000 },
      { productId: prod2, vendorId: vendor._id, name: 'Monitor', quantity: 1, price: 20000 },
    ],
  });

  const [p1] = await createOrSyncPayoutForDeliveredOrder(order1.toObject(), new Date(deliveredRecent.getTime() + 2 * DAY_MS));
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
    paymentProviderRef: '',
  });
  check(
    'Initiating payout sets PAYOUT_PROCESSING and does NOT mark PAID prematurely',
    initiated.status === 'PAYOUT_PROCESSING' && initiated.paidAt === null
  );

  const provider = await initiateVendorPayoutAdmin({ payoutId: p1.payoutId, adminId, paymentProviderRef: 'PROV-TXN-1001' });
  check('Provider acknowledgement preserves original start time', initiated.reconciliationStatus === 'INITIATED' &&
    provider.reconciliationStatus === 'PROVIDER_PROCESSING' && !provider.paidAt &&
    +provider.payoutProcessingStartedAt === +initiated.payoutProcessingStartedAt);
  // Partial settlement -> PARTIALLY_PAID, then remaining -> PAID
  const partial = await confirmVendorPayoutSettledAdmin({
    payoutId: p1.payoutId,
    adminId,
    settledAmount: 50000,
    creditVerified: true,
    bankSettlementRef: 'UTR-PART-1',
  });
  check('Partial confirmation sets PARTIALLY_PAID', partial.status === 'PARTIALLY_PAID' && partial.paidAmount === 50000);

  const partialDash = await getVendorPayoutDashboard(vendor._id);
  check('Partial credit leaves outstanding amount visible', !partial.paidAt && partialDash.summary.awaitingPayout === 48000 && partialDash.summary.paid === 50000);
  const confirm = { payoutId: p1.payoutId, adminId, creditVerified: true, bankSettlementRef: 'UTR-2' };
  await rejects('Reject repeated credit reference', confirmVendorPayoutSettledAdmin({ ...confirm, bankSettlementRef: ' utr-part-1 ' }), 409);
  await rejects('Reject excessive settlement', confirmVendorPayoutSettledAdmin({ ...confirm, settledAmount: 48001 }));
  await rejects('Require credit reconciliation', confirmVendorPayoutSettledAdmin({ ...confirm, creditVerified: false }));
  const settled = await confirmVendorPayoutSettledAdmin({
    payoutId: p1.payoutId,
    adminId,
    settledAmount: 48000,
    creditVerified: true,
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
    gatewayCharges: { fee: 1000 },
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
  check('Release preserves in-flight payment and netPayableAmount', relP2.status === 'PAYOUT_PROCESSING' && relP2.netPayableAmount === 29000);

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
      vDash.summary.payoutProcessing === 28500 &&
      aDash.payouts.length === 2 &&
      notifCount >= 5
  );

  const newOrder = await Order.create({
    orderId: 'ORD-PAY-1003', userId: buyer._id, vendorId: vendor._id, totalAmount: 100, subtotal: 100, total: 100,
    status: 'delivered', deliveredAt: new Date(), items: [{ productId: prod1, vendorId: vendor._id, price: 100, quantity: 1 }],
  });
  const [fresh] = await createOrSyncPayoutForDeliveredOrder(newOrder.toObject());
  check('No invented gateway charge', fresh.gatewayCharges === 0);
  const adjustment = { orderId: newOrder._id, productId: prod1, refundAmount: 10, adjustmentKey: 'return-1', reason: 'Approved refund' };
  await applyPartialRefundOrDisputeToPayout(adjustment);
  const once = await applyPartialRefundOrDisputeToPayout(adjustment);
  check('Refund replay is idempotent during eligibility', once.status === 'RETURN_WINDOW_ACTIVE' && once.netPayableAmount === 90);
  await rejects('No early initiation after partial refund', initiateVendorPayoutAdmin({ payoutId: fresh.payoutId, adminId }));
  await rejects('Hold requires reason', holdVendorPayoutAdmin({ payoutId: fresh.payoutId, adminId, reason: ' ' }));
  await rejects('Adjustment requires reason', adjustVendorPayoutAdmin({ payoutId: fresh.payoutId, adminId, amountDelta: 10 }));
  await rejects('Cannot release a nonexistent hold', releaseVendorPayoutHoldAdmin({ payoutId: p1.payoutId, adminId, reason: 'none' }));
  const other = new mongoose.Types.ObjectId();
  const multi = await Order.create({
    orderId: 'ORD-PAY-MULTI', userId: buyer._id, totalAmount: 1000, total: 1000, subtotal: 1000, gatewayCharges: { fee: 10 },
    status: 'delivered', deliveredAt: new Date('2026-01-01T15:30:00+05:30'),
    items: [{ productId: prod1, vendorId: vendor._id, price: 500, quantity: 1 },
      { productId: prod2, vendorId: vendor._id, price: 300, quantity: 1 },
      { productId: prod2, vendorId: other, price: 200, quantity: 1 }],
  });
  await Commission.create({ orderId: multi._id, vendorId: vendor._id, subtotal: 800, commissionRate: 5, commission: 40, vendorEarnings: 760 });
  const [first, second] = await createOrSyncPayoutForDeliveredOrder(multi.toObject());
  check('Jan 1 delivery expires end of Jan 7 and deadline end of Jan 10 IST',
    first.eligibilityExpiresAt.toISOString() === '2026-01-07T18:29:59.999Z' && first.payoutDeadlineAt.toISOString() === '2026-01-10T18:29:59.999Z');
  check('Multi-vendor captured fee allocated once and commission applied', first.netPayableAmount === 752 && second.netPayableAmount === 198);
  await rejects('Reject ambiguous vendor/product refund', applyPartialRefundOrDisputeToPayout({ orderId: multi._id, productId: prod2, refundAmount: 50, reason: 'test' }));
  const request = await ReturnRequest.create({ orderId: multi._id, vendorId: vendor._id, reason: 'dispute', refundAmount: 300,
    items: [{ orderItemId: multi.items[1]._id, productId: prod2, price: 300, quantity: 1 }] });
  await syncOrderPayoutReturns(multi._id);
  const lookup = (row) => VendorOrderPayout.findById(row._id);
  const restricted = await lookup(first);
  check('Only disputed line held with a reason', restricted.netPayableAmount === 452 && restricted.holdHistory[0]?.reason && (await lookup(second)).heldAmount === 0);
  request.refundStatus = 'processed';
  await request.save();
  await syncOrderPayoutReturns(multi._id);
  await syncOrderPayoutReturns(multi._id);
  const adjusted = await lookup(first);
  check('Refund replaces temporary hold exactly once', adjusted.heldAmount === 0 && adjusted.refundAdjustedAmount === 300 && adjusted.netPayableAmount === 452);
  const full = await applyPartialRefundOrDisputeToPayout({ orderId: multi._id, vendorId: other, productId: prod2, refundAmount: 200, reason: 'Full refund' });
  check('Full refund excluded', full.netPayableAmount === 0);
  await rejects('Cannot initiate fully refunded order', initiateVendorPayoutAdmin({ payoutId: second.payoutId, adminId }));
  for (const delta of [-1, 1, 2]) await processVendorPayoutLifecycle(new Date(first.payoutDeadlineAt.getTime() + delta * HOUR_MS));
  check('Approaching and exceeded alerts sent once for adjusted balance', await Notification.countDocuments({
    'data.payoutId': first.payoutId, 'data.event': { $in: ['DEADLINE_APPROACHING', 'DEADLINE_EXCEEDED'] },
  }) === 2);
  const oldExpiry = new Date(fresh.deliveredAt.getTime() + 7 * DAY_MS);
  await VendorOrderPayout.collection.updateOne({ _id: fresh._id }, { $set: {
    eligibilityExpiresAt: oldExpiry, payoutDeadlineAt: new Date(+oldExpiry + 72 * HOUR_MS) } });
  await processVendorPayoutLifecycle();
  const migrated = await lookup(fresh);
  check('Legacy calendar correction keeps history and original delivery', +migrated.eligibilityExpiresAt === +fresh.eligibilityExpiresAt &&
    +migrated.payoutDeadlineAt === +fresh.payoutDeadlineAt && +migrated.deliveredAt === +fresh.deliveredAt &&
    migrated.auditTrail.some(event => event.action === 'IST_CALENDAR_CORRECTION'));
  let protectedHistory = false;
  try { await VendorOrderPayout.updateOne({ _id: first._id }, { $set: { 'auditTrail.0.timestamp': new Date(0) } }); }
  catch (err) { protectedHistory = err.message.includes('append-only'); }
  check('Audit timestamp cannot be overwritten', protectedHistory);
  const titles = ['Order Entered 7-Day Return Window', '7-Day Return Eligibility Expired',
    'Payout Eligible', 'Payout Processing Started', 'Payout Credited', 'Payout Failed',
    'Order Payout Placed On Hold', 'Payout 72-Hour Deadline Approaching', 'Payout 72-Hour Deadline Exceeded'];
  const notices = await Notification.find({ recipientId: vendor._id, recipientType: 'vendor' }).lean();
  const mail = await EmailLog.find({ recipient: vendor.email, recipientType: 'vendor' }).lean();
  check('Vendor Central notifications cover all events', titles.every(label => notices.some(n => n.title.startsWith(label))));
  check('All event emails addressed to registered vendor in mock mode', titles.every(label =>
    mail.some(m => m.subject.includes(label) && m.messageId?.startsWith('<mock-'))));
  const filtered = await getAdminPayoutDashboard({ vendorId: vendor._id, fromDate: '2026-01-01',
    toDate: '2026-01-01', minAmount: 451, maxAmount: 453, status: 'REFUND_ADJUSTED' });
  check('Admin vendor, IST date, amount and status filters combine', filtered.payouts.length === 1 && filtered.payouts[0].payoutId === first.payoutId);
  await initiateVendorPayoutAdmin({ payoutId: first.payoutId, adminId });
  const concurrentCredit = () => confirmVendorPayoutSettledAdmin({
    payoutId: first.payoutId, adminId, settledAmount: 100, bankSettlementRef: 'concurrent', creditVerified: true,
  });
  const results = await Promise.allSettled([concurrentCredit(), concurrentCredit()]);
  check('Concurrent confirmations credit only once', results.filter(row => row.status === 'fulfilled').length === 1 &&
    (await lookup(first)).paidAmount === 100);
  const staff = await Admin.create({ name: 'Accounts', email: 'accounts@example.test', password: 'testpw', role: 'account_team' });
  const access = () => new Promise(resolve => requirePayoutAccess({ user: { id: staff._id } }, {}, err => resolve(err?.statusCode || 200)));
  check('Unauthorised team member denied', await access() === 403);
  staff.payoutManager = true;
  await staff.save();
  check('Authorised Accounts member admitted', await access() === 200);

  console.log(`\nVendor Payout E2E Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await server.stop();
}
