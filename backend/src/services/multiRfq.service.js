import { isProductBlocked, assertNoBlockedProducts } from '../utils/productVisibility.js';
import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import { rfqKycValuesFromClient } from './kycFiles.service.js';
import MultiItemRFQ from '../models/MultiItemRFQ.model.js';
import RfqCart from '../models/RfqCart.model.js';
import Product from '../models/Product.model.js';
import Vendor from '../models/Vendor.model.js';
import ManagedShop from '../models/ManagedShop.model.js';
import User from '../models/User.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import PurchaseOrder from '../models/PurchaseOrder.model.js';
import Order from '../models/Order.model.js';
import { resolveOwnership } from './consumerRfq.service.js';
import { createNotification } from './notification.service.js';
import { companyShippingAddress } from './rfqOrder.service.js';
import { companyPoForPurchase } from './companyPoOrder.service.js';
import { moderateMessage, MODERATION_ACTION } from './chatModeration.service.js';
import { generateOrderId } from '../utils/generateOrderId.js';
import { generateTrackingNumber } from '../utils/generateTrackingNumber.js';
import { resolveSellerState, resolveBuyerState, determineSupplyType, applyGSTSplit, summarizeGST } from '../utils/gstUtils.js';

/**
 * Multi-item RFQ (Procurement Requirements §3, §12.1, §15): RFQ cart → one master RFQ with line items
 * → each line routed only to its own seller → versioned vendor quotations (partial / package) →
 * per-line awards → one PO + one fulfilment order per vendor award.
 */

export const MAX_LINES = 50;
const GST_RATES = [0, 5, 12, 18, 28];
const OPEN_FOR_QUOTES = ['Submitted', 'Quotations Received', 'Partially Awarded'];
const CLOSED_LINE = ['Awarded', 'Not Awarded', 'Cancelled'];
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const idOf = (v) => String(v?._id || v || '');

/** Saves the RFQ; a concurrent change by someone else (optimistic concurrency) becomes a clear 409. */
const save = async (rfq, opts) => {
    try {
        await rfq.save(opts);
    } catch (err) {
        if (err?.name === 'VersionError') throw new ApiError(409, 'This RFQ was just updated by someone else. Refresh and try again.');
        throw err;
    }
};

const notify = (recipientType, recipientId, title, message, rfq) => createNotification({
    recipientId, recipientType, title, message, type: 'system',
    data: { multiRfqId: String(rfq._id), masterRfqId: rfq.masterRfqId },
}).catch((e) => console.warn('[MultiRFQ] notification failed:', e.message));

/** A listed catalogue product that can be put in an RFQ (stock is not required: RFQ quantities may exceed it). */
const assertRfqable = (product) => {
    const live = product
        && product.isActive !== false
        && product.isVisible !== false
        && !isProductBlocked(product)
        && (!product.approvalStatus || product.approvalStatus === 'approved')
        && (!product.publicationStatus || product.publicationStatus === 'published');
    if (!live) throw new ApiError(400, `${product?.name || 'This product'} is no longer available for RFQ.`);
};

const PRODUCT_FIELDS = 'name image images categoryId vendorId shopId listingType isActive isVisible approvalStatus adminBlock.isBlocked publicationStatus price unit';

/** Seller of a catalogue product: its vendor, or PLE for admin-owned / managed-shop listings. */
const sellerOf = async (product) => {
    const { targetType, sellerId } = await resolveOwnership(product);
    if (targetType === 'vendor') {
        const v = await Vendor.findById(sellerId).select('storeName name').lean();
        return { sellerType: 'vendor', vendorId: sellerId, sellerName: v?.storeName || v?.name || 'Vendor' };
    }
    const shop = product.shopId ? await ManagedShop.findById(product.shopId).select('name').lean() : null;
    return { sellerType: 'admin', shopId: product.shopId || undefined, sellerName: shop?.name || 'PLE' };
};

// ─── RFQ cart ────────────────────────────────────────────────────────────────

export const getCart = async (userId) => {
    const cart = await RfqCart.findOne({ userId }).lean();
    const items = cart?.items || [];
    const products = await Product.find({ _id: { $in: items.map((i) => i.productId) } })
        .select(PRODUCT_FIELDS).populate('categoryId', 'name').lean();
    const byId = new Map(products.map((p) => [String(p._id), p]));
    const out = [];
    for (const item of items) {
        const p = byId.get(String(item.productId));
        let seller = null;
        let available = true;
        try {
            assertRfqable(p);
            seller = await sellerOf(p);
        } catch {
            available = false;
        }
        out.push({
            ...item,
            productName: p?.name || 'Product no longer listed',
            productImage: p?.image || p?.images?.[0],
            price: p?.price,
            categoryName: p?.categoryId?.name,
            sellerType: seller?.sellerType,
            sellerName: seller?.sellerName,
            vendorId: seller?.vendorId,
            available,
        });
    }
    return { items: out, count: out.length };
};

const cleanLineInput = (input) => {
    const quantity = Number(input?.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000000) throw new ApiError(400, 'Quantity must be a whole number of at least 1.');
    return {
        quantity,
        configuration: str(input?.configuration, 1000),
        specifications: str(input?.specifications, 2000),
        instructions: str(input?.instructions, 1000),
    };
};

