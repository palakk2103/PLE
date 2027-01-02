import Admin from '../../../models/Admin.model.js';
import ApiError from '../../../utils/ApiError.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import {
  getVendorPayoutDashboard,
  getAdminPayoutDashboard,
  processVendorPayoutLifecycle,
  initiateVendorPayoutAdmin,
  confirmVendorPayoutSettledAdmin,
  markVendorPayoutFailedAdmin,
  retryVendorPayoutAdmin,
  holdVendorPayoutAdmin,
  releaseVendorPayoutHoldAdmin,
  adjustVendorPayoutAdmin,
  applyPartialRefundOrDisputeToPayout,
} from '../../../services/vendorPayout.service.js';

export const requirePayoutAccess = asyncHandler(async (req, res, next) => {
  const actor = await Admin.findById(req.user.id).select('role payoutManager status isActive').lean();
  if (!actor || actor.isActive === false || actor.status === 'inactive' ||
      !(['admin', 'superadmin'].includes(actor.role) || (actor.role === 'account_team' && actor.payoutManager))) {
    throw new ApiError(403, 'Vendor payout management permission required.');
  }
  next();
});

export const getVendorPayoutsHandler = asyncHandler(async (req, res) => {
  const data = await getVendorPayoutDashboard(req.user.id);
  return res.status(200).json(new ApiResponse(200, data, 'Vendor payouts loaded.'));
});

export const getAdminPayoutsHandler = asyncHandler(async (req, res) => {
  const data = await getAdminPayoutDashboard(req.query);
  return res.status(200).json(new ApiResponse(200, data, 'Admin payouts loaded.'));
});

export const runPayoutLifecycleAdminHandler = asyncHandler(async (req, res) => {
  const summary = await processVendorPayoutLifecycle();
  return res.status(200).json(new ApiResponse(200, summary, 'Vendor payout lifecycle processed.'));
});

export const initiatePayoutAdminHandler = asyncHandler(async (req, res) => {
  const payout = await initiateVendorPayoutAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    paymentProviderRef: req.body?.paymentProviderRef,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout initiated (PAYOUT_PROCESSING).'));
});

export const confirmPayoutSettledAdminHandler = asyncHandler(async (req, res) => {
  const payout = await confirmVendorPayoutSettledAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    settledAmount: req.body?.settledAmount,
    bankSettlementRef: req.body?.bankSettlementRef,
    creditVerified: req.body?.creditVerified,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout settlement confirmed.'));
});

export const markPayoutFailedAdminHandler = asyncHandler(async (req, res) => {
  const payout = await markVendorPayoutFailedAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    failureReason: req.body?.failureReason,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout marked failed.'));
});

export const retryPayoutAdminHandler = asyncHandler(async (req, res) => {
  const payout = await retryVendorPayoutAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    paymentProviderRef: req.body?.paymentProviderRef,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout retry initiated.'));
});

export const holdPayoutAdminHandler = asyncHandler(async (req, res) => {
  const payout = await holdVendorPayoutAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    reason: req.body?.reason,
    holdAmount: req.body?.holdAmount,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout placed on hold.'));
});

export const releasePayoutHoldAdminHandler = asyncHandler(async (req, res) => {
  const payout = await releaseVendorPayoutHoldAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    reason: req.body?.reason,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Payout hold released.'));
});

export const adjustPayoutAdminHandler = asyncHandler(async (req, res) => {
  const payout = await adjustVendorPayoutAdmin({
    payoutId: req.params.payoutId,
    adminId: req.user.id,
    amountDelta: req.body?.amountDelta,
    reason: req.body?.reason,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Manual payout adjustment recorded.'));
});

export const partialRefundDisputeAdminHandler = asyncHandler(async (req, res) => {
  const payout = await applyPartialRefundOrDisputeToPayout({
    orderId: req.params.orderId,
    actorId: req.user.id,
    actorRole: 'admin',
    vendorId: req.body?.vendorId,
    productId: req.body?.productId,
    orderItemId: req.body?.orderItemId,
    holdAmount: req.body?.holdAmount,
    refundAmount: req.body?.refundAmount,
    reason: req.body?.reason,
  });
  return res.status(200).json(new ApiResponse(200, { payout }, 'Partial refund/dispute applied to payout.'));
});
