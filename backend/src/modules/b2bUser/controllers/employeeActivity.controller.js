/**
 * B2B Admin: one employee's business activity across the platform (orders, returns, wallet,
 * RFQs, direct RFQs, Source Now, Shop Chats, wallet requests, purchase orders).
 *
 * Every endpoint is scoped to the admin's own company through getScopedEmployee, and is
 * read-only: viewing a chat never marks it read or changes anything for the employee.
 * Passwords, OTPs and other authentication secrets are never selected.
 */
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import ReturnRequest from '../../../models/ReturnRequest.model.js';
import WalletTransaction from '../../../models/WalletTransaction.model.js';
import RFQ from '../../../models/RFQ.model.js';
import DirectRFQ from '../../../models/DirectRFQ.model.js';
import ProductRequest from '../../../models/ProductRequest.model.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import WalletRequest from '../../../models/WalletRequest.model.js';
import PurchaseOrder from '../../../models/PurchaseOrder.model.js';
import ChatTransactionProposal from '../../../models/ChatTransactionProposal.model.js';
import { transactionView } from '../../../services/sourceNowTransaction.service.js';
import { decryptMessage } from '../../../utils/chatEncryption.util.js';
import { istDateRangeFilter } from '../../../utils/istDateRange.js';
import { getScopedEmployee } from './employeePurchase.controller.js';

const parsePaging = (query, defaultLimit = 20) => {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
    return { page, limit, skip: (page - 1) * limit };
};
const paginated = (items, total, page, limit) => ({ items, total, page, limit, pages: Math.ceil(total / limit) || 0 });
const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const statusMatch = (status) => (status && status !== 'all' ? new RegExp(`^${escapeRegex(status)}$`, 'i') : null);
const safeDecrypt = (text) => {
    try { return text ? decryptMessage(text) : ''; } catch { return ''; }
};

/** Purchase orders that came from this employee's RFQs or orders. */
const employeePOFilter = async (companyId, employeeId) => {
    const [rfqIds, orderIds] = await Promise.all([
        RFQ.find({ companyId, createdByEmployeeId: employeeId }).distinct('_id'),
        Order.find({ companyId, userId: employeeId }).distinct('_id'),
    ]);
    return { companyId, $or: [{ rfqId: { $in: rfqIds } }, { orderId: { $in: orderIds } }] };
};

/**
 * Each activity source: how to find this employee's records and how to show one as a
 * row in the unified activity history.
 */
