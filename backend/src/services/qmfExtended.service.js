import crypto from 'crypto';
import Qmfo from '../models/Qmfo.model.js';
import Vendor from '../models/Vendor.model.js';
import Order from '../models/Order.model.js';
import QmfPayment from '../models/QmfPayment.model.js';
import ArcCarryForwardLedger from '../models/ArcCarryForwardLedger.model.js';
import ApiError from '../utils/ApiError.js';
import { getOrCreateActivePolicy, resolveBaseQmfSlab, DEFAULT_BASE_QMF_SLABS } from './qmfPolicy.service.js';
import { requireAuthorisedRepresentative } from './vendorDirector.service.js';
import { sendEmail } from './email.service.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

const generateQmfoNumber = () =>
    `QMFO-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const generatePaymentRef = () =>
    `QMFPAY-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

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

/**
 * Separates Completed Eligible Sales vs Pending Earnings (7-day return window, packing, in-transit).
 */
export const getVendorDynamicBillingDashboard = async (vendorId, { startDate = null, endDate = null } = {}) => {
    const vendor = await Vendor.findById(vendorId)
        .select('storeName businessName name createdAt turnoverClassification arcRateConfig qmfRateConfig')
        .lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const now = new Date();
    const from = startDate ? new Date(startDate) : new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
    const to = endDate ? new Date(endDate) : now;
    const oneYearAgo = new Date(now.getTime() - ONE_YEAR_MS);

    const [quarterlyOrders, annualOrders, openCarryForwards, policy, previousQmfos] = await Promise.all([
        Order.find({ vendorId: vendor._id, createdAt: { $gte: from, $lte: to } })
            .select('total status orderSource isB2BOrder orderType refundAmount deliveredAt createdAt')
            .lean(),
        Order.find({
            vendorId: vendor._id,
            createdAt: { $gte: oneYearAgo, $lte: to },
            status: { $nin: ['cancelled', 'returned', 'refunded'] },
        })
            .select('total refundAmount')
            .lean(),
        ArcCarryForwardLedger.find({ vendorId: vendor._id, status: 'OPEN' }).lean(),
        getOrCreateActivePolicy(),
        Qmfo.find({ vendorId: vendor._id }).sort({ createdAt: -1 }).limit(15).lean(),
    ]);

    let completedEligibleSales = 0;
    let salesUnderReturnPeriod = 0;
    let packingOrders = 0;
    let ordersInTransit = 0;
    let cnsEligibleSales = 0;
    let sourceNowEligibleSales = 0;
    let b2bEligibleSales = 0;
    let b2cEligibleSales = 0;

    for (const o of quarterlyOrders) {
        const status = String(o.status || '').toLowerCase();
        if (['cancelled', 'returned', 'refunded'].includes(status)) continue;

        const gross = Math.max(0, Number(o.total || 0));
        const refund = Math.min(gross, Math.max(0, Number(o.refundAmount || 0)));
        const net = round2(gross - refund);
        if (net <= 0) continue;

        if (['pending', 'confirmed', 'processing', 'packed'].includes(status)) {
            packingOrders = round2(packingOrders + net);
            continue;
        }
        if (['shipped', 'out_for_delivery', 'in_transit'].includes(status)) {
            ordersInTransit = round2(ordersInTransit + net);
            continue;
        }

        const refDate = o.deliveredAt ? new Date(o.deliveredAt) : new Date(o.createdAt);
        const withinReturnWindow = now.getTime() - refDate.getTime() < SEVEN_DAYS_MS;
        if (withinReturnWindow && status === 'delivered') {
            salesUnderReturnPeriod = round2(salesUnderReturnPeriod + net);
            continue;
        }

        completedEligibleSales = round2(completedEligibleSales + net);

        const src = String(o.orderSource || '').toLowerCase();
        if (src.includes('cns') || src.includes('chat')) {
            cnsEligibleSales = round2(cnsEligibleSales + net);
        } else if (src.includes('sourcenow') || src.includes('rfq')) {
            sourceNowEligibleSales = round2(sourceNowEligibleSales + net);
        } else if (o.isB2BOrder || o.orderType === 'b2b') {
            b2bEligibleSales = round2(b2bEligibleSales + net);
        } else {
            b2cEligibleSales = round2(b2cEligibleSales + net);
        }
    }

    const pendingEarnings = round2(salesUnderReturnPeriod + packingOrders + ordersInTransit);
    const totalQuarterlySales = round2(completedEligibleSales + pendingEarnings);

    const annualEligibleSales = round2(
        annualOrders.reduce((sum, o) => {
            const g = Math.max(0, Number(o.total || 0));
            const r = Math.min(g, Math.max(0, Number(o.refundAmount || 0)));
            return sum + (g - r);
        }, 0)
    );

    const slab = resolveBaseQmfSlab(completedEligibleSales, policy.baseQmfSlabs);
    const cnsFeePercent = Number(policy.cnsFeePercent ?? 0.5);
    const sourceNowFeePercent = Number(policy.sourceNowFeePercent ?? 0.9);
    const arcRatePercent = Number(policy.arcConfig?.arcRatePercent ?? 0.969);
    const taxRatePercent = Number(policy.taxRatePercent ?? 18);

    const fullYearCompleted = vendor.createdAt
        ? now.getTime() - new Date(vendor.createdAt).getTime() >= ONE_YEAR_MS
        : false;
    const carryForwardWeightedAmount = round2(
        openCarryForwards.reduce((sum, c) => sum + Number(c.weightedSalesAmount || 0), 0)
    );
    const arcTurnoverEligible =
        annualEligibleSales > Number(policy.turnoverThresholdMonthlyInr || 50000000) ||
        vendor.turnoverClassification?.category === 'HIGH_VOLUME';
    const arcEligible = Boolean(arcTurnoverEligible && fullYearCompleted);

    const salesSummary = {
        completedEligibleSales,
        pendingEarnings,
        salesUnderReturnPeriod,
        packingOrders,
        ordersInTransit,
        totalQuarterlySales,
        b2cEligibleSales,
        b2bEligibleSales,
        cnsEligibleSales,
        sourceNowEligibleSales,
        annualEligibleSales,
    };

    return {
        vendor: {
            _id: vendor._id,
            storeName: vendor.storeName,
            businessName: vendor.businessName || vendor.name,
            turnoverClassification: vendor.turnoverClassification,
        },
        salesDashboard: salesSummary,
        salesBreakdown: salesSummary,
        policyRates: {
            suggestedMainQmfPercent: Number(slab.ratePercent || 0),
            suggestedSlabLabel: slab.label,
            cnsFeePercent,
            sourceNowFeePercent,
            arcRatePercent,
            taxRatePercent,
            nilQmfThresholdInr: Number(policy.nilQmfThresholdInr ?? 10500),
        },
        arcSummary: {
            arcEligible,
            arcTurnoverEligible,
            fullYearCompleted,
            arcRatePercent,
            annualEligibleSales,
            carryForwardWeightedAmount,
            openCarryForwards,
        },
        arcEligibility: {
            eligible: arcEligible,
            arcTurnoverEligible,
            fullYearCompleted,
        },
        nilQmfEligible: completedEligibleSales <= Number(policy.nilQmfThresholdInr ?? 10500),
        previousBillingRecords: previousQmfos,
    };
};

