import Order from '../models/Order.model.js';
import ProductRequest from '../models/ProductRequest.model.js';
import ApiError from '../utils/ApiError.js';
import { createNotification } from './notification.service.js';
import { sendNotificationToUser } from '../utils/pushNotificationHelper.js';
import { getIO } from '../config/socket.js';
import { generateInvoiceForOrder, sendOrderInvoiceEmail } from './invoice.service.js';
import { handleOrderStatusTransition } from './orderStatus.service.js';
import { syncPurchaseOrdersAfterPayment } from './directPurchasePo.service.js';
import { processOrderCancellationRefund } from './refund.service.js';
import { ensureOrderCommissions } from './commission.service.js';
import { takeStock } from './rfqOrder.service.js';

/**
 * Adds the gateway's fee for one captured payment to the order. Call it only after the atomic claim of
 * that payment succeeded, so each payment is counted once. Razorpay reports fee and tax in paise.
 */
export const recordGatewayCharges = async (orderMongoId, payment) => {
    const fee = Number(payment?.fee);
    const tax = Number(payment?.tax);
    if (!orderMongoId || !(fee > 0)) return;
    await Order.updateOne(
        { _id: orderMongoId },
        { $inc: { 'gatewayCharges.fee': Math.round(fee) / 100, 'gatewayCharges.tax': (Math.round(tax) || 0) / 100 } }
    ).catch((e) => console.error('[Payment] could not record gateway charges:', e.message));
};

/**
 * What happens once an order's online payment is confirmed. Shared by the checkout verify endpoint
 * and the Razorpay webhook. Callers must run it only after they atomically claimed the
 * "unpaid → paid" change, so it runs once per payment no matter which path arrives first.
 */

// Source Now (admin final-proposal flow): the request is only "Confirmed" once its order is actually paid.
export const completeProductRequestAfterPayment = async (order) => {
    if (order?.orderType !== 'product_request' || !order.requestProductId) return;
    const request = await ProductRequest.findById(order.requestProductId);
    if (!request || request.status === 'Confirmed') return;
    request.status = 'Confirmed';
    request.associatedOrderId = order._id;
    request.timeline.push({ status: 'Confirmed', comment: `Payment received (₹${order.total}). Order ${order.orderId} confirmed.` });
    request.auditLog.push({
        action: 'Payment Received',
        performedBy: order.userId,
        performerType: 'User',
        reason: `Online payment ${order.paymentDetails?.razorpayPaymentId || ''} verified for order ${order.orderId}.`,
    });
    await request.save();
};

/**
 * Money arrived for an order that is already cancelled: record it, send it back, and say so.
 * The atomic claim makes sure one payment is only ever refunded once. Always throws 409.
 */
export const refundPaymentOnCancelledOrder = async (orderMongoId, razorpayPaymentId, userId) => {
    const claimed = await Order.findOneAndUpdate(
        { _id: orderMongoId, status: 'cancelled', 'paymentDetails.refundClaimedFor': { $ne: razorpayPaymentId } },
        {
            $set: {
                paymentStatus: 'paid',
                'paymentDetails.razorpayPaymentId': razorpayPaymentId,
                'paymentDetails.refundClaimedFor': razorpayPaymentId,
                'paymentDetails.status': 'captured',
            },
        },
        { new: true }
    );
    if (claimed) {
        await processOrderCancellationRefund(claimed, {
            reason: 'Payment received after the order was cancelled',
            triggeredBy: userId,
            triggeredByRole: 'system',
        });
    }
    throw new ApiError(409, 'This order was already cancelled, so it was not confirmed. Any amount charged is being refunded.');
};

