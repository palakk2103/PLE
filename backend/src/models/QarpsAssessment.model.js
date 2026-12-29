import mongoose from 'mongoose';

const qarpsItemSchema = new mongoose.Schema(
    {
        assessmentCode: { type: String, required: true }, // e.g., QNT-CRT1-01
        crateNumber: { type: Number, required: true },
        productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
        productName: { type: String, required: true },
        packingStatus: {
            type: String,
            enum: ['PENDING', 'PACKED', 'MISSING'],
            default: 'PENDING',
        },
        packedAt: { type: Date, default: null },
        packedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        immutable: { type: Boolean, default: false },
        stickersVerified: { type: Boolean, default: false },
        missingReason: { type: String, default: '' },
        missingReportedAt: { type: Date, default: null },
        deliveryStatus: {
            type: String,
            enum: ['PENDING', 'DISPATCHED', 'IN_TRANSIT', 'DELIVERED', 'EXCEPTION'],
            default: 'PENDING',
        },
        deliveredAt: { type: Date, default: null },
        replacementCode: { type: String, default: '' }, // e.g., QNT-CRT1-01 (RPL)
        replacementStatus: {
            type: String,
            enum: ['NONE', 'APPROVED', 'PACKED', 'DISPATCHED', 'DELIVERED'],
            default: 'NONE',
        },
    },
    { _id: true }
);

const qarpsCrateSchema = new mongoose.Schema(
    {
        crateNumber: { type: Number, required: true },
        crateCode: { type: String, required: true }, // PLE-CRT1-STORE
        allocatedQuantity: { type: Number, required: true, min: 1 },
        productAllocations: [
            {
                productId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },
                productName: { type: String, required: true },
                quantity: { type: Number, required: true, min: 1 },
            },
        ],
        stickerConfirmed: { type: Boolean, default: false },
        sealConfirmed: { type: Boolean, default: false },
        bulkPackedAt: { type: Date, default: null },
        bulkPackedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        bulkPackedImmutable: { type: Boolean, default: false },
    },
    { _id: true }
);

