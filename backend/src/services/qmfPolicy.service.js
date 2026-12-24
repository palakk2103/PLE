import QmfPolicyConfig from '../models/QmfPolicyConfig.model.js';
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

export const getOrCreateActivePolicy = async () => {
    let config = await QmfPolicyConfig.findOne({ configKey: 'ACTIVE_POLICY' });
    if (!config) {
        config = await QmfPolicyConfig.create({
            configKey: 'ACTIVE_POLICY',
            components: DEFAULT_COMPONENTS,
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
