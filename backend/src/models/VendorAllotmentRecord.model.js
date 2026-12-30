import mongoose from 'mongoose';

const loaDocumentSchema = new mongoose.Schema(
    {
        documentId: { type: String, required: true },
        docType: {
            type: String,
            enum: ['BRAND_AUTHORISATION', 'MANUFACTURER_LETTER', 'DISTRIBUTOR_LETTER', 'SUPPORTING_DOC'],
            default: 'BRAND_AUTHORISATION',
        },
        label: { type: String, trim: true, default: '' },
        fileUrl: { type: String, required: true },
        uploadedAt: { type: Date, default: Date.now },
        expiryDate: { type: Date, default: null },
        verificationStatus: {
            type: String,
            enum: ['PENDING_VERIFICATION', 'VERIFIED', 'REJECTED', 'EXPIRED', 'ADDITIONAL_INFO_REQUIRED'],
            default: 'PENDING_VERIFICATION',
        },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
        remarks: { type: String, default: '' },
    },
    { _id: true }
);

const vendorAllotmentRecordSchema = new mongoose.Schema(
    {
        allotmentType: {
            type: String,
            enum: ['BAS_BRAND', 'CAS_CATEGORY'],
            required: true,
            index: true,
        },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        brandId: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', default: null, index: true },
        categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: null, index: true },
        requestedBrandName: { type: String, trim: true, default: '' },
        loaRequired: { type: Boolean, default: true },
        loaDocuments: [loaDocumentSchema],
        status: {
            type: String,
            enum: ['PENDING', 'APPROVED', 'REJECTED', 'ADDITIONAL_INFO_REQUIRED', 'EXPIRED'],
            default: 'PENDING',
            index: true,
        },
        adminDecisionNotes: { type: String, default: '' },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

vendorAllotmentRecordSchema.index({ vendorId: 1, allotmentType: 1, brandId: 1, categoryId: 1 });

export default mongoose.model('VendorAllotmentRecord', vendorAllotmentRecordSchema);
