import { createRfqOrder } from '../../../services/rfqOrder.service.js';
import { quotationPricing } from '../../../utils/quoteTax.js';
import { backfillCompanyPurchaseOrders } from '../../../services/directPurchasePo.service.js';
import { routeRfqToOwner, notifyRfqRecipient } from '../../../services/rfqRouting.service.js';
import { postThreadMessage, adminInThread, raisedBySuperAdmin, targetNameOf } from '../../../services/rfqConversation.service.js';
import Admin from '../../../models/Admin.model.js';
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { uploadRfqKycFile, wantsPrivateRfqUpload, rfqKycValueFromClient } from '../../../services/kycFiles.service.js';
import RFQ from '../../../models/RFQ.model.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import User from '../../../models/User.model.js';
import PurchaseOrder from '../../../models/PurchaseOrder.model.js';
import Order from '../../../models/Order.model.js';
import Vendor from '../../../models/Vendor.model.js';
import Product from '../../../models/Product.model.js';
import DirectRFQ from '../../../models/DirectRFQ.model.js';
import Category from '../../../models/Category.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { rfqForViewer } from '../../../utils/rfqVisibility.js';
import { assertTextLength, sanitizeAttachments } from '../../../utils/chatLimits.js';
import {
    uploadLocalFileToCloudinaryAndCleanup,
    cleanupLocalFiles
} from '../../../services/upload.service.js';
import { getIO } from '../../../config/socket.js';
import { CATALOGUE_ONLY_MESSAGE } from '../../../utils/rfqCatalogueOnly.js';
import { assertDeliveryDateNotPast } from '../../../utils/deliveryDate.js';

// Helper to get company ID from request
const getCompanyId = async (req) => {
    let companyId = req.user.companyId;
    if (!companyId) {
        const admin = await User.findById(req.user.id);
        if (admin) companyId = admin.companyId;
    }
    if (!companyId) throw new ApiError(404, 'Admin not found or company ID missing.');
    return companyId;
};

// Generate a random RFQ ID
const generateRfqId = () => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    return `RFQ-${dateStr}-${randomDigits}`;
};

// Generate a random PO ID
const generatePoId = () => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    return `PO-${dateStr}-${randomDigits}`;
};

// GET /api/b2b-user/admin/vendors
export const getVendorsForSourcing = asyncHandler(async (req, res) => {
    const vendors = await Vendor.find({ status: 'approved' }).lean().select('name storeName companyName');
    
    // Attach categories each vendor sells in
    const vendorsWithCategories = await Promise.all(vendors.map(async (vendor) => {
        const products = await Product.find({ vendorId: vendor._id }).populate('categoryId', 'name').lean();
        const categories = [...new Set(products.map(p => p.categoryId?.name).filter(Boolean))];
        return { ...vendor, categories };
    }));

    res.status(200).json(new ApiResponse(200, { vendors: vendorsWithCategories }, 'Fetched sourcing vendors.'));
});

// GET /api/b2b-user/admin/rfq
export const getRFQs = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filter = { companyId };
    if (req.user.role === 'b2bEmployee') {
        filter.createdByEmployeeId = req.user.id;
    }
    const rfqs = await RFQ.find(filter)
        .populate('productId', 'name image price')
        .populate('assignedVendorIds', 'storeName name')
        .populate('sellerId', 'storeName name')
        .populate('createdByEmployeeId', 'name email')
        .populate('createdByAdminId', 'name email')
        .sort({ createdAt: -1 });

    const processedRfqs = rfqs.map(rfq => {
        const rfqObj = rfqForViewer(rfq, 'b2b');
        if (['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Purchase Order Generated', 'Completed'].includes(rfqObj.status)) {
            rfqObj.quotations = rfqObj.quotations.filter(q => q.status === 'Selected');
        } else {
            rfqObj.quotations = [];
        }
        return rfqObj;
    });

    res.status(200).json(new ApiResponse(200, processedRfqs, 'Company RFQs fetched successfully.'));
});

// GET /api/b2b-user/admin/rfq/stats
export const getRFQStats = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filter = { companyId };
    if (req.user.role === 'b2bEmployee') {
        filter.createdByEmployeeId = req.user.id;
    }
    const rfqs = await RFQ.find(filter);

    const stats = {
        total: rfqs.length,
        pending: rfqs.filter(r => ['Submitted', 'Under Review', 'Sent To Vendors', 'Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation', 'Vendor Selected', 'Awaiting B2B Approval'].includes(r.status)).length,
        underReview: rfqs.filter(r => ['Under Review', 'Vendor Evaluation', 'Vendor Negotiation', 'Vendor Selected'].includes(r.status)).length,
        quotationsReceived: rfqs.filter(r => ['Sent To Vendors', 'Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation'].includes(r.status)).length,
        approved: rfqs.filter(r => ['Vendor Selected', 'Awaiting B2B Approval', 'Purchase Order Generated', 'Completed'].includes(r.status)).length,
        ordersGenerated: rfqs.filter(r => r.status === 'Purchase Order Generated' || r.status === 'Completed').length
    };

    res.status(200).json(new ApiResponse(200, stats, 'RFQ stats fetched successfully.'));
});

