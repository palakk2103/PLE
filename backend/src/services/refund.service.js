import Razorpay from 'razorpay';
import * as walletService from './wallet.service.js';
import User from '../models/User.model.js';
import Order from '../models/Order.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import { createNotification } from './notification.service.js';
import { sendRefundStatusNotification } from './customerNotification.service.js';
import { sendAdminFinanceAlert } from './adminNotification.service.js';
import ApiError from '../utils/ApiError.js';

/**
 * Helper to obtain the Razorpay instance dynamically.
 */
export const getRazorpayInstance = () => {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) {
        console.warn('[RefundService] Razorpay credentials missing in environment.');
        return null;
    }
    if (typeof Razorpay === 'function') {
        return new Razorpay({ key_id: keyId, key_secret: keySecret });
    } else if (Razorpay && typeof Razorpay.default === 'function') {
        return new Razorpay.default({ key_id: keyId, key_secret: keySecret });
    }
    return null;
};

// Only B2B accounts can spend wallet money, so only they may be refunded to the wallet.
// A B2C customer refunded to the wallet would be left with a balance they cannot use.
const WALLET_REFUND_ROLES = ['b2bAdmin', 'b2bEmployee'];

export const canReceiveWalletRefund = async (userId) => {
    if (!userId) return false;
    const user = await User.findById(userId).select('role').lean();
    return WALLET_REFUND_ROLES.includes(user?.role);
};

/**
 * Execute an automated refund when an order is cancelled.
 * 
 * Handles:
 * 1. Wallet payment -> Instant Wallet credit
 * 2. Razorpay (Card/UPI/Bank) -> Razorpay Refund API call
 * 3. Split Payment (Wallet + Razorpay) -> Both refunded to their respective sources
 * 
 * @param {Object} order - Order document
 * @param {Object} [options]
 * @param {string} [options.reason] - Reason for cancellation/refund
 * @param {string} [options.triggeredBy] - ID of actor
 * @param {string} [options.triggeredByRole] - 'user' | 'admin' | 'system'
 * @returns {Promise<Object>}
 */
