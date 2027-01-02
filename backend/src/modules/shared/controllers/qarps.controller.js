import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import QarpsAssessment from '../../../models/QarpsAssessment.model.js';
import Order from '../../../models/Order.model.js';
import User from '../../../models/User.model.js';
import PurchaseOrder from '../../../models/PurchaseOrder.model.js';
import mongoose from 'mongoose';
import {
    getOrCreateQarpsPolicy,
    updateQarpsPolicy,
    activateQarpsForOrder,
    getQarpsByOrderId,
    getQarpsReturnEligibility,
    declareAndGenerateCodes,
    confirmItemPacked,
    confirmCrateBulkPacked,
    reportItemMissing,
    completePackingWithEvidence,
    updateShipping1State,
    submitBuyerReturnOrReplacement,
    approveReplacementAndTriggerShipping2,
    openEmbeddedDispute,
    assignDisputePersonnel,
    postDisputeMessage,
    issueDisputeNudge,
    accrueDisputeDailyBillingAndSlowSlot,
    payDisputeCharges,
    closeDispute,
    recordReturnPhysicalReceipt,
    submitSellerPostReturnObjection,
    evaluateQarpsDeadlinesAndAutoAccept,
    recordReturnFinancialAdjustment,
} from '../../../services/qarps.service.js';

export const getQarpsPolicyHandler = asyncHandler(async (req, res) => {
    const policy = await getOrCreateQarpsPolicy();
    return res.status(200).json(new ApiResponse(200, { policy }, 'QARPS policy loaded.'));
});

export const updateQarpsPolicyHandler = asyncHandler(async (req, res) => {
    const policy = await updateQarpsPolicy(req.user.id, req.body);
    return res.status(200).json(new ApiResponse(200, { policy }, 'QARPS policy updated.'));
});

const assertBuyerOrderAccess = async (req) => {
    if (!['customer', 'b2bAdmin', 'b2bEmployee'].includes(req.user.role)) return;
    if (!mongoose.isValidObjectId(req.params.orderId)) throw new ApiError(400, 'Invalid order ID.');
    const order = await Order.findById(req.params.orderId).select('userId companyId').lean();
    if (!order) throw new ApiError(404, 'Order not found.');
    if (String(order.userId) === String(req.user.id)) return;
    const buyer = await User.findById(req.user.id).select('companyId').lean();
    if (order.companyId && buyer?.companyId && String(order.companyId) === String(buyer.companyId)) {
        if (req.user.role === 'b2bAdmin') return;
        if (req.user.role === 'b2bEmployee') {
            // Match the existing Order Confirmations access rule for employee-created RFQs.
            const pos = await PurchaseOrder.find({ orderId: req.params.orderId, companyId: buyer.companyId })
                .populate('rfqId', 'createdByEmployeeId').lean();
            if (pos.some(po => String(po.rfqId?.createdByEmployeeId) === String(req.user.id))) return;
        }
    }
    throw new ApiError(403, 'This order is not available to this buyer.');
};

export const getOrActivateOrderQarps = asyncHandler(async (req, res) => {
    await assertBuyerOrderAccess(req);
    const { orderId } = req.params;
    let qarps = await getQarpsByOrderId(orderId);
    if (!qarps) {
        qarps = await activateQarpsForOrder(orderId, req.user.id, req.user.role || 'system');
    }
    const policy = await getOrCreateQarpsPolicy();
    const returnEligibility = getQarpsReturnEligibility(qarps, policy);
    return res.status(200).json(new ApiResponse(200, { qarps, returnEligibility }, 'QARPS workflow loaded.'));
});

