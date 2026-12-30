import mongoose from 'mongoose';

const registryAuditLogSchema = new mongoose.Schema(
    {
        entityType: {
            type: String,
            enum: ['BAS_APPLICATION', 'CAS_APPLICATION', 'BRAND_REGISTRY', 'CATEGORY_REGISTRY', 'LOA_DOCUMENT'],
            required: true,
            index: true,
        },
        entityId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
        action: { type: String, required: true },
        actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
        actorRole: { type: String, default: 'vendor' },
        previousValue: { type: mongoose.Schema.Types.Mixed, default: null },
        newValue: { type: mongoose.Schema.Types.Mixed, default: null },
        remarks: { type: String, default: '' },
    },
    { timestamps: true }
);

export default mongoose.model('RegistryAuditLog', registryAuditLogSchema);
