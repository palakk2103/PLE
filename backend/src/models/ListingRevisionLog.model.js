import mongoose from 'mongoose';

const listingRevisionLogSchema = new mongoose.Schema(
    {
        revisionNumber: { type: Number, required: true, default: 1 },
        entityType: {
            type: String,
            enum: ['CATALOGUE', 'CHILD_SKU', 'SELLER_OFFER', 'DOCUMENT', 'ALLOTMENT'],
            required: true,
            index: true,
        },
        entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', default: null, index: true },
        previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
        newValue: { type: mongoose.Schema.Types.Mixed, default: null },
        modifiedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
        modifiedByRole: { type: String, default: 'vendor' },
        reason: { type: String, default: '' },
        approvalStatus: {
            type: String,
            enum: ['NOT_REQUIRED', 'PENDING', 'APPROVED', 'REJECTED', 'CHANGES_REQUESTED'],
            default: 'NOT_REQUIRED',
        },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

export default mongoose.model('ListingRevisionLog', listingRevisionLogSchema);
