import mongoose from 'mongoose';

const arcCarryForwardLedgerSchema = new mongoose.Schema(
    {
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        originalFinancialYear: { type: String, required: true, trim: true },
        missedQuarter: { type: String, required: true, trim: true },
        carriedForwardSalesAmount: { type: Number, required: true, min: 0 },
        weightingPercent: { type: Number, default: 50, min: 0, max: 100 },
        weightedSalesAmount: { type: Number, required: true, min: 0 },
        status: {
            type: String,
            enum: ['OPEN', 'UTILISED'],
            default: 'OPEN',
            index: true,
        },
        utilisedFinancialYear: { type: String, default: '', trim: true },
        utilisedQmfoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Qmfo', default: null },
        utilisedAt: { type: Date, default: null },
        recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        notes: { type: String, default: '', trim: true },
    },
    { timestamps: true }
);

arcCarryForwardLedgerSchema.index({ vendorId: 1, originalFinancialYear: 1, missedQuarter: 1 }, { unique: true });

const ArcCarryForwardLedger =
    mongoose.models.ArcCarryForwardLedger ||
    mongoose.model('ArcCarryForwardLedger', arcCarryForwardLedgerSchema);
export default ArcCarryForwardLedger;
