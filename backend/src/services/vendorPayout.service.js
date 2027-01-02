import B2cReturnRequest from '../models/B2cReturnRequest.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import { recordedDeliveryTime, returnWindowEnd } from '../utils/returnWindow.js';
import crypto from 'crypto';
import Commission from '../models/Commission.model.js';
import Order from '../models/Order.model.js';
import Vendor from '../models/Vendor.model.js';
import VendorOrderPayout from '../models/VendorOrderPayout.model.js';
import Notification from '../models/Notification.model.js';
import { sendEmail } from './email.service.js';
import ApiError from '../utils/ApiError.js';

const HOUR_MS = 60 * 60 * 1000;

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const lineGross = (item) => round2(item.taxableAmount > 0
  ? item.taxableAmount + (item.gstAmount || 0)
  : item.price * item.quantity - (item.discount || 0) + (item.taxIncluded ? 0 : item.gstAmount || 0));
const outstanding = (doc) => Math.max(0, round2(doc.netPayableAmount - doc.paidAmount));
const deadlineStatuses = ['AWAITING_PAYOUT', 'PAYOUT_PROCESSING', 'PARTIALLY_PAID', 'REFUND_ADJUSTED', 'PAYOUT_FAILED', 'ELIGIBILITY_COMPLETED'];
const assertEligible = (doc) => {
  if (!doc.eligibilityCompletedAt || Date.now() <= doc.eligibilityExpiresAt.getTime())
    throw new ApiError(400, 'Return eligibility has not expired.');
  if (!outstanding(doc)) throw new ApiError(400, 'No remaining balance.');
};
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

