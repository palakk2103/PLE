import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import ApiError from '../utils/ApiError.js';
import MultiItemRFQ from '../models/MultiItemRFQ.model.js';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import Admin from '../models/Admin.model.js';
import * as svc from '../services/multiRfq.service.js';

/** Multi-item RFQ endpoints for the buying company (B2B), the vendors and PLE Admin. */

const uid = (req) => req.user._id || req.user.id;

const companyOf = async (req) => {
    const companyId = req.user.companyId || (await User.findById(uid(req)).select('companyId').lean())?.companyId;
    if (!companyId) throw new ApiError(404, 'Company not found for this account.');
    return companyId;
};

const page = (req) => {
    const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const p = Math.max(parseInt(req.query.page, 10) || 1, 1);
    return { limit, skip: (p - 1) * limit, page: p };
};

const STATUSES = ['Submitted', 'Quotations Received', 'Partially Awarded', 'Awarded', 'Closed', 'Cancelled'];
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const statusFilter = (req) => {
    const f = STATUSES.includes(req.query.status) ? { status: req.query.status } : {};
    const q = typeof req.query.search === 'string' ? req.query.search.trim().slice(0, 60) : '';
    if (q) f.$and = [{ $or: [{ masterRfqId: new RegExp(escapeRe(q), 'i') }, { title: new RegExp(escapeRe(q), 'i') }] }];
    return f;
};

const listWith = async (filter, req, vendorId) => {
    const { limit, skip, page: p } = page(req);
    const [rows, total] = await Promise.all([
        MultiItemRFQ.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        MultiItemRFQ.countDocuments(filter),
    ]);
    return { items: rows.map((r) => svc.listSummary(r, vendorId)), total, page: p, pages: Math.ceil(total / limit) };
};

// ─── B2B company (admin + employees with the RFQ permission) ────────────────

export const getCart = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, await svc.getCart(uid(req)), 'RFQ cart'));
});
export const addToCart = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, await svc.addToCart(uid(req), req.body), 'Added to RFQ cart'));
});
export const updateCartItem = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, await svc.updateCartItem(uid(req), req.params.productId, req.body), 'RFQ cart updated'));
});
export const removeCartItem = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, await svc.removeCartItem(uid(req), req.params.productId), 'Removed from RFQ cart'));
});
export const clearCart = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, await svc.clearCart(uid(req)), 'RFQ cart cleared'));
});

export const submit = asyncHandler(async (req, res) => {
    const companyId = await companyOf(req);
    const { rfq, duplicate } = await svc.submitFromCart({ userId: uid(req), role: req.user.role, companyId }, req.body);
    res.status(duplicate ? 200 : 201).json(new ApiResponse(duplicate ? 200 : 201, { ...svc.customerView(rfq), duplicate }, duplicate ? 'This RFQ was already submitted' : `RFQ ${rfq.masterRfqId} submitted`));
});

export const companyList = asyncHandler(async (req, res) => {
    const companyId = await companyOf(req);
    res.json(new ApiResponse(200, await listWith({ companyId, ...statusFilter(req) }, req), 'Multi-item RFQs'));
});

const loadForCompany = async (req) => {
    const companyId = await companyOf(req);
    const rfq = await MultiItemRFQ.findOne({ ...svc.byId(req.params.id), companyId });
    if (!rfq) throw new ApiError(404, 'RFQ not found.');
    return rfq;
};

export const companyDetail = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, svc.customerView(await loadForCompany(req)), 'Multi-item RFQ'));
});

export const award = asyncHandler(async (req, res) => {
    const companyId = await companyOf(req);
    const user = await User.findById(uid(req)).select('name').lean();
    const { rfq, awards } = await svc.awardLines({ id: req.params.id, companyId, approver: { id: uid(req), name: user?.name }, body: req.body });
    res.json(new ApiResponse(200, { rfq: svc.customerView(rfq), awards }, `${awards.length} purchase order(s) created`));
});

export const close = asyncHandler(async (req, res) => {
    const companyId = await companyOf(req);
    const user = await User.findById(uid(req)).select('name').lean();
    const rfq = await svc.closeRfq({ id: req.params.id, companyId, actor: { id: uid(req), role: req.user.role, name: user?.name }, reason: req.body?.reason });
    res.json(new ApiResponse(200, svc.customerView(rfq), `RFQ ${rfq.status.toLowerCase()}`));
});