export const processOrderCancellationRefund = async (order, options = {}) => {
    if (!order) return { processed: false, reason: 'No order provided' };

    const reason = options.reason || 'Order cancelled';
    const isPaid = order.paymentStatus === 'paid';
    const walletUsed = Number(order.walletAmountUsed || 0);
    const orderTotal = Number(order.total || 0);
    const userId = order.userId?._id || order.userId;

    // COD orders without any wallet balance used have no money to refund
    if (!isPaid && walletUsed <= 0) {
        return {
            processed: false,
            message: 'Order was not prepaid. No refund required.',
        };
    }

    const refundResults = {
        walletRefunded: 0,
        gatewayRefunded: 0,
        gatewayRefundId: null,
        manualRefundRequired: 0,
        success: true,
        errors: [],
    };
    const walletFallbackAllowed = await canReceiveWalletRefund(userId);

    // 1. Refund any wallet balance used
    if (walletUsed > 0 && userId) {
        try {
            await walletService.creditUserWallet({
                userId,
                amount: walletUsed,
                category: 'refund',
                description: `Refund for cancelled order #${order.orderId}`,
                orderId: order._id,
                idempotencyKey: `cancel_wallet_refund_${order._id}`,
            });
            refundResults.walletRefunded = walletUsed;
            console.log(`[RefundService] Credited ₹${walletUsed} to user wallet for cancelled order ${order.orderId}`);
        } catch (walletErr) {
            console.error('[RefundService] Error refunding wallet portion:', walletErr);
            refundResults.errors.push(`Wallet refund failed: ${walletErr.message}`);
            refundResults.success = false;
        }
    }

    // 2. Refund Razorpay / Online payment
    const paymentId = order.paymentDetails?.razorpayPaymentId;
    const paidViaOnline = (isPaid && paymentId) || (isPaid && ['card', 'upi', 'bank'].includes(order.paymentMethod));
    const onlineAmountToRefund = Math.max(0, parseFloat((orderTotal - walletUsed).toFixed(2)));

    if (paidViaOnline && onlineAmountToRefund > 0) {
        if (!paymentId) {
            console.warn(`[RefundService] Online paid order ${order.orderId} missing razorpayPaymentId.`);
            if (userId && !walletFallbackAllowed) {
                refundResults.manualRefundRequired = onlineAmountToRefund;
                refundResults.errors.push(`Gateway payment ID missing for order ${order.orderId}. Refund ₹${onlineAmountToRefund} to the customer's original payment method manually.`);
                refundResults.success = false;
            } else if (userId) {
                try {
                    await walletService.creditUserWallet({
                        userId,
                        amount: onlineAmountToRefund,
                        category: 'refund',
                        description: `Refund for cancelled order #${order.orderId} (Gateway ID missing, credited to wallet)`,
                        orderId: order._id,
                        idempotencyKey: `cancel_fallback_refund_${order._id}`,
                    });
                    refundResults.walletRefunded += onlineAmountToRefund;
                } catch (fallbackErr) {
                    refundResults.errors.push(`Fallback wallet refund failed: ${fallbackErr.message}`);
                    refundResults.success = false;
                }
            }
        } else {
            const rzp = getRazorpayInstance();
            if (!rzp) {
                console.error('[RefundService] Razorpay instance unavailable for online refund.');
                refundResults.errors.push('Razorpay instance unavailable.');
                refundResults.success = false;
            } else {
                try {
                    const rzpRefund = await rzp.payments.refund(paymentId, {
                        amount: Math.round(onlineAmountToRefund * 100), // paise
                        speed: 'optimum',
                        notes: {
                            orderId: String(order.orderId || order._id),
                            reason: String(reason).slice(0, 100),
                        },
                    });

                    refundResults.gatewayRefunded = onlineAmountToRefund;
                    refundResults.gatewayRefundId = rzpRefund?.id || null;
                    refundResults.gatewayRrn = rzpRefund?.acquirer_data?.rrn || null;
                    refundResults.refundSpeed = rzpRefund?.speed_processed || rzpRefund?.speed_requested || 'normal';
                    console.log(`[RefundService] Razorpay refund successful (${rzpRefund?.id}, RRN: ${refundResults.gatewayRrn}) for order ${order.orderId}`);
                } catch (rzpErr) {
                    console.error('[RefundService] Razorpay payments.refund failed:', rzpErr);
                    // If Razorpay API rejects, fallback to crediting user wallet so user is never shortchanged
                    // (B2B only: a B2C customer cannot spend wallet money, so their refund goes to manual payout).
                    if (userId && !walletFallbackAllowed) {
                        refundResults.manualRefundRequired = onlineAmountToRefund;
                        refundResults.errors.push(`Razorpay refund failed (${rzpErr.message}). Refund ₹${onlineAmountToRefund} to the customer's original payment method manually.`);
                        refundResults.success = false;
                    } else if (userId) {
                        try {
                            console.log(`[RefundService] Falling back to wallet credit for order ${order.orderId}`);
                            await walletService.creditUserWallet({
                                userId,
                                amount: onlineAmountToRefund,
                                category: 'refund',
                                description: `Refund for cancelled order #${order.orderId} (Gateway refund failed: ${rzpErr.message})`,
                                orderId: order._id,
                                idempotencyKey: `cancel_gateway_fail_wallet_refund_${order._id}`,
                            });
                            refundResults.walletRefunded += onlineAmountToRefund;
                            refundResults.errors.push(`Gateway refund failed (${rzpErr.message}), amount credited to PLE Wallet instead.`);
                        } catch (walletFallbackErr) {
                            refundResults.errors.push(`Both gateway and wallet refund failed: ${walletFallbackErr.message}`);
                            refundResults.success = false;
                        }
                    } else {
                        refundResults.errors.push(`Razorpay refund failed: ${rzpErr.message}`);
                        refundResults.success = false;
                    }
                }
            }
        }
    } else if (order.paymentMethod === 'wallet' && isPaid && onlineAmountToRefund > 0 && userId) {
        // Entire order was paid via wallet
        try {
            await walletService.creditUserWallet({
                userId,
                amount: onlineAmountToRefund,
                category: 'refund',
                description: `Full refund for cancelled order #${order.orderId}`,
                orderId: order._id,
                idempotencyKey: `cancel_full_wallet_refund_${order._id}`,
            });
            refundResults.walletRefunded += onlineAmountToRefund;
        } catch (walletErr) {
            refundResults.errors.push(`Wallet refund failed: ${walletErr.message}`);
            refundResults.success = false;
        }
    }

    // 3. Update order payment status and refund details
    if (refundResults.walletRefunded > 0 || refundResults.gatewayRefunded > 0) {
        order.paymentStatus = 'refunded';
        order.refundDetails = {
            gatewayRefundId: refundResults.gatewayRefundId,
            walletAmountRefunded: refundResults.walletRefunded,
            gatewayAmountRefunded: refundResults.gatewayRefunded,
            totalRefunded: refundResults.walletRefunded + refundResults.gatewayRefunded,
            status: refundResults.success ? 'processed' : 'partial',
            processedAt: new Date(),
            reason,
        };
        await order.save();

        // 4. Send customer notification
        if (userId) {
            await createNotification({
                recipientId: userId,
                recipientType: 'user',
                title: 'Refund Processed',
                message: `Refund of ₹${(refundResults.walletRefunded + refundResults.gatewayRefunded).toFixed(2)} for cancelled order ${order.orderId} has been initiated.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    walletRefunded: refundResults.walletRefunded,
                    gatewayRefunded: refundResults.gatewayRefunded,
                },
            }).catch((err) => console.error('[RefundService] Notification error:', err.message));
        }

        // Send customer email receipt
        sendRefundStatusNotification({
            order,
            refundAmount: (refundResults.walletRefunded + refundResults.gatewayRefunded),
            destination: refundResults.walletRefunded > 0 ? 'PLE Wallet' : 'Original Payment Mode',
            status: 'processed',
            transactionId: refundResults.gatewayRefundId || 'WALLET_REFUND',
            rrn: refundResults.gatewayRrn,
        }).catch(err => console.warn(`[CancellationRefundEmail] Failed: ${err.message}`));

        // Admin Notification Item 152: Large refund alert (>= ₹20,000)
        const totalRefundVal = refundResults.walletRefunded + refundResults.gatewayRefunded;
        if (totalRefundVal >= 20000) {
            sendAdminFinanceAlert({
                alertType: 'large_refund',
                amount: totalRefundVal,
                transactionId: refundResults.gatewayRefundId || order.orderId,
                reason: `Customer cancellation refund exceeded threshold: ${reason}`,
            }).catch(err => console.warn(`[AdminFinanceAlert] Large refund alert failed: ${err.message}`));
        }
    } else if (refundResults.manualRefundRequired > 0) {
        // B2C online refund could not be sent automatically: record it so finance can pay it manually.
        order.refundDetails = {
            gatewayRefundId: null,
            walletAmountRefunded: 0,
            gatewayAmountRefunded: 0,
            totalRefunded: 0,
            status: 'manual_required',
            reason: `${reason} — ₹${refundResults.manualRefundRequired} to be refunded manually to the original payment method`,
        };
        await order.save();

        if (userId) {
            await createNotification({
                recipientId: userId,
                recipientType: 'user',
                title: 'Refund in Progress',
                message: `Your refund of ₹${refundResults.manualRefundRequired.toFixed(2)} for cancelled order ${order.orderId} is being processed to your original payment method. Our team will complete it shortly.`,
                type: 'order',
                data: { orderId: String(order.orderId || order._id), manualRefund: refundResults.manualRefundRequired },
            }).catch((err) => console.error('[RefundService] Notification error:', err.message));
        }
    }

    // Admin Notification Item 149: Refund failure alert
    if (!refundResults.success && refundResults.errors.length > 0) {
        sendAdminFinanceAlert({
            alertType: 'refund_failure',
            amount: orderTotal,
            transactionId: order.orderId,
            reason: refundResults.errors.join('; '),
        }).catch(err => console.warn(`[AdminFinanceAlert] Refund failure alert failed: ${err.message}`));
    }

    return refundResults;
};

/** A refund finance has to pay by hand (cash orders): pending until the transfer is recorded. */
export const MANUAL_REFUND = 'Bank/UPI Transfer (Manual)';

// The share of the order's value that has been returned and refunded so far, this request included.
const returnedShare = async (order, returnRequest) => {
    const lines = order.items || [];
    // What the buyer paid for one unit of a line, after its share of any coupon.
    const unitValue = (line) => (Number(line.price || 0) * Number(line.quantity || 0) - Number(line.discount || 0)) / (Number(line.quantity) || 1);
    const lineOf = (item) => lines.find((l) => item.orderItemId && String(l._id) === String(item.orderItemId))
        || lines.find((l) => String(l.productId) === String(item.productId));
    const orderValue = lines.reduce((sum, line) => sum + unitValue(line) * Number(line.quantity || 0), 0);
    if (orderValue <= 0) return 1;
    const earlier = await ReturnRequest.find({
        orderId: order._id,
        _id: { $ne: returnRequest._id },
        $or: [{ refundStatus: 'processed' }, { 'refundDetails.destination': MANUAL_REFUND }],
    }).select('items').lean();
    const returned = [returnRequest, ...earlier]
        .flatMap((r) => r.items || [])
        .reduce((sum, item) => { const line = lineOf(item); return sum + (line ? unitValue(line) * Number(item.quantity || 0) : 0); }, 0);
    return Math.min(1, returned / orderValue);
};

/**
 * Execute refund for an approved/completed Return Request.
 * 
 * @param {Object} returnRequest - ReturnRequest document
 * @param {Object} [options]
 * @returns {Promise<Object>}
 */
export const processReturnRequestRefund = async (returnRequest, options = {}) => {
    if (!returnRequest) throw new ApiError(400, 'Return request is required.');
    
    const amount = Number(returnRequest.refundAmount || 0);
    if (amount <= 0) {
        return { processed: false, message: 'Refund amount is zero.' };
    }
    const alreadyAwaiting = returnRequest.refundDetails?.destination === MANUAL_REFUND;
    // The bank/UPI reference of a transfer finance has made.
    const manualReference = String(options.manualReference || '').trim().slice(0, 100);

    const linkedOrderId = returnRequest.orderId?._id || returnRequest.orderId;
    const order = await Order.findById(linkedOrderId);
    if (!order) throw new ApiError(404, 'Associated order not found.');

    const userId = returnRequest.userId?._id || returnRequest.userId;
    const walletFallbackAllowed = await canReceiveWalletRefund(userId);
    // B2C customers cannot use the wallet: a 'Wallet' choice on older requests goes to the original method.
    const destination = (returnRequest.refundDestination === 'Wallet' && !walletFallbackAllowed)
        ? 'Original Payment Method'
        : (returnRequest.refundDestination || 'Original Payment Method');

    const result = {
        success: true,
        destination,
        amount,
        gatewayRefundId: null,
        walletTransactionId: null,
    };

    if (destination === 'Wallet') {
        // Direct PLE Wallet Credit
        // creditUserWallet also restores b2bWalletBalance for B2B employees
        const walletTx = await walletService.creditUserWallet({
            userId,
            amount,
            category: 'refund',
            description: `Refund for Return Request #${returnRequest._id}`,
            returnRequestId: returnRequest._id,
            orderId: order._id,
            idempotencyKey: `return_request_refund_${returnRequest._id}`,
        });

        result.walletTransactionId = walletTx?.transaction?._id || null;
    } else {
        // Original Payment Method
        const paymentId = order.paymentDetails?.razorpayPaymentId;

        if (paymentId) {
            const rzp = getRazorpayInstance();
            if (!rzp) {
                throw new ApiError(500, 'Razorpay gateway not configured for original source refunds.');
            }

            try {
                const rzpRefund = await rzp.payments.refund(paymentId, {
                    amount: Math.round(amount * 100), // paise
                    speed: 'optimum',
                    notes: {
                        orderId: String(order.orderId || order._id),
                        returnRequestId: String(returnRequest._id),
                        reason: String(returnRequest.reason || 'Product Return').slice(0, 100),
                    },
                });

                result.gatewayRefundId = rzpRefund?.id || null;
                result.gatewayRrn = rzpRefund?.acquirer_data?.rrn || null;
                result.refundSpeed = rzpRefund?.speed_processed || rzpRefund?.speed_requested || 'normal';
                console.log(`[RefundService] Razorpay return refund successful (${rzpRefund?.id}, RRN: ${result.gatewayRrn}) for request ${returnRequest._id}`);
            } catch (rzpErr) {
                console.error('[RefundService] Razorpay refund failed for return request:', rzpErr);
                if (!walletFallbackAllowed) {
                    // B2C: no wallet fallback. Mark the refund failed so it can be retried
                    // (failed -> processed) or paid manually, and stop here so nothing else runs.
                    returnRequest.refundStatus = 'failed';
                    returnRequest.refundDetails = {
                        destination: 'Original Payment Method',
                        amount,
                    };
                    await returnRequest.save();
                    sendAdminFinanceAlert({
                        alertType: 'refund_failure',
                        amount,
                        transactionId: order.orderId,
                        reason: `Return #${returnRequest._id}: ${rzpErr.message}. Retry the refund or pay the customer manually.`,
                    }).catch(err => console.warn(`[AdminFinanceAlert] Refund failure alert failed: ${err.message}`));
                    throw new ApiError(502, `Online refund failed: ${rzpErr.message}`);
                }
                // Fallback to wallet credit if bank reject/window expired (B2B only)
                console.log(`[RefundService] Fallback: Crediting return refund to PLE Wallet for request ${returnRequest._id}`);
                const walletTx = await walletService.creditUserWallet({
                    userId,
                    amount,
                    category: 'refund',
                    description: `Refund for Return Request #${returnRequest._id} (Gateway failed: ${rzpErr.message})`,
                    returnRequestId: returnRequest._id,
                    orderId: order._id,
                    idempotencyKey: `return_fallback_wallet_${returnRequest._id}`,
                });
                result.destination = 'Wallet (Gateway Fallback)';
                result.walletTransactionId = walletTx?.transaction?._id || null;
            }
        } else if (order.paymentMethod === 'wallet' || order.walletAmountUsed > 0) {
            // Original source was wallet
            const walletTx = await walletService.creditUserWallet({
                userId,
                amount,
                category: 'refund',
                description: `Refund for Return Request #${returnRequest._id} (Paid via Wallet)`,
                returnRequestId: returnRequest._id,
                orderId: order._id,
                idempotencyKey: `return_wallet_refund_${returnRequest._id}`,
            });
            result.destination = 'Wallet';
            result.walletTransactionId = walletTx?.transaction?._id || null;
        } else if (!walletFallbackAllowed) {
            // COD or offline payment by a B2C customer: there is no online payment to reverse and
            // they cannot use the wallet, so finance pays it by bank/UPI transfer.
            result.destination = MANUAL_REFUND;
            result.manualPending = !manualReference;
            if (result.manualPending && !alreadyAwaiting) sendAdminFinanceAlert({
                alertType: 'manual_refund_required',
                amount,
                transactionId: order.orderId,
                reason: `Return #${returnRequest._id} on a ${order.paymentMethod || 'COD'} order: pay ₹${amount} to the customer by bank/UPI transfer.`,
            }).catch(err => console.warn(`[AdminFinanceAlert] Manual refund alert failed: ${err.message}`));
        } else {
            // COD or offline payment: Fallback to user wallet
            const walletTx = await walletService.creditUserWallet({
                userId,
                amount,
                category: 'refund',
                description: `Refund for Return Request #${returnRequest._id} (COD Order credited to PLE Wallet)`,
                returnRequestId: returnRequest._id,
                orderId: order._id,
                idempotencyKey: `return_cod_wallet_${returnRequest._id}`,
            });
            result.destination = 'Wallet (COD Order)';
            result.walletTransactionId = walletTx?.transaction?._id || null;
        }
    }

    // Revert loyalty points if applicable (already done when the transfer started waiting)
    const user = await User.findById(userId);
    if (!alreadyAwaiting && user && ['customer', 'b2bAdmin', 'b2bEmployee'].includes(user.role)) {
        try {
            const loyaltyService = await import('./loyalty.service.js');
            const share = await returnedShare(order, returnRequest);
            if (order.loyaltyPointsEarned > 0) {
                await loyaltyService.reverseEarnedPoints(user._id, order._id, null, share);
            }
            if (order.loyaltyPointsRedeemed > 0) {
                await loyaltyService.restoreRedeemedPoints(user._id, order._id, null, share);
            }
        } catch (loyaltyErr) {
            console.error('[RefundService] Loyalty point adjustment error:', loyaltyErr.message);
        }
    }

    // No money has moved yet: keep the refund pending and tell the customer exactly that.
    if (result.manualPending) {
        returnRequest.refundStatus = 'pending';
        returnRequest.refundDetails = { destination: MANUAL_REFUND, amount };
        await returnRequest.save();
        if (userId && !alreadyAwaiting) {
            await createNotification({
                recipientId: userId,
                recipientType: 'user',
                title: 'Return approved, refund pending',
                message: `₹${amount.toFixed(2)} for your return on order ${order.orderId} will be paid to you by bank or UPI transfer. Our team will contact you for the details.`,
                type: 'order',
                data: { returnRequestId: String(returnRequest._id), orderId: String(order.orderId || order._id), amount },
            }).catch((err) => console.error('[RefundService] Notification error:', err.message));
        }
        return result;
    }

    // The bank/UPI transfer for a fully returned order has been made, so the order is now refunded.
    if (result.destination === MANUAL_REFUND && order.status === 'returned') {
        await Order.updateOne({ _id: order._id }, { paymentStatus: 'refunded' });
    }

    // Update return request status and details
    returnRequest.refundStatus = 'processed';
    returnRequest.refundDetails = {
        gatewayRefundId: result.gatewayRefundId,
        gatewayRrn: result.gatewayRrn,
        refundSpeed: result.refundSpeed || 'normal',
        walletTransactionId: result.walletTransactionId,
        reference: manualReference || undefined,
        processedAt: new Date(),
        destination: result.destination,
        amount,
    };
    await returnRequest.save();

    // Sync approved refund adjustment to VendorOrderPayout (item-level isolation)
    try {
        const { syncOrderPayoutReturns } = await import('./vendorPayout.service.js');
        await syncOrderPayoutReturns(order._id);
    } catch (payoutErr) {
        console.warn(`[RefundService] Payout refund adjustment skipped for order ${order._id}: ${payoutErr.message}`);
    }

    // Notify Customer
    if (userId) {
        await createNotification({
            recipientId: userId,
            recipientType: 'user',
            title: 'Return Refund Completed',
            message: `Refund of ₹${amount.toFixed(2)} for return request on order ${order.orderId} has been successfully processed to ${result.destination}.`,
            type: 'order',
            data: {
                returnRequestId: String(returnRequest._id),
                orderId: String(order.orderId || order._id),
                amount,
                destination: result.destination,
            },
        }).catch((err) => console.error('[RefundService] Notification error:', err.message));
    }

    sendRefundStatusNotification({
        order,
        returnRequest,
        refundAmount: amount,
        destination: result.destination,
        status: 'processed',
        transactionId: result.gatewayRefundId || result.walletTransactionId,
        rrn: result.gatewayRrn,
    }).catch(err => console.warn(`[ReturnRefundEmail] Failed: ${err.message}`));

    return result;
};
