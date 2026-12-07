import mongoose from 'mongoose';
import Order from '../models/Order.model.js';
import Vendor from '../models/Vendor.model.js';
import VendorWallet from '../models/VendorWallet.model.js';
import InternalPurchaseRequest from '../models/InternalPurchaseRequest.model.js';
import ApiError from '../utils/ApiError.js';
import { istDateRangeFilter } from '../utils/istDateRange.js';

/**
 * Seller sales reporting and reconciliation (Procurement Requirements §14).
 *
 * Recognition policy (applied identically to every category and both panels):
 *  - Unit: one seller's lines on one order (Order.vendorItems[]). Orders are the single source of truth;
 *    Purchase Orders, RFQ records and SourceNow ledgers are never added on top, so no sale is counted twice.
 *  - Category: Multi-item RFQ (multiRfqId) → SourceNow (requestProductId / product_request) →
 *    Single-item RFQ (rfqId / rfq) → Regular eStore (everything else). Exactly one per order.
 *  - Sale (counted in category and Total Seller Sales): payment confirmed (paid/captured/success), or a
 *    cash/COD order that was delivered; and the order/seller lines not cancelled, returned or refunded.
 *  - Pending: not yet fully paid (includes a SourceNow advance; the amount received is shown).
 *  - Failed payments are never sales. Cancelled / returned / refunded lines are reported under refunds
 *    and cancellations, never in sales.
 *  - Amounts: taxable value, GST and delivery are kept apart; gross = taxable + GST + delivery.
 *    Platform fee and seller net come from the Commission ledger; gateway charges from Razorpay.
 *  - PLE's own lines (no seller) are PLE in-house sales; internal PLE purchases are a separate class and
 *    never seller sales.
 */

export const CATEGORIES = ['REGULAR', 'SINGLE_RFQ', 'MULTI_RFQ', 'SOURCENOW'];
export const CATEGORY_LABELS = {
    REGULAR: 'Regular eStore orders',
    SINGLE_RFQ: 'Single-item RFQ',
    MULTI_RFQ: 'Multi-item RFQ',
    SOURCENOW: 'SourceNow',
};
export const STATES = ['sale', 'pending', 'failed', 'cancelled', 'returned', 'refunded'];
const PAID = ['paid', 'captured', 'success'];
const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const oid = (v) => (mongoose.isValidObjectId(v) ? new mongoose.Types.ObjectId(String(v)) : null);

const n0 = (e) => ({ $ifNull: [e, 0] });
const itemTaxable = {
    $cond: [
        { $gt: [n0('$$this.taxableAmount'), 0] },
        '$$this.taxableAmount',
        { $subtract: [{ $multiply: [n0('$$this.price'), n0('$$this.quantity')] }, n0('$$this.discount')] },
    ],
};
const groupGross = (g) => ({
    $add: [
        { $reduce: { input: { $ifNull: [`${g}.items`, []] }, initialValue: 0, in: { $add: ['$$value', itemTaxable, n0('$$this.gstAmount')] } } },
        n0(`${g}.shipping`),
    ],
});

const categoryExpr = {
    $switch: {
        branches: [
            { case: { $ne: [{ $ifNull: ['$multiRfqId', null] }, null] }, then: 'MULTI_RFQ' },
            { case: { $or: [{ $ne: [{ $ifNull: ['$requestProductId', null] }, null] }, { $eq: ['$orderType', 'product_request'] }] }, then: 'SOURCENOW' },
            { case: { $or: [{ $ne: [{ $ifNull: ['$rfqId', null] }, null] }, { $eq: ['$orderType', 'rfq'] }] }, then: 'SINGLE_RFQ' },
        ],
        default: 'REGULAR',
    },
};