// Note: also expose salesBreakdown & arcEligibility aliases inside getVendorDynamicBillingDashboard return if needed

/**
 * Auto Slab Transition Relief formula (Section 8):
 * (Previous slab ceiling × Previous slab %) + (Excess sales × Current slab %)
 */
export const computeAutoSlabTransitionRelief = ({ eligibleSales, slabs = DEFAULT_BASE_QMF_SLABS }) => {
    const sales = Math.max(0, Number(eligibleSales || 0));
    const list = (Array.isArray(slabs) && slabs.length > 0 ? slabs : DEFAULT_BASE_QMF_SLABS)
        .slice()
        .sort((a, b) => Number(a.minSalesInr || 0) - Number(b.minSalesInr || 0));

    let currIdx = list.findIndex((s) => {
        const min = Number(s.minSalesInr || 0);
        const max = s.maxSalesInr === null || s.maxSalesInr === undefined ? Infinity : Number(s.maxSalesInr);
        return sales >= min && sales <= max;
    });
    if (currIdx === -1) currIdx = list.length - 1;

    const currentSlab = list[currIdx];
    const currentRate = Number(currentSlab.ratePercent || 0);
    const standardQmf = round2((sales * currentRate) / 100);

    if (currIdx <= 0) {
        return {
            eligible: false,
            previousSlabCeiling: 0,
            previousSlabPercent: 0,
            currentSlabPercent: currentRate,
            excessSalesAmount: sales,
            standardQmf,
            reliefAdjustedQmf: standardQmf,
            savings: 0,
        };
    }

    const prevSlab = list[currIdx - 1];
    const previousSlabCeiling = Number(prevSlab.maxSalesInr || Number(currentSlab.minSalesInr || 1) - 1);
    const previousSlabPercent = Number(prevSlab.ratePercent || 0);
    const excessSalesAmount = round2(Math.max(0, sales - previousSlabCeiling));

    const firstPart = round2((previousSlabCeiling * previousSlabPercent) / 100);
    const secondPart = round2((excessSalesAmount * currentRate) / 100);
    const reliefAdjustedQmf = round2(firstPart + secondPart);
    const savings = round2(Math.max(0, standardQmf - reliefAdjustedQmf));

    return {
        eligible: savings > 0,
        previousSlabCeiling,
        previousSlabPercent,
        currentSlabPercent: currentRate,
        excessSalesAmount,
        standardQmf,
        reliefAdjustedQmf,
        savings,
    };
};

/**
 * Dynamic Bill Generation Engine (Sections 7–11):
 * Supports sales corrections with audit trail, editable Main QMF %, policy-locked CNS/SourceNow/ARC %,
 * optional Auto Slab Transition Relief, Q4 ARC + Carry-Forward integration, and Employee Attribution.
 */
