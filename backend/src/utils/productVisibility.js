import ApiError from './ApiError.js';
import Product from '../models/Product.model.js';

// Approval states that must never be visible to customers.
// Products without an approvalStatus field (legacy/admin-created) are treated as approved.
export const NON_PUBLIC_APPROVAL_STATUSES = ['draft', 'pending', 'rejected', 'archived'];

// Products an admin has blocked. Merge into any query that offers products for sale or sourcing.
export const notBlockedFilter = () => ({ 'adminBlock.isBlocked': { $ne: true } });

export const isProductBlocked = (product) => product?.adminBlock?.isBlocked === true;

// Filter fragment to merge into any customer-facing Product query.
export const publicApprovalFilter = () => ({
    approvalStatus: { $nin: NON_PUBLIC_APPROVAL_STATUSES },
    ...notBlockedFilter(),
});

export const isProductPubliclyApproved = (product) =>
    !!product && !isProductBlocked(product) && !NON_PUBLIC_APPROVAL_STATUSES.includes(product.approvalStatus);

/** Stops a purchase step (award, payment) when any of its products was blocked after it was agreed. */
export const assertNoBlockedProducts = async (productIds, session = null) => {
    const ids = (productIds || []).filter(Boolean);
    if (!ids.length) return;
    const blocked = await Product.findOne({ _id: { $in: ids }, 'adminBlock.isBlocked': true }).select('name').session(session).lean();
    if (blocked) throw new ApiError(409, `${blocked.name} is no longer available for purchase.`);
};

// Fields a seller must never set directly on their own product.
export const VENDOR_PROTECTED_PRODUCT_FIELDS = [
    'approvalStatus',
    'approvedBy',
    'approvalDate',
    'rejectionReason',
    'adminBlock',
    'brandApprovalStatus',
    'categoryApprovalStatus',
    'publicationStatus',
    'isVisible',
    'vendorId',
    'shopId',
    'vendorUserId',
    'listingType',
    'isSourceProduct',
    'sourceProductId',
    'agreementId',
    'negotiatedSupplyPrice',
    'auditLog',
];