// GET /api/b2b-user/admin/rfq/:id
export const getRFQDetail = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filter = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filter.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filter)
        .populate('productId', 'name image price unit stockQuantity')
        .populate('assignedVendorIds', 'storeName name')
        .populate('sellerId', 'storeName name')
        .populate('createdByEmployeeId', 'name email')
        .populate('createdByAdminId', 'name email');

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    const rfqObj = rfqForViewer(rfq, 'b2b');
    if (['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Purchase Order Generated', 'Completed'].includes(rfqObj.status)) {
        rfqObj.quotations = rfqObj.quotations.filter(q => q.status === 'Selected');
    } else {
        rfqObj.quotations = [];
    }

    // What the order will come to if the company approves now, worked out the same way as approveQuotation.
    const selectedQuote = rfqObj.quotations.find(q => q.status === 'Selected');
    if (selectedQuote && ['Awaiting B2B Approval', 'Vendor Selected', 'Approved'].includes(rfqObj.status)) {
        const [priced, vendor] = await Promise.all([
            RFQ.findById(rfq._id).select('productId').populate({ path: 'productId', populate: { path: 'categoryId', select: 'name gstRate parentId' } }),
            selectedQuote.isPlatform ? null : Vendor.findById(selectedQuote.vendorId),
        ]);
        rfqObj.approvalPricing = quotationPricing({
            quotedTotal: selectedQuote.totalPrice,
            taxDetails: selectedQuote.taxDetails,
            product: priced?.productId?.name ? priced.productId : null,
            vendor,
        });
    }

    res.status(200).json(new ApiResponse(200, rfqObj, 'RFQ details fetched successfully.'));
});

// POST /api/b2b-user/admin/rfq
export const createRFQ = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const company = await B2BCompany.findById(companyId);
    if (!company) {
        throw new ApiError(404, 'Company not found.');
    }

    const {
        title,
        category,
        priority,
        productId,
        quantity,
        targetPrice,
        requirementDetails,
        qualityStandards,
        termsConditions,
        expectedDeliveryDate,
        attachment,
        status // 'Draft' or 'Submitted'
    } = req.body;

    if (!productId) {
        throw new ApiError(400, CATALOGUE_ONLY_MESSAGE);
    }
    if (!quantity || !targetPrice) {
        throw new ApiError(400, 'Quantity and target rate/price are required.');
    }
    if (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0) {
        throw new ApiError(400, 'Quantity must be a positive whole number.');
    }
    if (!(Number(targetPrice) > 0) || !Number.isFinite(Number(targetPrice))) {
        throw new ApiError(400, 'Target price must be a positive number.');
    }

    assertDeliveryDateNotPast(expectedDeliveryDate);

    if (productId && !mongoose.isValidObjectId(productId)) {
        throw new ApiError(400, 'Selected product is not valid. Please choose it again.');
    }
    if (!await Product.exists({ _id: productId, 'adminBlock.isBlocked': { $ne: true } })) throw new ApiError(404, 'Selected product was not found.');

    const initialStatus = status === 'Submitted' ? 'Submitted' : 'Draft';

    const rfqVal = {
        rfqId: generateRfqId(),
        title: String(title || '').trim().slice(0, 200) || undefined,
        companyId,
        companyName: company.companyName,
        productId: productId || undefined,
        quantity,
        targetPrice,
        requirementDetails,
        qualityStandards,
        termsConditions,
        expectedDeliveryDate,
        attachment: rfqKycValueFromClient(attachment),
        priority: priority || 'Medium',
        category: category || 'General',
        status: initialStatus,
        quotations: [],
        negotiationMessages: [],
        approvalHistory: []
    };

    if (req.user.role === 'b2bAdmin') {
        rfqVal.createdByAdminId = req.user.id;
    } else {
        rfqVal.createdByEmployeeId = req.user.id;
    }
    const creator = await User.findById(req.user.id).select('name').lean();
    rfqVal.initiatedBy = {
        role: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
        id: req.user.id,
        name: creator?.name || (req.user.role === 'b2bAdmin' ? 'Company Admin' : 'Company Employee'),
    };

    // Add creation to history
    rfqVal.approvalHistory.push({
        status: initialStatus,
        action: initialStatus === 'Submitted' ? 'RFQ Created & Submitted' : 'RFQ Created (Draft)',
        updatedBy: req.user.id,
        updaterType: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
        notes: requirementDetails || 'Initial RFQ created.'
    });

    const draftRfq = new RFQ(rfqVal);
    if (initialStatus === 'Submitted') await routeRfqToOwner(draftRfq);
    const rfq = await draftRfq.save();

    if (initialStatus === 'Submitted') {
        await notifyRfqRecipient(rfq);
    }

    res.status(201).json(new ApiResponse(201, rfqForViewer(rfq, 'b2b'), 'RFQ created successfully.'));
});

