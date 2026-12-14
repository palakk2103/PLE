import ApiError from '../utils/ApiError.js';
import asyncHandler from '../utils/asyncHandler.js';
import User from '../models/User.model.js';

export const PENDING_DELETION_MESSAGE =
    'Your account deletion request is under review, so you cannot place new orders. Cancel the request in your profile to order again.';

/**
 * For routes that start a new order or a new payment. Sign-in, browsing and existing orders stay open.
 * Never put it on payment verification: money already taken must still complete its order.
 */
export const blockPendingDeletion = asyncHandler(async (req, res, next) => {
    if (await User.exists({ _id: req.user.id, deletionStatus: 'PENDING' })) {
        throw new ApiError(409, PENDING_DELETION_MESSAGE);
    }
    next();
});
