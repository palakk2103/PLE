import mongoose from 'mongoose';

const childSkuSchema = new mongoose.Schema(
    {
        skuCode: { type: String, required: true, unique: true, index: true },
        catalogueProductId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'CatalogueProduct',
            required: true,
            index: true,
        },
        title: { type: String, trim: true, default: '' },
        variantAttributes: [
            {
                _id: false,
                name: { type: String, required: true, trim: true },
                value: { type: String, required: true, trim: true },
            },
        ],
        gtin: { type: String, trim: true, default: '' },
        images: [{ type: String }],
        packageConfig: { type: String, trim: true, default: '' },
        specs: [{ key: String, label: String, value: mongoose.Schema.Types.Mixed, unit: String }],
        status: { type: String, enum: ['DRAFT', 'ACTIVE', 'REJECTED'], default: 'ACTIVE', index: true },
        createdByVendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null },
    },
    { timestamps: true }
);

export default mongoose.model('ChildSku', childSkuSchema);