const SOURCES = {
    order: {
        label: 'Order',
        model: Order,
        filter: (c, e) => ({ companyId: c, userId: e }),
        statusField: 'status',
        select: 'orderId status paymentMethod paymentStatus total items.quantity createdAt',
        toRow: (o) => ({
            ref: o.orderId,
            title: `Order ${o.orderId}`,
            detail: `${(o.items || []).reduce((t, i) => t + (i.quantity || 0), 0)} item(s) · ${o.paymentMethod || ''}`,
            status: o.status,
            amount: o.total,
            link: { kind: 'order', id: o.orderId },
        }),
    },
    return: {
        label: 'Return / Refund',
        model: ReturnRequest,
        filter: (c, e) => ({ companyId: c, userId: e }),
        statusField: 'status',
        select: 'returnId orderNumber status refundStatus refundAmount reason createdAt',
        toRow: (r) => ({
            ref: r.returnId,
            title: `Return ${r.returnId || ''} for order ${r.orderNumber || ''}`.trim(),
            detail: `Refund: ${r.refundStatus || 'n/a'}${r.reason ? ` · ${r.reason}` : ''}`,
            status: r.status,
            amount: r.refundAmount,
        }),
    },
    wallet: {
        label: 'Wallet transaction',
        model: WalletTransaction,
        filter: (c, e) => ({ userId: e }),
        statusField: 'status',
        select: 'type transactionCategory amount description status createdAt',
        toRow: (w) => ({
            ref: w.transactionCategory,
            title: `${w.type === 'credit' ? 'Credit' : 'Debit'}: ${w.description || w.transactionCategory}`,
            detail: w.transactionCategory,
            status: w.status,
            amount: w.type === 'debit' ? -w.amount : w.amount,
        }),
    },
    rfq: {
        label: 'RFQ',
        model: RFQ,
        filter: (c, e) => ({ companyId: c, createdByEmployeeId: e }),
        statusField: 'status',
        select: 'rfqId title quantity status quotations.status createdAt',
        toRow: (r) => ({
            ref: r.rfqId,
            title: `RFQ ${r.rfqId}${r.title ? `: ${r.title}` : ''}`,
            detail: `Qty ${r.quantity} · ${(r.quotations || []).length} quotation(s)`,
            status: r.status,
            link: { kind: 'rfq', id: String(r._id) },
        }),
    },
    direct_rfq: {
        label: 'Direct RFQ',
        model: DirectRFQ,
        filter: (c, e) => ({ companyId: c, employeeId: e }),
        statusField: 'status',
        select: 'directRfqId customProductName quantity targetPrice status vendorId createdAt',
        populate: { path: 'vendorId', select: 'storeName' },
        toRow: (d) => ({
            ref: d.directRfqId,
            title: `Direct RFQ ${d.directRfqId}${d.customProductName ? `: ${d.customProductName}` : ''}`,
            detail: `Vendor: ${d.vendorId?.storeName || 'n/a'} · Qty ${d.quantity}`,
            status: d.status,
            amount: d.targetPrice,
            link: { kind: 'direct_rfq', id: String(d._id) },
        }),
    },
    source_now: {
        label: 'Source Now request',
        model: ProductRequest,
        filter: (c, e) => ({ userId: e }),
        statusField: 'status',
        select: 'requestId productName quantity expectedBudget status createdAt',
        toRow: (p) => ({
            ref: p.requestId,
            title: `Source Now ${p.requestId}: ${p.productName || ''}`.trim(),
            detail: `Qty ${p.quantity ?? 'n/a'}`,
            status: p.status,
            amount: p.expectedBudget,
        }),
    },
    shop_chat: {
        label: 'Shop chat',
        model: VendorChatThread,
        filter: (c, e) => ({ customerUserId: e }),
        statusField: 'status',
        select: 'vendorId productName orderDisplayId status lastActivity createdAt',
        populate: { path: 'vendorId', select: 'storeName' },
        toRow: (t) => ({
            ref: String(t._id),
            title: `Chat with ${t.vendorId?.storeName || 'vendor'}`,
            detail: t.productName || (t.orderDisplayId ? `Order ${t.orderDisplayId}` : ''),
            status: t.status,
            link: { kind: 'shop_chat', id: String(t._id) },
        }),
    },
    wallet_request: {
        label: 'Wallet request',
        model: WalletRequest,
        filter: (c, e) => ({ companyId: c, employeeId: e }),
        statusField: 'status',
        select: 'requestNumber amount reason status createdAt',
        toRow: (w) => ({
            ref: w.requestNumber,
            title: `Wallet request ${w.requestNumber}`,
            detail: w.reason,
            status: w.status,
            amount: w.amount,
        }),
    },
    purchase_order: {
        label: 'Purchase order',
        model: PurchaseOrder,
        filter: null, // built async: see employeePOFilter
        statusField: 'status',
        select: 'poNumber status sourceType productDetails vendorDetails.storeName createdAt',
        toRow: (p) => ({
            ref: p.poNumber,
            title: `PO ${p.poNumber}: ${p.productDetails?.name || ''}`.trim(),
            detail: `${p.sourceType || ''} · ${p.vendorDetails?.storeName || ''}`,
            status: p.status,
            amount: p.productDetails?.totalPrice,
        }),
    },
};

export const ACTIVITY_TYPES = Object.keys(SOURCES);

const filterFor = async (type, companyId, employeeId) => (type === 'purchase_order'
    ? employeePOFilter(companyId, employeeId)
    : SOURCES[type].filter(companyId, employeeId));

/** Record counts per activity type (no date filter), for the Activity Overview cards. */
export const getEmployeeActivityCounts = async (companyId, employeeId) => {
    const entries = await Promise.all(ACTIVITY_TYPES.map(async (type) => {
        const filter = await filterFor(type, companyId, employeeId);
        return [type, await SOURCES[type].model.countDocuments(filter)];
    }));
    return Object.fromEntries(entries);
};

/**
 * @desc    Chronological activity history for one employee
 * @route   GET /api/b2b-user/admin/employees/:id/activity
 * @query   type (all | order | return | wallet | rfq | direct_rfq | source_now | shop_chat | wallet_request | purchase_order),
 *          status, from, to (YYYY-MM-DD, India time), page, limit
 * @access  Private (B2B Admin)
 */
