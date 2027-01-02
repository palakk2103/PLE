import Order from '../models/Order.model.js';
import User from '../models/User.model.js';
import { sendOrderStatusEmail } from './email.service.js';
import { createNotification } from './notification.service.js';
import { getIO } from '../config/socket.js';
import { ORDER_STATUS_CONFIG, ORDER_STATUSES } from '../constants/orderStatus.constants.js';
import { recordDeliveredEarnings, handleOrderCancellation } from './vendorWallet.service.js';
import { ensureOrderCommissions } from './commission.service.js';

import mongoose from 'mongoose';

/**
 * Safely resolves the customer's email and name for an order.
 * Inspects all possible locations: direct order properties, shippingAddress,
 * billingAddress, guestInfo, populated userId object, or queries User collection.
 */
export const resolveCustomerContact = async (order) => {
    let email = '';
    let name = '';

    // 1. Direct fields on order
    if (order?.customerEmail) email = String(order.customerEmail).trim();
    if (order?.customerName) name = String(order.customerName).trim();
    if (order?.email && !email) email = String(order.email).trim();

    // 2. Shipping Address
    if (!email && order?.shippingAddress?.email) email = String(order.shippingAddress.email).trim();
    if (!name && order?.shippingAddress?.name) name = String(order.shippingAddress.name).trim();

    // 3. Billing Address
    if (!email && order?.billingAddress?.email) email = String(order.billingAddress.email).trim();
    if (!name && order?.billingAddress?.name) name = String(order.billingAddress.name).trim();

    // 4. Guest info
    if (!email && order?.guestInfo?.email) email = String(order.guestInfo.email).trim();
    if (!name && order?.guestInfo?.name) name = String(order.guestInfo.name).trim();

    // 5. Populated userId or user object
    const userObj = (order?.userId && typeof order.userId === 'object')
        ? order.userId
        : (order?.user && typeof order.user === 'object')
            ? order.user
            : null;

    if (userObj) {
        if (!email && userObj.email) email = String(userObj.email).trim();
        if (!name && (userObj.name || userObj.fullName)) name = String(userObj.name || userObj.fullName).trim();
    }

    // 6. If email/name still missing and we have a valid userId reference, query the User model
    const rawUserId = userObj?._id ||
        (typeof order?.userId === 'string' || order?.userId instanceof mongoose.Types.ObjectId ? order.userId : null) ||
        (typeof order?.user === 'string' || order?.user instanceof mongoose.Types.ObjectId ? order.user : null);

    if ((!email || !name) && rawUserId && mongoose.Types.ObjectId.isValid(String(rawUserId))) {
        try {
            const userDoc = await User.findById(rawUserId).select('email name fullName').lean();
            if (userDoc) {
                if (!email && userDoc.email) email = String(userDoc.email).trim();
                if (!name && (userDoc.name || userDoc.fullName)) name = String(userDoc.name || userDoc.fullName).trim();
            }
        } catch (err) {
            console.error('[OrderStatus] Error looking up user contact:', err?.message);
        }
    }

    email = email ? email.toLowerCase() : null;
    name = name || 'Valued Customer';

    console.log(`[OrderStatus] Resolved contact for order ${order?.orderId || order?._id}: email=${email}, name=${name}`);

    return {
        email,
        name,
    };
};

/**
 * Central orchestrator for order status changes.
 * 
 * Guarantees:
 * 1. Safe status update and timestamp updates
 * 2. Chronological statusHistory logging
 * 3. Robust duplicate email protection
 * 4. Resilient email delivery (failures never roll back status update)
 * 5. Real-time socket emissions and in-app notifications
 * 
 * @param {Object} order - Mongoose Order Document or Order Object
 * @param {string} nextStatus - The new status to transition to
 * @param {Object} [options]
 * @param {string} [options.updatedBy] - ObjectId of actor
 * @param {string} [options.updatedByRole] - 'admin' | 'vendor' | 'delivery' | 'user' | 'system'
 * @param {string} [options.note] - Custom status note or cancellation reason
 * @param {boolean} [options.notifyCustomer=true] - Whether to send email & in-app notification
 * @returns {Promise<Object>} The updated order
 */
