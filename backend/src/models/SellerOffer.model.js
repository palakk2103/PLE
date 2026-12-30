import mongoose from 'mongoose';

const sellerOfferSchema = new mongoose.Schema(
    {
        submissionRef: { type: String, required: true, unique: true, index: true },
        vendorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Vendor', required: true, index: true },
        catalogueProductId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'CatalogueProduct',
            default: null,
            index: true,
        },
        childSkuId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'ChildSku',
            default: null,
            index: true,
        },
        linkedProductId: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', default: null },

        // Initiation & Resume State
        currentStep: { type: Number, default: 1, min: 1, max: 9 },
        sellingChannel: { type: String, enum: ['B2C', 'B2B', 'BOTH'], default: 'B2C' },
        productType: { type: String, enum: ['SIMPLE', 'VARIATIONS'], default: 'SIMPLE' },
        condition: { type: String, enum: ['new', 'refurbished', 'used'], default: 'new' },
        fulfilmentMethod: { type: String, enum: ['VENDOR', 'PLE_SPEEDZEEL'], default: 'VENDOR' },
        searchKeywords: [{ type: String, trim: true }],

        // Step 6: B2C Commercial Offer
        b2cOffer: {
            enabled: { type: Boolean, default: true },
            mrp: { type: Number, default: 0, min: 0 },
            sellingPrice: { type: Number, default: 0, min: 0 },
            gstRate: { type: Number, default: 18, min: 0, max: 100 },
            hsnCode: { type: String, trim: true, default: '' },
            taxIncluded: { type: Boolean, default: true },
            discountPercent: { type: Number, default: 0, min: 0, max: 100 },
            discountValidUntil: { type: Date, default: null },
            purchaseLimit: { type: Number, default: 0, min: 0 },
            offerValidUntil: { type: Date, default: null },
            returnable: { type: Boolean, default: true },
            returnDays: { type: Number, default: 7 },
            warrantySummary: { type: String, default: '' },
        },

        // Step 7: B2B Commercial & RFQ Offer
        b2bOffer: {
            enabled: { type: Boolean, default: false },
            buyerEligibility: { type: String, default: 'ALL_VERIFIED_B2B' },
            visibility: { type: String, enum: ['PUBLIC', 'VERIFIED_ONLY', 'PRIVATE'], default: 'VERIFIED_ONLY' },
            basePrice: { type: Number, default: 0, min: 0 },
            pricingBasis: { type: String, enum: ['ITEM', 'PACK', 'CARTON'], default: 'ITEM' },
            moq: { type: Number, default: 1, min: 1 },
            maxOrderQty: { type: Number, default: 0, min: 0 },
            qtyIncrement: { type: Number, default: 1, min: 1 },
            volumeTiers: [{ _id: false, minQty: Number, price: Number }],
            offerValidUntil: { type: Date, default: null },
            leadTimeDays: { type: Number, default: 3 },
            fixedPriceEnabled: { type: Boolean, default: true },
            rfqEnabled: { type: Boolean, default: false },
            minRfqQty: { type: Number, default: 1 },
            negotiablePrice: { type: Boolean, default: true },
            negotiableQty: { type: Boolean, default: true },
            quoteValidityDays: { type: Number, default: 7 },
            responseTimeHours: { type: Number, default: 24 },
            customisationAvailable: { type: Boolean, default: false },
            bulkAvailable: { type: Boolean, default: true },
            commercialTerms: { type: String, default: '' },
        },

        // Step 8: Shared Inventory, Shipping, Warranty & Compliance
        inventory: {
            physicalStock: { type: Number, default: 0, min: 0 },
            reservedStock: { type: Number, default: 0, min: 0 },
            damagedStock: { type: Number, default: 0, min: 0 },
            availableStock: { type: Number, default: 0, min: 0 },
            warehouseLocation: { type: String, default: '' },
            reorderThreshold: { type: Number, default: 5 },
            sharedChannelInventory: { type: Boolean, default: true },
        },
        shipping: {
            dispatchLocation: { type: String, default: '' },
            pickupAddress: { type: String, default: '' },
            pinCode: { type: String, default: '' },
            lengthCm: { type: Number, default: 0 },
            widthCm: { type: Number, default: 0 },
            heightCm: { type: Number, default: 0 },
            grossWeightKg: { type: Number, default: 0 },
            netWeightKg: { type: Number, default: 0 },
            unitsPerCarton: { type: Number, default: 1 },
            packagingType: { type: String, default: 'Standard Box' },
            dispatchLeadTimeDays: { type: Number, default: 2 },
            carrierChannel: { type: String, default: 'PLE_APPROVED_CARRIER' },
        },
        warrantyAndCompliance: {
            warrantyProvider: { type: String, default: 'Manufacturer' },
            warrantyDuration: { type: String, default: '1 Year' },
            coverage: { type: String, default: '' },
            claimProcedure: { type: String, default: '' },
            returnEligible: { type: Boolean, default: true },
            replacementEligible: { type: Boolean, default: true },
            doaHandling: { type: String, default: 'Replacement within 7 days' },
            certifications: [{ type: String }],
            declarations: { type: String, default: '' },
        },

        // Workflow & Approval Statuses
        status: {
            type: String,
            enum: ['DRAFT', 'UNDER_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'PUBLISHED', 'REJECTED', 'INACTIVE'],
            default: 'DRAFT',
            index: true,
        },
        submittedAt: { type: Date, default: null },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Admin', default: null },
        reviewedAt: { type: Date, default: null },
        adminRemarks: { type: String, default: '' },
        changeRequestFields: [{ type: String }],
        publishedAt: { type: Date, default: null },
    },
    { timestamps: true }
);

export default mongoose.model('SellerOffer', sellerOfferSchema);