export const declareCodesHandler = asyncHandler(async (req, res) => {
    const qarps = await declareAndGenerateCodes({
        orderId: req.params.orderId,
        vendorId: req.user.id,
        actorId: req.user.id,
        totalPieces: req.body.totalPieces,
        totalCrates: req.body.totalCrates,
        crateAllocations: req.body.crateAllocations,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Assessment codes generated.'));
});

export const confirmItemPackedHandler = asyncHandler(async (req, res) => {
    const qarps = await confirmItemPacked({
        orderId: req.params.orderId,
        vendorId: req.user.id,
        actorId: req.user.id,
        assessmentCode: req.body.assessmentCode,
        stickersVerified: req.body.stickersVerified,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Item packed confirmation recorded (irrevocable).'));
});

export const confirmCrateBulkPackedHandler = asyncHandler(async (req, res) => {
    const qarps = await confirmCrateBulkPacked({
        orderId: req.params.orderId,
        vendorId: req.user.id,
        actorId: req.user.id,
        crateNumber: req.body.crateNumber,
        stickerConfirmed: req.body.stickerConfirmed,
        sealConfirmed: req.body.sealConfirmed,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Crate bulk packing confirmation recorded (irrevocable).'));
});

export const reportItemMissingHandler = asyncHandler(async (req, res) => {
    const qarps = await reportItemMissing({
        orderId: req.params.orderId,
        vendorId: req.user.id,
        actorId: req.user.id,
        assessmentCode: req.body.assessmentCode,
        reason: req.body.reason,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Missing item discrepancy recorded.'));
});

export const completePackingHandler = asyncHandler(async (req, res) => {
    const qarps = await completePackingWithEvidence({
        orderId: req.params.orderId,
        vendorId: req.user.id,
        actorId: req.user.id,
        packingPhotos: req.body.packingPhotos || req.body,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Packing completed with 4+1 evidence photos.'));
});

export const updateShipping1Handler = asyncHandler(async (req, res) => {
    const qarps = await updateShipping1State({
        orderId: req.params.orderId,
        actorId: req.user.id,
        actorRole: req.user.role || 'vendor',
        status: req.body.status,
        trackingRef: req.body.trackingRef,
        carrierName: req.body.carrierName,
        deliveredAt: req.body.deliveredAt,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Shipment state updated.'));
});

export const submitReturnRequestHandler = asyncHandler(async (req, res) => {
    await assertBuyerOrderAccess(req);
    const qarps = await submitBuyerReturnOrReplacement({
        orderId: req.params.orderId,
        buyerUserId: req.user.id,
        scope: req.body.scope,
        affectedCodes: req.body.affectedCodes,
        affectedCrates: req.body.affectedCrates,
        reasonCategory: req.body.reasonCategory,
        reasonDetails: req.body.reasonDetails,
        evidenceZipUrl: req.body.evidenceZipUrl,
        extractedFiles: req.body.extractedFiles,
        requestType: req.body.requestType,
    });
    return res.status(201).json(new ApiResponse(201, { qarps }, 'Return/replacement request submitted.'));
});

export const approveReplacementHandler = asyncHandler(async (req, res) => {
    const qarps = await approveReplacementAndTriggerShipping2({
        orderId: req.params.orderId,
        actorId: req.user.id,
        actorRole: req.user.role || 'admin',
        requestId: req.params.requestId,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Replacement approved and Shipping 2 activated.'));
});

export const openDisputeHandler = asyncHandler(async (req, res) => {
    const qarps = await openEmbeddedDispute({
        orderId: req.params.orderId,
        actorId: req.user.id,
        actorRole: req.user.role || 'buyer',
        affectedCodes: req.body.affectedCodes,
        affectedCrates: req.body.affectedCrates,
        reason: req.body.reason,
    });
    return res.status(201).json(new ApiResponse(201, { qarps }, 'Embedded order dispute opened.'));
});

export const assignPersonnelHandler = asyncHandler(async (req, res) => {
    const qarps = await assignDisputePersonnel({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        adminId: req.user.id,
        personnelAdminId: req.body.personnelAdminId,
        personnelName: req.body.personnelName,
        gender: req.body.gender,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'PLE personnel assigned and colour pill updated.'));
});

export const postDisputeMessageHandler = asyncHandler(async (req, res) => {
    const qarps = await postDisputeMessage({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        senderId: req.user.id,
        senderRole: req.user.role || 'user',
        senderName: req.user.name || req.user.storeName || req.user.role,
        text: req.body.text,
        attachments: req.body.attachments,
    });
    return res.status(201).json(new ApiResponse(201, { qarps }, 'Message posted inside order dispute.'));
});

export const issueNudgeHandler = asyncHandler(async (req, res) => {
    const qarps = await issueDisputeNudge({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        actorId: req.user.id,
        actorRole: req.user.role || 'user',
        nudgeType: req.body.nudgeType,
        proposedResolution: req.body.proposedResolution,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Nudge recorded.'));
});

export const accrueBillingHandler = asyncHandler(async (req, res) => {
    const qarps = await accrueDisputeDailyBillingAndSlowSlot({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        asOfDate: req.body.asOfDate || new Date(),
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Dispute daily billing & slot updated.'));
});

export const payDisputeChargesHandler = asyncHandler(async (req, res) => {
    const inferredParty = req.user.role === 'vendor' ? 'SELLER' : 'BUYER';
    const qarps = await payDisputeCharges({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        party: req.body.party || inferredParty,
        actorId: req.user.id,
        amount: req.body.amount,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Dispute charges payment recorded.'));
});

export const closeDisputeHandler = asyncHandler(async (req, res) => {
    const qarps = await closeDispute({
        orderId: req.params.orderId,
        disputeId: req.params.disputeId,
        actorId: req.user.id,
        actorRole: req.user.role || 'admin',
        resolutionOutcome: req.body.resolutionOutcome,
        isPleDirected: Boolean(req.body.isPleDirected),
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Dispute closed.'));
});

export const recordReturnReceiptHandler = asyncHandler(async (req, res) => {
    const qarps = await recordReturnPhysicalReceipt({
        orderId: req.params.orderId,
        requestId: req.params.requestId,
        actorId: req.user.id,
        actorRole: req.user.role || 'vendor',
        receivedAt: req.body.receivedAt || new Date(),
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Return physical receipt recorded; 2-day objection clock started.'));
});

export const submitSellerObjectionHandler = asyncHandler(async (req, res) => {
    const qarps = await submitSellerPostReturnObjection({
        orderId: req.params.orderId,
        requestId: req.params.requestId,
        vendorId: req.user.id,
        actorId: req.user.id,
        objectionText: req.body.objectionText,
        evidenceUrls: req.body.evidenceUrls,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'Seller post-return objection recorded.'));
});

export const listAdminQarpsDisputesHandler = asyncHandler(async (req, res) => {
    const assessments = await QarpsAssessment.find({
        $or: [{ 'disputes.0': { $exists: true } }, { 'returnRequests.0': { $exists: true } }],
    })
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean();
    return res.status(200).json(new ApiResponse(200, { assessments }, 'QARPS disputes & returns loaded.'));
});

export const evaluateDeadlinesHandler = asyncHandler(async (req, res) => {
    const qarps = await evaluateQarpsDeadlinesAndAutoAccept({
        orderId: req.params.orderId,
        asOfDate: req.body?.asOfDate || new Date(),
        actorId: req.user?.id || null,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'QARPS 2-day deadlines evaluated.'));
});

export const recordFinancialAdjustmentHandler = asyncHandler(async (req, res) => {
    const qarps = await recordReturnFinancialAdjustment({
        orderId: req.params.orderId,
        requestId: req.params.requestId,
        adminId: req.user.id,
        eligibleSalesReversedInr: req.body.eligibleSalesReversedInr,
        commissionReversedInr: req.body.commissionReversedInr,
        refundAmount: req.body.refundAmount,
    });
    return res.status(200).json(new ApiResponse(200, { qarps }, 'QARPS return QMF & commission adjustment recorded.'));
});