// PUT /api/b2b-user/admin/rfq/:id
export const updateRFQ = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (rfq.status !== 'Draft' && rfq.status !== 'Submitted') {
        throw new ApiError(400, 'Cannot edit an RFQ that is already under review or processed.');
    }
    // The Super Admin chose the vendor/shop for this RFQ; editing it here would silently re-route it.
    if (raisedBySuperAdmin(rfq)) {
        throw new ApiError(400, `This RFQ was raised for you by the PLE Super Admin for ${targetNameOf(rfq)}. Message them in the RFQ conversation to change it.`);
    }

    const {
        title,
        category,
        priority,
        productId,
        customProductName,
        quantity,
        targetPrice,
        requirementDetails,
        qualityStandards,
        termsConditions,
        expectedDeliveryDate,
        attachment
    } = req.body;

    if (quantity != null && quantity !== '' && (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0)) {
        throw new ApiError(400, 'Quantity must be a positive whole number.');
    }
    if (targetPrice != null && targetPrice !== '' && (!(Number(targetPrice) > 0) || !Number.isFinite(Number(targetPrice)))) {
        throw new ApiError(400, 'Target price must be a positive number.');
    }

    if (productId && !mongoose.isValidObjectId(productId)) {
        throw new ApiError(400, 'Selected product is not valid. Please choose it again.');
    }
    // Only a newly chosen date is checked, so other fields of an older RFQ stay editable.
    if (expectedDeliveryDate && String(expectedDeliveryDate).slice(0, 10) !== rfq.expectedDeliveryDate?.toISOString().slice(0, 10)) {
        assertDeliveryDateNotPast(expectedDeliveryDate);
    }
    let productName = customProductName || rfq.customProductName;
    if (productId && productId !== String(rfq.productId)) {
        const product = await Product.findById(productId);
        if (product?.adminBlock?.isBlocked) throw new ApiError(400, `${product.name} is no longer available for RFQ.`);
        if (product) productName = product.name;
    }

    // A catalogue RFQ cannot be turned into a custom item. Older custom RFQs can still be edited.
    if (!productId && customProductName && rfq.productId) {
        throw new ApiError(400, CATALOGUE_ONLY_MESSAGE);
    }
    rfq.productId = productId || rfq.productId;
    rfq.customProductName = rfq.productId ? undefined : productName;
    rfq.quantity = quantity || rfq.quantity;
    rfq.targetPrice = targetPrice || rfq.targetPrice;
    rfq.requirementDetails = requirementDetails || rfq.requirementDetails;
    rfq.qualityStandards = qualityStandards !== undefined ? qualityStandards : rfq.qualityStandards;
    rfq.termsConditions = termsConditions !== undefined ? termsConditions : rfq.termsConditions;
    rfq.expectedDeliveryDate = expectedDeliveryDate || rfq.expectedDeliveryDate;
    rfq.attachment = attachment !== undefined ? rfqKycValueFromClient(attachment) : rfq.attachment;
    rfq.priority = priority || rfq.priority;
    if (title !== undefined) rfq.title = String(title || '').trim().slice(0, 200) || rfq.title;
    rfq.category = category || rfq.category;

    // The product of an already submitted RFQ may have changed, so its owner may have too.
    const previousOwner = `${rfq.targetType || ''}:${rfq.sellerId || ''}`;
    if (rfq.status === 'Submitted') await routeRfqToOwner(rfq);

    await rfq.save();

    if (previousOwner !== `${rfq.targetType || ''}:${rfq.sellerId || ''}`) {
        await notifyRfqRecipient(rfq);
    }

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'RFQ updated successfully.'));
});

// POST /api/b2b-user/admin/rfq/:id/submit
export const submitRFQ = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (rfq.status !== 'Draft') {
        throw new ApiError(400, 'Only Draft RFQs can be submitted.');
    }
    if (!rfq.productId) {
        throw new ApiError(400, CATALOGUE_ONLY_MESSAGE);
    }
    assertDeliveryDateNotPast(rfq.expectedDeliveryDate);

    rfq.status = 'Submitted';
    rfq.approvalHistory.push({
        status: 'Submitted',
        action: 'RFQ Submitted',
        updatedBy: req.user.id,
        updaterType: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
        notes: 'RFQ submitted.'
    });

    await routeRfqToOwner(rfq);
    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    await notifyRfqRecipient(rfq);

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'RFQ submitted successfully.'));
});

