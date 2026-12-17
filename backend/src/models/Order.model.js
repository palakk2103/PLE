import { FORWARD_ORDER_STATUSES, PO_REJECTED_MESSAGE, PO_VALUE_LOCKED_MESSAGE, isPoRejected, syncOrderPo, poLineLedger } from '../services/companyPoOrder.service.js';
import ApiError from '../utils/ApiError.js';
import mongoose from 'mongoose';
import { companyScopePlugin } from '../utils/companyScope.js';

const orderItemSchema = new mongoose.Schema({
    productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', index: true },
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', index: true },
    name: String,
    image: String,
    price: Number,
    quantity: Number,
    variant: { type: mongoose.Schema.Types.Mixed, default: {} },
    variantKey: String,
    gstMode: { type: String, default: 'category' },
    gstRate: { type: Number, default: 18 },
    gstAmount: { type: Number, default: 0 },
    taxableAmount: { type: Number, default: 0 },
    taxIncluded: { type: Boolean, default: false },
    // Set only when less (or no) stock was taken than the quantity ordered (RFQ orders).
    stockDeducted: { type: Number },
    // This line's share of the order coupon; GST is charged on (price x qty - discount)
    discount: { type: Number, default: 0 },
    // Place-of-supply split of gstAmount (INTRA_STATE -> CGST+SGST, INTER_STATE -> IGST)
    supplyType: { type: String, enum: ['INTRA_STATE', 'INTER_STATE', 'UNKNOWN'] },
    cgstAmount: { type: Number, default: 0 },
    sgstAmount: { type: Number, default: 0 },
    igstAmount: { type: Number, default: 0 },
    // Set when this line was bought at a price negotiated in chat
    proposalId: { type: mongoose.Schema.Types.ObjectId, ref: 'ChatTransactionProposal' },
    proposalReference: String,
});

const vendorItemGroupSchema = new mongoose.Schema({
    vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
    vendorName: String,
    items: [orderItemSchema],
    subtotal: Number,
    shipping: Number,
    tax: Number,
    discount: Number,
    sellerState: String,
    sellerStateCode: String,
    supplyType: { type: String, enum: ['INTRA_STATE', 'INTER_STATE', 'UNKNOWN'] },
    cgst: { type: Number, default: 0 },
    sgst: { type: Number, default: 0 },
    igst: { type: Number, default: 0 },
    status: {
        type: String,
        enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled'],
        default: 'pending',
    },
});

