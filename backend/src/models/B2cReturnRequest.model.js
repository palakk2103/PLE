import mongoose from 'mongoose';

export const B2C_RETURN_STATUSES = [
  'REQUEST_SUBMITTED',
  'CUSTOMER_EVIDENCE_PENDING',
  'PLE_ASSESSMENT_PENDING',
  'PLE_APPROVED',
  'PLE_REJECTED',
  'RETURN_IN_TRANSIT',
  'SELLER_RECEIPT_PENDING',
  'SELLER_DISPUTE_WINDOW_ACTIVE',
  'SELLER_DISPUTE_SUBMITTED',
  'SELLER_DISPUTE_WINDOW_EXPIRED',
  'PLE_INTERNAL_REVIEW',
  'SELLER_RESPONSIBLE',
  'CUSTOMER_RESPONSIBLE',
  'REFUND_PENDING',
  'REFUND_INITIATED',
  'REPLACEMENT_PENDING',
  'REPLACEMENT_COMPLETED',
  'PRODUCT_RETURN_TO_CUSTOMER',
  'SHIPPING_PAYMENT_PENDING',
  'COMPLETED',
  'CANCELLED',
];

const evidenceItemSchema = new mongoose.Schema(
  {
    evidenceId: { type: String, required: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId },
    uploaderRole: { type: String, enum: ['customer', 'seller', 'admin', 'support'], required: true },
    evidenceType: { type: String, required: true }, // CUSTOMER_PHOTO | PRE_DISPATCH_ZIP | SELLER_DISPUTE_PHOTO | SELLER_DISPUTE_VIDEO | SUPPORTING_DOC
    fileReference: { type: String, required: true },
    label: { type: String, default: '' },
    uploadedAt: { type: Date, default: Date.now },
    isOriginal: { type: Boolean, default: true },
  },
  { _id: false }
);

const decisionRecordSchema = new mongoose.Schema(
  {
    decisionId: { type: String, required: true },
    decisionType: { type: String, enum: ['INITIAL_ASSESSMENT', 'INTERNAL_DISPUTE_DETERMINATION'], required: true },
    decision: { type: String, required: true }, // APPROVE | REJECT | SELLER_RESPONSIBLE | CUSTOMER_RESPONSIBLE
    reason: { type: String, required: true },
    officerId: { type: mongoose.Schema.Types.ObjectId, required: true },
    evidenceReviewed: [{ type: String }],
    decisionTimestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const auditEntrySchema = new mongoose.Schema(
  {
    action: { type: String, required: true },
    actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
    actorRole: { type: String, default: 'system' },
    timestamp: { type: Date, default: Date.now },
    details: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { _id: false }
);

const b2cReturnRequestSchema = new mongoose.Schema(
  {
    requestId: { type: String, required: true, unique: true, index: true },
    orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, default: '', index: true },
    orderItemId: { type: mongoose.Schema.Types.ObjectId, default: null },
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true, index: true },
    productName: { type: String, default: '' },
    quantity: { type: Number, default: 1, min: 1 },
    itemAmount: { type: Number, default: 0 },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    sellerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
    requestType: { type: String, enum: ['RETURN', 'REPLACEMENT'], required: true },
    reason: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    additionalInfo: { type: String, default: '', trim: true },

    // Timestamps & Server-Side Deadlines
    deliveryReceivedAt: { type: Date, required: true },
    returnDeadline: { type: Date, required: true },
    requestCreatedAt: { type: Date, default: Date.now },
    pleAssessmentDeadline: { type: Date, required: true, index: true },
    pleAssessmentOverdueAlertSent: { type: Boolean, default: false },

    // Stage 1: PLE Initial Assessment
    pleDecision: { type: String, enum: ['', 'APPROVE', 'REJECT'], default: '' },
    pleDecisionAt: { type: Date, default: null },
    pleDecisionReason: { type: String, default: '' },
    pleAssessedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    preDispatchEvidenceId: { type: mongoose.Schema.Types.ObjectId, ref: 'B2cPreDispatchEvidence', default: null },

    // Return Shipment & Seller Receipt
    returnShipmentId: { type: String, default: '' },
    returnDispatchedAt: { type: Date, default: null },
    returnDeliveredAt: { type: Date, default: null },
    sellerReceivedAt: { type: Date, default: null },

    // Stage 2: 32-Hour Seller Dispute Window
    sellerDisputeDeadline: { type: Date, default: null, index: true },
    sellerDisputeApproachingAlertSent: { type: Boolean, default: false },
    sellerDisputeStatus: {
      type: String,
      enum: ['NOT_SUBMITTED', 'SUBMITTED', 'EXPIRED'],
      default: 'NOT_SUBMITTED',
    },
    sellerDisputeId: { type: String, default: '' },
    sellerDisputeReason: { type: String, default: '' },
    sellerDisputeDescription: { type: String, default: '' },
    sellerDisputeSupportingInfo: { type: String, default: '' },
    sellerDisputeSubmittedAt: { type: Date, default: null },
    sellerDisputeExpiredAt: { type: Date, default: null },

    // Stage 3: Final Determination & Financial Outcomes
    finalResponsibility: {
      type: String,
      enum: ['', 'SELLER_RESPONSIBLE', 'CUSTOMER_RESPONSIBLE'],
      default: '',
    },
    refundStatus: {
      type: String,
      enum: ['NOT_INITIATED', 'PENDING', 'INITIATED', 'COMPLETED'],
      default: 'NOT_INITIATED',
    },
    refundAmount: { type: Number, default: 0 },
    refundInitiatedAt: { type: Date, default: null },
    replacementStatus: {
      type: String,
      enum: ['NOT_APPLICABLE', 'PENDING', 'DISPATCHED', 'COMPLETED'],
      default: 'NOT_APPLICABLE',
    },
    shippingChargeInbound: { type: Number, default: 0 },
    shippingChargeOutbound: { type: Number, default: 0 },
    shippingChargeTotal: { type: Number, default: 0 },
    shippingPaymentStatus: {
      type: String,
      enum: ['NOT_APPLICABLE', 'PENDING', 'PAID'],
      default: 'NOT_APPLICABLE',
    },

    finalStatus: {
      type: String,
      enum: B2C_RETURN_STATUSES,
      default: 'PLE_ASSESSMENT_PENDING',
      index: true,
    },

    // Versioned Evidence, Decisions, and Immutable Audit Log
    evidence: [evidenceItemSchema],
    decisions: [decisionRecordSchema],
    auditTrail: [auditEntrySchema],
  },
  { timestamps: true }
);

const B2cReturnRequest =
  mongoose.models.B2cReturnRequest || mongoose.model('B2cReturnRequest', b2cReturnRequestSchema);

export default B2cReturnRequest;
