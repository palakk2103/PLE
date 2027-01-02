import crypto from 'crypto';
import Order from '../models/Order.model.js';
import Vendor from '../models/Vendor.model.js';
import QarpsAssessment from '../models/QarpsAssessment.model.js';
import QarpsPolicyConfig from '../models/QarpsPolicyConfig.model.js';
import ApiError from '../utils/ApiError.js';
import { recordedDeliveryTime, returnWindowEnd } from '../utils/returnWindow.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export const getOrCreateQarpsPolicy = async () => {
    let policy = await QarpsPolicyConfig.findOne({ isActive: true });
    if (!policy) {
        policy = await QarpsPolicyConfig.create({ isActive: true });
    }
    return policy;
};

export const updateQarpsPolicy = async (adminId, updates = {}) => {
    const policy = await getOrCreateQarpsPolicy();
    const allowed = [
        'returnWindowDays',
        'returnWindowStartsNextDay',
        'dailyDisputeChargeInr',
        'freeDisputeDays',
        'dailyBillingStartsNextDay',
        'allowUnpaidPartyParticipation',
        'requirePaymentForPleDirectedClosure',
        'sellerPostReturnObjectionDays',
        'autoAcceptOnMissedObjection',
        'sellerInitialResponseDays',
        'autoDeemAcceptOnMissedSellerResponse',
        'timezone',
    ];
    for (const k of allowed) {
        if (updates[k] !== undefined) policy[k] = updates[k];
    }
    policy.updatedBy = adminId;
    policy.version = (policy.version || 1) + 1;
    await policy.save();
    return policy.toObject();
};

export const isEligibleB2BOrder = (order) => {
    if (!order) return false;
    return Boolean(
        order.orderType !== 'b2c' ||
            order.companyId ||
            order.rfqId ||
            order.multiRfqId ||
            order.requestProductId
    );
};

const resolveChannelType = (order) => {
    if (order.multiRfqId) return 'MULTI_RFQ';
    if (order.rfqId) return 'RFQ';
    if (order.requestProductId) return 'SOURCENOW';
    const hasProposal = (order.items || []).some((i) => i.proposalId);
    if (hasProposal) return 'CNS';
    return 'B2B';
};

const pushQarpsAudit = (qarps, eventType, actorId = null, actorRole = 'system', details = {}) => {
    qarps.auditTrail.push({
        eventType,
        actorId,
        actorRole,
        details,
        timestamp: new Date(),
    });
};

/**
 * Part A: Activate QARPS for an eligible B2B order (idempotent).
 */
export const activateQarpsForOrder = async (orderId, actorId = null, actorRole = 'system') => {
    const order = await Order.findById(orderId).lean();
    if (!order) throw new ApiError(404, 'Order not found.');
    if (!isEligibleB2BOrder(order)) {
        throw new ApiError(400, 'QARPS applies strictly to eligible B2B orders only.');
    }

    const existing = await QarpsAssessment.findOne({ orderId: order._id });
    if (existing) {
        await syncQarpsDeliveryFromOrder(order, actorId, actorRole);
        return QarpsAssessment.findById(existing._id).lean();
    }

    const vendorId =
        order.vendorItems?.[0]?.vendorId ||
        order.items?.[0]?.vendorId || order.vendorId ||
        null;
    if (!vendorId) {
        throw new ApiError(400, 'Cannot activate QARPS without a linked vendor.');
    }
    const vendor = await Vendor.findById(vendorId).select('storeName businessName name').lean();

    const qarps = await QarpsAssessment.create({
        orderId: order._id,
        orderNumber: order.orderId,
        vendorId,
        vendorStoreName: vendor?.storeName || vendor?.businessName || vendor?.name || 'VENDOR',
        buyerUserId: order.userId || null,
        companyId: order.companyId || null,
        channelType: resolveChannelType(order),
        status: 'ACTIVATED',
        auditTrail: [
            {
                eventType: 'QARPS_ACTIVATED',
                actorId,
                actorRole,
                details: { orderNumber: order.orderId, channelType: resolveChannelType(order) },
                timestamp: new Date(),
            },
        ],
    });

    await syncQarpsDeliveryFromOrder(order, actorId, actorRole);
    return QarpsAssessment.findById(qarps._id).lean();
};

// Repair existing workflows on read and sync new deliveries through the normal order flow.
// Packing codes and physical verification are never fabricated for legacy orders.
export const syncQarpsDeliveryFromOrder = async (orderOrId, actorId = null, actorRole = 'system') => {
    const order = orderOrId && typeof orderOrId === 'object' && orderOrId.status
        ? orderOrId : await Order.findById(orderOrId).lean();
    if (!isEligibleB2BOrder(order) || order.status !== 'delivered') return null;
    const deliveredAt = recordedDeliveryTime(order);
    if (!deliveredAt || !Number.isFinite(new Date(deliveredAt).getTime())) return null;
    const qarps = await QarpsAssessment.findOne({ orderId: order._id }).lean();
    if (!qarps || qarps.shipping1?.deliveredAt) return qarps;
    const status = ['RETURN_OR_DISPUTE_ACTIVE', 'SETTLED'].includes(qarps.status) ? qarps.status : 'DELIVERED';
    return QarpsAssessment.findOneAndUpdate({ _id: qarps._id, 'shipping1.deliveredAt': null }, {
        $set: {
            status, 'shipping1.status': 'DELIVERED', 'shipping1.deliveredAt': deliveredAt,
            'items.$[item].deliveryStatus': 'DELIVERED', 'items.$[item].deliveredAt': deliveredAt,
        },
        $push: { auditTrail: { eventType: 'ORDER_DELIVERY_SYNCED', actorId, actorRole,
            timestamp: new Date(), details: { deliveredAt, orderNumber: order.orderId } } },
    }, { new: true, arrayFilters: [{ 'item.packingStatus': 'PACKED', 'item.deliveredAt': null }] }).lean();
};

