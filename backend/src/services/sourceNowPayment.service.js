import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';
import { companyPoForPurchase } from './companyPoOrder.service.js';
import ProductRequest from '../models/ProductRequest.model.js';
import Order from '../models/Order.model.js';
import PurchaseOrder from '../models/PurchaseOrder.model.js';
import Vendor from '../models/Vendor.model.js';
import PaymentWebhookEvent from '../models/PaymentWebhookEvent.model.js';
import { generateOrderId } from '../utils/generateOrderId.js';
import { toDeliveryDate } from '../utils/deliveryEstimate.js';
import { resolveSellerState, resolveBuyerState, determineSupplyType, applyGSTSplit, summarizeGST } from '../utils/gstUtils.js';
import {
    createRazorpayOrder, isValidRazorpaySignature, fetchRazorpayPayment, isValidWebhookSignature, refundRazorpayPayment,
} from './razorpay.service.js';
import { assertWithinSpendingLimits } from './b2bSpendingLimit.service.js';
import { creditUserWallet } from './wallet.service.js';
import { sendAdminFinanceAlert } from './adminNotification.service.js';
import { captureRfqPayment } from './rfqPayment.service.js';
import { afterOrderPaid, claimOrderPaid, refundPaymentOnCancelledOrder, recordGatewayCharges } from './orderPaymentEffects.service.js';
import { STATES, currentState, setState, postTransactionEvent, notify } from './sourceNowTransaction.service.js';

/**
 * SourceNow payment (Procurement Requirements §12.3, §16): the customer pays the locked terms from
 * the Transaction Box. The amount and schedule come only from the locked terms (never the client).
 *
 * Duplicate protection:
 *  - one Order per ticket (unique index on Order.requestProductId for Transaction Box orders);
 *  - one open Razorpay order per instalment (conditional push);
 *  - each instalment is marked captured by one atomic update, whether the checkout callback or the
 *    Razorpay webhook arrives first, so follow-up work (PO, state, invoice) runs exactly once;
 *  - each webhook event id is stored with a unique index, so redeliveries are skipped;
 *  - each refund is claimed atomically before the gateway is called.
 */

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const PAYABLE_STATES = new Set([STATES.PAYMENT_PENDING, STATES.FULFILMENT_IN_PROGRESS]);
const SELLER_GST_FIELDS = 'storeName name gstNumber documents.gst b2bSellingGstNumber b2bSellingState state address businessAddress';
const PO_PAYMENT_METHODS = { card: 'Card', upi: 'UPI', netbanking: 'NetBanking', wallet: 'NetBanking' };

/** The instalments the locked payment terms require. */
export const paymentSchedule = (lockedTerms) => {
    const total = round2(lockedTerms?.totalAmount);
    if (!(total > 0)) return [];
    const pt = lockedTerms.paymentTerms || {};
    if (pt.mode === 'PARTIAL_ADVANCE' && pt.advancePercent > 0 && pt.advancePercent < 100) {
        const advance = round2(total * pt.advancePercent / 100);
        return [{ instalment: 'ADVANCE', amount: advance }, { instalment: 'BALANCE', amount: round2(total - advance) }];
    }
    return [{ instalment: 'FULL', amount: total }];
};

/** Where the payment stands: each instalment with its status, the amount paid and what is due next. */
export const paymentSummary = (request) => {
    const tx = request?.transaction || {};
    const payments = tx.payments || [];
    const schedule = paymentSchedule(tx.lockedTerms).map((s) => {
        const captured = payments.find((p) => p.instalment === s.instalment && p.status === 'captured');
        return {
            ...s,
            status: captured ? 'paid' : 'due',
            paidAt: captured?.capturedAt,
            razorpayPaymentId: captured?.razorpayPaymentId,
            refund: captured?.refund?.status && captured.refund.status !== 'NONE' ? captured.refund : undefined,
        };
    });
    const amountPaid = round2(payments.filter((p) => p.status === 'captured').reduce((a, p) => a + p.amount, 0));
    const total = round2(tx.lockedTerms?.totalAmount);
    const nextDue = schedule.find((s) => s.status === 'due') || null;
    return {
        schedule,
        total,
        amountPaid,
        amountDue: round2(Math.max(0, total - amountPaid)),
        nextDue: nextDue ? { instalment: nextDue.instalment, amount: nextDue.amount } : null,
        fullyPaid: schedule.length > 0 && !nextDue,
        orderNumber: tx.orderNumber,
    };
};