export const addToCart = async (userId, input) => {
    if (!mongoose.isValidObjectId(input?.productId)) throw new ApiError(400, 'Choose a product.');
    const product = await Product.findById(input.productId).select(PRODUCT_FIELDS).lean();
    if (!product) throw new ApiError(404, 'Product not found.');
    assertRfqable(product);
    await sellerOf(product); // the product must have a seller that can receive RFQs
    const cart = await RfqCart.findOneAndUpdate({ userId }, { $setOnInsert: { userId, items: [] } }, { upsert: true, new: true });
    const existing = cart.items.find((i) => String(i.productId) === String(product._id));
    // Adding a product that is already in the cart updates its line; fields not sent are kept.
    const fields = cleanLineInput(existing ? { ...existing.toObject(), ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } : input);
    if (existing) {
        Object.assign(existing, fields);
    } else {
        if (cart.items.length >= MAX_LINES) throw new ApiError(400, `An RFQ can have at most ${MAX_LINES} products.`);
        cart.items.push({ productId: product._id, ...fields });
    }
    await cart.save();
    return getCart(userId);
};

export const updateCartItem = async (userId, productId, input) => {
    const cart = await RfqCart.findOne({ userId });
    const item = cart?.items.find((i) => String(i.productId) === String(productId));
    if (!item) throw new ApiError(404, 'This product is not in your RFQ cart.');
    Object.assign(item, cleanLineInput({ ...item.toObject(), ...input }));
    await cart.save();
    return getCart(userId);
};

export const removeCartItem = async (userId, productId) => {
    await RfqCart.updateOne({ userId }, { $pull: { items: { productId } } });
    return getCart(userId);
};

export const clearCart = async (userId) => {
    await RfqCart.updateOne({ userId }, { $set: { items: [] } });
    return getCart(userId);
};

// ─── submission ──────────────────────────────────────────────────────────────

