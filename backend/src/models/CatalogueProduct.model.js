import mongoose from 'mongoose';

const catalogueProductSchema = new mongoose.Schema(
    {
        catalogueCode: { type: String, required: true, unique: true, index: true },
        name: { type: String, required: true, trim: true, index: true },
        brandId: { type: mongoose.Schema.Types.ObjectId, ref: 'Brand', required: true, index: true },
        categoryId: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
        manufacturer: { type: String, trim: true, default: '' },
        modelNumber: { type: String, trim: true, default: '', index: true },
        mpn: { type: String, trim: true, default: '', index: true },
        gtin: { type: String, trim: true, default: '', index: true },
        description: { type: String, default: '' },
        shortDescription: { type: String, default: '' },
        keyFeatures: [{ type: String, trim: true }],
        countryOfOrigin: { type: String, trim: true, default: 'India' },
        packageContents: { type: String, default: '' },
        numberOfItems: { type: Number, default: 1, min: 1 },
        itemPackageQuantity: { type: Number, default: 1, min: 1 },
        condition: { type: String, enum: ['new', 'refurbished', 'used'], default: 'new' },
        specs: [{ key: String, label: String, value: mongoose.Schema.Types.Mixed, unit: String }],
        images: [{ type: String }],
        videos: [{ type: String }],
        productDocuments: [
            {
                docId: { type: String, required: true },
                docType: {
                    type: String,
                    enum: ['DATASHEET', 'MANUAL', 'WARRANTY', 'COMPLIANCE_CERT', 'OTHER'],
                    default: 'OTHER',
                },
                label: { type: String, trim: true },
                url: { type: String, required: true },
                uploadedAt: { type: Date, default: Date.now },
            },
        ],
        approvalStatus: {
            type: String,
            enum: ['DRAFT', 'PENDING_VERIFICATION', 'APPROVED', 'REJECTED'],
            default: 'PENDING_VERIFICATION',
            index: true,
        },
        suspectedDuplicateOf: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogueProduct', default: null },
        createdByVendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
        approvedByAdminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        approvedAt: { type: Date, default: null },
        rejectionReason: { type: String, default: '' },
    },
    { timestamps: true }
);

catalogueProductSchema.index({ name: 'text', manufacturer: 'text', modelNumber: 'text', mpn: 'text', gtin: 'text' });

export default mongoose.model('CatalogueProduct', catalogueProductSchema);
