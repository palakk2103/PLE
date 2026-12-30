import mongoose from 'mongoose';

const basCasApplicationSchema = new mongoose.Schema(
    {
        applicationNumber: { type: String, required: true, unique: true, index: true },
        applicationType: { type: String, enum: ['BAS', 'CAS'], required: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },

        // BAS Fields
        brandName: { type: String, trim: true, default: '' },
        normalisedBrandName: { type: String, trim: true, default: '', index: true },
        countryOfOrigin: { type: String, trim: true, default: '' },
        loaRequiredByApplicant: { type: Boolean, default: true },
        loaRequiredByAdmin: { type: Boolean, default: null },
        loaDocuments: [
            {
                documentId: { type: String, required: true },
                fileUrl: { type: String, required: true },
                label: { type: String, default: 'LOA Document' },
                uploadedAt: { type: Date, default: Date.now },
                verificationStatus: {
                    type: String,
                    enum: ['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'EXPIRED', 'ADDITIONAL_INFO_REQUIRED'],
                    default: 'PENDING_VERIFICATION',
                },
                remarks: { type: String, default: '' },
                reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
                reviewedAt: { type: Date, default: null },
            },
        ],

        // CAS Fields
        categoryName: { type: String, trim: true, default: '' },
        normalisedCategoryName: { type: String, trim: true, default: '', index: true },
        isSubcategory: { type: Boolean, default: false },
        parentCategoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
        gstApplicable: { type: Boolean, default: true },
        sameNameDifferentParentFlag: { type: Boolean, default: false },

        // Common Status Engine (8 statuses)
        status: {
            type: String,
            enum: [
                'DRAFT',
                'SUBMITTED',
                'UNDER_REVIEW',
                'ADDITIONAL_INFO_REQUIRED',
                'PENDING_LOA',
                'APPROVED',
                'REJECTED',
                'WITHDRAWN',
            ],
            default: 'DRAFT',
            index: true,
        },
        submittedAt: { type: Date, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
        adminRemarks: { type: String, default: '' },

        // Linked Central Registry Entry after approval
        approvedBrandId: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', default: null },
        approvedCategoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null },
        approvedSharedUrl: { type: String, default: '' },
    },
    { timestamps: true }
);

export default mongoose.model('BasCasApplication', basCasApplicationSchema);