const newMasterId = () => {
    const d = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `MRFQ-${d}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
};

/**
 * Submits the user's RFQ cart as one master RFQ. Every line keeps its product and seller and is
 * routed only to that seller. Idempotent per `submissionKey`.
 */
export const submitFromCart = async (actor, body) => {
    const { userId, role, companyId } = actor;
    const submissionKey = str(body?.submissionKey, 100);
    if (submissionKey) {
        const existing = await MultiItemRFQ.findOne({ companyId, submissionKey });
        if (existing) return { rfq: existing, duplicate: true };
    }
    const title = str(body?.title, 200);
    if (!title) throw new ApiError(400, 'Give the RFQ a title.');
    const d = body?.delivery || {};
    const delivery = { address: str(d.address, 500), city: str(d.city, 100), state: str(d.state, 100), zipCode: str(d.zipCode, 20) };
    if (!delivery.address || !delivery.city || !delivery.state || !delivery.zipCode) throw new ApiError(400, 'Enter the delivery address, city, state and PIN code.');
    if (d.requiredBy) {
        const when = new Date(d.requiredBy);
        if (Number.isNaN(when.getTime())) throw new ApiError(400, 'Invalid required delivery date.');
        if (when < new Date(Date.now() - 86400000)) throw new ApiError(400, 'The required delivery date is in the past.');
        delivery.requiredBy = when;
    }

    const cart = await RfqCart.findOne({ userId }).lean();
    const items = cart?.items || [];
    if (!items.length) throw new ApiError(400, 'Your RFQ cart is empty. Add products first.');

    const [user, company] = await Promise.all([
        User.findById(userId).select('name email phone').lean(),
        B2BCompany.findById(companyId).select('companyName businessEmail businessPhone').lean(),
    ]);
    const masterRfqId = newMasterId();
    const lines = [];
    const problems = [];
    for (const [i, item] of items.entries()) {
        const product = await Product.findById(item.productId).select(PRODUCT_FIELDS).populate('categoryId', 'name').lean();
        try {
            assertRfqable(product);
            const seller = await sellerOf(product);
            lines.push({
                lineId: `${masterRfqId}-L${i + 1}`,
                productId: product._id,
                productName: product.name,
                productImage: product.image || product.images?.[0],
                categoryId: product.categoryId?._id,
                categoryName: product.categoryId?.name,
                ...seller,
                quantity: item.quantity,
                unit: product.unit || 'units',
                configuration: item.configuration,
                specifications: item.specifications,
                instructions: item.instructions,
            });
        } catch (err) {
            problems.push(`${product?.name || 'A product'}: ${err.message}`);
        }
    }
    if (problems.length) throw new ApiError(422, `Remove or replace these products first. ${problems.join(' ')}`);

    const lineVendorIds = new Set(lines.filter((l) => l.vendorId).map((l) => String(l.vendorId)));
    const packageVendorIds = [...new Set((body?.packageVendorIds || []).map(String))];
    if (packageVendorIds.some((v) => !lineVendorIds.has(v))) throw new ApiError(400, 'Only vendors of products in this RFQ can be authorised to quote the whole package.');

    const c = body?.contact || {};
    let rfq;
    try {
        rfq = await MultiItemRFQ.create({
            masterRfqId,
            title,
            companyId,
            companyName: company?.companyName,
            createdBy: { userId, role, name: user?.name },
            contact: {
                name: str(c.name, 100) || user?.name,
                email: str(c.email, 200) || user?.email || company?.businessEmail,
                phone: str(c.phone, 30) || user?.phone || company?.businessPhone,
            },
            delivery,
            paymentPreference: str(body?.paymentPreference, 300),
            commonInstructions: str(body?.commonInstructions, 3000),
            attachments: rfqKycValuesFromClient(Array.isArray(body?.attachments) ? body.attachments : []).filter((a) => typeof a === 'string' && (/^https?:\/\//.test(a) || a.startsWith('kyc-private:'))).slice(0, 10),
            packageVendorIds,
            submissionKey,
            lines,
            auditLog: [{ action: 'SUBMITTED', byRole: role, by: userId, byName: user?.name, note: `${lines.length} line item(s) to ${new Set(lines.map((l) => l.vendorId ? String(l.vendorId) : 'PLE')).size} seller(s).` }],
        });
    } catch (err) {
        if (err?.code === 11000 && submissionKey) {
            const existing = await MultiItemRFQ.findOne({ companyId, submissionKey });
            if (existing) return { rfq: existing, duplicate: true };
        }
        throw err;
    }
    await RfqCart.updateOne({ userId }, { $set: { items: [] } });

    // Each vendor hears only about its own lines (or the package, when authorised).
    const perVendor = new Map();
    for (const l of lines) if (l.vendorId) perVendor.set(String(l.vendorId), (perVendor.get(String(l.vendorId)) || 0) + 1);
    for (const [vendorId, count] of perVendor) {
        await notify('vendor', vendorId, 'New Multi-item RFQ', `${company?.companyName || 'A company'} requests a quotation for ${count} of your product(s) in ${masterRfqId}.`, rfq);
    }
    for (const vendorId of packageVendorIds) {
        await notify('vendor', vendorId, 'Package quotation invited', `You are authorised to quote the complete package (${lines.length} products) in ${masterRfqId}.`, rfq);
    }
    const pleLines = lines.filter((l) => l.sellerType === 'admin').length;
    await notify('admin', null, 'New Multi-item RFQ', `${company?.companyName || 'A company'} submitted ${masterRfqId} (${lines.length} lines${pleLines ? `, ${pleLines} for PLE to quote` : ''}).`, rfq);
    return { rfq, duplicate: false };
};

// ─── views ───────────────────────────────────────────────────────────────────

const plain = (rfq) => (rfq?.toObject ? rfq.toObject() : rfq);

export const isPackageVendor = (rfq, vendorId) => (rfq.packageVendorIds || []).some((v) => idOf(v) === String(vendorId));
export const vendorCanSee = (rfq, vendorId) => (rfq.lines || []).some((l) => idOf(l.vendorId) === String(vendorId)) || isPackageVendor(rfq, vendorId);

/** What the buying company sees: everything about its RFQ. */
export const customerView = (rfq) => {
    const r = plain(rfq);
    delete r.submissionKey;
    return r;
};

/** What a vendor sees: its own lines (all lines when authorised for the package), only its own quotations and awards. */
export const vendorView = (rfq, vendorId) => {
    const r = plain(rfq);
    const me = String(vendorId);
    const pkg = isPackageVendor(r, me);
    const lines = r.lines
        .filter((l) => pkg || idOf(l.vendorId) === me)
        .map((l) => {
            const mine = idOf(l.vendorId) === me;
            // A package vendor must not learn whether competitors have quoted another seller's line.
            return mine ? l : { ...l, vendorId: undefined, shopId: undefined, sellerName: 'Another seller', otherSeller: true, status: l.status === 'Quoted' ? 'Open' : l.status };
        });
    return {
        _id: r._id,
        masterRfqId: r.masterRfqId,
        title: r.title,
        companyName: r.companyName,
        contact: r.contact,
        delivery: r.delivery,
        paymentPreference: r.paymentPreference,
        commonInstructions: r.commonInstructions,
        attachments: r.attachments,
        status: r.status,
        packageAuthorised: pkg,
        lines,
        quotations: r.quotations.filter((q) => idOf(q.vendorId) === me),
        awards: r.awards.filter((a) => idOf(a.vendorId) === me),
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
    };
};

/** PLE Admin sees everything (monitoring + quoting PLE's own lines). */
export const adminView = (rfq) => plain(rfq);

export const listSummary = (r, vendorId) => {
    const lines = vendorId ? r.lines.filter((l) => idOf(l.vendorId) === String(vendorId)) : r.lines;
    const sellers = new Set(r.lines.map((l) => (l.vendorId ? idOf(l.vendorId) : 'PLE')));
    return {
        _id: r._id,
        masterRfqId: r.masterRfqId,
        title: r.title,
        companyName: r.companyName,
        status: r.status,
        createdAt: r.createdAt,
        requiredBy: r.delivery?.requiredBy,
        lineCount: lines.length,
        totalLines: vendorId ? undefined : r.lines.length,
        sellerCount: vendorId ? undefined : sellers.size,
        quotationCount: vendorId ? r.quotations.filter((q) => idOf(q.vendorId) === String(vendorId)).length : r.quotations.filter((q) => q.status !== 'superseded').length,
        awardCount: vendorId ? r.awards.filter((a) => idOf(a.vendorId) === String(vendorId)).length : r.awards.length,
        packageAuthorised: vendorId ? isPackageVendor(r, vendorId) : undefined,
        createdByName: r.createdBy?.name,
    };
};

// ─── quotations ──────────────────────────────────────────────────────────────

const refreshLineStatuses = (rfq) => {
    for (const line of rfq.lines) {
        if (CLOSED_LINE.includes(line.status) || line.awardedQty > 0) continue;
        const quoted = rfq.quotations.some((q) => ['active', 'partially_awarded'].includes(q.status) && q.lines.some((ql) => ql.lineId === line.lineId));
        line.status = quoted ? 'Quoted' : 'Open';
    }
};

/**
 * A seller quotes some or all of the lines it may quote: a vendor its own lines (every line when
 * authorised for the package), PLE Admin the PLE-owned lines. Partial quantities are allowed. A new
 * quotation supersedes the seller's previous open one; earlier versions are kept.
 */
export const submitQuotation = async (rfq, actor, body) => {
    if (!OPEN_FOR_QUOTES.includes(rfq.status)) throw new ApiError(409, `This RFQ is ${rfq.status.toLowerCase()} and no longer accepts quotations.`);
    const isAdmin = actor.sellerType === 'admin';
    const me = isAdmin ? null : String(actor.vendorId);
    const pkg = !isAdmin && isPackageVendor(rfq, me);
    const input = Array.isArray(body?.lines) ? body.lines : [];
    if (!input.length) throw new ApiError(400, 'Quote at least one line item.');
    const seen = new Set();
    let ownsAll = true;
    const lines = input.map((l) => {
        const line = rfq.lines.find((x) => x.lineId === l?.lineId);
        if (!line || seen.has(line.lineId)) throw new ApiError(400, 'Each quoted line must be a different line of this RFQ.');
        seen.add(line.lineId);
        const own = isAdmin ? line.sellerType === 'admin' : idOf(line.vendorId) === me;
        if (!own && !pkg) throw new ApiError(403, `Line ${line.lineId} is not routed to you.`);
        if (!own) ownsAll = false;
        if (CLOSED_LINE.includes(line.status)) throw new ApiError(409, `Line ${line.lineId} is already ${line.status.toLowerCase()}.`);
        const remaining = line.quantity - (line.awardedQty || 0);
        const quotedQty = Number(l.quotedQty ?? remaining);
        if (!Number.isInteger(quotedQty) || quotedQty < 1 || quotedQty > remaining) throw new ApiError(400, `Quoted quantity for ${line.productName} must be between 1 and ${remaining}.`);
        const unitPrice = Number(l.unitPrice);
        if (!(unitPrice > 0)) throw new ApiError(400, `Enter a unit price for ${line.productName}.`);
        const gstRate = Number(l.gstRate ?? 18);
        if (!GST_RATES.includes(gstRate)) throw new ApiError(400, 'GST rate must be 0, 5, 12, 18 or 28%.');
        const subtotal = round2(quotedQty * unitPrice);
        const taxAmount = round2(subtotal * gstRate / 100);
        return { lineId: line.lineId, quotedQty, unitPrice: round2(unitPrice), gstRate, subtotal, taxAmount, lineTotal: round2(subtotal + taxAmount), remarks: str(l.remarks, 500) };
    });
    const deliveryCharge = Number(body?.deliveryCharge ?? 0);
    if (!(deliveryCharge >= 0)) throw new ApiError(400, 'Delivery charge cannot be negative.');
    let validUntil;
    if (body?.validUntil) {
        validUntil = new Date(body.validUntil);
        if (Number.isNaN(validUntil.getTime()) || validUntil < new Date()) throw new ApiError(400, 'The quotation validity date must be in the future.');
    }
    const subtotal = round2(lines.reduce((a, l) => a + l.subtotal, 0));
    const taxAmount = round2(lines.reduce((a, l) => a + l.taxAmount, 0));

    const sameSeller = (q) => (isAdmin ? q.sellerType === 'admin' : idOf(q.vendorId) === me);
    // A new version replaces the seller's open one. One already part-awarded is replaced too when the
    // buyer had asked for a re-quote, so the old price cannot be awarded for the remaining quantity.
    for (const q of rfq.quotations) {
        if (!sameSeller(q) || !(q.status === 'active' || (q.status === 'partially_awarded' && q.requote))) continue;
        q.status = 'superseded';
        if (q.requote?.status === 'pending') Object.assign(q.requote, { status: 'answered', respondedAt: new Date() });
    }
    const version = rfq.quotations.filter(sameSeller).length + 1;
    const quotationId = `${rfq.masterRfqId}-Q${rfq.quotations.length + 1}`;
    rfq.quotations.push({
        quotationId,
        sellerType: actor.sellerType,
        vendorId: isAdmin ? undefined : actor.vendorId,
        quotedByAdminId: isAdmin ? actor.adminId : undefined,
        sellerName: actor.sellerName,
        version,
        kind: ownsAll ? 'LINES' : 'PACKAGE',
        lines,
        subtotal,
        taxAmount,
        deliveryCharge: round2(deliveryCharge),
        total: round2(subtotal + taxAmount + deliveryCharge),
        deliveryTime: str(body?.deliveryTime, 200),
        warranty: str(body?.warranty, 300),
        paymentTerms: str(body?.paymentTerms, 300),
        validUntil,
        remarks: str(body?.remarks, 1000),
        status: 'active',
        createdBy: actor.userId,
    });
    refreshLineStatuses(rfq);
    if (rfq.status === 'Submitted') rfq.status = 'Quotations Received';
    rfq.auditLog.push({ action: version > 1 ? 'QUOTATION_REVISED' : 'QUOTATION_SUBMITTED', byRole: isAdmin ? 'admin' : 'vendor', by: actor.userId, byName: actor.sellerName, note: `${quotationId} v${version} (${ownsAll ? 'own lines' : 'package'}): ${lines.length} line(s), total ₹${round2(subtotal + taxAmount + deliveryCharge)}.` });
    await save(rfq);
    await notify('user', rfq.createdBy.userId, 'Quotation received', `${actor.sellerName} quoted ${lines.length} line(s) of ${rfq.masterRfqId}${version > 1 ? ` (revision v${version})` : ''}.`, rfq);
    return rfq;
};

export const withdrawQuotation = async (rfq, actor, quotationId) => {
    const q = rfq.quotations.find((x) => x.quotationId === quotationId);
    const mine = q && (actor.sellerType === 'admin' ? q.sellerType === 'admin' : idOf(q.vendorId) === String(actor.vendorId));
    if (!mine) throw new ApiError(404, 'Quotation not found.');
    if (q.status !== 'active') throw new ApiError(409, `This quotation is ${q.status.replace('_', ' ')} and cannot be withdrawn.`);
    q.status = 'withdrawn';
    refreshLineStatuses(rfq);
    rfq.auditLog.push({ action: 'QUOTATION_WITHDRAWN', byRole: actor.sellerType === 'admin' ? 'admin' : 'vendor', by: actor.userId, byName: actor.sellerName, note: quotationId });
    await save(rfq);
    return rfq;
};

// ─── re-quote (negotiation) ──────────────────────────────────────────────────

/** Free text that crosses from one party to the other follows the chat rules (no contacts, no off-platform deals). */
const cleanNote = (value, max) => {
    const text = str(value, max);
    if (!text) return text;
    const check = moderateMessage(text);
    if (check.action === MODERATION_ACTION.BLOCK) throw new ApiError(422, check.userMessage);
    return text;
};

/** The company admin asks a seller to quote again, optionally naming a target unit price per line. */
export const requestRequote = async ({ id, companyId, actor, quotationId, body }) => {
    const rfq = await MultiItemRFQ.findOne({ ...byId(id), companyId });
    if (!rfq) throw new ApiError(404, 'RFQ not found.');
    if (!['Quotations Received', 'Partially Awarded'].includes(rfq.status)) throw new ApiError(409, `This RFQ is ${rfq.status.toLowerCase()}, so a re-quote cannot be requested.`);
    const q = rfq.quotations.find((x) => x.quotationId === quotationId);
    if (!q) throw new ApiError(404, 'Quotation not found.');
    if (!['active', 'partially_awarded'].includes(q.status)) throw new ApiError(409, 'That quotation is no longer open. Refresh and try again.');
    if (q.requote?.status === 'pending') throw new ApiError(409, `${q.sellerName} has not answered your last re-quote request yet.`);
    const openIds = new Set(q.lines.map((l) => l.lineId).filter((lineId) => !CLOSED_LINE.includes(rfq.lines.find((l) => l.lineId === lineId)?.status)));
    if (!openIds.size) throw new ApiError(409, 'Every line of this quotation is already decided.');
    const message = cleanNote(body?.message, 1000);
    if (!message) throw new ApiError(400, 'Write what you want the seller to change.');
    const seen = new Set();
    const targets = (Array.isArray(body?.targets) ? body.targets : []).map((t) => {
        const targetPrice = Number(t?.targetPrice);
        if (!openIds.has(t?.lineId) || seen.has(t.lineId)) throw new ApiError(400, 'A target price can only be given once for each open line of this quotation.');
        if (!(targetPrice > 0)) throw new ApiError(400, 'A target price must be more than zero.');
        seen.add(t.lineId);
        return { lineId: t.lineId, targetPrice: round2(targetPrice) };
    });
    q.requote = { message, targets, status: 'pending', requestedBy: actor.id, requestedByName: actor.name, requestedAt: new Date() };
    rfq.auditLog.push({ action: 'REQUOTE_REQUESTED', byRole: 'b2bAdmin', by: actor.id, byName: actor.name, note: `${q.sellerName} (${quotationId}): ${message}` });
    await save(rfq);
    await notify(q.vendorId ? 'vendor' : 'admin', q.vendorId || null, 'Re-quote requested', `${rfq.companyName || 'The buyer'} asked you to revise your quotation on ${rfq.masterRfqId}: ${message}`, rfq);
    return rfq;
};

/** The seller keeps its price instead of sending a new version. */
export const declineRequote = async (rfq, actor, quotationId, body) => {
    const q = rfq.quotations.find((x) => x.quotationId === quotationId);
    const mine = q && (actor.sellerType === 'admin' ? q.sellerType === 'admin' : idOf(q.vendorId) === String(actor.vendorId));
    if (!mine) throw new ApiError(404, 'Quotation not found.');
    if (q.requote?.status !== 'pending' || !['active', 'partially_awarded'].includes(q.status)) throw new ApiError(409, 'There is no re-quote request waiting on this quotation.');
    const reply = cleanNote(body?.reply, 500);
    Object.assign(q.requote, { status: 'declined', reply, respondedAt: new Date() });
    rfq.auditLog.push({ action: 'REQUOTE_DECLINED', byRole: actor.sellerType === 'admin' ? 'admin' : 'vendor', by: actor.userId, byName: actor.sellerName, note: `${quotationId}: price kept.${reply ? ` ${reply}` : ''}` });
    await save(rfq);
    await notify('user', q.requote.requestedBy, 'Re-quote answered', `${actor.sellerName} kept its price on ${rfq.masterRfqId}.${reply ? ` ${reply}` : ''}`, rfq);
    return rfq;
};

// ─── awards → POs ────────────────────────────────────────────────────────────

const awardedFrom = (rfq, quotationId, lineId) => rfq.awards
    .filter((a) => a.quotationId === quotationId)
    .reduce((s, a) => s + a.lines.filter((l) => l.lineId === lineId).reduce((x, l) => x + l.quantity, 0), 0);

const fmtAddress = (a) => [a.address, a.city, a.state].filter(Boolean).join(', ') + (a.zipCode ? ` - ${a.zipCode}` : '');

/** One fulfilment order, paid online, for one vendor award. */
const createAwardOrder = async ({ rfq, award, company, approverId, companyPoId, session }) => {
    const orderId = generateOrderId();
    const shippingAddress = {
        ...companyShippingAddress(company),
        name: rfq.contact?.name || company.companyName,
        email: rfq.contact?.email || company.businessEmail,
        phone: rfq.contact?.phone || company.businessPhone,
        address: rfq.delivery.address,
        city: rfq.delivery.city,
        state: rfq.delivery.state,
        zipCode: rfq.delivery.zipCode,
    };
    const buyerState = resolveBuyerState(shippingAddress);
    const vendor = award.vendorId ? await Vendor.findById(award.vendorId).select('storeName name gstNumber documents.gst b2bSellingGstNumber gst state address b2bSellingState businessAddress warehouse').session(session).lean() : null;
    const supplyType = determineSupplyType(resolveSellerState(vendor), buyerState);

    const groups = new Map();
    const items = [];
    for (const al of award.lines) {
        const line = rfq.lines.find((l) => l.lineId === al.lineId);
        const sellerId = award.vendorId || line.shopId || (await ManagedShop.findOne({ name: 'PLE Shop' }).select('_id').session(session).lean())?._id;
        const item = applyGSTSplit({
            productId: line.productId,
            vendorId: sellerId,
            name: line.productName,
            image: line.productImage,
            price: al.unitPrice,
            quantity: al.quantity,
            gstMode: 'manual',
            gstRate: al.gstRate,
            gstAmount: al.taxAmount,
            taxableAmount: al.subtotal,
            taxIncluded: false,
            stockDeducted: 0, // taken when the order is paid
        }, supplyType);
        items.push(item);
        const key = String(sellerId);
        if (!groups.has(key)) groups.set(key, { vendorId: sellerId, vendorName: award.sellerName, items: [], subtotal: 0, shipping: 0, tax: 0, discount: 0, status: 'pending', supplyType });
        const g = groups.get(key);
        g.items.push(item);
        g.subtotal = round2(g.subtotal + al.subtotal);
        g.tax = round2(g.tax + al.taxAmount);
    }
    const vendorItems = [...groups.values()];
    vendorItems[0].shipping = award.deliveryCharge || 0;
    for (const g of vendorItems) Object.assign(g, (({ cgst, sgst, igst }) => ({ cgst, sgst, igst }))(summarizeGST(g.items)));

    const companyPo = await companyPoForPurchase({
        poId: companyPoId,
        userId: approverId,
        amount: award.total,
        lines: award.lines.map((al) => {
            const line = rfq.lines.find((l) => l.lineId === al.lineId);
            return { vendorId: award.vendorId || line.shopId, categoryId: line.categoryId, categoryName: line.categoryName };
        }),
        orderRef: orderId,
        session,
    });

    const [order] = await Order.create([{
        orderId,
        userId: approverId,
        companyId: company._id,
        items,
        vendorItems,
        shippingAddress,
        paymentMethod: 'card',
        paymentStatus: 'pending',
        awaitingPayment: true,
        subtotal: award.subtotal,
        shipping: award.deliveryCharge || 0,
        tax: award.taxAmount,
        taxBreakdown: summarizeGST(items),
        placeOfSupply: buyerState ? { state: buyerState.name, code: buyerState.code } : undefined,
        discount: 0,
        total: award.total,
        status: 'pending',
        estimatedDelivery: rfq.delivery?.requiredBy,
        trackingNumber: generateTrackingNumber(),
        orderType: 'rfq',
        multiRfqId: rfq._id,
        companyPo,
    }], { session });
    return order;
};

const createAwardPo = async ({ rfq, award, quotation, company, order, session }) => {
    const vendor = award.vendorId ? await Vendor.findById(award.vendorId).select('storeName name email phone').session(session).lean() : null;
    const qty = award.lines.reduce((a, l) => a + l.quantity, 0);
    const single = award.lines.length === 1 ? award.lines[0] : null;
    const [po] = await PurchaseOrder.create([{
        poNumber: `PO-${award.awardId.replace(/^MRFQ-/, 'MR-')}`,
        sourceType: 'MultiRFQ',
        multiRfqId: rfq._id,
        multiRfqRef: rfq.masterRfqId,
        awardId: award.awardId,
        orderId: order._id,
        orderNumber: order.orderId,
        companyId: company._id,
        companyDetails: {
            name: company.companyName,
            email: company.businessEmail || rfq.contact?.email || 'Not available',
            phone: company.businessPhone || rfq.contact?.phone || 'Not available',
            address: company.companyAddress || fmtAddress(rfq.delivery),
            gstin: company.gstNumber,
        },
        sellerType: award.sellerType,
        vendorId: award.vendorId || undefined,
        vendorDetails: vendor
            ? { storeName: vendor.storeName || vendor.name, name: vendor.name || vendor.storeName, email: vendor.email || 'Not available', phone: vendor.phone || 'Not available' }
            : { storeName: award.sellerName || 'PLE', name: 'PLE', email: 'Not available', phone: 'Not available' },
        productId: single?.productId,
        productDetails: {
            name: single ? single.productName : `${award.lines.length} products (${rfq.masterRfqId})`,
            qty,
            unitPrice: single ? single.unitPrice : round2(award.subtotal / qty),
            totalPrice: award.subtotal,
        },
        lineItems: award.lines.map((l) => ({ lineId: l.lineId, productId: l.productId, name: l.productName, qty: l.quantity, unitPrice: l.unitPrice, gstRate: l.gstRate, tax: l.taxAmount, total: l.lineTotal })),
        terms: {
            warranty: quotation.warranty || 'As quoted',
            paymentTerms: 'Full payment online',
            deliveryTerms: quotation.deliveryTime ? `Delivery: ${quotation.deliveryTime}` : 'As agreed',
            termsConditions: `Awarded from Multi-item RFQ ${rfq.masterRfqId}, quotation ${quotation.quotationId} v${quotation.version}.${quotation.remarks ? ` Vendor remarks: ${quotation.remarks}` : ''}`,
        },
        pricing: { subtotal: award.subtotal, tax: award.taxAmount, deliveryCharge: award.deliveryCharge || 0, total: award.total },
        deliveryInformation: { expectedDeliveryDate: rfq.delivery?.requiredBy, shippingAddress: fmtAddress(rfq.delivery) },
        status: 'Sent',
    }], { session });
    return po;
};

const refreshQuotationStatus = (rfq, q) => {
    if (!['active', 'partially_awarded'].includes(q.status)) return;
    const used = q.lines.map((ql) => awardedFrom(rfq, q.quotationId, ql.lineId));
    if (used.every((u, i) => u >= q.lines[i].quotedQty)) q.status = 'awarded';
    else if (used.some((u) => u > 0)) q.status = 'partially_awarded';
};

const refreshMasterStatus = (rfq) => {
    const live = rfq.lines.filter((l) => !['Cancelled', 'Not Awarded'].includes(l.status));
    if (live.length && live.every((l) => l.awardedQty >= l.quantity)) rfq.status = 'Awarded';
    else if (rfq.lines.some((l) => l.awardedQty > 0)) rfq.status = 'Partially Awarded';
};

/**
 * The company admin awards line quantities to quotations. Different lines (or parts of one line)
 * can go to different vendors. Each quotation awarded here becomes one award record with its own
 * PO and fulfilment order. All of it happens in one transaction; concurrent awards cannot over-award.
 */
export const awardLines = async ({ id, companyId, approver, body }) => {
    const requested = Array.isArray(body?.awards) ? body.awards : [];
    if (!requested.length) throw new ApiError(400, 'Choose at least one line to award.');
    const session = await mongoose.startSession();
    let rfq;
    let created = [];
    try {
        await session.withTransaction(async () => {
            created = [];
            rfq = await MultiItemRFQ.findOne({ ...byId(id), companyId }).session(session);
            if (!rfq) throw new ApiError(404, 'RFQ not found.');
            if (!['Quotations Received', 'Partially Awarded'].includes(rfq.status)) throw new ApiError(409, `This RFQ is ${rfq.status.toLowerCase()} and cannot be awarded now.`);
            const company = await B2BCompany.findById(companyId).session(session).lean();

            const perLine = new Map();
            const groups = new Map();
            for (const a of requested) {
                const line = rfq.lines.find((l) => l.lineId === a?.lineId);
                if (!line) throw new ApiError(400, 'Unknown line item.');
                await assertNoBlockedProducts([line.productId], session);
                if (CLOSED_LINE.includes(line.status)) throw new ApiError(409, `${line.productName} is already ${line.status.toLowerCase()}.`);
                const q = rfq.quotations.find((x) => x.quotationId === a?.quotationId);
                if (!q || !['active', 'partially_awarded'].includes(q.status)) throw new ApiError(409, 'That quotation is no longer open. Refresh and compare again.');
                if (q.validUntil && new Date(q.validUntil) < new Date()) throw new ApiError(409, `${q.sellerName}'s quotation expired on ${new Date(q.validUntil).toLocaleDateString('en-IN')}.`);
                const ql = q.lines.find((x) => x.lineId === line.lineId);
                if (!ql) throw new ApiError(400, `${q.sellerName} did not quote ${line.productName}.`);
                const qty = Number(a.quantity ?? ql.quotedQty);
                const left = ql.quotedQty - awardedFrom(rfq, q.quotationId, line.lineId) - (groups.get(q.quotationId)?.lines.filter((x) => x.lineId === line.lineId).reduce((s, x) => s + x.quantity, 0) || 0);
                if (!Number.isInteger(qty) || qty < 1 || qty > left) throw new ApiError(400, `You can award at most ${Math.max(0, left)} of ${line.productName} from ${q.sellerName}.`);
                const total = (perLine.get(line.lineId) || 0) + qty;
                if ((line.awardedQty || 0) + total > line.quantity) throw new ApiError(400, `Awarded quantity for ${line.productName} would exceed the ${line.quantity} requested.`);
                perLine.set(line.lineId, total);
                if (!groups.has(q.quotationId)) groups.set(q.quotationId, { q, lines: [] });
                const subtotal = round2(qty * ql.unitPrice);
                const taxAmount = round2(subtotal * ql.gstRate / 100);
                groups.get(q.quotationId).lines.push({ lineId: line.lineId, productId: line.productId, productName: line.productName, quantity: qty, unitPrice: ql.unitPrice, gstRate: ql.gstRate, subtotal, taxAmount, lineTotal: round2(subtotal + taxAmount) });
            }

            for (const { q, lines } of groups.values()) {
                // The quoted delivery charge is paid once per quotation: on its first award.
                const deliveryCharge = rfq.awards.some((a) => a.quotationId === q.quotationId) ? 0 : (q.deliveryCharge || 0);
                const subtotal = round2(lines.reduce((s, l) => s + l.subtotal, 0));
                const taxAmount = round2(lines.reduce((s, l) => s + l.taxAmount, 0));
                const award = {
                    awardId: `${rfq.masterRfqId}-A${rfq.awards.length + 1}`,
                    quotationId: q.quotationId,
                    quotationVersion: q.version,
                    sellerType: q.sellerType,
                    vendorId: q.vendorId,
                    sellerName: q.sellerName,
                    lines,
                    subtotal,
                    taxAmount,
                    deliveryCharge,
                    total: round2(subtotal + taxAmount + deliveryCharge),
                    decidedBy: approver.id,
                    decidedByName: approver.name,
                    decidedAt: new Date(),
                    note: str(body?.note, 1000),
                };
                const order = await createAwardOrder({ rfq, award, company, approverId: approver.id, companyPoId: body?.companyPoId || undefined, session });
                const po = await createAwardPo({ rfq, award, quotation: q, company, order, session });
                Object.assign(award, { purchaseOrderId: po._id, poNumber: po.poNumber, orderId: order._id, orderNumber: order.orderId });
                rfq.awards.push(award);
                for (const l of lines) {
                    const line = rfq.lines.find((x) => x.lineId === l.lineId);
                    line.awardedQty = (line.awardedQty || 0) + l.quantity;
                    line.status = line.awardedQty >= line.quantity ? 'Awarded' : 'Partially Awarded';
                }
                created.push(award);
            }
            for (const q of rfq.quotations) refreshQuotationStatus(rfq, q);
            refreshMasterStatus(rfq);
            rfq.auditLog.push({
                action: 'AWARDED',
                byRole: 'b2bAdmin',
                by: approver.id,
                byName: approver.name,
                note: created.map((a) => `${a.awardId} → ${a.sellerName}: ${a.lines.map((l) => `${l.productName} × ${l.quantity}`).join(', ')} (₹${a.total}, ${a.poNumber})`).join('; '),
            });
            await save(rfq, { session });
        });
    } finally {
        await session.endSession();
    }
    for (const a of created) {
        const msg = `${rfq.companyName || 'The buyer'} awarded you ${a.lines.length} line(s) of ${rfq.masterRfqId}. Purchase Order ${a.poNumber} (₹${a.total}). The order reaches you once the buyer pays.`;
        if (a.vendorId) await notify('vendor', a.vendorId, 'Multi-item RFQ awarded', msg, rfq);
        else await notify('admin', null, 'Multi-item RFQ awarded to PLE', msg, rfq);
    }
    return { rfq, awards: created };
};

