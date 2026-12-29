import crypto from 'crypto';
import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import { isSmsEnabled, sendSmsOtp } from './sms.service.js';

/**
 * Mobile OTP for a vendor application (KYC specification, sections 1 and 11). It exists only while
 * an SMS provider is configured (see sms.service.js): without one nobody is asked, and approval
 * does not wait for it.
 */

const EXPIRY_MINUTES = 10;
const RESEND_AFTER_MS = 60 * 1000;
const DAILY_LIMIT = 5; // every SMS costs money
const MAX_ATTEMPTS = 5;

const lastTen = (value) => String(value || '').replace(/\D/g, '').slice(-10);
const hashCode = (vendorId, code) =>
    crypto.createHmac('sha256', `vendor-phone|${process.env.JWT_SECRET}`).update(`${vendorId}|${code}`).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);

/** Verified only while the number that was proven is still the number on the account. */
export const isPhoneVerified = (vendor) => Boolean(vendor?.verifiedPhone) && vendor.verifiedPhone === lastTen(vendor.phone);

/** null when SMS is off. */
export const mobileView = (vendor) => (isSmsEnabled()
    ? { phone: lastTen(vendor.phone), verified: isPhoneVerified(vendor) }
    : null);

export const sendVendorPhoneCode = async (vendorId, requestedPhone) => {
    if (!isSmsEnabled()) throw new ApiError(503, 'Mobile verification is not available yet.');
    const vendor = await Vendor.findById(vendorId).select('phone verifiedPhone status +phoneOtp').lean();
    if (!vendor || vendor.status !== 'pending') throw new ApiError(409, 'This application is no longer open. Refresh the page to see its status.');
    if (isPhoneVerified(vendor)) throw new ApiError(400, 'Your mobile number is already verified.');

    const phone = lastTen(requestedPhone || vendor.phone);
    if (!/^[6-9]\d{9}$/.test(phone)) throw new ApiError(400, 'Enter a valid 10-digit mobile number.');

    const state = vendor.phoneOtp || {};
    const wait = Math.ceil((RESEND_AFTER_MS - (Date.now() - new Date(state.sentAt || 0).getTime())) / 1000);
    if (wait > 0) throw new ApiError(429, `Please wait ${wait} seconds before asking for another code.`);
    const sentToday = state.day === today() ? state.count || 0 : 0;
    if (sentToday >= DAILY_LIMIT) throw new ApiError(429, 'You have reached today\'s limit for codes. Please try again tomorrow.');

    const otp = String(crypto.randomInt(100000, 1000000));
    // Counted before sending, and only if no other request got here first
    const claimed = await Vendor.updateOne(
        { _id: vendorId, 'phoneOtp.sentAt': state.sentAt || null },
        { $set: { phoneOtp: {
            hash: hashCode(vendorId, otp),
            phone,
            expiresAt: new Date(Date.now() + EXPIRY_MINUTES * 60 * 1000),
            sentAt: new Date(),
            attempts: 0,
            day: today(),
            count: sentToday + 1,
        } } },
    );
    if (!claimed.modifiedCount) throw new ApiError(429, 'A code was just requested. Please wait a minute.');

    try {
        await sendSmsOtp(phone, otp, EXPIRY_MINUTES);
    } catch (err) {
        console.error(`[SMS] vendor code send failed: ${err.response?.data?.message || err.message}`);
        throw new ApiError(502, 'We could not send the SMS. Please try again in a minute.');
    }
    return phone;
};

export const verifyVendorPhoneCode = async (vendorId, code) => {
    const otp = String(code || '').trim();
    const vendor = await Vendor.findOneAndUpdate(
        { _id: vendorId, status: 'pending', 'phoneOtp.hash': { $exists: true }, 'phoneOtp.attempts': { $lt: MAX_ATTEMPTS } },
        { $inc: { 'phoneOtp.attempts': 1 } }, // counted atomically, so parallel guesses cannot exceed the limit
        { new: true },
    ).select('+phoneOtp').lean();
    if (!vendor) throw new ApiError(400, 'Please ask for a new code.');
    if (new Date(vendor.phoneOtp.expiresAt) < new Date()) throw new ApiError(400, 'The code has expired. Please ask for a new one.');
    if (hashCode(vendorId, otp) !== vendor.phoneOtp.hash) throw new ApiError(400, 'That code is not correct.');

    const { phone, day, count, sentAt } = vendor.phoneOtp;
    const used = await Vendor.updateOne(
        { _id: vendorId, 'phoneOtp.hash': vendor.phoneOtp.hash },
        { $set: { phone, verifiedPhone: phone, phoneOtp: { day, count, sentAt } } },
    );
    if (!used.modifiedCount) throw new ApiError(400, 'Please ask for a new code.');
};
