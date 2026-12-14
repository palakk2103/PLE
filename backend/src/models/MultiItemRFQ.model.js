import mongoose from 'mongoose';

/**
 * Multi-item RFQ (Procurement Requirements §3): one master RFQ covering several listed catalogue
 * products. Each line keeps its own product and seller and is routed only to that seller; vendor
 * quotations are versioned; awards are per line and quantity; each vendor award yields its own PO.
 * Nothing here is ever deleted: superseded quotes and closed lines stay for the history.
 */

const ObjectId = mongoose.Schema.Types.ObjectId;

const lineSchema = new mongoose.Schema({
    lineId: { type: String, required: true },           // e.g. MRFQ-20261205-AB12-L3
    productId: { type: ObjectId, ref: 'Product', required: true },
    productName: { type: String, required: true },
    productImage: { type: String },
    categoryId: { type: ObjectId, ref: 'Category' },
    categoryName: { type: String },
    // Who sells the product: a vendor, or PLE itself (managed shop / admin-owned listing).
    sellerType: { type: String, enum: ['vendor', 'admin'], required: true },
    vendorId: { type: ObjectId, ref: 'Vendor' },
    shopId: { type: ObjectId, ref: 'ManagedShop' },
    sellerName: { type: String },
    quantity: { type: Number, required: true, min: 1 },
    unit: { type: String, default: 'units' },
    configuration: { type: String, trim: true, maxlength: 1000 },
    specifications: { type: String, trim: true, maxlength: 2000 },
    instructions: { type: String, trim: true, maxlength: 1000 },
    status: {
        type: String,
        enum: ['Open', 'Quoted', 'Partially Awarded', 'Awarded', 'Not Awarded', 'Cancelled'],
        default: 'Open',
    },
    awardedQty: { type: Number, default: 0 },
}, { _id: false });

const quotedLineSchema = new mongoose.Schema({
    lineId: { type: String, required: true },
    quotedQty: { type: Number, required: true, min: 1 },
    unitPrice: { type: Number, required: true, min: 0 },
    gstRate: { type: Number, default: 18, min: 0, max: 28 },
    subtotal: { type: Number },
    taxAmount: { type: Number },
    lineTotal: { type: Number },
    remarks: { type: String, trim: true, maxlength: 500 },
}, { _id: false });

// The buyer asking the seller for a better quotation. The quotation stays open meanwhile; the seller
// answers with a new version ('answered') or keeps its price ('declined').
const requoteSchema = new mongoose.Schema({
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    targets: [{ _id: false, lineId: String, targetPrice: Number }],
    status: { type: String, enum: ['pending', 'answered', 'declined'], default: 'pending' },
    requestedBy: { type: ObjectId, ref: 'User' },
    requestedByName: { type: String },
    requestedAt: { type: Date, default: Date.now },
    reply: { type: String, trim: true, maxlength: 500 },
    respondedAt: { type: Date },
}, { _id: false });

const quotationSchema = new mongoose.Schema({
    quotationId: { type: String, required: true },      // e.g. MRFQ-…-Q4
    sellerType: { type: String, enum: ['vendor', 'admin'], required: true },
    vendorId: { type: ObjectId, ref: 'Vendor' },
    quotedByAdminId: { type: ObjectId, ref: 'Admin' },
    sellerName: { type: String, required: true },
    version: { type: Number, required: true },          // per seller: 1, 2, …
    // LINES: only the seller's own lines. PACKAGE: includes lines of other sellers (authorised vendors only).
    kind: { type: String, enum: ['LINES', 'PACKAGE'], default: 'LINES' },
    lines: { type: [quotedLineSchema], validate: (v) => v.length > 0 },
    subtotal: { type: Number },
    taxAmount: { type: Number },
    deliveryCharge: { type: Number, default: 0 },
    total: { type: Number },
    deliveryTime: { type: String, trim: true, maxlength: 200 },
    warranty: { type: String, trim: true, maxlength: 300 },
    paymentTerms: { type: String, trim: true, maxlength: 300 },
    validUntil: { type: Date },
    remarks: { type: String, trim: true, maxlength: 1000 },
    status: {
        type: String,
        enum: ['active', 'superseded', 'withdrawn', 'partially_awarded', 'awarded', 'not_awarded'],
        default: 'active',
    },
    requote: { type: requoteSchema, default: undefined },
    createdBy: { type: ObjectId },
    createdAt: { type: Date, default: Date.now },
}, { _id: false });

