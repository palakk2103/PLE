import crypto from 'crypto';
import Order from '../models/Order.model.js';
import Product from '../models/Product.model.js';
import B2cReturnRequest from '../models/B2cReturnRequest.model.js';
import B2cPreDispatchEvidence from '../models/B2cPreDispatchEvidence.model.js';
import B2cReturnPolicyConfig from '../models/B2cReturnPolicyConfig.model.js';
import Notification from '../models/Notification.model.js';
import ApiError from '../utils/ApiError.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const IST_OFFSET_MS = 330 * 60 * 1000;

const genId = (prefix) => `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const safeNotify = async ({ recipientId, recipientType, title, message, data = {} }) => {
  if (!recipientId && recipientType !== 'admin') return;
  await Notification.create({
    recipientId: recipientType === 'admin' ? undefined : recipientId,
    recipientType,
    title,
    message,
    type: 'order',
    data,
  }).catch(() => {});
};

const pushAudit = (doc, action, actorId, actorRole, details = {}) => {
  doc.auditTrail.push({
    action,
    actorId: actorId || null,
    actorRole: actorRole || 'system',
    timestamp: new Date(),
    details,
  });
};

export const getB2cReturnPolicy = async () => {
  let cfg = await B2cReturnPolicyConfig.findOne({ key: 'DEFAULT' }).lean();
  if (!cfg) {
    const created = await B2cReturnPolicyConfig.create({ key: 'DEFAULT' });
    cfg = created.toObject();
  }
  return cfg;
};

export const updateB2cReturnPolicy = async ({ adminId, updates = {} }) => {
  const allowed = [
    'applySevenDayWindowToReplacement',
    'returnShipmentArrangement',
    'customerShippingCollectionMode',
    'sellerReceiptConfirmationMode',
    'pauseTwelveHourOnMissingEvidence',
    'refundProcessingMode',
    'defaultInboundShippingCharge',
    'defaultOutboundShippingCharge',
  ];
  const patch = { updatedBy: adminId };
  for (const key of allowed) {
    if (updates[key] !== undefined) patch[key] = updates[key];
  }
  const updated = await B2cReturnPolicyConfig.findOneAndUpdate(
    { key: 'DEFAULT' },
    { $set: patch },
    { upsert: true, new: true }
  ).lean();
  return updated;
};

/**
 * Section 4: Vendor Pre-Dispatch ZIP Evidence Upload (Immutable Original)
 */
export const uploadPreDispatchEvidence = async ({
  sellerId,
  orderId,
  productId,
  quantity = 1,
  dispatchReference = '',
  zipFileUrl,
  zipFileName = 'pre-dispatch-evidence.zip',
  photos = [],
  videos = [],
}) => {
  if (!String(zipFileUrl || '').trim()) {
    throw new ApiError(400, 'Pre-dispatch ZIP file is mandatory.');
  }

  const order = await Order.findById(orderId).lean();
  if (!order) throw new ApiError(404, 'Order not found.');
  if (order.orderType === 'b2b') {
    throw new ApiError(400, 'B2B orders use QARPS, not B2C pre-dispatch return evidence.');
  }

  const existingOriginal = await B2cPreDispatchEvidence.findOne({
    orderId,
    productId,
    isOriginal: true,
  }).sort({ version: 1 });

  // Section 4.4: Once dispatch is confirmed/locked, never overwrite original evidence.
  if (existingOriginal && existingOriginal.lockedAt) {
    const latest = await B2cPreDispatchEvidence.findOne({ orderId, productId }).sort({ version: -1 }).lean();
    const nextVersion = (latest?.version || 1) + 1;
    const supplemental = await B2cPreDispatchEvidence.create({
      evidenceId: genId('B2C-EVD'),
      sellerId,
      orderId,
      productId,
      quantity: Number(quantity) || 1,
      dispatchReference: String(dispatchReference || order.orderId || ''),
      zipFileUrl: String(zipFileUrl).trim(),
      zipFileName: String(zipFileName || 'supplemental-evidence.zip').trim(),
      photos: Array.isArray(photos) ? photos : [],
      videos: Array.isArray(videos) ? videos : [],
      uploadedAt: new Date(),
      isOriginal: false,
      version: nextVersion,
      lockedAt: new Date(),
    });
    return supplemental.toObject();
  }

  // If not yet locked, create or update un-dispatched v1 draft; if original exists and locked, handled above.
  if (existingOriginal) {
    existingOriginal.zipFileUrl = String(zipFileUrl).trim();
    existingOriginal.zipFileName = String(zipFileName || 'pre-dispatch-evidence.zip').trim();
    existingOriginal.photos = Array.isArray(photos) ? photos : [];
    existingOriginal.videos = Array.isArray(videos) ? videos : [];
    existingOriginal.quantity = Number(quantity) || existingOriginal.quantity;
    existingOriginal.dispatchReference = String(dispatchReference || existingOriginal.dispatchReference);
    existingOriginal.uploadedAt = new Date();
    await existingOriginal.save();
    return existingOriginal.toObject();
  }

  const created = await B2cPreDispatchEvidence.create({
    evidenceId: genId('B2C-EVD'),
    sellerId,
    orderId,
    productId,
    quantity: Number(quantity) || 1,
    dispatchReference: String(dispatchReference || order.orderId || ''),
    zipFileUrl: String(zipFileUrl).trim(),
    zipFileName: String(zipFileName || 'pre-dispatch-evidence.zip').trim(),
    photos: Array.isArray(photos) ? photos : [],
    videos: Array.isArray(videos) ? videos : [],
    uploadedAt: new Date(),
    isOriginal: true,
    version: 1,
    lockedAt: null,
  });

  return created.toObject();
};

/**
 * Section 4.3 & 4.4: Enforce Pre-Dispatch ZIP before dispatch & lock original on dispatch confirmation
 */
export const assertAndLockPreDispatchEvidenceForOrder = async ({ orderId, sellerId }) => {
  const order = await Order.findById(orderId).lean();
  if (!order || order.orderType === 'b2b') return { lockedCount: 0 };

  const vendorItems = (order.items || []).filter(
    (item) => !sellerId || String(item.vendorId || order.vendorId) === String(sellerId)
  );
  if (vendorItems.length === 0) return { lockedCount: 0 };

  const evidences = await B2cPreDispatchEvidence.find({
    orderId,
    ...(sellerId ? { sellerId } : {}),
    isOriginal: true,
  });

  const evidenceProductIds = new Set(evidences.map((e) => String(e.productId)));
  const missingItem = vendorItems.find((item) => !evidenceProductIds.has(String(item.productId)));
  if (missingItem) {
    throw new ApiError(
      400,
      'Pre-dispatch product evidence is mandatory. Upload the required ZIP file before proceeding with dispatch.'
    );
  }

  const now = new Date();
  let lockedCount = 0;
  for (const ev of evidences) {
    if (!ev.lockedAt) {
      ev.lockedAt = now;
      await ev.save();
      lockedCount++;
    }
  }
  return { lockedCount };
};

/**
 * Section 3.2: Calculate 7-Calendar-Day Eligibility from Actual Delivery Date
 */
export const getCustomerOrderReturnEligibility = async ({ orderId, customerId }) => {
  const order = await Order.findById(orderId).lean();
  if (!order) throw new ApiError(404, 'Order not found.');
  if (String(order.userId) !== String(customerId)) {
    throw new ApiError(403, 'You are not authorized to access this order.');
  }
  if (order.orderType === 'b2b') {
    throw new ApiError(400, 'B2B orders use QARPS rather than B2C returns.');
  }

  const policy = await getB2cReturnPolicy();
  const actualDeliveryDate = order.deliveredAt || (order.status === 'delivered' ? order.updatedAt : null);
  const existingRequests = await B2cReturnRequest.find({ orderId: order._id }).lean();

  if (!actualDeliveryDate || order.status !== 'delivered') {
    return {
      eligible: false,
      reason: 'Order has not been delivered yet.',
      deliveryReceivedAt: null,
      returnDeadline: null,
      items: [],
      existingRequests,
    };
  }

  const deliveredMs = new Date(actualDeliveryDate).getTime();
  // 7 calendar days from actual delivery date (IST calendar day boundary)
  const istDelivered = new Date(deliveredMs + IST_OFFSET_MS);
  const endOfIstDay = Date.UTC(
    istDelivered.getUTCFullYear(),
    istDelivered.getUTCMonth(),
    istDelivered.getUTCDate() + Number(policy.returnWindowDays || 7),
    23,
    59,
    59,
    999
  );
  const returnDeadline = new Date(endOfIstDay - IST_OFFSET_MS);
  const withinWindow = Date.now() <= returnDeadline.getTime();

  const productIds = (order.items || []).map((i) => i.productId).filter(Boolean);
  const products = await Product.find({ _id: { $in: productIds } })
    .select('_id name returnPolicyType isReturnable')
    .lean();
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  const itemEligibility = (order.items || []).map((item) => {
    const prod = productMap.get(String(item.productId));
    const existing = existingRequests.find(
      (r) =>
        (item._id && r.orderItemId && String(r.orderItemId) === String(item._id)) ||
        String(r.productId) === String(item.productId)
    );
    let allowedOptions = ['RETURN', 'REPLACEMENT'];
    if (prod?.returnPolicyType === 'return_only') allowedOptions = ['RETURN'];
    if (prod?.returnPolicyType === 'replacement_only') allowedOptions = ['REPLACEMENT'];
    if (prod?.isReturnable === false) allowedOptions = [];

    return {
      orderItemId: item._id,
      productId: item.productId,
      productName: item.name || prod?.name || 'Product',
      quantity: item.quantity || 1,
      price: item.price || 0,
      eligible: withinWindow && allowedOptions.length > 0 && !existing,
      allowedOptions,
      existingRequest: existing || null,
    };
  });

  return {
    eligible: withinWindow && itemEligibility.some((i) => i.eligible),
    deliveryReceivedAt: actualDeliveryDate,
    returnDeadline,
    policy,
    items: itemEligibility,
    existingRequests,
  };
};

/**
 * Section 3.3–3.5: Customer Submits B2C Return or Replacement Request (Per-Product Independent)
 */
export const submitB2cReturnRequest = async ({
  orderId,
  customerId,
  productId,
  orderItemId = null,
  requestType,
  reason,
  description,
  additionalInfo = '',
  photographs = [],
  now = new Date(),
}) => {
  const reqType = String(requestType || '').toUpperCase();
  if (!['RETURN', 'REPLACEMENT'].includes(reqType)) {
    throw new ApiError(400, 'Please choose Return or Replacement explicitly.');
  }
  if (!String(reason || '').trim() || !String(description || '').trim()) {
    throw new ApiError(400, 'Reason and issue description are mandatory.');
  }
  if (!Array.isArray(photographs) || photographs.length === 0) {
    throw new ApiError(400, 'At least one photograph showing the reported problem is required.');
  }

  const order = await Order.findById(orderId).lean();
  if (!order) throw new ApiError(404, 'Order not found.');
  if (String(order.userId) !== String(customerId)) {
    throw new ApiError(403, 'You are not authorized to raise a return on this order.');
  }
  if (order.orderType === 'b2b') {
    throw new ApiError(400, 'B2B orders must use QARPS.');
  }

  const actualDeliveryDate = order.deliveredAt || (order.status === 'delivered' ? order.updatedAt : null);
  if (!actualDeliveryDate || order.status !== 'delivered') {
    throw new ApiError(400, 'Return requests are only permitted after actual delivery.');
  }

  const policy = await getB2cReturnPolicy();
  const istDelivered = new Date(new Date(actualDeliveryDate).getTime() + IST_OFFSET_MS);
  const endOfIstDay = Date.UTC(
    istDelivered.getUTCFullYear(),
    istDelivered.getUTCMonth(),
    istDelivered.getUTCDate() + Number(policy.returnWindowDays || 7),
    23,
    59,
    59,
    999
  );
  const returnDeadline = new Date(endOfIstDay - IST_OFFSET_MS);
  if (now.getTime() > returnDeadline.getTime()) {
    throw new ApiError(400, 'The 7-calendar-day return window has expired.');
  }

  const targetItem = (order.items || []).find((it) => {
    if (orderItemId && it._id && String(it._id) === String(orderItemId)) return true;
    return String(it.productId) === String(productId);
  });
  if (!targetItem) {
    throw new ApiError(404, 'Selected product was not found in this order.');
  }

  // Test 11: Independent per-product request check (does not block other items in same order)
  const duplicate = await B2cReturnRequest.findOne({
    orderId: order._id,
    productId: targetItem.productId,
    ...(targetItem._id ? { orderItemId: targetItem._id } : {}),
    finalStatus: { $nin: ['CANCELLED'] },
  }).lean();
  if (duplicate) {
    throw new ApiError(409, 'A B2C return/replacement request already exists for this product.');
  }

  const sellerId = targetItem.vendorId || order.vendorId;
  const preDispatchEv = await B2cPreDispatchEvidence.findOne({
    orderId: order._id,
    productId: targetItem.productId,
    isOriginal: true,
  }).lean();

  const pleAssessmentDeadline = new Date(now.getTime() + Number(policy.pleAssessmentHours || 12) * HOUR_MS);
  const evidenceDocs = photographs.map((url, idx) => ({
    evidenceId: genId('EVD-C'),
    uploadedBy: customerId,
    uploaderRole: 'customer',
    evidenceType: 'CUSTOMER_PHOTO',
    fileReference: String(url).trim(),
    label: `Customer Photo ${idx + 1}`,
    uploadedAt: now,
    isOriginal: true,
  }));

  if (preDispatchEv) {
    evidenceDocs.push({
      evidenceId: preDispatchEv.evidenceId,
      uploadedBy: sellerId,
      uploaderRole: 'seller',
      evidenceType: 'PRE_DISPATCH_ZIP',
      fileReference: preDispatchEv.zipFileUrl,
      label: preDispatchEv.zipFileName,
      uploadedAt: preDispatchEv.uploadedAt,
      isOriginal: true,
    });
  }

  const doc = new B2cReturnRequest({
    requestId: genId('PLE-B2C-RET'),
    orderId: order._id,
    orderNumber: order.orderId || String(order._id),
    orderItemId: targetItem._id || null,
    productId: targetItem.productId,
    productName: targetItem.name || 'Product',
    quantity: targetItem.quantity || 1,
    itemAmount: (targetItem.price || 0) * (targetItem.quantity || 1),
    customerId,
    sellerId,
    requestType: reqType,
    reason: String(reason).trim(),
    description: String(description).trim(),
    additionalInfo: String(additionalInfo || '').trim(),
    deliveryReceivedAt: new Date(actualDeliveryDate),
    returnDeadline,
    requestCreatedAt: now,
    pleAssessmentDeadline,
    preDispatchEvidenceId: preDispatchEv?._id || null,
    refundAmount: (targetItem.price || 0) * (targetItem.quantity || 1),
    replacementStatus: reqType === 'REPLACEMENT' ? 'PENDING' : 'NOT_APPLICABLE',
    finalStatus: 'PLE_ASSESSMENT_PENDING',
    evidence: evidenceDocs,
  });

  pushAudit(doc, 'CUSTOMER_REQUEST_SUBMITTED', customerId, 'customer', {
    requestType: reqType,
    productId: String(targetItem.productId),
    photoCount: photographs.length,
    pleAssessmentDeadline,
  });
  await doc.save();

  await Promise.all([
    safeNotify({
      recipientId: customerId,
      recipientType: 'user',
      title: 'Return Request Submitted',
      message:
        'Your request has been submitted successfully. PLE Support will examine the submitted evidence and communicate its decision within 12 hours after receiving the required evidence.',
      data: { requestId: doc.requestId, orderId: String(order._id) },
    }),
    safeNotify({
      recipientType: 'admin',
      title: 'New B2C Return Assessment (12h Timer)',
      message: `Request ${doc.requestId} (${reqType}) requires PLE Support verdict within 12 hours.`,
      data: { requestId: doc.requestId },
    }),
  ]);

  return {
    request: doc.toObject(),
    confirmationMessage:
      'Your request has been submitted successfully. PLE Support will examine the submitted evidence and communicate its decision within 12 hours after receiving the required evidence.',
  };
};

/**
 * Section 5: PLE Initial Assessment (APPROVE / REJECT within 12h workflow)
 */
export const submitPleInitialAssessment = async ({
  requestId,
  officerId,
  decision,
  reason,
  evidenceReviewed = [],
  now = new Date(),
}) => {
  const dec = String(decision || '').toUpperCase();
  if (!['APPROVE', 'REJECT'].includes(dec)) {
    throw new ApiError(400, 'Decision must be APPROVE or REJECT.');
  }
  if (!String(reason || '').trim()) {
    throw new ApiError(400, 'Internal assessment reason is mandatory.');
  }

  const doc = await B2cReturnRequest.findOne({
    $or: [{ requestId }, ...(requestId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: requestId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'B2C return request not found.');
  if (!['PLE_ASSESSMENT_PENDING', 'REQUEST_SUBMITTED', 'CUSTOMER_EVIDENCE_PENDING'].includes(doc.finalStatus)) {
    throw new ApiError(400, `Cannot issue initial verdict in status ${doc.finalStatus}.`);
  }

  doc.pleDecision = dec;
  doc.pleDecisionAt = now;
  doc.pleDecisionReason = String(reason).trim();
  doc.pleAssessedBy = officerId;
  doc.finalStatus = dec === 'APPROVE' ? 'PLE_APPROVED' : 'PLE_REJECTED';

  doc.decisions.push({
    decisionId: genId('DEC-INIT'),
    decisionType: 'INITIAL_ASSESSMENT',
    decision: dec,
    reason: doc.pleDecisionReason,
    officerId,
    evidenceReviewed: Array.isArray(evidenceReviewed) ? evidenceReviewed : [],
    decisionTimestamp: now,
  });

  pushAudit(doc, `PLE_INITIAL_${dec}`, officerId, 'support', {
    reason: doc.pleDecisionReason,
    evidenceReviewed,
  });
  await doc.save();

  await Promise.all([
    safeNotify({
      recipientId: doc.customerId,
      recipientType: 'user',
      title: `Return Request ${dec === 'APPROVE' ? 'Approved' : 'Rejected'}`,
      message:
        dec === 'APPROVE'
          ? `Your ${doc.requestType.toLowerCase()} request ${doc.requestId} has been approved by PLE Support. Return instructions will follow.`
          : `Your ${doc.requestType.toLowerCase()} request ${doc.requestId} was rejected by PLE Support.`,
      data: { requestId: doc.requestId },
    }),
    ...(dec === 'APPROVE'
      ? [
          safeNotify({
            recipientId: doc.sellerId,
            recipientType: 'vendor',
            title: 'B2C Return Approved by PLE',
            message: `PLE Support approved ${doc.requestType} request ${doc.requestId}. Please accept the returned product.`,
            data: { requestId: doc.requestId },
          }),
        ]
      : []),
  ]);

  return doc.toObject();
};

/**
 * Section 6 & 7.1: Record Return Shipment & Confirmed Seller Receipt -> Starts 32-Hour Dispute Timer
 */
export const recordReturnShipmentAndReceipt = async ({
  requestId,
  actorId,
  actorRole = 'admin',
  returnShipmentId = '',
  returnDispatchedAt = null,
  sellerReceivedAt = null,
}) => {
  const doc = await B2cReturnRequest.findOne({
    $or: [{ requestId }, ...(requestId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: requestId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'B2C return request not found.');

  if (returnShipmentId) {
    doc.returnShipmentId = String(returnShipmentId).trim();
    doc.returnDispatchedAt = returnDispatchedAt ? new Date(returnDispatchedAt) : new Date();
    if (!sellerReceivedAt && doc.finalStatus === 'PLE_APPROVED') {
      doc.finalStatus = 'RETURN_IN_TRANSIT';
    }
    pushAudit(doc, 'RETURN_SHIPMENT_RECORDED', actorId, actorRole, {
      returnShipmentId: doc.returnShipmentId,
    });
  }

  if (sellerReceivedAt) {
    const policy = await getB2cReturnPolicy();
    const receivedDate = new Date(sellerReceivedAt);
    const disputeDeadline = new Date(receivedDate.getTime() + Number(policy.sellerDisputeHours || 32) * HOUR_MS);

    doc.returnDeliveredAt = receivedDate;
    doc.sellerReceivedAt = receivedDate;
    doc.sellerDisputeDeadline = disputeDeadline;
    doc.sellerDisputeStatus = 'NOT_SUBMITTED';
    doc.finalStatus = 'SELLER_DISPUTE_WINDOW_ACTIVE';

    pushAudit(doc, 'SELLER_RECEIPT_CONFIRMED_32H_TIMER_STARTED', actorId, actorRole, {
      sellerReceivedAt: receivedDate,
      sellerDisputeDeadline: disputeDeadline,
    });

    await Promise.all([
      safeNotify({
        recipientId: doc.sellerId,
        recipientType: 'vendor',
        title: 'Returned Product Received — 32h Dispute Window Started',
        message: `You have 32 hours (until ${disputeDeadline.toISOString()}) to inspect ${doc.requestId} and raise a dispute if mismatched.`,
        data: { requestId: doc.requestId },
      }),
      safeNotify({
        recipientType: 'admin',
        title: 'Seller Received Returned Product',
        message: `32-hour dispute window activated for ${doc.requestId}.`,
        data: { requestId: doc.requestId },
      }),
    ]);
  }

  await doc.save();
  return doc.toObject();
};

/**
 * Section 7.3 & 7.4: Seller Submits Fresh-Evidence Dispute Strictly Within 32 Hours
 */
export const submitSellerDispute = async ({
  requestId,
  sellerId,
  disputeReason,
  discrepancyDescription,
  supportingInfo = '',
  freshPhotos = [],
  freshVideos = [],
  now = new Date(),
}) => {
  const doc = await B2cReturnRequest.findOne({
    $or: [{ requestId }, ...(requestId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: requestId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'B2C return request not found.');
  if (String(doc.sellerId) !== String(sellerId)) {
    throw new ApiError(403, 'You are not authorized to dispute this return.');
  }
  if (!doc.sellerReceivedAt || !doc.sellerDisputeDeadline) {
    throw new ApiError(400, 'The 32-hour dispute window has not started yet.');
  }
  if (doc.sellerDisputeStatus === 'SUBMITTED') {
    throw new ApiError(409, 'A seller dispute has already been submitted for this request.');
  }

  // Section 7.4: Strictly enforce 32-hour deadline
  if (doc.sellerDisputeStatus === 'EXPIRED' || now.getTime() > new Date(doc.sellerDisputeDeadline).getTime()) {
    if (doc.sellerDisputeStatus !== 'EXPIRED') {
      doc.sellerDisputeStatus = 'EXPIRED';
      doc.sellerDisputeExpiredAt = new Date(doc.sellerDisputeDeadline);
      doc.finalStatus = 'SELLER_DISPUTE_WINDOW_EXPIRED';
      pushAudit(doc, 'SELLER_DISPUTE_WINDOW_EXPIRED', null, 'system', {
        deadline: doc.sellerDisputeDeadline,
      });
      await doc.save();
    }
    throw new ApiError(400, 'The 32-hour Seller Dispute Window has expired. Late disputes are not permitted.');
  }

  if (!String(disputeReason || '').trim() || !String(discrepancyDescription || '').trim()) {
    throw new ApiError(400, 'Dispute reason and discrepancy description are mandatory.');
  }
  if (!Array.isArray(freshPhotos) || freshPhotos.length === 0) {
    throw new ApiError(400, 'Fresh photographs of the returned product as received are mandatory.');
  }

  doc.sellerDisputeId = genId('B2C-DSP');
  doc.sellerDisputeStatus = 'SUBMITTED';
  doc.sellerDisputeReason = String(disputeReason).trim();
  doc.sellerDisputeDescription = String(discrepancyDescription).trim();
  doc.sellerDisputeSupportingInfo = String(supportingInfo || '').trim();
  doc.sellerDisputeSubmittedAt = now;
  doc.finalStatus = 'PLE_INTERNAL_REVIEW';

  freshPhotos.forEach((url, idx) => {
    doc.evidence.push({
      evidenceId: genId('EVD-SD'),
      uploadedBy: sellerId,
      uploaderRole: 'seller',
      evidenceType: 'SELLER_DISPUTE_PHOTO',
      fileReference: String(url).trim(),
      label: `Seller Fresh Photo ${idx + 1}`,
      uploadedAt: now,
      isOriginal: true,
    });
  });

  (Array.isArray(freshVideos) ? freshVideos : []).forEach((url, idx) => {
    doc.evidence.push({
      evidenceId: genId('EVD-SV'),
      uploadedBy: sellerId,
      uploaderRole: 'seller',
      evidenceType: 'SELLER_DISPUTE_VIDEO',
      fileReference: String(url).trim(),
      label: `Seller Fresh Video ${idx + 1}`,
      uploadedAt: now,
      isOriginal: true,
    });
  });

  pushAudit(doc, 'SELLER_DISPUTE_SUBMITTED', sellerId, 'seller', {
    sellerDisputeId: doc.sellerDisputeId,
    freshPhotosCount: freshPhotos.length,
    freshVideosCount: Array.isArray(freshVideos) ? freshVideos.length : 0,
  });
  await doc.save();

  await Promise.all([
    safeNotify({
      recipientId: doc.sellerId,
      recipientType: 'vendor',
      title: 'Seller Dispute Submitted',
      message: `Dispute ${doc.sellerDisputeId} for ${doc.requestId} is now under PLE Internal Review.`,
      data: { requestId: doc.requestId, sellerDisputeId: doc.sellerDisputeId },
    }),
    safeNotify({
      recipientType: 'admin',
      title: 'Seller Dispute Submitted — Internal Assessment Pending',
      message: `Seller raised dispute ${doc.sellerDisputeId} on ${doc.requestId} within the 32-hour window.`,
      data: { requestId: doc.requestId, sellerDisputeId: doc.sellerDisputeId },
    }),
  ]);

  return doc.toObject();
};

/**
 * Section 8 & 9: PLE Internal Determination (SELLER_RESPONSIBLE vs CUSTOMER_RESPONSIBLE)
 */
export const submitPleInternalDetermination = async ({
  requestId,
  officerId,
  responsibility,
  reason,
  evidenceReviewed = [],
  inboundShippingCharge,
  outboundShippingCharge,
  now = new Date(),
}) => {
  const resp = String(responsibility || '').toUpperCase();
  if (!['SELLER_RESPONSIBLE', 'CUSTOMER_RESPONSIBLE'].includes(resp)) {
    throw new ApiError(400, 'Responsibility must be SELLER_RESPONSIBLE or CUSTOMER_RESPONSIBLE.');
  }
  if (!String(reason || '').trim()) {
    throw new ApiError(400, 'Internal explanation is mandatory.');
  }

  const doc = await B2cReturnRequest.findOne({
    $or: [{ requestId }, ...(requestId.match(/^[0-9a-fA-F]{24}$/) ? [{ _id: requestId }] : [])],
  });
  if (!doc) throw new ApiError(404, 'B2C return request not found.');
  if (!['PLE_INTERNAL_REVIEW', 'SELLER_DISPUTE_SUBMITTED'].includes(doc.finalStatus)) {
    throw new ApiError(400, `Cannot issue internal determination in status ${doc.finalStatus}.`);
  }

  const policy = await getB2cReturnPolicy();
  doc.finalResponsibility = resp;

  doc.decisions.push({
    decisionId: genId('DEC-INT'),
    decisionType: 'INTERNAL_DISPUTE_DETERMINATION',
    decision: resp,
    reason: String(reason).trim(),
    officerId,
    evidenceReviewed: Array.isArray(evidenceReviewed) ? evidenceReviewed : [],
    decisionTimestamp: now,
  });

  if (resp === 'SELLER_RESPONSIBLE') {
    doc.refundStatus = 'INITIATED';
    doc.refundInitiatedAt = now;
    doc.finalStatus = 'REFUND_INITIATED';
    pushAudit(doc, 'PLE_DETERMINED_SELLER_RESPONSIBLE_REFUND_INITIATED', officerId, 'admin', {
      reason,
      refundAmount: doc.refundAmount,
    });
  } else {
    const inbound = Number(inboundShippingCharge ?? policy.defaultInboundShippingCharge ?? 150);
    const outbound = Number(outboundShippingCharge ?? policy.defaultOutboundShippingCharge ?? 150);
    doc.refundStatus = 'NOT_INITIATED';
    doc.shippingChargeInbound = inbound;
    doc.shippingChargeOutbound = outbound;
    doc.shippingChargeTotal = inbound + outbound;
    doc.shippingPaymentStatus = 'PENDING';
    doc.finalStatus = 'PRODUCT_RETURN_TO_CUSTOMER';
    pushAudit(doc, 'PLE_DETERMINED_CUSTOMER_RESPONSIBLE_RETURN_ORIGINAL', officerId, 'admin', {
      reason,
      shippingChargeTotal: doc.shippingChargeTotal,
    });
  }

  await doc.save();

  await Promise.all([
    safeNotify({
      recipientId: doc.customerId,
      recipientType: 'user',
      title: resp === 'SELLER_RESPONSIBLE' ? 'Refund Initiated' : 'Return Rejected — Original Product Returning',
      message:
        resp === 'SELLER_RESPONSIBLE'
          ? `PLE resolved dispute for ${doc.requestId} in your favour. Refund of ₹${doc.refundAmount} has been initiated.`
          : `PLE determined customer responsibility for ${doc.requestId}. The original product will be returned with shipping charges ₹${doc.shippingChargeTotal}.`,
      data: { requestId: doc.requestId },
    }),
    safeNotify({
      recipientId: doc.sellerId,
      recipientType: 'vendor',
      title: `PLE Dispute Determination: ${resp}`,
      message: `PLE completed internal assessment for ${doc.requestId}: ${resp}.`,
      data: { requestId: doc.requestId },
    }),
  ]);

  return doc.toObject();
};

/**
 * Section 12: Automated Server-Side Timer Engine (Restart-safe)
 */
export const processExpiredB2cReturnTimers = async (now = new Date()) => {
  // 1. Auto-expire 32-hour Seller Dispute Windows & initiate refund/replacement
  const expiredDisputeDocs = await B2cReturnRequest.find({
    finalStatus: 'SELLER_DISPUTE_WINDOW_ACTIVE',
    sellerDisputeStatus: 'NOT_SUBMITTED',
    sellerDisputeDeadline: { $lte: now },
  });

  let expiredDisputeCount = 0;
  for (const doc of expiredDisputeDocs) {
    doc.sellerDisputeStatus = 'EXPIRED';
    doc.sellerDisputeExpiredAt = now;
    if (doc.requestType === 'REPLACEMENT') {
      doc.replacementStatus = 'PENDING';
      doc.finalStatus = 'REPLACEMENT_PENDING';
    } else {
      doc.refundStatus = 'INITIATED';
      doc.refundInitiatedAt = now;
      doc.finalStatus = 'REFUND_INITIATED';
    }
    pushAudit(doc, 'SELLER_DISPUTE_WINDOW_EXPIRED_AUTO_PROCEED', null, 'system', {
      deadline: doc.sellerDisputeDeadline,
      nextStatus: doc.finalStatus,
    });
    await doc.save();
    expiredDisputeCount++;

    await Promise.all([
      safeNotify({
        recipientId: doc.customerId,
        recipientType: 'user',
        title: doc.requestType === 'REPLACEMENT' ? 'Replacement Proceeding' : 'Refund Initiated',
        message: `Seller did not dispute ${doc.requestId} within 32 hours. Your ${doc.requestType.toLowerCase()} is now proceeding.`,
        data: { requestId: doc.requestId },
      }),
      safeNotify({
        recipientId: doc.sellerId,
        recipientType: 'vendor',
        title: '32-Hour Dispute Window Expired',
        message: `The 32-hour dispute window for ${doc.requestId} has expired.`,
        data: { requestId: doc.requestId },
      }),
      safeNotify({
        recipientType: 'admin',
        title: '32h Seller Dispute Window Expired',
        message: `${doc.requestId} auto-progressed to ${doc.finalStatus}.`,
        data: { requestId: doc.requestId },
      }),
    ]);
  }

  // 2. Alert PLE internal team for 12-hour assessment deadlines approaching/overdue
  const overdueAssessments = await B2cReturnRequest.find({
    finalStatus: 'PLE_ASSESSMENT_PENDING',
    pleAssessmentOverdueAlertSent: false,
    pleAssessmentDeadline: { $lte: new Date(now.getTime() + 2 * HOUR_MS) },
  });
  for (const doc of overdueAssessments) {
    doc.pleAssessmentOverdueAlertSent = true;
    await doc.save();
    await safeNotify({
      recipientType: 'admin',
      title: '12-Hour PLE Assessment Deadline Approaching',
      message: `B2C Return ${doc.requestId} assessment deadline is ${doc.pleAssessmentDeadline.toISOString()}.`,
      data: { requestId: doc.requestId },
    });
  }

  return { expiredDisputeCount, overdueAssessmentAlerts: overdueAssessments.length };
};

export const listCustomerB2cReturns = async (customerId) => {
  return B2cReturnRequest.find({ customerId }).sort({ createdAt: -1 }).lean();
};

export const listSellerB2cReturns = async (sellerId) => {
  return B2cReturnRequest.find({ sellerId })
    .populate('preDispatchEvidenceId')
    .sort({ createdAt: -1 })
    .lean();
};

export const listAdminB2cReturns = async () => {
  const [requests, policy] = await Promise.all([
    B2cReturnRequest.find()
      .populate('customerId', 'name email phone')
      .populate('sellerId', 'name storeName businessName email')
      .populate('preDispatchEvidenceId')
      .sort({ createdAt: -1 })
      .lean(),
    getB2cReturnPolicy(),
  ]);
  return { requests, policy };
};
