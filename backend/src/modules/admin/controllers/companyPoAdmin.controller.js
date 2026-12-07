/** PLE side of company POs: every company's PO records, reviewer permission and assignment, analytics. */
import { verifyPoAudit } from '../../../services/poAudit.service.js';
import { poLineUsage } from '../../../services/companyPoMatch.service.js';
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Admin from '../../../models/Admin.model.js';
import Order from '../../../models/Order.model.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import CompanyPO from '../../../models/CompanyPO.model.js';
import POSignatory from '../../../models/POSignatory.model.js';
import { privateDocumentLink } from '../../../services/upload.service.js';
import { round2 } from '../../../services/companyPO.service.js';
import { createNotification } from '../../../services/notification.service.js';

const FULL_ACCESS = ['admin', 'superadmin'];
const REVIEW_STATUSES = ['not_submitted', 'pending_verification', 'accepted', 'correction_requested', 'rejected', 'on_hold'];
// A company's drafts and requests it has not approved are its own business.
const HIDDEN_FROM_PLE = ['draft', 'pending_company_approval', 'awaiting_signature'];
const escapeRegex = (v) => String(v).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Admins and super admins may always review. An account team member needs the PO Reviewer
 * permission. Read from the database each time, so removing it works at once.
 */
export const requirePoReviewer = asyncHandler(async (req, res, next) => {
    const admin = await Admin.findById(req.user.id).select('name role poReviewer isActive');
    if (!admin || admin.isActive === false) throw new ApiError(403, 'Access denied.');
    const full = FULL_ACCESS.includes(req.user.role) && FULL_ACCESS.includes(admin.role);
    if (!full && !(admin.role === 'account_team' && admin.poReviewer)) {
        throw new ApiError(403, 'You do not have the PO Reviewer permission.');
    }
    req.poReviewer = { id: String(admin._id), name: admin.name, full };
    next();
});

export const getMyReviewAccess = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, { canAssign: req.poReviewer.full, id: req.poReviewer.id }, 'Review access fetched.'));
});

/* ───────────────────────────── reviewers ───────────────────────────── */

export const listReviewers = asyncHandler(async (req, res) => {
    const admins = await Admin.find({ isActive: { $ne: false } }).select('name email role poReviewer').sort({ name: 1 }).lean();
    res.status(200).json(new ApiResponse(200, admins.map((a) => ({
        id: String(a._id), name: a.name, email: a.email, role: a.role,
        canReview: FULL_ACCESS.includes(a.role) || !!a.poReviewer,
    })), 'Reviewers fetched.'));
});

export const setReviewerPermission = asyncHandler(async (req, res) => {
    if (req.user.role !== 'superadmin') throw new ApiError(403, 'Only a super admin can give the PO Reviewer permission.');
    if (typeof req.body?.poReviewer !== 'boolean') throw new ApiError(400, 'poReviewer must be true or false.');
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Team member not found.');
    const updated = await Admin.findOneAndUpdate({ _id: req.params.id, role: 'account_team' }, { $set: { poReviewer: req.body.poReviewer } }, { new: true });
    if (!updated) throw new ApiError(404, 'Account team member not found.');
    res.status(200).json(new ApiResponse(200, { id: String(updated._id), canReview: updated.poReviewer }, 'Permission saved.'));
});

export const assignReviewer = asyncHandler(async (req, res) => {
    if (!req.poReviewer.full) throw new ApiError(403, 'Only an admin can assign reviewers.');
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Order not found.');
    const reviewerId = req.body?.reviewerId || null;
    let reviewer = null;
    if (reviewerId) {
        reviewer = mongoose.isValidObjectId(reviewerId) ? await Admin.findById(reviewerId).select('name role poReviewer isActive') : null;
        if (!reviewer || reviewer.isActive === false || !(FULL_ACCESS.includes(reviewer.role) || reviewer.poReviewer)) {
            throw new ApiError(400, 'Choose a person who has permission to review POs.');
        }
    }
    const order = await Order.findOne({ _id: req.params.id, 'companyPo.poId': { $exists: true } });
    if (!order) throw new ApiError(404, 'Order not found.');
    await Order.updateOne({ _id: order._id }, reviewer
        ? { $set: { 'companyPo.assignedReviewerId': reviewer._id } }
        : { $unset: { 'companyPo.assignedReviewerId': 1 } });
    await CompanyPO.updateOne({ _id: order.companyPo.poId }, { $push: { history: { action: 'PO_REVIEWER_ASSIGNED', actorId: req.user.id, actorRole: req.user.role, at: new Date(), note: `Order ${order.orderId}: ${reviewer ? reviewer.name : 'unassigned'}` } } });
    if (reviewer && String(reviewer._id) !== req.poReviewer.id) {
        await createNotification({ recipientId: reviewer._id, recipientType: 'admin', title: 'PO review assigned to you', message: `Order ${order.orderId} is waiting for your PO review.`, type: 'system', data: { orderId: order.orderId } })
            .catch((e) => console.warn('Reviewer notification failed:', e.message));
    }
    res.status(200).json(new ApiResponse(200, { assignedReviewerId: reviewer ? String(reviewer._id) : null }, reviewer ? `Assigned to ${reviewer.name}.` : 'Assignment removed.'));
});

