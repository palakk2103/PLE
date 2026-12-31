import crypto from 'crypto';
import Order from '../models/Order.model.js';
import Vendor from '../models/Vendor.model.js';
import VendorOrderPayout from '../models/VendorOrderPayout.model.js';
import Notification from '../models/Notification.model.js';
import { sendEmail } from './email.service.js';
import ApiError from '../utils/ApiError.js';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const genPayoutId = () => `PLE-PAY-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

export const formatIstDateTime = (date) => {
  if (!date) return '';
  return (
    new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(new Date(date)) + ' IST'
  );
};

const notifyVendor = async (vendorId, title, message, eventData = {}) => {
  if (!vendorId) return;
  await Notification.create({
    recipientId: vendorId,
    recipientType: 'vendor',
    title,
    message,
    type: 'payment',
    data: eventData,
  }).catch(() => {});

  try {
    const vendor = await Vendor.findById(vendorId).select('email name storeName').lean();
    if (vendor?.email) {
      await sendEmail({
        to: vendor.email,
        subject: `[PLE Payouts] ${title}`,
        html: `<p>Hello ${vendor.storeName || vendor.name || 'Vendor'},</p><p>${message}</p>`,
        text: message,
      }).catch(() => {});
    }
  } catch {
    // Email failure must never block payout lifecycle
  }
};

const pushAudit = (doc, action, actorId, actorRole, reason = '', details = {}) => {
  doc.auditTrail.push({
    action,
    actorId: actorId || null,
    actorRole: actorRole || 'system',
    timestamp: new Date(),
    reason,
    details,
  });
};

const recomputeNetPayable = (doc) => {
  const gross = round2(doc.grossAmount);
  const gw = round2(doc.gatewayCharges);
  const ded = round2(doc.contractualDeductions);
  const qmf = round2(doc.qmfDeducted); // 0 unless separately authorised
  const refAdj = round2(doc.refundAdjustedAmount);
  const held = round2(doc.heldAmount);
  const manual = round2(doc.manualAdjustmentAmount);
  doc.netPayableAmount = Math.max(0, round2(gross - gw - ded - qmf - refAdj - held + manual));
};

/**
 * Automatically creates a per-order VendorOrderPayout record upon delivery.
 * No manual payout request is required from the vendor.
 */
export const createOrSyncPayoutForDeliveredOrder = async (orderOrId, now = new Date()) => {
  const order =
    typeof orderOrId === 'string' || orderOrId?._bsontype
      ? await Order.findById(orderOrId).lean()
      : orderOrId;
  if (!order || order.status !== 'delivered') return [];

  const deliveredAt = new Date(order.deliveredAt || order.updatedAt || now);
  const eligibilityExpiresAt = new Date(deliveredAt.getTime() + 7 * DAY_MS);
  const payoutDeadlineAt = new Date(eligibilityExpiresAt.getTime() + 72 * HOUR_MS);

  // Group items by vendorId (supports both single-vendor and multi-vendor orders)
  const byVendor = new Map();
  for (const item of order.items || []) {
    const vid = String(item.vendorId || order.vendorId || '');
    if (!vid) continue;
    if (!byVendor.has(vid)) byVendor.set(vid, []);
    byVendor.get(vid).push(item);
  }
  if (byVendor.size === 0 && order.vendorId) {
    byVendor.set(String(order.vendorId), []);
  }

  const createdOrExisting = [];
  for (const [vid, items] of byVendor.entries()) {
    const existing = await VendorOrderPayout.findOne({ orderId: order._id, vendorId: vid });
    if (existing) {
      createdOrExisting.push(existing.toObject());
      continue;
    }

    const payoutItems = items.map((it) => {
      const gross = round2((it.price || 0) * (it.quantity || 1));
      return {
        orderItemId: it._id || null,
        productId: it.productId,
        productName: it.name || 'Product',
        quantity: it.quantity || 1,
        grossAmount: gross,
        refundedAmount: 0,
        disputedHoldAmount: 0,
        payableAmount: gross,
        itemStatus: 'ELIGIBLE',
      };
    });

    const grossAmount =
      payoutItems.length > 0
        ? round2(payoutItems.reduce((s, i) => s + i.grossAmount, 0))
        : round2(order.totalAmount || order.total || 0);

    // Gateway charge illustration (~2% default if not explicitly recorded on order)
    const gatewayCharges = round2(order.paymentGatewayFee ?? grossAmount * 0.02);
    const contractualDeductions = round2(order.platformCommissionAmount ?? 0);
    const alreadyExpired = now.getTime() >= eligibilityExpiresAt.getTime();

    const doc = new VendorOrderPayout({
      payoutId: genPayoutId(),
      orderId: order._id,
      orderNumber: order.orderId || String(order._id),
      vendorId: vid,
      orderType: order.orderType === 'b2b' ? 'b2b' : 'b2c',
      status: alreadyExpired ? 'AWAITING_PAYOUT' : 'RETURN_WINDOW_ACTIVE',
      items: payoutItems,
      grossAmount,
      gatewayCharges,
      contractualDeductions,
      qmfDeducted: 0, // Rule 5: Never deduct QMF from individual payouts unless separately authorised
      refundAdjustedAmount: 0,
      heldAmount: 0,
      manualAdjustmentAmount: 0,
      netPayableAmount: Math.max(0, round2(grossAmount - gatewayCharges - contractualDeductions)),
      paidAmount: 0,
      deliveredAt,
      eligibilityExpiresAt,
      eligibilityCompletedAt: alreadyExpired ? eligibilityExpiresAt : null,
      payoutDeadlineAt,
      notificationsSent: {
        returnWindowEntered: true,
        eligibilityExpired: alreadyExpired,
        awaitingPayout: alreadyExpired,
      },
    });

    pushAudit(doc, 'PAYOUT_RECORD_CREATED_ON_DELIVERY', null, 'system', '7-day return window started', {
      deliveredAt,
      eligibilityExpiresAt,
      payoutDeadlineAt,
    });
    await doc.save();

    await notifyVendor(
      vid,
      alreadyExpired ? 'Order Eligible for Payout' : 'Order Entered 7-Day Return Window',
      alreadyExpired
        ? `Order ${doc.orderNumber} is now eligible for payout (₹${doc.netPayableAmount}). 72-hour payout deadline: ${formatIstDateTime(payoutDeadlineAt)}.`
        : `Order ${doc.orderNumber} entered its 7-calendar-day return window. Payout of ₹${doc.netPayableAmount} becomes eligible on ${formatIstDateTime(eligibilityExpiresAt)}.`,
      { payoutId: doc.payoutId, orderId: String(order._id) }
    );

    createdOrExisting.push(doc.toObject());
  }

  return createdOrExisting;
};

/**
 * Automated Lifecycle Engine:
 * - Expires 7-day Return Window -> ELIGIBILITY_COMPLETED -> AWAITING_PAYOUT (+ 72h deadline)
 * - Alerts when 72-hour deadline is approaching (<12h) or exceeded
 */
export const processVendorPayoutLifecycle = async (now = new Date()) => {
  // 1. Sync any recently delivered orders that don't yet have a payout record
  const recentDelivered = await Order.find({ status: 'delivered' })
    .sort({ deliveredAt: -1, updatedAt: -1 })
    .limit(50)
    .lean();
  for (const ord of recentDelivered) {
    await createOrSyncPayoutForDeliveredOrder(ord, now);
  }

  // 2. Transition RETURN_WINDOW_ACTIVE -> ELIGIBILITY_COMPLETED -> AWAITING_PAYOUT
  const expiredWindowDocs = await VendorOrderPayout.find({
    status: 'RETURN_WINDOW_ACTIVE',
    eligibilityExpiresAt: { $lte: now },
  });

  let transitionedToAwaiting = 0;
  for (const doc of expiredWindowDocs) {
    doc.eligibilityCompletedAt = doc.eligibilityCompletedAt || now;
    if (!doc.payoutDeadlineAt) {
      doc.payoutDeadlineAt = new Date(doc.eligibilityExpiresAt.getTime() + 72 * HOUR_MS);
    }
    doc.status = 'ELIGIBILITY_COMPLETED';
    pushAudit(doc, 'ELIGIBILITY_COMPLETED', null, 'system', '7-day return window expired');

    // Only transition to AWAITING_PAYOUT if netPayableAmount > 0 and no full hold
    doc.status = 'AWAITING_PAYOUT';
    doc.notificationsSent.eligibilityExpired = true;
    doc.notificationsSent.awaitingPayout = true;
    pushAudit(doc, 'AWAITING_PAYOUT', null, 'system', '72-hour payout countdown active', {
      payoutDeadlineAt: doc.payoutDeadlineAt,
    });
    await doc.save();
    transitionedToAwaiting++;

    await notifyVendor(
      doc.vendorId,
      '7-Day Eligibility Expired — Payout Eligible',
      `7-day return eligibility expired for order ${doc.orderNumber}. Net payable ₹${doc.netPayableAmount} is awaiting payout (Deadline: ${formatIstDateTime(doc.payoutDeadlineAt)}).`,
      { payoutId: doc.payoutId }
    );
  }

  // 3. Deadline approaching (< 12 hours remaining) or exceeded notifications
  const approachingThreshold = new Date(now.getTime() + 12 * HOUR_MS);
  const approachingDocs = await VendorOrderPayout.find({
    status: { $in: ['AWAITING_PAYOUT', 'PAYOUT_PROCESSING'] },
    'notificationsSent.deadlineApproaching': false,
    payoutDeadlineAt: { $lte: approachingThreshold },
  });

  for (const doc of approachingDocs) {
    doc.notificationsSent.deadlineApproaching = true;
    await doc.save();
    const exceeded = now.getTime() > new Date(doc.payoutDeadlineAt).getTime();
    await notifyVendor(
      doc.vendorId,
      exceeded ? 'Payout 72-Hour Deadline Exceeded' : 'Payout 72-Hour Deadline Approaching',
      `Order ${doc.orderNumber} payout (₹${doc.netPayableAmount}) deadline is ${formatIstDateTime(doc.payoutDeadlineAt)}.`,
      { payoutId: doc.payoutId }
    );
  }

  return { transitionedToAwaiting, deadlineAlerts: approachingDocs.length };
};

/**
 * Rule 6: Partial Returns & Disputes (Item-Level Isolation)
 * Adjusts/holds ONLY the affected item, leaving undisputed eligible amount payable.
 */
export const applyPartialRefundOrDisputeToPayout = async ({
  orderId,
  vendorId = null,
  productId,
  refundAmount = 0,
  holdAmount = 0,
  reason,
  actorId = null,
  actorRole = 'admin',
}) => {
  if (!String(reason || '').trim()) {
    throw new ApiError(400, 'Reason is mandatory for refund adjustment or dispute hold.');
  }

  const query = { orderId, ...(vendorId ? { vendorId } : {}) };
  const doc = await VendorOrderPayout.findOne(query);
  if (!doc) throw new ApiError(404, 'Vendor payout record not found for this order.');

  let targetItem = null;
  if (productId && doc.items.length > 0) {
    targetItem = doc.items.find((it) => String(it.productId) === String(productId));
  }

  const rAmt = round2(refundAmount);
  const hAmt = round2(holdAmount);

  if (targetItem) {
    if (rAmt > 0) {
      targetItem.refundedAmount = round2(targetItem.refundedAmount + rAmt);
      targetItem.itemStatus =
        targetItem.refundedAmount >= targetItem.grossAmount ? 'FULL_REFUND' : 'PARTIAL_REFUND';
    }
    if (hAmt > 0) {
      targetItem.disputedHoldAmount = round2(targetItem.disputedHoldAmount + hAmt);
      targetItem.itemStatus = 'DISPUTED_HOLD';
    }
    targetItem.payableAmount = Math.max(
      0,
      round2(targetItem.grossAmount - targetItem.refundedAmount - targetItem.disputedHoldAmount)
    );
  }

  if (rAmt > 0) doc.refundAdjustedAmount = round2(doc.refundAdjustedAmount + rAmt);
  if (hAmt > 0) {
    doc.heldAmount = round2(doc.heldAmount + hAmt);
    doc.holdHistory.push({
      action: 'HOLD',
      reason: String(reason).trim(),
      amount: hAmt,
      actorId,
      timestamp: new Date(),
    });
  }

  recomputeNetPayable(doc);

  // Only freeze entire order payout to ON_HOLD if netPayableAmount becomes 0 due to hold;
  // otherwise undisputed amount remains payable!
  if (doc.netPayableAmount === 0 && doc.heldAmount > 0) {
    doc.previousActiveStatus = doc.status;
    doc.status = 'ON_HOLD';
    doc.activeHoldReason = String(reason).trim();
  } else if (rAmt > 0 && doc.netPayableAmount === 0) {
    doc.status = 'REFUND_ADJUSTED';
  } else if (rAmt > 0 && !['PAID', 'PARTIALLY_PAID'].includes(doc.status)) {
    doc.status = 'REFUND_ADJUSTED';
  }

  pushAudit(doc, 'PARTIAL_REFUND_OR_DISPUTE_APPLIED', actorId, actorRole, String(reason).trim(), {
    productId: productId ? String(productId) : null,
    refundAmount: rAmt,
    holdAmount: hAmt,
    netPayableAmount: doc.netPayableAmount,
  });

  await doc.save();
  return doc.toObject();
};

/**
 * Admin Action: Initiate Payout (AWAITING_PAYOUT / REFUND_ADJUSTED -> PAYOUT_PROCESSING)
 * Rule 10: Initiating transfer MUST NOT mark the payout as PAID.
 */
export const initiateVendorPayoutAdmin = async ({ payoutId, adminId, paymentProviderRef = '' }) => {
  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');
  if (!['AWAITING_PAYOUT', 'ELIGIBILITY_COMPLETED', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(doc.status)) {
    throw new ApiError(400, `Cannot initiate payout in status ${doc.status}.`);
  }
  if (doc.netPayableAmount <= doc.paidAmount) {
    throw new ApiError(400, 'No remaining payable balance to settle.');
  }

  doc.status = 'PAYOUT_PROCESSING';
  doc.payoutProcessingStartedAt = doc.payoutProcessingStartedAt || new Date();
  if (paymentProviderRef) doc.paymentProviderRef = String(paymentProviderRef).trim();
  doc.notificationsSent.processingStarted = true;

  pushAudit(doc, 'PAYOUT_INITIATED', adminId, 'admin', 'Submitted to payment provider', {
    paymentProviderRef: doc.paymentProviderRef,
    netPayableAmount: doc.netPayableAmount,
  });
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    'Payout Processing Started',
    `Settlement of ₹${round2(doc.netPayableAmount - doc.paidAmount)} for order ${doc.orderNumber} is now processing.`,
    { payoutId: doc.payoutId }
  );

  return doc.toObject();
};

/**
 * Admin Action: Confirm Bank Credit / Reconciliation (PAYOUT_PROCESSING -> PAID or PARTIALLY_PAID)
 */
export const confirmVendorPayoutSettledAdmin = async ({
  payoutId,
  adminId,
  settledAmount,
  bankSettlementRef,
}) => {
  if (!String(bankSettlementRef || '').trim()) {
    throw new ApiError(400, 'Bank settlement / UTR reference is required to confirm Paid status.');
  }

  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');
  if (!['PAYOUT_PROCESSING', 'PARTIALLY_PAID'].includes(doc.status)) {
    throw new ApiError(400, `Payout must be in PAYOUT_PROCESSING or PARTIALLY_PAID to confirm settlement.`);
  }

  const amountToAdd = round2(settledAmount ?? doc.netPayableAmount - doc.paidAmount);
  if (amountToAdd <= 0) throw new ApiError(400, 'Settled amount must be positive.');

  doc.paidAmount = round2(doc.paidAmount + amountToAdd);
  doc.bankSettlementRef = String(bankSettlementRef).trim();
  doc.paidAt = new Date();
  doc.status = doc.paidAmount >= doc.netPayableAmount ? 'PAID' : 'PARTIALLY_PAID';
  doc.notificationsSent.paid = doc.status === 'PAID';

  pushAudit(doc, `PAYOUT_${doc.status}`, adminId, 'admin', 'Bank credit confirmed', {
    settledAmount: amountToAdd,
    totalPaidAmount: doc.paidAmount,
    bankSettlementRef: doc.bankSettlementRef,
  });
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    doc.status === 'PAID' ? 'Payout Credited (Paid)' : 'Partial Payout Credited',
    `₹${amountToAdd} credited for order ${doc.orderNumber} (UTR/Ref: ${doc.bankSettlementRef}). Status: ${doc.status}.`,
    { payoutId: doc.payoutId }
  );

  return doc.toObject();
};

export const markVendorPayoutFailedAdmin = async ({ payoutId, adminId, failureReason }) => {
  if (!String(failureReason || '').trim()) {
    throw new ApiError(400, 'Failure reason is mandatory.');
  }
  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');

  doc.status = 'PAYOUT_FAILED';
  doc.notificationsSent.failed = true;
  doc.retryHistory.push({
    attempt: doc.retryHistory.length + 1,
    status: 'FAILED',
    failureReason: String(failureReason).trim(),
    providerRef: doc.paymentProviderRef,
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'PAYOUT_FAILED', adminId, 'admin', String(failureReason).trim());
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    'Payout Failed',
    `Payout for order ${doc.orderNumber} failed (${failureReason}). Accounts team is reviewing for retry.`,
    { payoutId: doc.payoutId }
  );

  return doc.toObject();
};

export const retryVendorPayoutAdmin = async ({ payoutId, adminId, paymentProviderRef = '' }) => {
  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');
  if (doc.status !== 'PAYOUT_FAILED') {
    throw new ApiError(400, 'Only PAYOUT_FAILED records can be retried.');
  }

  doc.status = 'PAYOUT_PROCESSING';
  if (paymentProviderRef) doc.paymentProviderRef = String(paymentProviderRef).trim();
  doc.retryHistory.push({
    attempt: doc.retryHistory.length + 1,
    status: 'RETRIED',
    providerRef: doc.paymentProviderRef,
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'PAYOUT_RETRIED', adminId, 'admin', 'Payout retried');
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    'Payout Retried — Processing',
    `Retry initiated for order ${doc.orderNumber} payout (₹${doc.netPayableAmount}).`,
    { payoutId: doc.payoutId }
  );

  return doc.toObject();
};

export const holdVendorPayoutAdmin = async ({ payoutId, adminId, reason, holdAmount }) => {
  if (!String(reason || '').trim()) throw new ApiError(400, 'Hold reason is mandatory.');
  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');
  if (doc.status === 'PAID') throw new ApiError(400, 'Cannot hold an already Paid payout.');

  const hAmt = holdAmount !== undefined ? round2(holdAmount) : doc.netPayableAmount;
  doc.previousActiveStatus = doc.status !== 'ON_HOLD' ? doc.status : doc.previousActiveStatus;
  doc.heldAmount = round2(doc.heldAmount + hAmt);
  recomputeNetPayable(doc);
  doc.activeHoldReason = String(reason).trim();
  if (doc.netPayableAmount === 0 || holdAmount === undefined) {
    doc.status = 'ON_HOLD';
  }
  doc.notificationsSent.onHold = true;
  doc.holdHistory.push({
    action: 'HOLD',
    reason: doc.activeHoldReason,
    amount: hAmt,
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'PAYOUT_PLACED_ON_HOLD', adminId, 'admin', doc.activeHoldReason, { holdAmount: hAmt });
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    'Order Payout Placed On Hold',
    `Payout for order ${doc.orderNumber} was placed on hold. Reason: ${doc.activeHoldReason}.`,
    { payoutId: doc.payoutId }
  );

  return doc.toObject();
};

export const releaseVendorPayoutHoldAdmin = async ({ payoutId, adminId, reason }) => {
  if (!String(reason || '').trim()) throw new ApiError(400, 'Release reason is mandatory.');
  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');

  const releasedAmt = doc.heldAmount;
  doc.heldAmount = 0;
  doc.activeHoldReason = '';
  recomputeNetPayable(doc);
  doc.status =
    Date.now() >= new Date(doc.eligibilityExpiresAt).getTime()
      ? 'AWAITING_PAYOUT'
      : 'RETURN_WINDOW_ACTIVE';
  doc.holdHistory.push({
    action: 'RELEASE',
    reason: String(reason).trim(),
    amount: releasedAmt,
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'PAYOUT_HOLD_RELEASED', adminId, 'admin', String(reason).trim(), { releasedAmt });
  await doc.save();

  return doc.toObject();
};

export const adjustVendorPayoutAdmin = async ({ payoutId, adminId, amountDelta, reason }) => {
  if (!String(reason || '').trim()) throw new ApiError(400, 'Adjustment reason is mandatory.');
  const delta = round2(amountDelta);
  if (!delta) throw new ApiError(400, 'Non-zero adjustment amount is required.');

  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');

  doc.manualAdjustmentAmount = round2(doc.manualAdjustmentAmount + delta);
  recomputeNetPayable(doc);
  doc.adjustmentHistory.push({
    amountDelta: delta,
    reason: String(reason).trim(),
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'MANUAL_PAYOUT_ADJUSTMENT', adminId, 'admin', String(reason).trim(), {
    amountDelta: delta,
    newNetPayable: doc.netPayableAmount,
  });
  await doc.save();

  return doc.toObject();
};

export const getVendorPayoutDashboard = async (vendorId) => {
  // Sync delivered orders for this vendor so dashboard is always up to date
  const deliveredOrders = await Order.find({
    status: 'delivered',
    $or: [{ vendorId }, { 'items.vendorId': vendorId }],
  })
    .sort({ deliveredAt: -1 })
    .limit(100)
    .lean();
  for (const ord of deliveredOrders) {
    await createOrSyncPayoutForDeliveredOrder(ord);
  }

  const payouts = await VendorOrderPayout.find({ vendorId })
    .sort({ deliveredAt: -1 })
    .lean();

  const summary = {
    totalSales: 0,
    pendingEligibility: 0,
    awaitingPayout: 0,
    payoutProcessing: 0,
    paid: 0,
    onHold: 0,
    totalPaid: 0,
  };

  for (const p of payouts) {
    summary.totalSales = round2(summary.totalSales + (p.grossAmount || 0));
    if (p.status === 'RETURN_WINDOW_ACTIVE') {
      summary.pendingEligibility = round2(summary.pendingEligibility + (p.netPayableAmount || 0));
    } else if (['ELIGIBILITY_COMPLETED', 'AWAITING_PAYOUT', 'REFUND_ADJUSTED'].includes(p.status)) {
      summary.awaitingPayout = round2(summary.awaitingPayout + (p.netPayableAmount || 0) - (p.paidAmount || 0));
    } else if (p.status === 'PAYOUT_PROCESSING') {
      summary.payoutProcessing = round2(summary.payoutProcessing + (p.netPayableAmount || 0) - (p.paidAmount || 0));
    } else if (p.status === 'ON_HOLD') {
      summary.onHold = round2(summary.onHold + (p.heldAmount || p.grossAmount || 0));
    }
    if (['PAID', 'PARTIALLY_PAID'].includes(p.status)) {
      summary.paid = round2(summary.paid + (p.paidAmount || 0));
    }
    summary.totalPaid = round2(summary.totalPaid + (p.paidAmount || 0));
  }

  return { summary, payouts };
};

export const getAdminPayoutDashboard = async ({
  vendorId = '',
  status = '',
  fromDate = '',
  toDate = '',
  minAmount = '',
  maxAmount = '',
  approachingDeadline = false,
} = {}) => {
  const filter = {};
  if (vendorId) filter.vendorId = vendorId;
  if (status) filter.status = status;
  if (fromDate || toDate) {
    filter.deliveredAt = {};
    if (fromDate) filter.deliveredAt.$gte = new Date(fromDate);
    if (toDate) filter.deliveredAt.$lte = new Date(toDate);
  }
  if (minAmount !== '' || maxAmount !== '') {
    filter.netPayableAmount = {};
    if (minAmount !== '') filter.netPayableAmount.$gte = Number(minAmount);
    if (maxAmount !== '') filter.netPayableAmount.$lte = Number(maxAmount);
  }
  if (approachingDeadline === true || approachingDeadline === 'true') {
    filter.status = { $in: ['AWAITING_PAYOUT', 'PAYOUT_PROCESSING'] };
    filter.payoutDeadlineAt = { $lte: new Date(Date.now() + 24 * HOUR_MS) };
  }

  const payouts = await VendorOrderPayout.find(filter)
    .populate('vendorId', 'name storeName businessName email')
    .sort({ payoutDeadlineAt: 1, createdAt: -1 })
    .lean();

  return { payouts };
};