export const isFullyPaid = (request) => paymentSummary(request).fullyPaid;

const INSTALMENT_LABEL = { FULL: 'full payment', ADVANCE: 'advance', BALANCE: 'balance' };

/** The one Order for this ticket, built from the locked terms (created on the first payment attempt). */
/**
 * The ticket's single order, built from the locked terms. A business buyer's company Purchase Order
 * (required or optional, per company settings) is reserved in the same transaction as the order, so a
 * lost race (two "Pay" clicks) never leaves a reservation behind.
 */
const ensureOrder = async (request, { companyPoId } = {}) => {
    if (request.transaction?.orderId) {
        const existing = await Order.findById(request.transaction.orderId);
        if (existing) return existing;
    }
    const t = request.transaction.lockedTerms;
    const buyer = await User.findById(request.userId?._id || request.userId).select('role companyId').lean();
    const isBusiness = ['b2bAdmin', 'b2bEmployee'].includes(buyer?.role) && !!buyer?.companyId;
    const vendor = await Vendor.findById(t.vendorId).select(SELLER_GST_FIELDS).lean();
    const shippingAddress = { ...(request.transaction.deliveryAddress?.toObject?.() || request.transaction.deliveryAddress || {}) };
    delete shippingAddress._id;
    const buyerState = resolveBuyerState(shippingAddress);
    const sellerState = resolveSellerState(vendor);
    const supplyType = determineSupplyType(sellerState, buyerState);

    const item = applyGSTSplit({
        vendorId: t.vendorId,
        name: t.itemName,
        image: request.image,
        price: round2(t.unitPrice),
        quantity: t.quantity,
        gstMode: 'manual',
        gstRate: t.gstRate,
        gstAmount: round2(t.taxAmount),
        taxableAmount: round2(t.subtotal),
        taxIncluded: false,
    }, supplyType);
    const { cgst, sgst, igst } = summarizeGST([item]);

    const orderId = generateOrderId();
    const session = await mongoose.startSession();
    try {
        let created;
        await session.withTransaction(async () => {
            const companyPo = isBusiness
                ? await companyPoForPurchase({
                    poId: companyPoId || undefined,
                    userId: buyer._id,
                    amount: round2(t.totalAmount),
                    lines: [{ vendorId: t.vendorId, categoryName: request.category }],
                    orderRef: orderId,
                    session,
                })
                : undefined;
            [created] = await Order.create([{
            orderId,
            userId: request.userId,
            companyId: isBusiness ? buyer.companyId : undefined,
            companyPo,
            items: [item],
            vendorItems: [{
                vendorId: t.vendorId,
                vendorName: vendor?.storeName || t.vendorName || 'Vendor',
                items: [item],
                subtotal: round2(t.subtotal),
                shipping: round2(t.deliveryCharge),
                tax: round2(t.taxAmount),
                discount: 0,
                status: 'pending',
                sellerState: sellerState?.name,
                sellerStateCode: sellerState?.code,
                supplyType,
                cgst, sgst, igst,
            }],
            shippingAddress,
            paymentMethod: 'card',
            paymentStatus: 'pending',
            // Hidden from the vendor until the first instalment is captured.
            awaitingPayment: true,
            paymentDetails: { amount: round2(t.totalAmount), status: 'created', gatewayName: 'Razorpay', paymentMethod: 'card' },
            subtotal: round2(t.subtotal),
            shipping: round2(t.deliveryCharge),
            tax: round2(t.taxAmount),
            taxBreakdown: summarizeGST([item]),
            placeOfSupply: buyerState ? { state: buyerState.name, code: buyerState.code } : undefined,
            discount: 0,
            total: round2(t.totalAmount),
            status: 'pending',
            estimatedDelivery: toDeliveryDate(t.deliveryEstimate) || undefined,
            requestProductId: request._id,
            orderType: 'product_request',
            paymentPlan: t.paymentTerms?.mode === 'PARTIAL_ADVANCE' ? 'PARTIAL_ADVANCE' : 'FULL_ADVANCE',
            amountPaid: 0,
            }], { session });
        });
        return created;
    } catch (err) {
        // Another click created it first: use that one.
        if (err?.code === 11000) {
            const existing = await Order.findOne({ requestProductId: request._id, paymentPlan: { $exists: true } });
            if (existing) return existing;
        }
        throw err;
    } finally {
        await session.endSession();
    }
};

