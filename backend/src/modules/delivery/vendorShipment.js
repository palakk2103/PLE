const PAID_STATUSES = ['paid', 'captured', 'success'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Cash is collected on delivery only for an unpaid COD / cash order. */
export const isCashOnDelivery = (order) =>
    ['cod', 'cash'].includes(order?.paymentMethod) && !PAID_STATUSES.includes(order?.paymentStatus);

const groupValue = (group) => {
    const gstOnTop = (group.items || []).reduce((s, i) => s + (i.taxIncluded ? 0 : (i.gstAmount || 0)), 0);
    return Math.max(0, (group.subtotal || 0) + gstOnTop + (group.shipping || 0) - (group.discount || 0));
};

/**
 * What the buyer pays for one vendor's parcel: that vendor's share of order.total, so delivery,
 * GST charged on top, coupon and loyalty points are all counted. The last vendor takes the
 * rounding remainder, so the parcels always add up to the order total.
 */
export const vendorShipmentAmount = (order, vendorGroup) => {
    const total = round2(order?.total);
    const groups = order?.vendorItems || [];
    const index = groups.findIndex((g) => String(g.vendorId?._id || g.vendorId) === String(vendorGroup?.vendorId?._id || vendorGroup?.vendorId));
    if (groups.length < 2 || index < 0) return total;

    const values = groups.map(groupValue);
    const sum = values.reduce((s, v) => s + v, 0);
    const share = (i) => round2(sum > 0 ? (total * values[i]) / sum : total / groups.length);
    if (index < groups.length - 1) return share(index);
    return round2(total - groups.slice(0, -1).reduce((s, _, i) => s + share(i), 0));
};

const idOf = (v) => String(v?._id || v || '');

/** An order with two or more sellers ships as one parcel per seller. */
export const isSplitOrder = (order) => (order?.vendorItems?.length || 0) > 1;

/**
 * The order ID sent to the courier. Each seller of a split order needs their own (ORD-1-V1, ORD-1-V2);
 * a single-seller order keeps its order ID.
 */
export const shipmentReference = (order, vendorGroup) => {
    const orderId = String(order.orderId || order._id);
    const index = (order.vendorItems || []).findIndex((g) => idOf(g.vendorId) === idOf(vendorGroup?.vendorId));
    return isSplitOrder(order) && index >= 0 ? `${orderId}-V${index + 1}` : orderId;
};

const RANK = { pending: 0, processing: 1, shipped: 2, delivered: 3 };

/**
 * Moves one seller's part of a split order forward from a courier status, and returns the status the
 * whole order should move to (null if it stays). Never moves backwards. Courier cancellations and
 * returns are left to a person: they only concern one parcel.
 */
export const advanceVendorGroup = (order, vendorId, status) => {
    const group = (order.vendorItems || []).find((g) => idOf(g.vendorId) === idOf(vendorId));
    if (!group || !(RANK[status] > RANK[group.status])) return null;
    group.status = status;

    const live = order.vendorItems.map((g) => g.status).filter((s) => s !== 'cancelled');
    let next = 'pending';
    if (live.every((s) => s === 'delivered')) next = 'delivered';
    else if (live.includes('shipped') || live.includes('delivered')) next = 'shipped';
    else if (live.includes('processing')) next = 'processing';
    return RANK[next] > (RANK[order.status] ?? Infinity) ? next : null;
};

const ORDER_RANK = { pending: 0, processing: 1, shipped: 2, out_for_delivery: 3, delivered: 4 };

/**
 * The same for an order with one seller: keeps the seller's status in step with the courier and
 * returns the status the order should move to (null if it stays). A late or repeated courier
 * message never moves it backwards, and a delivered order is never cancelled by the courier.
 */
export const applyCourierStatus = (order, status) => {
    if (['cancelled', 'returned'].includes(order.status)) return null;
    const group = order.vendorItems?.[0];
    if (status === 'returned') return status;
    if (status === 'cancelled') {
        if (order.status === 'delivered') return null;
        if (group) group.status = status;
        return status;
    }
    if (group && group.status !== 'cancelled' && RANK[status] > RANK[group.status]) group.status = status;
    return ORDER_RANK[status] > ORDER_RANK[order.status] ? status : null;
};
