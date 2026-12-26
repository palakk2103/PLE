import mongoose from 'mongoose';

const qmfoComponentSchema = new mongoose.Schema(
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
        salesOrActivityBase: { type: String, default: '' },
        grossSalesAmount: { type: Number, default: 0, min: 0 },
        refundsAdjustmentsAmount: { type: Number, default: 0, min: 0 },
        baseAmount: { type: Number, default: 0, min: 0 }, // Net sales base after refunds/returns/cancellations
        ratePercent: { type: Number, default: 0, min: 0, max: 100 },
        assessedAmount: { type: Number, required: true, min: 0 },
        notes: { type: String, default: '' },
    },
    { _id: false }
);

const qmfoDisputeSchema = new mongoose.Schema(
    {
        type: { type: String, enum: ['DISPUTE', 'APPEAL'], required: true },
        submittedByUserId: { type: mongoose.Schema.Types.ObjectId, required: true },
        submittedByRole: { type: String, default: 'vendor' },
        selectedPrincipalRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            required: true,
        },
        selectedPrincipalSnapshot: {
            fullName: { type: String, required: true },
            designation: { type: String, required: true },
            roleType: { type: String, required: true },
            email: { type: String, required: true },
        },
        principalNotifiedAt: { type: Date, default: null },
        disputeScope: {
            type: String,
            enum: ['ENTIRE_BILL', 'COMPONENT', 'TRANSACTION_OR_CALCULATION'],
            default: 'ENTIRE_BILL',
        },
        disputedComponentCode: { type: String, default: 'ALL' },
        disputedTransactionRef: { type: String, default: '', trim: true },
        disputedAmount: { type: Number, required: true, min: 0 },
        grounds: { type: String, required: true, trim: true },
        explanation: { type: String, default: '', trim: true },
        supportingDocuments: [
            {
                label: { type: String, trim: true },
                url: { type: String },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],
        status: {
            type: String,
            enum: ['UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED', 'ACCEPTED', 'PARTIALLY_ACCEPTED', 'REJECTED'],
            default: 'UNDER_REVIEW',
        },
        reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewerRole: { type: String, default: '' },
        reviewedAt: { type: Date, default: null },
        decisionRationale: { type: String, default: '' },
        adjustedTotalAmount: { type: Number, default: null, min: 0 },
        submittedAt: { type: Date, default: Date.now },
    },
    { timestamps: true }
);

const qmfoInstalmentItemSchema = new mongoose.Schema(
    {
        instalmentNumber: { type: Number, required: true, min: 1, max: 3 },
        amount: { type: Number, required: true, min: 0 },
        dueDate: { type: Date, required: true },
        status: {
            type: String,
            enum: ['PENDING', 'PROCESSING', 'PAID', 'FAILED', 'ON_HOLD'],
            default: 'PENDING',
        },
        paidAt: { type: Date, default: null },
        paymentTransactionRef: { type: String, default: '' },
        failureReason: { type: String, default: '' },
    },
    { _id: false }
);

