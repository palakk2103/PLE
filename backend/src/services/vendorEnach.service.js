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
const NORMAL_MANDATE_LIMIT_INR = 2500000; // ₹25,00,000
const HIGH_VOLUME_MANDATE_LIMIT_INR = 10000000; // ₹1,00,00,000
const MANDATE_NOTICE_DAYS = 15;

export const getMandateLimitForVendor = (vendor) =>
    vendor?.turnoverClassification?.category === 'HIGH_VOLUME'
        ? HIGH_VOLUME_MANDATE_LIMIT_INR
        : NORMAL_MANDATE_LIMIT_INR;

const notifyVendorMandateStatus = async ({ vendor, status, reason, mandateNoticeExpiresAt }) => {
    if (!vendor?.email) return;
    const isRestricted = RESTRICTED_STATUSES.includes(status);
    const noticeDateStr = mandateNoticeExpiresAt
        ? new Date(mandateNoticeExpiresAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })
        : '15 days from today';
    const subject =
        status === 'ACTIVE'
            ? 'PLE eStore: e-NACH Mandate Activated — Selling Access Enabled'
            : `PLE eStore: 15-Day Notice — e-NACH Mandate ${status} (Action Required)`;

    const html =
        status === 'ACTIVE'
            ? `<p>Dear ${vendor.name},</p><p>Your e-NACH mandate for <strong>${vendor.storeName}</strong> is now <strong>ACTIVE</strong>. You may now publish listings and accept orders on PLE eStore.</p>`
            : `<p>Dear ${vendor.name},</p><p>Your e-NACH mandate for <strong>${vendor.storeName}</strong> is currently <strong>${status}</strong>${reason ? ` (${reason})` : ''}.</p><p>${isRestricted ? `<strong>15-Day Notice:</strong> Please restore or re-authorise your e-NACH mandate by <strong>${noticeDateStr}</strong>. If your mandate is not restored within the 15-day notice period, your selling access will be paused.` : ''} Please complete or restore your e-NACH mandate setup from your Vendor QMF Portal.</p>`;

    try {
        await sendEmail({ to: vendor.email, subject, html });
    } catch (err) {
        console.error('[VendorEnach] notification email failed:', err.message);
    }
};

export const getVendorMandate = async (vendorId) => {
    const [existingMandate, vendor] = await Promise.all([
        VendorEnachMandate.findOne({ vendorId }).lean(),
        Vendor.findById(vendorId)
            .select('bankAccounts bankDetails turnoverClassification')
            .lean(),
    ]);

    const autoMandateLimitInr = getMandateLimitForVendor(vendor);
    const uploadedBankAccounts = [];
    if (Array.isArray(vendor?.bankAccounts) && vendor.bankAccounts.length > 0) {
        vendor.bankAccounts.forEach((acc) => {
            uploadedBankAccounts.push({
                _id: acc._id,
                bankName: acc.bankName || '',
                accountNumberLast4: String(acc.accountNumber || '').slice(-4),
                ifscCode: String(acc.ifscCode || '').toUpperCase(),
                verificationStatus: acc.verificationStatus || 'pending',
                isPreferred: Boolean(acc.isPreferred),
            });
        });
    } else if (vendor?.bankDetails?.accountNumber) {
        uploadedBankAccounts.push({
            _id: 'primary',
            bankName: vendor.bankDetails.bankName || '',
            accountNumberLast4: String(vendor.bankDetails.accountNumber || '').slice(-4),
            ifscCode: String(vendor.bankDetails.ifscCode || '').toUpperCase(),
            verificationStatus: 'uploaded',
            isPreferred: true,
        });
    }

    const mandate = existingMandate || {
        vendorId,
        status: 'NOT_STARTED',
        provider: 'CONFIGURED_PROVIDER',
        mandateReference: '',
        maxAmountLimitInr: autoMandateLimitInr,
        statusHistory: [],
    };

    return {
        ...mandate,
        autoMandateLimitInr,
        uploadedBankAccounts,
    };
};

export const initiateMandateSetup = async (vendor, payload = {}) => {
    const reference =
        String(payload.mandateReference || '').trim() ||
        `ENACH-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    let mandate = await VendorEnachMandate.findOne({ vendorId: vendor._id });
    if (!mandate) {
        mandate = new VendorEnachMandate({ vendorId: vendor._id });
    }

    const mandateLimitInr = getMandateLimitForVendor(vendor);
    const uploadedList = Array.isArray(vendor.bankAccounts) && vendor.bankAccounts.length > 0
        ? vendor.bankAccounts
        : (vendor.bankDetails?.accountNumber ? [vendor.bankDetails] : []);

    const submittedLast4 = String(payload.accountNumberLast4 || '').trim().slice(-4);
    const submittedIfsc = String(payload.ifscCode || '').trim().toUpperCase();

    if (uploadedList.length > 0 && (submittedLast4 || submittedIfsc)) {
        const matched = uploadedList.find((acc) => {
            const accLast4 = String(acc.accountNumber || '').slice(-4);
            const accIfsc = String(acc.ifscCode || '').trim().toUpperCase();
            const last4Ok = !submittedLast4 || !accLast4 || accLast4 === submittedLast4;
            const ifscOk = !submittedIfsc || !accIfsc || accIfsc === submittedIfsc;
            return last4Ok && ifscOk;
        });
        if (!matched) {
            throw new ApiError(
                400,
                'e-NACH bank details must match the bank account uploaded on your vendor profile.'
            );
        }
    }

    const verifiedBank = (vendor.bankAccounts || []).find((a) => a.isPreferred && a.verificationStatus === 'approved')
        || (vendor.bankAccounts || []).find((a) => a.verificationStatus === 'approved')
        || (vendor.bankAccounts || []).find((a) => a.isPreferred)
        || uploadedList[0];

    mandate.provider = String(payload.provider || 'RAZORPAY').trim();
    mandate.mandateReference = reference;
    mandate.verifiedBankAccountId = verifiedBank?._id || mandate.verifiedBankAccountId || null;
    mandate.bankName = String(payload.bankName || verifiedBank?.bankName || vendor.bankDetails?.bankName || mandate.bankName || '').trim();
    mandate.accountNumberLast4 = String(payload.accountNumberLast4 || verifiedBank?.accountNumber || vendor.bankDetails?.accountNumber || mandate.accountNumberLast4 || '').slice(-4);
    mandate.ifscCode = String(payload.ifscCode || verifiedBank?.ifscCode || vendor.bankDetails?.ifscCode || mandate.ifscCode || '').trim().toUpperCase();
    mandate.maxAmountLimitInr = mandateLimitInr;

    let razorpayCheckout = null;
    try {
        razorpayCheckout = await createRazorpayEnachAuthorization({
            vendor,
            maxAmountLimitInr: mandateLimitInr,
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
        mandate.mandateNoticeIssuedAt = null;
        mandate.mandateNoticeExpiresAt = null;
        if (expiresAt) mandate.expiresAt = new Date(expiresAt);
    } else if (RESTRICTED_STATUSES.includes(status)) {
        const now = new Date();
        mandate.mandateNoticeIssuedAt = now;
        mandate.mandateNoticeExpiresAt = new Date(now.getTime() + MANDATE_NOTICE_DAYS * 24 * 60 * 60 * 1000);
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

    await notifyVendorMandateStatus({ vendor, status, reason, mandateNoticeExpiresAt: mandate.mandateNoticeExpiresAt });

    return mandate.toObject();
};
