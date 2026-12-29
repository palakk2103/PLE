import mongoose from 'mongoose';

const vendorDirectorRecordSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vendor',
            required: true,
            index: true,
        },
        mxBaId: { type: String, trim: true, uppercase: true, unique: true, sparse: true, index: true },
        fullName: { type: String, required: true, trim: true, maxlength: 150 },
        designation: { type: String, required: true, trim: true, maxlength: 100 },
        roleType: {
            type: String,
            enum: ['DIRECTOR', 'PARTNER', 'DESIGNATED_PARTNER', 'PROPRIETOR', 'PROMOTER', 'FINANCIAL_AUTHORISED_PERSON', 'AUTHORISED_REPRESENTATIVE'],
            default: 'DIRECTOR',
        },
        email: { type: String, required: true, lowercase: true, trim: true, index: true },
        phone: { type: String, trim: true, default: '' },
        din: { type: String, trim: true, uppercase: true, default: '' }, // DIN or DPIN for Companies/LLPs
        profitSharingRatio: { type: Number, min: 0, max: 100, default: null }, // For Partnership Firms (total 100%)
        status: {
            type: String,
            enum: ['PENDING_OTP', 'PENDING_VERIFICATION', 'ACTIVE', 'SUSPENDED', 'REVOKED', 'SUPERSEDED', 'FORMER'],
            default: 'PENDING_OTP',
            index: true,
        },
        source: {
            type: String,
            enum: ['REGISTRATION', 'POST_REGISTRATION_LINKED', 'REPLACEMENT'],
            required: true,
        },
        // Linking chain (Sections 9 & 10)
        initiatedByRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            default: null,
        },
        initiatedByUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
        replacesRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            default: null,
        },
        replacedByRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            default: null,
        },
        replacementReason: { type: String, trim: true, default: '' },
        effectiveDate: { type: Date, default: null },
        deactivatedAt: { type: Date, default: null },
        deactivatedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        suspendedAt: { type: Date, default: null },
        suspendedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        suspensionReason: { type: String, trim: true, default: '' },
        revokedAt: { type: Date, default: null },
        revokedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        revocationReason: { type: String, trim: true, default: '' },

        // Email OTP verification (Section 9)
        otpHash: { type: String, select: false },
        otpExpiresAt: { type: Date, select: false },
        otpAttempts: { type: Number, default: 0, select: false },
        emailVerifiedAt: { type: Date, default: null },

        // Corporate verification & documents
        corporateVerificationStatus: {
            type: String,
            enum: ['PENDING', 'VERIFIED', 'REJECTED'],
            default: 'PENDING',
        },
        supportingDocuments: [
            {
                label: { type: String, trim: true },
                url: { type: String },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],

        // Granular permissions (Section 13 & Board of Authorisation)
        permissions: {
            canAddDirector: { type: Boolean, default: false },
            canReplaceDirector: { type: Boolean, default: false },
            canRaiseDispute: { type: Boolean, default: true },
            canApproveInternalChanges: { type: Boolean, default: false },
            canViewHistoricalRecords: { type: Boolean, default: true },
            canAcceptQmfo: { type: Boolean, default: true },
            canApplyEmi: { type: Boolean, default: true },
            canAcceptEmiAgreement: { type: Boolean, default: true },
            canAcceptCounteroffer: { type: Boolean, default: true },
            canManageEnach: { type: Boolean, default: true },
            canAuthorisePayment: { type: Boolean, default: true },
        },
    },
    { timestamps: true }
);

vendorDirectorRecordSchema.index({ vendorId: 1, status: 1 });
vendorDirectorRecordSchema.index({ vendorId: 1, email: 1 });

const VendorDirectorRecord =
    mongoose.models.VendorDirectorRecord || mongoose.model('VendorDirectorRecord', vendorDirectorRecordSchema);
export default VendorDirectorRecord;