/* ───────────────────────────── every company's POs ───────────────────────────── */

export const listAllPOs = asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = { lifecycleStatus: { $nin: HIDDEN_FROM_PLE } };
    const status = String(req.query.status || '');
    const now = new Date();
    if (status === 'expired') Object.assign(filter, { lifecycleStatus: 'active', expiryDate: { $lt: now } });
    else if (status === 'active') Object.assign(filter, { lifecycleStatus: 'active', $and: [{ $or: [{ expiryDate: null }, { expiryDate: { $gte: now } }] }] });
    else if (['revoked', 'closed'].includes(status)) filter.lifecycleStatus = status;
    if (REVIEW_STATUSES.includes(req.query.pleReviewStatus)) filter.pleReviewStatus = req.query.pleReviewStatus;

    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q) {
        const rx = new RegExp(escapeRegex(q), 'i');
        const [companies, orders] = await Promise.all([
            B2BCompany.find({ companyName: rx }).select('_id').limit(100),
            Order.find({ orderId: rx, 'companyPo.poId': { $exists: true } }).select('companyPo.poId').limit(100).lean(),
        ]);
        filter.$or = [
            { poNumber: rx }, { plePoId: rx }, { title: rx },
            { companyId: { $in: companies.map((c) => c._id) } },
            { _id: { $in: orders.map((o) => o.companyPo.poId) } },
        ];
    }

    const [rows, total] = await Promise.all([
        CompanyPO.find(filter).populate('companyId', 'companyName').sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
        CompanyPO.countDocuments(filter),
    ]);
    const counts = await Order.aggregate([
        { $match: { 'companyPo.poId': { $in: rows.map((p) => p._id) } } },
        { $group: { _id: '$companyPo.poId', n: { $sum: 1 } } },
    ]);
    const items = rows.map((po) => ({
        id: String(po._id), plePoId: po.plePoId, poNumber: po.poNumber, title: po.title, companyName: po.companyId?.companyName,
        poType: po.poType, department: po.department, originalValue: po.originalValue, availableAmount: po.availableAmount,
        reservedAmount: po.reservedAmount, consumedAmount: po.consumedAmount, expiryDate: po.expiryDate,
        lifecycleStatus: po.effectiveLifecycleStatus, usageStatus: po.usageStatus, pleReviewStatus: po.pleReviewStatus,
        orderCount: counts.find((c) => String(c._id) === String(po._id))?.n || 0,
    }));
    res.status(200).json(new ApiResponse(200, { items, total, page, pages: Math.ceil(total / limit) || 1 }, 'Purchase orders fetched.'));
});

const findVisiblePo = async (id) => {
    const po = mongoose.isValidObjectId(id)
        ? await CompanyPO.findOne({ _id: id, lifecycleStatus: { $nin: HIDDEN_FROM_PLE } })
        : null;
    if (!po) throw new ApiError(404, 'Purchase order not found.');
    return po;
};

