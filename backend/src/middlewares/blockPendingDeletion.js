import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import Product from '../models/Product.model.js';
import Vendor from '../models/Vendor.model.js';
import { buyerLockFor } from '../services/accountDeletion.service.js';

export const PENDING_DELETION_MESSAGE =
    'You have requested to delete your account, so you cannot place new orders. Cancel the request in your profile to order again.';
export const COMPANY_DELETION_MESSAGE =
    'Your company has requested to delete its account, so new purchases are paused. Please contact your company admin.';
export const SELLER_CLOSING_MESSAGE =
    'One of the sellers in your order is closing their store and is not taking new orders. Remove their items to continue.';

/**
 * For routes that start a new order or a new payment. Sign-in, browsing and existing orders stay open.
 * Never put it on payment verification: money already taken must still complete its order.
 */
export const blockPendingDeletion = asyncHandler(async (req, res, next) => {
    const lock = await buyerLockFor(req.user.id);
    if (lock) throw new ApiError(409, lock === 'company' ? COMPANY_DELETION_MESSAGE : PENDING_DELETION_MESSAGE);

    const ids = (Array.isArray(req.body?.items) ? req.body.items : [])
        .map((i) => String(i?.productId || i?.id || ''))
        .filter((id) => /^[a-f\d]{24}$/i.test(id));
    if (ids.length) {
        const vendorIds = await Product.distinct('vendorId', { _id: { $in: ids } });
        if (vendorIds.length && await Vendor.exists({ _id: { $in: vendorIds }, deletionStatus: 'PENDING' })) {
            throw new ApiError(409, SELLER_CLOSING_MESSAGE);
        }
    }
    next();
});