/** Ends the RFQ: what was not awarded is marked Not Awarded; with no awards at all it is Cancelled. */
export const closeRfq = async ({ id, companyId, actor, reason }) => {
    const rfq = await MultiItemRFQ.findOne({ ...byId(id), companyId });
    if (!rfq) throw new ApiError(404, 'RFQ not found.');
    if (['Closed', 'Cancelled', 'Awarded'].includes(rfq.status)) throw new ApiError(409, `This RFQ is already ${rfq.status.toLowerCase()}.`);
    const anyAward = rfq.awards.length > 0;
    for (const l of rfq.lines) {
        if (l.awardedQty > 0) continue;
        if (!CLOSED_LINE.includes(l.status)) l.status = anyAward ? 'Not Awarded' : 'Cancelled';
    }
    for (const q of rfq.quotations) if (q.status === 'active') q.status = 'not_awarded';
    rfq.status = anyAward ? 'Closed' : 'Cancelled';
    rfq.closedAt = new Date();
    rfq.auditLog.push({ action: anyAward ? 'CLOSED' : 'CANCELLED', byRole: actor.role, by: actor.id, byName: actor.name, note: str(reason, 500) });
    await save(rfq);
    const sellers = new Set(rfq.lines.filter((l) => l.vendorId).map((l) => String(l.vendorId)));
    for (const v of rfq.packageVendorIds || []) sellers.add(String(v));
    for (const v of sellers) await notify('vendor', v, `Multi-item RFQ ${anyAward ? 'closed' : 'cancelled'}`, `${rfq.masterRfqId} was ${anyAward ? 'closed' : 'cancelled'} by the buyer.`, rfq);
    return rfq;
};

export const byId = (id) => (mongoose.isValidObjectId(id) ? { $or: [{ _id: id }, { masterRfqId: id }] } : { masterRfqId: id });