const orderSchema = new mongoose.Schema(
    {
        orderId: { type: String, required: true, unique: true, index: true },
        userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true, default: null },
        // B2B company the buyer belongs to (auto-filled from userId; null for B2C/guest orders)
        companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'B2BCompany', index: true, default: null },
        guestInfo: { name: String, email: String, phone: String },
        items: [orderItemSchema],
        vendorItems: [vendorItemGroupSchema],
        shippingAddress: {
            name: String,
            email: String,
            phone: String,
            address: String,
            city: String,
            state: String,
            zipCode: String,
            country: String,
        },
        paymentMethod: { type: String, enum: ['card', 'cash', 'bank', 'wallet', 'upi', 'cod', 'mixed'] },
        paymentStatus: {
            type: String,
            enum: ['pending', 'paid', 'failed', 'refunded', 'authorized', 'captured', 'success', 'cancelled'],
            default: 'pending',
        },
        paymentDetails: {
            razorpayPaymentId: String,
            razorpayOrderId: String,
            razorpaySignature: String,
            cardNetwork: String,
            cardLast4: String,
            bankName: String,
            transactionTime: Date,
            gatewayName: { type: String, default: 'Razorpay' },
            paymentMethod: String,
            status: String,
            amount: Number,
            refundClaimedFor: String, // payment id already refunded because the order was cancelled
        },
        status: {
            type: String,
            enum: ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'],
            default: 'pending',
            index: true,
        },
        subtotal: { type: Number, default: 0 },
        shipping: { type: Number, default: 0 },
        tax: { type: Number, default: 0 },
        // Order-level GST split (sum of item splits). `tax` remains the authoritative total.
        taxBreakdown: {
            cgst: { type: Number, default: 0 },
            sgst: { type: Number, default: 0 },
            igst: { type: Number, default: 0 },
            unsplit: { type: Number, default: 0 },
        },
        placeOfSupply: { state: String, code: String },
        discount: { type: Number, default: 0 },
        total: { type: Number, default: 0 },
        couponCode: { type: String },
        // Set once the coupon use of a cancelled order has been given back, so it is never given back twice.
        couponUsageReleased: { type: Boolean, default: false },
        couponDiscount: { type: Number, default: 0 },
        loyaltyPointsEarned: { type: Number, default: 0 },
        loyaltyPointsRedeemed: { type: Number, default: 0 },
        loyaltyDiscount: { type: Number, default: 0 },
        walletAmountUsed: { type: Number, default: 0 },
        walletTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'WalletTransaction' },
        refundDetails: {
            gatewayRefundId: String,
            walletAmountRefunded: Number,
            gatewayAmountRefunded: Number,
            totalRefunded: Number,
            status: String,
            processedAt: Date,
            reason: String,
        },
        idempotencyKey: { type: String, sparse: true },
        idempotencyScope: { type: String, sparse: true },
        trackingNumber: { type: String, unique: true, sparse: true },
        deliveryBoyId: { type: mongoose.Schema.Types.ObjectId, ref: 'DeliveryBoy', index: true },
        deliveryOtpHash: { type: String, select: false },
        deliveryOtpExpiry: { type: Date, select: false },
        deliveryOtpSentAt: { type: Date, select: false },
        deliveryOtpDebug: { type: String, select: false },
        deliveryOtpVerifiedAt: Date,
        deliveryOtpAttempts: { type: Number, default: 0, select: false },
        estimatedDelivery: Date,
        processingAt: Date,
        shippedAt: Date,
        outForDeliveryAt: Date,
        deliveredAt: Date,
        isCashSettled: { type: Boolean, default: false },
        settledAt: Date,
        cancelledAt: Date,
        cancellationReason: String,
        statusHistory: [
            {
                status: { type: String, required: true },
                timestamp: { type: Date, default: Date.now },
                note: { type: String },
                updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
                updatedByRole: { type: String, enum: ['admin', 'vendor', 'delivery', 'user', 'system'] },
            }
        ],
        emailNotifications: [
            {
                status: { type: String, required: true },
                recipientEmail: { type: String, required: true },
                sentAt: { type: Date, default: Date.now },
                success: { type: Boolean, default: true },
                messageId: { type: String },
                error: { type: String },
            }
        ],
        invoiceEmailSent: { type: Boolean, default: false, index: true },
        invoiceEmailSentAt: { type: Date },
        isDeleted: { type: Boolean, default: false, index: true },
        deletedAt: Date,
        deletedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
        requestProductId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductRequest', index: true },
        rfqId: { type: mongoose.Schema.Types.ObjectId, ref: 'RFQ', index: true },
        // RFQ order not yet paid online: hidden from the seller, holds no stock, cannot move forward.
        awaitingPayment: { type: Boolean },
        // Company PO chosen at checkout (see services/companyPoOrder.service.js). Absent on most orders.
        companyPo: {
            type: new mongoose.Schema(
                {
                    poId: { type: mongoose.Schema.Types.ObjectId, ref: 'CompanyPO', required: true },
                    poNumber: String,
                    plePoId: String,
                    amount: { type: Number, required: true },
                    reservedAmount: { type: Number, default: 0 },
                    consumedAmount: { type: Number, default: 0 },
                    reviewStatus: { type: String, enum: ['not_required', 'pending_verification', 'accepted', 'correction_requested', 'rejected', 'on_hold'], default: 'not_required' },
                    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
                    assignedReviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
                    // Reserved / consumed split over the order's items, kept by the balance sync.
                    lines: {
                        type: [new mongoose.Schema(
                            { productId: mongoose.Schema.Types.ObjectId, name: String, quantity: Number, reservedAmount: Number, consumedAmount: Number, state: String },
                            { _id: false }
                        )],
                        default: undefined,
                    },
                    staleAlertAt: Date,
                    reviewedAt: Date,
                },
                { _id: false }
            ),
            default: undefined,
        },
        orderType: {
            type: String,
            enum: ['b2c', 'b2b', 'product_request', 'rfq'],
            default: 'b2c',
            index: true
        },
        // SourceNow Transaction Box purchase: paid from the Transaction Box per the locked payment terms
        // (one or two instalments), never through the generic checkout verify/retry endpoints.
        // Fulfilment order of one vendor award on a Multi-item RFQ.
        multiRfqId: { type: mongoose.Schema.Types.ObjectId, ref: 'MultiItemRFQ', index: true },
        paymentPlan: { type: String, enum: ['FULL_ADVANCE', 'PARTIAL_ADVANCE'] },
        amountPaid: { type: Number, default: 0 },
        // Payment gateway charges as reported by Razorpay (fee incl. its GST, and that GST), in rupees,
        // added once per captured payment. Kept apart from platform commission for seller reporting (§14.4).
        gatewayCharges: {
            fee: { type: Number, default: 0 },
            tax: { type: Number, default: 0 },
        },
    },
    { timestamps: true }
);

