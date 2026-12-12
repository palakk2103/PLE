import RazorpayCheckout from 'react-native-razorpay';
import { RAZORPAY_KEY_ID } from '../config';

/**
 * Razorpay's native checkout sheet: the app's counterpart of the web's
 * `new window.Razorpay(options).open()`. Screens pass the same options the
 * web builds (order_id, amount, currency, name, description, prefill, notes)
 * and get back the gateway's response:
 *   { razorpay_order_id, razorpay_payment_id, razorpay_signature }
 * to verify with the server exactly as the web's `handler` does.
 *
 * Rejects with { cancelled: true } when the customer closes the sheet, or an
 * Error carrying the gateway's reason when the payment fails.
 */
const BRAND = '#AE020B';

/** Prefill from the signed-in account, so the sheet does not ask again. */
function accountPrefill() {
  try {
    const user = JSON.parse(localStorage.getItem('auth-storage') || 'null')?.state?.user;
    if (!user) return {};
    const phone = user.phone || user.mobile || user.phoneNumber;
    return {
      ...(user.name ? { name: user.name } : {}),
      ...(user.email ? { email: user.email } : {}),
      ...(phone ? { contact: String(phone).replace(/\D/g, '').slice(-10) } : {}),
    };
  } catch {
    return {};
  }
}

/** The SDK's error description is sometimes a JSON string with the real reason inside. */
function parseDescription(err) {
  const d = err?.description;
  if (!d) return err?.message || '';
  try {
    const parsed = JSON.parse(d);
    return parsed?.error?.description || parsed?.description || d;
  } catch {
    return d;
  }
}

export async function openRazorpayCheckout(options = {}) {
  try {
    return await RazorpayCheckout.open({
      key: options.key || RAZORPAY_KEY_ID,
      currency: 'INR',
      name: 'PLE',
      theme: { color: BRAND },
      ...options,
      prefill: { ...accountPrefill(), ...(options.prefill || {}) },
    });
  } catch (err) {
    // Code 0 (2 on some SDK versions) is the customer closing the sheet.
    const desc = parseDescription(err);
    if (err?.code === 0 || err?.code === 2 || /cancel/i.test(desc)) {
      const cancelled = new Error('Payment cancelled');
      cancelled.cancelled = true;
      throw cancelled;
    }
    throw new Error(desc || 'Payment failed');
  }
}

export default openRazorpayCheckout;
