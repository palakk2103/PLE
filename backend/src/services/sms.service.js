/**
 * Delivers one-time codes by SMS. Switched on by SMS_PROVIDER:
 *   msg91  needs MSG91_AUTH_KEY and MSG91_OTP_TEMPLATE_ID (a DLT-approved template containing ##OTP##)
 *   log    prints the code in the server console, for local testing only
 * Without it, phone verification stays hidden.
 */
import axios from 'axios';

const provider = () => {
    const name = String(process.env.SMS_PROVIDER || '').trim().toLowerCase();
    if (name === 'msg91') {
        return process.env.MSG91_AUTH_KEY && process.env.MSG91_OTP_TEMPLATE_ID ? name : '';
    }
    return name === 'log' && process.env.NODE_ENV !== 'production' ? name : '';
};

export const isSmsEnabled = () => Boolean(provider());

/** @param {string} phone 10-digit Indian mobile number */
export const sendSmsOtp = async (phone, otp, expiryMinutes) => {
    const name = provider();
    if (!name) throw new Error('SMS is not configured.');
    if (name === 'log') {
        console.log(`[SMS] code for ${phone}: ${otp}`);
        return;
    }
    // https://docs.msg91.com/otp/sendotp
    const { data } = await axios.post(
        `${process.env.MSG91_BASE_URL || 'https://control.msg91.com'}/api/v5/otp`,
        {},
        {
            params: {
                template_id: process.env.MSG91_OTP_TEMPLATE_ID,
                mobile: `91${phone}`,
                otp,
                otp_expiry: expiryMinutes,
                realTimeResponse: 1,
            },
            headers: { authkey: process.env.MSG91_AUTH_KEY },
            timeout: 15000,
        },
    );
    // MSG91 reports some failures with HTTP 200, so the body decides.
    if (data?.type !== 'success') throw new Error(data?.message || 'The SMS provider rejected the message.');
};