export const getQarpsReturnEligibility = (qarps, policy, now = new Date()) => {
    const deliveredAt = qarps?.shipping1?.deliveredAt || null;
    if (!deliveredAt) return { canRequest: false, reason: 'AWAITING_DELIVERY', deliveredAt: null, deadlineAt: null,
        message: 'Return / replacement becomes available after delivery is confirmed.' };
    const days = Number(policy.returnWindowDays || 7) + (policy.returnWindowStartsNextDay ? 1 : 0);
    const deadlineAt = returnWindowEnd(deliveredAt, days);
    if (now > deadlineAt) return { canRequest: false, reason: 'WINDOW_EXPIRED', deliveredAt, deadlineAt,
        message: 'The return / replacement window has expired.' };
    if (!qarps.items?.length) return { canRequest: false, reason: 'AWAITING_ASSESSMENT_CODES', deliveredAt, deadlineAt,
        message: 'Delivery is recorded. The seller must provide the QARPS assessment codes before a return / replacement can be submitted.' };
    return { canRequest: true, reason: 'ELIGIBLE', deliveredAt, deadlineAt,
        message: 'This order is eligible for a return / replacement request.' };
};

export const getQarpsByOrderId = async (orderId) => {
    await syncQarpsDeliveryFromOrder(orderId);
    const qarps = await QarpsAssessment.findOne({ orderId }).lean();
    return qarps;
};

/**
 * Part A (3–5): Quantitative Assessment & Code Generation (QNT-CRT1-01, PLE-CRT1-STORE)
 */
