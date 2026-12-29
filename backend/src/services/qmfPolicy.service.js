import QmfPolicyConfig from '../models/QmfPolicyConfig.model.js';
import Vendor from '../models/Vendor.model.js';
import Order from '../models/Order.model.js';
import VendorAuthorisationAudit from '../models/VendorAuthorisationAudit.model.js';
import ApiError from '../utils/ApiError.js';

const DEFAULT_COMPONENTS = [
    {
        code: 'PLATFORM_OPERATIONS',
        label: 'Platform Operations',
        scopeDescription: 'General platform operational services allocated to the vendor under the applicable rate card.',
    },
    {
        code: 'LISTING_OPERATIONS',
        label: 'Listing Operations',
        scopeDescription: 'Listing-related operational services and catalogue/listing activity.',
    },
    {
        code: 'B2C_OPERATIONS',
        label: 'B2C Operations',
        scopeDescription: 'Applicable B2C sales and related operational activity.',
    },
    {
        code: 'B2B_OPERATIONS',
        label: 'B2B Operations',
        scopeDescription: 'Applicable B2B sales and related operational activity.',
    },
    {
        code: 'SOURCENOW_OPERATIONS',
        label: 'SourceNow Operations',
        scopeDescription: 'SourceNow activity, including sourcing requests, RFQs, Multi-RFQs and related ticket handling.',
    },
    {
        code: 'CNS_OPERATIONS',
        label: 'CNS Operations',
        scopeDescription: 'Negotiation activity conducted through PLE built-in Chat Negotiation System.',
    },
    {
        code: 'REFURBISHED_OPERATIONS',
        label: 'Refurbished Items Sales',
        scopeDescription: 'Applicable sales generated from refurbished items.',
    },
];

const DEFAULT_PENDING_APPROVALS = [
    { itemKey: 'qmf_rate_cards', label: 'QMF rate cards (component % per turnover category)' },
    { itemKey: 'calculation_bases', label: 'Calculation bases & no-double-counting rules' },
    { itemKey: 'turnover_measurement', label: 'Turnover measurement period & verification method' },
    { itemKey: 'arc_rate_and_basis', label: 'ARC rate, all-channel vs PLE-only basis & collection timing' },
    { itemKey: 'seven_day_period', label: 'Seven-day period (calendar vs working days & timezone cutoff)' },
    { itemKey: 'returns_and_adjustments', label: 'Treatment of cancellations, returns, refunds & credit notes' },
    { itemKey: 'dispute_outcomes', label: 'Dispute reviewers, escalation levels & SLA timelines' },
    { itemKey: 'collection_failures', label: 'e-NACH retry rules, failure notices & reconciliation steps' },
    { itemKey: 'director_evidence', label: 'Corporate records required for director appointment & replacement' },
    { itemKey: 'director_minimums', label: 'Constitution-specific minimum active-director safeguards' },
    { itemKey: 'instalment_facility', label: 'Instalment eligibility, due dates & failed-instalment handling' },
];

export const DEFAULT_BASE_QMF_SLABS = [
    { minSalesInr: 0, maxSalesInr: 10000, ratePercent: 0, label: '₹0 – ₹10,000 (Exempt)' },
    { minSalesInr: 10001, maxSalesInr: 50000, ratePercent: 1.0, label: '₹10,001 – ₹50,000' },
    { minSalesInr: 50001, maxSalesInr: 100000, ratePercent: 1.5, label: '₹50,001 – ₹1,00,000' },
    { minSalesInr: 100001, maxSalesInr: 500000, ratePercent: 2.0, label: '₹1,00,001 – ₹5,00,000' },
    { minSalesInr: 500001, maxSalesInr: 1000000, ratePercent: 2.5, label: '₹5,00,001 – ₹10,00,000' },
    { minSalesInr: 1000001, maxSalesInr: 2000000, ratePercent: 3.0, label: '₹10,00,001 – ₹20,00,000' },
    { minSalesInr: 2000001, maxSalesInr: 4000000, ratePercent: 3.5, label: '₹20,00,001 – ₹40,00,000' },
    { minSalesInr: 4000001, maxSalesInr: 7500000, ratePercent: 4.0, label: '₹40,00,001 – ₹75,00,000' },
    { minSalesInr: 7500001, maxSalesInr: 10000000, ratePercent: 4.5, label: '₹75,00,001 – ₹1,00,00,000' },
    { minSalesInr: 10000001, maxSalesInr: null, ratePercent: 5.5, label: 'Above ₹1,00,00,000' },
];