export const generateDynamicQmfo = async ({
    adminId,
    actorRole = 'admin',
    employeeId = '',
    department = 'Admin',
    payload,
}) => {
    const vendor = await Vendor.findById(payload.vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const dashboard = await getVendorDynamicBillingDashboard(vendor._id);
    const policy = await getOrCreateActivePolicy();

    const quarterlyEligibleSales = round2(
        payload.quarterlyEligibleSales !== undefined
            ? Number(payload.quarterlyEligibleSales)
            : dashboard.salesDashboard.completedEligibleSales
    );
    const cnsEligibleSales = round2(
        payload.cnsEligibleSales !== undefined
            ? Number(payload.cnsEligibleSales)
            : dashboard.salesDashboard.cnsEligibleSales
    );
    const sourceNowEligibleSales = round2(
        payload.sourceNowEligibleSales !== undefined
            ? Number(payload.sourceNowEligibleSales)
            : dashboard.salesDashboard.sourceNowEligibleSales
    );
    const annualEligibleSales = round2(
        payload.annualEligibleSales !== undefined
            ? Number(payload.annualEligibleSales)
            : dashboard.salesDashboard.annualEligibleSales
    );

    const resolvedSlab = resolveBaseQmfSlab(quarterlyEligibleSales, policy.baseQmfSlabs);
    const mainQmfPercent =
        payload.mainQmfPercent !== undefined && payload.mainQmfPercent !== ''
            ? Math.max(0, Math.min(100, Number(payload.mainQmfPercent)))
            : Number(resolvedSlab.ratePercent || 0);

    const standardMainQmf = round2((quarterlyEligibleSales * mainQmfPercent) / 100);
    let finalMainQmf = standardMainQmf;
    let reliefDetails = { status: 'NONE', originalBaseQmfAmount: standardMainQmf };

    const applyRelief = Boolean(payload.applySlabTransitionRelief ?? payload.applyAutoSlabRelief);
    if (applyRelief) {
        const autoRelief = computeAutoSlabTransitionRelief({
            eligibleSales: quarterlyEligibleSales,
            slabs: policy.baseQmfSlabs,
        });
        const editedFinal =
            payload.reliefAdjustedQmf !== undefined && payload.reliefAdjustedQmf !== ''
                ? round2(Number(payload.reliefAdjustedQmf))
                : autoRelief.reliefAdjustedQmf;
        const diff = round2(standardMainQmf - editedFinal);
        finalMainQmf = Math.max(0, editedFinal);
        reliefDetails = {
            status: 'RELIEF_APPROVED',
            originalBaseQmfAmount: standardMainQmf,
            reliefSlabSalesLimit: autoRelief.previousSlabCeiling,
            reliefSlabPercent: autoRelief.previousSlabPercent,
            reliefBaseAmount: round2((autoRelief.previousSlabCeiling * autoRelief.previousSlabPercent) / 100),
            additionalReliefAmount: round2((autoRelief.excessSalesAmount * mainQmfPercent) / 100),
            revisedBaseQmfAmount: finalMainQmf,
            differenceAmount: diff,
            reliefReason: String(payload.reliefReason || payload.slabReliefReason || 'Slab Transition Relief applied').trim(),
            submittedBy: adminId,
            submittedByRole: actorRole,
            submittedAt: new Date(),
            reviewedBy: adminId,
            reviewedByRole: actorRole,
            reviewedAt: new Date(),
            reviewRemarks: 'Applied during dynamic QMFO generation',
        };
    }

    const cnsFeePercent = Number(policy.cnsFeePercent ?? 0.5);
    const sourceNowFeePercent = Number(policy.sourceNowFeePercent ?? 0.9);
    const cnsFeeAmount = round2((cnsEligibleSales * cnsFeePercent) / 100);
    const sourceNowFeeAmount = round2((sourceNowEligibleSales * sourceNowFeePercent) / 100);

    // Q4 ARC integration (0.969% + 50% carry-forward)
    const isQ4 = Boolean(payload.includeQ4Arc ?? payload.isQ4) || /Q4/i.test(String(payload.billingPeriod || ''));
    const arcRatePercent = Number(policy.arcConfig?.arcRatePercent ?? 0.969);
    const openCarryForwards = isQ4 ? dashboard.arcSummary.openCarryForwards : [];
    const carryForwardAmount = round2(
        openCarryForwards.reduce((sum, c) => sum + Number(c.weightedSalesAmount || 0), 0)
    );
    const arcEligible = Boolean(
        isQ4 &&
            ((dashboard.arcSummary.fullYearCompleted &&
                (annualEligibleSales > 50000000 || dashboard.arcSummary.arcTurnoverEligible)) ||
                payload.forceArcEligible) &&
            annualEligibleSales + carryForwardAmount > 0
    );
    const arcAssessedAmount = arcEligible
        ? round2(((annualEligibleSales + carryForwardAmount) * arcRatePercent) / 100)
        : 0;

    const prevAdj = round2(Number(payload.previousAdjustmentsAmount || 0));
    const subtotalAmount = Math.max(
        0,
        round2(finalMainQmf + cnsFeeAmount + sourceNowFeeAmount + arcAssessedAmount + prevAdj)
    );
    const taxRatePercent =
        payload.taxRatePercent !== undefined ? Number(payload.taxRatePercent) : Number(policy.taxRatePercent ?? 18);
    const taxAmount = round2((subtotalAmount * taxRatePercent) / 100);
    const totalAmount = round2(subtotalAmount + taxAmount);

    if (totalAmount <= 0 && !payload.allowZeroTotal && quarterlyEligibleSales > Number(policy.nilQmfThresholdInr ?? 10500)) {
        throw new ApiError(400, 'Total QMFO amount must be greater than zero.');
    }

    // Track corrections against system-fetched values
    const correctionHistory = [];
    const recordCorrection = (field, origVal, newVal) => {
        if (round2(origVal) !== round2(newVal)) {
            correctionHistory.push({
                field,
                originalValue: round2(origVal),
                correctedValue: round2(newVal),
                employeeId: employeeId || String(adminId),
                actorId: adminId,
                department: department || actorRole,
                reason: String(payload.correctionReason || 'Manual verification adjustment').trim(),
                timestamp: new Date(),
            });
        }
    };
    recordCorrection('quarterlyEligibleSales', dashboard.salesDashboard.completedEligibleSales, quarterlyEligibleSales);
    recordCorrection('cnsEligibleSales', dashboard.salesDashboard.cnsEligibleSales, cnsEligibleSales);
    recordCorrection('sourceNowEligibleSales', dashboard.salesDashboard.sourceNowEligibleSales, sourceNowEligibleSales);
    recordCorrection('annualEligibleSales', dashboard.salesDashboard.annualEligibleSales, annualEligibleSales);
    recordCorrection('mainQmfPercent', dashboard.policyRates.suggestedMainQmfPercent, mainQmfPercent);

    const noticeDays = Number(policy.disputeWindowConfig?.noticePeriodDays || 7);
    const now = new Date();
    const noticeEndsAt = new Date(now.getTime() + noticeDays * 24 * 60 * 60 * 1000);
    const acceptanceDeadline = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);

    const qmfo = await Qmfo.create({
        qmfoNumber: generateQmfoNumber(),
        billingType: 'QMF_QUARTERLY',
        vendorId: vendor._id,
        vendorLegalName: vendor.businessName || vendor.ownerName || vendor.name,
        vendorStoreName: vendor.storeName,
        billingPeriod: String(payload.billingPeriod || '').trim(),
        billingDescription: String(payload.billingDescription || 'Dynamic Consolidated QMFO').trim(),
        turnoverCategorySnapshot: vendor.turnoverClassification?.category || 'UNCLASSIFIED',
        components: [
            {
                code: 'BASE_QMF',
                label: `Main QMF (${mainQmfPercent}%)`,
                salesOrActivityBase: 'Completed Eligible Quarterly Sales',
                grossSalesAmount: quarterlyEligibleSales,
                refundsAdjustmentsAmount: 0,
                baseAmount: quarterlyEligibleSales,
                ratePercent: mainQmfPercent,
                assessedAmount: finalMainQmf,
                notes: payload.applySlabTransitionRelief
                    ? `Slab Transition Relief applied (Standard: ₹${standardMainQmf.toFixed(2)}, Adjusted: ₹${finalMainQmf.toFixed(2)})`
                    : '',
            },
            {
                code: 'CNS_OPERATIONS',
                label: `CNS Usage Charge (${cnsFeePercent}%)`,
                salesOrActivityBase: 'Completed CNS Sales',
                grossSalesAmount: cnsEligibleSales,
                refundsAdjustmentsAmount: 0,
                baseAmount: cnsEligibleSales,
                ratePercent: cnsFeePercent,
                assessedAmount: cnsFeeAmount,
            },
            {
                code: 'SOURCENOW_OPERATIONS',
                label: `SourceNow Usage Charge (${sourceNowFeePercent}%)`,
                salesOrActivityBase: 'Completed SourceNow Sales',
                grossSalesAmount: sourceNowEligibleSales,
                refundsAdjustmentsAmount: 0,
                baseAmount: sourceNowEligibleSales,
                ratePercent: sourceNowFeePercent,
                assessedAmount: sourceNowFeeAmount,
            },
        ],
        arcDetails: {
            applicable: arcEligible,
            annualCumulativeTurnover: annualEligibleSales,
            arcRatePercent,
            assessedAmount: arcAssessedAmount,
            eligibleFullYear: dashboard.arcSummary.fullYearCompleted,
            carryForwardApplied: carryForwardAmount > 0,
            carryForwardAmount,
            carryForwardQuarters: openCarryForwards.map((c) => `${c.originalFinancialYear}-${c.missedQuarter}`),
        },
        totalEligibleSales: quarterlyEligibleSales,
        baseQmfSlabRatePercent: mainQmfPercent,
        baseQmfAmount: finalMainQmf,
        cnsSalesValue: cnsEligibleSales,
        cnsFeePercent,
        cnsFeeAmount,
        sourceNowSalesValue: sourceNowEligibleSales,
        sourceNowFeePercent,
        sourceNowFeeAmount,
        previousAdjustmentsAmount: prevAdj,
        slabRelief: reliefDetails,
        subtotalAmount,
        taxRatePercent,
        taxAmount,
        originalTotalAmount: totalAmount,
        totalAmount,
        effectiveConsolidatedPercent: quarterlyEligibleSales > 0 ? round2((subtotalAmount / quarterlyEligibleSales) * 100) : 0,
        disputedAmount: 0,
        undisputedAmount: totalAmount,
        generatedBy: adminId,
        generatedByEmployeeId: employeeId || String(adminId),
        generatedByDepartment: department || (actorRole === 'account_team' ? 'Accounts' : 'Admin'),
        generatedAt: now,
        noticeWindowStartsAt: now,
        noticeWindowEndsAt: noticeEndsAt,
        instalmentAcceptanceDeadline: acceptanceDeadline,
        correctionHistory,
        status: 'AWAITING_COLLECTION',
        collectionStatus: 'PENDING',
    });

    if (arcEligible && openCarryForwards.length > 0) {
        await ArcCarryForwardLedger.updateMany(
            { _id: { $in: openCarryForwards.map((c) => c._id) } },
            {
                $set: {
                    status: 'UTILISED',
                    utilisedFinancialYear: String(payload.billingPeriod || ''),
                    utilisedQmfoId: qmfo._id,
                    utilisedAt: now,
                },
            }
        );
    }

    pushAudit(qmfo, {
        action: 'DYNAMIC_QMFO_GENERATED',
        actorId: adminId,
        actorRole,
        newStatus: qmfo.status,
        details: {
            employeeId: qmfo.generatedByEmployeeId,
            department: qmfo.generatedByDepartment,
            totalAmount,
            correctionsCount: correctionHistory.length,
        },
    });
    await qmfo.save();

    return qmfo.toObject();
};

