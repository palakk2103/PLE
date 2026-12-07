/**
 * PLE's review of checkout orders placed against a company PO.
 * PLE's decision is separate from the company's own approval and never edits the buyer's PO document.
 */
import Product from '../../../models/Product.model.js';
import { matchOrderToPo, reviewFlags } from '../../../services/companyPoMatch.service.js';
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import User from '../../../models/User.model.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import CompanyPO from '../../../models/CompanyPO.model.js';
import POSignatory from '../../../models/POSignatory.model.js';
import { privateDocumentLink } from '../../../services/upload.service.js';
import { createNotification } from '../../../services/notification.service.js';

const DECISIONS = {
    accept: { status: 'accepted', action: 'PO_ACCEPTED_BY_PLE', label: 'accepted' },
    reject: { status: 'rejected', action: 'PO_REJECTED', label: 'rejected' },
    request_correction: { status: 'correction_requested', action: 'PO_CORRECTION_REQUESTED', label: 'sent back for correction' },
    hold: { status: 'on_hold', action: 'PO_ON_HOLD', label: 'put on hold' },
};
// Accepted and rejected are final.
const OPEN_REVIEW = ['pending_verification', 'correction_requested', 'on_hold'];
const REVIEW_FILTERS = [...OPEN_REVIEW, 'accepted', 'rejected'];

const findOrder = async (id) => {
    if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Order not found.');
    const order = await Order.findOne({ _id: id, 'companyPo.poId': { $exists: true }, isDeleted: { $ne: true } });
    if (!order) throw new ApiError(404, 'Order not found.');
    return order;
};

export const listPoOrders = asyncHandler(async (req, res) => {
    const status = String(req.query.status || '');
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = { 'companyPo.poId': { $exists: true }, isDeleted: { $ne: true } };
    if (REVIEW_FILTERS.includes(status)) filter['companyPo.reviewStatus'] = status;
    if (req.query.assigned === 'me') filter['companyPo.assignedReviewerId'] = req.poReviewer.id;
    const q = String(req.query.q || '').trim().slice(0, 80);
    if (q) {
        const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        const companies = await B2BCompany.find({ companyName: rx }).select('_id').limit(100);
        const buyers = await User.find({ companyId: { $in: companies.map((c) => c._id) } }).select('_id').limit(2000);
        filter.$or = [{ orderId: rx }, { 'companyPo.poNumber': rx }, { 'companyPo.plePoId': rx }, { userId: { $in: buyers.map((u) => u._id) } }];
    }

    const [orders, total] = await Promise.all([
        Order.find(filter).select('orderId userId total status paymentStatus paymentMethod companyPo createdAt')
            .sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
        Order.countDocuments(filter),
    ]);
    const users = await User.find({ _id: { $in: orders.map((o) => o.userId) } }).select('name companyId').lean();
    const companies = await B2BCompany.find({ _id: { $in: users.map((u) => u.companyId) } }).select('companyName').lean();
    const items = orders.map((o) => {
        const buyer = users.find((u) => String(u._id) === String(o.userId));
        const company = companies.find((c) => String(c._id) === String(buyer?.companyId));
        return { ...o, buyerName: buyer?.name, companyName: company?.companyName };
    });
    res.status(200).json(new ApiResponse(200, { items, total, page, pages: Math.ceil(total / limit) || 1 }, 'PO orders fetched.'));
});

export const getPoOrder = asyncHandler(async (req, res) => {
    const order = await findOrder(req.params.id);
    const po = await CompanyPO.findById(order.companyPo.poId);
    if (!po) throw new ApiError(404, 'Purchase Order record not found.');
    const [company, buyer, signatory] = await Promise.all([
        B2BCompany.findById(po.companyId).select('companyName gstNumber companyAddress').lean(),
        User.findById(order.userId).select('name email department role').lean(),
        po.signatoryId ? POSignatory.findById(po.signatoryId) : null,
    ]);

    const [products, otherOrders] = await Promise.all([
        Product.find({ _id: { $in: order.items.map((i) => i.productId).filter(Boolean) } }).select('sku').lean(),
        Order.find({ _id: { $ne: order._id }, 'companyPo.poId': po._id, status: { $ne: 'cancelled' }, 'companyPo.reviewStatus': { $ne: 'rejected' } }).select('items').lean(),
    ]);
    const skuByProduct = new Map(products.map((p) => [String(p._id), p.sku]));
    const match = matchOrderToPo(order, po, { skuByProduct, otherOrders });
    const flags = await reviewFlags({ order, po, signatory, match });

    res.status(200).json(new ApiResponse(200, {
        match,
        flags,
        order: {
            id: String(order._id),
            orderId: order.orderId,
            status: order.status,
            paymentStatus: order.paymentStatus,
            paymentMethod: order.paymentMethod,
            subtotal: order.subtotal,
            tax: order.tax,
            shipping: order.shipping,
            discount: order.discount,
            total: order.total,
            createdAt: order.createdAt,
            items: order.items.map((i) => ({ name: i.name, quantity: i.quantity, price: i.price, gstAmount: i.gstAmount })),
            companyPo: order.companyPo,
        },
        company,
        buyer,
        po: {
            poNumber: po.poNumber,
            plePoId: po.plePoId,
            title: po.title,
            poType: po.poType,
            usagePolicy: po.usagePolicy,
            department: po.department,
            issueDate: po.issueDate,
            expiryDate: po.expiryDate,
            lifecycleStatus: po.effectiveLifecycleStatus,
            originalValue: po.originalValue,
            reservedAmount: po.reservedAmount,
            consumedAmount: po.consumedAmount,
            availableAmount: po.availableAmount,
            paymentTerms: po.paymentTerms,
            scopeNotes: po.purchaseScope?.notes,
            documents: po.documents.map((d) => ({ version: d.version, fileName: d.fileName, uploadedAt: d.uploadedAt, sha256: d.sha256 })),
            history: po.history.filter((h) => String(h.note || '').includes(order.orderId))
                .map((h) => ({ action: h.action, at: h.at, note: h.note, amount: h.after?.amount })),
        },
        signatory: signatory && {
            fullName: signatory.fullName,
            designation: signatory.designation,
            authorityBasis: signatory.authorityBasis,
            approvalLimit: signatory.approvalLimit,
            effectiveFrom: signatory.effectiveFrom,
            effectiveTo: signatory.effectiveTo,
            signatureMethod: signatory.signatureMethod,
            status: signatory.effectiveStatus(),
            evidenceFileName: signatory.evidenceDocument?.url ? (signatory.evidenceDocument.fileName || 'evidence') : null,
        },
    }, 'PO order fetched.'));
});

