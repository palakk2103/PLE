import mongoose from 'mongoose';

const b2cReturnPolicyConfigSchema = new mongoose.Schema(
  {
    key: { type: String, default: 'DEFAULT', unique: true },
    returnWindowDays: { type: Number, default: 7 },
    pleAssessmentHours: { type: Number, default: 12 },
    sellerDisputeHours: { type: Number, default: 32 },
    // Section 18: Business Configuration Items (Admin-configurable, not hardcoded assumptions)
    applySevenDayWindowToReplacement: { type: Boolean, default: true },
    returnShipmentArrangement: {
      type: String,
      enum: ['PLE_PICKUP', 'SELLER_PICKUP', 'CUSTOMER_SELF_SHIP'],
      default: 'PLE_PICKUP',
    },
    customerShippingCollectionMode: {
      type: String,
      enum: ['PAYMENT_LINK', 'DEDUCT_FROM_COD_OR_WALLET', 'PREPAID_BEFORE_RETURN_SHIP'],
      default: 'PAYMENT_LINK',
    },
    sellerReceiptConfirmationMode: {
      type: String,
      enum: ['MANUAL_SELLER_CONFIRM', 'COURIER_WEBHOOK', 'EITHER'],
      default: 'EITHER',
    },
    pauseTwelveHourOnMissingEvidence: { type: Boolean, default: false },
    refundProcessingMode: {
      type: String,
      enum: ['ORIGINAL_PAYMENT_METHOD', 'WALLET_CREDIT', 'CONFIGURED_BY_FINANCE'],
      default: 'ORIGINAL_PAYMENT_METHOD',
    },
    defaultInboundShippingCharge: { type: Number, default: 150 },
    defaultOutboundShippingCharge: { type: Number, default: 150 },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
  },
  { timestamps: true }
);

const B2cReturnPolicyConfig =
  mongoose.models.B2cReturnPolicyConfig ||
  mongoose.model('B2cReturnPolicyConfig', b2cReturnPolicyConfigSchema);

export default B2cReturnPolicyConfig;