// POST /api/b2b-user/admin/rfq/:id/withdraw
export const withdrawRFQ = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    // An RFQ the Super Admin raised for the company cannot go back to a company draft; withdrawing it cancels it.
    if (raisedBySuperAdmin(rfq)) {
        if (['Awaiting B2B Approval', 'Purchase Order Generated', 'Completed', 'Rejected'].includes(rfq.status)) {
            throw new ApiError(400, rfq.status === 'Awaiting B2B Approval' ? 'A quotation is waiting for your approval. Reject it instead.' : `This RFQ is ${rfq.status}.`);
        }
        rfq.status = 'Rejected';
        rfq.approvalHistory.push({
            status: 'Rejected', action: 'Cancelled by Buyer', updatedBy: req.user.id,
            updaterType: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
            notes: 'The buyer company cancelled this RFQ raised by the Super Admin.',
        });
        await rfq.save();
        const data = { rfqId: rfq.rfqId, id: String(rfq._id) };
        await createNotification({ recipientType: 'admin', title: 'RFQ cancelled by buyer', message: `${rfq.companyName} cancelled RFQ ${rfq.rfqId} that you raised for ${targetNameOf(rfq)}.`, type: 'system', data });
        if (rfq.targetType === 'vendor' && rfq.sellerId) {
            await createNotification({ recipientId: rfq.sellerId, recipientType: 'vendor', title: 'RFQ cancelled by buyer', message: `${rfq.companyName} cancelled RFQ ${rfq.rfqId}.`, type: 'system', data });
        }
        getIO().to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });
        return res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'RFQ cancelled.'));
    }

    // A vendor-owned RFQ is with its vendor as soon as it is submitted; until a quote arrives it can still be withdrawn.
    const unquotedByOwner = rfq.targetType === 'vendor' && rfq.status === 'Sent To Vendors' && !rfq.quotations.length;
    if (!unquotedByOwner && !['Submitted', 'Under Super Admin Review', 'Negotiation In Progress'].includes(rfq.status)) {
        throw new ApiError(400, 'Cannot withdraw RFQ in current status.');
    }

    rfq.status = 'Draft';
    if (rfq.targetType) {
        rfq.targetType = undefined;
        rfq.sellerId = undefined;
        rfq.targetName = undefined;
        rfq.targetShopId = undefined;
        rfq.assignedVendorIds = [];
    }
    rfq.approvalHistory.push({
        status: 'Draft',
        action: 'RFQ Withdrawn',
        updatedBy: req.user.id,
        updaterType: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
        notes: 'RFQ withdrawn back to draft state.'
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'RFQ withdrawn successfully.'));
});

// POST /api/b2b-user/admin/rfq/:id/message
export const sendDiscussionMessage = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    const { message, attachments, isInternalNote } = req.body;
    if (!message) {
        throw new ApiError(400, 'Message body is required.');
    }
    assertTextLength(message);
    const safeAttachments = sanitizeAttachments(attachments);

    const user = await User.findById(req.user.id).select('name').lean();

    // Goes to whoever the RFQ is routed to (the vendor, PLE, or the Super Admin for a brokered RFQ).
    // A note private to the buyer's team reaches nobody else.
    const savedMessage = await postThreadMessage({
        rfq,
        sender: {
            id: req.user.id,
            type: req.user.role === 'b2bAdmin' ? 'b2bAdmin' : 'b2bEmployee',
            name: user?.name || 'B2B User',
            org: rfq.companyName,
        },
        message,
        attachments: safeAttachments,
        isInternalNote,
    });

    res.status(200).json(new ApiResponse(200, savedMessage, 'Message sent successfully.'));
});

// POST /api/b2b-user/admin/rfq/:id/confirm-quote
export const confirmQuote = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const companyPoId = req.body?.companyPoId || undefined;
    const session = await mongoose.startSession();
    let result;
    try {
        // Everything below succeeds or fails together: a PO problem leaves the RFQ untouched.
        await session.withTransaction(async () => {
            result = await approveQuotation({ req, companyId, companyPoId, session });
        });
    } finally {
        await session.endSession();
    }
    const { rfq, po, order, vendor, isPlatformQuote } = result;

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    // Send notifications to Super Admin and Vendor
    await createNotification({
        recipientType: 'admin',
        title: 'RFQ Confirmed: Awaiting Payment',
        message: `B2B Admin confirmed RFQ ${rfq.rfqId}. Order ${order.orderId} (${po.poNumber}) will go to the seller once the buyer pays.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, poNumber: po.poNumber, orderId: order.orderId }
    });

    if (!isPlatformQuote) {
        await createNotification({
            recipientId: vendor._id,
            recipientType: 'vendor',
            title: 'RFQ Confirmed: Awaiting Payment',
            message: `Your quotation for RFQ ${rfq.rfqId} was accepted. The order reaches you once the buyer pays.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, poNumber: po.poNumber, orderId: order.orderId }
        });
    }

    res.status(201).json(new ApiResponse(201, { rfq, po, order: { _id: order._id, orderId: order.orderId, total: order.total, companyPo: order.companyPo } }, 'Quotation confirmed. Pay now to send the order to the seller.'));
});

