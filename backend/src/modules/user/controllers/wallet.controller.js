import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import * as walletService from '../../../services/wallet.service.js';

// GET /api/user/wallet
export const getWallet = asyncHandler(async (req, res) => {
    const summary = await walletService.getWalletSummary(req.user.id);
    const { transactions } = await walletService.getTransactionHistory(req.user.id, { page: 1, limit: 50 });

    res.status(200).json(new ApiResponse(200, {
        balance: summary.balance,
        totalCredit: summary.totalCredit,
        totalDebit: summary.totalDebit,
        isFrozen: summary.isFrozen,
        currency: summary.currency,
        transactions
    }, 'Wallet fetched successfully.'));
});

// GET /api/user/wallet/summary
export const getWalletSummary = asyncHandler(async (req, res) => {
    const summary = await walletService.getWalletSummary(req.user.id);
    res.status(200).json(new ApiResponse(200, summary, 'Wallet summary fetched successfully.'));
});

// GET /api/user/wallet/transactions
export const getWalletTransactions = asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const category = req.query.category || null;

    const data = await walletService.getTransactionHistory(req.user.id, { page, limit, category });
    res.status(200).json(new ApiResponse(200, data, 'Wallet transaction history fetched successfully.'));
});

// Adding, transferring and withdrawing wallet money are deliberately not here. Top-ups go through
// routes/wallet.routes.js, which credits only what Razorpay confirms was paid.