const razorpayPayload = (entry) => ({
    id: entry.razorpayOrderId,
    amount: Math.round(entry.amount * 100),
    currency: 'INR',
    key: process.env.RAZORPAY_KEY_ID,
});

/**
 * Starts (or resumes) the payment of the next due instalment. Calling it again while that
 * instalment is open returns the same Razorpay order instead of creating another.
 */
export const startPayment = async (request, user, { companyPoId } = {}) => {
    const state = currentState(request);
    if (!PAYABLE_STATES.has(state)) {
        throw new ApiError(409, state === STATES.DISPUTED
            ? 'Payment is paused while a dispute is open.'
            : 'This purchase is not awaiting payment.');
    }
    if (request.transaction?.cancellation?.status === 'REQUESTED') {
        throw new ApiError(409, 'A cancellation request is pending. Payment is paused until it is decided.');
    }
    const summary = paymentSummary(request);
    if (!summary.nextDue) throw new ApiError(409, 'This purchase is already fully paid.');
    const { instalment, amount } = summary.nextDue;

    const open = (request.transaction.payments || []).find((p) => p.instalment === instalment && p.status === 'created');
    const order = await ensureOrder(request, { companyPoId });
    if (!request.transaction.orderId) {
        await ProductRequest.updateOne(
            { _id: request._id, 'transaction.orderId': { $exists: false } },
            { $set: { 'transaction.orderId': order._id, 'transaction.orderNumber': order.orderId, associatedOrderId: order._id } }
        );
    }
    if (open) return { razorpayOrder: razorpayPayload(open), instalment, amount, orderNumber: order.orderId };

    // Employee spending limits apply to every instalment (fails before money moves).
    await assertWithinSpendingLimits({ userId: user?.id || user?._id, role: user?.role, amount });

    const rzp = await createRazorpayOrder(amount, {
        receipt: `rcpt_${order.orderId}_${instalment[0]}`,
        notes: { kind: 'sourcenow', requestId: request.requestId, orderId: order.orderId, instalment },
    });
    const pushed = await ProductRequest.updateOne(
        { _id: request._id, 'transaction.payments': { $not: { $elemMatch: { instalment, status: { $in: ['created', 'captured'] } } } } },
        { $push: { 'transaction.payments': { instalment, amount, razorpayOrderId: rzp.id, status: 'created', createdAt: new Date() } } }
    );
    if (!pushed.modifiedCount) {
        // A simultaneous request opened this instalment first: hand back that one.
        const fresh = await ProductRequest.findById(request._id).lean();
        const winner = (fresh.transaction.payments || []).find((p) => p.instalment === instalment && p.status !== 'failed');
        if (winner?.status === 'captured') throw new ApiError(409, 'This instalment is already paid.');
        if (winner) return { razorpayOrder: razorpayPayload(winner), instalment, amount, orderNumber: order.orderId };
    }
    request.auditLog.push({ action: 'PAYMENT_STARTED', performedBy: request.userId, performerType: 'User', reason: `${INSTALMENT_LABEL[instalment]} ₹${amount} (Razorpay order ${rzp.id}).` });
    await ProductRequest.updateOne({ _id: request._id }, { $push: { auditLog: request.auditLog[request.auditLog.length - 1] } });
    return { razorpayOrder: rzp, instalment, amount, orderNumber: order.orderId };
};