const escapeHtml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const notifyVendor = async (vendorId, title, message, eventData = {}) => {
  if (!vendorId) return;
  await Notification.create({
    recipientId: vendorId,
    recipientType: 'vendor',
    title,
    message,
    type: 'payment',
    data: eventData,
  }).catch(err => console.warn('[VendorPayout] Notification failed', err.message));

  try {
    const vendor = await Vendor.findById(vendorId).select('email name storeName').lean();
    if (vendor?.email) {
      await sendEmail({
        to: vendor.email,
        recipientType: 'vendor',
        subject: `[PLE Payouts] ${title}`,
        html: `<p>Hello ${escapeHtml(vendor.storeName || vendor.name || 'Vendor')},</p><p>${escapeHtml(message)}</p>`,
        text: message,
      }).catch(err => console.warn('[VendorPayout] Notification failed', err.message));
    }
  } catch (err) {
    console.warn('[VendorPayout] Email failed', err.message);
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

// Keep buyer-return holds separate from Accounts holds. A resolved return releases
// only its own share. Use the order line id before falling back to a unique product.
async function syncReturns(doc) {
  const [b2c, returns] = await Promise.all([
    B2cReturnRequest.find({ orderId: doc.orderId, sellerId: doc.vendorId }).lean(),
    ReturnRequest.find({ orderId: doc.orderId }).lean(),
  ]);
  // Old adjustments predate adjustmentKeys. Their source IDs are preserved in the audit reason.
  const legacyRefunds = new Set(doc.auditTrail
    .filter(entry => entry.action === 'PARTIAL_REFUND_OR_DISPUTE_APPLIED' && !entry.details?.adjustmentKey)
    .map(entry => entry.reason));
  const pending = new Map();
  const refs = new Set();
  const previous = doc.returnHeldAmount || 0;
  const refundsBefore = doc.refundAdjustedAmount;
  const applyLine = (line, value, confirmed, key, reference) => {
    if (!value || doc.adjustmentKeys.includes(key)) return;
    const matches = doc.items.filter(item => line.orderItemId
      ? String(item.orderItemId) === String(line.orderItemId)
      : String(item.productId) === String(line.productId));
    if (matches.length !== 1) return;
    const [item] = matches;
    const amount = Math.min(value, round2(item.grossAmount - item.refundedAmount));
    if (amount <= 0) return;
    if (confirmed) {
      item.refundedAmount = round2(item.refundedAmount + amount);
      doc.refundAdjustedAmount = round2(doc.refundAdjustedAmount + amount);
      doc.adjustmentKeys.push(key);
      pushAudit(doc, 'REFUND_ADJUSTED', null, 'system', 'Approved refund ' + reference,
        { orderItemId: item.orderItemId, amount, key });
    } else {
      pending.set(item, round2((pending.get(item) || 0) + amount));
      refs.add(reference);
    }
  };
  for (const request of b2c) {
    if (legacyRefunds.has('B2C Return ' + request.requestId + ' determined SELLER_RESPONSIBLE')) continue;
    if (['PLE_REJECTED', 'PRODUCT_RETURN_TO_CUSTOMER', 'CUSTOMER_RESPONSIBLE', 'CANCELLED',
      'REPLACEMENT_COMPLETED', 'SHIPPING_PAYMENT_PENDING'].includes(request.finalStatus)) continue;
    const confirmed = ['INITIATED', 'COMPLETED'].includes(request.refundStatus);
    if (!confirmed && request.finalStatus === 'COMPLETED') continue;
    applyLine(request, request.refundAmount || request.itemAmount, confirmed, 'b2c:' + request._id, request.requestId);
  }
  for (const request of returns) {
    if (legacyRefunds.has('Approved return refund #' + request._id)) continue;
    if (['rejected', 'claim_rejected'].includes(request.status)) continue;
    const confirmed = request.refundStatus === 'processed' || request.status === 'refund_processed';
    const values = request.items.map(line => line.price * line.quantity + (line.gstAmount || 0));
    const total = values.reduce((sum, value) => sum + value, 0);
    const refund = request.refundDetails?.amount ?? request.refundAmount ?? total;
    let cumulative = 0;
    let allocated = 0;
    for (const [index, line] of request.items.entries()) {
      if (!line.orderItemId && String(request.vendorId) !== String(doc.vendorId)) continue;
      cumulative += values[index];
      const share = total ? round2(refund * cumulative / total) : 0;
      applyLine(line, round2(share - allocated), confirmed, 'return:' + request._id + ':' + index, request.returnId || String(request._id));
      allocated = share;
    }
  }
  let held = 0;
  for (const item of doc.items) {
    const manual = round2(item.disputedHoldAmount - (item.returnHeldAmount || 0));
    const available = Math.max(0, round2(item.grossAmount - item.refundedAmount - manual));
    item.returnHeldAmount = Math.min(available, pending.get(item) || 0);
    item.disputedHoldAmount = round2(manual + item.returnHeldAmount);
    held = round2(held + item.returnHeldAmount);
    item.payableAmount = round2(available - item.returnHeldAmount);
    item.itemStatus = item.disputedHoldAmount ? 'DISPUTED_HOLD' : !item.payableAmount ? 'FULL_REFUND'
      : item.refundedAmount ? 'PARTIAL_REFUND' : 'ELIGIBLE';
  }
  const reason = held ? 'Pending return: ' + [...refs].join(', ') : '';
  if (previous === held && refundsBefore === doc.refundAdjustedAmount && reason === (doc.returnHoldReason || '')) return;
  doc.heldAmount = round2(doc.heldAmount - previous + held);
  doc.returnHeldAmount = held;
  doc.returnHoldReason = reason;
  recomputeNetPayable(doc);
  if (previous !== held) {
    const action = held > previous ? 'HOLD' : 'RELEASE';
    const amount = Math.abs(round2(held - previous));
    const note = reason || 'Return resolved for ' + doc.orderNumber;
    doc.holdHistory.push({ action, amount, reason: note });
    pushAudit(doc, 'RETURN_' + action, null, 'system', note, { amount });
  }
  if (doc.paidAmount && !doc.heldAmount && !outstanding(doc) && doc.reconciliationStatus === 'BANK_CONFIRMED') {
    doc.status = 'PAID';
    doc.paidAt ||= [...doc.auditTrail].reverse().find(event => event.details?.creditVerified)?.timestamp;
  } else if (!outstanding(doc) && doc.heldAmount) {
    if (doc.status !== 'ON_HOLD') doc.previousActiveStatus = doc.status;
    doc.status = 'ON_HOLD';
  } else if (doc.status === 'ON_HOLD' && outstanding(doc)) {
    doc.status = doc.paidAmount ? 'PARTIALLY_PAID' : doc.previousActiveStatus;
    if (doc.eligibilityCompletedAt && doc.status === 'RETURN_WINDOW_ACTIVE') doc.status = 'AWAITING_PAYOUT';
  }
  if (doc.refundAdjustedAmount && (!doc.netPayableAmount || doc.status === 'AWAITING_PAYOUT') && !doc.heldAmount)
    doc.status = 'REFUND_ADJUSTED';
  await doc.save();
  if (held > previous) await notifyVendor(doc.vendorId, 'Payout amount on hold',
    'Order ' + doc.orderNumber + ' — ' + reason + '. Held: ₹' + held, { payoutId: doc.payoutId });
}

export async function syncOrderPayoutReturns(orderId) {
  const payouts = await VendorOrderPayout.find({ orderId });
  for (const doc of payouts) await syncReturns(doc);
}

async function completeEligibility(doc, now = new Date()) {
  if (now <= doc.eligibilityExpiresAt) return false;
  const expired = !doc.notificationsSent.eligibilityExpired;
  const payable = outstanding(doc);
  const becameEligible = payable > 0 && !doc.notificationsSent.awaitingPayout;
  if (!expired && !becameEligible) return false;
  doc.eligibilityCompletedAt ||= doc.eligibilityExpiresAt;
  if (expired) {
    doc.notificationsSent.eligibilityExpired = true;
    pushAudit(doc, 'ELIGIBILITY_COMPLETED', null, 'system', '7-day return window expired', {
      eligibilityCompletedAt: doc.eligibilityCompletedAt,
    });
  }
  if (doc.status === 'RETURN_WINDOW_ACTIVE') doc.status = payable ? 'AWAITING_PAYOUT' : 'ELIGIBILITY_COMPLETED';
  if (becameEligible) {
    doc.notificationsSent.awaitingPayout = true;
    pushAudit(doc, 'AWAITING_PAYOUT', null, 'system', '72-hour payout countdown active', {
      payoutDeadlineAt: doc.payoutDeadlineAt,
    });
  }
  await doc.save();
  if (expired) await notifyVendor(doc.vendorId, '7-Day Return Eligibility Expired',
    `The 7-calendar-day buyer return eligibility period has expired for order ${doc.orderNumber}.`,
    { payoutId: doc.payoutId, event: 'ELIGIBILITY_EXPIRED' });
  if (becameEligible) await notifyVendor(doc.vendorId, 'Payout Eligible — Awaiting Settlement',
    `Order ${doc.orderNumber} payout of ₹${payable} is now eligible and awaiting settlement. 72-hour deadline: ${formatIstDateTime(doc.payoutDeadlineAt)}.`,
    { payoutId: doc.payoutId, event: 'PAYOUT_ELIGIBLE' });
  return becameEligible;
}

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

  const recordedDelivery = recordedDeliveryTime(order);
  if (!recordedDelivery) return [];
  const deliveredAt = new Date(recordedDelivery);
  if (!Number.isFinite(deliveredAt.getTime())) return [];
  const eligibilityExpiresAt = returnWindowEnd(deliveredAt);
  const payoutDeadlineAt = new Date(eligibilityExpiresAt.getTime() + 72 * HOUR_MS);

  // Group items by vendorId (supports both single-vendor and multi-vendor orders)
  const byVendor = new Map();
  const lines = order.items?.length ? order.items : (order.vendorItems || []).flatMap(group =>
    group.items.map(item => ({ ...(item.toObject?.() || item), vendorId: group.vendorId })));
  for (const item of lines) {
    const vid = String(item.vendorId?._id || item.vendorId || order.vendorId?._id || order.vendorId || '');
    if (!vid) continue;
    if (!byVendor.has(vid)) byVendor.set(vid, []);
    byVendor.get(vid).push(item);
  }
  if (byVendor.size === 0 && order.vendorId) {
    byVendor.set(String(order.vendorId), []);
  }

  const grossByVendor = new Map();
  for (const [vid, items] of byVendor) {
    const group = order.vendorItems?.find(g => String(g.vendorId?._id || g.vendorId) === vid);
    grossByVendor.set(vid, items.length
      ? round2(items.reduce((sum, item) => sum + lineGross(item), group?.shipping ?? (byVendor.size === 1 ? order.shipping || 0 : 0)))
      : round2(order.totalAmount || order.total));
  }
  // Allocate the captured order fee once, carrying rounding differences to the last share.
  const totalGross = [...grossByVendor.values()].reduce((sum, value) => sum + value, 0);
  const fee = round2(order.gatewayCharges?.fee ?? order.paymentGatewayFee);
  let cumulativeGross = 0;
  let allocated = 0;
  const createdOrExisting = [];
  for (const [vid, items] of byVendor.entries()) {
    const grossAmount = grossByVendor.get(vid);
    cumulativeGross += grossAmount;
    const cumulativeFee = totalGross ? round2(fee * cumulativeGross / totalGross) : 0;
    const gatewayCharges = round2(cumulativeFee - allocated);
    allocated = cumulativeFee;
    const existing = await VendorOrderPayout.findOne({ orderId: order._id, vendorId: vid });
    if (existing) {
      createdOrExisting.push(existing.toObject());
      continue;
    }

    const payoutItems = items.map((it) => {
      const gross = lineGross(it);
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

    const agreement = await Commission.findOne({ orderId: order._id, vendorId: vid, status: { $ne: 'cancelled' } }).lean();
    const contractualDeductions = round2(agreement?.commission ?? (byVendor.size === 1 ? order.platformCommissionAmount : 0));
    const alreadyExpired = now > eligibilityExpiresAt;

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
        eligibilityExpired: false,
        awaitingPayout: false,
      },
    });

    pushAudit(doc, 'PAYOUT_RECORD_CREATED_ON_DELIVERY', null, 'system', '7-day return window started', {
      deliveredAt,
      eligibilityExpiresAt,
      payoutDeadlineAt,
    });
    try {
      await doc.save();
    } catch (err) {
      if (err.code !== 11000) throw err;
      const concurrent = await VendorOrderPayout.findOne({ orderId: order._id, vendorId: vid }).lean();
      if (!concurrent) throw err;
      createdOrExisting.push(concurrent);
      continue;
    }
    await syncReturns(doc);

    await notifyVendor(
      vid,
      'Order Entered 7-Day Return Window',
      `Order ${doc.orderNumber} entered its 7-calendar-day return window. Payout becomes eligible on ${formatIstDateTime(eligibilityExpiresAt)}.`,
      { payoutId: doc.payoutId, orderId: String(order._id) }
    );

    if (alreadyExpired) await completeEligibility(doc, now);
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
  // Correct open records created by the former 168-hour calculation. Retain the original audit.
  const legacy = await VendorOrderPayout.find({
    status: { $ne: 'PAID' },
    $expr: { $eq: [{ $subtract: ['$eligibilityExpiresAt', '$deliveredAt'] }, 168 * HOUR_MS] },
  });
  for (const doc of legacy) {
    const expiry = returnWindowEnd(doc.deliveredAt);
    const deadline = new Date(expiry.getTime() + 72 * HOUR_MS);
    await VendorOrderPayout.updateOne({ _id: doc._id, __v: doc.__v }, {
      $set: { eligibilityExpiresAt: expiry, payoutDeadlineAt: deadline },
      $inc: { __v: 1 },
      $push: { auditTrail: { action: 'IST_CALENDAR_CORRECTION', timestamp: new Date(), actorRole: 'system',
        details: { oldExpiry: doc.eligibilityExpiresAt, oldDeadline: doc.payoutDeadlineAt, expiry, deadline } } },
    }, { overwriteImmutable: true });
  }

  // 1. Sync delivered orders that don't yet have a payout record (no 50-doc cutoff)
  const existing = await VendorOrderPayout.find().select('orderId vendorId').lean();
  const recorded = new Set(existing.map(row => String(row.orderId) + ':' + row.vendorId));
  const recentDelivered = Order.find({
    status: 'delivered',
    $or: [{ deliveredAt: { $type: 'date' } }, { 'statusHistory.status': 'delivered' }],
  }).select('vendorId items.vendorId vendorItems.vendorId').lean().cursor();
  for await (const ord of recentDelivered) {
    const ids = [...(ord.items || []), ...(ord.vendorItems || []), ord].map(line => line.vendorId).filter(Boolean);
    if (ids.some(id => !recorded.has(String(ord._id) + ':' + id))) await createOrSyncPayoutForDeliveredOrder(ord._id, now);
  }

  // Include any still-held order so a rejected/closed request can release its share.
  const returnOrders = await Promise.all([
    B2cReturnRequest.distinct('orderId', { finalStatus: { $nin: ['PLE_REJECTED', 'CANCELLED', 'REPLACEMENT_COMPLETED'] } }),
    ReturnRequest.distinct('orderId', { status: { $nin: ['rejected', 'claim_rejected'] } }),
    VendorOrderPayout.distinct('orderId', { returnHeldAmount: { $gt: 0 } }),
  ]);
  for (const orderId of new Set(returnOrders.flat().map(String))) await syncOrderPayoutReturns(orderId);

  // 2. Transition RETURN_WINDOW_ACTIVE -> ELIGIBILITY_COMPLETED -> AWAITING_PAYOUT
  const expiredWindowDocs = await VendorOrderPayout.find({
    $or: [
      { 'notificationsSent.eligibilityExpired': false },
      { 'notificationsSent.awaitingPayout': false, $expr: { $gt: ['$netPayableAmount', '$paidAmount'] } },
    ],
    eligibilityExpiresAt: { $lt: now },
  });

  let transitionedToAwaiting = 0;
  for (const doc of expiredWindowDocs) {
    if (await completeEligibility(doc, now)) transitionedToAwaiting++;
  }

  // 3a. Deadline approaching (< 12 hours remaining, not yet exceeded)
  const approachingThreshold = new Date(now.getTime() + 12 * HOUR_MS);
  const approachingDocs = await VendorOrderPayout.find({
    status: { $in: deadlineStatuses },
    eligibilityCompletedAt: { $ne: null },
    $expr: { $gt: ['$netPayableAmount', '$paidAmount'] },
    'notificationsSent.deadlineApproaching': false,
    payoutDeadlineAt: { $gt: now, $lte: approachingThreshold },
  });

  for (const doc of approachingDocs) {
    doc.notificationsSent.deadlineApproaching = true;
    await doc.save();
    await notifyVendor(
      doc.vendorId,
      'Payout 72-Hour Deadline Approaching',
      `Order ${doc.orderNumber} payout (₹${outstanding(doc)}) deadline is approaching: ${formatIstDateTime(doc.payoutDeadlineAt)}.`,
      { payoutId: doc.payoutId, event: 'DEADLINE_APPROACHING' }
    );
  }

  // 3b. Deadline exceeded (separate alert flag so vendors are always notified when SLA is breached)
  const exceededDocs = await VendorOrderPayout.find({
    status: { $in: deadlineStatuses },
    eligibilityCompletedAt: { $ne: null },
    $expr: { $gt: ['$netPayableAmount', '$paidAmount'] },
    'notificationsSent.deadlineExceeded': false,
    payoutDeadlineAt: { $lte: now },
  });

  for (const doc of exceededDocs) {
    doc.notificationsSent.deadlineExceeded = true;
    pushAudit(doc, 'PAYOUT_DEADLINE_EXCEEDED', null, 'system', '72-hour contractual processing deadline exceeded', {
      payoutDeadlineAt: doc.payoutDeadlineAt,
    });
    await doc.save();
    await notifyVendor(
      doc.vendorId,
      'Payout 72-Hour Deadline Exceeded',
      `Order ${doc.orderNumber} payout (₹${outstanding(doc)}) has exceeded its 72-hour processing deadline (${formatIstDateTime(doc.payoutDeadlineAt)}).`,
      { payoutId: doc.payoutId, event: 'DEADLINE_EXCEEDED' }
    );
  }

  return {
    transitionedToAwaiting,
    deadlineAlerts: approachingDocs.length + exceededDocs.length,
    deadlineExceededAlerts: exceededDocs.length,
  };
};

/**
 * Rule 6: Partial Returns & Disputes (Item-Level Isolation)
 * Adjusts/holds ONLY the affected item, leaving undisputed eligible amount payable.
 */
export const applyPartialRefundOrDisputeToPayout = async ({
  orderId,
  vendorId = null,
  orderItemId = null,
  adjustmentKey = '',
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

  const query = { orderId };
  if (vendorId) query.vendorId = vendorId;
  if (orderItemId) query['items.orderItemId'] = orderItemId;
  else if (productId) query['items.productId'] = productId;
  const matches = await VendorOrderPayout.find(query).limit(2);
  if (!matches.length) throw new ApiError(404, 'No matching payout for this return.');
  if (matches.length !== 1) throw new ApiError(400, 'Specify the vendor for this adjustment.');
  const [doc] = matches;
  if (adjustmentKey && doc.adjustmentKeys.includes(adjustmentKey)) return doc.toObject();
  const targets = doc.items.filter(it => orderItemId
    ? String(it.orderItemId) === String(orderItemId) : productId && String(it.productId) === String(productId));
  if (targets.length > 1) throw new ApiError(400, 'Select an exact order line.');
  const [targetItem] = targets;
  const rAmt = round2(refundAmount);
  const hAmt = round2(holdAmount);
  if (rAmt < 0 || hAmt < 0 || !(rAmt + hAmt) || !Number.isFinite(rAmt + hAmt) ||
      round2(rAmt + hAmt) > (targetItem?.payableAmount ?? round2(doc.grossAmount - doc.refundAdjustedAmount - doc.heldAmount)) ||
      (hAmt && !outstanding(doc))) throw new ApiError(400, 'Adjustment exceeds the available amount.');
  if (adjustmentKey) doc.adjustmentKeys.push(adjustmentKey);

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
    doc.activeHoldReason = String(reason).trim();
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
  if (!outstanding(doc) && doc.heldAmount > 0) {
    doc.previousActiveStatus = doc.status;
    doc.status = 'ON_HOLD';
    doc.activeHoldReason = String(reason).trim();
  } else if (rAmt > 0 && doc.netPayableAmount === 0) {
    doc.status = 'REFUND_ADJUSTED';
  } else if (rAmt > 0 && ['AWAITING_PAYOUT', 'ELIGIBILITY_COMPLETED', 'REFUND_ADJUSTED'].includes(doc.status)) {
    doc.status = 'REFUND_ADJUSTED';
  }

  pushAudit(doc, 'PARTIAL_REFUND_OR_DISPUTE_APPLIED', actorId, actorRole, String(reason).trim(), {
    orderItemId, adjustmentKey, productId: productId ? String(productId) : null,
    refundAmount: rAmt,
    holdAmount: hAmt,
    netPayableAmount: doc.netPayableAmount,
  });

  await doc.save();
  if (hAmt) await notifyVendor(doc.vendorId, 'Payout amount on hold',
    'Order ' + doc.orderNumber + ': INR ' + hAmt + ' on hold. ' + reason, { payoutId: doc.payoutId });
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
  paymentProviderRef = String(paymentProviderRef || '').trim();
  if (doc.status === 'PAYOUT_PROCESSING' && doc.reconciliationStatus === 'INITIATED' && paymentProviderRef) {
    doc.paymentProviderRef = paymentProviderRef;
    doc.reconciliationStatus = 'PROVIDER_PROCESSING';
    pushAudit(doc, 'PROVIDER_PROCESSING', adminId, 'admin', 'Payment provider reference recorded', { paymentProviderRef });
    await doc.save();
    return doc.toObject();
  }
  if (!['AWAITING_PAYOUT', 'ELIGIBILITY_COMPLETED', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(doc.status)) {
    throw new ApiError(400, `Cannot initiate payout in status ${doc.status}.`);
  }
  if (doc.netPayableAmount <= doc.paidAmount) {
    throw new ApiError(400, 'No remaining payable balance to settle.');
  }

  await syncReturns(doc);
  assertEligible(doc);
  doc.status = 'PAYOUT_PROCESSING';
  doc.paymentProviderRef = String(paymentProviderRef || '').trim();
  doc.reconciliationStatus = doc.paymentProviderRef ? 'PROVIDER_PROCESSING' : 'INITIATED';
  doc.payoutProcessingStartedAt = doc.payoutProcessingStartedAt || new Date();
  doc.notificationsSent.processingStarted = true;

  pushAudit(doc, 'PAYOUT_INITIATED', adminId, 'admin', 'PLE initiated settlement', {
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
  creditVerified,
}) => {
  if (!adminId || creditVerified !== true) throw new ApiError(400, 'Verify the credited amount against the bank or provider record first.');
  if (typeof bankSettlementRef !== 'string' || !bankSettlementRef.trim()) {
    throw new ApiError(400, 'Bank settlement / UTR reference is required to confirm Paid status.');
  }

  const doc = await VendorOrderPayout.findOne({
    $or: [{ payoutId }, ...(payoutId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: payoutId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'Payout record not found.');
  if (!['PAYOUT_PROCESSING', 'PARTIALLY_PAID'].includes(doc.status)) {
    throw new ApiError(400, `Payout must be in PAYOUT_PROCESSING or PARTIALLY_PAID to confirm settlement.`);
  }

  await syncReturns(doc);
  assertEligible(doc);
  const reference = String(bankSettlementRef).trim().toUpperCase();
  if (doc.settlementRefs.includes(reference) || doc.auditTrail.some(entry =>
    entry.details?.bankSettlementRef?.trim().toUpperCase() === reference)) {
    throw new ApiError(409, 'This credit has already been recorded.');
  }
  const amountToAdd = round2(settledAmount ?? doc.netPayableAmount - doc.paidAmount);
  if (!Number.isFinite(amountToAdd) || amountToAdd > outstanding(doc))
    throw new ApiError(400, 'Settlement exceeds the unpaid balance.');
  if (amountToAdd <= 0) throw new ApiError(400, 'Settled amount must be positive.');

  doc.paidAmount = round2(doc.paidAmount + amountToAdd);
  doc.settlementRefs.push(reference);
  doc.bankSettlementRef = reference;
  doc.status = doc.paidAmount >= doc.netPayableAmount ? 'PAID' : 'PARTIALLY_PAID';
  if (doc.status === 'PAID' && doc.heldAmount) {
    doc.previousActiveStatus = 'PARTIALLY_PAID';
    doc.status = 'ON_HOLD';
  }
  if (doc.status === 'PAID') doc.paidAt = new Date();
  doc.reconciliationStatus = 'BANK_CONFIRMED';
  doc.notificationsSent.paid = doc.status === 'PAID';

  pushAudit(doc, `PAYOUT_${doc.status}`, adminId, 'admin', 'Bank credit confirmed', {
    settledAmount: amountToAdd,
    totalPaidAmount: doc.paidAmount,
    creditVerified, paymentProviderRef: doc.paymentProviderRef,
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

  if (!['PAYOUT_PROCESSING', 'PARTIALLY_PAID'].includes(doc.status)) throw new ApiError(400, 'No payment in progress.');
  doc.status = 'PAYOUT_FAILED';
  doc.reconciliationStatus = 'FAILED';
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

  await syncReturns(doc);
  assertEligible(doc);
  doc.status = 'PAYOUT_PROCESSING';
  doc.paymentProviderRef = String(paymentProviderRef || '').trim();
  doc.reconciliationStatus = doc.paymentProviderRef ? 'PROVIDER_PROCESSING' : 'INITIATED';
  doc.retryHistory.push({
    attempt: doc.retryHistory.length + 1,
    status: 'RETRIED',
    providerRef: doc.paymentProviderRef,
    actorId: adminId,
    timestamp: new Date(),
  });
  pushAudit(doc, 'PAYOUT_RETRIED', adminId, 'admin', 'Payout retried', { paymentProviderRef: doc.paymentProviderRef });
  await doc.save();

  await notifyVendor(
    doc.vendorId,
    'Payout Retried — Processing',
    `Retry initiated for order ${doc.orderNumber} payout (₹${outstanding(doc)}).`,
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

  const hAmt = holdAmount !== undefined ? round2(holdAmount) : outstanding(doc);
  if (hAmt <= 0 || hAmt > outstanding(doc)) throw new ApiError(400, 'Invalid hold amount.');
  doc.previousActiveStatus = doc.status !== 'ON_HOLD' ? doc.status : doc.previousActiveStatus;
  doc.heldAmount = round2(doc.heldAmount + hAmt);
  recomputeNetPayable(doc);
  doc.activeHoldReason = String(reason).trim();
  if (!outstanding(doc)) {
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

  if (doc.heldAmount <= doc.returnHeldAmount) throw new ApiError(400, 'No active hold.');
  const releasedAmt = round2(doc.heldAmount - doc.returnHeldAmount);
  for (const item of doc.items) {
    if (!item.disputedHoldAmount) continue;
    item.disputedHoldAmount = item.returnHeldAmount;
    item.payableAmount = round2(item.grossAmount - item.refundedAmount - item.returnHeldAmount);
    item.itemStatus = item.returnHeldAmount ? 'DISPUTED_HOLD' : !item.payableAmount ? 'FULL_REFUND' : item.refundedAmount ? 'PARTIAL_REFUND' : 'ELIGIBLE';
  }
  doc.heldAmount = doc.returnHeldAmount;
  doc.activeHoldReason = '';
  recomputeNetPayable(doc);
  if (Date.now() <= doc.eligibilityExpiresAt.getTime()) doc.status = 'RETURN_WINDOW_ACTIVE';
  else {
    doc.eligibilityCompletedAt ||= doc.eligibilityExpiresAt;
    if (doc.status === 'ON_HOLD' || doc.status === 'PAID') {
      doc.status = ['PAYOUT_PROCESSING', 'PAYOUT_FAILED'].includes(doc.previousActiveStatus)
        ? doc.previousActiveStatus : doc.paidAmount ? 'PARTIALLY_PAID' : 'AWAITING_PAYOUT';
    }
  }
  doc.holdHistory.push({
    action: 'RELEASE',
    reason: String(reason).trim(),
    amount: releasedAmt,
    actorId: adminId,
    timestamp: new Date(),
  });
  doc.notificationsSent.holdReleased = true;
  pushAudit(doc, 'PAYOUT_HOLD_RELEASED', adminId, 'admin', String(reason).trim(), { releasedAmt });
  await doc.save();

  await completeEligibility(doc);
  await notifyVendor(
    doc.vendorId,
    'Order Payout Hold Released',
    `The hold of ₹${releasedAmt} on order ${doc.orderNumber} has been released. Reason: ${String(reason).trim()}. Current status: ${doc.status}.`,
    { payoutId: doc.payoutId, event: 'HOLD_RELEASED' }
  );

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

  if (!adminId || doc.status === 'PAID' || doc.refundAdjustedAmount >= doc.grossAmount || !Number.isFinite(delta) || delta < -outstanding(doc))
    throw new ApiError(400, 'Invalid payout adjustment.');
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
    .select('-adjustmentKeys -settlementRefs')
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
    if (p.status === 'RETURN_WINDOW_ACTIVE' || (p.status === 'REFUND_ADJUSTED' && !p.eligibilityCompletedAt)) {
      summary.pendingEligibility = round2(summary.pendingEligibility + (p.netPayableAmount || 0));
    } else if (['ELIGIBILITY_COMPLETED', 'AWAITING_PAYOUT', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(p.status)) {
      summary.awaitingPayout = round2(summary.awaitingPayout + Math.max(0, (p.netPayableAmount || 0) - (p.paidAmount || 0)));
    } else if (p.status === 'PAYOUT_PROCESSING') {
      summary.payoutProcessing = round2(summary.payoutProcessing + Math.max(0, (p.netPayableAmount || 0) - (p.paidAmount || 0)));
    }
    if ((p.heldAmount || 0) > 0) {
      summary.onHold = round2(summary.onHold + p.heldAmount);
    } else if (p.status === 'ON_HOLD') {
      summary.onHold = round2(summary.onHold + (p.grossAmount || 0));
    }
    if (p.paidAmount > 0) {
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
  search = '',
  approachingDeadline = false,
} = {}) => {
  const filter = {};
  if (vendorId) filter.vendorId = vendorId;
  if (status) filter.status = status;
  if (fromDate || toDate) {
    filter.deliveredAt = {};
    if (fromDate) filter.deliveredAt.$gte = new Date(fromDate + 'T00:00:00+05:30');
    if (toDate) filter.deliveredAt.$lte = new Date(toDate + 'T23:59:59.999+05:30');
  }
  if (minAmount !== '' || maxAmount !== '') {
    filter.netPayableAmount = {};
    if (minAmount !== '') filter.netPayableAmount.$gte = Number(minAmount);
    if (maxAmount !== '') filter.netPayableAmount.$lte = Number(maxAmount);
  }
  if (String(search || '').trim()) {
    const q = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    filter.$or = [
      { payoutId: { $regex: q, $options: 'i' } },
      { orderNumber: { $regex: q, $options: 'i' } },
      { paymentProviderRef: { $regex: q, $options: 'i' } },
      { bankSettlementRef: { $regex: q, $options: 'i' } },
    ];
  }
  if (approachingDeadline === true || approachingDeadline === 'true') {
    filter.status = { $in: status ? deadlineStatuses.filter(value => value === status) : deadlineStatuses };
    filter.$expr = { $gt: ['$netPayableAmount', '$paidAmount'] };
    filter.payoutDeadlineAt = { $lte: new Date(Date.now() + 24 * HOUR_MS) };
  }

  const nowMs = Date.now();
  const payouts = await VendorOrderPayout.find(filter)
    .populate('vendorId', 'name storeName businessName email')
    .sort({ payoutDeadlineAt: 1, createdAt: -1 })
    .lean();

  const summary = {
    totalRecords: payouts.length,
    awaitingAmount: 0,
    processingAmount: 0,
    onHoldAmount: 0,
    failedCount: 0,
    paidAmount: 0,
    approaching72hCount: 0,
    exceeded72hCount: 0,
  };
  for (const p of payouts) {
    if (['ELIGIBILITY_COMPLETED', 'AWAITING_PAYOUT', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(p.status)) {
      summary.awaitingAmount = round2(summary.awaitingAmount + Math.max(0, (p.netPayableAmount || 0) - (p.paidAmount || 0)));
    }
    if (p.status === 'PAYOUT_PROCESSING') {
      summary.processingAmount = round2(summary.processingAmount + Math.max(0, (p.netPayableAmount || 0) - (p.paidAmount || 0)));
    }
    if ((p.heldAmount || 0) > 0) summary.onHoldAmount = round2(summary.onHoldAmount + p.heldAmount);
    if (p.status === 'PAYOUT_FAILED') summary.failedCount++;
    summary.paidAmount = round2(summary.paidAmount + (p.paidAmount || 0));
    if (deadlineStatuses.includes(p.status) && outstanding(p) && p.payoutDeadlineAt) {
      const rem = new Date(p.payoutDeadlineAt).getTime() - nowMs;
      if (rem <= 0) summary.exceeded72hCount++;
      else if (rem <= 24 * HOUR_MS) summary.approaching72hCount++;
    }
  }

  return { summary, payouts };
};