export const resolveBaseQmfSlab = (totalEligibleSales, slabs = DEFAULT_BASE_QMF_SLABS) => {
    const sales = Math.max(0, Number(totalEligibleSales || 0));
    const list = Array.isArray(slabs) && slabs.length > 0 ? slabs : DEFAULT_BASE_QMF_SLABS;
    for (const s of list) {
        const min = Number(s.minSalesInr || 0);
        const max = s.maxSalesInr === null || s.maxSalesInr === undefined ? Infinity : Number(s.maxSalesInr);
        if (sales >= min && sales <= max) {
            return { ratePercent: Number(s.ratePercent || 0), label: s.label || `${min} – ${max}` };
        }
    }
    const last = list[list.length - 1];
    return { ratePercent: Number(last?.ratePercent || 0), label: last?.label || 'Top Slab' };
};

export const getOrCreateActivePolicy = async () => {
    let config = await QmfPolicyConfig.findOne({ configKey: 'ACTIVE_POLICY' });
    if (!config) {
        config = await QmfPolicyConfig.create({
            configKey: 'ACTIVE_POLICY',
            components: DEFAULT_COMPONENTS,
            baseQmfSlabs: DEFAULT_BASE_QMF_SLABS,
            cnsFeePercent: 0.5,
            sourceNowFeePercent: 0.9,
            pendingApprovals: DEFAULT_PENDING_APPROVALS,
        });
    }
    return config;
};

export const updateActivePolicy = async (adminId, updates = {}) => {
    const config = await getOrCreateActivePolicy();

    if (Array.isArray(updates.components)) {
        config.components = updates.components;
    }
    if (updates.arcConfig && typeof updates.arcConfig === 'object') {
        config.arcConfig = { ...config.arcConfig.toObject(), ...updates.arcConfig };
    }
    if (updates.disputeWindowConfig && typeof updates.disputeWindowConfig === 'object') {
        config.disputeWindowConfig = { ...config.disputeWindowConfig.toObject(), ...updates.disputeWindowConfig };
    }
    if (updates.instalmentConfig && typeof updates.instalmentConfig === 'object') {
        // Zero-interest & zero-hidden-fee commitment (Section 14)
        if (
            Number(updates.instalmentConfig.interestRatePercent || 0) > 0 ||
            Number(updates.instalmentConfig.additionalFeePercent || 0) > 0
        ) {
            throw new ApiError(400, 'Instalment facility must remain zero-interest with no hidden fees.');
        }
        config.instalmentConfig = {
            ...config.instalmentConfig.toObject(),
            ...updates.instalmentConfig,
            interestRatePercent: 0,
            additionalFeePercent: 0,
        };
    }
    if (updates.enachRetryConfig && typeof updates.enachRetryConfig === 'object') {
        config.enachRetryConfig = { ...config.enachRetryConfig.toObject(), ...updates.enachRetryConfig };
    }
    if (updates.minActiveDirectorsByConstitution && typeof updates.minActiveDirectorsByConstitution === 'object') {
        for (const [k, v] of Object.entries(updates.minActiveDirectorsByConstitution)) {
            const count = Number(v);
            if (!Number.isInteger(count) || count < 1) {
                throw new ApiError(400, `Minimum active directors for ${k} must be an integer >= 1.`);
            }
            config.minActiveDirectorsByConstitution.set(k, count);
        }
    }
    if (Array.isArray(updates.pendingApprovals)) {
        config.pendingApprovals = updates.pendingApprovals.map((item) => ({
            ...item,
            ...(item.status === 'APPROVED' && !item.approvedAt
                ? { approvedBy: adminId, approvedAt: new Date() }
                : {}),
        }));
    }
    if (typeof updates.isFinalApproved === 'boolean') {
        config.isFinalApproved = updates.isFinalApproved;
    }
    if (typeof updates.enforceEnachSellingGate === 'boolean') {
        config.enforceEnachSellingGate = updates.enforceEnachSellingGate;
    }
    if (typeof updates.allowSelfSlabReliefApproval === 'boolean') {
        config.allowSelfSlabReliefApproval = updates.allowSelfSlabReliefApproval;
    }
    if (updates.taxRatePercent !== undefined) {
        const t = Number(updates.taxRatePercent);
        if (Number.isNaN(t) || t < 0 || t > 100) {
            throw new ApiError(400, 'taxRatePercent must be between 0 and 100.');
        }
        config.taxRatePercent = t;
    }
    if (updates.cnsFeePercent !== undefined) {
        const c = Number(updates.cnsFeePercent);
        if (Number.isNaN(c) || c < 0 || c > 100) {
            throw new ApiError(400, 'cnsFeePercent must be between 0 and 100.');
        }
        config.cnsFeePercent = c;
    }
    if (updates.sourceNowFeePercent !== undefined) {
        const s = Number(updates.sourceNowFeePercent);
        if (Number.isNaN(s) || s < 0 || s > 100) {
            throw new ApiError(400, 'sourceNowFeePercent must be between 0 and 100.');
        }
        config.sourceNowFeePercent = s;
    }
    if (Array.isArray(updates.baseQmfSlabs) && updates.baseQmfSlabs.length > 0) {
        config.baseQmfSlabs = updates.baseQmfSlabs.map((s) => ({
            minSalesInr: Math.max(0, Number(s.minSalesInr || 0)),
            maxSalesInr: s.maxSalesInr === null || s.maxSalesInr === '' || s.maxSalesInr === undefined ? null : Number(s.maxSalesInr),
            ratePercent: Math.max(0, Math.min(100, Number(s.ratePercent || 0))),
            label: String(s.label || '').trim(),
        }));
    }

    config.version = (config.version || 1) + 1;
    config.updatedBy = adminId;
    await config.save();
    return config;
};

