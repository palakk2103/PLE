import mongoose from 'mongoose';

const purchaseOrderSchema = new mongoose.Schema(
    {
        poNumber: { type: String, required: true, unique: true, index: true },
        rfqId: { type: mongoose.Schema.Types.ObjectId, ref: 'RFQ', required: false, index: true },
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: false, index: true },
        orderNumber: { type: String, required: false },
        sourceType: { type: String, enum: ['RFQ', 'DirectPurchase', 'SourceNow', 'MultiRFQ'], default: 'RFQ' },
        // A SourceNow buyer may be a retail customer with no B2B company.
        companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'B2BCompany', required: function () { return this.sourceType !== 'SourceNow'; }, index: true },
        // SourceNow link (Procurement Requirements §12.2): the originating ticket and the confirmed proposal version.
        productRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'ProductRequest', index: true },
        productRequestRef: { type: String },
        proposalVersion: { type: Number },
        buyerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
        // Multi-item RFQ link (§3.3, §12.1): the master RFQ, the vendor award and its line items.
        multiRfqId: { type: mongoose.Schema.Types.ObjectId, ref: 'MultiItemRFQ', index: true },
        multiRfqRef: { type: String },
        awardId: { type: String },
        lineItems: [{
            _id: false,
            lineId: String,
            productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
            name: String,
            qty: Number,
            unitPrice: Number,
            gstRate: Number,
            tax: Number,
            total: Number,
        }],
        companyDetails: {
            name: { type: String, required: true },
            email: { type: String, required: true },
            phone: { type: String, required: true },
            address: { type: String, required: true },
            gstin: { type: String }
        },
        // 'admin' = PLE itself is the seller, so there is no vendor.
        sellerType: { type: String, enum: ['vendor', 'admin'], default: 'vendor' },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: function () { return this.sellerType !== 'admin'; }, index: true },
        vendorDetails: {
            storeName: { type: String, required: true },
            name: { type: String, required: true },
            email: { type: String, required: true },
            phone: { type: String, required: true }
        },
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product' },
        productDetails: {
            name: { type: String, required: true },
            qty: { type: Number, required: true },
            unitPrice: { type: Number, required: true },
            totalPrice: { type: Number, required: true }
        },
        terms: {
            warranty: { type: String },
            paymentTerms: { type: String }, // e.g. "NET 30 Days"
            deliveryTerms: { type: String }, // e.g. "FOB Destination"
            termsConditions: { type: String }
        },
        pricing: {
            subtotal: { type: Number, required: true },
            tax: { type: Number, default: 0 },
            deliveryCharge: { type: Number, default: 0 },
            total: { type: Number, required: true }
        },
        deliveryInformation: {
            expectedDeliveryDate: { type: Date },
            shippingAddress: { type: String, required: true }
        },
        status: {
            type: String,
            enum: ['Sent', 'Approved', 'Completed', 'Cancelled'],
            default: 'Sent',
            index: true
        },
        paymentStatus: {
            type: String,
            enum: ['Unpaid', 'Paid', 'Pending', 'Partially Paid', 'Refunded'],
            default: 'Unpaid',
            index: true
        },
        paymentMethod: {
            type: String,
            enum: ['Card', 'UPI', 'NetBanking', 'None'],
            default: 'None'
        },
        amountPaid: { type: Number, default: 0 },
        paymentDetails: {
            transactionId: { type: String },
            paidAt: { type: Date },
            cardLast4: { type: String }
        }
    },
    { timestamps: true }
);

// One PO per SourceNow ticket, even under concurrent confirmations.
purchaseOrderSchema.index(
    { productRequestId: 1 },
    { unique: true, partialFilterExpression: { sourceType: 'SourceNow' }, name: 'uniq_sourcenow_po_per_ticket' }
);

// One PO per Multi-item RFQ award.
purchaseOrderSchema.index(
    { multiRfqId: 1, awardId: 1 },
    { unique: true, partialFilterExpression: { sourceType: 'MultiRFQ' }, name: 'uniq_multirfq_po_per_award' }
);

const PurchaseOrder = mongoose.models.PurchaseOrder || mongoose.model('PurchaseOrder', purchaseOrderSchema);
export default PurchaseOrder;
export { PurchaseOrder };