export const getAnyPO = asyncHandler(async (req, res) => {
    const po = await findVisiblePo(req.params.id);
    const [company, signatory, orders] = await Promise.all([
        B2BCompany.findById(po.companyId).select('companyName gstNumber').lean(),
        po.signatoryId ? POSignatory.findById(po.signatoryId) : null,
        Order.find({ 'companyPo.poId': po._id }).select('orderId total status companyPo createdAt').sort({ createdAt: -1 }).limit(200).lean(),
    ]);
    res.status(200).json(new ApiResponse(200, {
        id: String(po._id), plePoId: po.plePoId, poNumber: po.poNumber, title: po.title, companyName: company?.companyName, gstNumber: company?.gstNumber,
        poType: po.poType, usagePolicy: po.usagePolicy, department: po.department, issueDate: po.issueDate, expiryDate: po.expiryDate,
        originalValue: po.originalValue, availableAmount: po.availableAmount, reservedAmount: po.reservedAmount, consumedAmount: po.consumedAmount,
        lifecycleStatus: po.effectiveLifecycleStatus, usageStatus: po.usageStatus, pleReviewStatus: po.pleReviewStatus,
        paymentTerms: po.paymentTerms, scopeNotes: po.purchaseScope?.notes, items: po.items, lineUsage: await poLineUsage(po),
        signatory: signatory && { fullName: signatory.fullName, designation: signatory.designation, status: signatory.effectiveStatus() },
        documents: po.documents.map((d) => ({ version: d.version, fileName: d.fileName, uploadedAt: d.uploadedAt })),
        history: po.history.map((h) => ({ action: h.action, at: h.at, note: h.note, actorRole: h.actorRole })),
        linkedOrders: orders.map((o) => ({ id: String(o._id), orderId: o.orderId, total: o.total, status: o.status, reviewStatus: o.companyPo.reviewStatus, createdAt: o.createdAt })),
    }, 'Purchase order fetched.'));
});

export const getAnyPoDocumentLink = asyncHandler(async (req, res) => {
    const po = await findVisiblePo(req.params.id);
    const doc = po.documents.find((d) => String(d.version) === String(req.params.version));
    if (!doc) throw new ApiError(404, 'Document not found.');
    res.status(200).json(new ApiResponse(200, privateDocumentLink(doc), 'Document link created.'));
});

export const checkPoAudit = asyncHandler(async (req, res) => {
    const po = await findVisiblePo(req.params.id);
    res.status(200).json(new ApiResponse(200, await verifyPoAudit(po._id), 'Audit log checked.'));
});

/* ───────────────────────────── analytics ───────────────────────────── */

const DECISION_ACTIONS = ['PO_CORRECTION_REQUESTED', 'PO_REJECTED', 'PO_ON_HOLD'];

export const getPoAnalytics = asyncHandler(async (req, res) => {
    const now = new Date();
    const [pos, orders, reasons] = await Promise.all([
        CompanyPO.find({ lifecycleStatus: { $nin: HIDDEN_FROM_PLE } }).select('lifecycleStatus expiryDate originalValue reservedAmount consumedAmount').limit(20000),
        Order.find({ 'companyPo.poId': { $exists: true } }).select('status createdAt companyPo').limit(20000).lean(),
        CompanyPO.aggregate([
            { $unwind: '$history' },
            { $match: { 'history.action': { $in: DECISION_ACTIONS } } },
            { $sort: { 'history.at': -1 } },
            { $limit: 25 },
            { $project: { _id: 0, poNumber: 1, action: '$history.action', note: '$history.note', at: '$history.at' } },
        ]),
    ]);

    const active = pos.filter((p) => p.effectiveLifecycleStatus === 'active');
    const sum = (list, key) => round2(list.reduce((total, p) => total + (p[key] || 0), 0));
    const byReview = {};
    orders.forEach((o) => { byReview[o.companyPo.reviewStatus] = (byReview[o.companyPo.reviewStatus] || 0) + 1; });

    const decided = orders.filter((o) => ['accepted', 'rejected'].includes(o.companyPo.reviewStatus) && o.companyPo.reviewedAt);
    const hours = decided.map((o) => (new Date(o.companyPo.reviewedAt) - new Date(o.createdAt)) / 36e5);
    const ageing = { underOneDay: 0, oneToThreeDays: 0, overThreeDays: 0 };
    orders.filter((o) => o.status !== 'cancelled' && !['accepted', 'rejected'].includes(o.companyPo.reviewStatus)).forEach((o) => {
        const days = (now - new Date(o.createdAt)) / 864e5;
        ageing[days < 1 ? 'underOneDay' : (days <= 3 ? 'oneToThreeDays' : 'overThreeDays')] += 1;
    });

    res.status(200).json(new ApiResponse(200, {
        purchaseOrders: pos.length,
        activePurchaseOrders: active.length,
        activeValue: sum(active, 'originalValue'),
        reservedValue: sum(pos, 'reservedAmount'),
        consumedValue: sum(pos, 'consumedAmount'),
        ordersByReviewStatus: byReview,
        acceptanceRate: decided.length ? round2((decided.filter((o) => o.companyPo.reviewStatus === 'accepted').length / decided.length) * 100) : null,
        averageVerificationHours: hours.length ? round2(hours.reduce((a, b) => a + b, 0) / hours.length) : null,
        pendingAgeing: ageing,
        recentExceptions: reasons,
    }, 'PO analytics fetched.'));
});
