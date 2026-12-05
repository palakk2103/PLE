/**
 * B2B RFQ routing: an RFQ for a catalogue product goes to whoever owns that product.
 *   - rfq.targetType 'vendor' : that vendor quotes
 *   - rfq.targetType 'admin'  : PLE admin quotes
 *   - rfq.targetType unset    : custom item (no owner), or an RFQ raised before owner routing;
 *                               the admin invites vendors and picks a quote.
 *
 * The owner's quote goes straight to the company admin for approval.
 */
import Product from '../models/Product.model.js';
import Vendor from '../models/Vendor.model.js';
import ManagedShop from '../models/ManagedShop.model.js';
import { resolveOwnership } from './consumerRfq.service.js';
import { createNotification } from './notification.service.js';

/** Statuses in which the product owner may send or revise a quotation. */
export const OWNER_QUOTABLE_STATUSES = [
    'Submitted', 'Under Review', 'Approved', 'Sent To Vendors',
    'Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation',
];

/** Sets the owner fields on a submitted RFQ. Does not save. */
export const routeRfqToOwner = async (rfq) => {
    const productId = rfq.productId?._id || rfq.productId;
    const wasOwnerRouted = !!rfq.targetType;

    if (!productId) {
        if (wasOwnerRouted) {
            rfq.targetType = undefined;
            rfq.sellerId = undefined;
            rfq.targetName = undefined;
            rfq.targetShopId = undefined;
            rfq.assignedVendorIds = [];
        }
        return;
    }

    const product = await Product.findById(productId).select('vendorId shopId listingType').lean();
    if (!product) return;

    const { targetType, sellerId } = await resolveOwnership(product);
    rfq.targetType = targetType;
    rfq.sellerId = sellerId;
    rfq.assignedVendorIds = sellerId ? [sellerId] : [];
    await setTargetName(rfq, product.shopId);
    if (sellerId) rfq.status = 'Sent To Vendors';
};

/** Stores the display name of the vendor or shop the RFQ is routed to. Does not save. */
export const setTargetName = async (rfq, shopId) => {
    if (rfq.targetType === 'vendor' && rfq.sellerId) {
        const vendor = await Vendor.findById(rfq.sellerId).select('storeName name').lean();
        rfq.targetName = vendor?.storeName || vendor?.name || 'Vendor';
        rfq.targetShopId = undefined;
    } else if (rfq.targetType === 'admin') {
        const shop = shopId ? await ManagedShop.findById(shopId).select('name').lean() : null;
        rfq.targetShopId = shop?._id;
        rfq.targetName = shop?.name || 'PLE';
    } else {
        rfq.targetName = undefined;
        rfq.targetShopId = undefined;
    }
};

/** Tells whoever has to act next that a submitted RFQ is waiting. */
export const notifyRfqRecipient = async (rfq) => {
    const data = { rfqId: rfq.rfqId, id: String(rfq._id) };
    if (rfq.targetType === 'vendor') {
        await createNotification({
            recipientId: rfq.sellerId,
            recipientType: 'vendor',
            title: 'New B2B RFQ for your product',
            message: `${rfq.companyName} has requested a quotation (RFQ ${rfq.rfqId}).`,
            type: 'system',
            data,
        });
        return;
    }
    await createNotification({
        recipientType: 'admin',
        title: 'New B2B RFQ Submitted',
        message: rfq.targetType === 'admin'
            ? `${rfq.companyName} has requested a quotation for a PLE product (RFQ ${rfq.rfqId}). Please send your quote.`
            : `A new B2B RFQ ${rfq.rfqId} has been submitted by ${rfq.companyName} for review.`,
        type: 'system',
        data,
    });
};

/** Moves an owner's quotation straight to company approval. Does not save. */
export const sendOwnerQuoteForApproval = (rfq) => {
    rfq.status = 'Awaiting B2B Approval';
};

export const notifyCompanyOfOwnerQuote = async (rfq, sellerName) => {
    const recipientId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (!recipientId) return;
    await createNotification({
        recipientId,
        recipientType: 'user',
        title: 'RFQ Quotation Received: Awaiting Approval',
        message: `${sellerName} sent a quotation for RFQ ${rfq.rfqId}. It is waiting for company admin approval.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) },
    });
};
