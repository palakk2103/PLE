import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Qmfo from '../../../models/Qmfo.model.js';
import {
    createQmfoByAdmin,
    issueDraftQmfo,
    cancelQmfoByAdmin,
    reviewQmfoDisputeByAdmin,
    processEnachCollectionForQmfo,
    applyManualSlabRelief,
    reviewManualSlabRelief,
} from '../../../services/qmfo.service.js';

export const listAllQmfosAdmin = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.vendorId) filter.vendorId = req.query.vendorId;
    if (req.query.status) filter.status = req.query.status;
    const qmfos = await Qmfo.find(filter).sort({ createdAt: -1 }).limit(100).lean();
    return res.status(200).json(new ApiResponse(200, { qmfos }, 'QMFOs loaded.'));
});

export const getQmfoDetailAdmin = asyncHandler(async (req, res) => {
    const qmfo = await Qmfo.findById(req.params.qmfoId).lean();
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'QMFO detail loaded.'));
});

export const generateQmfoAdmin = asyncHandler(async (req, res) => {
    const qmfo = await createQmfoByAdmin(req.user.id, req.body);
    return res.status(201).json(new ApiResponse(201, { qmfo }, 'QMFO created.'));
});

export const issueQmfoAdmin = asyncHandler(async (req, res) => {
    const qmfo = await issueDraftQmfo(req.user.id, req.params.qmfoId);
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'QMFO issued and 7-day notice window started.'));
});

export const cancelQmfoAdmin = asyncHandler(async (req, res) => {
    const qmfo = await cancelQmfoByAdmin(req.user.id, req.params.qmfoId, req.body.reason);
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'QMFO cancelled.'));
});

export const reviewQmfoDisputeAdmin = asyncHandler(async (req, res) => {
    const qmfo = await reviewQmfoDisputeByAdmin(req.user.id, req.params.qmfoId, req.body, req.user.role);
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'Dispute review decision recorded.'));
});

export const triggerQmfoCollectionAdmin = asyncHandler(async (req, res) => {
    const qmfo = await processEnachCollectionForQmfo({
        qmfoId: req.params.qmfoId,
        actorId: req.user.id,
        instalmentNumber: req.body.instalmentNumber,
        simulateSuccess: req.body.simulateSuccess !== false,
        paymentTransactionRef: req.body.paymentTransactionRef,
        failureReason: req.body.failureReason,
        bypassNoticeWindowForTest: Boolean(req.body.bypassNoticeWindowForTest),
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'e-NACH collection processed.'));
});

export const applySlabReliefAdmin = asyncHandler(async (req, res) => {
    const qmfo = await applyManualSlabRelief({
        adminId: req.user.id,
        actorRole: req.user.role,
        qmfoId: req.params.qmfoId,
        payload: req.body,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'Manual slab relief submitted for approval.'));
});

export const reviewSlabReliefAdmin = asyncHandler(async (req, res) => {
    const qmfo = await reviewManualSlabRelief({
        adminId: req.user.id,
        actorRole: req.user.role,
        qmfoId: req.params.qmfoId,
        payload: req.body,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'Manual slab relief decision recorded.'));
});