const stateExpr = {
    $switch: {
        branches: [
            { case: { $or: [{ $eq: ['$status', 'cancelled'] }, { $eq: ['$vg.status', 'cancelled'] }] }, then: 'cancelled' },
            { case: { $eq: ['$status', 'returned'] }, then: 'returned' },
            { case: { $eq: ['$paymentStatus', 'refunded'] }, then: 'refunded' },
            { case: { $eq: ['$paymentStatus', 'failed'] }, then: 'failed' },
            { case: { $in: ['$paymentStatus', PAID] }, then: 'sale' },
            { case: { $and: [{ $in: ['$paymentMethod', ['cod', 'cash']] }, { $eq: ['$status', 'delivered'] }] }, then: 'sale' },
        ],
        default: 'pending',
    },
};

/** Validates and normalises the filters shared by every report call. */
export const parseFilters = (q = {}) => {
    const f = { from: q.from, to: q.to };
    if (q.category) {
        const c = String(q.category).toUpperCase();
        if (!CATEGORIES.includes(c)) throw new ApiError(400, `Unknown category. Use one of: ${CATEGORIES.join(', ')}.`);
        f.category = c;
    }
    if (q.status) {
        const s = String(q.status).toLowerCase();
        if (!ORDER_STATUSES.includes(s)) throw new ApiError(400, `Unknown order status. Use one of: ${ORDER_STATUSES.join(', ')}.`);
        f.status = s;
    }
    if (q.state) {
        const s = String(q.state).toLowerCase();
        if (!STATES.includes(s)) throw new ApiError(400, `Unknown sales state. Use one of: ${STATES.join(', ')}.`);
        f.state = s;
    }
    return f;
};

/** Pipeline producing one row per (order, seller) with category, state and the money split. */
const linesPipeline = ({ from, to, category, status, state }, sellerIds) => {
    const match = { isDeleted: { $ne: true }, ...istDateRangeFilter({ from, to }, 'createdAt') };
    if (status) match.status = status;
    if (sellerIds) match['vendorItems.vendorId'] = { $in: sellerIds };
    const p = [
        { $match: match },
        { $addFields: { allGross: { $reduce: { input: { $ifNull: ['$vendorItems', []] }, initialValue: 0, in: { $add: ['$$value', groupGross('$$this')] } } } } },
        { $unwind: '$vendorItems' },
        { $set: { vg: '$vendorItems' } },
    ];
    if (sellerIds) p.push({ $match: { 'vg.vendorId': { $in: sellerIds } } });
    p.push(
        {
            $project: {
                orderMongoId: '$_id',
                orderId: 1,
                createdAt: 1,
                orderStatus: '$status',
                paymentStatus: 1,
                paymentMethod: 1,
                sellerId: '$vg.vendorId',
                sellerName: '$vg.vendorName',
                category: categoryExpr,
                state: stateExpr,
                taxable: { $reduce: { input: { $ifNull: ['$vg.items', []] }, initialValue: 0, in: { $add: ['$$value', itemTaxable] } } },
                gst: { $reduce: { input: { $ifNull: ['$vg.items', []] }, initialValue: 0, in: { $add: ['$$value', n0('$$this.gstAmount')] } } },
                shipping: n0('$vg.shipping'),
                gross: groupGross('$vg'),
                allGross: 1,
                orderRefunded: n0('$refundDetails.totalRefunded'),
                amountPaid: n0('$amountPaid'),
                gwFee: n0('$gatewayCharges.fee'),
                gwTax: n0('$gatewayCharges.tax'),
            },
        },
        // Share of order-level amounts (refunds, gateway charges, part payments) that belongs to this seller.
        { $set: { share: { $cond: [{ $gt: ['$allGross', 0] }, { $divide: ['$gross', '$allGross'] }, 1] } } },
    );
    if (category) p.push({ $match: { category } });
    if (state) p.push({ $match: { state } });
    p.push({
        $lookup: {
            from: 'commissions',
            let: { o: '$orderMongoId', v: '$sellerId' },
            pipeline: [
                { $match: { $expr: { $and: [{ $eq: ['$orderId', '$$o'] }, { $eq: ['$vendorId', '$$v'] }] } } },
                { $project: { commission: 1, vendorEarnings: 1, clearanceStatus: 1, status: 1 } },
                { $limit: 1 },
            ],
            as: 'comm',
        },
    }, { $set: { comm: { $first: '$comm' } } });
    return p;
};

