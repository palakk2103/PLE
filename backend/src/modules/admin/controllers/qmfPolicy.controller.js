import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import VendorAuthorisationAudit from '../../../models/VendorAuthorisationAudit.model.js';
import {
    getOrCreateActivePolicy,
    updateActivePolicy,
    classifyTurnoverBand,
} from '../../../services/qmfPolicy.service.js';
import { listDirectors, getDirectorAuditLog, updateDirectorPermissions } from '../../../services/vendorDirector.service.js';
import { getVendorMandate, updateMandateStatus } from '../../../services/vendorEnach.service.js';

export const getQmfPolicy = asyncHandler(async (req, res) => {
    const config = await getOrCreateActivePolicy();
    return res.status(200).json(new ApiResponse(200, config, 'QMF policy configuration loaded.'));
});

export const updateQmfPolicy = asyncHandler(async (req, res) => {
    const config = await updateActivePolicy(req.user.id, req.body);
    return res.status(200).json(new ApiResponse(200, config, 'QMF policy configuration updated.'));
});

export const verifyOrReclassifyVendorTurnover = asyncHandler(async (req, res) => {
    const { declaredMonthlyTurnoverBand, verificationStatus, reason } = req.body;
    const vendor = await Vendor.findById(req.params.vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const prevCategory = vendor.turnoverClassification?.category || null;
    const prevBand = vendor.turnoverClassification?.declaredMonthlyTurnoverBand || null;

    if (declaredMonthlyTurnoverBand) {
        const classified = classifyTurnoverBand(declaredMonthlyTurnoverBand);
        vendor.turnoverClassification = {
            ...(vendor.turnoverClassification?.toObject?.() || vendor.turnoverClassification || {}),
            ...classified,
        };
    }

    if (verificationStatus) {
        if (!['UNVERIFIED', 'UNDER_REVIEW', 'VERIFIED'].includes(verificationStatus)) {
            throw new ApiError(400, 'Invalid verificationStatus.');
        }
        vendor.turnoverClassification.verificationStatus = verificationStatus;
        if (verificationStatus === 'VERIFIED') {
            vendor.turnoverClassification.verifiedBy = req.user.id;
            vendor.turnoverClassification.verifiedAt = new Date();
        }
    }

    if (prevBand !== vendor.turnoverClassification.declaredMonthlyTurnoverBand) {
        vendor.turnoverClassification.history = vendor.turnoverClassification.history || [];
        vendor.turnoverClassification.history.push({
            previousCategory: prevCategory,
            newCategory: vendor.turnoverClassification.category,
            previousBand: prevBand,
            newBand: vendor.turnoverClassification.declaredMonthlyTurnoverBand,
            reason: reason || 'Admin verification/reclassification',
            changedBy: req.user.id,
            changedAt: new Date(),
        });
    }

    await vendor.save();
    await VendorAuthorisationAudit.create({
        vendorId: vendor._id,
        actingUserId: req.user.id,
        actingRole: req.user.role,
        action: 'TURNOVER_VERIFIED_OR_RECLASSIFIED',
        details: {
            declaredMonthlyTurnoverBand: vendor.turnoverClassification.declaredMonthlyTurnoverBand,
            category: vendor.turnoverClassification.category,
            verificationStatus: vendor.turnoverClassification.verificationStatus,
            reason: reason || '',
        },
        ipAddress: req.ip || '',
    });

    return res.status(200).json(new ApiResponse(200, vendor.turnoverClassification, 'Vendor turnover classification updated.'));
});

export const getVendorDirectorsAdmin = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.params.vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const [directors, auditLogs] = await Promise.all([
        listDirectors(vendor, { includeInactive: true }),
        getDirectorAuditLog(vendor._id),
    ]);
    return res.status(200).json(new ApiResponse(200, { directors, auditLogs }, 'Vendor director registry loaded.'));
});

export const updateVendorDirectorPermissionsAdmin = asyncHandler(async (req, res) => {
    const record = await updateDirectorPermissions({
        vendorId: req.params.vendorId,
        recordId: req.params.recordId,
        permissions: req.body.permissions || {},
        actingUserId: req.user.id,
        ipAddress: req.ip || '',
    });
    return res.status(200).json(new ApiResponse(200, { record }, 'Director permissions updated.'));
});

export const getVendorEnachAdmin = asyncHandler(async (req, res) => {
    const mandate = await getVendorMandate(req.params.vendorId);
    return res.status(200).json(new ApiResponse(200, { mandate }, 'Vendor e-NACH mandate loaded.'));
});

export const updateVendorEnachStatusAdmin = asyncHandler(async (req, res) => {
    const mandate = await updateMandateStatus({
        vendorId: req.params.vendorId,
        status: req.body.status,
        mandateReference: req.body.mandateReference,
        providerTokenId: req.body.providerTokenId,
        reason: req.body.reason,
        expiresAt: req.body.expiresAt,
        actorId: req.user.id,
    });
    return res.status(200).json(new ApiResponse(200, { mandate }, 'Vendor e-NACH mandate status updated.'));
});