/** Hands a paid RFQ order to its seller and takes the stock. The conditional update makes it run once. */
const releaseAwaitingOrder = async (order) => {
    const released = await Order.findOneAndUpdate({ _id: order._id, awaitingPayment: true }, { $set: { awaitingPayment: false } }, { new: true });
    if (!released) return;
    const stock = new Map();
    for (const item of released.items) {
        if (item.productId) stock.set(String(item._id), await takeStock(item.productId, item.quantity));
    }
    for (const item of [...released.items, ...released.vendorItems.flatMap((g) => g.items)]) {
        const match = released.items.find((i) => String(i.productId) === String(item.productId));
        if (match && stock.has(String(match._id))) item.stockDeducted = stock.get(String(match._id));
    }
    await released.save();
};

/** Notifications, invoice, PO sync and the "order confirmed" lifecycle for a freshly paid order. */
export const afterOrderPaid = async (order, { note = 'Payment verified via online gateway' } = {}) => {
    try {
        await releaseAwaitingOrder(order);
    } catch (relErr) {
        console.error('Failed to release the paid order to its seller:', relErr?.message);
    }

    try {
        await completeProductRequestAfterPayment(order);
    } catch (prErr) {
        console.error('Failed to mark sourcing request confirmed after payment:', prErr?.message);
    }

    // Seller earnings / platform fee for RFQ, Multi-item RFQ and SourceNow sales (checkout already has them).
    try {
        await ensureOrderCommissions(order);
    } catch (cErr) {
        console.error('Failed to record seller commission after payment:', cErr?.message);
    }

    try {
        await syncPurchaseOrdersAfterPayment(order);
    } catch (poErr) {
        console.error('Failed to update Purchase Orders after payment:', poErr?.message);
    }

    try {
        let io;
        try {
            io = getIO();
        } catch (err) {
            console.warn('Socket.io is not initialized yet:', err.message);
        }

        for (const v of order.vendorItems || []) {
            await createNotification({
                recipientId: v.vendorId,
                recipientType: 'vendor',
                title: 'New Order Received',
                message: `You have received a new order ${order.orderId} for Rs.${v.subtotal}`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    dbOrderId: String(order._id),
                    vendorId: String(v.vendorId),
                    subtotal: String(v.subtotal),
                },
            }).catch((e) => console.error('Error creating database notification for vendor:', e));

            if (io) {
                io.to(`user_${v.vendorId}`).emit('new_order_placed', {
                    orderId: order.orderId,
                    dbOrderId: order._id,
                    total: v.subtotal,
                    items: v.items,
                    customerName: order.shippingAddress?.name || 'Guest',
                    shippingAddress: order.shippingAddress,
                    createdAt: order.createdAt,
                });
            }
        }

        if (order.userId) {
            await sendNotificationToUser(order.userId, {
                title: 'Order Confirmed! 🎉',
                body: `Your order ${order.orderId} of Rs.${order.total} has been successfully placed.`,
                data: { type: 'order', orderId: String(order.orderId || order._id), link: `/orders/${order.orderId}` },
            });
        }
    } catch (notificationErr) {
        console.error('Error sending payment success notifications:', notificationErr);
    }

    try {
        const inv = await generateInvoiceForOrder(order._id);
        if (inv) await sendOrderInvoiceEmail(order._id, { invoice: inv });
    } catch (invErr) {
        console.error('Invoice sync / email error after payment verification:', invErr?.message);
    }

    try {
        await handleOrderStatusTransition(order, 'pending', {
            updatedBy: order.userId,
            updatedByRole: 'user',
            note,
            notifyCustomer: false, // the invoice email above already carries the PDF
        });
    } catch (statusErr) {
        console.error('Error triggering order status transition after payment verification:', statusErr);
    }
};

/**
 * Marks an order paid if (and only if) nobody did before: the atomic claim used by both the
 * checkout verify and the webhook. Returns the updated order, or null when it was already paid.
 */
export const claimOrderPaid = async (orderMongoId, paymentDetails) => Order.findOneAndUpdate(
    { _id: orderMongoId, paymentStatus: { $ne: 'paid' }, status: { $ne: 'cancelled' } },
    { $set: { paymentStatus: 'paid', paymentDetails } },
    { new: true }
);