const awardSchema = new mongoose.Schema({
    awardId: { type: String, required: true },          // e.g. MRFQ-…-A2
    quotationId: { type: String, required: true },
    quotationVersion: { type: Number, required: true },
    sellerType: { type: String, enum: ['vendor', 'admin'], required: true },
    vendorId: { type: ObjectId, ref: 'Vendor' },
    sellerName: { type: String },
    lines: [{
        _id: false,
        lineId: String,
        productId: { type: ObjectId, ref: 'Product' },
        productName: String,
        quantity: Number,
        unitPrice: Number,
        gstRate: Number,
        subtotal: Number,
        taxAmount: Number,
        lineTotal: Number,
    }],
    subtotal: Number,
    taxAmount: Number,
    deliveryCharge: Number,
    total: Number,
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedByName: { type: String },
    decidedAt: { type: Date, default: Date.now },
    note: { type: String, trim: true, maxlength: 1000 },
    purchaseOrderId: { type: ObjectId, ref: 'PurchaseOrder' },
    poNumber: { type: String },
    orderId: { type: ObjectId, ref: 'Order' },
    orderNumber: { type: String },
}, { _id: false });

const auditSchema = new mongoose.Schema({
    action: { type: String, required: true },
    byRole: { type: String, enum: ['b2bAdmin', 'b2bEmployee', 'vendor', 'admin', 'system'], required: true },
    by: { type: ObjectId },
    byName: { type: String },
    note: { type: String },
    at: { type: Date, default: Date.now },
}, { _id: false });

const multiItemRfqSchema = new mongoose.Schema({
    masterRfqId: { type: String, required: true, unique: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    companyId: { type: ObjectId, ref: 'B2BCompany', required: true, index: true },
    companyName: { type: String },
    createdBy: {
        userId: { type: ObjectId, ref: 'User', required: true },
        role: { type: String, enum: ['b2bAdmin', 'b2bEmployee'] },
        name: { type: String },
    },
    contact: {
        name: { type: String, trim: true },
        email: { type: String, trim: true },
        phone: { type: String, trim: true },
    },
    delivery: {
        address: { type: String, trim: true },
        city: { type: String, trim: true },
        state: { type: String, trim: true },
        zipCode: { type: String, trim: true },
        requiredBy: { type: Date },
    },
    paymentPreference: { type: String, trim: true, maxlength: 300 },
    commonInstructions: { type: String, trim: true, maxlength: 3000 },
    attachments: [{ type: String }],
    // Vendors the customer explicitly authorised to see and quote the complete package (§3.2).
    packageVendorIds: [{ type: ObjectId, ref: 'Vendor' }],
    // Duplicate-submit guard (double click, retry after a timeout).
    submissionKey: { type: String },
    status: {
        type: String,
        enum: ['Submitted', 'Quotations Received', 'Partially Awarded', 'Awarded', 'Closed', 'Cancelled'],
        default: 'Submitted',
        index: true,
    },
    lines: { type: [lineSchema], validate: (v) => v.length > 0 },
    quotations: [quotationSchema],
    awards: [awardSchema],
    auditLog: [auditSchema],
    closedAt: { type: Date },
}, { timestamps: true, optimisticConcurrency: true });

multiItemRfqSchema.index({ 'lines.vendorId': 1, createdAt: -1 });
multiItemRfqSchema.index({ packageVendorIds: 1 });
multiItemRfqSchema.index({ companyId: 1, submissionKey: 1 }, { unique: true, partialFilterExpression: { submissionKey: { $type: 'string' } } });

const MultiItemRFQ = mongoose.models.MultiItemRFQ || mongoose.model('MultiItemRFQ', multiItemRfqSchema);
export default MultiItemRFQ;