const approveQuotation = async ({ req, companyId, companyPoId, session }) => {
    let rfq = await RFQ.findOne({ _id: req.params.id, companyId }).populate({ path: 'productId', populate: { path: 'categoryId', select: 'name gstRate parentId' } }).session(session);
    let isDirect = false;
    let directRfq = null;

    if (!rfq) {
        directRfq = await DirectRFQ.findOne({ _id: req.params.id, companyId }).populate('productId').session(session);
        if (!directRfq) {
            throw new ApiError(404, 'RFQ not found.');
        }

        // Allowed statuses for Direct RFQ approval
        if (!['Vendor Accepted', 'Pending Admin Approval', 'PO Generated'].includes(directRfq.status)) {
            throw new ApiError(400, 'Direct RFQ is not accepted by the vendor or awaiting admin approval.');
        }
        isDirect = true;
    }

    if (!isDirect && !['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Purchase Order Generated'].includes(rfq.status)) {
        throw new ApiError(400, 'No selected vendor quotation is awaiting final confirmation.');
    }

    const company = await B2BCompany.findById(companyId).session(session);
    if (!company) {
        throw new ApiError(404, 'Company details not found.');
    }

    let vendor = null;

    if (isDirect) {
        vendor = await Vendor.findById(directRfq.vendorId).session(session);
        if (!vendor) {
            throw new ApiError(404, 'Vendor not found.');
        }

        // Avoid duplicate dummy RFQs
        let existingDummyRfq = await RFQ.findOne({ rfqId: directRfq.directRfqId }).session(session);
        if (existingDummyRfq) {
            rfq = existingDummyRfq;
        } else {
            [rfq] = await RFQ.create([{
                rfqId: directRfq.directRfqId,
                companyId: directRfq.companyId,
                companyName: company.companyName,
                createdByAdminId: req.user.id, // B2B Admin approving it
                createdByEmployeeId: directRfq.employeeId, // Track the employee who created the direct RFQ
                productId: directRfq.productId?._id || directRfq.productId,
                customProductName: directRfq.customProductName || 'Direct RFQ Product',
                category: directRfq.category || 'Direct Sourcing',
                quantity: directRfq.quantity,
                targetPrice: directRfq.targetPrice,
                expectedDeliveryDate: directRfq.expectedDeliveryDate,
                status: 'Purchase Order Generated',
                quotations: [{
                    vendorId: directRfq.vendorId,
                    vendorName: vendor.storeName || vendor.name || 'Vendor',
                    unitPrice: directRfq.finalAgreedPrice || directRfq.targetPrice,
                    totalPrice: (directRfq.finalAgreedPrice || directRfq.targetPrice) * directRfq.quantity,
                    deliveryTime: directRfq.expectedDeliveryDate ? new Date(directRfq.expectedDeliveryDate).toLocaleDateString() : 'Flexible',
                    status: 'Selected'
                }]
            }], { session });
        }

        // Also update DirectRFQ status
        directRfq.status = 'PO Generated';
        await directRfq.save({ session });
    }

    // Only the quote that was actually chosen (by the Super Admin, or the owner's own quote) can be approved.
    // Never fall back to some other vendor's quote: the buyer must approve exactly what they were shown.
    const selectedQuote = rfq.quotations.find(q => q.status === 'Selected');
    if (!selectedQuote) {
        throw new ApiError(400, 'No quotation is selected for approval on this RFQ yet.');
    }

    const isPlatformQuote = !!selectedQuote.isPlatform;
    const platformAdmin = isPlatformQuote
        ? await Admin.findById(selectedQuote.quotedByAdminId).select('name email').session(session).lean()
        : null;

    if (!vendor && !isPlatformQuote) {
        vendor = await Vendor.findById(selectedQuote.vendorId).session(session);
        if (!vendor) {
            throw new ApiError(404, 'Selected vendor not found.');
        }
    }

    const b2bAdmin = await User.findById(req.user.id).session(session);
    const adminName = b2bAdmin ? b2bAdmin.name : 'B2B Admin';

    // Pricing details
    const { subtotal, tax, total } = quotationPricing({
        quotedTotal: selectedQuote.totalPrice,
        taxDetails: selectedQuote.taxDetails,
        product: rfq.productId?.name ? rfq.productId : null,
        vendor,
    });

    // A single RFQ can only ever produce one Purchase Order (and one stock deduction).
    const existingPo = await PurchaseOrder.findOne({ rfqId: rfq._id }).select('poNumber').session(session).lean();
    if (existingPo) {
        throw new ApiError(409, `A Purchase Order (${existingPo.poNumber}) has already been issued for this RFQ.`);
    }

    // The catalogue product, whether it arrived populated or (Direct RFQ) as an id.
    const productId = rfq.productId?._id || rfq.productId;
    const product = productId
        ? await Product.findById(productId).populate('categoryId', 'name').session(session)
        : null;
    if (product?.adminBlock?.isBlocked) throw new ApiError(409, `${product.name} is no longer available for purchase.`);

    const order = await createRfqOrder({
        rfq, quote: selectedQuote, pricing: { subtotal, tax, total }, company, product,
        vendor: isPlatformQuote ? null : vendor, approver: req.user.id, companyPoId, session,
    });

    // Order Confirmation record kept alongside the order
    const poNumber = generatePoId();
    const [po] = await PurchaseOrder.create([{
        poNumber,
        rfqId: rfq._id,
        orderId: order._id,
        orderNumber: order.orderId,
        companyId,
        companyDetails: {
            name: company.companyName,
            email: company.businessEmail,
            phone: company.businessPhone,
            address: company.companyAddress,
            gstin: company.gstNumber
        },
        sellerType: isPlatformQuote ? 'admin' : 'vendor',
        vendorId: isPlatformQuote ? undefined : vendor._id,
        vendorDetails: isPlatformQuote
            ? {
                storeName: selectedQuote.vendorName,
                name: platformAdmin?.name || selectedQuote.vendorName,
                email: platformAdmin?.email || 'Not available',
                phone: 'Not available'
            }
            : {
                storeName: vendor.storeName || 'Vendor Store',
                name: vendor.name,
                email: vendor.email,
                phone: vendor.phone || '9876543210'
            },
        productId: rfq.productId?._id || undefined,
        productDetails: {
            name: rfq.productId?.name || rfq.customProductName || 'Product',
            qty: rfq.quantity,
            unitPrice: selectedQuote.unitPrice,
            totalPrice: subtotal
        },
        terms: {
            warranty: selectedQuote.warranty || '1 Year Standard',
            // The terms of the quote the company approved; the defaults cover quotes that carry none.
            paymentTerms: 'Full payment online',
            deliveryTerms: selectedQuote.shippingTerms || 'FOB Origin',
            termsConditions: 'All goods must comply with provided specifications.'
        },
        pricing: {
            subtotal,
            tax,
            total
        },
        deliveryInformation: {
            expectedDeliveryDate: rfq.expectedDeliveryDate,
            shippingAddress: company.companyAddress
        },
        status: 'Sent'
    }], { session });

    // The order is placed with one vendor; every other open quote is now declined.
    rfq.quotations.forEach((q) => { if (q !== selectedQuote && q.status !== 'Rejected') q.status = 'Rejected'; });

    // Update RFQ Status
    rfq.status = 'Purchase Order Generated';
    rfq.approvalHistory.push({
        status: 'Purchase Order Generated',
        action: 'Quotation Confirmed & PO Generated',
        updatedBy: req.user.id,
        updaterType: 'b2bAdmin',
        notes: `Selected quotation confirmed by B2B Admin ${adminName}. Order ${order.orderId} placed (${poNumber})${order.companyPo ? ` against company PO ${order.companyPo.poNumber}` : ''}.`
    });

    await rfq.save({ session });

    return { rfq, po, order, vendor, isPlatformQuote };
};

