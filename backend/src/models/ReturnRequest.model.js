import { syncOrderPo } from '../services/companyPoOrder.service.js';
import mongoose from 'mongoose';
import { companyScopePlugin } from '../utils/companyScope.js';

const returnRequestSchema = new mongoose.Schema(
    {
        // Public, unique Return ID ("RET-..."). Legacy records without it get a derived ID at the API layer.
        returnId: { type: String, unique: true, sparse: true, index: true, trim: true },
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
        // Snapshot of the original public Order ID (Order.orderId) for fast lookup/search.
        orderNumber: { type: String, index: true, trim: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
        // B2B company of the requester (auto-filled from userId)
        companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'B2BCompany', index: true, default: null },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
        items: [
            {
                // Exact Order.items[]._id this return line was raised against.
                orderItemId: { type: mongoose.Schema.Types.ObjectId },
                variantKey: String,
                productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
                name: String,
                price: Number,
                image: String,
                quantity: Number,
                // GST charged on the returned units; included in refundAmount
                gstAmount: { type: Number, default: 0 },
                reason: String,
            },
        ],
        reason: { type: String, required: true },
        status: {
            type: String,
            enum: ['pending', 'approved', 'processing', 'rejected', 'completed', 'return_initiated', 'in_transit', 'qc_center', 'refund_processed', 'claim_rejected'],
            default: 'pending',
            index: true,
        },
        trackingStep: { type: Number, default: 1 },
        isRefurbishedComplaint: { type: Boolean, default: false },
        hasDamageReport: { type: Boolean, default: false },
        damageNotes: { type: String, default: '' },
        photoUrl: { type: String, default: '' },
        refundAmount: Number,
        refundStatus: { type: String, enum: ['pending', 'processed', 'failed'] },
        refundDestination: { type: String, enum: ['Wallet', 'Original Payment Method'], default: 'Original Payment Method' },
        refundDetails: {
            gatewayRefundId: String,
            walletTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' },
            processedAt: Date,
            destination: String,
            amount: Number,
            reference: String,
            failureReason: String,
        },
        adminNote: String,
        rejectionReason: String,
        images: [String],
        // What the buyer wrote on the return form
        description: { type: String, default: '' },
        notes: { type: String, default: '' },
    },
    { timestamps: true }
);

returnRequestSchema.plugin(companyScopePlugin);

// A processed refund gives value back to the company PO the order used.
returnRequestSchema.post('save', async function () {
    if (this.refundStatus === 'processed') await syncOrderPo(this.orderId, this.$session());
});

const ReturnRequest = mongoose.models.ReturnRequest || mongoose.model('ReturnRequest', returnRequestSchema);
export { ReturnRequest };
export default ReturnRequest;
