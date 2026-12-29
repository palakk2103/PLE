import crypto from 'crypto';
import User from '../../../models/User.model.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { isSmsEnabled, sendSmsOtp } from '../../../services/sms.service.js';

const EXPIRY_MINUTES = 10;
const RESEND_AFTER_MS = 60 * 1000;
const DAILY_LIMIT = 5; // every SMS costs money
const MAX_ATTEMPTS = 5;
const PHONE = /^[6-9][0-9]{9}$/;

const lastTen = (value) => String(value || '').replace(/\D/g, '').slice(-10);
const hashCode = (code) => crypto.createHash('sha256').update(String(code)).digest('hex');
const today = () => new Date().toISOString().slice(0, 10);
const FIELDS = '+phoneOtp';
const isVerifiedPhone = (user) => Boolean(user?.verifiedPhone) && user.verifiedPhone === lastTen(user.phone);

const assertNotTaken = async (phone, userId) => {
    const other = await User.exists({ _id: { $ne: userId }, role: 'customer', phone, verifiedPhone: phone });
    if (other) throw new ApiError(409, 'This mobile number is already verified on another account.');
};

// GET /api/user/auth/phone/status
export const getPhoneStatus = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).select('phone verifiedPhone').lean();
    if (!user) throw new ApiError(404, 'User not found.');
    res.status(200).json(new ApiResponse(200, {
        enabled: isSmsEnabled(),
        phone: lastTen(user.phone),
        verified: isVerifiedPhone(user),
    }, 'Phone status.'));
});

// POST /api/user/auth/phone/send-otp  { phone? }
export const sendPhoneOtp = asyncHandler(async (req, res) => {
    if (!isSmsEnabled()) throw new ApiError(503, 'Phone verification is not available yet.');
    const user = await User.findById(req.user.id).select(FIELDS);
    if (!user) throw new ApiError(404, 'User not found.');
    if (isVerifiedPhone(user)) throw new ApiError(400, 'Your phone number is already verified.');

    // A number already on the account is the one to verify; only support can change it.
    const phone = lastTen(user.phone) || lastTen(req.body?.phone);
    if (!PHONE.test(phone)) throw new ApiError(400, 'Please enter a valid 10-digit mobile number.');
    await assertNotTaken(phone, user._id);

    const state = user.phoneOtp || {};
    const wait = Math.ceil((RESEND_AFTER_MS - (Date.now() - new Date(state.sentAt || 0).getTime())) / 1000);
    if (wait > 0) throw new ApiError(429, `Please wait ${wait} seconds before asking for another code.`);
    const sentToday = state.day === today() ? state.count || 0 : 0;
    if (sentToday >= DAILY_LIMIT) throw new ApiError(429, 'You have reached today\'s limit for codes. Please try again tomorrow.');

    const otp = String(crypto.randomInt(100000, 1000000));
    // Counted before sending, so a failing provider cannot be hammered.
    user.phoneOtp = {
        hash: hashCode(otp),
        phone,
        expiresAt: new Date(Date.now() + EXPIRY_MINUTES * 60 * 1000),
        sentAt: new Date(),
        attempts: 0,
        day: today(),
        count: sentToday + 1,
    };
    await user.save({ validateBeforeSave: false });
    try {
        await sendSmsOtp(phone, otp, EXPIRY_MINUTES);
    } catch (err) {
        console.error(`[SMS] send failed: ${err.response?.data?.message || err.message}`);
        throw new ApiError(502, 'We could not send the SMS. Please try again in a minute.');
    }
    res.status(200).json(new ApiResponse(200, { phone }, 'Code sent by SMS.'));
});

// POST /api/user/auth/phone/verify  { otp }
export const verifyPhoneOtp = asyncHandler(async (req, res) => {
    const otp = String(req.body?.otp || '').trim();
    const user = await User.findOneAndUpdate(
        { _id: req.user.id, 'phoneOtp.hash': { $exists: true }, 'phoneOtp.attempts': { $lt: MAX_ATTEMPTS } },
        { $inc: { 'phoneOtp.attempts': 1 } }, // counted atomically, so parallel guesses cannot exceed the limit
        { new: true },
    ).select(FIELDS);
    if (!user) throw new ApiError(400, 'Please ask for a new code.');
    if (new Date(user.phoneOtp.expiresAt) < new Date()) throw new ApiError(400, 'The code has expired. Please ask for a new one.');
    if (hashCode(otp) !== user.phoneOtp.hash) throw new ApiError(400, 'Invalid code.');

    const { phone, day, count, sentAt } = user.phoneOtp;
    await assertNotTaken(phone, user._id);
    await User.updateOne(
        { _id: user._id },
        { $set: { phone, verifiedPhone: phone, phoneOtp: { day, count, sentAt } } },
    );
    res.status(200).json(new ApiResponse(200, { phone, verified: true }, 'Phone number verified.'));
});