const emptyMoney = () => ({ count: 0, taxable: 0, gst: 0, shipping: 0, gross: 0 });
const emptyBucket = () => ({
    categories: Object.fromEntries(CATEGORIES.map((c) => [c, { label: CATEGORY_LABELS[c], ...emptyMoney() }])),
    totalSales: emptyMoney(),
    counts: { orders: 0, sales: 0, completed: 0, pending: 0, failed: 0, cancelled: 0, returned: 0, refunded: 0 },
    payments: { successful: 0, pending: 0, pendingReceived: 0, failedCount: 0 },
    refundsAndCancellations: { refunded: 0, cancelledValue: 0, returnedValue: 0 },
    charges: { platformFee: 0, gatewayFee: 0, gatewayTax: 0, salesWithoutCommissionRecord: 0 },
    settlement: { sellerNet: 0, awaitingDelivery: 0, onHold: 0, cleared: 0, settled: 0 },
});

const add = (b, r) => {
    const n = r.count;
    b.counts.orders += n;
    b.counts[r._id.state === 'sale' ? 'sales' : r._id.state] += n;
    if (r._id.state === 'sale') {
        const c = b.categories[r._id.category];
        for (const k of ['taxable', 'gst', 'shipping', 'gross']) { c[k] += r[k]; b.totalSales[k] += r[k]; }
        c.count += n;
        b.totalSales.count += n;
        b.counts.completed += r.delivered;
        b.payments.successful += r.gross;
        b.charges.platformFee += r.platformFee;
        b.charges.salesWithoutCommissionRecord += r.noComm;
        b.settlement.sellerNet += r.sellerNet;
        b.settlement.awaitingDelivery += r.netPendingDelivery;
        b.settlement.onHold += r.netOnHold;
        b.settlement.cleared += r.netCleared;
        b.settlement.settled += r.netSettled;
    }
    if (r._id.state === 'pending') { b.payments.pending += r.gross; b.payments.pendingReceived += r.received; }
    if (r._id.state === 'failed') b.payments.failedCount += n;
    if (r._id.state === 'cancelled') b.refundsAndCancellations.cancelledValue += r.gross;
    if (r._id.state === 'returned') b.refundsAndCancellations.returnedValue += r.gross;
    b.refundsAndCancellations.refunded += r.refunded;
    b.charges.gatewayFee += r.gwFee;
    b.charges.gatewayTax += r.gwTax;
};

const roundDeep = (o) => {
    if (typeof o === 'number') return round2(o);
    if (Array.isArray(o)) return o.map(roundDeep);
    if (o instanceof mongoose.Types.ObjectId) return String(o);
    if (o instanceof Date) return o;
    if (o && typeof o === 'object' && Object.getPrototypeOf(o) === Object.prototype) {
        return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, roundDeep(v)]));
    }
    return o;
};

const net = (clearance) => ({ $cond: [{ $eq: ['$comm.clearanceStatus', clearance] }, n0('$comm.vendorEarnings'), 0] });

