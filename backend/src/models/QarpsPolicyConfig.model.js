import mongoose from 'mongoose';

const qarpsPolicyConfigSchema = new mongoose.Schema(
    {
        isActive: { type: Boolean, default: true, index: true },
        version: { type: Number, default: 1 },
        // Section 47 configurable business rules (confirmed by PLE)
        returnWindowDays: { type: Number, default: 7 },
        returnWindowStartsNextDay: { type: Boolean, default: false }, // Day 1 = delivery date
        dailyDisputeChargeInr: { type: Number, default: 10 },
        freeDisputeDays: { type: Number, default: 30 }, // First 30 days fee-free; Day 31+ = ₹10/day
        dailyBillingStartsNextDay: { type: Boolean, default: false },
        allowUnpaidPartyParticipation: { type: Boolean, default: true },
        requirePaymentForPleDirectedClosure: { type: Boolean, default: false }, // PLE Binding closure allowed with unpaid fees
        sellerPostReturnObjectionDays: { type: Number, default: 2 },
        autoAcceptOnMissedObjection: { type: Boolean, default: true },
        sellerInitialResponseDays: { type: Number, default: 2 },
        autoDeemAcceptOnMissedSellerResponse: { type: Boolean, default: true },
        timezone: { type: String, default: 'Asia/Kolkata' },
        // Threshold rules from Spec
        bulkCrateMinCrates: { type: Number, default: 5 }, // strictly > 5
        bulkCrateMinItems: { type: Number, default: 210 }, // strictly > 210
        slowSlotAfterDays: { type: Number, default: 30 }, // Day 31+
        replacementCrateThresholdPercent: { type: Number, default: 75 }, // strictly > 75%
        duplicateStickerCrateThreshold: { type: Number, default: 5 }, // strictly > 5 items
        mismatchedIdCrateThreshold: { type: Number, default: 4 }, // >= 4 items
        updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
    },
    { timestamps: true }
);

export default mongoose.model('QarpsPolicyConfig', qarpsPolicyConfigSchema);
