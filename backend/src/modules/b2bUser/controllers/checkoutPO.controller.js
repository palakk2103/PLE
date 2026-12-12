import Order from '../../../models/Order.model.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import Product from '../../../models/Product.model.js';
import CompanyPO from '../../../models/CompanyPO.model.js';
import '../../../models/POSignatory.model.js';
import { isAllocatedTo, checkoutProblems } from '../../../services/companyPoOrder.service.js';

/**
 * The POs this business user may pick at checkout, each with the reasons it cannot cover the cart.
 * This is a preview: placing the order checks everything again with the server's own total.
 */
export const listCheckoutPOs = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).select('companyId department role');
    if (!user?.companyId) throw new ApiError(400, 'User must belong to a B2B company.');

    const amount = Math.max(0, Number(req.query.amount) || 0);
    const productIds = String(req.query.productIds || '').split(',').filter((id) => mongoose.isValidObjectId(id)).slice(0, 100);
    const products = productIds.length
        ? await Product.find({ _id: { $in: productIds } }).select('vendorId shopId categoryId').populate('categoryId', 'name')
        : [];
    const lines = products.map((p) => ({
        vendorId: p.shopId || p.vendorId,
        categoryId: p.categoryId?._id,
        categoryName: p.categoryId?.name,
    }));

    const all = await CompanyPO.find({ companyId: user.companyId, lifecycleStatus: 'active' })
        .populate('signatoryId')
        .sort({ createdAt: -1 })
        .limit(200);

    const items = all.filter((po) => isAllocatedTo(po, user)).map((po) => {
        const problems = checkoutProblems(po, po.signatoryId, { amount, lines });
        return {
            id: String(po._id),
            poNumber: po.poNumber,
            plePoId: po.plePoId,
            title: po.title,
            poType: po.poType,
            usagePolicy: po.usagePolicy,
            department: po.department,
            signatoryName: po.signatoryId?.fullName,
            expiryDate: po.expiryDate,
            availableAmount: po.availableAmount,
            paymentTerms: po.paymentTerms,
            scopeNotes: po.purchaseScope?.notes,
            eligible: problems.length === 0,
            problems,
        };
    });
    res.status(200).json(new ApiResponse(200, items, 'Purchase Orders for checkout.'));
});

const companyOf = async (req) => {
    const user = await User.findById(req.user.id).select('companyId');
    const company = user?.companyId ? await B2BCompany.findById(user.companyId).select('poRequired') : null;
    if (!company) throw new ApiError(400, 'User must belong to a B2B company.');
    return company;
};

export const getPoSettings = asyncHandler(async (req, res) => {
    const company = await companyOf(req);
    res.status(200).json(new ApiResponse(200, { poRequired: !!company.poRequired }, 'PO settings fetched.'));
});

export const updatePoSettings = asyncHandler(async (req, res) => {
    if (typeof req.body?.poRequired !== 'boolean') throw new ApiError(400, 'poRequired must be true or false.');
    const company = await companyOf(req);
    await B2BCompany.updateOne({ _id: company._id }, { $set: { poRequired: req.body.poRequired } });
    res.status(200).json(new ApiResponse(200, { poRequired: req.body.poRequired }, 'PO settings saved.'));
});

/** PO status of one order, for the person who placed it or their company admin. */
export const getOrderPoStatus = asyncHandler(async (req, res) => {
    const me = await User.findById(req.user.id).select('companyId role');
    const id = String(req.params.orderId);
    const order = await Order.findOne(mongoose.isValidObjectId(id) ? { _id: id } : { orderId: id })
        .select('orderId userId status companyPo');
    const mine = order && String(order.userId) === String(req.user.id);
    const po = order?.companyPo?.poId ? await CompanyPO.findById(order.companyPo.poId) : null;
    const companyAdmin = !!po && me?.role === 'b2bAdmin' && String(po.companyId) === String(me.companyId);
    // "No PO on my order" is a normal answer; anyone else's order looks like it does not exist.
    if (!mine && !companyAdmin) throw new ApiError(404, 'Order not found.');
    if (!po) return res.status(200).json(new ApiResponse(200, null, 'This order has no company PO.'));

    const decision = [...po.history].reverse().find((h) => ['PO_ACCEPTED_BY_PLE', 'PO_REJECTED', 'PO_CORRECTION_REQUESTED', 'PO_ON_HOLD'].includes(h.action)
        && String(h.note || '').startsWith(`Order ${order.orderId}`));
    const prefix = `Order ${order.orderId}: `;
    return res.status(200).json(new ApiResponse(200, {
        orderStatus: order.status,
        poNumber: order.companyPo.poNumber,
        plePoId: order.companyPo.plePoId,
        amount: order.companyPo.amount,
        reservedAmount: order.companyPo.reservedAmount,
        consumedAmount: order.companyPo.consumedAmount,
        reviewStatus: order.companyPo.reviewStatus,
        reason: String(decision?.note || '').startsWith(prefix) ? decision.note.slice(prefix.length) : '',
        availableAmount: po.availableAmount,
        lines: order.companyPo.lines || [],
    }, 'Order PO status fetched.'));
});