export const getEmployeeActivity = asyncHandler(async (req, res) => {
    const { companyId, employee } = await getScopedEmployee(req);
    const { page, limit, skip } = parsePaging(req.query, 25);
    const type = req.query.type || 'all';
    if (type !== 'all' && !SOURCES[type]) {
        throw new ApiError(400, `Unknown activity type. Use one of: all, ${ACTIVITY_TYPES.join(', ')}.`);
    }
    const types = type === 'all' ? ACTIVITY_TYPES : [type];
    const dateFilter = istDateRangeFilter(req.query);
    const status = statusMatch(req.query.status);

    // Take the newest (skip + limit) rows from each source, merge, then cut the page out.
    const window = skip + limit;
    const perSource = await Promise.all(types.map(async (t) => {
        const src = SOURCES[t];
        const filter = { ...(await filterFor(t, companyId, employee._id)), ...dateFilter };
        if (status) filter[src.statusField] = status;
        let q = src.model.find(filter).select(src.select).sort({ createdAt: -1 }).limit(window);
        if (src.populate) q = q.populate(src.populate);
        const [docs, count] = await Promise.all([q.lean(), src.model.countDocuments(filter)]);
        return {
            count,
            rows: docs.map((d) => ({ type: t, typeLabel: src.label, id: String(d._id), at: d.createdAt, ...src.toRow(d) })),
        };
    }));

    const total = perSource.reduce((n, s) => n + s.count, 0);
    const rows = perSource.flatMap((s) => s.rows)
        .sort((a, b) => new Date(b.at) - new Date(a.at))
        .slice(skip, skip + limit);

    res.status(200).json(new ApiResponse(200, {
        types: ACTIVITY_TYPES.map((t) => ({ key: t, label: SOURCES[t].label })),
        ...paginated(rows, total, page, limit),
    }, 'Employee activity fetched.'));
});

/**
 * @desc    The employee's RFQs (with quotations) and direct RFQs
 * @route   GET /api/b2b-user/admin/employees/:id/rfqs
 * @access  Private (B2B Admin)
 */
export const getEmployeeRFQs = asyncHandler(async (req, res) => {
    const { companyId, employee } = await getScopedEmployee(req);
    const { page, limit, skip } = parsePaging(req.query);
    const status = statusMatch(req.query.status);
    const filter = { companyId, createdByEmployeeId: employee._id, ...istDateRangeFilter(req.query) };
    if (status) filter.status = status;

    const [rfqs, total, directRfqs] = await Promise.all([
        RFQ.find(filter)
            .select('rfqId title quantity targetPrice status quotations.vendorName quotations.unitPrice quotations.totalPrice quotations.status quotations.deliveryTime createdAt updatedAt')
            .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        RFQ.countDocuments(filter),
        DirectRFQ.find({ companyId, employeeId: employee._id })
            .select('directRfqId customProductName quantity targetPrice status vendorId createdAt updatedAt')
            .populate('vendorId', 'storeName')
            .sort({ createdAt: -1 }).limit(50).lean(),
    ]);

    res.status(200).json(new ApiResponse(200, { ...paginated(rfqs, total, page, limit), directRfqs }, 'Employee RFQs fetched.'));
});

/**
 * @desc    The employee's Source Now requests
 * @route   GET /api/b2b-user/admin/employees/:id/source-now
 * @access  Private (B2B Admin)
 */
export const getEmployeeSourceNow = asyncHandler(async (req, res) => {
    const { employee } = await getScopedEmployee(req);
    const { page, limit, skip } = parsePaging(req.query);
    const status = statusMatch(req.query.status);
    const filter = { userId: employee._id, ...istDateRangeFilter(req.query) };
    if (status) filter.status = status;

    const [items, total] = await Promise.all([
        ProductRequest.find(filter)
            .select('requestId productName category quantity expectedBudget status windowStatus fulfillmentType acceptedVendorId associatedOrderId createdAt updatedAt')
            .populate('acceptedVendorId', 'storeName')
            .populate('associatedOrderId', 'orderId')
            .sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        ProductRequest.countDocuments(filter),
    ]);

    res.status(200).json(new ApiResponse(200, paginated(items, total, page, limit), 'Employee Source Now requests fetched.'));
});