const qarpsReturnRequestSchema = new mongoose.Schema(
    {
        requestNumber: { type: String, required: true },
        submittedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
        submittedAt: { type: Date, default: Date.now },
        scope: {
            type: String,
            enum: ['ITEM', 'MULTI_ITEM', 'CRATE', 'WHOLE_ORDER'],
            required: true,
        },
        affectedCodes: [{ type: String }],
        affectedCrates: [{ type: Number }],
        reasonCategory: {
            type: String,
            enum: ['DAMAGED_DEFECTIVE', 'DUPLICATE_STICKERS', 'ID_MISMATCH', 'GOOD_PRODUCT_VOLUNTARY', 'INCORRECT_ITEM', 'OTHER'],
            required: true,
        },
        reasonDetails: { type: String, required: true },
        evidenceZipUrl: { type: String, default: '' },
        extractedFiles: [{ type: String }],
        requestType: { type: String, enum: ['RETURN', 'REPLACEMENT'], default: 'RETURN' },
        status: {
            type: String,
            enum: ['SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'COMPLETED'],
            default: 'SUBMITTED',
        },
        sellerDecision: { type: String, enum: ['PENDING', 'ACCEPTED', 'REJECTED'], default: 'PENDING' },
        sellerDecisionAt: { type: Date, default: null },
        returnShippingLiability: {
            type: String,
            enum: ['PENDING', 'SELLER', 'BUYER', 'CARRIER'],
            default: 'PENDING',
        },
        physicalReceiptAt: { type: Date, default: null },
        objectionDeadlineAt: { type: Date, default: null },
        sellerObjectionSubmittedAt: { type: Date, default: null },
        sellerObjectionText: { type: String, default: '' },
        sellerObjectionEvidenceUrls: [{ type: String }],
        autoAcceptedAt: { type: Date, default: null },
        settlementStatus: {
            type: String,
            enum: ['NONE', 'APPROVED', 'REFUND_INITIATED', 'PAYMENT_COMPLETED', 'SELLER_SETTLED'],
            default: 'NONE',
        },
        refundAmount: { type: Number, default: 0 },
        commissionAdjusted: { type: Number, default: 0 },
        qmfAdjustmentRecord: {
            adjustmentRef: { type: String, default: '' },
            eligibleSalesReversedInr: { type: Number, default: 0 },
            commissionReversedInr: { type: Number, default: 0 },
            isReplacementNoCharge: { type: Boolean, default: false },
            recordedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
            recordedAt: { type: Date, default: null },
        },
    },
    { _id: true }
);

const qarpsDisputeSchema = new mongoose.Schema(
    {
        disputeNumber: { type: String, required: true },
        openedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
        openedByRole: { type: String, default: 'buyer' },
        openedAt: { type: Date, default: Date.now },
        affectedCodes: [{ type: String }],
        affectedCrates: [{ type: Number }],
        reason: { type: String, required: true },
        status: {
            type: String,
            enum: [
                'DISPUTE_SUBMITTED',
                'AWAITING_SELLER_RESPONSE',
                'AWAITING_BUYER_RESPONSE',
                'UNDER_PLE_REVIEW',
                'ADDITIONAL_EVIDENCE_REQUIRED',
                'NUDGE_ISSUED',
                'PLE_BINDING_NUDGE',
                'RESOLUTION_PENDING',
                'FINANCIAL_SETTLEMENT',
                'CLOSURE_PAYMENT_PENDING',
                'CLOSED',
            ],
            default: 'DISPUTE_SUBMITTED',
        },
        prioritySlot: { type: String, enum: ['HIGH_SPEED', 'SLOW_SLOT'], default: 'HIGH_SPEED' },
        movedToSlowSlotAt: { type: Date, default: null },
        assignedPersonnel: {
            adminId: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
            name: { type: String, default: '' },
            gender: { type: String, enum: ['FEMALE', 'MALE', 'UNASSIGNED'], default: 'UNASSIGNED' },
            pillColor: { type: String, enum: ['pink', 'green', 'grey'], default: 'grey' },
            assignedAt: { type: Date, default: null },
        },
        messages: [
            {
                senderId: { type: mongoose.Schema.Types.ObjectId, default: null },
                senderRole: { type: String, default: 'system' },
                senderName: { type: String, default: '' },
                text: { type: String, required: true },
                attachments: [{ type: String }],
                isSystemNotice: { type: Boolean, default: false },
                createdAt: { type: Date, default: Date.now },
            },
        ],
        nudges: [
            {
                nudgeType: { type: String, enum: ['BUYER_NUDGE', 'SELLER_NUDGE', 'PLE_BINDING_NUDGE'], required: true },
                issuedBy: { type: mongoose.Schema.Types.ObjectId, required: true },
                issuedByRole: { type: String, required: true },
                proposedResolution: { type: String, required: true },
                status: { type: String, enum: ['PENDING', 'ACCEPTED', 'DECLINED', 'BINDING_ACTIVE'], default: 'PENDING' },
                respondedAt: { type: Date, default: null },
                createdAt: { type: Date, default: Date.now },
            },
        ],
        billing: {
            dailyRatePerPartyInr: { type: Number, default: 10 },
            chargeableDays: { type: Number, default: 0 },
            buyerDueInr: { type: Number, default: 0 },
            buyerPaidInr: { type: Number, default: 0 },
            buyerPaymentStatus: { type: String, enum: ['UNPAID', 'PAID'], default: 'UNPAID' },
            buyerPaidAt: { type: Date, default: null },
            buyerReceiptRef: { type: String, default: '' },
            sellerDueInr: { type: Number, default: 0 },
            sellerPaidInr: { type: Number, default: 0 },
            sellerPaymentStatus: { type: String, enum: ['UNPAID', 'PAID'], default: 'UNPAID' },
            sellerPaidAt: { type: Date, default: null },
            sellerReceiptRef: { type: String, default: '' },
            lastBilledDate: { type: String, default: '' },
        },
        payoutHoldActive: { type: Boolean, default: true },
        sellerResponseDeadlineAt: { type: Date, default: null },
        sellerRespondedAt: { type: Date, default: null },
        autoDeemedAcceptedAt: { type: Date, default: null },
        autoDeemedAcceptedReason: { type: String, default: '' },
        closedByPleDirected: { type: Boolean, default: false },
        resolutionOutcome: { type: String, default: '' },
        closedAt: { type: Date, default: null },
        closedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
    },
    { _id: true }
);

const qarpsAssessmentSchema = new mongoose.Schema(
    {
        orderId: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true, index: true },
        orderNumber: { type: String, required: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        vendorStoreName: { type: String, default: '' },
        buyerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null, index: true },
        companyId: { type: mongoose.Schema.Types.ObjectId, ref: 'B2BCompany', default: null, index: true },
        channelType: { type: String, enum: ['B2B', 'CNS', 'SOURCENOW', 'RFQ', 'MULTI_RFQ'], default: 'B2B' },

        status: {
            type: String,
            enum: [
                'ACTIVATED',
                'CODES_GENERATED',
                'PACKING_IN_PROGRESS',
                'PACKING_COMPLETED',
                'DISPATCHED',
                'DELIVERED',
                'RETURN_OR_DISPUTE_ACTIVE',
                'SETTLED',
            ],
            default: 'ACTIVATED',
            index: true,
        },

        declaredTotalPieces: { type: Number, default: 0 },
        declaredTotalCrates: { type: Number, default: 0 },
        assessmentConfirmedAt: { type: Date, default: null },
        assessmentConfirmedBy: { type: mongoose.Schema.Types.ObjectId, default: null },

        crates: [qarpsCrateSchema],
        items: [qarpsItemSchema],

        packingPhotos: {
            vulnerableArea1Url: { type: String, default: '' },
            vulnerableArea2Url: { type: String, default: '' },
            firstProductFirstCrateUrl: { type: String, default: '' },
            lastProductLastCrateUrl: { type: String, default: '' },
            wholeLotPhotoUrl: { type: String, default: '' },
        },
        packingCompletedAt: { type: Date, default: null },
        packingCompletedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        buyerRegisterPublishedAt: { type: Date, default: null },

        shipping1: {
            status: {
                type: String,
                enum: ['NOT_PACKED', 'PACKING_COMPLETED', 'DISPATCHED', 'IN_TRANSIT', 'PARTIAL_DELIVERY', 'DELIVERED', 'EXCEPTION'],
                default: 'NOT_PACKED',
            },
            dispatchedAt: { type: Date, default: null },
            deliveredAt: { type: Date, default: null },
            trackingRef: { type: String, default: '' },
            carrierName: { type: String, default: '' },
        },

        shipping2: {
            active: { type: Boolean, default: false },
            status: {
                type: String,
                enum: ['NONE', 'PENDING_PACKING', 'PACKING_COMPLETED', 'DISPATCHED', 'DELIVERED'],
                default: 'NONE',
            },
            replacementCrates: [
                {
                    replacementCrateCode: { type: String },
                    originalCrateNumber: { type: Number },
                    replacedCount: { type: Number },
                    originalCrateCount: { type: Number },
                    percentReplaced: { type: Number },
                    newCrateTriggered: { type: Boolean, default: false },
                },
            ],
            packingPhotos: {
                vulnerableArea1Url: { type: String, default: '' },
                vulnerableArea2Url: { type: String, default: '' },
                firstProductFirstCrateUrl: { type: String, default: '' },
                lastProductLastCrateUrl: { type: String, default: '' },
                wholeLotPhotoUrl: { type: String, default: '' },
            },
            dispatchedAt: { type: Date, default: null },
            deliveredAt: { type: Date, default: null },
            trackingRef: { type: String, default: '' },
        },

        returnRequests: [qarpsReturnRequestSchema],
        disputes: [qarpsDisputeSchema],

        auditTrail: [
            {
                eventType: { type: String, required: true },
                actorId: { type: mongoose.Schema.Types.ObjectId, default: null },
                actorRole: { type: String, default: 'system' },
                details: { type: mongoose.Schema.Types.Mixed, default: {} },
                timestamp: { type: Date, default: Date.now },
            },
        ],
    },
    { timestamps: true }
);

export default mongoose.model('QarpsAssessment', qarpsAssessmentSchema);
