import mongoose from 'mongoose';

export const VENDOR_PAYOUT_STATUSES = [
  'RETURN_WINDOW_ACTIVE',
  'ELIGIBILITY_COMPLETED',
  'AWAITING_PAYOUT',
  'PAYOUT_PROCESSING',
  'PAID',
  'PARTIALLY_PAID',
  'ON_HOLD',
  'PAYOUT_FAILED',
  'REFUND_ADJUSTED',
];

const payoutItemSchema = new mongoose.Schema(
  {
    orderItemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
    productName: { type: String, default: '' },
    quantity: { type: Number, default: 1 },
    grossAmount: { type: Number, default: 0 },
    refundedAmount: { type: Number, default: 0 },
    disputedHoldAmount: { type: Number, default: 0 },
    payableAmount: { type: Number, default: 0 },
    itemStatus: {
      type: String,
      enum: ['ELIGIBLE', 'DISPUTED_HOLD', 'PARTIAL_REFUND', 'FULL_REFUND'],
      default: 'ELIGIBLE',
    },
  },
  { _id: false }
);

const auditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorRole: { type: String, default: 'system' },
    timestamp: { type: Date, default: Date.now },
    reason: { type: String, default: '' },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const vendorOrderPayoutSchema = new mongoose.Schema(
  {
    payoutId: { type: String, required: true, unique: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, default: '', index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    orderType: { type: String, enum: ['b2c', 'b2b'], default: 'b2c' },

    // Status (all 9 required statuses)
    status: {
      type: String,
      enum: VENDOR_PAYOUT_STATUSES,
      default: 'RETURN_WINDOW_ACTIVE',
      index: true,
    },
    previousActiveStatus: { type: String, default: 'AWAITING_PAYOUT' },

    // Item-level isolation (for partial returns / partial disputes)
    items: [payoutItemSchema],

    // Financial Breakdown (QMF is NOT auto-deducted from individual payouts)
    grossAmount: { type: Number, required: true, default: 0 },
    gatewayCharges: { type: Number, default: 0 },
    contractualDeductions: { type: Number, default: 0 },
    qmfDeducted: { type: Number, default: 0 },
    refundAdjustedAmount: { type: Number, default: 0 },
    heldAmount: { type: Number, default: 0 },
    manualAdjustmentAmount: { type: Number, default: 0 },
    netPayableAmount: { type: Number, required: true, default: 0 },
    paidAmount: { type: Number, default: 0 },

    // Immutable Timeline Timestamps
    deliveredAt: { type: Date, required: true },
    eligibilityExpiresAt: { type: Date, required: true, index: true },
    eligibilityCompletedAt: { type: Date, default: null },
    payoutProcessingStartedAt: { type: Date, default: null },
    payoutDeadlineAt: { type: Date, default: null, index: true },
    paidAt: { type: Date, default: null },

    // Payment Provider & Bank Confirmation References
    paymentProviderRef: { type: String, default: '' },
    bankSettlementRef: { type: String, default: '' },

    // Hold, Retry & Manual Adjustment Histories
    activeHoldReason: { type: String, default: '' },
    holdHistory: [
      {
        action: { type: String, enum: ['HOLD', 'RELEASE'], required: true },
        reason: { type: String, required: true },
        amount: { type: Number, default: 0 },
        actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    retryHistory: [
      {
        attempt: { type: Number, required: true },
        status: { type: String, enum: ['FAILED', 'RETRIED'], required: true },
        failureReason: { type: String, default: '' },
        providerRef: { type: String, default: '' },
        actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
        timestamp: { type: Date, default: Date.now },
      },
    ],
    adjustmentHistory: [
      {
        amountDelta: { type: Number, required: true },
        reason: { type: String, required: true },
        actorId: { type: mongoose.Schema.Types.ObjectId, required: true },
        timestamp: { type: Date, default: Date.now },
      },
    ],

    notificationsSent: {
      returnWindowEntered: { type: Boolean, default: false },
      eligibilityExpired: { type: Boolean, default: false },
      awaitingPayout: { type: Boolean, default: false },
      processingStarted: { type: Boolean, default: false },
      paid: { type: Boolean, default: false },
      failed: { type: Boolean, default: false },
      onHold: { type: Boolean, default: false },
      deadlineApproaching: { type: Boolean, default: false },
    },

    auditTrail: [auditEntrySchema],
  },
  { timestamps: true }
);

vendorOrderPayoutSchema.index({ orderId: 1, vendorId: 1 }, { unique: true });

const VendorOrderPayout =
  mongoose.models.VendorOrderPayout ||
  mongoose.model('VendorOrderPayout', vendorOrderPayoutSchema);

export default VendorOrderPayout;
