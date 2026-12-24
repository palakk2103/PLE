import mongoose from 'mongoose';

const qmfoComponentSchema = new mongoose.Schema(
    {
        code: {
            type: String,
            required: true,
            enum: [
                'PLATFORM_OPERATIONS',
                'LISTING_OPERATIONS',
                'B2C_OPERATIONS',
                'B2B_OPERATIONS',
                'SOURCENOW_OPERATIONS',
                'CNS_OPERATIONS',
            ],
        },
        label: { type: String, required: true, trim: true },
        salesOrActivityBase: { type: String, default: '' },
        baseAmount: { type: Number, default: 0, min: 0 },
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
        disputedComponentCode: { type: String, default: 'ALL' },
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
        originalTotalAmount: { type: Number, required: true, min: 0 },
        totalAmount: { type: Number, required: true, min: 0 },
        generatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', required: true },
        generatedAt: { type: Date, default: null },
        noticeWindowStartsAt: { type: Date, default: null },
        noticeWindowEndsAt: { type: Date, default: null },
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
            schedule: { type: [qmfoInstalmentItemSchema], default: [] },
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