/**
 * Records an instalment as captured, once. Returns { claimed, request }. `claimed` is false when the
 * other path (checkout callback / webhook) already recorded this payment.
 */
export const capturePayment = async ({ razorpayOrderId, razorpayPaymentId, method, source, gateway }) => {
    const claimedDoc = await ProductRequest.findOneAndUpdate(
        { 'transaction.payments': { $elemMatch: { razorpayOrderId, status: { $ne: 'captured' } } } },
        {
            $set: {
                'transaction.payments.$.status': 'captured',
                'transaction.payments.$.razorpayPaymentId': razorpayPaymentId,
                'transaction.payments.$.method': method || 'card',
                'transaction.payments.$.source': source,
                'transaction.payments.$.capturedAt': new Date(),
            },
        },
        { new: true }
    );
    if (!claimedDoc) {
        const request = await ProductRequest.findOne({ 'transaction.payments.razorpayOrderId': razorpayOrderId });
        if (!request) throw new ApiError(404, 'Payment not found.');
        const entry = request.transaction.payments.find((p) => p.razorpayOrderId === razorpayOrderId);
        if (entry.razorpayPaymentId !== razorpayPaymentId) {
            // A second, different payment for an already-paid instalment: give it back.
            sendAdminFinanceAlert({ alertType: 'pg_failure', amount: entry.amount, transactionId: razorpayPaymentId, reason: `Second payment for SourceNow ${request.requestId} ${entry.instalment} (already paid by ${entry.razorpayPaymentId}). Refund it manually.` })
                .catch((e) => console.error('[SourceNowPayment] finance alert failed:', e.message));
        }
        return { claimed: false, request };
    }

    const request = claimedDoc;
    const entry = request.transaction.payments.find((p) => p.razorpayOrderId === razorpayOrderId);
    // This instalment was claimed just now (once): its gateway fee belongs to the ticket's order.
    await recordGatewayCharges(request.transaction?.orderId, gateway);
    const summary = paymentSummary(request);
    request.transaction.amountPaid = summary.amountPaid;
    const state = currentState(request);
    const label = INSTALMENT_LABEL[entry.instalment];

    // Money arrived after the transaction was cancelled: keep the record and refund it.
    if ([STATES.CANCELLED, STATES.REFUNDED].includes(state)) {
        request.auditLog.push({ action: 'PAYMENT_AFTER_CANCELLATION', performedBy: request.userId, performerType: 'System', reason: `${label} ₹${entry.amount} (${razorpayPaymentId}) received after cancellation; refunding.` });
        await request.save();
        return { claimed: true, request: await settleCancelledTransaction(request, { reason: 'Payment received after the transaction was cancelled' }) };
    }

    const paidText = `${label} of ₹${entry.amount.toLocaleString('en-IN')} received (${razorpayPaymentId})`;
    if (state !== STATES.DISPUTED) {
        if (summary.fullyPaid) {
            setState(request, STATES.PAYMENT_COMPLETED, { byRole: 'system', note: `${paidText}. Fully paid: ₹${summary.amountPaid}.` });
            setState(request, STATES.FULFILMENT_IN_PROGRESS, { byRole: 'system', note: `Order ${request.transaction.orderNumber} sent to the vendor for fulfilment.` });
        } else {
            setState(request, STATES.FULFILMENT_IN_PROGRESS, { byRole: 'system', note: `${paidText}. Balance ₹${summary.amountDue} is due before dispatch.` });
        }
    }
    if (summary.fullyPaid) request.status = 'Confirmed';
    request.timeline.push({ status: request.status, comment: summary.fullyPaid ? `${paidText}. The purchase is fully paid.` : `${paidText}. Balance ₹${summary.amountDue} due before dispatch.` });
    request.auditLog.push({ action: 'PAYMENT_CAPTURED', performedBy: request.userId, performerType: 'System', reason: `${paidText} via ${source}.` });
    await request.save();

    // Order + PO follow the ledger.
    const poMethod = PO_PAYMENT_METHODS[method] || 'Card';
    await PurchaseOrder.updateOne(
        { _id: request.transaction.purchaseOrderId },
        {
            $set: {
                orderId: request.transaction.orderId,
                orderNumber: request.transaction.orderNumber,
                amountPaid: summary.amountPaid,
                paymentStatus: summary.fullyPaid ? 'Paid' : 'Partially Paid',
                paymentMethod: poMethod,
                'paymentDetails.transactionId': razorpayPaymentId,
                'paymentDetails.paidAt': new Date(),
            },
        }
    );
    if (summary.fullyPaid) {
        const paidOrder = await claimOrderPaid(request.transaction.orderId, {
            razorpayPaymentId, razorpayOrderId, transactionTime: new Date(), gatewayName: 'Razorpay',
            paymentMethod: method || 'card', status: 'captured', amount: summary.total,
        });
        if (paidOrder) {
            await Order.updateOne({ _id: paidOrder._id }, { $set: { amountPaid: summary.amountPaid } });
            await afterOrderPaid(paidOrder, { note: `SourceNow ${request.requestId} fully paid` });
        }
    } else {
        // The advance is in: the vendor sees the order and can prepare it. Dispatch waits for the balance.
        await Order.updateOne({ _id: request.transaction.orderId }, { $set: { amountPaid: summary.amountPaid, awaitingPayment: false } });
    }

    await postTransactionEvent(request, summary.fullyPaid
        ? `Payment received: ${label} ₹${entry.amount}. Fully paid (₹${summary.amountPaid}). Order ${request.transaction.orderNumber} is with the vendor for fulfilment.`
        : `Payment received: ${label} ₹${entry.amount}. Balance ₹${summary.amountDue} is due before dispatch. The vendor can start preparing the order.`);
    await notify('vendor', request.acceptedVendorId, summary.fullyPaid ? 'SourceNow Purchase Paid' : 'SourceNow Advance Received',
        summary.fullyPaid ? `"${request.productName}" is fully paid. Please fulfil order ${request.transaction.orderNumber}.` : `The advance for "${request.productName}" was paid. You can start preparing; the balance is due before dispatch.`, request);
    await notify('admin', null, 'SourceNow Payment Received', `${request.requestId}: ${paidText}.`, request);
    return { claimed: true, request };
};

