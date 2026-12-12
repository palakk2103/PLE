import mongoose from 'mongoose';

const timelineSchema = new mongoose.Schema({
    status: {
        type: String,
        required: true
    },
    date: {
        type: Date,
        default: Date.now
    },
    comment: {
        type: String
    }
}, { _id: false });

const sellerResponseSchema = new mongoose.Schema({
    sellerId: {
        type: mongoose.Schema.Types.ObjectId,
        required: true,
        refPath: 'sellerResponses.sellerType'
    },
    sellerType: {
        type: String,
        enum: ['Vendor', 'ManagedVendorUser', 'Admin'],
        required: true,
        default: 'Vendor'
    },
    responseType: {
        type: String,
        enum: ['Can Supply', 'Need Info'],
        default: 'Can Supply'
    },
    offeredPrice: {
        type: Number
    },
    deliveryTimeline: {
        type: Number // in days
    },
    message: {
        type: String,
        required: true
    },
    date: {
        type: Date,
        default: Date.now
    }
});

const auditLogSchema = new mongoose.Schema({
    action: {
        type: String,
        required: true
    },
    performedBy: {
        type: mongoose.Schema.Types.ObjectId,
        required: function () { return this.performerType !== 'System'; },
        refPath: 'auditLog.performerType'
    },
    performerType: {
        type: String,
        // 'System' is used by the expiry job (it was missing, so those audit entries failed validation on later saves).
        enum: ['User', 'Vendor', 'ManagedVendorUser', 'Admin', 'System'],
        required: true
    },
    timestamp: {
        type: Date,
        default: Date.now
    },
    reason: {
        type: String
    }
}, { _id: false });

