import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Qmfo from '../../../models/Qmfo.model.js';
import Vendor from '../../../models/Vendor.model.js';
import {
    createQmfoByAdmin,
    issueDraftQmfo,
    cancelQmfoByAdmin,
    reviewQmfoDisputeByAdmin,
    processEnachCollectionForQmfo,
    applyManualSlabRelief,
    reviewManualSlabRelief,
} from '../../../services/qmfo.service.js';
import {
    getVendorDynamicBillingDashboard,
    computeAutoSlabTransitionRelief,
    generateDynamicQmfo,
    reviewNilQmfDeclaration,
    reviewEmiApplicationByAdmin,
    reviewBillAppealByAdmin,
    recordQmfPayment,
    listQmfPayments,
    reconcileQmfPayment,
    createArcCarryForwardEntry,
    listArcCarryForwardLedger,
} from '../../../services/qmfExtended.service.js';
import { getOrCreateActivePolicy } from '../../../services/qmfPolicy.service.js';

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
    const qmfo = await createQmfoByAdmin(req.user.id, {
        ...req.body,
        generatedByEmployeeId: req.user.employeeId || req.user.identityId || String(req.user.id),
        generatedByDepartment: req.user.role === 'account_team' ? 'Accounts' : 'Admin',
    });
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

export const getVendorDynamicBillingDashboardAdmin = asyncHandler(async (req, res) => {
    const data = await getVendorDynamicBillingDashboard(req.params.vendorId, req.query);
    return res.status(200).json(new ApiResponse(200, data, 'Dynamic billing dashboard loaded.'));
});

export const previewAutoSlabReliefAdmin = asyncHandler(async (req, res) => {
    const policy = await getOrCreateActivePolicy();
    const preview = computeAutoSlabTransitionRelief({
        eligibleSales: req.body?.eligibleSales,
        slabs: policy.baseQmfSlabs,
    });
    return res.status(200).json(new ApiResponse(200, preview, 'Auto slab transition relief preview calculated.'));
});

export const generateDynamicQmfoAdmin = asyncHandler(async (req, res) => {
    const qmfo = await generateDynamicQmfo({
        adminId: req.user.id,
        actorRole: req.user.role,
        employeeId: req.user.employeeId || req.user.identityId || String(req.user.id),
        department: req.user.role === 'account_team' ? 'Accounts' : 'Admin',
        payload: req.body,
    });
    return res.status(201).json(new ApiResponse(201, { qmfo }, 'Dynamic QMFO generated.'));
});

export const reviewNilDeclarationAdmin = asyncHandler(async (req, res) => {
    const qmfo = await reviewNilQmfDeclaration({
        adminId: req.user.id,
        actorRole: req.user.role,
        qmfoId: req.params.qmfoId,
        imposeCnsCharge: Boolean(req.body.imposeCnsCharge),
        imposeSourceNowCharge: Boolean(req.body.imposeSourceNowCharge),
        overrideReason: req.body.overrideReason,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'NIL QMF declaration reviewed.'));
});

export const reviewEmiApplicationAdmin = asyncHandler(async (req, res) => {
    const qmfo = await reviewEmiApplicationByAdmin({
        adminId: req.user.id,
        actorRole: req.user.role,
        qmfoId: req.params.qmfoId,
        decision: req.body.decision,
        reviewRemarks: req.body.reviewRemarks,
    });
    return res.status(200).json(new ApiResponse(200, { qmfo }, 'EMI application decision recorded.'));
});

export const reviewBillAppealAdmin = asyncHandler(async (req, res) => {
    const result = await reviewBillAppealByAdmin({
        adminId: req.user.id,
        actorRole: req.user.role,
        qmfoId: req.params.qmfoId,
        action: req.body.action,
        counterofferAmount: req.body.counterofferAmount,
        decisionRationale: req.body.decisionRationale,
    });
    return res.status(200).json(new ApiResponse(200, result, 'Bill appeal reviewed.'));
});

export const listQmfPaymentsAdmin = asyncHandler(async (req, res) => {
    const payments = await listQmfPayments(req.query);
    return res.status(200).json(new ApiResponse(200, { payments }, 'QMF payments loaded.'));
});

export const recordQmfPaymentAdmin = asyncHandler(async (req, res) => {
    const result = await recordQmfPayment({
        ...req.body,
        userId: req.user.id,
    });
    return res.status(201).json(new ApiResponse(201, result, 'QMF payment recorded.'));
});

export const reconcileQmfPaymentAdmin = asyncHandler(async (req, res) => {
    const payment = await reconcileQmfPayment({
        paymentId: req.params.paymentId,
        adminId: req.user.id,
    });
    return res.status(200).json(new ApiResponse(200, { payment }, 'QMF payment reconciled.'));
});

export const listArcCarryForwardLedgerAdmin = asyncHandler(async (req, res) => {
    const entries = await listArcCarryForwardLedger({ vendorId: req.query.vendorId });
    return res.status(200).json(new ApiResponse(200, { entries }, 'ARC carry-forward ledger loaded.'));
});

export const createArcCarryForwardEntryAdmin = asyncHandler(async (req, res) => {
    const entry = await createArcCarryForwardEntry({
        ...req.body,
        adminId: req.user.id,
    });
    return res.status(201).json(new ApiResponse(201, { entry }, 'ARC carry-forward entry created.'));
});

export const getVendorQmfCoverageListAdmin = asyncHandler(async (req, res) => {
    const billingPeriod = String(req.query.billingPeriod || '').trim();
    const vendors = await Vendor.find({ status: 'approved' })
        .select('storeName businessName name email turnoverClassification.category')
        .sort({ storeName: 1 })
        .lean();

    const qmfoFilter = { status: { $nin: ['CANCELLED', 'MUTED', 'SUPERSEDED'] } };
    if (billingPeriod) {
        qmfoFilter.billingPeriod = new RegExp(`^${billingPeriod.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i');
    }
    const qmfos = await Qmfo.find(qmfoFilter)
        .select('vendorId qmfoNumber billingPeriod status totalAmount generatedByEmployeeId generatedByDepartment generatedAt createdAt')
        .sort({ createdAt: -1 })
        .lean();

    const latestByVendor = new Map();
    for (const q of qmfos) {
        const key = String(q.vendorId);
        if (!latestByVendor.has(key)) latestByVendor.set(key, q);
    }

    const rows = vendors.map((v) => {
        const q = latestByVendor.get(String(v._id)) || null;
        const qmfSent = Boolean(q && q.status !== 'DRAFT');
        return {
            vendorId: v._id,
            storeName: v.storeName || v.name,
            legalName: v.businessName || v.name,
            email: v.email,
            turnoverCategory: v.turnoverClassification?.category || 'UNCLASSIFIED',
            qmfSent,
            qmfoId: q?._id || null,
            qmfoNumber: q?.qmfoNumber || '',
            billingPeriod: q?.billingPeriod || billingPeriod || '',
            qmfoStatus: q?.status || 'NOT_GENERATED',
            totalAmount: q?.totalAmount ?? 0,
            generatedByEmployeeId: q?.generatedByEmployeeId || '',
            generatedByDepartment: q?.generatedByDepartment || '',
            generatedAt: q?.generatedAt || q?.createdAt || null,
        };
    });

    const sentCount = rows.filter((r) => r.qmfSent).length;
    const notSentCount = rows.length - sentCount;

    return res.status(200).json(
        new ApiResponse(
            200,
            {
                billingPeriod: billingPeriod || 'ALL',
                summary: { totalVendors: rows.length, sentCount, notSentCount },
                vendors: rows,
            },
            'Vendor QMF coverage list loaded.'
        )
    );
});