/** Checkout callback: signature + amount checks, then the shared idempotent capture. */
export const verifyCheckoutPayment = async (request, body) => {
    const { razorpay_payment_id: paymentId, razorpay_order_id: rzpOrderId, razorpay_signature: signature } = body || {};
    if (!paymentId || !rzpOrderId || !signature) throw new ApiError(400, 'Missing payment parameters.');
    const entry = (request.transaction?.payments || []).find((p) => p.razorpayOrderId === rzpOrderId);
    if (!entry) throw new ApiError(400, 'Payment does not belong to this purchase.');
    if (entry.status === 'captured') {
        if (entry.razorpayPaymentId === paymentId) return { request, alreadyVerified: true };
        throw new ApiError(409, 'This instalment is already paid.');
    }
    if (!isValidRazorpaySignature(rzpOrderId, paymentId, signature)) {
        await ProductRequest.updateOne(
            { _id: request._id, 'transaction.payments': { $elemMatch: { razorpayOrderId: rzpOrderId, status: 'created' } } },
            { $set: { 'transaction.payments.$.status': 'failed', 'transaction.payments.$.failedAt': new Date(), 'transaction.payments.$.failureReason': 'Signature verification failed' } }
        );
        sendAdminFinanceAlert({ alertType: 'pg_failure', amount: entry.amount, transactionId: paymentId, reason: `SourceNow ${request.requestId}: payment signature mismatch.` })
            .catch((e) => console.error('[SourceNowPayment] finance alert failed:', e.message));
        throw new ApiError(400, 'Payment signature verification failed.');
    }
    const info = await fetchRazorpayPayment(paymentId);
    if (info && (Number(info.amount) !== Math.round(entry.amount * 100) || (info.order_id && info.order_id !== rzpOrderId))) {
        sendAdminFinanceAlert({ alertType: 'pg_failure', amount: entry.amount, transactionId: paymentId, reason: `SourceNow ${request.requestId}: paid amount ${info.amount} paise does not match ₹${entry.amount}.` })
            .catch((e) => console.error('[SourceNowPayment] finance alert failed:', e.message));
        throw new ApiError(400, 'The paid amount does not match this instalment. PLE has been alerted.');
    }
    const { request: updated, claimed } = await capturePayment({ razorpayOrderId: rzpOrderId, razorpayPaymentId: paymentId, method: info?.method, source: 'checkout', gateway: info });
    return { request: updated, alreadyVerified: !claimed };
};

