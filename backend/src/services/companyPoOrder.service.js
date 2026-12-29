/**
 * Using a company PO (models/CompanyPO.model.js) on a checkout order.
 *
 *  - Checkout reserves the order total on the PO, atomically.
 *  - The order goes straight to the seller. PLE only views company POs; there is no approval step.
 *  - Value is consumed only when goods are delivered. Cancellation releases it,
 *    and a processed refund gives consumed value back.
 *
 * The balance is always recalculated from the order's current state (syncOrderPo), so running it
 * twice can never reserve, consume or release the same money twice.
 *
 * A PO is a procurement authorization only. It does not pay for the order or grant credit.
 */
import B2BCompany from '../models/B2BCompany.model.js';
import User from '../models/User.model.js';
import mongoose from 'mongoose';
import CompanyPO from '../models/CompanyPO.model.js';
import POSignatory from '../models/POSignatory.model.js';
import ApiError from '../utils/ApiError.js';
import { round2, inr, signatoryProblems } from './companyPO.service.js';

export const FORWARD_ORDER_STATUSES = ['processing', 'shipped', 'out_for_delivery', 'delivered'];
export const PO_VALUE_LOCKED_MESSAGE = 'The value of an order placed on a company Purchase Order cannot be changed. Cancel it and place a new order so the PO is authorized again.';
export const PO_REJECTED_MESSAGE = 'PLE had rejected the company Purchase Order on this order, so it cannot be fulfilled. Please cancel it.';

// Only orders rejected while PLE still reviewed POs stay blocked: their PO value was already released.
export const isPoRejected = (order) => !!order?.companyPo?.poId && order.companyPo.reviewStatus === 'rejected';

const historyEntry = (action, actor, note, after) => ({
    action, actorId: actor?.id, actorRole: actor?.role, at: new Date(), note, after,
});

/* ───────────────────────────── eligibility ───────────────────────────── */

/** Least privilege: a user only ever sees POs allocated to them. */
export const isAllocatedTo = (po, user) => {
    const mode = po.allocation?.mode || 'company';
    if (mode === 'company') return true;
    if (mode === 'departments') return !!user.department && po.allocation.departments.includes(user.department);
    return (po.allocation?.userIds || []).some((id) => String(id) === String(user._id));
};

/**
 * Why this PO cannot cover this purchase (empty list = it can).
 * `lines` are { vendorId, categoryId, categoryName }.
 */
export const checkoutProblems = (po, signatory, { amount, lines = [], now = new Date() }) => {
    const problems = [];
    const status = po.effectiveLifecycleStatus;
    if (status !== 'active') problems.push(`PO is ${status.replace(/_/g, ' ')}.`);
    if (po.issueDate > now) problems.push('PO issue date is in the future.');
    problems.push(...signatoryProblems(signatory, { value: po.originalValue, poType: po.poType, department: po.department, now }));

    if (po.usagePolicy === 'single_use' && (po.reservedAmount > 0 || po.consumedAmount > 0)) {
        problems.push('This single-use PO is already used on another order.');
    }
    if (amount > po.availableAmount) {
        problems.push(`Order total ${inr(amount)} is more than the PO's available balance of ${inr(po.availableAmount)}.`);
    }

    const vendors = (po.purchaseScope?.vendorIds || []).map(String);
    if (vendors.length && lines.some((l) => !vendors.includes(String(l.vendorId)))) {
        problems.push('The cart has items from a seller this PO does not cover.');
    }
    const categories = (po.purchaseScope?.categories || []).map((c) => c.toLowerCase());
    if (categories.length) {
        const covered = (l) => [l.categoryId, l.categoryName].some((v) => v && categories.includes(String(v).toLowerCase()));
        if (lines.some((l) => !covered(l))) problems.push('The cart has items from a category this PO does not cover.');
    }
    return problems;
};

/* ───────────────────────────── reservation ───────────────────────────── */

/**
 * Reserves `amount` on the PO inside the order's transaction and returns the block to store on the order.
 * The conditional update is what stops two checkouts from spending the same balance.
 */