// A Direct RFQ (older employee-to-vendor requests) lives in its own collection, and its detail page shows
// the company admin the same Re-Negotiation and Reject buttons once a price is locked.
const answerDirectRfqPrice = async ({ req, companyId, action, note }) => {
    const drfq = await DirectRFQ.findOne({ _id: req.params.id, companyId });
    if (!drfq) throw new ApiError(404, 'RFQ not found.');
    if (!['Vendor Accepted', 'Pending Admin Approval'].includes(drfq.status)) {
        throw new ApiError(400, 'This RFQ has no locked price awaiting your approval.');
    }
    const [user, company] = await Promise.all([
        User.findById(req.user.id).select('name').lean(),
        B2BCompany.findById(companyId).select('companyName').lean(),
    ]);
    const price = drfq.finalAgreedPrice;
    const rejected = action === 'reject';
    drfq.status = rejected ? 'Rejected' : 'Negotiating';
    if (!rejected) drfq.finalAgreedPrice = undefined;
    drfq.messages.push({
        senderId: req.user.id,
        senderType: 'Employee',
        senderName: user?.name || 'Company Admin',
        senderRole: 'Company Admin',
        senderOrg: company?.companyName,
        message: rejected
            ? `Rejected the price of ₹${price} per unit. Reason: ${note || 'Not given.'}`
            : `Requested re-negotiation of ₹${price} per unit. Reason/Notes: ${note}`,
    });
    await drfq.save();

    const io = getIO();
    io.to(`rfq_${drfq._id}`).emit('new_message', { rfqId: String(drfq._id), message: drfq.messages[drfq.messages.length - 1] });
    io.to(`rfq_${drfq._id}`).emit('status_update', { rfqId: drfq._id, status: drfq.status });

    const title = rejected ? 'Direct RFQ price rejected' : 'Re-negotiation Requested';
    const message = rejected
        ? `The buyer rejected the price on ${drfq.directRfqId}. The RFQ is closed.`
        : `The buyer asked you to revise your price on ${drfq.directRfqId}: ${note}`;
    const data = { rfqId: drfq.directRfqId, id: String(drfq._id) };
    await Promise.all([
        createNotification({ recipientId: drfq.vendorId, recipientType: 'vendor', title, message, type: 'system', data }),
        createNotification({ recipientId: drfq.employeeId, recipientType: 'user', title, message: `The company admin ${rejected ? 'rejected the locked price on' : 'reopened the price on'} ${drfq.directRfqId}.`, type: 'system', data }),
    ]).catch((e) => console.warn('Direct RFQ notification failed:', e.message));
    return drfq;
};