export const declareAndGenerateCodes = async ({
    orderId,
    vendorId,
    actorId,
    totalPieces,
    totalCrates,
    crateAllocations, // [{ crateNumber, productAllocations: [{ productId, productName, quantity }] }]
}) => {
    const qarps = await QarpsAssessment.findOne({ orderId, vendorId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found for this order.');
    if (qarps.items.some((i) => i.immutable || i.packingStatus === 'PACKED')) {
        throw new ApiError(400, 'Cannot modify quantitative assessment after packing confirmation has started.');
    }

    const pieces = Number(totalPieces || 0);
    const cratesCount = Number(totalCrates || 0);
    if (pieces <= 0 || cratesCount <= 0) {
        throw new ApiError(400, 'Total pieces and total crates must be positive integers.');
    }
    if (!Array.isArray(crateAllocations) || crateAllocations.length !== cratesCount) {
        throw new ApiError(400, `Crate allocations must match declared crate count (${cratesCount}).`);
    }

    let sumAllocated = 0;
    const crates = [];
    const items = [];
    const storeSlug = String(qarps.vendorStoreName || 'VENDOR').trim().toUpperCase();

    for (let idx = 0; idx < crateAllocations.length; idx++) {
        const alloc = crateAllocations[idx];
        const crateNum = Number(alloc.crateNumber || idx + 1);
        const prodAllocs = Array.isArray(alloc.productAllocations) ? alloc.productAllocations : [];
        const crateQty = prodAllocs.reduce((s, p) => s + Number(p.quantity || 0), 0);
        if (crateQty <= 0) {
            throw new ApiError(400, `Crate ${crateNum} must contain at least 1 item.`);
        }
        sumAllocated += crateQty;

        crates.push({
            crateNumber: crateNum,
            crateCode: `PLE-CRT${crateNum}-${storeSlug}`,
            allocatedQuantity: crateQty,
            productAllocations: prodAllocs.map((p) => ({
                productId: p.productId || null,
                productName: String(p.productName || 'Item').trim(),
                quantity: Number(p.quantity),
            })),
        });

        let seq = 1;
        for (const p of prodAllocs) {
            const q = Number(p.quantity || 0);
            for (let j = 0; j < q; j++) {
                const code = `QNT-CRT${crateNum}-${String(seq).padStart(2, '0')}`;
                seq++;
                items.push({
                    assessmentCode: code,
                    crateNumber: crateNum,
                    productId: p.productId || null,
                    productName: String(p.productName || 'Item').trim(),
                    packingStatus: 'PENDING',
                    immutable: false,
                });
            }
        }
    }

    if (sumAllocated !== pieces) {
        throw new ApiError(
            400,
            `Allocated crate quantities (${sumAllocated}) must equal declared total pieces (${pieces}).`
        );
    }

    qarps.declaredTotalPieces = pieces;
    qarps.declaredTotalCrates = cratesCount;
    qarps.assessmentConfirmedAt = new Date();
    qarps.assessmentConfirmedBy = actorId;
    qarps.crates = crates;
    qarps.items = items;
    qarps.status = 'CODES_GENERATED';

    pushQarpsAudit(qarps, 'ASSESSMENT_CODES_GENERATED', actorId, 'vendor', {
        totalPieces: pieces,
        totalCrates: cratesCount,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part B (8 & 11): Individual Irrevocable Item Packing Confirmation
 */
export const confirmItemPacked = async ({ orderId, vendorId, actorId, assessmentCode, stickersVerified = true }) => {
    const qarps = await QarpsAssessment.findOne({ orderId, vendorId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const item = qarps.items.find((i) => i.assessmentCode === assessmentCode);
    if (!item) throw new ApiError(404, `Assessment code ${assessmentCode} not found.`);
    if (item.immutable || item.packingStatus === 'PACKED') {
        throw new ApiError(400, 'Packing confirmation is irrevocable and cannot be edited or reversed.');
    }
    if (item.packingStatus === 'MISSING') {
        throw new ApiError(400, 'Item is marked MISSING; use an authorised discrepancy process.');
    }

    item.packingStatus = 'PACKED';
    item.packedAt = new Date();
    item.packedBy = actorId;
    item.immutable = true;
    item.stickersVerified = Boolean(stickersVerified);
    qarps.status = 'PACKING_IN_PROGRESS';

    pushQarpsAudit(qarps, 'ITEM_PACKED_IRREVOCABLE', actorId, 'vendor', {
        assessmentCode,
        crateNumber: item.crateNumber,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part B (9 & 11): Bulk Crate Packing Confirmation (Strictly > 5 crates AND > 210 items)
 */
export const confirmCrateBulkPacked = async ({
    orderId,
    vendorId,
    actorId,
    crateNumber,
    stickerConfirmed = true,
    sealConfirmed = true,
}) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId, vendorId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');

    const minCrates = Number(policy.bulkCrateMinCrates ?? 5);
    const minItems = Number(policy.bulkCrateMinItems ?? 210);
    if (!(qarps.declaredTotalCrates > minCrates && qarps.declaredTotalPieces > minItems)) {
        throw new ApiError(
            400,
            `Bulk crate confirmation requires strictly more than ${minCrates} crates AND more than ${minItems} items.`
        );
    }

    const crate = qarps.crates.find((c) => c.crateNumber === Number(crateNumber));
    if (!crate) throw new ApiError(404, `Crate ${crateNumber} not found.`);
    if (crate.bulkPackedImmutable) {
        throw new ApiError(400, 'Crate bulk packing confirmation is irrevocable.');
    }

    const now = new Date();
    crate.stickerConfirmed = Boolean(stickerConfirmed);
    crate.sealConfirmed = Boolean(sealConfirmed);
    crate.bulkPackedAt = now;
    crate.bulkPackedBy = actorId;
    crate.bulkPackedImmutable = true;

    let packedCount = 0;
    for (const item of qarps.items) {
        if (item.crateNumber === Number(crateNumber) && item.packingStatus === 'PENDING') {
            item.packingStatus = 'PACKED';
            item.packedAt = now;
            item.packedBy = actorId;
            item.immutable = true;
            item.stickersVerified = true;
            packedCount++;
        }
    }
    qarps.status = 'PACKING_IN_PROGRESS';

    pushQarpsAudit(qarps, 'CRATE_BULK_PACKED_IRREVOCABLE', actorId, 'vendor', {
        crateNumber: Number(crateNumber),
        packedCount,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part B (10): Report Missing Product During Packing
 */
export const reportItemMissing = async ({ orderId, vendorId, actorId, assessmentCode, reason }) => {
    const qarps = await QarpsAssessment.findOne({ orderId, vendorId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const item = qarps.items.find((i) => i.assessmentCode === assessmentCode);
    if (!item) throw new ApiError(404, `Assessment code ${assessmentCode} not found.`);
    if (item.immutable || item.packingStatus === 'PACKED') {
        throw new ApiError(400, 'Cannot mark an already packed immutable item as missing.');
    }
    if (!String(reason || '').trim()) {
        throw new ApiError(400, 'Reason is required when reporting a missing item.');
    }

    item.packingStatus = 'MISSING';
    item.missingReason = String(reason).trim();
    item.missingReportedAt = new Date();

    pushQarpsAudit(qarps, 'ITEM_REPORTED_MISSING', actorId, 'vendor', {
        assessmentCode,
        reason: item.missingReason,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part B (12–14): Packing Completed with 4 Selected Photos + 1 Mandatory Whole-Lot Photo
 */
export const completePackingWithEvidence = async ({ orderId, vendorId, actorId, packingPhotos }) => {
    const qarps = await QarpsAssessment.findOne({ orderId, vendorId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    if (qarps.items.length === 0) {
        throw new ApiError(400, 'Generate assessment codes before completing packing.');
    }
    const pendingCount = qarps.items.filter((i) => i.packingStatus === 'PENDING').length;
    if (pendingCount > 0) {
        throw new ApiError(400, `${pendingCount} item(s) are still PENDING packing confirmation.`);
    }

    const requiredPhotos = [
        ['vulnerableArea1Url', 'Vulnerable area photo 1'],
        ['vulnerableArea2Url', 'Vulnerable area photo 2'],
        ['firstProductFirstCrateUrl', 'First product in first crate photo'],
        ['lastProductLastCrateUrl', 'Last product in last crate photo'],
        ['wholeLotPhotoUrl', 'Mandatory final whole-lot photo'],
    ];
    for (const [key, label] of requiredPhotos) {
        if (!String(packingPhotos?.[key] || '').trim()) {
            throw new ApiError(400, `${label} is mandatory to complete packing.`);
        }
    }

    const now = new Date();
    qarps.packingPhotos = {
        vulnerableArea1Url: packingPhotos.vulnerableArea1Url,
        vulnerableArea2Url: packingPhotos.vulnerableArea2Url,
        firstProductFirstCrateUrl: packingPhotos.firstProductFirstCrateUrl,
        lastProductLastCrateUrl: packingPhotos.lastProductLastCrateUrl,
        wholeLotPhotoUrl: packingPhotos.wholeLotPhotoUrl,
    };
    qarps.packingCompletedAt = now;
    qarps.packingCompletedBy = actorId;
    qarps.buyerRegisterPublishedAt = now;
    qarps.shipping1.status = 'PACKING_COMPLETED';
    qarps.status = 'PACKING_COMPLETED';

    pushQarpsAudit(qarps, 'PACKING_COMPLETED_WITH_5_PHOTOS', actorId, 'vendor', {
        wholeLotPhotoUrl: packingPhotos.wholeLotPhotoUrl,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part C (15): Delivery & Shipment State Updates (Packing Completed != Dispatched)
 */
export const updateShipping1State = async ({
    orderId,
    actorId,
    actorRole = 'vendor',
    status,
    trackingRef = '',
    carrierName = '',
    deliveredAt = null,
}) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const allowed = ['DISPATCHED', 'IN_TRANSIT', 'PARTIAL_DELIVERY', 'DELIVERED', 'EXCEPTION'];
    if (!allowed.includes(status)) {
        throw new ApiError(400, `Invalid shipment status: ${status}`);
    }
    if (!qarps.packingCompletedAt) {
        throw new ApiError(400, 'Cannot dispatch before packing is completed.');
    }

    const now = new Date();
    qarps.shipping1.status = status;
    if (trackingRef) qarps.shipping1.trackingRef = trackingRef;
    if (carrierName) qarps.shipping1.carrierName = carrierName;
    if (status === 'DISPATCHED' && !qarps.shipping1.dispatchedAt) {
        qarps.shipping1.dispatchedAt = now;
        qarps.status = 'DISPATCHED';
    }
    if (status === 'DELIVERED') {
        qarps.shipping1.deliveredAt ||= deliveredAt ? new Date(deliveredAt) : now;
        if (!['RETURN_OR_DISPUTE_ACTIVE', 'SETTLED'].includes(qarps.status)) qarps.status = 'DELIVERED';
        for (const item of qarps.items) {
            if (item.packingStatus === 'PACKED') {
                item.deliveryStatus = 'DELIVERED';
                item.deliveredAt ||= qarps.shipping1.deliveredAt;
            }
        }
    }

    pushQarpsAudit(qarps, `SHIPPING1_${status}`, actorId, actorRole, { trackingRef, carrierName });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part C (17–21): Buyer 7-Day Return / Replacement Request + Refusal Threshold Guards
 */
export const submitBuyerReturnOrReplacement = async ({
    orderId,
    buyerUserId,
    scope,
    affectedCodes = [],
    affectedCrates = [],
    reasonCategory,
    reasonDetails,
    evidenceZipUrl = '',
    extractedFiles = [],
    requestType = 'RETURN',
}) => {
    await syncQarpsDeliveryFromOrder(orderId);
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    if (!qarps.shipping1?.deliveredAt) {
        throw new ApiError(400, 'Return or replacement can only be requested after delivery.');
    }

    const eligibility = getQarpsReturnEligibility(qarps, policy);
    if (eligibility.reason === 'WINDOW_EXPIRED') {
        throw new ApiError(400, `The ${policy.returnWindowDays}-calendar-day return/replacement window has expired.`);
    }

    if (!Array.isArray(affectedCodes) || affectedCodes.length === 0) {
        throw new ApiError(400, 'Select at least one affected assessment code.');
    }
    const registeredCodes = new Set(qarps.items.map(item => item.assessmentCode));
    if (affectedCodes.some(code => !registeredCodes.has(code))) {
        throw new ApiError(400, 'Select assessment codes belonging to this order.');
    }
    if (['DAMAGED_DEFECTIVE', 'DUPLICATE_STICKERS', 'ID_MISMATCH', 'INCORRECT_ITEM'].includes(reasonCategory) && !evidenceZipUrl) {
        throw new ApiError(400, 'ZIP file with video evidence is required for damage, sticker, or mismatch claims.');
    }

    // Enforce Crate-level refusal thresholds for Duplicate Stickers (>5) and ID Mismatch (>=4)
    if (scope === 'CRATE' && ['DUPLICATE_STICKERS', 'ID_MISMATCH'].includes(reasonCategory)) {
        const codesByCrate = {};
        for (const code of affectedCodes) {
            const item = qarps.items.find((i) => i.assessmentCode === code);
            if (item) {
                codesByCrate[item.crateNumber] = (codesByCrate[item.crateNumber] || 0) + 1;
            }
        }
        const crateNums = Object.keys(codesByCrate);
        if (reasonCategory === 'DUPLICATE_STICKERS') {
            const threshold = Number(policy.duplicateStickerCrateThreshold ?? 5);
            const qualifies = crateNums.some((c) => codesByCrate[c] > threshold);
            if (!qualifies) {
                throw new ApiError(400, `Whole-crate refusal for duplicate stickers requires more than ${threshold} affected items in a crate.`);
            }
        }
        if (reasonCategory === 'ID_MISMATCH') {
            const threshold = Number(policy.mismatchedIdCrateThreshold ?? 4);
            const qualifies = crateNums.some((c) => codesByCrate[c] >= threshold);
            if (!qualifies) {
                throw new ApiError(400, `Whole-crate refusal for mismatched IDs requires at least ${threshold} affected items in a crate.`);
            }
        }
    }

    const reqNum = `QARPS-REQ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    qarps.returnRequests.push({
        requestNumber: reqNum,
        submittedBy: buyerUserId,
        submittedAt: new Date(),
        scope,
        affectedCodes,
        affectedCrates,
        reasonCategory,
        reasonDetails: String(reasonDetails || '').trim(),
        evidenceZipUrl,
        extractedFiles,
        requestType,
        status: 'SUBMITTED',
        returnShippingLiability: reasonCategory === 'GOOD_PRODUCT_VOLUNTARY' ? 'BUYER' : 'PENDING',
    });
    qarps.status = 'RETURN_OR_DISPUTE_ACTIVE';

    pushQarpsAudit(qarps, 'RETURN_OR_REPLACEMENT_SUBMITTED', buyerUserId, 'buyer', {
        requestNumber: reqNum,
        scope,
        affectedCount: affectedCodes.length,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part D (25–27): Approve Replacement, (RPL) Codes, 75% Crate Threshold & Shipping 2
 */
export const approveReplacementAndTriggerShipping2 = async ({ orderId, actorId, actorRole = 'admin', requestId }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const reqDoc = qarps.returnRequests.id(requestId);
    if (!reqDoc) throw new ApiError(404, 'Return/replacement request not found.');

    reqDoc.status = 'APPROVED';
    reqDoc.sellerDecision = 'ACCEPTED';
    reqDoc.sellerDecisionAt = new Date();
    reqDoc.settlementStatus = 'APPROVED';

    const thresholdPct = Number(policy.replacementCrateThresholdPercent ?? 75);
    const affectedByCrate = {};
    for (const code of reqDoc.affectedCodes) {
        const item = qarps.items.find((i) => i.assessmentCode === code);
        if (item) {
            item.replacementCode = `${item.assessmentCode} (RPL)`;
            item.replacementStatus = 'APPROVED';
            affectedByCrate[item.crateNumber] = (affectedByCrate[item.crateNumber] || 0) + 1;
        }
    }

    const replacementCrates = [];
    for (const [crateStr, replacedCount] of Object.entries(affectedByCrate)) {
        const crateNum = Number(crateStr);
        const origCrate = qarps.crates.find((c) => c.crateNumber === crateNum);
        const origQty = origCrate?.allocatedQuantity || 1;
        const pct = Math.round(((replacedCount / origQty) * 100) * 100) / 100;
        const newCrateTriggered = pct > thresholdPct;
        replacementCrates.push({
            replacementCrateCode: newCrateTriggered
                ? `${origCrate?.crateCode || `PLE-CRT${crateNum}`}-RPL`
                : origCrate?.crateCode || `PLE-CRT${crateNum}`,
            originalCrateNumber: crateNum,
            replacedCount,
            originalCrateCount: origQty,
            percentReplaced: pct,
            newCrateTriggered,
        });
    }

    qarps.shipping2 = {
        active: true,
        status: 'PENDING_PACKING',
        replacementCrates,
        packingPhotos: {},
    };

    pushQarpsAudit(qarps, 'REPLACEMENT_APPROVED_SHIPPING2_ACTIVATED', actorId, actorRole, {
        requestId,
        replacementCrates,
    });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Part E (28–39): Embedded Dispute Window, Colour Pill, Nudges, Slow-Slot & ₹10/Day Billing
 */
export const openEmbeddedDispute = async ({ orderId, actorId, actorRole, affectedCodes = [], affectedCrates = [], reason }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    if (!String(reason || '').trim()) throw new ApiError(400, 'Dispute reason is required.');

    const now = new Date();
    const sellerResponseDays = Number(policy.sellerInitialResponseDays ?? 2);
    const disputeNumber = `QARPS-DSP-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    qarps.disputes.push({
        disputeNumber,
        openedBy: actorId,
        openedByRole: actorRole,
        openedAt: now,
        sellerResponseDeadlineAt: new Date(now.getTime() + sellerResponseDays * DAY_MS),
        affectedCodes,
        affectedCrates,
        reason: String(reason).trim(),
        status: 'AWAITING_SELLER_RESPONSE',
        prioritySlot: 'HIGH_SPEED',
        assignedPersonnel: { gender: 'UNASSIGNED', pillColor: 'grey' },
        messages: [
            {
                senderRole: 'system',
                senderName: 'QARPS System',
                text: `Dispute ${disputeNumber} opened inside order ${qarps.orderNumber}. Seller has ${sellerResponseDays} calendar days (IST) to respond.`,
                isSystemNotice: true,
            },
        ],
        payoutHoldActive: true,
    });
    qarps.status = 'RETURN_OR_DISPUTE_ACTIVE';

    pushQarpsAudit(qarps, 'EMBEDDED_DISPUTE_OPENED', actorId, actorRole, { disputeNumber });
    await qarps.save();
    return qarps.toObject();
};

export const assignDisputePersonnel = async ({ orderId, disputeId, adminId, personnelAdminId, personnelName, gender }) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');

    const g = String(gender || 'UNASSIGNED').toUpperCase();
    const pillColor = g === 'FEMALE' ? 'pink' : g === 'MALE' ? 'green' : 'grey';
    dispute.assignedPersonnel = {
        adminId: personnelAdminId || adminId,
        name: String(personnelName || 'PLE Officer').trim(),
        gender: ['FEMALE', 'MALE'].includes(g) ? g : 'UNASSIGNED',
        pillColor,
        assignedAt: new Date(),
    };
    dispute.status = 'UNDER_PLE_REVIEW';

    pushQarpsAudit(qarps, 'DISPUTE_PERSONNEL_ASSIGNED', adminId, 'admin', { disputeId, pillColor, gender: g });
    await qarps.save();
    return qarps.toObject();
};

export const postDisputeMessage = async ({ orderId, disputeId, senderId, senderRole, senderName, text, attachments = [] }) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');
    if (!String(text || '').trim()) throw new ApiError(400, 'Message text is required.');

    dispute.messages.push({
        senderId,
        senderRole,
        senderName: senderName || senderRole,
        text: String(text).trim(),
        attachments,
        createdAt: new Date(),
    });
    if (senderRole === 'vendor' && !dispute.sellerRespondedAt) {
        dispute.sellerRespondedAt = new Date();
    }
    await qarps.save();
    return qarps.toObject();
};

export const issueDisputeNudge = async ({ orderId, disputeId, actorId, actorRole, nudgeType, proposedResolution }) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');

    const isBinding = nudgeType === 'PLE_BINDING_NUDGE';
    dispute.nudges.push({
        nudgeType,
        issuedBy: actorId,
        issuedByRole: actorRole,
        proposedResolution: String(proposedResolution || '').trim(),
        status: isBinding ? 'BINDING_ACTIVE' : 'PENDING',
        createdAt: new Date(),
    });
    dispute.status = isBinding ? 'PLE_BINDING_NUDGE' : 'NUDGE_ISSUED';
    dispute.messages.push({
        senderId: actorId,
        senderRole: actorRole,
        senderName: isBinding ? 'PLE Binding Direction' : `${actorRole} Nudge`,
        text: `[${nudgeType}] ${proposedResolution}`,
        isSystemNotice: true,
        createdAt: new Date(),
    });

    pushQarpsAudit(qarps, `NUDGE_${nudgeType}`, actorId, actorRole, { disputeId, proposedResolution });
    await qarps.save();
    return qarps.toObject();
};

export const accrueDisputeDailyBillingAndSlowSlot = async ({ orderId, disputeId, asOfDate = new Date() }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');
    if (dispute.status === 'CLOSED') return qarps.toObject();

    const openedMs = new Date(dispute.openedAt).getTime();
    const asOfMs = new Date(asOfDate).getTime();
    // Day 1 starts on dispute creation date (IST calendar days)
    const totalDaysOpen = Math.max(1, Math.floor((asOfMs - openedMs) / DAY_MS) + 1);
    const freeDays = Number(policy.freeDisputeDays ?? 30);
    // First 30 calendar days are completely fee-free; ₹10/day accumulates from Day 31 onwards
    const chargeableDays = Math.max(0, totalDaysOpen - freeDays);
    const rate = Number(policy.dailyDisputeChargeInr ?? 10);

    dispute.billing.dailyRatePerPartyInr = rate;
    dispute.billing.chargeableDays = chargeableDays;
    dispute.billing.buyerDueInr = chargeableDays * rate;
    dispute.billing.sellerDueInr = chargeableDays * rate;
    dispute.billing.buyerPaymentStatus =
        chargeableDays === 0 || dispute.billing.buyerPaidInr >= dispute.billing.buyerDueInr ? 'PAID' : 'UNPAID';
    dispute.billing.sellerPaymentStatus =
        chargeableDays === 0 || dispute.billing.sellerPaidInr >= dispute.billing.sellerDueInr ? 'PAID' : 'UNPAID';

    if (totalDaysOpen > Number(policy.slowSlotAfterDays ?? 30) && dispute.prioritySlot !== 'SLOW_SLOT') {
        dispute.prioritySlot = 'SLOW_SLOT';
        dispute.movedToSlowSlotAt = new Date();
    }

    await qarps.save();
    return qarps.toObject();
};

export const payDisputeCharges = async ({ orderId, disputeId, party, actorId, amount }) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');

    const amt = Number(amount || 0);
    if (amt <= 0) throw new ApiError(400, 'Payment amount must be greater than 0.');

    const receiptRef = `QARPS-PAY-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    if (party === 'BUYER') {
        dispute.billing.buyerPaidInr += amt;
        if (dispute.billing.buyerPaidInr >= dispute.billing.buyerDueInr) {
            dispute.billing.buyerPaymentStatus = 'PAID';
            dispute.billing.buyerPaidAt = new Date();
            dispute.billing.buyerReceiptRef = receiptRef;
        }
    } else if (party === 'SELLER') {
        dispute.billing.sellerPaidInr += amt;
        if (dispute.billing.sellerPaidInr >= dispute.billing.sellerDueInr) {
            dispute.billing.sellerPaymentStatus = 'PAID';
            dispute.billing.sellerPaidAt = new Date();
            dispute.billing.sellerReceiptRef = receiptRef;
        }
    } else {
        throw new ApiError(400, 'Party must be BUYER or SELLER.');
    }

    pushQarpsAudit(qarps, `DISPUTE_CHARGE_PAID_${party}`, actorId, party.toLowerCase(), {
        disputeId,
        amount: amt,
        receiptRef,
    });
    await qarps.save();
    return qarps.toObject();
};

export const closeDispute = async ({ orderId, disputeId, actorId, actorRole, resolutionOutcome, isPleDirected = false }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const dispute = qarps.disputes.id(disputeId);
    if (!dispute) throw new ApiError(404, 'Dispute not found.');

    const mustPay = !isPleDirected || policy.requirePaymentForPleDirectedClosure;
    if (mustPay && (dispute.billing.buyerPaymentStatus !== 'PAID' || dispute.billing.sellerPaymentStatus !== 'PAID')) {
        throw new ApiError(
            400,
            'Dispute closure remains pending until both buyer and seller dispute charges are paid.'
        );
    }

    dispute.status = 'CLOSED';
    dispute.payoutHoldActive = false;
    dispute.closedByPleDirected = Boolean(isPleDirected);
    dispute.resolutionOutcome = String(resolutionOutcome || 'Resolved').trim();
    dispute.closedAt = new Date();
    dispute.closedBy = actorId;

    pushQarpsAudit(qarps, isPleDirected ? 'DISPUTE_CLOSED_PLE_DIRECTED' : 'DISPUTE_CLOSED', actorId, actorRole, {
        disputeId,
        resolutionOutcome,
        isPleDirected,
        outstandingBuyerFeeInr: dispute.billing.buyerPaymentStatus === 'UNPAID' ? dispute.billing.buyerDueInr : 0,
        outstandingSellerFeeInr: dispute.billing.sellerPaymentStatus === 'UNPAID' ? dispute.billing.sellerDueInr : 0,
    });
    await qarps.save();
    return qarps.toObject();
};

export const recordReturnPhysicalReceipt = async ({ orderId, requestId, actorId, actorRole = 'vendor', receivedAt = new Date() }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const reqDoc = qarps.returnRequests.id(requestId);
    if (!reqDoc) throw new ApiError(404, 'Return request not found.');

    const receiptTime = new Date(receivedAt);
    reqDoc.physicalReceiptAt = receiptTime;
    reqDoc.objectionDeadlineAt = new Date(
        receiptTime.getTime() + Number(policy.sellerPostReturnObjectionDays ?? 2) * DAY_MS
    );

    pushQarpsAudit(qarps, 'RETURN_PHYSICAL_RECEIPT_RECORDED', actorId, actorRole, {
        requestId,
        objectionDeadlineAt: reqDoc.objectionDeadlineAt,
    });
    await qarps.save();
    return qarps.toObject();
};

export const submitSellerPostReturnObjection = async ({ orderId, requestId, vendorId, actorId, objectionText, evidenceUrls = [] }) => {
    const qarps = await QarpsAssessment.findOne({ orderId, vendorId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const reqDoc = qarps.returnRequests.id(requestId);
    if (!reqDoc) throw new ApiError(404, 'Return request not found.');
    if (!reqDoc.objectionDeadlineAt) {
        throw new ApiError(400, 'Physical receipt of returned goods must be recorded first.');
    }
    if (Date.now() > new Date(reqDoc.objectionDeadlineAt).getTime()) {
        throw new ApiError(400, 'The two-calendar-day post-return-receipt objection period has expired.');
    }

    reqDoc.sellerObjectionSubmittedAt = new Date();
    reqDoc.sellerObjectionText = String(objectionText || '').trim();
    reqDoc.sellerObjectionEvidenceUrls = evidenceUrls;

    pushQarpsAudit(qarps, 'SELLER_POST_RETURN_OBJECTION_SUBMITTED', actorId, 'vendor', { requestId });
    await qarps.save();
    return qarps.toObject();
};

/**
 * Evaluates 2-calendar-day IST deadlines:
 * 1) Seller non-response within 2 days of dispute submission -> Deemed Acceptance.
 * 2) Seller missed objection within 2 days of physical return receipt -> Auto-Accept & Refund Initiated.
 */
export const evaluateQarpsDeadlinesAndAutoAccept = async ({ orderId, asOfDate = new Date(), actorId = null }) => {
    const [qarps, policy] = await Promise.all([
        QarpsAssessment.findOne({ orderId }),
        getOrCreateQarpsPolicy(),
    ]);
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');

    const now = new Date(asOfDate);
    let updated = false;

    for (const dispute of qarps.disputes) {
        if (
            policy.autoDeemAcceptOnMissedSellerResponse !== false &&
            dispute.status !== 'CLOSED' &&
            !dispute.sellerRespondedAt &&
            !dispute.autoDeemedAcceptedAt &&
            dispute.sellerResponseDeadlineAt &&
            now.getTime() > new Date(dispute.sellerResponseDeadlineAt).getTime()
        ) {
            dispute.autoDeemedAcceptedAt = now;
            dispute.autoDeemedAcceptedReason = 'Seller failed to respond within 2 calendar days (IST) of dispute submission.';
            dispute.status = 'FINANCIAL_SETTLEMENT';
            dispute.messages.push({
                senderRole: 'system',
                senderName: 'QARPS System',
                text: 'Automatic Deemed Acceptance recorded: Seller did not respond within 2 calendar days (IST). Return & refund process proceeds.',
                isSystemNotice: true,
                createdAt: now,
            });
            pushQarpsAudit(qarps, 'SELLER_NON_RESPONSE_DEEMED_ACCEPTED', actorId, 'system', {
                disputeId: dispute._id,
                disputeNumber: dispute.disputeNumber,
            });
            updated = true;
        }
    }

    for (const reqDoc of qarps.returnRequests) {
        if (
            policy.autoAcceptOnMissedObjection !== false &&
            reqDoc.physicalReceiptAt &&
            !reqDoc.sellerObjectionSubmittedAt &&
            !reqDoc.autoAcceptedAt &&
            reqDoc.objectionDeadlineAt &&
            now.getTime() > new Date(reqDoc.objectionDeadlineAt).getTime()
        ) {
            reqDoc.autoAcceptedAt = now;
            reqDoc.status = 'APPROVED';
            reqDoc.sellerDecision = 'ACCEPTED';
            reqDoc.sellerDecisionAt = now;
            reqDoc.settlementStatus = 'REFUND_INITIATED';
            pushQarpsAudit(qarps, 'RETURN_OBJECTION_MISSED_AUTO_ACCEPTED', actorId, 'system', {
                requestId: reqDoc._id,
                requestNumber: reqDoc.requestNumber,
            });
            updated = true;
        }
    }

    if (updated) {
        await qarps.save();
    }
    return qarps.toObject();
};

/**
 * Part F (Rule 7): Separate QMF & Commission Financial Adjustment Record on Approved Returns.
 * Replacements (Shipping 2) never attract duplicate QMF or commission charges.
 */
export const recordReturnFinancialAdjustment = async ({
    orderId,
    requestId,
    adminId,
    eligibleSalesReversedInr = 0,
    commissionReversedInr = 0,
    refundAmount = 0,
}) => {
    const qarps = await QarpsAssessment.findOne({ orderId });
    if (!qarps) throw new ApiError(404, 'QARPS workflow not found.');
    const reqDoc = qarps.returnRequests.id(requestId);
    if (!reqDoc) throw new ApiError(404, 'Return request not found.');

    const isReplacement = reqDoc.requestType === 'REPLACEMENT';
    const adjRef = `QARPS-ADJ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    reqDoc.refundAmount = isReplacement ? 0 : Math.max(0, Number(refundAmount || 0));
    reqDoc.commissionAdjusted = isReplacement ? 0 : Math.max(0, Number(commissionReversedInr || 0));
    reqDoc.settlementStatus = isReplacement ? 'SELLER_SETTLED' : 'PAYMENT_COMPLETED';
    reqDoc.qmfAdjustmentRecord = {
        adjustmentRef: adjRef,
        eligibleSalesReversedInr: isReplacement ? 0 : Math.max(0, Number(eligibleSalesReversedInr || 0)),
        commissionReversedInr: isReplacement ? 0 : Math.max(0, Number(commissionReversedInr || 0)),
        isReplacementNoCharge: isReplacement,
        recordedBy: adminId,
        recordedAt: new Date(),
    };

    pushQarpsAudit(qarps, 'QARPS_FINANCIAL_ADJUSTMENT_RECORDED', adminId, 'admin', {
        requestId,
        adjustmentRef: adjRef,
        isReplacementNoCharge: isReplacement,
        eligibleSalesReversedInr: reqDoc.qmfAdjustmentRecord.eligibleSalesReversedInr,
        commissionReversedInr: reqDoc.qmfAdjustmentRecord.commissionReversedInr,
    });
    await qarps.save();
    return qarps.toObject();
};