export const reservePoForOrder = async ({ poId, user, amount, lines, orderRef, session }) => {
    if (!user?.companyId || !['b2bAdmin', 'b2bEmployee'].includes(user.role)) {
        throw new ApiError(403, 'Only business accounts can use a company Purchase Order.');
    }
    if (!mongoose.isValidObjectId(poId)) throw new ApiError(400, 'Selected Purchase Order is not valid.');
    const po = await CompanyPO.findOne({ _id: poId, companyId: user.companyId }).session(session);
    // Same answer for "does not exist" and "not yours".
    if (!po || !isAllocatedTo(po, user)) throw new ApiError(404, 'This Purchase Order is not available to you.');
    const signatory = po.signatoryId
        ? await POSignatory.findOne({ _id: po.signatoryId, companyId: user.companyId }).session(session)
        : null;
    const problems = checkoutProblems(po, signatory, { amount, lines });
    if (problems.length) throw new ApiError(400, `This Purchase Order cannot be used. ${problems.join(' ')}`);

    const filter = {
        _id: po._id,
        lifecycleStatus: 'active',
        $expr: { $gte: [{ $subtract: [{ $subtract: ['$originalValue', '$consumedAmount'] }, '$reservedAmount'] }, amount - 0.001] },
    };
    if (po.usagePolicy === 'single_use') Object.assign(filter, { reservedAmount: 0, consumedAmount: 0 });

    const actor = { id: user._id, role: user.role };
    const updated = await CompanyPO.findOneAndUpdate(
        filter,
        {
            $inc: { reservedAmount: amount },
            $push: {
                history: {
                    $each: [
                        historyEntry('PO_SELECTED_AT_CHECKOUT', actor, `Order ${orderRef}`),
                        historyEntry('PO_AMOUNT_RESERVED', actor, `Order ${orderRef}`, { amount }),
                    ],
                },
            },
        },
        { new: true, session }
    );
    if (!updated) throw new ApiError(409, 'The Purchase Order balance changed while you were checking out. Please review it and try again.');

    return {
        poId: po._id,
        poNumber: po.poNumber,
        plePoId: po.plePoId,
        amount,
        reservedAmount: amount,
        consumedAmount: 0,
        reviewStatus: 'not_required',
    };
};

/** The company setting "PO required", checked for a business buyer. */
export const assertPoChosenIfRequired = async (user, poId, session = null) => {
    if (poId || !user?.companyId || !['b2bAdmin', 'b2bEmployee'].includes(user.role)) return;
    const company = await B2BCompany.findById(user.companyId).select('poRequired').session(session);
    if (company?.poRequired) {
        throw new ApiError(400, 'Your company requires a Purchase Order for every purchase. Please select an eligible PO.');
    }
};

/**
 * The single entry point for every B2B purchase path (cart, chat offer, Source Now, RFQ).
 * Returns the block to store on the order, or undefined when no PO is used and none is required.
 */
export const companyPoForPurchase = async ({ poId, userId, amount, lines, orderRef, session }) => {
    const user = userId ? await User.findById(userId).select('companyId department role').session(session) : null;
    await assertPoChosenIfRequired(user, poId, session);
    if (!poId) return undefined;
    return reservePoForOrder({ poId, user, amount, lines, orderRef, session });
};

/* ───────────────────────────── balance sync ───────────────────────────── */

/** What this order should currently hold on its PO. `refunded` is the total already refunded. */
export const targetPoAmounts = (order, refunded = 0) => {
    const amount = order.companyPo.amount;
    if (order.companyPo.reviewStatus === 'rejected') return { reserved: 0, consumed: 0 };

    const groups = order.vendorItems?.length ? order.vendorItems : [{ status: order.status, subtotal: amount }];
    const weights = groups.map((g) => Math.max(0, (g.subtotal || 0) + (g.tax || 0) + (g.shipping || 0) - (g.discount || 0)));
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let open = 0;
    let delivered = 0;
    groups.forEach((g, i) => {
        const share = totalWeight ? weights[i] / totalWeight : 1 / groups.length;
        const isDelivered = ['delivered', 'returned'].includes(g.status)
            || (['delivered', 'returned'].includes(order.status) && g.status !== 'cancelled');
        if (isDelivered) delivered += share;
        else if (g.status !== 'cancelled' && order.status !== 'cancelled') open += share;
    });

    return {
        reserved: round2(amount * open),
        consumed: round2(Math.max(0, amount * delivered - refunded)),
    };
};

const itemValue = (i) => Math.max(0, (i.price || 0) * (i.quantity || 0) + (i.taxIncluded ? 0 : (i.gstAmount || 0)) - (i.discount || 0));

/**
 * The order's reserved and consumed amounts split over its items. Delivery is recorded per seller,
 * so a seller's items move together. Rounding differences go to the largest line.
 */