const productRequestSchema = new mongoose.Schema({
    requestId: {
        type: String,
        required: true,
        unique: true
    },
    userId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    requestType: {
        type: String,
        enum: ['GENERAL', 'SHOP_SPECIFIC'],
        default: 'GENERAL',
        index: true
    },
    targetEntityType: {
        type: String,
        enum: ['Vendor', 'ManagedShop'],
        required: function() { return this.requestType === 'SHOP_SPECIFIC'; }
    },
    targetEntityId: {
        type: mongoose.Schema.Types.ObjectId,
        required: function() { return this.requestType === 'SHOP_SPECIFIC'; },
        refPath: 'targetEntityType',
        index: true
    },
    productMasterId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Product',
        index: true
    },
    fulfillmentType: {
        type: String,
        enum: ['PLE_SHOP', 'VENDOR', 'SPLIT', 'NONE'],
        default: 'NONE'
    },
    pleFulfillment: {
        availableQuantity: { type: Number, default: 0 },
        status: { type: String, enum: ['AVAILABLE', 'PARTIAL', 'NOT_AVAILABLE'], default: 'NOT_AVAILABLE' }
    },
    assignedVendors: [{
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
        status: { type: String, enum: ['ASSIGNED', 'RESPONDED', 'REJECTED', 'UNAVAILABLE'], default: 'ASSIGNED' },
        offeredPrice: { type: Number },
        availableQuantity: { type: Number },
        deliveryTimeline: { type: Number }, // in days
        message: { type: String },
        assignedAt: { type: Date, default: Date.now },
        respondedAt: { type: Date }
    }],
    // Admin allocation and reassignment history (Procurement Requirements §9.3, §15). Append-only.
    allocationHistory: [{
        action: { type: String, enum: ['ALLOCATED', 'REASSIGNED', 'CONFIRMED', 'REVOKED'], required: true },
        vendorIds: [{ type: mongoose.Schema.Types.ObjectId }],
        vendorNames: [{ type: String }],
        addedVendorIds: [{ type: mongoose.Schema.Types.ObjectId }],
        removedVendorIds: [{ type: mongoose.Schema.Types.ObjectId }],
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin' },
        performedByName: { type: String },
        note: { type: String, trim: true },
        at: { type: Date, default: Date.now }
    }],
    selectedFulfillment: {
        pleQuantity: { type: Number, default: 0 },
        vendors: [{
            vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
            quantity: { type: Number },
            price: { type: Number }
        }],
        finalPrice: { type: Number },
        estimatedDelivery: { type: Date },
        deliveryEstimate: { type: String }, // the vendor's own words, e.g. "3-5 business days"
        notes: { type: String }
    },
    associatedOrderId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Order',
        index: true
    },
    productName: {
        type: String,
        required: true,
        trim: true
    },
    category: {
        type: String,
        required: true,
        trim: true
    },
    quantity: {
        type: Number,
        required: true,
        min: 1
    },
    expectedBudget: {
        type: Number,
        required: true,
        min: 1
    },
    description: {
        type: String,
        trim: true
    },
    image: {
        type: String
    },
    status: {
        type: String,
        enum: [
            'Submitted', 
            'Under Review', 
            'PLE Sourcing',
            'Vendor Sourcing', 
            'Seller Responded', 
            'Admin Review', 
            'Final Proposal',
            'Accepted', 
            'Confirmed',
            'Completed',
            'Rejected', 
            'Product Added', 
            'Cancelled',
            // --- Vendor Window statuses (new) ---
            'Vendor Window Open',
            'Vendor Accepted',
            'Vendor Fulfillment',
            'Vendor Released',
            'Quotation Submitted',
            'Negotiation',
            'Customer Approved',
            'Expired',
            // --- Mutual-confirmation statuses (Procurement Requirements §11) ---
            'Transaction Confirmed',
            'Disputed'
        ],
        default: 'Submitted',
        index: true
    },
    // ─── Vendor Window Fields ──────────────────────────────────────────────────
    windowStatus: {
        type: String,
        enum: ['NONE', 'OPEN', 'VENDOR_LOCKED', 'REOPENED', 'EXPIRED', 'CLOSED'],
        default: 'NONE',
        index: true
    },
    windowOpenedAt: { type: Date, default: null },
    windowExpiresAt: { type: Date, default: null, index: true },
    // ─── Vendor Lock Fields ────────────────────────────────────────────────────
    acceptedVendorId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Vendor',
        default: null,
        index: true
    },
    vendorAcceptedAt: { type: Date, default: null },
    vendorFulfillmentExpiresAt: { type: Date, default: null, index: true },
    vendorFulfillmentStatus: {
        type: String,
        enum: ['NONE', 'IN_PROGRESS', 'RELEASED', 'FULFILLED'],
        default: 'NONE'
    },
    releasedVendors: [{
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor' },
        releasedAt: { type: Date, default: Date.now },
        reason: { type: String },
        chatThreadId: { type: mongoose.Schema.Types.ObjectId, ref: 'VendorChatThread', default: null }
    }],
    // ─── Chat & Quotation Fields ───────────────────────────────────────────────
    chatThreadId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'VendorChatThread',
        default: null
    },
    vendorQuotations: [{
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
        unitPrice: { type: Number, required: true },
        totalPrice: { type: Number, required: true },
        deliveryEstimate: { type: String },
        additionalTerms: { type: String },
        notes: { type: String },
        status: {
            type: String,
            enum: ['Pending', 'Accepted', 'Rejected', 'NegotiationRequested'],
            default: 'Pending'
        },
        submittedAt: { type: Date, default: Date.now },
        respondedAt: { type: Date }
    }],
    // Buyer's counter-offers on a vendor quotation. vendorId = the vendor it was sent to.
    changeRequests: [{
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
        message: { type: String, required: true, trim: true },
        desiredPrice: { type: Number }, // per unit
        desiredDelivery: { type: String, trim: true },
        quotedUnitPrice: { type: Number }, // the vendor's price the buyer was responding to
        requestedAt: { type: Date, default: Date.now }
    }],
    // ─── SourceNow transaction (Procurement Requirements §8, §11, §12.2, §16) ──
    // Canonical lifecycle state (see services/sourceNowTransaction.service.js). Legacy records
    // without it are mapped from `status` when read.
    procurementState: {
        type: String,
        enum: [
            'TICKET_CREATED', 'AWAITING_ADMIN_REVIEW', 'VENDOR_ASSIGNED', 'VENDOR_RESPONDED',
            'NEGOTIATION_IN_PROGRESS', 'FINAL_PROPOSAL_SUBMITTED', 'AWAITING_CUSTOMER_CONFIRMATION',
            'AWAITING_VENDOR_CONFIRMATION', 'TRANSACTION_CONFIRMED', 'PO_GENERATED', 'PAYMENT_PENDING',
            'PAYMENT_COMPLETED', 'FULFILMENT_IN_PROGRESS', 'COMPLETED',
            'REJECTED', 'EXPIRED', 'DISPUTED', 'CANCELLED', 'REFUNDED'
        ],
        index: true
    },
    stateHistory: [{
        state: { type: String, required: true },
        at: { type: Date, default: Date.now },
        by: { type: mongoose.Schema.Types.ObjectId },
        byRole: { type: String, enum: ['customer', 'vendor', 'admin', 'system'] },
        note: { type: String, trim: true }
    }],
    // Versioned commercial proposals shown in the Transaction Box. Append-only: a revision adds a
    // new version and marks the previous one 'superseded'; terms of an existing version never change.
    transactionProposals: [{
        version: { type: Number, required: true },
        kind: { type: String, enum: ['quotation', 'final'], required: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true },
        vendorName: { type: String },
        itemName: { type: String, required: true, trim: true },
        specifications: { type: String, trim: true },
        quantity: { type: Number, required: true, min: 1 },
        unit: { type: String, trim: true, default: 'units' },
        unitPrice: { type: Number, required: true, min: 0 },
        subtotal: { type: Number, required: true, min: 0 },
        gstRate: { type: Number, min: 0, max: 100, default: 0 },
        taxAmount: { type: Number, min: 0, default: 0 },
        deliveryCharge: { type: Number, min: 0, default: 0 },
        totalAmount: { type: Number, required: true, min: 0 },
        warranty: { type: String, trim: true },
        deliveryEstimate: { type: String, trim: true },
        deliveryTerms: { type: String, trim: true },
        paymentTerms: {
            mode: { type: String, enum: ['FULL_ADVANCE', 'PARTIAL_ADVANCE'], default: 'FULL_ADVANCE' },
            advancePercent: { type: Number, min: 1, max: 100, default: 100 },
            note: { type: String, trim: true }
        },
        otherTerms: { type: String, trim: true },
        validUntil: { type: Date },
        remarks: { type: String, trim: true },
        status: { type: String, enum: ['active', 'superseded', 'rejected', 'accepted', 'withdrawn'], default: 'active' },
        createdBy: { type: mongoose.Schema.Types.ObjectId },
        createdAt: { type: Date, default: Date.now }
    }],
    transaction: {
        proposalVersion: { type: Number },
        customerConfirmation: {
            at: { type: Date },
            by: { type: mongoose.Schema.Types.ObjectId },
            name: { type: String },
            disclosureVersion: { type: Number }
        },
        vendorConfirmation: {
            at: { type: Date },
            by: { type: mongoose.Schema.Types.ObjectId },
            name: { type: String },
            disclosureVersion: { type: Number }
        },
        deliveryAddress: {
            name: String, email: String, phone: String, address: String,
            city: String, state: String, zipCode: String, country: String
        },
        confirmedAt: { type: Date },
        // Snapshot of the accepted proposal + disclosure at mutual confirmation (never edited afterwards).
        lockedTerms: { type: mongoose.Schema.Types.Mixed },
        disclosure: { version: Number, text: String, cancellationPolicy: String },
        obligations: { customer: String, vendor: String },
        purchaseOrderId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseOrder' },
        poNumber: { type: String },
        // Payment of the locked terms (Procurement Requirements §12.3): one Order per ticket, paid in
        // one instalment (100% advance) or two (advance + balance). Each Razorpay order is one entry.
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
        orderNumber: { type: String },
        amountPaid: { type: Number, default: 0 },
        payments: [{
            instalment: { type: String, enum: ['FULL', 'ADVANCE', 'BALANCE'] },
            amount: { type: Number },
            razorpayOrderId: { type: String },
            razorpayPaymentId: { type: String },
            status: { type: String, enum: ['created', 'captured', 'failed'], default: 'created' },
            method: { type: String },
            source: { type: String, enum: ['checkout', 'webhook'] },
            createdAt: { type: Date, default: Date.now },
            capturedAt: { type: Date },
            failedAt: { type: Date },
            failureReason: { type: String },
            refund: {
                status: { type: String, enum: ['NONE', 'PROCESSING', 'PROCESSED', 'WALLET', 'FAILED'], default: 'NONE' },
                refundId: { type: String },
                amount: { type: Number },
                at: { type: Date },
                error: { type: String },
            },
        }],
        cancellation: {
            status: { type: String, enum: ['NONE', 'REQUESTED', 'AGREED', 'APPROVED', 'REJECTED'], default: 'NONE' },
            requestedByRole: { type: String, enum: ['customer', 'vendor', 'admin'] },
            requestedBy: { type: mongoose.Schema.Types.ObjectId },
            category: { type: String, enum: ['MUTUAL_AGREEMENT', 'LEGAL_EXCEPTION', 'VENDOR_UNABLE_TO_SUPPLY', 'PAYMENT_NOT_MADE', 'OTHER'] },
            reason: { type: String, trim: true },
            requestedAt: { type: Date },
            counterpartyResponse: { type: String, enum: ['AGREED', 'DECLINED'] },
            counterpartyRespondedAt: { type: Date },
            decidedBy: { type: mongoose.Schema.Types.ObjectId },
            decidedAt: { type: Date },
            decisionNote: { type: String, trim: true }
        },
        dispute: {
            status: { type: String, enum: ['NONE', 'OPEN', 'RESOLVED'], default: 'NONE' },
            raisedByRole: { type: String, enum: ['customer', 'vendor'] },
            raisedBy: { type: mongoose.Schema.Types.ObjectId },
            reason: { type: String, trim: true },
            raisedAt: { type: Date },
            stateBeforeDispute: { type: String },
            resolution: { type: String, enum: ['RESUME', 'CANCEL'] },
            resolutionNote: { type: String, trim: true },
            resolvedBy: { type: mongoose.Schema.Types.ObjectId },
            resolvedAt: { type: Date }
        }
    },
    timeline: [timelineSchema],
    sellerResponses: [sellerResponseSchema],
    auditLog: [auditLogSchema],
    // ─── Vendor Extension Request Fields ──────────────────────────────────────
    extensionRequest: {
        status: {
            type: String,
            enum: ['NONE', 'PENDING', 'APPROVED', 'REJECTED'],
            default: 'NONE'
        },
        requestedDays: { type: Number },
        currentDeadline: { type: Date },
        proposedDeadline: { type: Date },
        reason: { type: String, trim: true },
        requestedAt: { type: Date },
        respondedAt: { type: Date },
        respondedBy: { type: mongoose.Schema.Types.ObjectId }
    },
    extensionHistory: [{
        requestedDays: { type: Number },
        previousDeadline: { type: Date },
        proposedDeadline: { type: Date },
        approvedDeadline: { type: Date },
        reason: { type: String },
        status: { type: String, enum: ['APPROVED', 'REJECTED'] },
        requestedAt: { type: Date },
        respondedAt: { type: Date },
        respondedBy: { type: mongoose.Schema.Types.ObjectId }
    }]
}, { timestamps: true });