/** Grouped figures: one bucket per seller (null = PLE in-house). */
const aggregateBySeller = async (filters, sellerIds) => {
    const rows = await Order.aggregate([
        ...linesPipeline(filters, sellerIds),
        {
            $group: {
                _id: { seller: '$sellerId', category: '$category', state: '$state' },
                sellerName: { $last: '$sellerName' },
                count: { $sum: 1 },
                delivered: { $sum: { $cond: [{ $eq: ['$orderStatus', 'delivered'] }, 1, 0] } },
                taxable: { $sum: '$taxable' },
                gst: { $sum: '$gst' },
                shipping: { $sum: '$shipping' },
                gross: { $sum: '$gross' },
                received: { $sum: { $min: [{ $multiply: ['$amountPaid', '$share'] }, '$gross'] } },
                refunded: {
                    $sum: {
                        $cond: [
                            { $gt: ['$orderRefunded', 0] },
                            { $multiply: ['$orderRefunded', '$share'] },
                            { $cond: [{ $eq: ['$state', 'refunded'] }, '$gross', 0] },
                        ],
                    },
                },
                gwFee: { $sum: { $multiply: ['$gwFee', '$share'] } },
                gwTax: { $sum: { $multiply: ['$gwTax', '$share'] } },
                platformFee: { $sum: n0('$comm.commission') },
                sellerNet: { $sum: n0('$comm.vendorEarnings') },
                noComm: { $sum: { $cond: [{ $and: [{ $ne: ['$sellerId', null] }, { $eq: [{ $ifNull: ['$comm', null] }, null] }] }, 1, 0] } },
                netPendingDelivery: { $sum: net('pending_delivery') },
                netOnHold: { $sum: net('on_hold') },
                netCleared: { $sum: net('cleared') },
                netSettled: { $sum: net('settled') },
            },
        },
    ]);
    const bySeller = new Map();
    for (const r of rows) {
        const key = r._id.seller ? String(r._id.seller) : 'PLE';
        if (!bySeller.has(key)) bySeller.set(key, { sellerId: r._id.seller ? key : null, sellerName: r.sellerName, ...emptyBucket() });
        add(bySeller.get(key), r);
    }
    return bySeller;
};

const sellerIdsFor = (user) => {
    const ids = user.role === 'managed_vendor' ? [user.shopId, user.id || user._id] : [user.id || user._id];
    return ids.filter(Boolean).map(oid).filter(Boolean);
};

export const POLICY = [
    'A sale is counted once payment is confirmed (cash on delivery: once delivered).',
    'Pending payments, including a SourceNow advance awaiting its balance, are shown separately and not counted.',
    'Failed payments are never counted. Cancelled, returned and refunded orders are shown under refunds and cancellations.',
    'Each order is counted once, in exactly one category; purchase orders and tickets are not added again.',
    'Gross = taxable value + GST + delivery. Platform fee and seller net come from the commission ledger; gateway charges as reported by Razorpay.',
];

/** Seller dashboard: its own sales only. */
export const sellerReport = async (user, query) => {
    const filters = parseFilters(query);
    const ids = sellerIdsFor(user);
    const bySeller = await aggregateBySeller(filters, ids);
    const bucket = emptyBucket();
    for (const b of bySeller.values()) {
        for (const c of CATEGORIES) for (const k of ['count', 'taxable', 'gst', 'shipping', 'gross']) bucket.categories[c][k] += b.categories[c][k];
        for (const sec of ['totalSales', 'counts', 'payments', 'refundsAndCancellations', 'charges', 'settlement']) {
            for (const k of Object.keys(bucket[sec])) bucket[sec][k] += b[sec][k];
        }
    }
    const wallet = await VendorWallet.findOne({ vendorId: { $in: ids } }).select('totalEarnings onHold available reserved withdrawn totalCommission').lean();
    return roundDeep({
        filters,
        ...bucket,
        wallet: wallet ? { onHold: wallet.onHold || 0, available: wallet.available || 0, reserved: wallet.reserved || 0, withdrawn: wallet.withdrawn || 0, totalEarnings: wallet.totalEarnings || 0 } : null,
        policy: POLICY,
    });
};