export const poLineLedger = (order, totals) => {
    const groups = order.vendorItems?.length ? order.vendorItems : [{ status: order.status, items: order.items }];
    const rows = groups.flatMap((g) => {
        const delivered = ['delivered', 'returned'].includes(g.status) || (['delivered', 'returned'].includes(order.status) && g.status !== 'cancelled');
        const released = !delivered && (g.status === 'cancelled' || order.status === 'cancelled');
        return (g.items || []).map((i) => ({ productId: i.productId, name: i.name, quantity: i.quantity, value: itemValue(i), delivered, released }));
    });
    const spread = (key, pick) => {
        const chosen = rows.filter(pick);
        const weight = chosen.reduce((sum, r) => sum + r.value, 0);
        rows.forEach((r) => { r[key] = 0; });
        if (!chosen.length) return;
        chosen.forEach((r) => { r[key] = round2(totals[key === 'reservedAmount' ? 'reserved' : 'consumed'] * (weight ? r.value / weight : 1 / chosen.length)); });
        const target = totals[key === 'reservedAmount' ? 'reserved' : 'consumed'];
        const drift = round2(target - chosen.reduce((sum, r) => sum + r[key], 0));
        if (drift) {
            const largest = chosen.reduce((a, b) => (b[key] > a[key] ? b : a));
            largest[key] = round2(largest[key] + drift);
        }
    };
    spread('reservedAmount', (r) => !r.delivered && !r.released);
    spread('consumedAmount', (r) => r.delivered);
    return rows.map(({ productId, name, quantity, reservedAmount, consumedAmount, delivered, released }) => ({
        productId, name, quantity, reservedAmount, consumedAmount, state: delivered ? 'delivered' : (released || totals.reserved === 0 ? 'released' : 'reserved'),
    }));
};

const applySync = async (orderId, session) => {
    // Looked up by name to avoid a circular import with the Order model.
    const Order = mongoose.model('Order');
    const order = await Order.findById(orderId).session(session);
    if (!order?.companyPo?.poId) return;

    const ReturnRequest = mongoose.models.ReturnRequest;
    const returns = ReturnRequest
        ? await ReturnRequest.find({ orderId: order._id, refundStatus: 'processed' }).select('refundAmount').session(session)
        : [];
    const refunded = returns.reduce((sum, r) => sum + (Number(r.refundAmount) || 0), 0);

    const { reserved, consumed } = targetPoAmounts(order, refunded);
    const reservedDelta = round2(reserved - (order.companyPo.reservedAmount || 0));
    const consumedDelta = round2(consumed - (order.companyPo.consumedAmount || 0));
    if (!reservedDelta && !consumedDelta) return;

    const note = `Order ${order.orderId}`;
    const events = [];
    if (consumedDelta > 0) events.push(historyEntry('PO_AMOUNT_CONSUMED', null, note, { amount: consumedDelta }));
    if (consumedDelta < 0) events.push(historyEntry('PO_CONSUMED_AMOUNT_RETURNED', null, `${note} (refund)`, { amount: -consumedDelta }));
    const released = round2(-reservedDelta - Math.max(0, consumedDelta));
    if (released > 0) events.push(historyEntry('PO_RESERVATION_RELEASED', null, note, { amount: released }));

    await CompanyPO.updateOne(
        { _id: order.companyPo.poId },
        [
            {
                // Pipeline update so rounding can never leave a tiny negative balance.
                $set: {
                    reservedAmount: { $max: [0, { $round: [{ $add: ['$reservedAmount', reservedDelta] }, 2] }] },
                    consumedAmount: { $max: [0, { $round: [{ $add: ['$consumedAmount', consumedDelta] }, 2] }] },
                    history: { $concatArrays: ['$history', { $literal: events }] },
                },
            },
        ],
        { session }
    );
    await Order.updateOne(
        { _id: order._id },
        { $set: { 'companyPo.reservedAmount': reserved, 'companyPo.consumedAmount': consumed, 'companyPo.lines': poLineLedger(order, { reserved, consumed }) } },
        { session }
    );
};

/** Brings the PO balance in line with the order. Joins the caller's transaction when there is one. */
export const syncOrderPo = async (orderId, session = null) => {
    if (session?.inTransaction()) return applySync(orderId, session);
    const own = await mongoose.startSession();
    try {
        await own.withTransaction(() => applySync(orderId, own));
    } finally {
        await own.endSession();
    }
};
