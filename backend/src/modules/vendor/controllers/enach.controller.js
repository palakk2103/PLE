import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import {
    getVendorMandate,
    initiateMandateSetup,
    verifyRazorpayEnachCheckout,
    handleRazorpayEnachWebhook,
} from '../../../services/vendorEnach.service.js';

export const getMyEnachMandate = asyncHandler(async (req, res) => {
    const mandate = await getVendorMandate(req.user.id);
    return res.status(200).json(new ApiResponse(200, { mandate }, 'e-NACH mandate status loaded.'));
});

export const setupMyEnachMandate = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const mandate = await initiateMandateSetup(vendor, req.body);
    return res.status(200).json(new ApiResponse(200, { mandate }, 'e-NACH mandate setup initiated.'));
});

export const verifyMyEnachMandate = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    const mandate = await verifyRazorpayEnachCheckout({
        vendor,
        razorpay_order_id: req.body.razorpay_order_id,
        razorpay_payment_id: req.body.razorpay_payment_id,
        razorpay_signature: req.body.razorpay_signature,
        tokenId: req.body.tokenId,
    });
    return res.status(200).json(new ApiResponse(200, { mandate }, 'Razorpay e-NACH mandate verified and activated.'));
});

export const razorpayEnachWebhook = asyncHandler(async (req, res) => {
    const rawBody = req.rawBody || JSON.stringify(req.body);
    const signature = req.headers['x-razorpay-signature'];
    const result = await handleRazorpayEnachWebhook({ rawBody, signature, event: req.body });
    return res.status(200).json(new ApiResponse(200, result, 'Webhook processed.'));
});