/** PLE Admin: every seller, PLE in-house sales, and internal purchases as a separate class. */
export const adminReport = async (query) => {
    const filters = parseFilters(query);
    const sellerFilter = query.vendorId ? [oid(query.vendorId)].filter(Boolean) : null;
    if (query.vendorId && !sellerFilter.length) throw new ApiError(400, 'Invalid seller.');
    const bySeller = await aggregateBySeller(filters, sellerFilter);
    const pleInHouse = bySeller.get('PLE') || null;
    bySeller.delete('PLE');

    const ids = [...bySeller.keys()].map(oid);
    const vendors = await Vendor.find({ _id: { $in: ids } }).select('storeName name status').lean();
    const vName = new Map(vendors.map((v) => [String(v._id), v.storeName || v.name]));
    const sellers = [...bySeller.values()]
        .map((b) => ({ ...b, sellerName: vName.get(b.sellerId) || b.sellerName || 'Unknown seller' }))
        .sort((a, b) => b.totalSales.gross - a.totalSales.gross);

    const totals = emptyBucket();
    for (const b of sellers) {
        for (const c of CATEGORIES) for (const k of ['count', 'taxable', 'gst', 'shipping', 'gross']) totals.categories[c][k] += b.categories[c][k];
        for (const sec of ['totalSales', 'counts', 'payments', 'refundsAndCancellations', 'charges', 'settlement']) {
            for (const k of Object.keys(totals[sec])) totals[sec][k] += b[sec][k];
        }
    }

    // Internal PLE purchases (§13): PLE is the buyer; a separate class, never seller sales.
    const ipRange = istDateRangeFilter({ from: filters.from, to: filters.to }, 'po.issueDate');
    const ip = await InternalPurchaseRequest.aggregate([
        { $match: { status: { $in: ['PO Generated', 'Issued to Supplier', 'Closed'] }, ...ipRange } },
        { $group: { _id: '$status', count: { $sum: 1 }, subtotal: { $sum: '$po.subtotal' }, tax: { $sum: '$po.tax' }, total: { $sum: '$po.total' }, toPleVendors: { $sum: { $cond: [{ $ifNull: ['$supplier.vendorId', false] }, 1, 0] } } } },
    ]);
    const internalPurchases = { count: 0, subtotal: 0, tax: 0, total: 0, toPleVendors: 0, byStatus: {} };
    for (const r of ip) {
        internalPurchases.byStatus[r._id] = { count: r.count, total: r.total };
        for (const k of ['count', 'subtotal', 'tax', 'total', 'toPleVendors']) internalPurchases[k] += r[k];
    }

    return roundDeep({
        filters: { ...filters, vendorId: query.vendorId || undefined },
        sellerTotals: totals,
        sellers,
        pleInHouse,
        internalPurchases,
        policy: POLICY,
    });
};

/** The transactions behind the figures, newest first. */
export const transactions = async ({ user, admin = false, query }) => {
    const filters = parseFilters(query);
    let ids = null;
    if (!admin) ids = sellerIdsFor(user);
    else if (query.vendorId === 'PLE') ids = null;
    else if (query.vendorId) ids = [oid(query.vendorId)].filter(Boolean);
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 25));
    const pipe = linesPipeline(filters, ids);
    if (admin && query.vendorId === 'PLE') pipe.push({ $match: { sellerId: null } });
    const [out] = await Order.aggregate([
        ...pipe,
        { $sort: { createdAt: -1, _id: 1 } },
        {
            $facet: {
                rows: [
                    { $skip: (page - 1) * limit },
                    { $limit: limit },
                    {
                        $project: {
                            _id: 0, orderMongoId: 1, orderId: 1, createdAt: 1, orderStatus: 1, paymentStatus: 1, paymentMethod: 1,
                            sellerId: 1, sellerName: 1, category: 1, state: 1, taxable: 1, gst: 1, shipping: 1, gross: 1,
                            received: { $min: [{ $multiply: ['$amountPaid', '$share'] }, '$gross'] },
                            platformFee: '$comm.commission', sellerNet: '$comm.vendorEarnings', clearance: '$comm.clearanceStatus',
                        },
                    },
                ],
                total: [{ $count: 'n' }],
            },
        },
    ]);
    const total = out?.total?.[0]?.n || 0;
    return { items: roundDeep(out?.rows || []), total, page, pages: Math.max(1, Math.ceil(total / limit)) };
};
