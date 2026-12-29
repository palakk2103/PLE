import crypto from 'crypto';
import Razorpay from 'razorpay';
import ApiError from '../utils/ApiError.js';

// Razorpay's per-transaction ceiling (₹5,00,000) in rupees.
export const RAZORPAY_MAX_AMOUNT = 500000;

let clientOverride = null;

/** Tests only: replace the Razorpay client (pass null to restore the real one). */
export const __setRazorpayClientForTests = (client) => {
    clientOverride = client;
};

const getClient = () => clientOverride || new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET,
});

/**
 * Create a Razorpay order for `amount` rupees.
 * Returns the payload the browser checkout needs: { id, amount (paise), currency, key }.
 */
export const createRazorpayOrder = async (amount, { receipt, notes } = {}) => {
    const rupees = Math.round(Number(amount) * 100) / 100;
    if (!(rupees > 0)) throw new ApiError(400, 'Nothing to pay for this order.');
    if (rupees > RAZORPAY_MAX_AMOUNT) {
        throw new ApiError(400, `Online payment limit exceeded: ₹${rupees.toLocaleString('en-IN')} is above Razorpay's ₹5,00,000 per-transaction limit. Please contact support to split this order.`);
    }
    try {
        // getClient() is inside the try: missing keys make the SDK throw synchronously.
        const rzpOrder = await getClient().orders.create({
            amount: Math.round(rupees * 100),
            currency: 'INR',
            receipt: String(receipt || `rcpt_${Date.now()}`).slice(0, 40),
            ...(notes ? { notes } : {}),
        });
        return { id: rzpOrder.id, amount: rzpOrder.amount, currency: rzpOrder.currency || 'INR', key: process.env.RAZORPAY_KEY_ID };
    } catch (err) {
        const desc = err?.error?.description || err?.message || 'unknown error';
        console.error('Razorpay order creation failed:', desc);
        throw new ApiError(502, `Could not start online payment: ${desc}`);
    }
};

/** Constant-time check of Razorpay's checkout signature. */
export const isValidRazorpaySignature = (razorpayOrderId, razorpayPaymentId, signature) => {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret || !razorpayOrderId || !razorpayPaymentId || !signature) return false;
    const expected = crypto.createHmac('sha256', secret).update(`${razorpayOrderId}|${razorpayPaymentId}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Fetch payment info (method / card / bank). Never throws; returns null on failure. */
export const fetchRazorpayPayment = async (paymentId) => {
    try {
        return await getClient().payments.fetch(paymentId);
    } catch (err) {
        console.error('Failed to fetch payment details from Razorpay:', err?.message || err);
        return null;
    }
};

/** Fetch an order (amount, amount_paid, status, notes). Throws ApiError(502) if the gateway can't be reached. */
export const fetchRazorpayOrder = async (orderId) => {
    try {
        return await getClient().orders.fetch(orderId);
    } catch (err) {
        console.error('Failed to fetch order from Razorpay:', err?.error?.description || err?.message || err);
        throw new ApiError(502, 'Could not confirm the payment with the gateway. Please try again.');
    }
};

/** Payment attempts made against one gateway order. */
export const fetchRazorpayOrderPayments = async (orderId) => {
    try {
        const result = await getClient().orders.fetchPayments(orderId);
        return result?.items || [];
    } catch (err) {
        console.error('Failed to fetch payments from Razorpay:', err?.error?.description || err?.message || err);
        throw new ApiError(502, 'Could not confirm the payment with the gateway. Please try again.');
    }
};

/**
 * Constant-time check of a webhook's X-Razorpay-Signature: HMAC-SHA256 of the exact raw body with
 * RAZORPAY_WEBHOOK_SECRET (the secret set on the webhook in the Razorpay dashboard).
 * Returns false when the secret is not configured: an unsigned webhook is never trusted.
 */
export const isValidWebhookSignature = (rawBody, signature) => {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature || rawBody == null) return false;
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(signature));
    return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/** Refund `amount` rupees of a captured payment. Throws the gateway error so the caller can fall back. */
export const refundRazorpayPayment = async (paymentId, amount, notes = {}) => {
    const rupees = Math.round(Number(amount) * 100) / 100;
    return getClient().payments.refund(paymentId, { amount: Math.round(rupees * 100), speed: 'optimum', notes });
};

/**
 * Create a Razorpay customer + e-Mandate (e-NACH) authorization order.
 * Returns null if RAZORPAY_KEY_ID/SECRET are not configured (e.g. offline tests).
 */
export const createRazorpayEnachAuthorization = async ({ vendor, maxAmountLimitInr = 100000, receipt }) => {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
        return null;
    }
    const client = getClient();
    const customer = await client.customers.create({
        name: vendor.businessName || vendor.storeName || vendor.name,
        email: vendor.email,
        contact: vendor.phone || undefined,
        fail_existing: '0',
    });
    const maxPaise = Math.round(Number(maxAmountLimitInr || 100000) * 100);
    const order = await client.orders.create({
        amount: 0,
        currency: 'INR',
        method: 'emandate',
        customer_id: customer.id,
        receipt: String(receipt || `enach_${Date.now()}`).slice(0, 40),
        payment_capture: 1,
        token: {
            auth_type: 'netbanking',
            max_amount: maxPaise,
            expire_at: Math.floor(Date.now() / 1000) + 10 * 365 * 24 * 60 * 60, // 10 years
        },
        notes: {
            vendorId: String(vendor._id),
            purpose: 'PLE_QMF_ENACH_MANDATE',
        },
    });
    return {
        key: process.env.RAZORPAY_KEY_ID,
        customerId: customer.id,
        orderId: order.id,
        currency: 'INR',
    };
};