export const handleOrderStatusTransition = async (order, nextStatus, options = {}) => {
    const {
        updatedBy = null,
        updatedByRole = 'system',
        note = null,
        notifyCustomer = true,
        session = null,
    } = options;

    if (!order) {
        throw new Error('Order is required for status transition.');
    }

    const orderId = order.orderId || order.id || order._id;
    const previousStatus = String(order.status || '').toLowerCase();
    const normalizedNextStatus = String(nextStatus || '').toLowerCase();

    // Ensure statusHistory and emailNotifications arrays exist
    if (!Array.isArray(order.statusHistory)) order.statusHistory = [];
    if (!Array.isArray(order.emailNotifications)) order.emailNotifications = [];

    const isSameStatus = previousStatus === normalizedNextStatus;
    const hasHistoryForStatus = order.statusHistory.some((h) => h.status === normalizedNextStatus);

    // If already at this status and history already recorded, avoid duplicate operation
    if (isSameStatus && hasHistoryForStatus && !options.force) {
        console.log(`[OrderStatus] Order ${orderId} is already at status '${normalizedNextStatus}'. Skipping duplicate processing.`);
        return order;
    }

    // Update status field
    order.status = normalizedNextStatus;

    // Update corresponding lifecycle timestamps
    const now = new Date();
    if (normalizedNextStatus === ORDER_STATUSES.PROCESSING && !order.processingAt) {
        order.processingAt = now;
    } else if (normalizedNextStatus === ORDER_STATUSES.SHIPPED && !order.shippedAt) {
        order.shippedAt = now;
    } else if (normalizedNextStatus === ORDER_STATUSES.OUT_FOR_DELIVERY && !order.outForDeliveryAt) {
        order.outForDeliveryAt = now;
    } else if (normalizedNextStatus === ORDER_STATUSES.DELIVERED && !order.deliveredAt) {
        order.deliveredAt = now;
    } else if (normalizedNextStatus === ORDER_STATUSES.CANCELLED && !order.cancelledAt) {
        order.cancelledAt = now;
        if (note && !order.cancellationReason) {
            order.cancellationReason = note;
        }
    }

    // Cash is collected at the door, so delivering a cash order settles its payment.
    if (normalizedNextStatus === ORDER_STATUSES.DELIVERED
        && ['cod', 'cash'].includes(order.paymentMethod)
        && order.paymentStatus === 'pending') {
        order.paymentStatus = 'paid';
    }

    // Record chronological status history entry
    const config = ORDER_STATUS_CONFIG[normalizedNextStatus];
    const defaultNote = config ? `${config.label}: ${config.customerMessage}` : `Status changed to ${normalizedNextStatus}`;

    order.statusHistory.push({
        status: normalizedNextStatus,
        timestamp: now,
        note: note || defaultNote,
        updatedBy: updatedBy || null,
        updatedByRole: updatedByRole || 'system',
    });

    // Save order status changes to database
    if (typeof order.save === 'function') {
        // Background jobs (invoice / email logging) also save this order, so a rider/vendor/admin
        // action can hit a Mongoose VersionError and return HTTP 500 even though nothing is wrong.
        // Re-sync the version with the database and retry instead of failing the request.
        for (let attempt = 0; ; attempt += 1) {
            try {
                if (session) {
                    await order.save({ session });
                } else {
                    await order.save();
                }
                break;
            } catch (saveErr) {
                if (saveErr?.name !== 'VersionError' || attempt >= 3) throw saveErr;
                const latest = await Order.findById(order._id).select('__v').lean();
                if (!latest) throw saveErr;
                order.__v = latest.__v;
            }
        }
    } else {
        await Order.updateOne(
            { _id: order._id },
            {
                $set: {
                    status: normalizedNextStatus,
                    ...(order.paymentStatus ? { paymentStatus: order.paymentStatus } : {}),
                    processingAt: order.processingAt,
                    shippedAt: order.shippedAt,
                    outForDeliveryAt: order.outForDeliveryAt,
                    deliveredAt: order.deliveredAt,
                    cancelledAt: order.cancelledAt,
                    cancellationReason: order.cancellationReason,
                },
                $push: {
                    statusHistory: order.statusHistory[order.statusHistory.length - 1],
                },
            }
        );
    }

    console.log(`[OrderStatus] Order ${orderId} successfully transitioned: ${previousStatus || 'initial'} -> ${normalizedNextStatus} (by: ${updatedByRole})`);

    // Seller Wallet Lifecycle Integration:
    // If transitioning to DELIVERED, record seller earnings (starts clearance on-hold period)
    if (normalizedNextStatus === ORDER_STATUSES.DELIVERED) {
        try {
            const { activateQarpsForOrder, isEligibleB2BOrder } = await import('./qarps.service.js');
            if (isEligibleB2BOrder(order)) await activateQarpsForOrder(order._id, updatedBy, updatedByRole);
        } catch (qarpsErr) {
            console.error(`[OrderStatus] QARPS delivery sync deferred for ${orderId}:`, qarpsErr.message);
        }
        try {
            // Orders paid by bank transfer (RFQ) may reach delivery without a commission record yet.
            // Outside any session: recordDeliveredEarnings reads Commission without one, so it must see this.
            await ensureOrderCommissions(order);
            await recordDeliveredEarnings(order, { session });
        } catch (walletErr) {
            console.error(`[OrderStatus] Failed to record delivered earnings for order ${orderId}:`, walletErr.message);
        }
        try {
            const { createOrSyncPayoutForDeliveredOrder } = await import('./vendorPayout.service.js');
            await createOrSyncPayoutForDeliveredOrder(order);
        } catch (payoutErr) {
            console.error(`[OrderStatus] Failed to create vendor payout record for order ${orderId}:`, payoutErr.message);
        }
        try {
            if (order.paymentPlan) {
                const { completeSourceNowOnDelivery } = await import('./sourceNowPayment.service.js');
                await completeSourceNowOnDelivery(order);
            }
        } catch (sourceNowErr) {
            console.error(`[OrderStatus] Failed to complete the Source Now request for order ${orderId}:`, sourceNowErr.message);
        }
        // Credit the customer's loyalty points here so every delivery path (admin, rider, vendor,
        // carrier webhook) does it. earnPoints is idempotent per order.
        try {
            if (order.userId && Number(order.loyaltyPointsEarned) > 0) {
                const { earnPoints } = await import('./loyalty.service.js');
                const userRef = order.userId?._id || order.userId;
                const amount = (order.subtotal || 0) - (order.couponDiscount || 0) - (order.loyaltyDiscount || 0);
                await earnPoints(userRef, order._id, amount, session);
            }
        } catch (loyaltyErr) {
            console.error(`[OrderStatus] Failed to credit loyalty points for order ${orderId}:`, loyaltyErr.message);
        }
    } else if (normalizedNextStatus === ORDER_STATUSES.CANCELLED) {
        try {
            await handleOrderCancellation(order);
        } catch (cancelErr) {
            console.error(`[OrderStatus] Failed to handle cancellation earnings for order ${orderId}:`, cancelErr.message);
        }
        // Covers admin, vendor and carrier cancellations. Runs at most once per order.
        try {
            const { releaseCouponUsage } = await import('./coupon.service.js');
            await releaseCouponUsage(order._id, session);
        } catch (couponErr) {
            console.error(`[OrderStatus] Failed to release coupon usage for order ${orderId}:`, couponErr.message);
        }
    }

    // Handle Customer Notifications
    if (notifyCustomer) {
        // Prevent duplicate emails for the same status unless forceEmail is requested
        const alreadySent = !options.forceEmail && (order.emailNotifications || []).some(
            (entry) => entry.status === normalizedNextStatus && entry.success === true
        );

        if (alreadySent) {
            console.log(`[OrderStatus] Email for status '${normalizedNextStatus}' already sent to customer for order ${orderId}. Skipping duplicate email.`);
        } else {
            // Attempt email notification in safe background wrapper (never fails the caller)
            (async () => {
                try {
                    const { email, name } = await resolveCustomerContact(order);
                    if (!email) {
                        console.warn(`[OrderStatus] Customer email not found for order ${orderId}. Cannot send status email.`);
                        return;
                    }

                    console.log(`[OrderStatus] Sending '${normalizedNextStatus}' email to ${email} for order ${orderId}...`);

                    const info = await sendOrderStatusEmail({
                        order,
                        status: normalizedNextStatus,
                        recipientEmail: email,
                        customerName: name,
                    });

                    // Log email success to database audit trail
                    await Order.updateOne(
                        { _id: order._id },
                        {
                            $push: {
                                emailNotifications: {
                                    status: normalizedNextStatus,
                                    recipientEmail: email,
                                    sentAt: new Date(),
                                    success: true,
                                    messageId: info?.messageId || 'SENT',
                                },
                            },
                        }
                    );
                    console.log(`[OrderStatus] Successfully logged email notification for order ${orderId} (${normalizedNextStatus}) to ${email}`);
                } catch (emailErr) {
                    // Safe error logging: status update remains 100% SUCCESSFUL
                    console.error(`[OrderStatus] Failed to send email for order ${orderId} (${normalizedNextStatus}):`, emailErr?.message || emailErr);

                    try {
                        const { email } = await resolveCustomerContact(order);
                        if (email) {
                            await Order.updateOne(
                                { _id: order._id },
                                {
                                    $push: {
                                        emailNotifications: {
                                            status: normalizedNextStatus,
                                            recipientEmail: email,
                                            sentAt: new Date(),
                                            success: false,
                                            error: String(emailErr?.message || 'SMTP delivery failure'),
                                        },
                                    },
                                }
                            );
                        }
                    } catch (dbErr) {
                        console.error('[OrderStatus] Failed to log email error to order doc:', dbErr?.message);
                    }
                }
            })();
        }

        // In-app Notification
        if (order.userId) {
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: config?.label || 'Order status updated',
                message: config?.customerMessage || `Your order ${orderId} is now ${normalizedNextStatus}.`,
                type: 'order',
                data: {
                    orderId: String(orderId),
                    status: String(normalizedNextStatus),
                },
            }).catch((notifErr) => {
                console.error('[OrderStatus] Failed to create in-app notification:', notifErr?.message);
            });
        }

        // Real-time Socket Event
        try {
            const io = getIO();
            if (io) {
                if (order.userId) {
                    io.to(`user_${order.userId}`).emit('order_status_updated', {
                        orderId: order.orderId || orderId,
                        _id: order._id,
                        status: normalizedNextStatus,
                        statusHistory: order.statusHistory,
                    });
                }
                io.to(`order_${order.orderId || orderId}`).emit('order_status_updated', {
                    orderId: order.orderId || orderId,
                    _id: order._id,
                    status: normalizedNextStatus,
                    statusHistory: order.statusHistory,
                });
            }
        } catch (socketErr) {
            // Sockets may not be initialized in background workers or test scripts
        }
    }

    // Admin & Logistics Exceptions (Items 135, 136, 160, 161, 162)
    if (['delayed', 'shipment_delayed'].includes(normalizedNextStatus)) {
        import('./adminNotification.service.js').then(({ sendAdminOrderAlert, sendAdminLogisticsAlert }) => {
            sendAdminOrderAlert({ order, alertType: 'shipment_delayed', reason: note }).catch(() => {});
            sendAdminLogisticsAlert({ order, alertType: 'shipment_delayed', reason: note }).catch(() => {});
        }).catch(() => {});
    } else if (['rto_initiated', 'rto'].includes(normalizedNextStatus)) {
        import('./adminNotification.service.js').then(({ sendAdminOrderAlert, sendAdminLogisticsAlert }) => {
            sendAdminOrderAlert({ order, alertType: 'rto_alert', reason: note }).catch(() => {});
            sendAdminLogisticsAlert({ order, alertType: 'rto_initiated', reason: note }).catch(() => {});
        }).catch(() => {});
    } else if (['delivery_failed', 'failed_delivery'].includes(normalizedNextStatus)) {
        import('./adminNotification.service.js').then(({ sendAdminLogisticsAlert }) => {
            sendAdminLogisticsAlert({ order, alertType: 'delivery_failed', reason: note }).catch(() => {});
        }).catch(() => {});
    }

    return order;
};