// POST /api/b2b-user/admin/rfq/:id/reject
export const rejectRFQRecommendation = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        const drfq = await answerDirectRfqPrice({ req, companyId, action: 'reject', note: req.body.notes });
        return res.status(200).json(new ApiResponse(200, drfq, 'Quote rejected.'));
    }

    if (!['Awaiting B2B Approval', 'Vendor Selected', 'Approved'].includes(rfq.status)) {
        throw new ApiError(400, 'RFQ must be awaiting B2B approval to reject recommendation.');
    }

    const selectedQuote = rfq.quotations.find(q => q.status === 'Selected');
    if (selectedQuote) {
        selectedQuote.status = 'Submitted';
    }

    rfq.status = 'Vendor Evaluation';
    rfq.approvalHistory.push({
        status: 'Vendor Evaluation',
        action: 'Vendor Recommendation Rejected',
        updatedBy: req.user.id,
        updaterType: 'b2bAdmin',
        notes: req.body.notes || 'B2B Admin rejected the vendor recommendation.'
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    // The Super Admin hears about it only if they are part of this RFQ.
    if (adminInThread(rfq)) await createNotification({
        recipientType: 'admin',
        title: 'Vendor Recommendation Rejected',
        message: `B2B Admin rejected the recommended quote for RFQ ${rfq.rfqId}. Sent back for evaluation.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    });

    if (rfq.targetType === 'vendor') {
        await createNotification({
            recipientId: rfq.sellerId,
            recipientType: 'vendor',
            title: 'Your Quotation Was Rejected',
            message: `The buyer rejected your quotation for RFQ ${rfq.rfqId}. You can send a revised quote. Reason: ${req.body.notes || 'Not given.'}`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'Quotation recommendation rejected and returned to evaluation.'));
});

// POST /api/b2b-user/admin/rfq/:id/request-renegotiation
export const requestRenegotiation = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filterRfq = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filterRfq.createdByEmployeeId = req.user.id;
    }
    const rfq = await RFQ.findOne(filterRfq);

    if (!rfq) {
        const note = String(req.body?.message || '').trim();
        if (!note) throw new ApiError(400, 'Re-negotiation note / message is required.');
        assertTextLength(note);
        const drfq = await answerDirectRfqPrice({ req, companyId, action: 'renegotiate', note });
        return res.status(200).json(new ApiResponse(200, drfq, 'Re-negotiation request submitted successfully.'));
    }

    if (!['Awaiting B2B Approval', 'Vendor Selected', 'Approved'].includes(rfq.status)) {
        throw new ApiError(400, 'RFQ must be awaiting B2B approval to request renegotiation.');
    }

    const { message } = req.body;
    if (!message) {
        throw new ApiError(400, 'Re-negotiation note / message is required.');
    }

    const selectedQuote = rfq.quotations.find(q => q.status === 'Selected');
    if (selectedQuote) {
        selectedQuote.status = 'Submitted';
    }

    rfq.status = 'Vendor Negotiation';
    rfq.approvalHistory.push({
        status: 'Vendor Negotiation',
        action: 'Re-negotiation Requested',
        updatedBy: req.user.id,
        updaterType: 'b2bAdmin',
        notes: message
    });

    // Add discussion message, under the company admin's own name
    const requester = await User.findById(req.user.id).select('name').lean();
    rfq.negotiationMessages.push({
        senderId: req.user.id,
        senderType: 'b2bAdmin',
        senderName: requester?.name || 'Company Admin',
        senderRole: 'Company Admin',
        senderOrg: rfq.companyName,
        message: `Requested re-negotiation. Reason/Notes: ${message}`,
        isInternalNote: false
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    if (adminInThread(rfq)) await createNotification({
        recipientType: 'admin',
        title: 'Re-negotiation Requested by B2B Admin',
        message: `B2B Admin requested re-negotiation for RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    });

    if (rfq.targetType === 'vendor') {
        await createNotification({
            recipientId: rfq.sellerId,
            recipientType: 'vendor',
            title: 'Re-negotiation Requested',
            message: `The buyer asked you to revise your quotation for RFQ ${rfq.rfqId}: ${message}`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'b2b'), 'Re-negotiation request submitted successfully.'));
});

