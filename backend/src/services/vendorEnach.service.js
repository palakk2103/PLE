import crypto from 'crypto';
import Vendor from '../models/Vendor.model.js';
import VendorEnachMandate from '../models/VendorEnachMandate.model.js';
import ApiError from '../utils/ApiError.js';
import { sendEmail } from './email.service.js';
import {
    createRazorpayEnachAuthorization,
    isValidRazorpaySignature,
    isValidWebhookSignature,
    fetchRazorpayPayment,
} from './razorpay.service.js';

const RESTRICTED_STATUSES = ['REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'];

const notifyVendorMandateStatus = async ({ vendor, status, reason }) => {
    if (!vendor?.email) return;
    const isRestricted = RESTRICTED_STATUSES.includes(status);
    const subject =
        status === 'ACTIVE'
            ? 'PLE eStore: e-NACH Mandate Activated — Selling Access Enabled'
            : `PLE eStore: Action Required — e-NACH Mandate ${status}`;

    const html =
        status === 'ACTIVE'
            ? `<p>Dear ${vendor.name},</p><p>Your e-NACH mandate for <strong>${vendor.storeName}</strong> is now <strong>ACTIVE</strong>. You may now publish listings and accept orders on PLE eStore.</p>`
            : `<p>Dear ${vendor.name},</p><p>Your e-NACH mandate for <strong>${vendor.storeName}</strong> is currently <strong>${status}</strong>${reason ? ` (${reason})` : ''}.</p><p>${isRestricted ? 'Your selling access is restricted until an active e-NACH mandate is restored.' : ''} Please complete or restore your e-NACH mandate setup from your Vendor Dashboard.</p>`;

    try {
        await sendEmail({ to: vendor.email, subject, html });
    } catch (err) {
        console.error('[VendorEnach] notification email failed:', err.message);
    }
};

export const getVendorMandate = async (vendorId) => {
    let mandate = await VendorEnachMandate.findOne({ vendorId }).lean();
    if (!mandate) {
        mandate = {
            vendorId,
            status: 'NOT_STARTED',
            provider: 'CONFIGURED_PROVIDER',
            mandateReference: '',
            statusHistory: [],
        };
    }
    return mandate;
};

