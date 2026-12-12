import mongoose from 'mongoose';

/**
 * Every Razorpay webhook event we accepted, keyed by Razorpay's event id. The unique index is what
 * makes webhook handling idempotent: a retried or duplicated delivery is recognised and skipped.
 */
const paymentWebhookEventSchema = new mongoose.Schema(
    {
        eventId: { type: String, required: true, unique: true },
        event: { type: String, required: true },
        razorpayOrderId: { type: String, index: true },
        razorpayPaymentId: { type: String },
        amount: { type: Number }, // paise, as sent by Razorpay
        target: { type: String, enum: ['SourceNow', 'Order', 'Unmatched'], default: 'Unmatched' },
        result: { type: String },
        processedAt: { type: Date },
    },
    { timestamps: true }
);

const PaymentWebhookEvent = mongoose.models.PaymentWebhookEvent || mongoose.model('PaymentWebhookEvent', paymentWebhookEventSchema);
export default PaymentWebhookEvent;