/**
 * After a binding cancellation took effect: cancel the PO and the order, and refund every captured
 * instalment once (gateway first, PLE wallet if the gateway refuses). Returns the fresh request.
 */
export const settleCancelledTransaction = async (requestDoc, { reason = 'SourceNow transaction cancelled', by, byRole = 'system' } = {}) => {
    const tx = requestDoc.transaction || {};
    if (tx.purchaseOrderId) await PurchaseOrder.updateOne({ _id: tx.purchaseOrderId }, { $set: { status: 'Cancelled' } });
    if (tx.orderId) await Order.updateOne({ _id: tx.orderId, status: { $nin: ['cancelled', 'delivered'] } }, { $set: { status: 'cancelled' } });

    let refundedTotal = 0;
    for (const p of tx.payments || []) {
        if (p.status !== 'captured') continue;
        const claimed = await ProductRequest.findOneAndUpdate(
            { _id: requestDoc._id, 'transaction.payments': { $elemMatch: { _id: p._id, status: 'captured', 'refund.status': { $in: ['NONE', 'FAILED', null] } } } },
            { $set: { 'transaction.payments.$.refund.status': 'PROCESSING', 'transaction.payments.$.refund.amount': p.amount } },
            { new: true }
        );
        if (!claimed) continue;
        const setRefund = (fields) => ProductRequest.updateOne(
            { _id: requestDoc._id, 'transaction.payments._id': p._id },
            { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`transaction.payments.$.refund.${k}`, v])) }
        );
        try {
            const r = await refundRazorpayPayment(p.razorpayPaymentId, p.amount, { requestId: requestDoc.requestId, reason: String(reason).slice(0, 100) });
            await setRefund({ status: 'PROCESSED', refundId: r?.id, at: new Date() });
            refundedTotal += p.amount;
        } catch (gatewayErr) {
            try {
                await creditUserWallet({
                    userId: requestDoc.userId,
                    amount: p.amount,
                    category: 'refund',
                    description: `Refund for cancelled SourceNow purchase ${requestDoc.requestId} (${p.instalment})`,
                    orderId: tx.orderId,
                    idempotencyKey: `sourcenow_refund_${p._id}`,
                });
                await setRefund({ status: 'WALLET', at: new Date(), error: String(gatewayErr?.error?.description || gatewayErr?.message || gatewayErr).slice(0, 300) });
                refundedTotal += p.amount;
            } catch (walletErr) {
                await setRefund({ status: 'FAILED', error: String(walletErr?.message || walletErr).slice(0, 300) });
                sendAdminFinanceAlert({ alertType: 'refund_failure', amount: p.amount, transactionId: p.razorpayPaymentId, reason: `SourceNow ${requestDoc.requestId}: refund failed (${walletErr?.message}).` })
                    .catch((e) => console.error('[SourceNowPayment] finance alert failed:', e.message));
            }
        }
    }

    const fresh = await ProductRequest.findById(requestDoc._id);
    if (refundedTotal > 0) {
        setState(fresh, STATES.REFUNDED, { by, byRole, note: `₹${round2(refundedTotal)} refunded after cancellation.` });
        fresh.timeline.push({ status: fresh.status, comment: `₹${round2(refundedTotal)} refunded to the customer after cancellation.` });
        fresh.auditLog.push({ action: 'REFUND_ISSUED', performedBy: by || fresh.userId, performerType: by ? (byRole === 'admin' ? 'Admin' : byRole === 'vendor' ? 'Vendor' : 'User') : 'System', reason: `₹${round2(refundedTotal)}: ${reason}` });
        await fresh.save();
        if (tx.orderId) await Order.updateOne({ _id: tx.orderId }, { $set: { paymentStatus: 'refunded' } });
        if (tx.purchaseOrderId) await PurchaseOrder.updateOne({ _id: tx.purchaseOrderId }, { $set: { paymentStatus: 'Refunded' } });
        await postTransactionEvent(fresh, `₹${round2(refundedTotal)} refunded to the customer after the cancellation.`);
        await notify('user', fresh.userId, 'SourceNow Refund Issued', `₹${round2(refundedTotal)} for "${fresh.productName}" is being refunded.`, fresh);
    }
    return fresh;
};

