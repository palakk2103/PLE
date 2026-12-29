import Order from '../../../models/Order.model.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { assertNoBlockedProducts } from '../../../utils/productVisibility.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import { sendAdminFinanceAlert } from '../../../services/adminNotification.service.js';
import { createRazorpayOrder, isValidRazorpaySignature, fetchRazorpayPayment } from '../../../services/razorpay.service.js';
import { cancelUnpaidCheckout } from '../../../services/abandonedPayment.service.js';
import { afterOrderPaid, claimOrderPaid, refundPaymentOnCancelledOrder, recordGatewayCharges } from '../../../services/orderPaymentEffects.service.js';

const ownsOrder = (order, user) => String(order?.userId || '') === String(user?.id || user?._id || '');

// A SourceNow Transaction Box order is paid per its locked payment terms from the Transaction Box.
const assertNotTransactionBoxOrder = (order) => {
    if (order?.paymentPlan) {
        throw new ApiError(409, 'Pay this SourceNow purchase from its Transaction Box.');
    }
};

// Verify Razorpay payment signature
export const verifyPayment = asyncHandler(async (req, res) => {
    const { razorpay_payment_id, razorpay_order_id, razorpay_signature, orderId } = req.body;

    if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature || !orderId) {
        throw new ApiError(400, 'Missing payment parameters.');
    }

    // Find database Order
    const order = await Order.findOne({ orderId });
    if (!order || !ownsOrder(order, req.user)) {
        throw new ApiError(404, 'Order not found.');
    }
    assertNotTransactionBoxOrder(order);

    // Already paid (e.g. double-submit / page refresh, or the webhook got there first): succeed without re-processing.
    if (order.paymentStatus === 'paid' && order.status !== 'cancelled') {
        if (order.paymentDetails?.razorpayPaymentId === razorpay_payment_id) {
            return res.status(200).json(new ApiResponse(200, order, 'Payment already verified.'));
        }
        throw new ApiError(409, 'This order is already paid.');
    }

    // The payment must be for the gateway order we created for THIS order (prevents reusing a
    // cheaper order's payment to mark an expensive one as paid).
    const expectedRzpOrderId = order.paymentDetails?.razorpayOrderId;
    if (!expectedRzpOrderId || expectedRzpOrderId !== razorpay_order_id) {
        throw new ApiError(400, 'Payment does not belong to this order.');
    }

    if (!isValidRazorpaySignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
        await Order.updateOne(
            { _id: order._id, paymentStatus: { $ne: 'paid' } },
            { $set: { paymentStatus: 'failed', 'paymentDetails.status': 'failed' } }
        );

        // Admin Notification Item 147: Payment gateway failure
        sendAdminFinanceAlert({
            alertType: 'pg_failure',
            amount: order.total,
            transactionId: razorpay_payment_id,
            reason: 'Payment signature mismatch / verification failed.'
        }).catch(err => console.error('[FinanceAlert] PG failure alert error:', err.message));

        throw new ApiError(400, 'Payment signature verification failed.');
    }

    if (order.status === 'cancelled') {
        await refundPaymentOnCancelledOrder(order._id, razorpay_payment_id, req.user.id);
    }

    // Retrieve safe card details from Razorpay API
    let cardNetwork;
    let cardLast4;
    let bankName;
    let paymentMethod = 'card';

    const paymentInfo = await fetchRazorpayPayment(razorpay_payment_id);
    if (paymentInfo) {
        paymentMethod = paymentInfo.method || 'card';
        if (paymentInfo.card) {
            cardNetwork = paymentInfo.card.network || undefined;
            cardLast4 = paymentInfo.card.last4 || undefined;
        }
        bankName = paymentInfo.bank || undefined;
    }

    // Atomic "unpaid → paid" claim: if the Razorpay webhook (or a second tab) already confirmed this
    // payment, the follow-up work below must not run again.
    const paid = await claimOrderPaid(order._id, {
        razorpayPaymentId: razorpay_payment_id,
        razorpayOrderId: razorpay_order_id,
        razorpaySignature: razorpay_signature,
        cardNetwork,
        cardLast4,
        bankName,
        transactionTime: new Date(),
        gatewayName: 'Razorpay',
        paymentMethod,
        status: 'captured',
        amount: order.paymentDetails?.amount ?? order.total,
    });
    if (!paid) {
        const current = await Order.findById(order._id);
        if (current?.status === 'cancelled') {
            // The order was cancelled while the payment was being checked.
            await refundPaymentOnCancelledOrder(order._id, razorpay_payment_id, req.user.id);
        }
        if (current?.paymentDetails?.razorpayPaymentId === razorpay_payment_id) {
            return res.status(200).json(new ApiResponse(200, current, 'Payment already verified.'));
        }
        throw new ApiError(409, 'This order is already paid.');
    }

    await afterOrderPaid(paid);
    await recordGatewayCharges(paid._id, paymentInfo);

    res.status(200).json(new ApiResponse(200, paid, 'Payment verified and order updated successfully.'));
});

// POST /api/user/payments/cancel — the buyer closed the payment window at checkout
export const cancelPayment = asyncHandler(async (req, res) => {
    const order = await Order.findOne({ orderId: String(req.body?.orderId || '') });
    if (!order || !ownsOrder(order, req.user)) {
        throw new ApiError(404, 'Order not found.');
    }
    assertNotTransactionBoxOrder(order);

    const cancelled = await cancelUnpaidCheckout(order._id);
    res.status(200).json(new ApiResponse(200, { cancelled }, cancelled ? 'Order cancelled. Your cart is unchanged.' : 'This order was not cancelled.'));
});

// Recreate Razorpay order for retry payment flow
export const retryPayment = asyncHandler(async (req, res) => {
    const { orderId } = req.body;

    if (!orderId) {
        throw new ApiError(400, 'Missing order ID.');
    }

    const order = await Order.findOne({ orderId });
    if (!order || !ownsOrder(order, req.user)) {
        throw new ApiError(404, 'Order not found.');
    }
    assertNotTransactionBoxOrder(order);

    // Only allow retry for failed/pending payments
    if (order.paymentStatus === 'paid') {
        throw new ApiError(400, 'Order is already paid.');
    }
    if (['cancelled', 'returned', 'refunded'].includes(String(order.status).toLowerCase())) {
        throw new ApiError(400, 'This order is no longer payable.');
    }
    await assertNoBlockedProducts(order.items.map((i) => i.productId));

    const amount = order.paymentMethod === 'mixed'
        ? Math.max(0, Number(order.total || 0) - Number(order.walletAmountUsed || 0))
        : Number(order.total || 0);
    const rzp = await createRazorpayOrder(amount, { receipt: `rcpt_retry_${order.orderId}`, notes: { orderId: order.orderId } });

    order.paymentDetails = {
        razorpayOrderId: rzp.id,
        amount,
        status: 'created',
        gatewayName: 'Razorpay',
        paymentMethod: 'card'
    };
    if (order.paymentStatus === 'failed') order.paymentStatus = 'pending';
    await order.save();

    res.status(200).json(new ApiResponse(200, rzp, 'Retry order generated.'));
});
