import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const vendorSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, unique: true, lowercase: true, index: true },
        password: { type: String, required: true, select: false },
        changePasswordOtp: { type: String, select: false },
        changePasswordOtpExpiry: { type: Date, select: false },
        pendingNewPassword: { type: String, select: false },
        phone: { type: String },
        // The mobile number proven by SMS. It counts as verified only while it still equals `phone`.
        verifiedPhone: { type: String },
        phoneOtp: { type: mongoose.Schema.Types.Mixed, select: false },
        storeName: { type: String, required: true },
        storeLogo: { type: String },
        storeDescription: { type: String },
        // Public storefront appearance (what customers see on the seller page)
        storeProfile: {
            tagline: { type: String, default: '', maxlength: 100 },
            about: { type: String, default: '', maxlength: 1500 },
            bannerUrl: { type: String, default: '' },
            businessHours: { type: String, default: '', maxlength: 100 },
            theme: {
                primaryColor: { type: String, default: '#7B0A0A' },
                accentColor: { type: String, default: '#F59E0B' },
            },
        },
        status: {
            type: String,
            enum: ['pending', 'approved', 'suspended', 'rejected', 'deleted'],
            default: 'pending',
            index: true,
        },
        applicationStatus: {
            type: String,
            enum: [
                'Draft',
                'Email Verification Pending',
                'Submitted',
                'Under Review',
                'Verification Pending',
                'Resubmission Required',
                'Approved',
                'Rejected',
                'Suspended',
            ],
            default: 'Email Verification Pending',
            index: true,
        },
        deletionStatus: {
            type: String,
            enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'],
            default: 'NONE',
            index: true
        },
        isDeleted: { type: Boolean, default: false, index: true },
        isActive: { type: Boolean, default: true, index: true },
        deletedAt: { type: Date, default: null },
        suspensionReason: { type: String },
        isFlagged: { type: Boolean, default: false, index: true },
        flagReason: { type: String, default: null },
        flaggedAt: { type: Date, default: null },
        strikeCount: { type: Number, default: 0 },
        chatMutedUntil: { type: Date, default: null },
        chatRestrictionReason: { type: String, default: null },
        flagHistory: [{
            reason: { type: String },
            flaggedAt: { type: Date, default: Date.now },
            unflaggedAt: { type: Date },
            unflaggedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
            action: { type: String, enum: ['AUTO_FLAG', 'MANUAL_FLAG', 'MANUAL_UNFLAG', 'APPEAL_REJECTED'], default: 'AUTO_FLAG' }
        }],
        unflagAppeal: {
            status: { type: String, enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'], default: 'NONE', index: true },
            reason: { type: String, default: null },
            requestedAt: { type: Date, default: null },
            reviewedAt: { type: Date, default: null },
            reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            adminRemarks: { type: String, default: null }
        },
        rejectionAppeal: {
            status: { type: String, enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'], default: 'NONE', index: true },
            reason: { type: String, default: null },
            requestedAt: { type: Date, default: null },
            reviewedAt: { type: Date, default: null },
            reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            adminRemarks: { type: String, default: null }
        },
        commissionRate: { type: Number, default: 10, min: 0, max: 100 },
        isVerified: { type: Boolean, default: false },
        rating: { type: Number, default: 0 },
        reviewCount: { type: Number, default: 0 },
        totalSales: { type: Number, default: 0 },
        totalEarnings: { type: Number, default: 0 },
        shippingEnabled: { type: Boolean, default: true },
        freeShippingThreshold: { type: Number, default: 100, min: 0 },
        defaultShippingRate: { type: Number, default: 5, min: 0 },
        shippingMethods: {
            type: [{ type: String, enum: ['standard', 'express', 'overnight'] }],
            default: ['standard'],
        },
        handlingTime: { type: Number, default: 1, min: 0 },
        processingTime: { type: Number, default: 1, min: 0 },
        address: {
            street: String,
            street2: String,
            city: String,
            state: String,
            zipCode: String,
            country: String,
        },
        // Shiprocket pickup location registered for the current store address
        courierPickupName: { type: String },
        bankDetails: {
            accountName: { type: String, default: '' },
            accountNumber: { type: String, default: '' },
            bankName: { type: String, default: '' },
            ifscCode: { type: String, default: '' },
            upiId: { type: String, default: '' },
            branchName: { type: String, default: '' },
            accountType: { type: String, default: '' },
            bankProofType: { type: String, enum: ['', 'bank_statement', 'cancelled_cheque'], default: '' },
            bankProofUrl: { type: String, default: '' },
            bankProofName: { type: String, default: '' },
            bankProofUploadedAt: { type: Date },
        },
        // Several payout accounts per vendor; exactly one is preferred and receives payouts.
        // `bankDetails` above is kept as a mirror of the preferred account for older code.
        bankAccounts: {
            type: [
                new mongoose.Schema(
                    {
                        label: { type: String, trim: true, default: '', maxlength: 60 },
                        accountName: { type: String, trim: true, default: '' },
                        accountNumber: { type: String, trim: true, default: '' },
                        bankName: { type: String, trim: true, default: '' },
                        ifscCode: { type: String, trim: true, uppercase: true, default: '' },
                        upiId: { type: String, trim: true, default: '' },
                        branchName: { type: String, trim: true, default: '' },
                        accountType: { type: String, trim: true, default: '' },
                        proofType: { type: String, enum: ['', 'bank_statement', 'cancelled_cheque'], default: '' },
                        proofUrl: { type: String, default: '' },
                        proofName: { type: String, default: '' },
                        proofUploadedAt: { type: Date },
                        isPreferred: { type: Boolean, default: false },
                        verificationStatus: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
                        verificationRemark: { type: String, default: '' },
                        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
                        verifiedAt: { type: Date, default: null },
                        // When money could last have been redirected here: created, payout details
                        // edited, or made preferred. (Being demoted does not count.)
                        changedAt: { type: Date, default: Date.now },
                    },
                    { timestamps: true }
                ),
            ],
            default: [],
        },
        // Bumped on every payout-account change; lets simultaneous edits detect each other
        bankAccountsRev: { type: Number, default: 0 },
        documents: {
            gst: String,
            pan: String,
            aadhar: String,
            businessLicense: String,
        },
        categoryGstRates: [{
            categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
            gstRate: { type: Number, min: 0, max: 100 }
        }],
        defaultGstRate: { type: Number, min: 0, max: 100, default: 18 },
        b2bSettings: {
            autoResponse: { type: Boolean, default: false },
            autoResponseMessage: { type: String, default: "Thank you for submitting a Request For Quotation. We will review your product requirement list and submit a custom wholesale quotation shortly." },
            defaultPaymentTerms: { type: String, default: "Net 30 days" },
            defaultShippingTerms: { type: String, default: "FOB Origin" },
            minimumOrderValue: { type: Number, default: 50000 },
            defaultQuoteValidity: { type: Number, default: 15 },
            notifyOnNewEnquiry: { type: Boolean, default: true },
            notifyOnQuoteResponse: { type: Boolean, default: true },
            notifyOnEnquiryExpiring: { type: Boolean, default: true },
        },
        otp: { type: String, select: false },
        otpExpiry: { type: Date, select: false },
        resetOtp: { type: String, select: false },
        resetOtpExpiry: { type: Date, select: false },
        resetOtpVerified: { type: Boolean, default: false, select: false },
        twoFactorEnabled: { type: Boolean, default: false },
        twoFactorOtp: { type: String, select: false },
        twoFactorOtpExpiry: { type: Date, select: false },
        twoFactorAttempts: { type: Number, default: 0, select: false },
        loginAttempts: { type: Number, default: 0, select: false },
        lockUntil: { type: Date, default: null, select: false },
        refreshTokenHash: { type: String, select: false },
        refreshTokenExpiresAt: { type: Date, select: false },
        joinDate: { type: Date, default: Date.now },
        // FCM Tokens
        fcmTokens: {
            type: [String],
            default: []
        },
        fcmTokenMobile: {
            type: [String],
            default: []
        },
        // Business Verification & Type Management fields
        businessType: {
            type: String,
            enum: ['Home Business', 'Small Business', 'MSME', 'Startup', 'Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)', 'Other'],
            default: 'Other'
        },
        gstRegistered: { type: Boolean, default: false },
        defaultGstRate: { type: Number, default: 18, min: 0, max: 100 },
        // true once the vendor applies a store-wide GST rate, false after they reset it
        defaultGstRateSet: { type: Boolean },
        categoryGstRates: [
            {
                categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category' },
                gstRate: { type: Number, min: 0, max: 100 }
            }
        ],
        businessName: { type: String },
        tradeName: { type: String },
        gstNumber: { type: String },
        panNumber: { type: String },
        gstCertificate: { type: String },
        msmeCertificate: { type: String },
        ownerName: { type: String },
        businessAddress: { type: String },
        city: { type: String },
        state: { type: String },
        pincode: { type: String },
        identityProof: { type: String },
        verificationStatus: {
            type: String,
            enum: ['Pending', 'Approved', 'Rejected', 'Unsubmitted'],
            default: 'Pending'
        },
        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
        verifiedAt: { type: Date },
        verificationRemark: { type: String },
        registrationProofName: { type: String },
        registrationProofUrl: { type: String },
        registrationProofUploadedAt: { type: Date },
        registrationProofCreatedBy: { type: String },
        businessLetterUrl: { type: String },
        businessLetterName: { type: String },
        businessLetterUploadedAt: { type: Date },
        partnershipAgreementUrl: { type: String },
        partnershipAgreementName: { type: String },
        partnershipAgreementUploadedAt: { type: Date },
        // Registration KYC (PAN card, company documents, premises, representatives, declarations).
        // Holds other people's PANs and ID proofs, so it is only loaded where asked for with '+kyc'.
        // Shape: services/vendorKyc.service.js
        kyc: { type: mongoose.Schema.Types.Mixed, select: false },
        // Admin's review of each application document, and the files the vendor has replaced.
        // Shape: services/vendorDocumentReview.service.js
        kycReview: { type: mongoose.Schema.Types.Mixed, select: false },
        // The applicant's signed PLE Vendor Agreement: { file, method, version, signer, signedAt, ip }
        vendorAgreement: { type: mongoose.Schema.Types.Mixed, select: false },
        // One-time code for signing it online
        agreementOtp: { type: mongoose.Schema.Types.Mixed, select: false },
        // Quoted to the vendor for this application, e.g. PLE-VR-2026-1A2B3C4D5E
        applicationRef: { type: String },
        // Set when a pending application is rejected; the KYC retention period counts from here
        applicationRejectedAt: { type: Date, default: null },
        kycDocumentsDeletedAt: { type: Date, default: null },
        // Files whose references are already cleared and that still have to be removed from storage
        kycFilesToDelete: { type: [String], default: undefined, select: false },

        // B2B Selling Authorization & Application Fields
        b2bSellingStatus: {
            type: String,
            enum: ['not_applied', 'pending', 'approved', 'rejected'],
            default: 'not_applied',
            index: true
        },
        b2bSellingGstStatus: {
            type: String,
            enum: ['gst_registered', 'non_gst'],
            default: 'non_gst'
        },
        b2bSellingGstNumber: { type: String },
        b2bSellingGstCertificate: { type: String },
        b2bSellingLegalName: { type: String },
        b2bSellingTradeName: { type: String },
        b2bSellingPan: { type: String },
        b2bSellingAddress: { type: String },
        b2bSellingCity: { type: String },
        b2bSellingState: { type: String },
        b2bSellingPincode: { type: String },
        b2bSellingDeclaration: { type: String },
        b2bSellingAppliedAt: { type: Date },
        b2bSellingApprovedAt: { type: Date },
        b2bSellingRejectedAt: { type: Date },
        b2bSellingRejectionReason: { type: String },
        b2bSellingApprovedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },

        // QMF & ARC Turnover Classification (Section 3)
        turnoverClassification: {
            declaredMonthlyTurnoverBand: {
                type: String,
                enum: ['BELOW_5_CR', '5_CR_AND_ABOVE', null],
                default: null,
            },
            category: {
                type: String,
                enum: ['STANDARD', 'HIGH_VOLUME', null],
                default: null,
            },
            arcApplicable: { type: Boolean, default: false },
            declaredAt: { type: Date, default: null },
            verificationStatus: {
                type: String,
                enum: ['UNVERIFIED', 'UNDER_REVIEW', 'VERIFIED'],
                default: 'UNVERIFIED',
            },
            verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            verifiedAt: { type: Date, default: null },
            supportingReports: [
                {
                    title: { type: String, trim: true },
                    url: { type: String },
                    period: { type: String, trim: true },
                    uploadedAt: { type: Date, default: Date.now },
                },
            ],
            history: [
                {
                    previousCategory: { type: String },
                    newCategory: { type: String },
                    previousBand: { type: String },
                    newBand: { type: String },
                    reason: { type: String },
                    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
                    changedAt: { type: Date, default: Date.now },
                },
            ],
        },

        // e-NACH Mandate Status (Section 5)
        enachMandateStatus: {
            type: String,
            enum: ['NOT_STARTED', 'PENDING', 'ACTIVE', 'REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'],
            default: 'NOT_STARTED',
            index: true,
        },
        enachMandateId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorEnachMandate',
            default: null,
        },

        // Vendor-specific QMF 7-Component Percentages & Audit History
        qmfRateConfig: {
            platformPercent: { type: Number, default: 0, min: 0, max: 100 },
            listingPercent: { type: Number, default: 0, min: 0, max: 100 },
            b2cPercent: { type: Number, default: 0, min: 0, max: 100 },
            b2bPercent: { type: Number, default: 0, min: 0, max: 100 },
            sourceNowPercent: { type: Number, default: 0, min: 0, max: 100 },
            cnsPercent: { type: Number, default: 0, min: 0, max: 100 },
            refurbishedPercent: { type: Number, default: 0, min: 0, max: 100 },
            effectiveFrom: { type: Date, default: null },
            updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            rateHistory: [
                {
                    rates: { type: mongoose.Schema.Types.Mixed },
                    effectiveFrom: { type: Date },
                    reason: { type: String, default: '' },
                    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
                    changedAt: { type: Date, default: Date.now },
                },
            ],
        },

        // Vendor-specific Annual Running Cost (ARC) Configuration
        arcRateConfig: {
            arcPercent: { type: Number, default: 0, min: 0, max: 100 },
            salesBasis: { type: String, enum: ['PLE_ONLY', 'ALL_CHANNEL'], default: 'PLE_ONLY' },
            effectiveFrom: { type: Date, default: null },
            lastCollectedAt: { type: Date, default: null },
            updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            rateHistory: [
                {
                    arcPercent: { type: Number },
                    salesBasis: { type: String },
                    effectiveFrom: { type: Date },
                    reason: { type: String, default: '' },
                    changedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
                    changedAt: { type: Date, default: Date.now },
                },
            ],
        },

        // Selling Restriction State (15-day mandate, 4-day non-acceptance, 2-day missed instalment)
        sellingRestricted: { type: Boolean, default: false, index: true },
        sellingRestrictionReason: { type: String, default: '' },
        sellingRestrictedAt: { type: Date, default: null },
        flaggedForAdminReview: { type: Boolean, default: false, index: true },
        sellingRestrictionHistory: [
            {
                restricted: { type: Boolean },
                reason: { type: String },
                source: { type: String },
                changedAt: { type: Date, default: Date.now },
            },
        ],
    },
    { timestamps: true }
);

vendorSchema.pre('save', async function (next) {
    if (!this.isModified('password')) return next();
    this.password = await bcrypt.hash(this.password, 12);
    next();
});

vendorSchema.methods.comparePassword = async function (candidatePassword) {
    return bcrypt.compare(candidatePassword, this.password);
};

const Vendor = mongoose.models.Vendor || mongoose.model('Vendor', vendorSchema);
export { Vendor };
export default Vendor;
