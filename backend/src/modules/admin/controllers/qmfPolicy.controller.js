import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import VendorAuthorisationAudit from '../../../models/VendorAuthorisationAudit.model.js';
import {
    getOrCreateActivePolicy,
    updateActivePolicy,
    classifyTurnoverBand,
    runMonthlyTurnoverClassificationReview,
} from '../../../services/qmfPolicy.service.js';
import {
    listDirectors,
    getDirectorAuditLog,
    updateDirectorPermissions,
    searchAuthorisationRegistry,
    updateRepresentativeStatusAdmin,
} from '../../../services/vendorDirector.service.js';
import { getVendorMandate, updateMandateStatus } from '../../../services/vendorEnach.service.js';
import { getVendorQmfSalesSummary } from '../../../services/qmfo.service.js';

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

export const getVendorQmfRatesAdmin = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.params.vendorId)
        .select('storeName qmfRateConfig arcRateConfig turnoverClassification sellingRestricted sellingRestrictionReason sellingRestrictedAt flaggedForAdminReview sellingRestrictionHistory')
        .lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    return res.status(200).json(new ApiResponse(200, vendor, 'Vendor QMF & ARC rates loaded.'));
});

export const getVendorQmfSalesSummaryAdmin = asyncHandler(async (req, res) => {
    const summary = await getVendorQmfSalesSummary(req.params.vendorId, {
        startDate: req.query.startDate,
        endDate: req.query.endDate,
    });
    return res.status(200).json(new ApiResponse(200, summary, 'Vendor QMF sales summary loaded.'));
});

export const updateVendorQmfRatesAdmin = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.params.vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const { qmfRates, arcConfig, effectiveFrom, reason } = req.body;
    const effDate = effectiveFrom ? new Date(effectiveFrom) : new Date();

    if (qmfRates && typeof qmfRates === 'object') {
        const fields = ['platformPercent', 'listingPercent', 'b2cPercent', 'b2bPercent', 'sourceNowPercent', 'cnsPercent', 'refurbishedPercent'];
        vendor.qmfRateConfig = vendor.qmfRateConfig || {};
        for (const f of fields) {
            if (qmfRates[f] !== undefined) {
                const v = Number(qmfRates[f]);
                if (Number.isNaN(v) || v < 0 || v > 100) {
                    throw new ApiError(400, `${f} must be between 0 and 100.`);
                }
                vendor.qmfRateConfig[f] = v;
            }
        }
        vendor.qmfRateConfig.effectiveFrom = effDate;
        vendor.qmfRateConfig.updatedBy = req.user.id;
        vendor.qmfRateConfig.rateHistory = vendor.qmfRateConfig.rateHistory || [];
        vendor.qmfRateConfig.rateHistory.push({
            rates: {
                platformPercent: vendor.qmfRateConfig.platformPercent,
                listingPercent: vendor.qmfRateConfig.listingPercent,
                b2cPercent: vendor.qmfRateConfig.b2cPercent,
                b2bPercent: vendor.qmfRateConfig.b2bPercent,
                sourceNowPercent: vendor.qmfRateConfig.sourceNowPercent,
                cnsPercent: vendor.qmfRateConfig.cnsPercent,
                refurbishedPercent: vendor.qmfRateConfig.refurbishedPercent,
            },
            effectiveFrom: effDate,
            reason: String(reason || 'Updated by Admin').trim(),
            changedBy: req.user.id,
            changedAt: new Date(),
        });
    }

    if (arcConfig && typeof arcConfig === 'object') {
        vendor.arcRateConfig = vendor.arcRateConfig || {};
        if (arcConfig.arcPercent !== undefined) {
            const p = Number(arcConfig.arcPercent);
            if (Number.isNaN(p) || p < 0 || p > 100) throw new ApiError(400, 'arcPercent must be between 0 and 100.');
            vendor.arcRateConfig.arcPercent = p;
        }
        if (['PLE_ONLY', 'ALL_CHANNEL'].includes(arcConfig.salesBasis)) {
            vendor.arcRateConfig.salesBasis = arcConfig.salesBasis;
        }
        vendor.arcRateConfig.effectiveFrom = effDate;
        vendor.arcRateConfig.updatedBy = req.user.id;
        vendor.arcRateConfig.rateHistory = vendor.arcRateConfig.rateHistory || [];
        vendor.arcRateConfig.rateHistory.push({
            arcPercent: vendor.arcRateConfig.arcPercent,
            salesBasis: vendor.arcRateConfig.salesBasis,
            effectiveFrom: effDate,
            reason: String(reason || 'Updated by Admin').trim(),
            changedBy: req.user.id,
            changedAt: new Date(),
        });
    }

    await vendor.save();
    await VendorAuthorisationAudit.create({
        vendorId: vendor._id,
        actingUserId: req.user.id,
        actingRole: req.user.role,
        action: 'VENDOR_RATES_UPDATED',
        details: { qmfRateConfig: vendor.qmfRateConfig, arcRateConfig: vendor.arcRateConfig, reason },
        ipAddress: req.ip || '',
    });

    return res.status(200).json(
        new ApiResponse(200, { qmfRateConfig: vendor.qmfRateConfig, arcRateConfig: vendor.arcRateConfig }, 'Vendor QMF & ARC rates updated.')
    );
});

export const triggerMonthlyTurnoverReviewAdmin = asyncHandler(async (req, res) => {
    const results = await runMonthlyTurnoverClassificationReview({
        vendorId: req.body?.vendorId || null,
        overrideMonthlySalesInr: req.body?.overrideMonthlySalesInr,
    });
    return res.status(200).json(new ApiResponse(200, { results }, 'Monthly turnover classification review completed.'));
});

export const searchAuthorisationRegistryAdmin = asyncHandler(async (req, res) => {
    const records = await searchAuthorisationRegistry(req.query);
    return res.status(200).json(new ApiResponse(200, { records }, 'Authorisation registry loaded.'));
});

export const updateRepresentativeStatusAdminHandler = asyncHandler(async (req, res) => {
    const record = await updateRepresentativeStatusAdmin({
        vendorId: req.params.vendorId,
        recordId: req.params.recordId,
        status: req.body.status,
        reason: req.body.reason,
        actingUserId: req.user.id,
        ipAddress: req.ip || '',
    });
    return res.status(200).json(new ApiResponse(200, { record }, 'Representative authorisation status updated.'));
});
