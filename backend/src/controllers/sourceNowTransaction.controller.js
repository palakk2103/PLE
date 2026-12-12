import mongoose from 'mongoose';
import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import ProductRequest from '../models/ProductRequest.model.js';
import {
    transactionView, customerConfirm, vendorConfirm, requestCancellation, respondToCancellation,
    adminDecideCancellation, raiseDispute, resolveDispute, getTerms, saveTerms,
} from '../services/sourceNowTransaction.service.js';
import { startPayment, verifyCheckoutPayment, handleRazorpayWebhook } from '../services/sourceNowPayment.service.js';

/**
 * SourceNow Transaction Box endpoints (Procurement Requirements §8, §11, §12.2).
 * Every handler re-checks who the caller is against the ticket: access is enforced here,
 * not by what the screens show.
 */

const byRequestId = (id) => {
    const or = [{ requestId: id }];
    if (mongoose.isValidObjectId(id)) or.push({ _id: id });
    return { $or: or };
};

const actorId = (req) => req.user._id || req.user.id;

/** The ticket, if the caller is a party to it (customer owner / the vendor working on it / admin). */
const loadForRole = async (req, role) => {
    const request = await ProductRequest.findOne(byRequestId(req.params.id));
    if (!request) throw new ApiError(404, 'SourceNow request not found.');
    if (role === 'customer' && String(request.userId) !== String(actorId(req))) {
        throw new ApiError(404, 'SourceNow request not found.');
    }
    if (role === 'vendor' && String(request.acceptedVendorId || '') !== String(actorId(req))) {
        throw new ApiError(403, 'Only the vendor working on this SourceNow request can open its Transaction Box.');
    }
    return request;
};

const respond = async (res, request, role, message) =>
    res.status(200).json(new ApiResponse(200, await transactionView(request, role), message));

// ── shared by customer + vendor ─────────────────────────────────────────────
const getTransaction = (role) => asyncHandler(async (req, res) => {
    const request = await loadForRole(req, role);
    await respond(res, request, role, 'Transaction fetched.');
});

const cancel = (role) => asyncHandler(async (req, res) => {
    const request = await loadForRole(req, role);
    const { effect } = await requestCancellation(request, { role, actorId: actorId(req), reason: req.body?.reason, category: req.body?.category });
    await respond(res, request, role, effect === 'CANCELLED' ? 'Request withdrawn.' : 'Cancellation requested. It needs the other party\'s agreement or PLE approval.');
});

const cancellationResponse = (role) => asyncHandler(async (req, res) => {
    const request = await loadForRole(req, role);
    const updated = await respondToCancellation(request, { role, actorId: actorId(req), agree: req.body?.agree === true });
    await respond(res, updated, role, req.body?.agree === true ? 'Cancellation agreed.' : 'Cancellation declined.');
});

const dispute = (role) => asyncHandler(async (req, res) => {
    const request = await loadForRole(req, role);
    await raiseDispute(request, { role, actorId: actorId(req), reason: req.body?.reason });
    await respond(res, request, role, 'Dispute raised. PLE Admin will review it.');
});

// ── customer ────────────────────────────────────────────────────────────────
export const customerGetTransaction = getTransaction('customer');
export const customerConfirmTransaction = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'customer');
    await customerConfirm(request, req.user, req.body || {});
    await respond(res, request, 'customer', 'You confirmed the final proposal. Waiting for the vendor to confirm.');
});
// Payment of the locked terms (§12.3): amount and instalment come from the server, never the client.
export const customerStartPayment = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'customer');
    const payment = await startPayment(request, req.user, { companyPoId: req.body?.companyPoId });
    res.status(200).json(new ApiResponse(200, payment, `Pay the ${payment.instalment === 'BALANCE' ? 'balance' : payment.instalment === 'ADVANCE' ? 'advance' : 'amount'} to continue.`));
});
export const customerVerifyPayment = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'customer');
    const { request: updated, alreadyVerified } = await verifyCheckoutPayment(request, req.body);
    await respond(res, updated, 'customer', alreadyVerified ? 'Payment already recorded.' : 'Payment received.');
});
export const customerCancel = cancel('customer');
export const customerCancellationResponse = cancellationResponse('customer');
export const customerDispute = dispute('customer');

// ── vendor ──────────────────────────────────────────────────────────────────
export const vendorGetTransaction = getTransaction('vendor');
export const vendorConfirmTransaction = asyncHandler(async (req, res) => {
    const found = await loadForRole(req, 'vendor');
    const request = await vendorConfirm(found.requestId, actorId(req), req.body || {});
    await respond(res, request, 'vendor', 'Transaction confirmed by both parties. Purchase Order issued.');
});
export const vendorCancel = cancel('vendor');
export const vendorCancellationResponse = cancellationResponse('vendor');
export const vendorDispute = dispute('vendor');

// ── admin ───────────────────────────────────────────────────────────────────
export const adminGetTransaction = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'admin');
    await respond(res, request, 'admin', 'Transaction fetched.');
});
export const adminCancellationDecision = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'admin');
    const updated = await adminDecideCancellation(request, { adminId: actorId(req), approve: req.body?.approve === true, note: req.body?.note });
    await respond(res, updated, 'admin', req.body?.approve === true ? 'Cancellation approved.' : 'Cancellation rejected.');
});
export const adminDisputeResolution = asyncHandler(async (req, res) => {
    const request = await loadForRole(req, 'admin');
    const updated = await resolveDispute(request, { adminId: actorId(req), resolution: req.body?.resolution, note: req.body?.note });
    await respond(res, updated, 'admin', 'Dispute resolved.');
});
export const adminGetTerms = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await getTerms(), 'SourceNow terms fetched.'));
});
export const adminUpdateTerms = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await saveTerms(req.body || {}, actorId(req)), 'SourceNow terms saved.'));
});

// ── Razorpay webhook (no user auth: the HMAC signature over the raw body is the authentication) ──
export const razorpayWebhook = async (req, res) => {
    const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : (req.rawBody ?? '');
    try {
        const result = await handleRazorpayWebhook({
            rawBody,
            signature: req.get('x-razorpay-signature'),
            eventId: req.get('x-razorpay-event-id'),
        });
        res.status(200).json({ ok: true, ...result });
    } catch (err) {
        const status = err?.statusCode || 500;
        if (status >= 500) console.error('[RazorpayWebhook] processing failed:', err?.message || err);
        // 4xx: not ours / not signed, Razorpay should not retry. 5xx: Razorpay retries the delivery.
        res.status(status).json({ ok: false, message: status >= 500 ? 'Webhook processing failed.' : err.message });
    }
};
