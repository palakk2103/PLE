import mongoose from 'mongoose';

const vendorAuthorisationAuditSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vendor',
            required: true,
            index: true,
        },
        actingUserId: { type: mongoose.Schema.Types.ObjectId, default: null },
        actingRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            default: null,
        },
        actingRole: { type: String, default: 'vendor' },
        targetRecordId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'VendorDirectorRecord',
            default: null,
        },
        action: {
            type: String,
            required: true,
            index: true,
        },
        outcome: {
            type: String,
            enum: ['SUCCESS', 'BLOCKED', 'FAILED'],
            default: 'SUCCESS',
        },
        details: { type: mongoose.Schema.Types.Mixed, default: {} },
        evidence: { type: mongoose.Schema.Types.Mixed, default: {} },
        ipAddress: { type: String, default: '' },
    },
    { timestamps: true }
);

vendorAuthorisationAuditSchema.index({ vendorId: 1, createdAt: -1 });

const VendorAuthorisationAudit =
    mongoose.models.VendorAuthorisationAudit ||
    mongoose.model('VendorAuthorisationAudit', vendorAuthorisationAuditSchema);
export default VendorAuthorisationAudit;