/** The vendor (or PLE, or the courier) delivered a fully paid Source Now order: the ticket is complete. */
export const completeSourceNowOnDelivery = async (order) => {
    if (!order?.paymentPlan || !order.requestProductId) return;
    const request = await ProductRequest.findById(order.requestProductId);
    if (!request || ![STATES.PAYMENT_COMPLETED, STATES.FULFILMENT_IN_PROGRESS].includes(currentState(request)) || !isFullyPaid(request)) return;
    const note = `Order ${order.orderId} was delivered.`;
    setState(request, STATES.COMPLETED, { byRole: 'system', note });
    request.status = 'Completed';
    request.vendorFulfillmentStatus = 'FULFILLED';
    request.windowStatus = 'CLOSED';
    request.timeline.push({ status: 'Completed', comment: note });
    await request.save();
    await postTransactionEvent(request, note);
};

// ─── Razorpay webhook ────────────────────────────────────────────────────────

const HANDLED_EVENTS = new Set(['payment.captured', 'order.paid', 'payment.failed']);

const handleOrderEvent = async (order, event, payment) => {
    if (event === 'payment.failed') {
        await Order.updateOne({ _id: order._id, paymentStatus: { $nin: ['paid', 'refunded'] } }, { $set: { paymentStatus: 'failed', 'paymentDetails.status': 'failed' } });
        return 'marked_failed';
    }
    const expected = Math.round(Number(order.paymentDetails?.amount ?? order.total) * 100);
    if (Number(payment.amount) !== expected) {
        sendAdminFinanceAlert({ alertType: 'pg_failure', amount: order.total, transactionId: payment.id, reason: `Webhook amount ${payment.amount} paise does not match order ${order.orderId} (${expected} paise).` })
            .catch((e) => console.error('[RazorpayWebhook] finance alert failed:', e.message));
        return 'amount_mismatch';
    }
    if (order.status === 'cancelled') {
        try { await refundPaymentOnCancelledOrder(order._id, payment.id, order.userId); } catch { /* always throws 409 by design */ }
        return 'refunded_cancelled_order';
    }
    const base = order.paymentDetails?.toObject?.() || order.paymentDetails || {};
    const paid = await claimOrderPaid(order._id, {
        ...base,
        razorpayPaymentId: payment.id,
        razorpayOrderId: payment.order_id,
        transactionTime: new Date(),
        gatewayName: 'Razorpay',
        paymentMethod: payment.method || 'card',
        status: 'captured',
        cardNetwork: payment.card?.network,
        cardLast4: payment.card?.last4,
        bankName: payment.bank,
    });
    if (!paid) {
        const current = await Order.findById(order._id).select('paymentDetails.razorpayPaymentId orderId total').lean();
        if (current?.paymentDetails?.razorpayPaymentId && current.paymentDetails.razorpayPaymentId !== payment.id) {
            // A second, different payment for an order that is already paid: the customer was charged twice.
            sendAdminFinanceAlert({ alertType: 'pg_failure', amount: current.total, transactionId: payment.id, reason: `Second payment for order ${current.orderId} (already paid by ${current.paymentDetails.razorpayPaymentId}). Refund it.` })
                .catch((e) => console.error('[RazorpayWebhook] finance alert failed:', e.message));
            return 'duplicate_payment_alerted';
        }
        return 'already_paid';
    }
    await afterOrderPaid(paid, { note: 'Payment confirmed by Razorpay webhook' });
    await recordGatewayCharges(paid._id, payment);
    return 'paid';
};

