import Commission from '../models/Commission.model.js';
import Vendor from '../models/Vendor.model.js';
import { groupGstChargedOnTop } from '../utils/gstUtils.js';

/**
 * Calculate commission for a vendor order item group
 * @param {string} vendorId
 * @param {number} subtotal
 * @returns {{ commission, vendorEarnings, commissionRate }}
 */
export const calculateCommission = async (vendorId, subtotal) => {
    const vendor = await Vendor.findById(vendorId).select('commissionRate');
    if (!vendor) throw new Error(`Vendor not found: ${vendorId}`);

    const commissionRate = vendor.commissionRate || 10;
    const commission = parseFloat(((subtotal * commissionRate) / 100).toFixed(2));
    const vendorEarnings = parseFloat((subtotal - commission).toFixed(2));

    return { commissionRate, commission, vendorEarnings };
};

/**
 * Get commission summary for a vendor
 */
export const getVendorCommissionSummary = async (vendorId) => {
    const result = await Commission.aggregate([
        { $match: { vendorId: vendorId } },
        {
            $group: {
                _id: '$status',
                total: { $sum: '$vendorEarnings' },
                count: { $sum: 1 },
            },
        },
    ]);

    return result.reduce((acc, r) => {
        acc[r._id] = { total: r.total, count: r.count };
        return acc;
    }, {});
};

/**
 * Seller earnings / platform fee for routes that do not write a Commission at order creation
 * (single-item B2B RFQ, Multi-item RFQ, SourceNow). Checkout and Consumer RFQ orders already have
 * theirs, so this changes nothing for them. One record per (order, seller): the upsert is keyed on
 * both, so repeated calls are no-ops. Callers run once each (after the atomic paid-claim, and on the
 * delivered transition), so the two never race.
 * Same rule as checkout: the vendor's commission rate (default 10%) on its group subtotal.
 * PLE's own lines (no vendorId) are PLE sales, not seller sales, and get none.
 */
export const ensureOrderCommissions = async (order, { session } = {}) => {
    if (!order?._id) return 0;
    let created = 0;
    for (const g of order.vendorItems || []) {
        if (!g?.vendorId) continue;
        // eslint-disable-next-line no-await-in-loop
        const exists = await Commission.exists({ orderId: order._id, vendorId: g.vendorId }).session(session || null);
        if (exists) continue;
        const items = g.items || [];
        const subtotal = Number(g.subtotal) > 0
            ? Number(g.subtotal)
            : items.reduce((s, i) => s + (Number(i.taxableAmount) || (Number(i.price) || 0) * (Number(i.quantity) || 0)), 0);
        // eslint-disable-next-line no-await-in-loop
        const vendor = await Vendor.findById(g.vendorId).select('commissionRate storeName').session(session || null).lean();
        if (!vendor) continue;
        const commissionRate = vendor.commissionRate || 10;
        const commission = parseFloat(((subtotal * commissionRate) / 100).toFixed(2));
        // GST the buyer paid on top goes to the seller with its earnings (it files and pays it).
        const gstCollected = groupGstChargedOnTop(g);
        // eslint-disable-next-line no-await-in-loop
        const res = await Commission.updateOne(
            { orderId: order._id, vendorId: g.vendorId },
            {
                $setOnInsert: {
                    orderId: order._id, vendorId: g.vendorId, vendorName: g.vendorName || vendor.storeName,
                    subtotal: parseFloat(subtotal.toFixed(2)), commissionRate, commission, gstCollected,
                    vendorEarnings: parseFloat((subtotal - commission + gstCollected).toFixed(2)),
                    status: 'pending', clearanceStatus: 'pending_delivery',
                },
            },
            { upsert: true, session }
        );
        if (res.upsertedCount) created++;
    }
    return created;
};
