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
            enum: [
                'INITIAL_REGISTRY_SEEDED',
                'ADD_LINKED_DIRECTOR_INITIATED',
                'DIRECTOR_OTP_VERIFIED',
                'DIRECTOR_OTP_FAILED',
                'REPLACE_DIRECTOR_INITIATED',
                'REPLACE_DIRECTOR_COMPLETED',
                'DIRECTOR_DEACTIVATED',
                'DIRECTOR_PERMISSIONS_UPDATED',
                'TURNOVER_DECLARED',
                'TURNOVER_VERIFIED_OR_RECLASSIFIED',
                'VENDOR_RATES_UPDATED',
                'MONTHLY_TURNOVER_REVIEW',
                'SELLING_RESTRICTION_UPDATED',
            ],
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
