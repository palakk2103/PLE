/**
 * PLE review aids: compare an order with the line items on the company PO, and raise warning flags.
 * They inform the reviewer; the decision stays with the reviewer.
 */
import Product from '../models/Product.model.js';
import { reservationAlertDays } from './poReservationAlert.service.js';
import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import CompanyPO from '../models/CompanyPO.model.js';
import { round2, inr, cleanText } from './companyPO.service.js';

export const MAX_PO_ITEMS = 200;

/** Validates the line items typed from the PO document. Items are optional. */
export const readPoItems = (list, originalValue) => {
    if (list === undefined || list === null) return [];
    if (!Array.isArray(list) || list.length > MAX_PO_ITEMS) throw new ApiError(400, `PO items must be a list of at most ${MAX_PO_ITEMS} lines.`);
    const items = list.map((raw, i) => {
        const quantity = Number(raw?.quantity);
        const unitPrice = Number(raw?.unitPrice);
        if (!Number.isFinite(quantity) || quantity <= 0) throw new ApiError(400, `PO item ${i + 1}: quantity must be more than 0.`);
        if (!Number.isFinite(unitPrice) || unitPrice <= 0) throw new ApiError(400, `PO item ${i + 1}: unit price must be more than 0.`);
        return {
            description: cleanText(raw?.description, { min: 1, max: 200, label: `PO item ${i + 1} description` }),
            sku: cleanText(raw?.sku, { max: 80, label: `PO item ${i + 1} SKU` }),
            quantity,
            unitPrice: round2(unitPrice),
        };
    });
    const linesTotal = round2(items.reduce((sum, it) => sum + it.quantity * it.unitPrice, 0));
    if (originalValue && linesTotal > originalValue + 0.01) {
        throw new ApiError(400, `PO items add up to ${inr(linesTotal)}, which is more than the PO value of ${inr(originalValue)}.`);
    }
    return items;
};

const norm = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The PO line for an ordered item: by SKU when both have one, otherwise by the same name. */
const findPoLine = (poItems, item, sku) => (sku && poItems.find((p) => p.sku && norm(p.sku) === norm(sku)))
    || poItems.find((p) => norm(p.description) === norm(item.name));

/**
 * `skuByProduct` maps productId -> SKU. `otherOrders` are the other live orders on the same PO,
 * so that quantities are checked against what the PO has left, not only this order.
 */
export const matchOrderToPo = (order, po, { skuByProduct = new Map(), otherOrders = [] } = {}) => {
    const poItems = po.items || [];
    if (!poItems.length) return { hasPoItems: false, lines: [], mismatches: 0 };

    const lineKey = (line) => (line ? String(poItems.indexOf(line)) : null);
    const lineFor = (item) => findPoLine(poItems, item, skuByProduct.get(String(item.productId)));
    const alreadyOrdered = new Map();
    otherOrders.forEach((o) => (o.items || []).forEach((item) => {
        const key = lineKey(lineFor(item));
        if (key !== null) alreadyOrdered.set(key, (alreadyOrdered.get(key) || 0) + item.quantity);
    }));

    const usedHere = new Map();
    const lines = (order.items || []).map((item) => {
        const line = lineFor(item);
        const key = lineKey(line);
        const issues = [];
        if (!line) {
            issues.push('This item is not on the PO.');
        } else {
            usedHere.set(key, (usedHere.get(key) || 0) + item.quantity);
            const total = (alreadyOrdered.get(key) || 0) + usedHere.get(key);
            if (total > line.quantity) issues.push(`Quantity goes over the PO: ${total} ordered in all, PO allows ${line.quantity}.`);
            if (item.price > line.unitPrice + 0.01) issues.push(`Unit price ${inr(item.price)} is above the PO price ${inr(line.unitPrice)}.`);
        }
        return {
            name: item.name,
            sku: skuByProduct.get(String(item.productId)) || '',
            quantity: item.quantity,
            unitPrice: item.price,
            gstAmount: item.gstAmount || 0,
            poDescription: line?.description || '',
            poQuantity: line?.quantity ?? null,
            poUnitPrice: line?.unitPrice ?? null,
            orderedElsewhere: key !== null ? (alreadyOrdered.get(key) || 0) : 0,
            issues,
        };
    });
    return { hasPoItems: true, lines, mismatches: lines.filter((l) => l.issues.length).length };
};