const qmfoSchema = new mongoose.Schema(
    {
        qmfoNumber: { type: String, required: true, unique: true, index: true },
        billingType: {
            type: String,
            enum: ['QMF_QUARTERLY', 'ARC_ANNUAL'],
            default: 'QMF_QUARTERLY',
            index: true,
        },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        vendorLegalName: { type: String, required: true, trim: true },
        vendorStoreName: { type: String, required: true, trim: true },
        billingPeriod: { type: String, required: true, trim: true },
        billingDescription: { type: String, default: '', trim: true },
        turnoverCategorySnapshot: {
            type: String,
            enum: ['STANDARD', 'HIGH_VOLUME', 'UNCLASSIFIED'],
            default: 'UNCLASSIFIED',
        },
        components: { type: [qmfoComponentSchema], default: [] },
        arcDetails: {
            applicable: { type: Boolean, default: false },
            annualCumulativeTurnover: { type: Number, default: 0, min: 0 },
            arcRatePercent: { type: Number, default: 0, min: 0, max: 100 },
            assessedAmount: { type: Number, default: 0, min: 0 },
            costAreas: { type: [String], default: [] },
        },
        totalEligibleSales: { type: Number, default: 0, min: 0 },
        baseQmfSlabRatePercent: { type: Number, default: 0, min: 0, max: 100 },
        baseQmfAmount: { type: Number, default: 0, min: 0 },
        cnsSalesValue: { type: Number, default: 0, min: 0 },
        cnsFeePercent: { type: Number, default: 0.5, min: 0, max: 100 },
        cnsFeeAmount: { type: Number, default: 0, min: 0 },
        sourceNowSalesValue: { type: Number, default: 0, min: 0 },
        sourceNowFeePercent: { type: Number, default: 0.9, min: 0, max: 100 },
        sourceNowFeeAmount: { type: Number, default: 0, min: 0 },
        previousAdjustmentsAmount: { type: Number, default: 0 },
        slabRelief: {
            status: {
                type: String,
                enum: ['NONE', 'PENDING_RELIEF_APPROVAL', 'RELIEF_APPROVED', 'RELIEF_REJECTED'],
                default: 'NONE',
            },
            originalBaseQmfAmount: { type: Number, default: 0, min: 0 },
            reliefSlabSalesLimit: { type: Number, default: null, min: 0 },
            reliefSlabPercent: { type: Number, default: null, min: 0, max: 100 },
            reliefBaseAmount: { type: Number, default: null, min: 0 },
            additionalReliefAmount: { type: Number, default: null, min: 0 },
            revisedBaseQmfAmount: { type: Number, default: null, min: 0 },
            differenceAmount: { type: Number, default: 0 },
            reliefReason: { type: String, default: '', trim: true },
            supportingReferenceUrl: { type: String, default: '', trim: true },
            supportingReferenceLabel: { type: String, default: '', trim: true },
            submittedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            submittedByRole: { type: String, default: '' },
            submittedAt: { type: Date, default: null },
            reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            reviewedByRole: { type: String, default: '' },
            reviewedAt: { type: Date, default: null },
            reviewRemarks: { type: String, default: '', trim: true },
            history: [
                {
                    action: { type: String, required: true },
                    actorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
                    actorRole: { type: String, default: '' },
                    status: { type: String, default: '' },
                    details: { type: mongoose.Schema.Types.Mixed, default: {} },
                    timestamp: { type: Date, default: Date.now },
                },
            ],
        },
        subtotalAmount: { type: Number, default: 0, min: 0 },
        taxRatePercent: { type: Number, default: 18, min: 0, max: 100 },
        taxAmount: { type: Number, default: 0, min: 0 },
        originalTotalAmount: { type: Number, required: true, min: 0 },
        totalAmount: { type: Number, required: true, min: 0 },
        effectiveConsolidatedPercent: { type: Number, default: 0, min: 0 },
        disputedAmount: { type: Number, default: 0, min: 0 },
        undisputedAmount: { type: Number, default: 0, min: 0 },
        generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
        generatedAt: { type: Date, default: null },
        noticeWindowStartsAt: { type: Date, default: null },
        noticeWindowEndsAt: { type: Date, default: null },
        instalmentAcceptanceDeadline: { type: Date, default: null },
        collectionAttempts: [
            {
                attemptNumber: { type: Number },
                attemptedAt: { type: Date, default: Date.now },
                amount: { type: Number },
                status: { type: String, enum: ['SUCCESS', 'FAILED'] },
                paymentTransactionRef: { type: String, default: '' },
                failureReason: { type: String, default: '' },
            },
        ],
        status: {
            type: String,
            enum: [
                'DRAFT',
                'GENERATED',
                'AWAITING_COLLECTION',
                'DISPUTED_UNDER_REVIEW',
                'ADDITIONAL_INFO_REQUIRED',
                'RESOLVED_ACCEPTED',
                'RESOLVED_PARTIALLY_ACCEPTED',
                'RESOLVED_REJECTED',
                'PROCESSING',
                'PAID',
                'FAILED',
                'CANCELLED',
            ],
            default: 'DRAFT',
            index: true,
        },
        collectionStatus: {
            type: String,
            enum: ['PENDING', 'HOLD', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED'],
            default: 'PENDING',
        },
        paymentTransactionRef: { type: String, default: '' },
        reconciledAt: { type: Date, default: null },
        invoiceReceiptNumber: { type: String, default: '' },
        cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        cancelledAt: { type: Date, default: null },
        cancellationReason: { type: String, default: '' },
        disputes: { type: [qmfoDisputeSchema], default: [] },
        instalmentPlan: {
            optedIn: { type: Boolean, default: false },
            acceptedAt: { type: Date, default: null },
            acceptedByUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
            interestRatePercent: { type: Number, default: 0 },
            additionalFees: { type: Number, default: 0 },
            totalPayable: { type: Number, default: 0 },
            instalmentStatus: {
                type: String,
                enum: [
                    'NONE',
                    'ACTIVE',
                    'INSTALMENT_1_PAID',
                    'INSTALMENT_2_PAID',
                    'INSTALMENT_3_PAID',
                    'PARTIALLY_PAID',
                    'INSTALMENT_FAILED',
                    'COMPLETED',
                    'ON_HOLD',
                ],
                default: 'NONE',
            },
            isOnHold: { type: Boolean, default: false },
            schedule: {
                type: [
                    new mongoose.Schema(
                        {
                            instalmentNumber: { type: Number, required: true, min: 1, max: 3 },
                            amount: { type: Number, required: true, min: 0 },
                            dueDate: { type: Date, required: true },
                            status: {
                                type: String,
                                enum: ['PENDING', 'PROCESSING', 'PAID', 'FAILED', 'ON_HOLD'],
                                default: 'PENDING',
                            },
                            paidAt: { type: Date, default: null },
                            paymentTransactionRef: { type: String, default: '' },
                            failureReason: { type: String, default: '' },
                            failedAt: { type: Date, default: null },
                            resolutionDeadline: { type: Date, default: null },
                        },
                        { _id: false }
                    ),
                ],
                default: [],
            },
        },
        auditTrail: [
            {
                action: { type: String, required: true },
                actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
                actorRole: { type: String, default: 'system' },
                previousStatus: { type: String, default: '' },
                newStatus: { type: String, default: '' },
                details: { type: mongoose.Schema.Types.Mixed, default: {} },
                timestamp: { type: Date, default: Date.now },
            },
        ],
    },
    { timestamps: true }
);

qmfoSchema.index({ vendorId: 1, billingPeriod: 1 });
qmfoSchema.index({ status: 1, noticeWindowEndsAt: 1 });

const Qmfo = mongoose.models.Qmfo || mongoose.model('Qmfo', qmfoSchema);
export default Qmfo;
