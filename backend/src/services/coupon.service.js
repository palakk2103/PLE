import Coupon from '../models/Coupon.model.js';
import ApiError from '../utils/ApiError.js';

/**
 * Validate a coupon code against a cart total
 * @param {string} code - Coupon code
 * @param {number} cartTotal - Cart subtotal
 * @returns {{ coupon, discount }}
 */
export const validateCoupon = async (code, cartTotal) => {
    const coupon = await Coupon.findOne({ code: code.toUpperCase(), isActive: true });
    if (!coupon) throw new ApiError(400, 'Invalid coupon code.');
    if (coupon.startsAt && coupon.startsAt > Date.now()) throw new ApiError(400, 'Coupon is not active yet.');
    if (coupon.expiresAt && coupon.expiresAt < Date.now()) throw new ApiError(400, 'Coupon has expired.');
    if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw new ApiError(400, 'Coupon usage limit reached.');
    if (cartTotal < coupon.minOrderValue) throw new ApiError(400, `Minimum order value for this coupon is ₹${coupon.minOrderValue}.`);

    let discount = 0;
    if (coupon.type === 'percentage') {
        discount = (cartTotal * coupon.value) / 100;
        if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
    } else if (coupon.type === 'fixed') {
        discount = coupon.value;
    }

    return { coupon, discount: parseFloat(discount.toFixed(2)) };
};

/**
 * How many times this customer has used the coupon. Cancelled orders do not count.
 */
export const countUserCouponUses = async (userId, code, session = null) => {
    if (!userId || !code) return 0;
    const Order = (await import('../models/Order.model.js')).default;
    return Order.countDocuments({
        userId,
        couponCode: String(code).toUpperCase(),
        status: { $ne: 'cancelled' },
        isDeleted: { $ne: true },
    }).session(session);
};

/**
 * Throws if the customer has already used the coupon as many times as it allows.
 */
export const assertPerUserCouponLimit = async (coupon, userId, session = null) => {
    const limit = Number(coupon?.perUserLimit);
    if (!userId || !Number.isInteger(limit) || limit <= 0) return;
    const used = await countUserCouponUses(userId, coupon.code, session);
    if (used >= limit) {
        throw new ApiError(400, limit === 1
            ? 'You have already used this coupon.'
            : `You can use this coupon only ${limit} times.`);
    }
};

/**
 * Gives back the coupon use of a cancelled order. Runs at most once per order.
 */
export const releaseCouponUsage = async (orderId, session = null) => {
    const Order = (await import('../models/Order.model.js')).default;
    const order = await Order.findOneAndUpdate(
        { _id: orderId, couponCode: { $nin: [null, ''] }, couponUsageReleased: { $ne: true } },
        { $set: { couponUsageReleased: true } },
        { new: true, session }
    ).select('couponCode');
    if (!order) return false;
    await Coupon.updateOne(
        { code: String(order.couponCode).toUpperCase(), usedCount: { $gt: 0 } },
        { $inc: { usedCount: -1 } },
        { session }
    );
    return true;
};

/**
 * Increment coupon usage count
 */
export const incrementCouponUsage = async (couponId) => {
    await Coupon.findByIdAndUpdate(couponId, { $inc: { usedCount: 1 } });
};