/** For each PO line: how much is ordered on live orders, and how much of that has been delivered. */
export const poLineUsage = async (po) => {
    const poItems = po.items || [];
    if (!poItems.length) return [];
    const orders = await mongoose.model('Order').find({ 'companyPo.poId': po._id, status: { $ne: 'cancelled' }, 'companyPo.reviewStatus': { $ne: 'rejected' } })
        .select('status items vendorItems').lean();
    const products = await Product.find({ _id: { $in: orders.flatMap((o) => o.items.map((i) => i.productId)).filter(Boolean) } }).select('sku').lean();
    const sku = new Map(products.map((p) => [String(p._id), p.sku]));
    const usage = poItems.map((p) => ({ description: p.description, sku: p.sku || '', quantity: p.quantity, unitPrice: p.unitPrice, ordered: 0, delivered: 0 }));

    orders.forEach((order) => {
        const groups = order.vendorItems || [];
        groups.filter((g) => g.status !== 'cancelled').forEach((group) => {
            // Delivery is recorded per seller, so all of a seller's items are delivered together.
            const delivered = ['delivered', 'returned'].includes(group.status) || ['delivered', 'returned'].includes(order.status);
            (group.items || []).forEach((item) => {
                const line = findPoLine(poItems, item, sku.get(String(item.productId)));
                if (!line) return;
                const row = usage[poItems.indexOf(line)];
                row.ordered += item.quantity;
                if (delivered) row.delivered += item.quantity;
            });
        });
    });
    return usage.map((row) => ({ ...row, remaining: Math.max(0, row.quantity - row.ordered) }));
};

const SOON_MS = 7 * 24 * 60 * 60 * 1000;

/** Things a reviewer should look at. `severity` is 'high' or 'warning'. */
export const reviewFlags = async ({ order, po, signatory, match, now = new Date() }) => {
    const flags = [];
    const add = (code, severity, message) => flags.push({ code, severity, message });

    if (match.mismatches) add('LINE_MISMATCH', 'high', `${match.mismatches} order line(s) do not match the PO.`);
    if (!match.hasPoItems) add('NO_PO_ITEMS', 'warning', 'No line items are recorded for this PO. Compare the order with the document.');

    const lifecycle = po.effectiveLifecycleStatus;
    if (lifecycle !== 'active') add('PO_NOT_ACTIVE', 'high', `The PO is ${lifecycle.replace(/_/g, ' ')}.`);
    else if (po.expiryDate && po.expiryDate - now < SOON_MS) add('PO_EXPIRING', 'warning', 'The PO expires within 7 days.');

    if (!po.documents?.length) add('NO_DOCUMENT', 'high', 'No PO document is attached.');
    if (!signatory || signatory.effectiveStatus(now) !== 'verified') {
        add('SIGNATORY_NOT_VALID', 'high', 'The signatory authority is missing or no longer verified.');
    } else if (po.createdBy && signatory.history?.some((h) => h.action === 'SIGNATORY_AUTHORITY_VERIFIED' && String(h.actorId) === String(po.createdBy))) {
        add('SELF_VERIFIED_SIGNATORY', 'warning', 'The person who registered this PO also verified its signatory.');
    }

    const hashes = (po.documents || []).map((d) => d.sha256).filter(Boolean);
    if (hashes.length && await CompanyPO.exists({ _id: { $ne: po._id }, 'documents.sha256': { $in: hashes } })) {
        add('DUPLICATE_DOCUMENT', 'high', 'The same document file is attached to another PO record.');
    }

    if (po.duplicateSequence > 0) add('DUPLICATE_PO_NUMBER', 'warning', `This PO number is registered more than once. Reason given: ${po.duplicateReason || 'none'}`);

    if (order.companyPo?.reservedAmount > 0 && order.createdAt && now - order.createdAt > reservationAlertDays() * 864e5) {
        add('RESERVATION_OLD', 'warning', `Value has been reserved for more than ${reservationAlertDays()} days.`);
    }

    if (po.usagePolicy === 'single_use') {
        const others = await mongoose.model('Order').countDocuments({ _id: { $ne: order._id }, 'companyPo.poId': po._id, status: { $ne: 'cancelled' }, 'companyPo.reviewStatus': { $ne: 'rejected' } });
        if (others) add('SINGLE_USE_CONFLICT', 'high', 'This single-use PO is also on another live order.');
    }
    return flags;
};