export const classifyTurnoverBand = (band) => {
    if (band === 'BELOW_5_CR') {
        return {
            declaredMonthlyTurnoverBand: 'BELOW_5_CR',
            category: 'STANDARD',
            arcApplicable: false,
        };
    }
    if (band === '5_CR_AND_ABOVE') {
        return {
            declaredMonthlyTurnoverBand: '5_CR_AND_ABOVE',
            category: 'HIGH_VOLUME',
            arcApplicable: true,
        };
    }
    throw new ApiError(400, 'Turnover band must be BELOW_5_CR or 5_CR_AND_ABOVE.');
};

export const getMinActiveDirectorsForVendor = async (businessType) => {
    const config = await getOrCreateActivePolicy();
    const map = config.minActiveDirectorsByConstitution;
    const val = map?.get ? map.get(businessType) : map?.[businessType];
    return Number(val) > 0 ? Number(val) : 1;
};

/**
 * Automatic Monthly Vendor Turnover Classification Review (Section 3).
 * Reviews monthly sales reports and performs upward or downward reclassification
 * with full audit history.
 */
export const runMonthlyTurnoverClassificationReview = async ({ vendorId = null, overrideMonthlySalesInr = null } = {}) => {
    const config = await getOrCreateActivePolicy();
    const threshold = Number(config.turnoverThresholdMonthlyInr || 50000000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const vendorFilter = vendorId ? { _id: vendorId } : { status: 'approved', isDeleted: { $ne: true } };
    const vendors = await Vendor.find(vendorFilter);

    const results = [];
    for (const vendor of vendors) {
        let monthlySales = 0;
        if (overrideMonthlySalesInr !== null && overrideMonthlySalesInr !== undefined) {
            monthlySales = Number(overrideMonthlySalesInr);
        } else {
            const agg = await Order.aggregate([
                {
                    $match: {
                        vendorId: vendor._id,
                        createdAt: { $gte: thirtyDaysAgo },
                        status: { $nin: ['cancelled', 'returned', 'refunded'] },
                    },
                },
                { $group: { _id: null, total: { $sum: '$total' } } },
            ]);
            monthlySales = Number(agg[0]?.total || 0);
        }

        const nextBand = monthlySales >= threshold ? '5_CR_AND_ABOVE' : 'BELOW_5_CR';
        const classified = classifyTurnoverBand(nextBand);
        const prevCategory = vendor.turnoverClassification?.category || null;
        const prevBand = vendor.turnoverClassification?.declaredMonthlyTurnoverBand || null;

        if (prevCategory !== classified.category) {
            vendor.turnoverClassification = {
                ...(vendor.turnoverClassification?.toObject?.() || vendor.turnoverClassification || {}),
                ...classified,
                verificationStatus: 'VERIFIED',
                verifiedAt: new Date(),
            };
            vendor.turnoverClassification.history = vendor.turnoverClassification.history || [];
            vendor.turnoverClassification.history.push({
                previousCategory: prevCategory,
                newCategory: classified.category,
                previousBand: prevBand,
                newBand: nextBand,
                reason: `Automatic monthly review (30-day sales: ₹${monthlySales.toLocaleString('en-IN')})`,
                changedAt: new Date(),
            });
            await vendor.save();

            await VendorAuthorisationAudit.create({
                vendorId: vendor._id,
                actingRole: 'system',
                action: 'MONTHLY_TURNOVER_REVIEW',
                details: {
                    previousCategory: prevCategory,
                    newCategory: classified.category,
                    monthlySales,
                    threshold,
                },
            });
        }

        results.push({
            vendorId: vendor._id,
            previousCategory: prevCategory,
            newCategory: classified.category,
            monthlySales,
            reclassified: prevCategory !== classified.category,
        });
    }

    return results;
};
