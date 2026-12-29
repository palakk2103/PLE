import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import { listAwaitingPayment, startRfqPayment, verifyRfqPayment } from '../../../services/rfqPayment.service.js';
import * as walletService from '../../../services/wallet.service.js';

const context = async (req) => {
    const user = await User.findById(req.user.id).select('companyId').lean();
    if (!user?.companyId) throw new ApiError(400, 'User must belong to a B2B company.');
    return { companyId: user.companyId, userId: req.user.id };
};

export const list = asyncHandler(async (req, res) => {
    const { companyId, userId } = await context(req);
    const [orders, wallet] = await Promise.all([listAwaitingPayment(companyId), walletService.getOrCreateWallet(userId)]);
    res.status(200).json(new ApiResponse(200, { orders, walletBalance: wallet.isFrozen ? 0 : wallet.balance }, 'Orders awaiting payment.'));
});

export const start = asyncHandler(async (req, res) => {
    const result = await startRfqPayment({ ...(await context(req)), orderIds: req.body?.orderIds, method: req.body?.method });
    res.status(200).json(new ApiResponse(200, result, result.paid ? 'Payment successful.' : 'Complete the payment to continue.'));
});

export const verify = asyncHandler(async (req, res) => {
    const result = await verifyRfqPayment({ ...(await context(req)), body: req.body });
    res.status(200).json(new ApiResponse(200, result, 'Payment successful. The order has been sent to the seller.'));
});