export const getPoOrderDocumentLink = asyncHandler(async (req, res) => {
    const order = await findOrder(req.params.id);
    const po = await CompanyPO.findById(order.companyPo.poId);
    const doc = po?.documents.find((d) => String(d.version) === String(req.params.version));
    if (!doc) throw new ApiError(404, 'Document not found.');
    res.status(200).json(new ApiResponse(200, privateDocumentLink(doc), 'Document link created.'));
});

export const getPoOrderEvidenceLink = asyncHandler(async (req, res) => {
    const order = await findOrder(req.params.id);
    const po = await CompanyPO.findById(order.companyPo.poId);
    const signatory = po?.signatoryId ? await POSignatory.findById(po.signatoryId) : null;
    if (!signatory?.evidenceDocument?.url) throw new ApiError(404, 'No evidence document uploaded.');
    res.status(200).json(new ApiResponse(200, privateDocumentLink(signatory.evidenceDocument), 'Document link created.'));
});

export const decidePoOrder = asyncHandler(async (req, res) => {
    const decision = DECISIONS[req.body?.decision];
    if (!decision) throw new ApiError(400, 'Choose accept, reject, request correction or hold.');
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (decision.status !== 'accepted' && reason.length < 3) throw new ApiError(400, 'A reason is required for this decision.');

    const session = await mongoose.startSession();
    let order;
    let po;
    try {
        await session.withTransaction(async () => {
            order = await findOrder(req.params.id);
            order.$session(session);
            order = await Order.findById(order._id).session(session);
            if (order.status === 'cancelled') throw new ApiError(409, 'This order is cancelled, so there is nothing to review.');
            const assigned = order.companyPo.assignedReviewerId;
            if (!req.poReviewer.full && assigned && String(assigned) !== req.poReviewer.id) {
                throw new ApiError(403, 'This review is assigned to another reviewer.');
            }
            if (!OPEN_REVIEW.includes(order.companyPo.reviewStatus)) {
                throw new ApiError(409, `This order's PO is already ${order.companyPo.reviewStatus}.`);
            }
            po = await CompanyPO.findById(order.companyPo.poId).session(session);
            if (!po) throw new ApiError(404, 'Purchase Order record not found.');
            if (decision.status === 'accepted') {
                if (po.effectiveLifecycleStatus !== 'active') {
                    throw new ApiError(409, `The PO is ${po.effectiveLifecycleStatus}, so it cannot be accepted.`);
                }
                const signatory = po.signatoryId ? await POSignatory.findById(po.signatoryId).session(session) : null;
                if (!signatory || signatory.effectiveStatus() !== 'verified') {
                    throw new ApiError(409, 'The signatory authority is no longer valid, so the PO cannot be accepted.');
                }
            }

            order.companyPo.reviewStatus = decision.status;
            order.companyPo.reviewedBy = req.user.id;
            order.companyPo.reviewedAt = new Date();
            // Saving releases the reservation when the decision is a rejection (Order model hook).
            await order.save({ session });
            await CompanyPO.updateOne(
                { _id: po._id },
                {
                    $set: { pleReviewStatus: decision.status },
                    $push: { history: { action: decision.action, actorId: req.user.id, actorRole: req.user.role, at: new Date(), note: `Order ${order.orderId}${reason ? `: ${reason}` : ''}` } },
                },
                { session }
            );
        });
    } finally {
        await session.endSession();
    }

    const message = `PLE ${decision.label} Purchase Order ${po.poNumber} for order ${order.orderId}.${reason ? ` Reason: ${reason}` : ''}${decision.status === 'rejected' ? ' The order cannot be fulfilled. Please cancel it.' : ''}`;
    const companyAdmins = await User.find({ companyId: po.companyId, role: 'b2bAdmin' }).select('_id').lean();
    const recipients = [...new Set([String(order.userId), ...companyAdmins.map((a) => String(a._id))])];
    await Promise.all(recipients.map((recipientId) => createNotification({
        recipientId, recipientType: 'user', title: 'Purchase Order review', message, type: 'system',
        data: { orderId: order.orderId },
    }).catch((e) => console.warn('PO review notification failed:', e.message))));

    res.status(200).json(new ApiResponse(200, { companyPo: order.companyPo }, `Purchase Order ${decision.label}.`));
});
