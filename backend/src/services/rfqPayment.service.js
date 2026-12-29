/**
 * Online payment of RFQ orders (single and multi-item). One payment (Razorpay or the company
 * wallet) can cover several orders, e.g. every seller awarded on a multi-item RFQ.
 *
 * Until it is paid an order is `awaitingPayment`: the seller does not see it, no stock is taken
 * and it cannot move forward. afterOrderPaid() releases it.
 */
import mongoose from 'mongoose';
import Order from '../models/Order.model.js';
import ApiError from '../utils/ApiError.js';
import { assertNoBlockedProducts } from '../utils/productVisibility.js';
import { createRazorpayOrder, isValidRazorpaySignature, fetchRazorpayPayment } from './razorpay.service.js';
import { afterOrderPaid, claimOrderPaid, refundPaymentOnCancelledOrder, recordGatewayCharges } from './orderPaymentEffects.service.js';
import * as walletService from './wallet.service.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const sum = (orders) => round2(orders.reduce((s, o) => s + o.total, 0));

export const listAwaitingPayment = (companyId) => Order.find({ companyId, awaitingPayment: true, status: { $ne: 'cancelled' } })
    .select('orderId total subtotal tax shipping items.name items.quantity items.price vendorItems.vendorName shippingAddress companyPo.poNumber createdAt')
    .sort({ createdAt: -1 })
    .lean();

const payableOrders = async (companyId, orderIds, session = null) => {
    const ids = [...new Set((Array.isArray(orderIds) ? orderIds : []).map(String))];
    if (!ids.length || !ids.every((id) => mongoose.isValidObjectId(id))) throw new ApiError(400, 'Choose the orders to pay.');
    const orders = await Order.find({ _id: { $in: ids }, companyId, awaitingPayment: true, status: { $ne: 'cancelled' } }).session(session);
    if (orders.length !== ids.length) throw new ApiError(409, 'Some of these orders are no longer awaiting payment. Refresh and try again.');
    await assertNoBlockedProducts(orders.flatMap((o) => o.items.map((i) => i.productId)), session);
    return orders;
};

const payWithWallet = async ({ companyId, orderIds, userId }) => {
    const session = await mongoose.startSession();
    let paid = [];
    try {
        await session.withTransaction(async () => {
            paid = [];
            const orders = await payableOrders(companyId, orderIds, session);
            for (const order of orders) {
                const { transaction } = await walletService.debitWallet({
                    userId, amount: order.total, category: 'order_payment', description: `Payment for order ${order.orderId}`, orderId: order._id, session,
                });
                const updated = await Order.findOneAndUpdate(
                    { _id: order._id, paymentStatus: { $ne: 'paid' }, status: { $ne: 'cancelled' } },
                    { $set: { paymentStatus: 'paid', paymentMethod: 'wallet', walletAmountUsed: order.total, walletTransactionId: transaction._id } },
                    { new: true, session }
                );
                if (!updated) throw new ApiError(409, `Order ${order.orderId} is already paid or cancelled.`);
                paid.push(updated);
            }
        });
    } finally {
        await session.endSession();
    }
    for (const order of paid) await afterOrderPaid(order, { note: 'Paid from the company wallet' });
    return { paid: true, method: 'wallet', total: sum(paid) };
};

export const startRfqPayment = async ({ companyId, orderIds, method, userId }) => {
    if (method === 'wallet') return payWithWallet({ companyId, orderIds, userId });
    const orders = await payableOrders(companyId, orderIds);
    const total = sum(orders);
    const rzp = await createRazorpayOrder(total, {
        receipt: `rcpt_rfq_${orders[0].orderId}`,
        notes: { kind: 'rfq', orders: orders.map((o) => o.orderId).join(',').slice(0, 250) },
    });
    for (const order of orders) {
        await Order.updateOne(
            { _id: order._id, paymentStatus: { $ne: 'paid' } },
            { $set: { paymentStatus: 'pending', paymentMethod: 'card', paymentDetails: { razorpayOrderId: rzp.id, amount: order.total, status: 'created', gatewayName: 'Razorpay' } } }
        );
    }
    return { paid: false, method: 'razorpay', total, razorpayOrder: rzp };
};

/** Marks every order of one gateway payment as paid, once. Used by checkout verify and the webhook. */
export const captureRfqPayment = async ({ orders, razorpayOrderId, razorpayPaymentId, signature, payment, userId }) => {
    let claimed = 0;
    for (const order of orders) {
        const paid = await claimOrderPaid(order._id, {
            razorpayOrderId, razorpayPaymentId, razorpaySignature: signature,
            amount: order.total, status: 'captured', gatewayName: 'Razorpay',
            paymentMethod: payment?.method || 'card', transactionTime: new Date(),
        });
        if (paid) {
            if (!claimed) await recordGatewayCharges(paid._id, payment);
            claimed += 1;
            await afterOrderPaid(paid);
        } else if ((await Order.findById(order._id).select('status').lean())?.status === 'cancelled') {
            // Refunds this order's share; it always throws, and the other orders must still be paid.
            await refundPaymentOnCancelledOrder(order._id, razorpayPaymentId, userId).catch((e) => console.warn('[RfqPayment]', e.message));
        }
    }
    return claimed;
};

export const verifyRfqPayment = async ({ companyId, userId, body }) => {
    const { razorpay_payment_id: paymentId, razorpay_order_id: rzpOrderId, razorpay_signature: signature } = body || {};
    if (!paymentId || !rzpOrderId || !signature) throw new ApiError(400, 'Missing payment parameters.');
    const orders = await Order.find({ companyId, 'paymentDetails.razorpayOrderId': String(rzpOrderId) });
    if (!orders.length) throw new ApiError(404, 'Payment not found.');
    if (!isValidRazorpaySignature(rzpOrderId, paymentId, signature)) throw new ApiError(400, 'Payment signature verification failed.');
    await captureRfqPayment({ orders, razorpayOrderId: rzpOrderId, razorpayPaymentId: paymentId, signature, payment: await fetchRazorpayPayment(paymentId), userId });
    return { paid: true, method: 'razorpay', total: sum(orders) };
};