// Compounding index for user and dates
productRequestSchema.index({ userId: 1, createdAt: -1 });

// Ensure timeline and auditLog has the initial state upon creation
productRequestSchema.pre('save', function (next) {
    if (this.isNew) {
        if (!this.procurementState) {
            // Ticket Created, then straight to PLE Admin (§5, §6, §16).
            this.procurementState = 'AWAITING_ADMIN_REVIEW';
            this.stateHistory = [
                { state: 'TICKET_CREATED', byRole: 'customer', by: this.userId },
                { state: 'AWAITING_ADMIN_REVIEW', byRole: 'system', note: 'Sent to PLE Admin for review.' }
            ];
        }
        if (this.timeline.length === 0) {
            this.timeline.push({
                status: 'Submitted',
                comment: 'Your product request has been successfully submitted.'
            });
        }
        if (this.auditLog.length === 0) {
            this.auditLog.push({
                action: 'Created',
                performedBy: this.userId,
                performerType: 'User',
                reason: 'Initial submission of product request.'
            });
        }
    }
    next();
});

productRequestSchema.index({ 'transaction.payments.razorpayOrderId': 1 }, { sparse: true });

const ProductRequest = mongoose.models.ProductRequest || mongoose.model('ProductRequest', productRequestSchema);

export default ProductRequest;