/**
 * @desc    The employee's shop chats with vendors (list)
 * @route   GET /api/b2b-user/admin/employees/:id/shop-chats
 * @access  Private (B2B Admin)
 */
export const getEmployeeShopChats = asyncHandler(async (req, res) => {
    const { employee } = await getScopedEmployee(req);
    const { page, limit, skip } = parsePaging(req.query);
    const filter = { customerUserId: employee._id, ...istDateRangeFilter(req.query) };
    const status = statusMatch(req.query.status);
    if (status) filter.status = status;

    const [threads, total] = await Promise.all([
        VendorChatThread.find(filter)
            .select('vendorId productName orderDisplayId status lastMessage lastActivity startedAt endedAt createdAt')
            .populate('vendorId', 'storeName name')
            .sort({ lastActivity: -1 }).skip(skip).limit(limit).lean(),
        VendorChatThread.countDocuments(filter),
    ]);
    const items = threads.map((t) => ({ ...t, lastMessage: safeDecrypt(t.lastMessage) }));

    res.status(200).json(new ApiResponse(200, paginated(items, total, page, limit), 'Employee shop chats fetched.'));
});

/**
 * @desc    Messages of one of the employee's shop chats (read-only for the admin)
 * @route   GET /api/b2b-user/admin/employees/:id/shop-chats/:threadId/messages
 * @access  Private (B2B Admin)
 */
export const getEmployeeShopChatMessages = asyncHandler(async (req, res) => {
    const { employee } = await getScopedEmployee(req);
    if (!mongoose.isValidObjectId(req.params.threadId)) throw new ApiError(400, 'Invalid chat id.');
    const thread = await VendorChatThread.findOne({ _id: req.params.threadId, customerUserId: employee._id })
        .select('vendorId productName orderDisplayId status createdAt')
        .populate('vendorId', 'storeName name')
        .lean();
    if (!thread) throw new ApiError(404, 'Chat not found for this employee.');

    const messages = await VendorChatMessage.find({ threadId: thread._id })
        .select('senderType message createdAt')
        .sort({ createdAt: 1 }).limit(500);

    res.status(200).json(new ApiResponse(200, {
        thread,
        messages: messages.map((m) => ({
            _id: m._id,
            senderType: m.senderType,
            senderLabel: m.senderType === 'customer' ? employee.name : m.senderType === 'vendor' ? (thread.vendorId?.storeName || 'Vendor') : m.senderType,
            message: m.message, // decrypted by the schema getter
            createdAt: m.createdAt,
        })),
    }, 'Chat messages fetched.'));
});

/**
 * @desc    Transaction Box of one of the employee's shop chats. Read-only for the admin: the
 *          Source Now box is returned without any actions, a normal chat returns its price proposal.
 * @route   GET /api/b2b-user/admin/employees/:id/shop-chats/:threadId/transaction
 * @access  Private (B2B Admin)
 */
export const getEmployeeShopChatTransaction = asyncHandler(async (req, res) => {
    const { employee } = await getScopedEmployee(req);
    if (!mongoose.isValidObjectId(req.params.threadId)) throw new ApiError(400, 'Invalid chat id.');
    const thread = await VendorChatThread.findOne({ _id: req.params.threadId, customerUserId: employee._id })
        .select('vendorId productRequestRef productRequestId archivedProductRequestRef')
        .lean();
    if (!thread) throw new ApiError(404, 'Chat not found for this employee.');

    let data;
    if (thread.productRequestRef || thread.archivedProductRequestRef || thread.productRequestId) {
        const request = await ProductRequest.findOne({
            _id: thread.productRequestRef || thread.archivedProductRequestRef,
            userId: employee._id,
        });
        // After a reallocation the ticket belongs to another vendor's chat
        const sameVendor = request && String(request.acceptedVendorId || '') === String(thread.vendorId);
        data = sameVendor
            ? { kind: 'source_now', transaction: { ...(await transactionView(request, 'customer')), actions: {} } }
            : { kind: 'source_now', transaction: null };
    } else {
        const proposal = await ChatTransactionProposal.findOne({
            threadId: thread._id,
            status: { $in: ['pending_customer_confirmation', 'accepted', 'rejected', 'converted_to_order'] },
        }).sort({ createdAt: -1 }).lean();
        data = { kind: 'deal', proposal };
    }

    res.status(200).json(new ApiResponse(200, data, 'Chat transaction fetched.'));
});
