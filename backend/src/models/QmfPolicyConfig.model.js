import mongoose from 'mongoose';

const qmfComponentConfigSchema = new mongoose.Schema(
    {
        code: {
            type: String,
            required: true,
            enum: [
                'BASE_QMF',
                'PLATFORM_OPERATIONS',
                'LISTING_OPERATIONS',
                'B2C_OPERATIONS',
                'B2B_OPERATIONS',
                'SOURCENOW_OPERATIONS',
                'CNS_OPERATIONS',
                'REFURBISHED_OPERATIONS',
            ],
        },
        label: { type: String, required: true, trim: true },
        scopeDescription: { type: String, default: '' },
        standardRatePercent: { type: Number, default: null, min: 0, max: 100 },
        highVolumeRatePercent: { type: Number, default: null, min: 0, max: 100 },
        salesOrActivityBase: { type: String, default: 'PENDING_APPROVAL' },
        refundsCancellationsTreatment: { type: String, default: 'PENDING_APPROVAL' },
        allowMultipleComponents: { type: Boolean, default: false },
        doubleCountingRule: { type: String, default: 'No double-counting unless expressly defined in approved rate card.' },
        isActive: { type: Boolean, default: true },
    },
    { _id: false }
);

const qmfPolicyConfigSchema = new mongoose.Schema(
    {
        configKey: { type: String, required: true, unique: true, default: 'ACTIVE_POLICY' },
        version: { type: Number, default: 1 },
        isFinalApproved: { type: Boolean, default: false },
        enforceEnachSellingGate: { type: Boolean, default: true },
        allowSelfSlabReliefApproval: { type: Boolean, default: false },
        taxRatePercent: { type: Number, default: 18, min: 0, max: 100 },
        cnsFeePercent: { type: Number, default: 0.5, min: 0, max: 100 },
        sourceNowFeePercent: { type: Number, default: 0.9, min: 0, max: 100 },
        nilQmfThresholdInr: { type: Number, default: 10500, min: 0 },
        emiDurationsMonths: { type: [Number], default: [3, 6] },
        baseQmfSlabs: {
            type: [
                {
                    minSalesInr: { type: Number, required: true, min: 0 },
                    maxSalesInr: { type: Number, default: null },
                    ratePercent: { type: Number, required: true, min: 0, max: 100 },
                    label: { type: String, default: '' },
                },
            ],
            default: [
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
            ],
        },
        turnoverThresholdMonthlyInr: { type: Number, default: 50000000 }, // Rs. 5 crore
        components: { type: [qmfComponentConfigSchema], default: [] },
        arcConfig: {
            applicableToCategory: { type: String, default: 'HIGH_VOLUME' },
            exemptCategory: { type: String, default: 'STANDARD' },
            arcRatePercent: { type: Number, default: null, min: 0, max: 100 },
            turnoverBasis: {
                type: String,
                enum: ['PENDING_APPROVAL', 'ALL_CHANNEL', 'PLE_ONLY'],
                default: 'PENDING_APPROVAL',
            },
            assessmentPeriod: { type: String, default: 'PENDING_APPROVAL' },
            quarterlyCollectionMethod: { type: String, default: 'PENDING_APPROVAL' },
            costAreas: {
                type: [String],
                default: [
                    'Support ticket handling',
                    'Additional support operations',
                    'Account administration',
                    'Operational assistance',
                    'Dispute management',
                    'Other qualifying miscellaneous operations',
                ],
            },
        },
        disputeWindowConfig: {
            noticePeriodDays: { type: Number, default: 7, min: 1 },
            dayCountType: {
                type: String,
                enum: ['PENDING_APPROVAL', 'CALENDAR_DAYS', 'WORKING_DAYS'],
                default: 'CALENDAR_DAYS',
            },
            cutoffTimezone: { type: String, default: 'Asia/Kolkata' },
        },
        instalmentConfig: {
            enabled: { type: Boolean, default: true },
            instalmentCount: { type: Number, default: 3, min: 2, max: 12 },
            interestRatePercent: { type: Number, default: 0, min: 0, max: 0 }, // Zero-interest commitment
            additionalFeePercent: { type: Number, default: 0, min: 0, max: 0 }, // No hidden fees
            eligibilityRule: { type: String, default: 'PENDING_APPROVAL' },
            firstInstalmentTiming: { type: String, default: 'PENDING_APPROVAL' },
            failedInstalmentHandling: { type: String, default: 'PENDING_APPROVAL' },
        },
        enachRetryConfig: {
            maxRetries: { type: Number, default: null },
            retryIntervalDays: { type: Number, default: null },
            failureHandlingNotes: { type: String, default: 'PENDING_APPROVAL' },
        },
        // Configurable minimum active-director count per business constitution
        minActiveDirectorsByConstitution: {
            type: Map,
            of: Number,
            default: {
                'Proprietorship': 1,
                'One Person Company (OPC)': 1,
                'Partnership': 2,
                'LLP': 2,
                'Private Limited': 2,
                'Public Limited': 3,
                'Hindu Undivided Family (HUF)': 1,
                'Other': 1,
            },
        },
        // Tracks Section 15 items still requiring client sign-off
        pendingApprovals: {
            type: [
                {
                    itemKey: String,
                    label: String,
                    status: { type: String, enum: ['PENDING', 'APPROVED'], default: 'PENDING' },
                    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
                    approvedAt: { type: Date, default: null },
                    notes: { type: String, default: '' },
                },
            ],
            default: [],
        },
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    },
    { timestamps: true }
);

const QmfPolicyConfig =
    mongoose.models.QmfPolicyConfig || mongoose.model('QmfPolicyConfig', qmfPolicyConfigSchema);
export default QmfPolicyConfig;
