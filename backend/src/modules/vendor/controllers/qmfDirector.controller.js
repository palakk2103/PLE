import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import VendorAuthorisationAudit from '../../../models/VendorAuthorisationAudit.model.js';
import { classifyTurnoverBand } from '../../../services/qmfPolicy.service.js';
import {
    listDirectors,
    listVerifiedPrincipalsForDispute,
    initiateAddLinkedDirector,
    verifyDirectorOtp,
    initiateReplaceDirector,
    completeDirectorReplacement,
    deactivateDirector,
    getDirectorAuditLog,
} from '../../../services/vendorDirector.service.js';

const loadVendor = async (vendorId) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    return vendor;
};

export const getTurnoverClassification = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id).select('turnoverClassification').lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    return res.status(200).json(new ApiResponse(200, vendor.turnoverClassification || {}, 'Turnover classification loaded.'));
});

export const declareTurnoverClassification = asyncHandler(async (req, res) => {
    const { declaredMonthlyTurnoverBand, supportingReport } = req.body;
    const classified = classifyTurnoverBand(declaredMonthlyTurnoverBand);
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const prevCategory = vendor.turnoverClassification?.category || null;
    const prevBand = vendor.turnoverClassification?.declaredMonthlyTurnoverBand || null;

    vendor.turnoverClassification = {
        ...(vendor.turnoverClassification?.toObject?.() || vendor.turnoverClassification || {}),
        ...classified,
        declaredAt: new Date(),
        verificationStatus: 'UNVERIFIED',
    };

    if (supportingReport?.url) {
        vendor.turnoverClassification.supportingReports = vendor.turnoverClassification.supportingReports || [];
        vendor.turnoverClassification.supportingReports.push({
            title: supportingReport.title || 'Monthly/Annual Sales Report',
            url: supportingReport.url,
            period: supportingReport.period || '',
            uploadedAt: new Date(),
        });
    }

    if (prevBand && prevBand !== classified.declaredMonthlyTurnoverBand) {
        vendor.turnoverClassification.history = vendor.turnoverClassification.history || [];
        vendor.turnoverClassification.history.push({
            previousCategory: prevCategory,
            newCategory: classified.category,
            previousBand: prevBand,
            newBand: classified.declaredMonthlyTurnoverBand,
            reason: 'Vendor declaration update',
            changedAt: new Date(),
        });
    }

    await vendor.save();
    await VendorAuthorisationAudit.create({
        vendorId: vendor._id,
        actingUserId: req.user.id,
        actingRole: req.user.role,
        action: 'TURNOVER_DECLARED',
        details: classified,
        ipAddress: req.ip || '',
    });

    return res.status(200).json(new ApiResponse(200, vendor.turnoverClassification, 'Turnover classification saved.'));
});

export const getDirectors = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const includeInactive = req.query.includeInactive !== 'false';
    const directors = await listDirectors(vendor, { includeInactive });
    return res.status(200).json(new ApiResponse(200, { directors }, 'Director registry loaded.'));
});

export const getVerifiedPrincipals = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const principals = await listVerifiedPrincipalsForDispute(vendor);
    return res.status(200).json(new ApiResponse(200, { principals }, 'Verified principals loaded.'));
});

export const addLinkedDirector = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const { initiatorRecordId, ...payload } = req.body;
    const result = await initiateAddLinkedDirector({
        vendor,
        initiatorRecordId,
        actingUserId: req.user.id,
        payload,
        ipAddress: req.ip || '',
    });
    return res.status(201).json(new ApiResponse(201, result, 'OTP sent to proposed director email for verification.'));
});

export const verifyLinkedDirectorOtp = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const record = await verifyDirectorOtp({
        vendor,
        recordId: req.params.recordId,
        otp: req.body.otp,
        actingUserId: req.user.id,
        ipAddress: req.ip || '',
    });
    return res.status(200).json(new ApiResponse(200, { record }, 'Director email verified and activated.'));
});

export const replaceDirector = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const { initiatorRecordId, ...payload } = req.body;
    const result = await initiateReplaceDirector({
        vendor,
        initiatorRecordId,
        outgoingRecordId: req.params.outgoingRecordId,
        actingUserId: req.user.id,
        payload,
        ipAddress: req.ip || '',
    });
    return res.status(201).json(new ApiResponse(201, result, 'Replacement director initiated; OTP sent for email verification.'));
});

export const finalizeDirectorReplacement = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const result = await completeDirectorReplacement({
        vendor,
        replacementRecordId: req.params.replacementRecordId,
        actingUserId: req.user.id,
        ipAddress: req.ip || '',
    });
    return res.status(200).json(new ApiResponse(200, result, 'Director replacement completed; outgoing director marked superseded.'));
});

export const deactivateVendorDirector = asyncHandler(async (req, res) => {
    const vendor = await loadVendor(req.user.id);
    const record = await deactivateDirector({
        vendor,
        targetRecordId: req.params.recordId,
        actingRecordId: req.body.actingRecordId,
        actingUserId: req.user.id,
        reason: req.body.reason,
        ipAddress: req.ip || '',
    });
    return res.status(200).json(new ApiResponse(200, { record }, 'Director marked as former.'));
});

export const getDirectorAuditHistory = asyncHandler(async (req, res) => {
    const logs = await getDirectorAuditLog(req.user.id);
    return res.status(200).json(new ApiResponse(200, { logs }, 'Authorisation audit log loaded.'));
});