/**
 * Vendor accepts a QMFO with mandatory MX-BA representative selection.
 */
export const acceptQmfoByVendor = async ({ vendorId, userId, qmfoId, representativeRecordId }) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.isMuted || ['MUTED', 'SUPERSEDED', 'CANCELLED'].includes(qmfo.status)) {
        throw new ApiError(400, `Cannot accept a QMFO with status ${qmfo.status}.`);
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canAcceptQmfo',
        action: 'QMFO_ACCEPTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    qmfo.vendorAcceptedAt = new Date();
    qmfo.vendorAcceptedByUserId = userId;
    qmfo.vendorAcceptedRepresentative = {
        recordId: rep.recordId,
        mxBaId: rep.mxBaId,
        fullName: rep.fullName,
        designation: rep.designation,
    };

    pushAudit(qmfo, {
        action: 'QMFO_ACCEPTED_BY_VENDOR',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { representative: rep, attributionMessage: rep.attributionMessage },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * NIL QMF Declaration (<= ₹10,500 eligible quarterly sales, discretionary CNS/SourceNow override).
 */
export const submitNilQmfDeclaration = async ({ vendorId, userId, qmfoId, representativeRecordId }) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    const policy = await getOrCreateActivePolicy();
    const threshold = Number(policy.nilQmfThresholdInr ?? 10500);
    const sales = Number(qmfo.totalEligibleSales || 0);
    if (sales > threshold) {
        throw new ApiError(400, `NIL QMF Declaration is only available for eligible quarterly sales of ₹${threshold.toLocaleString('en-IN')} or below.`);
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canAcceptQmfo',
        action: 'NIL_QMF_DECLARATION_SUBMITTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    qmfo.nilDeclaration = {
        declared: true,
        declaredAt: new Date(),
        declaredByUserId: userId,
        declaredRepresentative: {
            recordId: rep.recordId,
            mxBaId: rep.mxBaId,
            fullName: rep.fullName,
            designation: rep.designation,
        },
        eligibleSalesAtDeclaration: sales,
        status: 'DECLARED_EXEMPT',
    };

    // Exempt Main QMF, CNS, and SourceNow by default (ARC remains independent)
    qmfo.baseQmfAmount = 0;
    qmfo.cnsFeeAmount = 0;
    qmfo.sourceNowFeeAmount = 0;
    (qmfo.components || []).forEach((c) => {
        if (['BASE_QMF', 'CNS_OPERATIONS', 'SOURCENOW_OPERATIONS'].includes(c.code)) {
            c.assessedAmount = 0;
            c.notes = 'NIL QMF Declaration applied';
        }
    });
    const arcAmt = qmfo.arcDetails?.applicable ? Number(qmfo.arcDetails.assessedAmount || 0) : 0;
    qmfo.subtotalAmount = round2(arcAmt);
    qmfo.taxAmount = round2((qmfo.subtotalAmount * Number(qmfo.taxRatePercent ?? 18)) / 100);
    qmfo.totalAmount = round2(qmfo.subtotalAmount + qmfo.taxAmount);
    qmfo.undisputedAmount = qmfo.totalAmount;

    pushAudit(qmfo, {
        action: 'NIL_QMF_DECLARED',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { sales, representative: rep },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const reviewNilQmfDeclaration = async ({
    adminId,
    actorRole,
    qmfoId,
    imposeCnsCharge = false,
    imposeSourceNowCharge = false,
    overrideReason = '',
}) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (!qmfo.nilDeclaration?.declared) {
        throw new ApiError(400, 'No NIL QMF Declaration found on this QMFO.');
    }

    const imposing = Boolean(imposeCnsCharge || imposeSourceNowCharge);
    if (imposing && !String(overrideReason || '').trim()) {
        throw new ApiError(400, 'A reason must be recorded when imposing CNS or SourceNow charges despite a NIL QMF declaration.');
    }

    qmfo.nilDeclaration.reviewedBy = adminId;
    qmfo.nilDeclaration.reviewedAt = new Date();
    qmfo.nilDeclaration.imposeCnsCharge = Boolean(imposeCnsCharge);
    qmfo.nilDeclaration.imposeSourceNowCharge = Boolean(imposeSourceNowCharge);
    qmfo.nilDeclaration.overrideReason = String(overrideReason || '').trim();
    qmfo.nilDeclaration.status = imposing ? 'CHARGES_IMPOSED' : 'DECLARED_EXEMPT';

    if (imposeCnsCharge) {
        const cnsAmt = round2((Number(qmfo.cnsSalesValue || 0) * Number(qmfo.cnsFeePercent ?? 0.5)) / 100);
        qmfo.cnsFeeAmount = cnsAmt;
        const cnsComp = (qmfo.components || []).find((c) => c.code === 'CNS_OPERATIONS');
        if (cnsComp) cnsComp.assessedAmount = cnsAmt;
    }
    if (imposeSourceNowCharge) {
        const snAmt = round2((Number(qmfo.sourceNowSalesValue || 0) * Number(qmfo.sourceNowFeePercent ?? 0.9)) / 100);
        qmfo.sourceNowFeeAmount = snAmt;
        const snComp = (qmfo.components || []).find((c) => c.code === 'SOURCENOW_OPERATIONS');
        if (snComp) snComp.assessedAmount = snAmt;
    }

    const arcAmt = qmfo.arcDetails?.applicable ? Number(qmfo.arcDetails.assessedAmount || 0) : 0;
    qmfo.subtotalAmount = round2(Number(qmfo.cnsFeeAmount || 0) + Number(qmfo.sourceNowFeeAmount || 0) + arcAmt);
    qmfo.taxAmount = round2((qmfo.subtotalAmount * Number(qmfo.taxRatePercent ?? 18)) / 100);
    qmfo.totalAmount = round2(qmfo.subtotalAmount + qmfo.taxAmount);
    qmfo.undisputedAmount = qmfo.totalAmount;

    pushAudit(qmfo, {
        action: 'NIL_QMF_REVIEWED',
        actorId: adminId,
        actorRole,
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { imposeCnsCharge, imposeSourceNowCharge, overrideReason },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * 4-Step EMI Workflow (Section 2):
 *   1. Vendor applies with Digital Term Sheet scroll + checkbox + MX-BA representative
 *   2. Accounts/Admin approves or rejects
 *   3. Vendor accepts approved EMI agreement + MX-BA representative
 *   4. First instalment / mandate activates EMI
 */
export const applyForEmiByVendor = async ({
    vendorId,
    userId,
    qmfoId,
    durationMonths = 3,
    termSheetScrolledToBottom,
    acceptTerms,
    representativeRecordId,
}) => {
    if (termSheetScrolledToBottom !== true) {
        throw new ApiError(400, 'Please scroll through the complete EMI term sheet before submitting.');
    }
    if (acceptTerms !== true) {
        throw new ApiError(400, 'You must agree to the EMI terms and conditions.');
    }
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.isMuted || ['PAID', 'CANCELLED', 'MUTED', 'SUPERSEDED'].includes(qmfo.status)) {
        throw new ApiError(400, `Cannot apply for EMI when QMFO status is ${qmfo.status}.`);
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canApplyEmi',
        action: 'EMI_APPLICATION_SUBMITTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    const n = Math.max(2, Math.min(12, Number(durationMonths || 3)));
    const total = round2(qmfo.totalAmount);
    const per = round2(total / n);
    const last = round2(total - per * (n - 1));
    const baseDate = qmfo.noticeWindowEndsAt && qmfo.noticeWindowEndsAt.getTime() > Date.now()
        ? qmfo.noticeWindowEndsAt
        : new Date();
    const schedule = Array.from({ length: n }, (_, idx) => {
        const dt = new Date(baseDate);
        dt.setMonth(dt.getMonth() + idx);
        return {
            instalmentNumber: idx + 1,
            amount: idx === n - 1 ? last : per,
            dueDate: dt,
            status: 'PENDING',
        };
    });

    qmfo.instalmentPlan = {
        optedIn: false,
        durationMonths: n,
        interestRatePercent: 0,
        additionalFees: 0,
        totalPayable: total,
        instalmentStatus: 'NONE',
        schedule,
        emiApplication: {
            status: 'APPLIED',
            durationMonths: n,
            termSheetScrolledToBottom: true,
            termSheetAcceptedAt: new Date(),
            appliedAt: new Date(),
            appliedByUserId: userId,
            appliedRepresentative: {
                recordId: rep.recordId,
                mxBaId: rep.mxBaId,
                fullName: rep.fullName,
                designation: rep.designation,
            },
        },
    };

    pushAudit(qmfo, {
        action: 'EMI_APPLICATION_SUBMITTED',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { durationMonths: n, totalPayable: total, representative: rep },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const reviewEmiApplicationByAdmin = async ({ adminId, actorRole, qmfoId, decision, reviewRemarks = '' }) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.instalmentPlan?.emiApplication?.status !== 'APPLIED') {
        throw new ApiError(400, 'No pending EMI application found on this QMFO.');
    }

    const dec = String(decision || '').toUpperCase();
    if (!['APPROVE', 'REJECT'].includes(dec)) {
        throw new ApiError(400, 'Decision must be APPROVE or REJECT.');
    }

    qmfo.instalmentPlan.emiApplication.status = dec === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    qmfo.instalmentPlan.emiApplication.reviewedBy = adminId;
    qmfo.instalmentPlan.emiApplication.reviewedByRole = actorRole;
    qmfo.instalmentPlan.emiApplication.reviewedAt = new Date();
    qmfo.instalmentPlan.emiApplication.reviewRemarks = String(reviewRemarks || '').trim();

    pushAudit(qmfo, {
        action: dec === 'APPROVE' ? 'EMI_APPLICATION_APPROVED' : 'EMI_APPLICATION_REJECTED',
        actorId: adminId,
        actorRole,
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { reviewRemarks },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const acceptApprovedEmiByVendor = async ({ vendorId, userId, qmfoId, representativeRecordId }) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.instalmentPlan?.emiApplication?.status !== 'APPROVED') {
        throw new ApiError(400, 'EMI agreement must be internally approved before vendor acceptance.');
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canAcceptEmiAgreement',
        action: 'EMI_AGREEMENT_ACCEPTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    const now = new Date();
    qmfo.instalmentPlan.optedIn = true;
    qmfo.instalmentPlan.acceptedAt = now;
    qmfo.instalmentPlan.acceptedByUserId = userId;
    qmfo.instalmentPlan.instalmentStatus = 'ACTIVE';
    qmfo.instalmentPlan.emiApplication.status = 'ACTIVE';
    qmfo.instalmentPlan.emiApplication.vendorAgreementAcceptedAt = now;
    qmfo.instalmentPlan.emiApplication.vendorAgreementRepresentative = {
        recordId: rep.recordId,
        mxBaId: rep.mxBaId,
        fullName: rep.fullName,
        designation: rep.designation,
    };

    pushAudit(qmfo, {
        action: 'EMI_AGREEMENT_ACCEPTED',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { representative: rep },
    });
    await qmfo.save();
    return qmfo.toObject();
};

/**
 * Bill Appeals, Counteroffers & Version Control (Sections 3 & 10):
 * Original QMFO stays ACTIVE until vendor accepts a counteroffer / revised bill.
 */
export const submitBillAppeal = async ({
    vendorId,
    userId,
    qmfoId,
    requestedReductionAmount,
    reason,
    representativeRecordId,
}) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    if (qmfo.isMuted || ['PAID', 'CANCELLED', 'MUTED', 'SUPERSEDED'].includes(qmfo.status)) {
        throw new ApiError(400, `Cannot appeal a QMFO with status ${qmfo.status}.`);
    }
    if (qmfo.noticeWindowEndsAt && Date.now() > qmfo.noticeWindowEndsAt.getTime()) {
        throw new ApiError(400, 'The seven-calendar-day appeal period has expired.');
    }

    const arcAmt = qmfo.arcDetails?.applicable ? Number(qmfo.arcDetails.assessedAmount || 0) : 0;
    const negotiableMax = round2(Math.max(0, qmfo.totalAmount - arcAmt));
    const reduction = round2(Number(requestedReductionAmount || 0));
    if (reduction <= 0 || reduction > negotiableMax) {
        throw new ApiError(400, `Requested reduction must be between ₹1 and ₹${negotiableMax.toLocaleString('en-IN')} (ARC is non-negotiable).`);
    }
    if (!String(reason || '').trim()) {
        throw new ApiError(400, 'Please explain the reason for requesting a reduction.');
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canRaiseDispute',
        action: 'QMFO_APPEAL_SUBMITTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    const proposedPayableAmount = round2(qmfo.totalAmount - reduction);
    qmfo.disputes.push({
        type: 'APPEAL',
        submittedByUserId: userId,
        submittedByRole: 'vendor',
        selectedPrincipalRecordId: rep.recordId,
        selectedPrincipalSnapshot: {
            mxBaId: rep.mxBaId,
            fullName: rep.fullName,
            designation: rep.designation,
            roleType: rep.roleType,
            email: rep.email,
        },
        principalNotifiedAt: new Date(),
        disputeScope: 'ENTIRE_BILL',
        disputedComponentCode: 'ALL',
        disputedAmount: reduction,
        requestedReductionAmount: reduction,
        proposedPayableAmount,
        grounds: String(reason).trim(),
        status: 'UNDER_REVIEW',
    });

    // Original Bill Protection: Original QMFO MUST remain ACTIVE (AWAITING_COLLECTION)
    pushAudit(qmfo, {
        action: 'BILL_APPEAL_SUBMITTED',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: {
            requestedReductionAmount: reduction,
            proposedPayableAmount,
            representative: rep,
            attributionMessage: rep.attributionMessage,
        },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const reviewBillAppealByAdmin = async ({
    adminId,
    actorRole,
    qmfoId,
    action, // 'ACCEPT_PROPOSAL' | 'COUNTEROFFER' | 'REJECT'
    counterofferAmount = null,
    decisionRationale = '',
}) => {
    const qmfo = await Qmfo.findById(qmfoId);
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');
    const appeal = qmfo.disputes[qmfo.disputes.length - 1];
    if (!appeal || appeal.status !== 'UNDER_REVIEW') {
        throw new ApiError(400, 'No appeal currently under review on this QMFO.');
    }

    const act = String(action || '').toUpperCase();
    const now = new Date();
    appeal.reviewerId = adminId;
    appeal.reviewerRole = actorRole;
    appeal.reviewedAt = now;
    appeal.decisionRationale = String(decisionRationale || '').trim();

    if (act === 'REJECT') {
        appeal.status = 'REJECTED';
        appeal.counterofferStatus = 'NONE';
    } else if (act === 'ACCEPT_PROPOSAL' || act === 'COUNTEROFFER') {
        const offered = act === 'ACCEPT_PROPOSAL' ? Number(appeal.proposedPayableAmount) : round2(Number(counterofferAmount));
        if (Number.isNaN(offered) || offered < 0) {
            throw new ApiError(400, 'Invalid counteroffer amount.');
        }
        appeal.status = 'PARTIALLY_ACCEPTED';
        appeal.counterofferAmount = offered;
        appeal.counterofferIssuedAt = now;
        appeal.counterofferIssuedBy = adminId;
        appeal.counterofferStatus = 'AWAITING_VENDOR';
    } else {
        throw new ApiError(400, 'Action must be ACCEPT_PROPOSAL, COUNTEROFFER, or REJECT.');
    }

    // Original QMFO remains ACTIVE until vendor accepts the counteroffer!
    pushAudit(qmfo, {
        action: `BILL_APPEAL_${act}`,
        actorId: adminId,
        actorRole,
        previousStatus: qmfo.status,
        newStatus: qmfo.status,
        details: { counterofferAmount: appeal.counterofferAmount, decisionRationale },
    });
    await qmfo.save();
    return qmfo.toObject();
};

export const respondToCounterofferByVendor = async ({
    vendorId,
    userId,
    qmfoId,
    accept,
    representativeRecordId,
}) => {
    const vendor = await Vendor.findById(vendorId).select('+kyc');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    const appeal = qmfo.disputes[qmfo.disputes.length - 1];
    if (!appeal || appeal.counterofferStatus !== 'AWAITING_VENDOR') {
        throw new ApiError(400, 'No counteroffer awaiting vendor response on this QMFO.');
    }

    const rep = await requireAuthorisedRepresentative({
        vendor,
        representativeRecordId,
        permissionKey: 'canAcceptCounteroffer',
        action: accept ? 'COUNTEROFFER_ACCEPTED' : 'COUNTEROFFER_REJECTED',
        transactionRef: qmfo.qmfoNumber,
        actualUserId: userId,
    });

    const now = new Date();
    appeal.counterofferRespondedAt = now;
    appeal.counterofferRepresentativeSnapshot = {
        recordId: rep.recordId,
        mxBaId: rep.mxBaId,
        fullName: rep.fullName,
        designation: rep.designation,
    };

    if (!accept) {
        appeal.counterofferStatus = 'REJECTED';
        pushAudit(qmfo, {
            action: 'COUNTEROFFER_REJECTED',
            actorId: userId,
            actorRole: 'vendor',
            previousStatus: qmfo.status,
            newStatus: qmfo.status,
            details: { representative: rep },
        });
        await qmfo.save();
        return { originalQmfo: qmfo.toObject(), revisedQmfo: null };
    }

    // Accepted: Create NEW Revised QMFO & Mute Original QMFO (Version Control)
    const revisedAmount = round2(appeal.counterofferAmount);
    const noticeDays = 7;
    const revisedQmfo = await Qmfo.create({
        qmfoNumber: generateQmfoNumber(),
        billingType: qmfo.billingType,
        vendorId: qmfo.vendorId,
        vendorLegalName: qmfo.vendorLegalName,
        vendorStoreName: qmfo.vendorStoreName,
        billingPeriod: qmfo.billingPeriod,
        billingDescription: `Revised QMFO (Appeal of ${qmfo.qmfoNumber})`,
        turnoverCategorySnapshot: qmfo.turnoverCategorySnapshot,
        components: qmfo.components,
        arcDetails: qmfo.arcDetails,
        totalEligibleSales: qmfo.totalEligibleSales,
        baseQmfSlabRatePercent: qmfo.baseQmfSlabRatePercent,
        baseQmfAmount: qmfo.baseQmfAmount,
        cnsSalesValue: qmfo.cnsSalesValue,
        cnsFeePercent: qmfo.cnsFeePercent,
        cnsFeeAmount: qmfo.cnsFeeAmount,
        sourceNowSalesValue: qmfo.sourceNowSalesValue,
        sourceNowFeePercent: qmfo.sourceNowFeePercent,
        sourceNowFeeAmount: qmfo.sourceNowFeeAmount,
        subtotalAmount: revisedAmount,
        taxRatePercent: 0,
        taxAmount: 0,
        originalTotalAmount: revisedAmount,
        totalAmount: revisedAmount,
        undisputedAmount: revisedAmount,
        generatedBy: qmfo.generatedBy,
        generatedByEmployeeId: qmfo.generatedByEmployeeId,
        generatedByDepartment: qmfo.generatedByDepartment,
        generatedAt: now,
        noticeWindowStartsAt: now,
        noticeWindowEndsAt: new Date(now.getTime() + noticeDays * 24 * 60 * 60 * 1000),
        instalmentAcceptanceDeadline: new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000),
        version: (qmfo.version || 1) + 1,
        originalQmfoId: qmfo.originalQmfoId || qmfo._id,
        parentQmfoId: qmfo._id,
        vendorAcceptedAt: now,
        vendorAcceptedByUserId: userId,
        vendorAcceptedRepresentative: {
            recordId: rep.recordId,
            mxBaId: rep.mxBaId,
            fullName: rep.fullName,
            designation: rep.designation,
        },
        status: 'AWAITING_COLLECTION',
        collectionStatus: 'PENDING',
        auditTrail: [
            {
                action: 'REVISED_QMFO_CREATED_FROM_APPEAL',
                actorId: userId,
                actorRole: 'vendor',
                newStatus: 'AWAITING_COLLECTION',
                details: { parentQmfoId: qmfo._id, revisedAmount, representative: rep },
                timestamp: now,
            },
        ],
    });

    appeal.counterofferStatus = 'ACCEPTED';
    appeal.status = 'ACCEPTED';
    const prevStatus = qmfo.status;
    qmfo.status = 'MUTED';
    qmfo.collectionStatus = 'CANCELLED';
    qmfo.isMuted = true;
    qmfo.mutedAt = now;
    qmfo.mutedReason = `Superseded by ${revisedQmfo.qmfoNumber} upon vendor counteroffer acceptance`;
    qmfo.revisedQmfoId = revisedQmfo._id;

    pushAudit(qmfo, {
        action: 'QMFO_MUTED_BY_ACCEPTED_COUNTEROFFER',
        actorId: userId,
        actorRole: 'vendor',
        previousStatus: prevStatus,
        newStatus: 'MUTED',
        details: { revisedQmfoId: revisedQmfo._id, revisedQmfoNumber: revisedQmfo.qmfoNumber, representative: rep },
    });
    await qmfo.save();

    return { originalQmfo: qmfo.toObject(), revisedQmfo: revisedQmfo.toObject() };
};

/**
 * Payment Management & Reconciliation (1-to-1 liability linking, Section 8).
 */
export const recordQmfPayment = async ({
    vendorId,
    userId,
    qmfoId,
    instalmentNumber = null,
    amount,
    paymentMethod = 'ENACH',
    providerRef = '',
    status = 'PAID',
    failureReason = '',
    representativeRecordId = null,
}) => {
    const qmfo = await Qmfo.findOne({ _id: qmfoId, vendorId });
    if (!qmfo) throw new ApiError(404, 'QMFO not found.');

    let rep = null;
    if (representativeRecordId) {
        const vendor = await Vendor.findById(vendorId).select('+kyc');
        rep = await requireAuthorisedRepresentative({
            vendor,
            representativeRecordId,
            permissionKey: 'canAuthorisePayment',
            action: 'PAYMENT_AUTHORISED',
            transactionRef: qmfo.qmfoNumber,
            actualUserId: userId,
        });
    }

    const liabilityType = instalmentNumber ? 'EMI_INSTALMENT' : 'QMFO';
    const payment = await QmfPayment.create({
        paymentRef: generatePaymentRef(),
        vendorId,
        qmfoId,
        liabilityType,
        instalmentNumber: instalmentNumber || null,
        amount: round2(amount),
        status,
        paymentMethod,
        providerRef,
        receiptNumber: status === 'PAID' ? `RCPT-${Date.now()}` : '',
        failureReason,
        actualUserId: userId,
        authorisedRepresentative: rep
            ? { recordId: rep.recordId, mxBaId: rep.mxBaId, fullName: rep.fullName, designation: rep.designation }
            : undefined,
        paidAt: status === 'PAID' ? new Date() : null,
    });

    return payment.toObject();
};

export const listQmfPayments = async ({ vendorId = null, qmfoId = null, status = '' } = {}) => {
    const filter = {};
    if (vendorId) filter.vendorId = vendorId;
    if (qmfoId) filter.qmfoId = qmfoId;
    if (status) filter.status = status;
    return QmfPayment.find(filter)
        .populate('vendorId', 'storeName businessName')
        .populate('qmfoId', 'qmfoNumber billingPeriod totalAmount')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
};

export const reconcileQmfPayment = async ({ paymentId, adminId }) => {
    const payment = await QmfPayment.findById(paymentId);
    if (!payment) throw new ApiError(404, 'Payment record not found.');
    payment.status = 'RECONCILED';
    payment.reconciledAt = new Date();
    payment.reconciledBy = adminId;
    await payment.save();
    return payment.toObject();
};

export const createArcCarryForwardEntry = async ({
    vendorId,
    originalFinancialYear,
    missedQuarter,
    carriedForwardSalesAmount,
    weightingPercent = 50,
    adminId,
    notes = '',
}) => {
    const sales = round2(Number(carriedForwardSalesAmount || 0));
    const weight = Number(weightingPercent ?? 50);
    const weightedSalesAmount = round2((sales * weight) / 100);

    const entry = await ArcCarryForwardLedger.create({
        vendorId,
        originalFinancialYear: String(originalFinancialYear).trim(),
        missedQuarter: String(missedQuarter).trim(),
        carriedForwardSalesAmount: sales,
        weightingPercent: weight,
        weightedSalesAmount,
        recordedBy: adminId,
        notes: String(notes || '').trim(),
    });
    return entry.toObject();
};

export const listArcCarryForwardLedger = async ({ vendorId = null } = {}) => {
    const filter = vendorId ? { vendorId } : {};
    return ArcCarryForwardLedger.find(filter)
        .populate('vendorId', 'storeName businessName')
        .sort({ createdAt: -1 })
        .lean();
};