export const initiateMandateSetup = async (vendor, payload = {}) => {
    const reference =
        String(payload.mandateReference || '').trim() ||
        `ENACH-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    let mandate = await VendorEnachMandate.findOne({ vendorId: vendor._id });
    if (!mandate) {
        mandate = new VendorEnachMandate({ vendorId: vendor._id });
    }

    mandate.provider = String(payload.provider || 'RAZORPAY').trim();
    mandate.mandateReference = reference;
    mandate.bankName = String(payload.bankName || mandate.bankName || '').trim();
    mandate.accountNumberLast4 = String(payload.accountNumberLast4 || mandate.accountNumberLast4 || '').slice(-4);
    mandate.ifscCode = String(payload.ifscCode || mandate.ifscCode || '').trim().toUpperCase();
    if (payload.maxAmountLimitInr !== undefined) {
        mandate.maxAmountLimitInr = Number(payload.maxAmountLimitInr);
    }

    let razorpayCheckout = null;
    try {
        razorpayCheckout = await createRazorpayEnachAuthorization({
            vendor,
            maxAmountLimitInr: mandate.maxAmountLimitInr || 100000,
            receipt: reference,
        });
        if (razorpayCheckout) {
            mandate.providerCustomerId = razorpayCheckout.customerId;
            mandate.mandateReference = razorpayCheckout.orderId;
        }
    } catch (err) {
        console.error('[VendorEnach] Razorpay e-Mandate order creation failed:', err.message);
    }

    mandate.status = 'PENDING';
    mandate.registeredAt = new Date();
    mandate.failureReason = '';
    mandate.statusHistory.push({
        status: 'PENDING',
        reason: 'Razorpay e-NACH mandate setup initiated by vendor',
        changedBy: vendor._id,
        changedAt: new Date(),
    });
    await mandate.save();

    await Vendor.updateOne(
        { _id: vendor._id },
        { $set: { enachMandateStatus: 'PENDING', enachMandateId: mandate._id } }
    );

    return { ...mandate.toObject(), razorpayCheckout };
};

export const verifyRazorpayEnachCheckout = async ({
    vendor,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    tokenId,
}) => {
    if (!isValidRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
        throw new ApiError(400, 'Invalid Razorpay e-NACH signature.');
    }

    let resolvedTokenId = tokenId || '';
    if (!resolvedTokenId && razorpay_payment_id) {
        const payment = await fetchRazorpayPayment(razorpay_payment_id);
        resolvedTokenId = payment?.token_id || '';
    }

    return updateMandateStatus({
        vendorId: vendor._id,
        status: 'ACTIVE',
        mandateReference: razorpay_order_id,
        providerTokenId: resolvedTokenId || razorpay_payment_id,
        reason: 'Razorpay e-NACH mandate verified',
        actorId: vendor._id,
    });
};

export const handleRazorpayEnachWebhook = async ({ rawBody, signature, event }) => {
    if (!isValidWebhookSignature(rawBody, signature)) {
        throw new ApiError(401, 'Invalid Razorpay webhook signature.');
    }

    const eventName = event?.event || '';
    const tokenEntity = event?.payload?.token?.entity;
    const paymentEntity = event?.payload?.payment?.entity;

    const statusMap = {
        'token.confirmed': 'ACTIVE',
        'token.rejected': 'REJECTED',
        'token.paused': 'INACTIVE',
        'token.cancelled': 'REVOKED',
    };

    const mappedStatus = statusMap[eventName];
    if (mappedStatus && tokenEntity) {
        const mandate = await VendorEnachMandate.findOne({
            $or: [
                { providerTokenId: tokenEntity.id },
                { providerCustomerId: tokenEntity.customer_id },
            ],
        });
        if (mandate) {
            await updateMandateStatus({
                vendorId: mandate.vendorId,
                status: mappedStatus,
                providerTokenId: tokenEntity.id,
                reason: `Razorpay webhook: ${eventName}`,
            });
            return { handled: true, event: eventName, status: mappedStatus };
        }
    }

    return { handled: false, event: eventName, paymentId: paymentEntity?.id || null };
};

export const updateMandateStatus = async ({
    vendorId,
    status,
    mandateReference,
    providerTokenId,
    reason = '',
    expiresAt = null,
    actorId = null,
}) => {
    const allowed = ['PENDING', 'ACTIVE', 'REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'];
    if (!allowed.includes(status)) {
        throw new ApiError(400, `Invalid e-NACH mandate status: ${status}`);
    }

    const vendor = await Vendor.findById(vendorId);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    let mandate = await VendorEnachMandate.findOne({ vendorId });
    if (!mandate) {
        mandate = new VendorEnachMandate({ vendorId });
    }

    if (mandateReference) mandate.mandateReference = String(mandateReference).trim();
    if (providerTokenId) mandate.providerTokenId = String(providerTokenId).trim();
    mandate.status = status;
    mandate.failureReason = RESTRICTED_STATUSES.includes(status) ? String(reason || '').trim() : '';

    if (status === 'ACTIVE') {
        mandate.activatedAt = new Date();
        if (expiresAt) mandate.expiresAt = new Date(expiresAt);
    }

    mandate.statusHistory.push({
        status,
        reason: String(reason || '').trim(),
        changedBy: actorId,
        changedAt: new Date(),
    });
    await mandate.save();

    vendor.enachMandateStatus = status;
    vendor.enachMandateId = mandate._id;
    await vendor.save();

    await notifyVendorMandateStatus({ vendor, status, reason });

    return mandate.toObject();
};