const handleSourceNowEvent = async (request, event, payment) => {
    const entry = request.transaction.payments.find((p) => p.razorpayOrderId === payment.order_id);
    if (event === 'payment.failed') {
        await ProductRequest.updateOne(
            { _id: request._id, 'transaction.payments': { $elemMatch: { razorpayOrderId: payment.order_id, status: 'created' } } },
            { $set: { 'transaction.payments.$.status': 'failed', 'transaction.payments.$.failedAt': new Date(), 'transaction.payments.$.failureReason': String(payment.error_description || 'Payment failed').slice(0, 300) } }
        );
        return 'marked_failed';
    }
    if (Number(payment.amount) !== Math.round(entry.amount * 100)) {
        sendAdminFinanceAlert({ alertType: 'pg_failure', amount: entry.amount, transactionId: payment.id, reason: `Webhook amount ${payment.amount} paise does not match SourceNow ${request.requestId} ${entry.instalment} (₹${entry.amount}).` })
            .catch((e) => console.error('[RazorpayWebhook] finance alert failed:', e.message));
        return 'amount_mismatch';
    }
    const { claimed } = await capturePayment({ razorpayOrderId: payment.order_id, razorpayPaymentId: payment.id, method: payment.method, source: 'webhook', gateway: payment });
    return claimed ? 'captured' : 'already_captured';
};

/**
 * Processes one Razorpay webhook delivery. Throws ApiError(400) for a bad signature; any other error
 * forgets the event so that Razorpay's automatic retry is processed.
 */
export const handleRazorpayWebhook = async ({ rawBody, signature, eventId }) => {
    if (!isValidWebhookSignature(rawBody, signature)) throw new ApiError(400, 'Invalid webhook signature.');
    let body;
    try { body = JSON.parse(rawBody); } catch { throw new ApiError(400, 'Invalid webhook body.'); }
    const event = body?.event;
    if (!HANDLED_EVENTS.has(event)) return { status: 'ignored', event };

    const payment = body.payload?.payment?.entity || {};
    const rzpOrderId = payment.order_id || body.payload?.order?.entity?.id;
    if (!payment.id || !rzpOrderId) return { status: 'ignored', event };
    if (!payment.order_id) payment.order_id = rzpOrderId;
    if (payment.currency && payment.currency !== 'INR') return { status: 'ignored', event, reason: 'currency' };

    const id = String(eventId || `${event}:${payment.id}`);
    try {
        await PaymentWebhookEvent.create({ eventId: id, event, razorpayOrderId: rzpOrderId, razorpayPaymentId: payment.id, amount: payment.amount });
    } catch (err) {
        if (err?.code === 11000) return { status: 'duplicate', event };
        throw err;
    }

    try {
        let target = 'Unmatched';
        let result = 'no_matching_payment';
        const request = await ProductRequest.findOne({ 'transaction.payments.razorpayOrderId': rzpOrderId });
        if (request) {
            target = 'SourceNow';
            result = await handleSourceNowEvent(request, event, payment);
        } else {
            const group = await Order.find({ 'paymentDetails.razorpayOrderId': rzpOrderId });
            const order = group[0];
            if (group.length > 1) {
                target = 'Order';
                const expected = Math.round(group.reduce((s, o) => s + o.total, 0) * 100);
                if (event === 'payment.failed') result = 'ignored';
                else if (Number(payment.amount) !== expected) result = 'amount_mismatch';
                else result = (await captureRfqPayment({ orders: group, razorpayOrderId: rzpOrderId, razorpayPaymentId: payment.id, payment })) ? 'captured' : 'already_captured';
            } else if (order && !order.paymentPlan) {
                target = 'Order';
                result = await handleOrderEvent(order, event, payment);
            }
        }
        await PaymentWebhookEvent.updateOne({ eventId: id }, { $set: { target, result, processedAt: new Date() } });
        return { status: 'processed', event, target, result };
    } catch (err) {
        await PaymentWebhookEvent.deleteOne({ eventId: id }).catch(() => {});
        throw err;
    }
};
