import mongoose from 'mongoose';

const vendorEnachMandateSchema = new mongoose.Schema(
    {
        vendorId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'Vendor',
            required: true,
            unique: true,
            index: true,
        },
        provider: { type: String, default: 'CONFIGURED_PROVIDER', trim: true },
        mandateReference: { type: String, trim: true, default: '', index: true },
        providerCustomerId: { type: String, trim: true, default: '' },
        providerTokenId: { type: String, trim: true, default: '' },
        bankName: { type: String, trim: true, default: '' },
        accountNumberLast4: { type: String, trim: true, default: '' },
        ifscCode: { type: String, trim: true, uppercase: true, default: '' },
        verifiedBankAccountId: { type: mongoose.Schema.Types.ObjectId, default: null },
        maxAmountLimitInr: { type: Number, default: 2500000, min: 0 },
        status: {
            type: String,
            enum: ['NOT_STARTED', 'PENDING', 'ACTIVE', 'REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'],
            default: 'NOT_STARTED',
            index: true,
        },
        registeredAt: { type: Date, default: null },
        activatedAt: { type: Date, default: null },
        expiresAt: { type: Date, default: null },
        mandateNoticeIssuedAt: { type: Date, default: null },
        mandateNoticeExpiresAt: { type: Date, default: null },
        failureReason: { type: String, default: '' },
        statusHistory: [
            {
                status: { type: String, required: true },
                reason: { type: String, default: '' },
                changedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
                changedAt: { type: Date, default: Date.now },
            },
        ],
    },
    { timestamps: true }
);

const VendorEnachMandate =
    mongoose.models.VendorEnachMandate || mongoose.model('VendorEnachMandate', vendorEnachMandateSchema);
export default VendorEnachMandate;