orderSchema.plugin(companyScopePlugin);
orderSchema.index({ companyId: 1, userId: 1, createdAt: -1 });

// Prevent duplicate order creation for the same retry key per actor (user/guest).
orderSchema.index(
    { idempotencyScope: 1, idempotencyKey: 1 },
    {
        // No `sparse` here: MongoDB refuses sparse + partialFilterExpression, so the index was never built.
        unique: true,
        partialFilterExpression: {
            idempotencyScope: { $exists: true, $type: 'string' },
            idempotencyKey: { $exists: true, $type: 'string' },
        },
    }
);

// One Transaction Box order per SourceNow ticket, even under concurrent "pay" clicks.
orderSchema.index({ requestProductId: 1 }, { unique: true, partialFilterExpression: { paymentPlan: { $exists: true } }, name: 'uniq_sourcenow_order_per_ticket' });
orderSchema.index({ 'companyPo.reviewStatus': 1, createdAt: -1 }, { partialFilterExpression: { 'companyPo.poId': { $exists: true } } });

// The PO authorized one exact amount. It is never silently increased or reduced.
orderSchema.pre('save', function (next) {
    if (!this.isNew && this.companyPo?.poId && this.isModified('total') && Math.abs(this.total - this.companyPo.amount) > 0.01) {
        return next(new ApiError(409, PO_VALUE_LOCKED_MESSAGE));
    }
    return next();
});

// One guard for every screen that saves an order: an unpaid RFQ order, or one whose PO was rejected, never moves forward.
// Cancelling is always allowed.
orderSchema.pre('save', function (next) {
    const unpaid = this.awaitingPayment && this.paymentStatus !== 'paid';
    if (!unpaid && !isPoRejected(this)) return next();
    const movesForward = (this.isModified('status') && FORWARD_ORDER_STATUSES.includes(this.status))
        || (this.isModified('vendorItems') && (this.vendorItems || []).some((v) => FORWARD_ORDER_STATUSES.includes(v.status)));
    return next(movesForward ? new ApiError(409, unpaid ? 'This order is waiting for the buyer to pay.' : PO_REJECTED_MESSAGE) : undefined);
});

// A Source Now order (it has a paymentPlan) is prepared only after money arrives and dispatched only once fully paid.
orderSchema.pre('save', function (next) {
    if (!this.paymentPlan || this.paymentStatus === 'paid') return next();
    const blocked = Number(this.amountPaid) > 0 ? ['shipped', 'out_for_delivery', 'delivered'] : FORWARD_ORDER_STATUSES;
    const movesTo = (status) => blocked.includes(status);
    const movesForward = (this.isModified('status') && movesTo(this.status))
        || (this.isModified('vendorItems') && (this.vendorItems || []).some((v) => movesTo(v.status)));
    return next(movesForward ? new ApiError(409, Number(this.amountPaid) > 0
        ? 'The buyer still has to pay the balance. This order can be dispatched once it is fully paid.'
        : 'This order is waiting for the buyer to pay.') : undefined);
});

// Cancellation, delivery and PLE rejection all change what the order holds on its PO.
orderSchema.pre('save', function (next) {
    this.$locals.isNewOrder = this.isNew;
    next();
});
orderSchema.post('save', async function () {
    if (!this.companyPo?.poId) return;
    if (this.$locals.isNewOrder) {
        const lines = poLineLedger(this, { reserved: this.companyPo.reservedAmount, consumed: this.companyPo.consumedAmount });
        await this.constructor.updateOne({ _id: this._id }, { $set: { 'companyPo.lines': lines } }, { session: this.$session() });
    }
    await syncOrderPo(this._id, this.$session());
});

const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
export { Order };
export default Order;