// An employee sees only the POs of their own purchases: their RFQs and their own orders.
const employeePoScope = async (userId) => {
    const [rfqs, orders] = await Promise.all([
        RFQ.find({ createdByEmployeeId: userId }).select('_id'),
        Order.find({ userId }).select('_id'),
    ]);
    return [
        { rfqId: { $in: rfqs.map(r => r._id) } },
        { orderId: { $in: orders.map(o => o._id) } },
    ];
};

// GET /api/b2b-user/admin/purchase-orders
const hideVendorContact = (po) => {
    const obj = po && typeof po.toObject === 'function' ? po.toObject() : po;
    if (obj?.vendorDetails) obj.vendorDetails = { ...obj.vendorDetails, email: undefined, phone: undefined };
    return obj;
};

export const getPurchaseOrders = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    // Backfill Purchase Orders for earlier orders that don't have one yet
    try {
        const companyUsers = await User.find({ 
            $or: [{ companyId }, { _id: req.user.id }] 
        }).select('_id');
        await backfillCompanyPurchaseOrders(companyId, companyUsers.map(u => u._id));
    } catch (err) {
        console.error('Error auto-syncing B2B orders to POs:', err.message);
    }

    const filter = { companyId };
    if (req.user.role === 'b2bEmployee') {
        filter.$or = await employeePoScope(req.user.id);
    }
    const pos = await PurchaseOrder.find(filter)
        .populate('rfqId', 'rfqId')
        .sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, pos.map(hideVendorContact), 'Purchase Orders fetched successfully.'));
});

// GET /api/b2b-user/admin/purchase-orders/:id
export const getPurchaseOrderDetail = asyncHandler(async (req, res) => {
    const companyId = await getCompanyId(req);
    const filter = { _id: req.params.id, companyId };
    if (req.user.role === 'b2bEmployee') {
        filter.$or = await employeePoScope(req.user.id);
    }
    const po = await PurchaseOrder.findOne(filter).populate('rfqId', 'rfqId');

    if (!po) {
        throw new ApiError(404, 'Purchase Order not found.');
    }

    res.status(200).json(new ApiResponse(200, hideVendorContact(po), 'Purchase Order details fetched successfully.'));
});

// PATCH /api/b2b-user/admin/purchase-orders/:id/pay
export const payPurchaseOrder = asyncHandler(async () => {
    // This used to mark an order paid without any money moving.
    throw new ApiError(410, 'Pay from the RFQ payment page.');
});

// POST /api/b2b-user/admin/rfq/upload
export const uploadAttachment = asyncHandler(async (req, res) => {
    if (!req.file?.path) {
        throw new ApiError(400, 'Document file is required.');
    }

    let uploaded = null;
    try {
        // Private storage when the client asks for it; the stored value is a reference and the response carries a short-lived link
        if (wantsPrivateRfqUpload(req)) {
            const stored = await uploadRfqKycFile(req.file.path);
            return res.status(200).json(new ApiResponse(200, { url: stored.url }, 'Attachment uploaded successfully.'));
        }
        uploaded = await uploadLocalFileToCloudinaryAndCleanup(
            req.file.path,
            'rfq/attachments'
        );
        res.status(200).json(
            new ApiResponse(200, { url: uploaded.url }, 'Attachment uploaded successfully.')
        );
    } catch (error) {
        await cleanupLocalFiles([req.file?.path]).catch(() => null);
        throw error;
    }
});