export const requestRequote = asyncHandler(async (req, res) => {
    const companyId = await companyOf(req);
    const user = await User.findById(uid(req)).select('name').lean();
    const rfq = await svc.requestRequote({ id: req.params.id, companyId, actor: { id: uid(req), name: user?.name }, quotationId: req.params.quotationId, body: req.body });
    res.json(new ApiResponse(200, svc.customerView(rfq), 'Re-quote requested'));
});

// ─── Vendor ─────────────────────────────────────────────────────────────────

const vendorActor = async (req) => {
    const vendorId = uid(req);
    const v = await Vendor.findById(vendorId).select('storeName name').lean();
    if (!v) throw new ApiError(403, 'Only vendors can quote Multi-item RFQs.');
    return { sellerType: 'vendor', vendorId, userId: vendorId, sellerName: v.storeName || v.name || 'Vendor' };
};

const vendorFilter = (vendorId) => ({ $or: [{ 'lines.vendorId': vendorId }, { packageVendorIds: vendorId }] });

export const vendorList = asyncHandler(async (req, res) => {
    const vendorId = uid(req);
    res.json(new ApiResponse(200, await listWith({ ...vendorFilter(vendorId), ...statusFilter(req) }, req, vendorId), 'Multi-item RFQs'));
});

const loadForVendor = async (req) => {
    const rfq = await MultiItemRFQ.findOne({ $and: [svc.byId(req.params.id), vendorFilter(uid(req))] });
    if (!rfq) throw new ApiError(404, 'RFQ not found.');
    return rfq;
};

export const vendorDetail = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, svc.vendorView(await loadForVendor(req), uid(req)), 'Multi-item RFQ'));
});

export const vendorQuote = asyncHandler(async (req, res) => {
    const rfq = await svc.submitQuotation(await loadForVendor(req), await vendorActor(req), req.body);
    res.status(201).json(new ApiResponse(201, svc.vendorView(rfq, uid(req)), 'Quotation submitted'));
});

export const vendorWithdraw = asyncHandler(async (req, res) => {
    const rfq = await svc.withdrawQuotation(await loadForVendor(req), await vendorActor(req), req.params.quotationId);
    res.json(new ApiResponse(200, svc.vendorView(rfq, uid(req)), 'Quotation withdrawn'));
});

export const vendorDeclineRequote = asyncHandler(async (req, res) => {
    const rfq = await svc.declineRequote(await loadForVendor(req), await vendorActor(req), req.params.quotationId, req.body);
    res.json(new ApiResponse(200, svc.vendorView(rfq, uid(req)), 'Buyer told that your price stands'));
});

// ─── PLE Admin ──────────────────────────────────────────────────────────────

const adminActor = async (req) => {
    const id = uid(req);
    const a = await Admin.findById(id).select('name').lean();
    return { sellerType: 'admin', adminId: id, userId: id, sellerName: 'PLE', adminName: a?.name };
};

export const adminList = asyncHandler(async (req, res) => {
    const filter = { ...statusFilter(req) };
    if (req.query.pleLines === 'true') filter['lines.sellerType'] = 'admin';
    res.json(new ApiResponse(200, await listWith(filter, req), 'Multi-item RFQs'));
});

const loadForAdmin = async (req) => {
    const rfq = await MultiItemRFQ.findOne(svc.byId(req.params.id));
    if (!rfq) throw new ApiError(404, 'RFQ not found.');
    return rfq;
};

export const adminDetail = asyncHandler(async (req, res) => {
    res.json(new ApiResponse(200, svc.adminView(await loadForAdmin(req)), 'Multi-item RFQ'));
});

export const adminQuote = asyncHandler(async (req, res) => {
    const rfq = await svc.submitQuotation(await loadForAdmin(req), await adminActor(req), req.body);
    res.status(201).json(new ApiResponse(201, svc.adminView(rfq), 'PLE quotation submitted'));
});

export const adminDeclineRequote = asyncHandler(async (req, res) => {
    const rfq = await svc.declineRequote(await loadForAdmin(req), await adminActor(req), req.params.quotationId, req.body);
    res.json(new ApiResponse(200, svc.adminView(rfq), 'Buyer told that the price stands'));
});

export const adminWithdraw = asyncHandler(async (req, res) => {
    const rfq = await svc.withdrawQuotation(await loadForAdmin(req), await adminActor(req), req.params.quotationId);
    res.json(new ApiResponse(200, svc.adminView(rfq), 'Quotation withdrawn'));
});
