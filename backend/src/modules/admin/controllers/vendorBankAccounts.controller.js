import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import { loadVendorWithAccounts, buildAccountsView, canSeeFullBankNumber, verifyBankAccount } from '../../../services/vendorBankAccounts.service.js';
import { logVendorAudit } from '../../../services/vendorAudit.service.js';

// GET /api/admin/vendors/:id/bank-accounts
// Every payout account of the vendor (full numbers for superadmin / account_team only; others see them masked), the preferred one,
// and the one that has received the most payouts highlighted.
export const getVendorBankAccounts = asyncHandler(async (req, res) => {
    const vendor = await loadVendorWithAccounts(req.params.id);
    const accounts = await buildAccountsView(vendor, { reveal: canSeeFullBankNumber(req.user?.role) });
    res.status(200).json(new ApiResponse(200, {
        vendor: { id: String(vendor._id), storeName: vendor.storeName || vendor.name },
        accounts,
        preferredId: accounts.find((a) => a.isPreferred)?.id || null,
        mostUsedId: accounts.find((a) => a.isMostUsed)?.id || null,
        totalPayouts: accounts.reduce((n, a) => n + a.paymentsReceived, 0),
        totalAmountPaid: Math.round(accounts.reduce((n, a) => n + a.amountReceived, 0) * 100) / 100,
    }, 'Vendor payout accounts fetched.'));
});

// PATCH /api/admin/vendors/:id/bank-accounts/:accountId/verify
export const verifyVendorBankAccount = asyncHandler(async (req, res) => {
    const { status, reason } = req.body || {};
    const { vendor, account } = await verifyBankAccount(req.params.id, req.params.accountId, { status, reason }, req.user?._id || req.user?.id);
    logVendorAudit({
        action: 'VENDOR_BANK_ACCOUNT_VERIFIED',
        vendorId: vendor._id,
        actorUserId: req.user?._id || req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
        actorUserType: 'admin',
        description: `Payout bank account ${status}`,
        metadata: { accountId: String(account._id), status, reason: reason || '' },
        req,
    });
    const accounts = await buildAccountsView(vendor, { reveal: canSeeFullBankNumber(req.user?.role) });
    res.status(200).json(new ApiResponse(200, { accounts }, `Payout account ${status}.`));
});
