import crypto from 'crypto';
import Qmfo from '../models/Qmfo.model.js';
import Vendor from '../models/Vendor.model.js';
import Order from '../models/Order.model.js';
import VendorDirectorRecord from '../models/VendorDirectorRecord.model.js';
import ApiError from '../utils/ApiError.js';
import { sendEmail } from './email.service.js';
import { getOrCreateActivePolicy, resolveBaseQmfSlab } from './qmfPolicy.service.js';
import { syncInitialRegistryFromKyc } from './vendorDirector.service.js';

const generateQmfoNumber = () =>
    `QMFO-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const pushAudit = (qmfo, { action, actorId = null, actorRole = 'system', previousStatus = '', newStatus = '', details = {} }) => {
    qmfo.auditTrail.push({
        action,
        actorId,
        actorRole,
        previousStatus,
        newStatus,
        details,
        timestamp: new Date(),
    });
};

const sendPrincipalDisputeAlertEmail = async ({ principal, vendorName, qmfoNumber, disputeType, disputedAmount, grounds }) => {
    if (!principal?.email) return;
    const subject = `PLE eStore Alert: ${disputeType} Submitted on ${qmfoNumber} (${vendorName})`;
    const html = `
        <div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1f2937;">
            <h2>Authorised Representative ${disputeType} Notification</h2>
            <p>Dear ${principal.fullName} (${principal.designation}),</p>
            <p>An authorised representative of <strong>${vendorName}</strong> has submitted a <strong>${disputeType}</strong> on your behalf for QMFO <strong>${qmfoNumber}</strong>.</p>
            <ul>
                <li><strong>Disputed Amount:</strong> ₹${Number(disputedAmount).toFixed(2)}</li>
                <li><strong>Grounds:</strong> ${grounds}</li>
            </ul>
            <p>If you initiated or are aware of this request, no action is required. If not, please contact your authorised representative and PLE Support immediately.</p>
        </div>
    `;
    try {
        await sendEmail({ to: principal.email, subject, html });
    } catch (err) {
        console.error('[QMFO] Principal alert email failed:', err.message);
    }
};

const COMPONENT_RATE_FIELD_MAP = {
    PLATFORM_OPERATIONS: { field: 'platformPercent', label: 'Platform Operations' },
    LISTING_OPERATIONS: { field: 'listingPercent', label: 'Listing Operations' },
    B2C_OPERATIONS: { field: 'b2cPercent', label: 'B2C Operations' },
    B2B_OPERATIONS: { field: 'b2bPercent', label: 'B2B Operations' },
    SOURCENOW_OPERATIONS: { field: 'sourceNowPercent', label: 'SourceNow Operations' },
    CNS_OPERATIONS: { field: 'cnsPercent', label: 'CNS Operations' },
    REFURBISHED_OPERATIONS: { field: 'refurbishedPercent', label: 'Refurbished Items Sales' },
};

/**
 * Calculates component-wise QMF charges using vendor-specific 6 percentages
 * after proportional adjustment for refunds, returns and cancellations.
 */
export const calculateVendorQmfBreakdown = ({ vendor, salesBreakdown = [] }) => {
    const rateCfg = vendor.qmfRateConfig || {};
    let totalNetSales = 0;
    let totalAssessed = 0;

    const components = salesBreakdown.map((item) => {
        const meta = COMPONENT_RATE_FIELD_MAP[item.code] || { label: item.label || item.code };
        const gross = Math.max(0, Number(item.grossSalesAmount ?? item.baseAmount ?? 0));
        const refunds = Math.min(gross, Math.max(0, Number(item.refundsAdjustmentsAmount || 0)));
        const netBase = round2(gross - refunds);
        const ratePercent = item.ratePercent !== undefined ? Number(item.ratePercent) : Number(rateCfg[meta.field] || 0);
        const assessedAmount = round2((netBase * ratePercent) / 100);

        totalNetSales += netBase;
        totalAssessed += assessedAmount;

        return {
            code: item.code,
            label: item.label || meta.label,
            salesOrActivityBase: item.salesOrActivityBase || `${meta.label} Net Sales`,
            grossSalesAmount: gross,
            refundsAdjustmentsAmount: refunds,
            baseAmount: netBase,
            ratePercent,
            assessedAmount,
            notes: refunds > 0 ? `Adjusted for ₹${refunds.toFixed(2)} refunds/returns/cancellations` : (item.notes || ''),
        };
    });

    const effectiveConsolidatedPercent = totalNetSales > 0 ? round2((totalAssessed / totalNetSales) * 100) : 0;
    return { components, totalNetSales: round2(totalNetSales), totalAssessed: round2(totalAssessed), effectiveConsolidatedPercent };
};

/**
 * Calculates the 3-component QMF under the updated PLE Vendor Pricing Policy:
 *   1. Base QMF = Total Eligible Sales (B2C + B2B + CNS + SourceNow + Other) × Flat Slab Rate
 *   2. CNS Usage Fee = Completed CNS Sales × 0.50%
 *   3. SourceNow Usage Fee = Completed SourceNow Sales × 0.90%
 * CNS & SourceNow are intentionally included in Total Eligible Sales for Base QMF
 * and additionally attract their respective usage fees.
 */
export const calculateSlabBasedQmf = ({
    policy,
    channelSales = {},
    previousAdjustmentsAmount = 0,
    manualBaseQmfPercent = null,
}) => {
    const netOf = (ch) => {
        if (typeof ch === 'number') return Math.max(0, round2(ch));
        const gross = Math.max(0, Number(ch?.grossSalesAmount ?? ch?.gross ?? ch ?? 0));
        const refunds = Math.min(gross, Math.max(0, Number(ch?.refundsAdjustmentsAmount ?? ch?.refunds ?? 0)));
        return round2(gross - refunds);
    };

    const netB2c = netOf(channelSales.b2c);
    const netB2b = netOf(channelSales.b2b);
    const netCns = netOf(channelSales.cns);
    const netSourceNow = netOf(channelSales.sourceNow);
    const netOther = netOf(channelSales.other);

    const totalEligibleSales = round2(netB2c + netB2b + netCns + netSourceNow + netOther);
    const slab = manualBaseQmfPercent !== null && manualBaseQmfPercent !== undefined && manualBaseQmfPercent !== ''
        ? { ratePercent: Math.max(0, Math.min(100, Number(manualBaseQmfPercent))), label: `Manual ${Number(manualBaseQmfPercent)}%` }
        : resolveBaseQmfSlab(totalEligibleSales, policy?.baseQmfSlabs);
    const baseQmfSlabRatePercent = Number(slab.ratePercent || 0);
    const baseQmfAmount = round2((totalEligibleSales * baseQmfSlabRatePercent) / 100);

    const cnsFeePercent = Number(policy?.cnsFeePercent ?? 0.5);
    const cnsFeeAmount = round2((netCns * cnsFeePercent) / 100);

    const sourceNowFeePercent = Number(policy?.sourceNowFeePercent ?? 0.9);
    const sourceNowFeeAmount = round2((netSourceNow * sourceNowFeePercent) / 100);

    const prevAdj = round2(Number(previousAdjustmentsAmount || 0));
    const subtotalAmount = Math.max(0, round2(baseQmfAmount + cnsFeeAmount + sourceNowFeeAmount + prevAdj));
    const effectiveConsolidatedPercent = totalEligibleSales > 0 ? round2((subtotalAmount / totalEligibleSales) * 100) : 0;

    const components = [
        {
            code: 'BASE_QMF',
            label: `Base QMF (${slab.label || `${baseQmfSlabRatePercent}%`})`,
            salesOrActivityBase: 'Total Eligible PLE Sales (B2C + B2B + CNS + SourceNow + Other)',
            grossSalesAmount: totalEligibleSales,
            refundsAdjustmentsAmount: 0,
            baseAmount: totalEligibleSales,
            ratePercent: baseQmfSlabRatePercent,
            assessedAmount: baseQmfAmount,
            notes: totalEligibleSales <= 10000 ? 'Base QMF exempt (sales <= ₹10,000)' : `Flat slab ${baseQmfSlabRatePercent}%`,
        },
        {
            code: 'CNS_OPERATIONS',
            label: 'CNS Usage Fee',
            salesOrActivityBase: 'Completed CNS Transactions',
            grossSalesAmount: netCns,
            refundsAdjustmentsAmount: 0,
            baseAmount: netCns,
            ratePercent: cnsFeePercent,
            assessedAmount: cnsFeeAmount,
            notes: `${cnsFeePercent}% on completed CNS sales`,
        },
        {
            code: 'SOURCENOW_OPERATIONS',
            label: 'SourceNow Usage Fee',
            salesOrActivityBase: 'Completed SourceNow Transactions',
            grossSalesAmount: netSourceNow,
            refundsAdjustmentsAmount: 0,
            baseAmount: netSourceNow,
            ratePercent: sourceNowFeePercent,
            assessedAmount: sourceNowFeeAmount,
            notes: `${sourceNowFeePercent}% on completed SourceNow sales`,
        },
    ];

    return {
        totalEligibleSales,
        baseQmfSlabRatePercent,
        baseQmfSlabLabel: slab.label,
        baseQmfAmount,
        cnsSalesValue: netCns,
        cnsFeePercent,
        cnsFeeAmount,
        sourceNowSalesValue: netSourceNow,
        sourceNowFeePercent,
        sourceNowFeeAmount,
        previousAdjustmentsAmount: prevAdj,
        components,
        totalAssessed: subtotalAmount,
        effectiveConsolidatedPercent,
    };
};

/**
 * Phase 3: Admin generates a consolidated QMFO (QMF_QUARTERLY or separate ARC_ANNUAL).
 */
export const createQmfoByAdmin = async (adminId, payload) => {
    const vendor = await Vendor.findById(payload.vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const billingType = payload.billingType === 'ARC_ANNUAL' ? 'ARC_ANNUAL' : 'QMF_QUARTERLY';
    const category = vendor.turnoverClassification?.category || 'UNCLASSIFIED';

    const policy = await getOrCreateActivePolicy();
    let components = [];
    let effectiveConsolidatedPercent = 0;
    let slabFields = {
        totalEligibleSales: 0,
        baseQmfSlabRatePercent: 0,
        baseQmfAmount: 0,
        cnsSalesValue: 0,
        cnsFeePercent: Number(policy.cnsFeePercent ?? 0.5),
        cnsFeeAmount: 0,
        sourceNowSalesValue: 0,
        sourceNowFeePercent: Number(policy.sourceNowFeePercent ?? 0.9),
        sourceNowFeeAmount: 0,
        previousAdjustmentsAmount: Number(payload.previousAdjustmentsAmount || 0),
    };

    if (billingType === 'QMF_QUARTERLY') {
        if (payload.channelSales && typeof payload.channelSales === 'object') {
            const slabCalc = calculateSlabBasedQmf({
                policy,
                channelSales: payload.channelSales,
                previousAdjustmentsAmount: payload.previousAdjustmentsAmount || 0,
                manualBaseQmfPercent: payload.manualBaseQmfPercent,
            });
            components = slabCalc.components;
            effectiveConsolidatedPercent = slabCalc.effectiveConsolidatedPercent;
            slabFields = {
                totalEligibleSales: slabCalc.totalEligibleSales,
                baseQmfSlabRatePercent: slabCalc.baseQmfSlabRatePercent,
                baseQmfAmount: slabCalc.baseQmfAmount,
                cnsSalesValue: slabCalc.cnsSalesValue,
                cnsFeePercent: slabCalc.cnsFeePercent,
                cnsFeeAmount: slabCalc.cnsFeeAmount,
                sourceNowSalesValue: slabCalc.sourceNowSalesValue,
                sourceNowFeePercent: slabCalc.sourceNowFeePercent,
                sourceNowFeeAmount: slabCalc.sourceNowFeeAmount,
                previousAdjustmentsAmount: slabCalc.previousAdjustmentsAmount,
            };
        } else if (Array.isArray(payload.salesBreakdown) && payload.salesBreakdown.length > 0) {
            const calc = calculateVendorQmfBreakdown({ vendor, salesBreakdown: payload.salesBreakdown });
            components = calc.components;
            effectiveConsolidatedPercent = calc.effectiveConsolidatedPercent;
        } else {
            components = (Array.isArray(payload.components) ? payload.components : []).map((c) => {
                const gross = Math.max(0, Number(c.grossSalesAmount ?? c.baseAmount ?? 0));
                const refunds = Math.min(gross, Math.max(0, Number(c.refundsAdjustmentsAmount || 0)));
                const netBase = round2(gross - refunds);
                return {
                    ...c,
                    grossSalesAmount: gross,
                    refundsAdjustmentsAmount: refunds,
                    baseAmount: netBase,
                    ratePercent: Number(c.ratePercent || 0),
                    assessedAmount: round2(Number(c.assessedAmount || 0)),
                };
            });
            const netSum = components.reduce((s, c) => s + Number(c.baseAmount || 0), 0);
            const amtSum = components.reduce((s, c) => s + Number(c.assessedAmount || 0), 0);
            effectiveConsolidatedPercent = netSum > 0 ? round2((amtSum / netSum) * 100) : 0;
        }
    }

    const componentsTotal = components.reduce((sum, c) => sum + Number(c.assessedAmount || 0), 0);

    const arcInput = payload.arcDetails || {};
    const arcRate = arcInput.arcRatePercent !== undefined ? Number(arcInput.arcRatePercent) : Number(vendor.arcRateConfig?.arcPercent || 0);
    const annualTurnover = Number(arcInput.annualCumulativeTurnover || 0);
    const computedArc = arcInput.assessedAmount !== undefined
        ? Number(arcInput.assessedAmount || 0)
        : round2((annualTurnover * arcRate) / 100);

    const arcApplicable = category === 'HIGH_VOLUME' && Boolean(arcInput.applicable !== false && computedArc > 0);
    const arcAmount = arcApplicable ? computedArc : 0;

    if (category !== 'HIGH_VOLUME' && (computedArc > 0 || billingType === 'ARC_ANNUAL')) {
        throw new ApiError(400, 'ARC is only applicable to High-Volume vendors (₹5 crore/month or above).');
    }

    const subtotalAmount = Math.max(0, round2(componentsTotal + arcAmount + (payload.channelSales ? slabFields.previousAdjustmentsAmount : 0)));
    if (subtotalAmount <= 0) {
        throw new ApiError(400, 'Total QMFO amount must be greater than zero.');
    }

    const taxRatePercent =
        payload.taxRatePercent !== undefined
            ? Math.max(0, Number(payload.taxRatePercent))
            : billingType === 'QMF_QUARTERLY'
                ? Number(policy.taxRatePercent ?? 18)
                : 0;
    const taxAmount = round2((subtotalAmount * taxRatePercent) / 100);
    const totalAmount = round2(subtotalAmount + taxAmount);

    const noticeDays = Number(policy.disputeWindowConfig?.noticePeriodDays || 7);
    const issueNow = payload.issueImmediately !== false;
    const now = new Date();
    const noticeEndsAt = new Date(now.getTime() + noticeDays * 24 * 60 * 60 * 1000);
    const acceptanceDeadline = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000); // 4-day instalment acceptance window

    const qmfo = await Qmfo.create({
        qmfoNumber: generateQmfoNumber(),
        billingType,
        vendorId: vendor._id,
        vendorLegalName: vendor.businessName || vendor.ownerName || vendor.name,
        vendorStoreName: vendor.storeName,
        billingPeriod: String(payload.billingPeriod || '').trim(),
        billingDescription: String(payload.billingDescription || '').trim(),
        turnoverCategorySnapshot: category,
        components,
        arcDetails: {
            applicable: arcApplicable,
            annualCumulativeTurnover: annualTurnover,
            arcRatePercent: arcRate,
            assessedAmount: arcAmount,
            costAreas: Array.isArray(arcInput.costAreas) ? arcInput.costAreas : [],
        },
        ...slabFields,
        slabRelief: {
            status: 'NONE',
            originalBaseQmfAmount: slabFields.baseQmfAmount || 0,
        },
        subtotalAmount,
        taxRatePercent,
        taxAmount,
        originalTotalAmount: totalAmount,
        totalAmount,
        effectiveConsolidatedPercent,
        disputedAmount: 0,
        undisputedAmount: totalAmount,
        generatedBy: adminId,
        generatedByEmployeeId: String(payload.generatedByEmployeeId || adminId),
        generatedByDepartment: String(payload.generatedByDepartment || 'Admin'),
        generatedAt: issueNow ? now : null,
        noticeWindowStartsAt: issueNow ? now : null,
        noticeWindowEndsAt: issueNow ? noticeEndsAt : null,
        instalmentAcceptanceDeadline: issueNow && billingType === 'QMF_QUARTERLY' ? acceptanceDeadline : null,
        status: issueNow ? 'AWAITING_COLLECTION' : 'DRAFT',
        collectionStatus: 'PENDING',
    });

    pushAudit(qmfo, {
        action: issueNow ? 'QMFO_GENERATED_AND_ISSUED' : 'QMFO_DRAFT_CREATED',
        actorId: adminId,
        actorRole: 'admin',
        newStatus: qmfo.status,
        details: { billingType, totalAmount, effectiveConsolidatedPercent, noticeDays },
    });
    await qmfo.save();

    return qmfo.toObject();
};

export const issueDraftQmfo = async (adminId, qmfoId) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.status !== 'DRAFT') throw new ApiError(400, 'Only DRAFT QMFOs can be issued.');
    if (qmfo.slabRelief?.status === 'PENDING_RELIEF_APPROVAL') {
        throw new ApiError(400, 'Cannot issue QMFO while a Manual Slab Relief request is pending approval.');
    }

    const policy = await getOrCreateActivePolicy();
    const noticeDays = Number(policy.disputeWindowConfig?.noticePeriodDays || 7);
    const now = new Date();
    const acceptanceDeadline = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);

    const prev = qmfo.status;
    qmfo.generatedAt = now;
    qmfo.noticeWindowStartsAt = now;
    qmfo.noticeWindowEndsAt = new Date(now.getTime() + noticeDays * 24 * 60 * 60 * 1000);
    if (qmfo.billingType === 'QMF_QUARTERLY') {
        qmfo.instalmentAcceptanceDeadline = acceptanceDeadline;
    }
    qmfo.status = 'AWAITING_COLLECTION';

    pushAudit(qmfo, {
        action: 'QMFO_ISSUED',
        actorId: adminId,
        actorRole: 'admin',
        previousStatus: prev,
        newStatus: qmfo.status,
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Manual Slab Relief Entry (Stage 3):
 * Records manually entered relief figures without any automatic slab/percentage/amount derivation.
 * Preserves the original Base QMF and marks the relief request PENDING_RELIEF_APPROVAL.
 */
export const applyManualSlabRelief = async ({ adminId, actorRole = 'admin', qmfoId, payload }) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.billingType !== 'QMF_QUARTERLY') {
        throw new ApiError(400, 'Manual Slab Relief applies exclusively to Quarterly Base QMF.');
    }
    if (qmfo.status !== 'DRAFT') {
        throw new ApiError(400, 'Manual Slab Relief can only be applied before the QMFO is issued/billed.');
    }
    if (qmfo.slabRelief?.status === 'RELIEF_APPROVED') {
        throw new ApiError(400, 'Approved and billed slab relief cannot be silently edited.');
    }

    const reqNum = (val, label) => {
        if (val === undefined || val === null || val === '') {
            throw new ApiError(400, `${label} is required.`);
        }
        const n = Number(val);
        if (Number.isNaN(n) || n < 0) {
            throw new ApiError(400, `${label} must be a valid non-negative number.`);
        }
        return round2(n);
    };

    const reliefSlabSalesLimit = reqNum(payload.reliefSlabSalesLimit, 'Relief slab sales limit');
    const reliefSlabPercent = reqNum(payload.reliefSlabPercent, 'Relief slab percentage');
    if (reliefSlabPercent > 100) throw new ApiError(400, 'Relief slab percentage cannot exceed 100%.');
    const reliefBaseAmount = reqNum(payload.reliefBaseAmount, 'Relief base amount');
    const additionalReliefAmount = reqNum(payload.additionalReliefAmount, 'Additional relief amount');
    const revisedBaseQmfAmount = reqNum(payload.revisedBaseQmfAmount, 'Revised Base QMF');
    const reliefReason = String(payload.reliefReason || '').trim();
    if (!reliefReason) throw new ApiError(400, 'Relief reason is required.');

    const baseComp = (qmfo.components || []).find((c) => c.code === 'BASE_QMF');
    const originalBaseQmfAmount = round2(
        qmfo.slabRelief?.originalBaseQmfAmount > 0
            ? qmfo.slabRelief.originalBaseQmfAmount
            : (qmfo.baseQmfAmount || baseComp?.assessedAmount || 0)
    );
    const differenceAmount = round2(originalBaseQmfAmount - revisedBaseQmfAmount);
    const now = new Date();

    const prevHistory = qmfo.slabRelief?.history || [];
    qmfo.slabRelief = {
        status: 'PENDING_RELIEF_APPROVAL',
        originalBaseQmfAmount,
        reliefSlabSalesLimit,
        reliefSlabPercent,
        reliefBaseAmount,
        additionalReliefAmount,
        revisedBaseQmfAmount,
        differenceAmount,
        reliefReason,
        supportingReferenceUrl: String(payload.supportingReferenceUrl || '').trim(),
        supportingReferenceLabel: String(payload.supportingReferenceLabel || '').trim(),
        submittedBy: adminId,
        submittedByRole: actorRole,
        submittedAt: now,
        reviewedBy: null,
        reviewedByRole: '',
        reviewedAt: null,
        reviewRemarks: '',
        history: [
            ...prevHistory,
            {
                action: 'SLAB_RELIEF_SUBMITTED',
                actorId: adminId,
                actorRole,
                status: 'PENDING_RELIEF_APPROVAL',
                details: {
                    originalBaseQmfAmount,
                    reliefSlabSalesLimit,
                    reliefSlabPercent,
                    reliefBaseAmount,
                    additionalReliefAmount,
                    revisedBaseQmfAmount,
                    differenceAmount,
                    reliefReason,
                },
                timestamp: now,
            },
        ],
    };

    pushAudit(qmfo, {
        action: 'QMFO_SLAB_RELIEF_SUBMITTED',
        actorId: adminId,
        actorRole,
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: {
            originalBaseQmfAmount,
            revisedBaseQmfAmount,
            differenceAmount,
            reliefReason,
        },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Manual Slab Relief Approval / Rejection (Stage 4):
 * Only approved revised Base QMF is used for QMFO billing; CNS & SourceNow remain untouched.
 */
export const reviewManualSlabRelief = async ({ adminId, actorRole = 'admin', qmfoId, payload }) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.slabRelief?.status !== 'PENDING_RELIEF_APPROVAL') {
        throw new ApiError(400, 'No pending slab relief request found on this QMFO.');
    }

    const policy = await getOrCreateActivePolicy();
    if (!policy.allowSelfSlabReliefApproval && String(qmfo.slabRelief.submittedBy) === String(adminId)) {
        throw new ApiError(403, 'Employees cannot approve their own slab relief entry.');
    }

    const decision = String(payload.decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT'].includes(decision)) {
        throw new ApiError(400, 'Decision must be APPROVE or REJECT.');
    }

    const now = new Date();
    const reviewRemarks = String(payload.reviewRemarks || '').trim();
    qmfo.slabRelief.reviewedBy = adminId;
    qmfo.slabRelief.reviewedByRole = actorRole;
    qmfo.slabRelief.reviewedAt = now;
    qmfo.slabRelief.reviewRemarks = reviewRemarks;

    if (decision === 'APPROVE') {
        qmfo.slabRelief.status = 'RELIEF_APPROVED';
        const revisedBase = round2(qmfo.slabRelief.revisedBaseQmfAmount);
        qmfo.baseQmfAmount = revisedBase;

        const baseComp = (qmfo.components || []).find((c) => c.code === 'BASE_QMF');
        if (baseComp) {
            baseComp.assessedAmount = revisedBase;
            baseComp.notes = `Manual Slab Relief approved (Original: ₹${Number(qmfo.slabRelief.originalBaseQmfAmount).toFixed(2)}, Revised: ₹${revisedBase.toFixed(2)})`;
        }

        // CNS, SourceNow, ARC, and Previous Adjustments remain unchanged
        const componentsTotal = (qmfo.components || []).reduce((sum, c) => sum + Number(c.assessedAmount || 0), 0);
        const arcAmount = qmfo.arcDetails?.applicable ? Number(qmfo.arcDetails.assessedAmount || 0) : 0;
        const prevAdj = Number(qmfo.previousAdjustmentsAmount || 0);
        const subtotalAmount = Math.max(0, round2(componentsTotal + arcAmount + prevAdj));
        const taxAmount = round2((subtotalAmount * Number(qmfo.taxRatePercent ?? 18)) / 100);
        const totalAmount = round2(subtotalAmount + taxAmount);

        qmfo.subtotalAmount = subtotalAmount;
        qmfo.taxAmount = taxAmount;
        qmfo.originalTotalAmount = totalAmount;
        qmfo.totalAmount = totalAmount;
        qmfo.undisputedAmount = totalAmount;
        qmfo.effectiveConsolidatedPercent = qmfo.totalEligibleSales > 0 ? round2((subtotalAmount / qmfo.totalEligibleSales) * 100) : 0;
    } else {
        qmfo.slabRelief.status = 'RELIEF_REJECTED';
    }

    qmfo.slabRelief.history.push({
        action: decision === 'APPROVE' ? 'SLAB_RELIEF_APPROVED' : 'SLAB_RELIEF_REJECTED',
        actorId: adminId,
        actorRole,
        status: qmfo.slabRelief.status,
        details: { reviewRemarks, totalAmount: qmfo.totalAmount },
        timestamp: now,
    });

    pushAudit(qmfo, {
        action: decision === 'APPROVE' ? 'QMFO_SLAB_RELIEF_APPROVED' : 'QMFO_SLAB_RELIEF_REJECTED',
        actorId: adminId,
        actorRole,
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: {
            originalBaseQmfAmount: qmfo.slabRelief.originalBaseQmfAmount,
            revisedBaseQmfAmount: qmfo.slabRelief.revisedBaseQmfAmount,
            totalAmount: qmfo.totalAmount,
            reviewRemarks,
        },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const cancelQmfoByAdmin = async (adminId, qmfoId, reason) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (['PAID', 'CANCELLED'].includes(qmfo.status)) {
        throw new ApiError(400, `Cannot cancel a QMFO with status ${qmfo.status}.`);
    }
    if (!String(reason || '').trim()) {
        throw new ApiError(400, 'Cancellation reason is required.');
    }

    const prev = qmfo.status;
    qmfo.status = 'CANCELLED';
    qmfo.collectionStatus = 'CANCELLED';
    qmfo.cancelledBy = adminId;
    qmfo.cancelledAt = new Date();
    qmfo.cancellationReason = String(reason).trim();

    pushAudit(qmfo, {
        action: 'QMFO_CANCELLED',
        actorId: adminId,
        actorRole: 'admin',
        previousStatus: prev,
        newStatus: 'CANCELLED',
        details: { reason: qmfo.cancellationReason },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Phase 4: Vendor submits a Dispute or Appeal within the 7-day notice window,
 * selecting an existing active & verified Principal (no free-text entry).
 */
export const submitQmfoDispute = async ({ vendorId, userId, userRole, qmfoId, payload }) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    await syncInitialRegistryFromKyc(vendor);

    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    if (qmfo.status === 'PAID' || qmfo.collectionStatus === 'PAID') {
        throw new ApiError(400, 'Ordinary QMF dispute/appeal process is closed after successful collection.');
    }
    if (!['AWAITING_COLLECTION', 'ADDITIONAL_INFO_REQUIRED'].includes(qmfo.status)) {
        throw new ApiError(400, `Dispute/appeal cannot be submitted in status ${qmfo.status}.`);
    }
    if (qmfo.status === 'AWAITING_COLLECTION' && qmfo.noticeWindowEndsAt && Date.now() > qmfo.noticeWindowEndsAt.getTime()) {
        throw new ApiError(400, 'The seven-day pre-collection dispute/appeal window has expired.');
    }

    const principal = await VendorDirectorRecord.findOne({
        _id: payload.selectedPrincipalRecordId,
        vendorId,
        status: 'ACTIVE',
        emailVerifiedAt: { $ne: null },
        roleType: { $in: ['DIRECTOR', 'PARTNER', 'DESIGNATED_PARTNER', 'PROPRIETOR'] },
    });
    if (!principal) {
        throw new ApiError(400, 'Selected principal must be an active, email-verified principal from the vendor registry.');
    }

    const type = payload.type === 'APPEAL' ? 'APPEAL' : 'DISPUTE';
    const disputedAmount = Number(payload.disputedAmount ?? qmfo.totalAmount);
    const grounds = String(payload.grounds || '').trim();
    if (!grounds) throw new ApiError(400, 'Dispute/appeal grounds are required.');

    const notifiedAt = new Date();
    qmfo.disputes.push({
        type,
        submittedByUserId: userId,
        submittedByRole: userRole || 'vendor',
        selectedPrincipalRecordId: principal._id,
        selectedPrincipalSnapshot: {
            fullName: principal.fullName,
            designation: principal.designation,
            roleType: principal.roleType,
            email: principal.email,
        },
        principalNotifiedAt: notifiedAt,
        disputeScope: ['ENTIRE_BILL', 'COMPONENT', 'TRANSACTION_OR_CALCULATION'].includes(payload.disputeScope)
            ? payload.disputeScope
            : payload.disputedComponentCode && payload.disputedComponentCode !== 'ALL'
                ? 'COMPONENT'
                : 'ENTIRE_BILL',
        disputedComponentCode: payload.disputedComponentCode || 'ALL',
        disputedTransactionRef: String(payload.disputedTransactionRef || '').trim(),
        disputedAmount,
        grounds,
        explanation: String(payload.explanation || '').trim(),
        supportingDocuments: Array.isArray(payload.supportingDocuments) ? payload.supportingDocuments : [],
        status: 'UNDER_REVIEW',
    });

    const prevStatus = qmfo.status;
    qmfo.status = 'DISPUTED_UNDER_REVIEW';
    qmfo.collectionStatus = 'HOLD';
    qmfo.disputedAmount = round2(Math.min(disputedAmount, qmfo.totalAmount));
    qmfo.undisputedAmount = round2(Math.max(0, qmfo.totalAmount - qmfo.disputedAmount));

    if (qmfo.instalmentPlan?.optedIn) {
        qmfo.instalmentPlan.instalmentStatus = 'ON_HOLD';
        qmfo.instalmentPlan.schedule.forEach((item) => {
            if (item.status === 'PENDING') item.status = 'ON_HOLD';
        });
    }

    pushAudit(qmfo, {
        action: `QMFO_${type}_SUBMITTED`,
        actorId: userId,
        actorRole: userRole || 'vendor',
        previousStatus: prevStatus,
        newStatus: qmfo.status,
        details: {
            principalRecordId: principal._id,
            principalEmail: principal.email,
            disputedAmount,
            grounds,
        },
    });
    await qmfo.save();

    await sendPrincipalDisputeAlertEmail({
        principal,
        vendorName: qmfo.vendorStoreName,
        qmfoNumber: qmfo.qmfoNumber,
        disputeType: type,
        disputedAmount,
        grounds,
    });

    return qmfo.toObject();
};

/**
 * Phase 4: Human review decision by PLE Admin or Accounts Team.
 */
export const reviewQmfoDisputeByAdmin = async (adminId, qmfoId, payload, reviewerRole = 'admin') => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (!['DISPUTED_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(qmfo.status)) {
        throw new ApiError(400, 'QMFO is not currently under dispute review.');
    }

    const latestDispute = qmfo.disputes[qmfo.disputes.length - 1];
    if (!latestDispute) throw new ApiError(400, 'No dispute record found on this QMFO.');

    const decisionMap = {
        ADDITIONAL_INFO_REQUIRED: { qmfoStatus: 'ADDITIONAL_INFO_REQUIRED', disputeStatus: 'ADDITIONAL_INFO_REQUIRED', hold: true },
        ACCEPTED: { qmfoStatus: 'RESOLVED_ACCEPTED', disputeStatus: 'ACCEPTED', hold: false },
        PARTIALLY_ACCEPTED: { qmfoStatus: 'RESOLVED_PARTIALLY_ACCEPTED', disputeStatus: 'PARTIALLY_ACCEPTED', hold: false },
        REJECTED: { qmfoStatus: 'RESOLVED_REJECTED', disputeStatus: 'REJECTED', hold: false },
    };

    const mapping = decisionMap[payload.decision];
    if (!mapping) throw new ApiError(400, 'Invalid review decision.');

    const prevStatus = qmfo.status;
    latestDispute.status = mapping.disputeStatus;
    latestDispute.reviewerId = adminId;
    latestDispute.reviewerRole = reviewerRole || 'admin';
    latestDispute.reviewedAt = new Date();
    latestDispute.decisionRationale = String(payload.decisionRationale || '').trim();

    if (['ACCEPTED', 'PARTIALLY_ACCEPTED'].includes(payload.decision) && payload.adjustedTotalAmount !== undefined) {
        const adjusted = round2(payload.adjustedTotalAmount);
        if (adjusted < 0) throw new ApiError(400, 'Adjusted total amount cannot be negative.');
        const prevTotal = round2(qmfo.totalAmount || 0);
        latestDispute.adjustedTotalAmount = adjusted;
        qmfo.totalAmount = adjusted;
        qmfo.undisputedAmount = adjusted;
        qmfo.disputedAmount = 0;

        // Keep subtotalAmount and taxAmount consistent with the adjusted total
        const taxRate = Number(qmfo.taxRatePercent ?? 18);
        if (taxRate > 0 && qmfo.taxAmount > 0) {
            const adjSub = round2(adjusted / (1 + taxRate / 100));
            qmfo.subtotalAmount = adjSub;
            qmfo.taxAmount = round2(adjusted - adjSub);
        } else {
            qmfo.subtotalAmount = adjusted;
            qmfo.taxAmount = 0;
        }
        qmfo.previousAdjustmentsAmount = round2(adjusted - prevTotal);

        if (qmfo.instalmentPlan?.optedIn) {
            qmfo.instalmentPlan.totalPayable = adjusted;
            const per = round2(adjusted / 3);
            const last = round2(adjusted - per * 2);
            qmfo.instalmentPlan.schedule.forEach((s, idx) => {
                s.amount = idx === 2 ? last : per;
                if (s.status === 'ON_HOLD') s.status = 'PENDING';
            });
            qmfo.instalmentPlan.instalmentStatus = 'ACTIVE';
        }
    } else if (!mapping.hold && qmfo.instalmentPlan?.optedIn) {
        qmfo.instalmentPlan.instalmentStatus = 'ACTIVE';
        qmfo.instalmentPlan.schedule.forEach((s) => {
            if (s.status === 'ON_HOLD') s.status = 'PENDING';
        });
    }

    qmfo.status = mapping.qmfoStatus;
    qmfo.collectionStatus = mapping.hold ? 'HOLD' : 'PENDING';

    pushAudit(qmfo, {
        action: `QMFO_DISPUTE_${payload.decision}`,
        actorId: adminId,
        actorRole: reviewerRole || 'admin',
        previousStatus: prevStatus,
        newStatus: qmfo.status,
        details: {
            decisionRationale: latestDispute.decisionRationale,
            adjustedTotalAmount: qmfo.totalAmount,
            reviewerRole: reviewerRole || 'admin',
        },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Phase 5: Optional 3-Month Zero-Interest Instalment Opt-In (Section 14).
 */
export const optInZeroInterestInstalments = async ({ vendorId, userId, qmfoId, acceptTerms }) => {
    if (acceptTerms !== true) {
        throw new ApiError(400, 'Vendor must expressly select and accept the 3-month zero-interest instalment terms.');
    }

    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (['PAID', 'CANCELLED', 'PROCESSING'].includes(qmfo.status)) {
        throw new ApiError(400, `Cannot opt into instalments when QMFO status is ${qmfo.status}.`);
    }
    if (qmfo.instalmentPlan?.optedIn) {
        throw new ApiError(400, 'Instalment plan is already active on this QMFO.');
    }

    const total = round2(qmfo.totalAmount);
    const inst1 = round2(total / 3);
    const inst2 = round2(total / 3);
    const inst3 = round2(total - inst1 - inst2);

    const baseDate = qmfo.noticeWindowEndsAt && qmfo.noticeWindowEndsAt.getTime() > Date.now()
        ? qmfo.noticeWindowEndsAt
        : new Date();

    const addMonths = (d, m) => {
        const dt = new Date(d);
        dt.setMonth(dt.getMonth() + m);
        return dt;
    };

    const isOnHold = ['DISPUTED_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(qmfo.status);

    qmfo.instalmentPlan = {
        optedIn: true,
        acceptedAt: new Date(),
        acceptedByUserId: userId,
        interestRatePercent: 0,
        additionalFees: 0,
        totalPayable: total,
        instalmentStatus: isOnHold ? 'ON_HOLD' : 'ACTIVE',
        schedule: [
            { instalmentNumber: 1, amount: inst1, dueDate: baseDate, status: isOnHold ? 'ON_HOLD' : 'PENDING' },
            { instalmentNumber: 2, amount: inst2, dueDate: addMonths(baseDate, 1), status: isOnHold ? 'ON_HOLD' : 'PENDING' },
            { instalmentNumber: 3, amount: inst3, dueDate: addMonths(baseDate, 2), status: isOnHold ? 'ON_HOLD' : 'PENDING' },
        ],
    };

    pushAudit(qmfo, {
        action: 'QMFO_INSTALMENT_OPT_IN',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { totalPayable: total, interestRatePercent: 0, additionalFees: 0 },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Phase 5: e-NACH Collection & Reconciliation (Section 12 & 14).
 */
export const processEnachCollectionForQmfo = async ({
    qmfoId,
    actorId = null,
    instalmentNumber = null,
    simulateSuccess = true,
    paymentTransactionRef = '',
    failureReason = '',
    bypassNoticeWindowForTest = false,
}) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    if (['PAID', 'CANCELLED'].includes(qmfo.status)) {
        throw new ApiError(400, `QMFO is already ${qmfo.status}.`);
    }
    if (['DISPUTED_UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED'].includes(qmfo.status) || qmfo.collectionStatus === 'HOLD') {
        throw new ApiError(400, 'Collection is on hold due to an active dispute/appeal.');
    }
    if (
        !bypassNoticeWindowForTest &&
        qmfo.status === 'AWAITING_COLLECTION' &&
        qmfo.noticeWindowEndsAt &&
        Date.now() < qmfo.noticeWindowEndsAt.getTime()
    ) {
        throw new ApiError(400, 'Cannot collect before the seven-day notice window expires.');
    }

    const vendor = await Vendor.findById(qmfo.vendorId).select('enachMandateStatus').lean();
    if (!vendor || vendor.enachMandateStatus !== 'ACTIVE') {
        throw new ApiError(400, `Vendor e-NACH mandate is not ACTIVE (current: ${vendor?.enachMandateStatus || 'NOT_STARTED'}).`);
    }

    const prevStatus = qmfo.status;
    const txRef = paymentTransactionRef || `ENACH-TX-${Date.now()}`;

    // Instalment collection path
    if (qmfo.instalmentPlan?.optedIn) {
        const targetNum = instalmentNumber || qmfo.instalmentPlan.schedule.find((s) => s.status === 'PENDING')?.instalmentNumber;
        const slot = qmfo.instalmentPlan.schedule.find((s) => s.instalmentNumber === targetNum);
        if (!slot) throw new ApiError(400, 'No pending instalment found.');

        if (simulateSuccess) {
            slot.status = 'PAID';
            slot.paidAt = new Date();
            slot.paymentTransactionRef = txRef;
            slot.failureReason = '';
            slot.failedAt = null;
            slot.resolutionDeadline = null;

            qmfo.collectionAttempts.push({
                attemptNumber: qmfo.collectionAttempts.length + 1,
                attemptedAt: new Date(),
                amount: slot.amount,
                status: 'SUCCESS',
                paymentTransactionRef: txRef,
            });

            // Restore selling access if restricted due to missed instalment
            await Vendor.updateOne(
                { _id: qmfo.vendorId, sellingRestricted: true },
                {
                    $set: { sellingRestricted: false, sellingRestrictionReason: '', flaggedForAdminReview: false },
                    $push: { sellingRestrictionHistory: { restricted: false, reason: 'Instalment paid', source: 'COLLECTION_SUCCESS' } },
                }
            );

            const paidCount = qmfo.instalmentPlan.schedule.filter((s) => s.status === 'PAID').length;
            if (paidCount === 3) {
                qmfo.instalmentPlan.instalmentStatus = 'COMPLETED';
                qmfo.status = 'PAID';
                qmfo.collectionStatus = 'PAID';
                qmfo.paymentTransactionRef = txRef;
                qmfo.reconciledAt = new Date();
            } else {
                qmfo.instalmentPlan.instalmentStatus = `INSTALMENT_${paidCount}_PAID`;
                qmfo.status = 'PROCESSING';
                qmfo.collectionStatus = 'PROCESSING';
            }
        } else {
            const now = new Date();
            slot.status = 'FAILED';
            slot.failureReason = failureReason || 'e-NACH debit failed';
            slot.failedAt = slot.failedAt || now;
            slot.resolutionDeadline = slot.resolutionDeadline || new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000); // 2-day resolution window
            qmfo.collectionAttempts.push({
                attemptNumber: qmfo.collectionAttempts.length + 1,
                attemptedAt: now,
                amount: slot.amount,
                status: 'FAILED',
                failureReason: slot.failureReason,
            });
            qmfo.instalmentPlan.instalmentStatus = 'INSTALMENT_FAILED';
            qmfo.status = 'FAILED';
            qmfo.collectionStatus = 'FAILED';
        }

        pushAudit(qmfo, {
            action: simulateSuccess ? 'QMFO_INSTALMENT_COLLECTED' : 'QMFO_INSTALMENT_FAILED',
            actorId,
            actorRole: 'system',
            previousStatus: prevStatus,
            newStatus: qmfo.status,
            details: { instalmentNumber: slot.instalmentNumber, amount: slot.amount, txRef, failureReason },
        });
        await qmfo.save();
        return qmfo.toObject();
    }

    // Standard single-payment collection path (with 3-attempt retry tracking)
    if (simulateSuccess) {
        qmfo.status = 'PAID';
        qmfo.collectionStatus = 'PAID';
        qmfo.paymentTransactionRef = txRef;
        qmfo.reconciledAt = new Date();
        qmfo.invoiceReceiptNumber = qmfo.invoiceReceiptNumber || `RCPT-${qmfo.qmfoNumber}`;
        qmfo.collectionAttempts.push({
            attemptNumber: qmfo.collectionAttempts.length + 1,
            attemptedAt: new Date(),
            amount: qmfo.totalAmount,
            status: 'SUCCESS',
            paymentTransactionRef: txRef,
        });
        await Vendor.updateOne(
            { _id: qmfo.vendorId, sellingRestricted: true },
            {
                $set: { sellingRestricted: false, sellingRestrictionReason: '', flaggedForAdminReview: false },
                $push: { sellingRestrictionHistory: { restricted: false, reason: 'QMFO paid', source: 'COLLECTION_SUCCESS' } },
            }
        );
    } else {
        const reason = failureReason || 'e-NACH debit failed';
        qmfo.collectionAttempts.push({
            attemptNumber: qmfo.collectionAttempts.length + 1,
            attemptedAt: new Date(),
            amount: qmfo.totalAmount,
            status: 'FAILED',
            failureReason: reason,
        });
        qmfo.status = 'FAILED';
        qmfo.collectionStatus = 'FAILED';
    }

    pushAudit(qmfo, {
        action: simulateSuccess ? 'QMFO_COLLECTION_RECONCILED' : 'QMFO_COLLECTION_FAILED',
        actorId,
        actorRole: 'system',
        previousStatus: prevStatus,
        newStatus: qmfo.status,
        details: { txRef, failureReason },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Aggregates a vendor's actual sales reports (gross, refunds/cancellations/returns, net)
 * and computes component-wise QMF charges + effective consolidated % using the vendor's 6 rates.
 */
export const getVendorQmfSalesSummary = async (vendorId, { startDate = null, endDate = null } = {}) => {
    const vendor = await Vendor.findById(vendorId)
        .select('storeName businessName qmfRateConfig arcRateConfig turnoverClassification')
        .lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const now = new Date();
    const from = startDate ? new Date(startDate) : new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const to = endDate ? new Date(endDate) : now;

    const orders = await Order.find({
        vendorId: vendor._id,
        createdAt: { $gte: from, $lte: to },
    })
        .select('total status paymentStatus isB2BOrder orderSource orderType returnStatus refundAmount items.productId createdAt')
        .populate('items.productId', 'isRefurbished')
        .lean();

    const buckets = {
        PLATFORM_OPERATIONS: { gross: 0, refunds: 0 },
        LISTING_OPERATIONS: { gross: 0, refunds: 0 },
        B2C_OPERATIONS: { gross: 0, refunds: 0 },
        B2B_OPERATIONS: { gross: 0, refunds: 0 },
        SOURCENOW_OPERATIONS: { gross: 0, refunds: 0 },
        CNS_OPERATIONS: { gross: 0, refunds: 0 },
        REFURBISHED_OPERATIONS: { gross: 0, refunds: 0 },
    };

    let orderCount = 0;
    let reversedOrderCount = 0;

    for (const o of orders) {
        const amt = Math.max(0, Number(o.total || 0));
        orderCount += 1;
        const isReversed = ['cancelled', 'returned', 'refunded'].includes(String(o.status || '').toLowerCase());
        const partialRefund = Math.min(amt, Math.max(0, Number(o.refundAmount || 0)));
        const refundAmt = isReversed ? amt : partialRefund;
        if (isReversed || partialRefund > 0) reversedOrderCount += 1;

        const src = String(o.orderSource || '').toLowerCase();
        const hasRefurbishedItem = Array.isArray(o.items) && o.items.some((it) => it?.productId?.isRefurbished);
        let code = 'B2C_OPERATIONS';
        if (hasRefurbishedItem || src.includes('refurbished')) code = 'REFURBISHED_OPERATIONS';
        else if (src.includes('sourcenow') || src.includes('rfq')) code = 'SOURCENOW_OPERATIONS';
        else if (src.includes('cns') || src.includes('chat')) code = 'CNS_OPERATIONS';
        else if (o.isB2BOrder || o.orderType === 'b2b') code = 'B2B_OPERATIONS';

        buckets[code].gross += amt;
        buckets[code].refunds += refundAmt;
        buckets.PLATFORM_OPERATIONS.gross += amt;
        buckets.PLATFORM_OPERATIONS.refunds += refundAmt;
        buckets.LISTING_OPERATIONS.gross += amt;
        buckets.LISTING_OPERATIONS.refunds += refundAmt;
    }

    const salesBreakdown = Object.entries(buckets).map(([code, vals]) => ({
        code,
        grossSalesAmount: round2(vals.gross),
        refundsAdjustmentsAmount: round2(vals.refunds),
    }));

    const calculated = calculateVendorQmfBreakdown({ vendor, salesBreakdown });
    const policy = await getOrCreateActivePolicy();
    const slabSummary = calculateSlabBasedQmf({
        policy,
        channelSales: {
            b2c: { grossSalesAmount: buckets.B2C_OPERATIONS.gross, refundsAdjustmentsAmount: buckets.B2C_OPERATIONS.refunds },
            b2b: { grossSalesAmount: buckets.B2B_OPERATIONS.gross, refundsAdjustmentsAmount: buckets.B2B_OPERATIONS.refunds },
            cns: { grossSalesAmount: buckets.CNS_OPERATIONS.gross, refundsAdjustmentsAmount: buckets.CNS_OPERATIONS.refunds },
            sourceNow: { grossSalesAmount: buckets.SOURCENOW_OPERATIONS.gross, refundsAdjustmentsAmount: buckets.SOURCENOW_OPERATIONS.refunds },
            other: { grossSalesAmount: buckets.REFURBISHED_OPERATIONS.gross, refundsAdjustmentsAmount: buckets.REFURBISHED_OPERATIONS.refunds },
        },
    });
    const taxRatePercent = Number(policy.taxRatePercent ?? 18);
    const slabTaxAmount = round2((slabSummary.totalAssessed * taxRatePercent) / 100);
    const slabTotalWithTax = round2(slabSummary.totalAssessed + slabTaxAmount);
    const taxAmount = round2((calculated.totalAssessed * taxRatePercent) / 100);
    const totalWithTax = round2(calculated.totalAssessed + taxAmount);

    return {
        vendorId: vendor._id,
        storeName: vendor.storeName,
        period: { from, to },
        orderCount,
        reversedOrderCount,
        ...calculated,
        taxRatePercent,
        taxAmount,
        totalWithTax,
        slabSummary: {
            ...slabSummary,
            taxRatePercent,
            taxAmount: slabTaxAmount,
            totalWithTax: slabTotalWithTax,
        },
    };
};
