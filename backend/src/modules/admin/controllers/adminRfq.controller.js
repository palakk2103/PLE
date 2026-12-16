import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import { getIO } from '../../../config/socket.js';
import ApiError from '../../../utils/ApiError.js';
import RFQ from '../../../models/RFQ.model.js';
import PurchaseOrder from '../../../models/PurchaseOrder.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { rfqForViewer } from '../../../utils/rfqVisibility.js';
import { assertTextLength, sanitizeAttachments } from '../../../utils/chatLimits.js';
import { OWNER_QUOTABLE_STATUSES, sendOwnerQuoteForApproval, notifyCompanyOfOwnerQuote, setTargetName } from '../../../services/rfqRouting.service.js';
import { postThreadMessage, assertConversationOpen, adminInThread, conversationMode, targetNameOf, participantsOf, initiatorOf, ROLE_LABELS, withSenderIdentity } from '../../../services/rfqConversation.service.js';
import { filterNegotiationMessages } from '../../../utils/rfqVisibility.js';
import { resolveOwnership } from '../../../services/consumerRfq.service.js';
import Admin from '../../../models/Admin.model.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import User from '../../../models/User.model.js';
import Product from '../../../models/Product.model.js';
import ManagedShop from '../../../models/ManagedShop.model.js';
import { CATALOGUE_ONLY_MESSAGE } from '../../../utils/rfqCatalogueOnly.js';

// Consumer RFQs have their own section, and a company's draft has not been sent to anyone yet.
const ADMIN_VISIBLE = { rfqType: { $ne: 'consumer' }, status: { $ne: 'Draft' } };

// Status changes the Super Admin may make by hand. Everything else has its own action
// (assign vendors, select a quote, send for approval, PO generation).
const MANUAL_STATUS_RULES = {
    'Under Review': { from: ['Submitted'], brokeredOnly: true },
    Approved: { from: ['Submitted', 'Under Review'], brokeredOnly: true },
    'Vendor Evaluation': { from: ['Sent To Vendors', 'Quotations Received'], brokeredOnly: true },
    'Vendor Negotiation': { from: ['Quotations Received', 'Vendor Evaluation'], brokeredOnly: true },
    // Moderation: any open RFQ can be rejected (spam, fake buyer, ...), whoever it is routed to.
    Rejected: { from: ['Submitted', 'Under Review', 'Approved', 'Sent To Vendors', 'Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation', 'Vendor Selected', 'Awaiting B2B Approval'] },
};

const adminDisplayName = async (adminId) => {
    const admin = await Admin.findById(adminId).select('name').lean();
    return admin?.name || 'Super Admin';
};

// GET /api/admin/rfq
export const getAdminRFQs = asyncHandler(async (req, res) => {
    // Consumer RFQs have their own admin section (/admin/consumer-rfq); keep them out of Managed Sourcing.
    const rfqs = await RFQ.find(ADMIN_VISIBLE)
        .populate('productId', 'name image price')
        .populate('companyId', 'companyName businessEmail')
        .populate('buyerId', 'name email phone companyName businessAddress gstNumber')
        .populate('assignedVendorIds', 'storeName name email phone')
        .populate('sellerId', 'storeName name email phone')
        .sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, rfqs.map((r) => rfqForViewer(r, 'admin')), 'All RFQs fetched successfully.'));
});

// GET /api/admin/rfq/:id
export const getAdminRFQDetail = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE })
        .populate('productId', 'name image price unit stockQuantity')
        .populate('buyerId', 'name email phone companyName businessAddress gstNumber')
        .populate('assignedVendorIds', 'storeName name email phone')
        .populate('sellerId', 'storeName name email phone')
        .populate('createdByEmployeeId', 'name email')
        .populate('createdByAdminId', 'name email');

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    res.status(200).json(new ApiResponse(200, rfqForViewer(rfq, 'admin'), 'RFQ details fetched successfully.'));
});

// GET /api/admin/rfq/stats
export const getRFQStats = asyncHandler(async (req, res) => {
    const stats = await RFQ.aggregate([
        { $match: ADMIN_VISIBLE },
        {
            $group: {
                _id: '$status',
                count: { $sum: 1 }
            }
        }
    ]);

    const statMap = {
        Total: 0,
        Pending: 0,
        UnderReview: 0,
        Negotiating: 0,
        Approved: 0,
        SentToVendors: 0,
        QuotationReceived: 0,
        QuotationsReceived: 0,
        QuotationReview: 0,
        VendorEvaluation: 0,
        VendorNegotiation: 0,
        VendorSelected: 0,
        AwaitingB2BConfirmation: 0,
        AwaitingB2BApproval: 0,
        PurchaseOrderGenerated: 0,
        Completed: 0,
        Rejected: 0
    };

    let total = 0;
    stats.forEach(s => {
        total += s.count;
        
        // Match string names to keys
        let key = s._id ? s._id.replace(/\s+/g, '') : '';
        if (key === 'UnderSuperAdminReview') key = 'UnderReview';
        if (key === 'NegotiationInProgress') key = 'Negotiating';
        if (key === 'SentToVendors') key = 'SentToVendors';
        if (key === 'QuotationReceived') key = 'QuotationReceived';
        if (key === 'QuotationsReceived') key = 'QuotationsReceived';
        if (key === 'VendorEvaluation') key = 'VendorEvaluation';
        if (key === 'QuotationReview') key = 'QuotationReview';
        if (key === 'VendorNegotiation') key = 'VendorNegotiation';
        if (key === 'VendorSelected') key = 'VendorSelected';
        if (key === 'AwaitingB2BConfirmation') key = 'AwaitingB2BConfirmation';
        if (key === 'AwaitingB2BApproval') key = 'AwaitingB2BApproval';
        if (key === 'PurchaseOrderGenerated') key = 'PurchaseOrderGenerated';
        
        if (statMap[key] !== undefined) {
            statMap[key] = s.count;
        } else if (s._id === 'Pending' || s._id === 'Submitted') {
            statMap.Pending += s.count;
        } else if (s._id === 'Rejected') {
            statMap.Rejected = s.count;
        }
    });
    statMap.Total = total;

    res.status(200).json(new ApiResponse(200, statMap, 'RFQ stats fetched successfully.'));
});

// POST /api/admin/rfq/:id/status
export const updateRFQStatus = asyncHandler(async (req, res) => {
    const { status, notes } = req.body;
    if (!status) {
        throw new ApiError(400, 'Status is required.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    const rule = MANUAL_STATUS_RULES[status];
    if (!rule) {
        throw new ApiError(400, `The status cannot be set to "${status}" by hand.`);
    }
    if (rule.brokeredOnly && conversationMode(rfq) !== 'brokered') {
        throw new ApiError(400, `This RFQ goes straight to ${targetNameOf(rfq)}, so it has no Super Admin review step.`);
    }
    if (!rule.from.includes(rfq.status)) {
        throw new ApiError(409, `An RFQ that is ${rfq.status} cannot be moved to ${status}.`);
    }

    rfq.status = status;
    rfq.approvalHistory.push({
        status,
        action: `Super Admin status update to ${status}`,
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: notes || `RFQ status transitioned to ${status}.`
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    // Notify B2B Admin / Employee
    const targetUserId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (targetUserId) {
        await createNotification({
            recipientId: targetUserId,
            recipientType: 'user',
            title: `RFQ Status Update: ${status}`,
            message: `Your RFQ ${rfq.rfqId} status has been updated to: ${status}.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }
    if (status === 'Rejected') {
        for (const vendorId of rfq.assignedVendorIds || []) {
            await createNotification({
                recipientId: vendorId, recipientType: 'vendor',
                title: 'RFQ closed by PLE',
                message: `RFQ ${rfq.rfqId} was closed by the PLE Super Admin. ${notes ? `Reason: ${notes}` : ''}`.trim(),
                type: 'system', data: { rfqId: rfq.rfqId, id: String(rfq._id) }
            });
        }
    }

    res.status(200).json(new ApiResponse(200, rfq, `RFQ status updated to ${status} successfully.`));
});

// POST /api/admin/rfq/:id/quote
// PLE's own quotation, only for an RFQ on a PLE-owned product.
export const sendAdminQuote = asyncHandler(async (req, res) => {
    const { unitPrice, totalPrice, deliveryTime, warranty, taxDetails, additionalNotes, paymentTerms, shippingTerms } = req.body;
    if ([paymentTerms, shippingTerms].some((t) => String(t || '').trim().length > 200)) {
        throw new ApiError(400, 'Payment and shipping terms can be at most 200 characters.');
    }
    if (!unitPrice || !totalPrice || !String(deliveryTime || '').trim()) {
        throw new ApiError(400, 'Unit price, total price, and delivery time are required.');
    }
    if (!(Number(unitPrice) > 0) || !(Number(totalPrice) > 0) || !Number.isFinite(Number(unitPrice)) || !Number.isFinite(Number(totalPrice))) {
        throw new ApiError(400, 'Unit price and total price must be positive numbers.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }
    if (rfq.targetType !== 'admin') {
        throw new ApiError(403, 'You can only quote on an RFQ for a PLE product.');
    }
    if (!OWNER_QUOTABLE_STATUSES.includes(rfq.status)) {
        throw new ApiError(409, `A quotation cannot be sent while the RFQ is ${rfq.status}.`);
    }

    const minimumTotal = Math.round(Number(unitPrice) * Number(rfq.quantity || 0) * 100) / 100;
    if (Number(totalPrice) + 0.01 < minimumTotal) {
        throw new ApiError(400, `Total price cannot be less than unit price x quantity (₹${minimumTotal.toLocaleString('en-IN')} for ${rfq.quantity} units).`);
    }

    const quoteData = {
        isPlatform: true,
        quotedByAdminId: req.user.id,
        vendorName: 'PLE (Admin)',
        unitPrice: Number(unitPrice),
        totalPrice: Number(totalPrice),
        deliveryTime: String(deliveryTime).trim(),
        warranty,
        taxDetails,
        paymentTerms,
        shippingTerms,
        additionalNotes,
        status: 'Selected'
    };
    const existingIndex = rfq.quotations.findIndex(q => q.isPlatform);
    if (existingIndex > -1) {
        rfq.quotations[existingIndex] = quoteData;
    } else {
        rfq.quotations.push(quoteData);
    }

    sendOwnerQuoteForApproval(rfq);
    rfq.approvalHistory.push({
        status: rfq.status,
        action: existingIndex > -1 ? 'PLE Quotation Updated' : 'PLE Quotation Submitted',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: `PLE quoted Rs. ${quoteData.totalPrice} (unit rate: Rs. ${quoteData.unitPrice}).`
    });

    await rfq.save();

    getIO().to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });
    await notifyCompanyOfOwnerQuote(rfq, quoteData.vendorName);

    res.status(200).json(new ApiResponse(200, rfq, 'Quotation sent for B2B Admin approval.'));
});

// POST /api/admin/rfq/:id/assign-vendors
export const assignVendors = asyncHandler(async (req, res) => {
    const { vendorIds } = req.body;
    if (!vendorIds || !Array.isArray(vendorIds) || vendorIds.length === 0) {
        throw new ApiError(400, 'Array of vendorIds is required.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (rfq.targetType) {
        throw new ApiError(400, 'This RFQ is for a catalogue product, so it goes only to the product owner. Vendors can be invited for custom items only.');
    }
    if (['Completed', 'Purchase Order Generated', 'Rejected'].includes(rfq.status)) {
        throw new ApiError(400, `Vendors cannot be assigned to an RFQ that is ${rfq.status}.`);
    }

    // Only real, approved vendors can be invited.
    const requestedIds = [...new Set(vendorIds.map(String))];
    if (requestedIds.some((vid) => !mongoose.isValidObjectId(vid))) {
        throw new ApiError(400, 'One or more vendor IDs are invalid.');
    }
    const approved = await Vendor.find({ _id: { $in: requestedIds }, status: 'approved' }).select('_id').lean();
    if (approved.length !== requestedIds.length) {
        throw new ApiError(400, 'Only approved vendors can be invited. Please refresh the vendor list and try again.');
    }

    // Vendors who already sent a quote keep access, so their quote never becomes orphaned.
    const quotedIds = (rfq.quotations || []).map((q) => String(q.vendorId));
    const previouslyAssigned = (rfq.assignedVendorIds || []).map(String);
    const newlyInvited = requestedIds.filter((vid) => !previouslyAssigned.includes(vid));
    rfq.assignedVendorIds = [...new Set([...requestedIds, ...quotedIds])];
    // Re-inviting more vendors after quotes arrived must not move the RFQ backwards.
    if (!['Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation', 'Vendor Selected', 'Awaiting B2B Approval'].includes(rfq.status)) {
        rfq.status = 'Sent To Vendors';
    }
    rfq.approvalHistory.push({
        status: 'Sent To Vendors',
        action: 'Assigned Vendors & Dispatched',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: `RFQ sent to ${vendorIds.length} vendor(s) for bidding.`
    });

    await rfq.save();

    // Live update is best-effort: the assignment is already saved, so a socket problem must not turn it into an error.
    try {
        getIO().to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });
    } catch (socketErr) {
        console.warn('RFQ status socket update failed:', socketErr.message);
    }

    // Notify only vendors who were not already invited
    for (const vendorId of newlyInvited) {
        await createNotification({
            recipientId: vendorId,
            recipientType: 'vendor',
            title: 'New RFQ Invitation',
            message: `You have been invited to quote for RFQ ${rfq.rfqId}.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    // Notify B2B Admin
    const targetUserId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (targetUserId) {
        await createNotification({
            recipientId: targetUserId,
            recipientType: 'user',
            title: 'RFQ Sent to Vendors',
            message: `Your RFQ ${rfq.rfqId} has been successfully dispatched to vendors.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, rfq, 'Vendors assigned successfully.'));
});

// POST /api/admin/rfq/:id/select-vendor
export const selectVendorQuote = asyncHandler(async (req, res) => {
    const { vendorId } = req.body;
    if (!vendorId) {
        throw new ApiError(400, 'Vendor ID is required.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    // Comparing vendor quotes is only for brokered (custom item) RFQs; an owner-routed RFQ has one seller.
    if (conversationMode(rfq) !== 'brokered') {
        throw new ApiError(400, `This RFQ goes straight to ${targetNameOf(rfq)}; there are no vendor quotes to choose between.`);
    }
    if (!['Sent To Vendors', 'Quotations Received', 'Vendor Evaluation', 'Vendor Negotiation'].includes(rfq.status)) {
        throw new ApiError(409, `A vendor cannot be selected while the RFQ is ${rfq.status}.`);
    }

    const selectedQuote = rfq.quotations.find(q => String(q.vendorId) === String(vendorId));
    if (!selectedQuote) {
        throw new ApiError(404, 'Quotation for this vendor not found in RFQ.');
    }
    // A vendor that declined has a Rs 0 "Rejected" entry; it is not a quote.
    if (selectedQuote.status === 'Rejected' || !(Number(selectedQuote.totalPrice) > 0)) {
        throw new ApiError(400, `${selectedQuote.vendorName} declined this RFQ, so its entry cannot be selected.`);
    }
    // Only one quote is selected; the others stay open so another can be chosen if the buyer rejects this one.
    rfq.quotations.forEach(q => {
        if (q.status === 'Selected') q.status = 'Submitted';
    });
    selectedQuote.status = 'Selected';

    rfq.status = 'Vendor Selected';
    rfq.approvalHistory.push({
        status: 'Vendor Selected',
        action: 'Vendor Quotation Selected',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: `Selected quotation from vendor ${selectedQuote.vendorName} (Total: Rs. ${selectedQuote.totalPrice}). Recommended vendor selected.`
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    // Notify B2B Admin
    const targetUserId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (targetUserId) {
        await createNotification({
            recipientId: targetUserId,
            recipientType: 'user',
            title: 'RFQ Recommended Vendor Selected',
            message: `Super Admin has selected recommended vendor ${selectedQuote.vendorName} for RFQ ${rfq.rfqId}.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, rfq, 'Vendor quotation selected successfully.'));
});

// POST /api/admin/rfq/:id/submit-b2b-approval
export const submitB2BApproval = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (rfq.status !== 'Vendor Selected') {
        throw new ApiError(400, 'RFQ must be in Vendor Selected status to submit for B2B approval.');
    }

    const selectedQuote = rfq.quotations.find(q => q.status === 'Selected');
    if (!selectedQuote) {
        throw new ApiError(400, 'No selected recommended vendor quotation found in this RFQ.');
    }

    rfq.status = 'Awaiting B2B Approval';
    rfq.approvalHistory.push({
        status: 'Awaiting B2B Approval',
        action: 'Sent for B2B Approval',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: `Vendor ${selectedQuote.vendorName} quotation sent to B2B Admin for final approval.`
    });

    await rfq.save();

    const io = getIO();
    io.to(`rfq_${rfq._id}`).emit('status_update', { rfqId: rfq._id, status: rfq.status });

    // Notify B2B Admin
    const targetUserId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (targetUserId) {
        await createNotification({
            recipientId: targetUserId,
            recipientType: 'user',
            title: 'RFQ Sourcing Recommendation: Awaiting Approval',
            message: `Super Admin has sent the recommended quote from vendor ${selectedQuote.vendorName} for RFQ ${rfq.rfqId} for your approval.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, rfq, 'RFQ successfully submitted for B2B Admin approval.'));
});

// POST /api/admin/rfq/:id/message
export const sendAdminDiscussionMessage = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    const { message, attachments, isInternalNote } = req.body;
    if (!message) {
        throw new ApiError(400, 'Message body is required.');
    }
    assertTextLength(message);
    const safeAttachments = sanitizeAttachments(attachments);

    // An RFQ routed to a vendor is a conversation between the buyer and that vendor. The Super Admin
    // can read it, and can post in it only if they raised the RFQ. Internal notes stay with admins.
    if (!isInternalNote && !adminInThread(rfq)) {
        throw new ApiError(403, `This conversation is between ${rfq.companyName} and ${targetNameOf(rfq)}. The Super Admin can read it but not post in it. Use an internal note instead.`);
    }

    const newMessage = await postThreadMessage({
        rfq,
        sender: {
            id: req.user.id,
            type: 'SuperAdmin',
            name: await adminDisplayName(req.user.id),
            org: conversationMode(rfq) === 'ple' ? `PLE · ${targetNameOf(rfq)}` : 'PLE',
        },
        message,
        attachments: safeAttachments,
        isInternalNote,
    });

    res.status(200).json(new ApiResponse(200, newMessage, 'Message sent successfully.'));
});

// POST /api/admin/rfq/:id/vendor/:vendorId/message
export const sendAdminToVendorMessage = asyncHandler(async (req, res) => {
    const { message } = req.body;
    if (!message) {
        throw new ApiError(400, 'Message text is required.');
    }
    assertTextLength(message);

    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    // Private admin <-> vendor lines exist only on brokered RFQs. On an RFQ routed to a vendor the
    // buyer and the vendor talk in the main conversation.
    if (conversationMode(rfq) === 'vendor') {
        throw new ApiError(403, `This RFQ is routed to ${targetNameOf(rfq)}; its conversation is with the buyer. ${adminInThread(rfq) ? 'Post in the main conversation instead.' : 'The Super Admin can read it but not post in it.'}`);
    }

    assertConversationOpen(rfq);
    const quotation = rfq.quotations.find(q => String(q.vendorId) === String(req.params.vendorId));
    if (!quotation) {
        throw new ApiError(404, 'Quotation not found for this vendor.');
    }

    const adminName = await adminDisplayName(req.user.id);
    const newMessage = {
        senderId: req.user.id,
        senderType: 'SuperAdmin',
        senderName: adminName,
        senderRole: 'Super Admin',
        senderOrg: 'PLE',
        message: message,
        createdAt: new Date()
    };

    if (!quotation.messages) {
        quotation.messages = [];
    }
    quotation.messages.push(newMessage);

    // Transition status to Vendor Negotiation if not already there or selected
    if (['Quotations Received', 'Vendor Evaluation'].includes(rfq.status)) {
        rfq.status = 'Vendor Negotiation';
    }

    rfq.approvalHistory.push({
        status: rfq.status,
        action: 'Admin Negotiation Message Sent',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: `Super Admin sent message to vendor ${quotation.vendorName}: "${message.substring(0, 60)}${message.length > 60 ? '...' : ''}"`
    });

    await rfq.save();

    // Notify vendor
    await createNotification({
        recipientId: quotation.vendorId,
        recipientType: 'vendor',
        title: 'New Negotiation Message from Admin',
        message: `${adminName} (Super Admin, PLE) sent you a message on RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    });

    const savedMessage = quotation.messages[quotation.messages.length - 1];

    // Emit socket event for vendor-admin chat
    const io = getIO();
    // Only the admins and THIS vendor's private line - never other vendors or the B2B buyer.
    io.to([`rfq_${rfq._id}_admin`, `rfq_${rfq._id}_vendor_${quotation.vendorId}`])
        .emit('new_admin_message', { rfqId: rfq._id, vendorId: quotation.vendorId, message: savedMessage });

    res.status(200).json(new ApiResponse(200, savedMessage, 'Negotiation message sent successfully.'));
});

// GET /api/admin/purchase-orders
export const getAdminPurchaseOrders = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.rfqId) {
        filter.rfqId = req.query.rfqId;
    }
    const pos = await PurchaseOrder.find(filter)
        .populate('rfqId', 'rfqId')
        .sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, pos, 'All Purchase Orders fetched successfully.'));
});

// GET /api/admin/purchase-orders/:id
export const getAdminPurchaseOrderDetail = asyncHandler(async (req, res) => {
    const po = await PurchaseOrder.findById(req.params.id).populate('rfqId', 'rfqId');
    if (!po) {
        throw new ApiError(404, 'Purchase Order not found.');
    }

    res.status(200).json(new ApiResponse(200, po, 'Purchase Order details fetched successfully.'));
});

const generateAdminRfqId = () => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    return `RFQ-${dateStr}-${Math.floor(1000 + Math.random() * 9000)}`;
};

// POST /api/admin/rfq
// The Super Admin raises an RFQ on a B2B company's behalf for one vendor or one PLE managed shop.
// It is marked as raised by the Super Admin and routed to that vendor/shop; replies come back to the Super Admin.
export const createAdminRFQ = asyncHandler(async (req, res) => {
    const {
        companyId, vendorId, shopId, productId, title, quantity, targetPrice,
        requirementDetails, expectedDeliveryDate, priority, category, message,
    } = req.body || {};

    if (!mongoose.isValidObjectId(companyId)) throw new ApiError(400, 'Choose the buyer company this RFQ is for.');
    if (!!vendorId === !!shopId) throw new ApiError(400, 'Choose exactly one vendor or one shop this RFQ is for.');
    if ((vendorId && !mongoose.isValidObjectId(vendorId)) || (shopId && !mongoose.isValidObjectId(shopId))) {
        throw new ApiError(400, 'The selected vendor or shop is not valid.');
    }
    if (!Number.isInteger(Number(quantity)) || Number(quantity) <= 0) throw new ApiError(400, 'Quantity must be a positive whole number.');
    if (!(Number(targetPrice) > 0) || !Number.isFinite(Number(targetPrice))) throw new ApiError(400, 'Target price must be a positive number.');
    if (productId && !mongoose.isValidObjectId(productId)) throw new ApiError(400, 'Selected product is not valid.');
    if (!productId) throw new ApiError(400, CATALOGUE_ONLY_MESSAGE);
    if (message) assertTextLength(message);

    const company = await B2BCompany.findById(companyId).select('companyName status').lean();
    if (!company) throw new ApiError(404, 'Buyer company not found.');
    if (company.status === 'Inactive') throw new ApiError(400, 'This company is inactive.');
    // The company admin approves the quote, so the RFQ needs one to belong to.
    const companyAdmin = await User.findOne({ companyId, role: 'b2bAdmin' }).select('_id name').lean();
    if (!companyAdmin) throw new ApiError(400, 'This company has no company admin to approve the quotation.');

    let vendor = null;
    let shop = null;
    if (vendorId) {
        vendor = await Vendor.findById(vendorId).select('storeName name status isDeleted').lean();
        if (!vendor || vendor.isDeleted || vendor.status !== 'approved') throw new ApiError(400, 'Only an approved vendor can receive an RFQ.');
    } else {
        shop = await ManagedShop.findById(shopId).select('name status').lean();
        if (!shop || shop.status !== 'active') throw new ApiError(400, 'Only an active shop can receive an RFQ.');
    }

    let product = null;
    if (productId) {
        product = await Product.findById(productId).select('name vendorId shopId listingType adminBlock').lean();
        if (!product) throw new ApiError(404, 'Selected product was not found.');
        if (product.adminBlock?.isBlocked) throw new ApiError(400, 'This product is blocked. Unblock it before raising an RFQ for it.');
        // The product must belong to the vendor/shop the RFQ is for.
        const owner = await resolveOwnership(product);
        const matches = vendor
            ? owner.targetType === 'vendor' && String(owner.sellerId) === String(vendorId)
            : owner.targetType === 'admin' && String(product.shopId || '') === String(shopId);
        if (!matches) throw new ApiError(400, `This product is not sold by ${vendor ? (vendor.storeName || vendor.name) : shop.name}.`);
    }

    const adminName = await adminDisplayName(req.user.id);
    const target = vendor ? (vendor.storeName || vendor.name) : shop.name;
    let rfqId = generateAdminRfqId();
    for (let i = 0; i < 5 && await RFQ.exists({ rfqId }); i++) rfqId = generateAdminRfqId();

    const rfq = new RFQ({
        rfqId,
        title: String(title || '').trim().slice(0, 200) || undefined,
        companyId,
        companyName: company.companyName,
        createdByAdminId: companyAdmin._id,
        initiatedBy: { role: 'SuperAdmin', id: req.user.id, name: adminName },
        productId: product?._id,
        quantity: Number(quantity),
        targetPrice: Number(targetPrice),
        requirementDetails,
        expectedDeliveryDate: expectedDeliveryDate || undefined,
        priority: ['Low', 'Medium', 'High'].includes(priority) ? priority : 'Medium',
        category: category || 'General',
        targetType: vendor ? 'vendor' : 'admin',
        sellerId: vendor ? vendorId : undefined,
        assignedVendorIds: vendor ? [vendorId] : [],
        status: vendor ? 'Sent To Vendors' : 'Submitted',
        quotations: [],
        negotiationMessages: [],
        approvalHistory: [{
            status: vendor ? 'Sent To Vendors' : 'Submitted',
            action: 'RFQ Raised by Super Admin',
            updatedBy: req.user.id,
            updaterType: 'SuperAdmin',
            notes: `${adminName} (Super Admin) raised this RFQ for ${company.companyName}, routed to ${target}.`,
        }],
    });
    await setTargetName(rfq, shopId);
    await rfq.save();

    const data = { rfqId: rfq.rfqId, id: String(rfq._id) };
    const item = product?.name || rfq.customProductName;
    if (vendor) {
        await createNotification({
            recipientId: vendorId, recipientType: 'vendor',
            title: 'New RFQ from PLE Super Admin',
            message: `${adminName} (Super Admin) raised RFQ ${rfq.rfqId} for ${company.companyName}: ${rfq.quantity} x ${item}. Please send your quotation.`,
            type: 'system', data,
        });
    }
    await createNotification({
        recipientId: companyAdmin._id, recipientType: 'user',
        title: 'RFQ raised for your company by PLE',
        message: `${adminName} (Super Admin) raised RFQ ${rfq.rfqId} for you with ${target}: ${rfq.quantity} x ${item}.`,
        type: 'system', data,
    });

    if (String(message || '').trim()) {
        await postThreadMessage({
            rfq,
            sender: { id: req.user.id, type: 'SuperAdmin', name: adminName, org: vendor ? 'PLE' : `PLE · ${target}` },
            message: String(message).trim(),
        });
    }

    res.status(201).json(new ApiResponse(201, rfqForViewer(rfq, 'admin'), `RFQ ${rfq.rfqId} raised for ${company.companyName} and sent to ${target}.`));
});

// GET /api/admin/rfq/conversations?scope=participant|monitor|all&q=
// One list of RFQ conversations: who sent the last message (name, role, organisation), the buyer,
// the vendor/shop and the RFQ reference, so the Super Admin does not have to open each RFQ.
//   participant : conversations the Super Admin takes part in (brokered, PLE-owned, raised by them,
//                 and their private lines with invited vendors)
//   monitor     : buyer <-> vendor conversations the Super Admin can only read
export const getRFQConversations = asyncHandler(async (req, res) => {
    const scope = ['participant', 'monitor', 'all'].includes(req.query.scope) ? req.query.scope : 'participant';
    const q = String(req.query.q || '').trim().toLowerCase().slice(0, 100);

    const rfqs = await RFQ.find({ rfqType: { $ne: 'consumer' }, status: { $ne: 'Draft' } })
        .select('rfqId title customProductName productId companyName targetType sellerId targetName targetShopId initiatedBy createdByAdminId createdByEmployeeId status negotiationMessages quotations.vendorId quotations.vendorName quotations.messages updatedAt createdAt')
        .populate('productId', 'name')
        .populate('sellerId', 'storeName name')
        .populate('createdByEmployeeId', 'name')
        .populate('createdByAdminId', 'name')
        .sort({ updatedAt: -1 })
        .limit(300)
        .lean();

    const lastOf = (messages) => {
        const m = messages[messages.length - 1];
        return m ? { senderName: m.senderName, senderType: m.senderType, senderRole: m.senderRole, senderOrg: m.senderOrg, message: m.message, isInternalNote: !!m.isInternalNote, createdAt: m.createdAt } : null;
    };

    const rows = [];
    for (const rfq of rfqs) {
        const initiator = initiatorOf(rfq);
        const base = {
            id: String(rfq._id),
            rfqId: rfq.rfqId,
            item: rfq.title || rfq.productId?.name || rfq.customProductName || 'RFQ',
            status: rfq.status,
            companyName: rfq.companyName,
            mode: conversationMode(rfq),
            initiatedBy: { role: initiator.role, roleLabel: ROLE_LABELS[initiator.role] || '', name: initiator.name },
        };

        const main = withSenderIdentity(filterNegotiationMessages(rfq.negotiationMessages, 'admin'), rfq);
        const participant = adminInThread(rfq);
        rows.push({
            ...base,
            key: `${rfq._id}:main`,
            kind: 'main',
            counterpart: targetNameOf(rfq) || 'Super Admin (sourcing)',
            adminRole: participant ? 'participant' : 'monitor',
            participants: participantsOf(rfq),
            messageCount: main.length,
            lastMessage: lastOf(main),
            lastActivity: main.length ? main[main.length - 1].createdAt : rfq.updatedAt,
        });

        if (conversationMode(rfq) === 'brokered') {
            for (const quote of rfq.quotations || []) {
                const msgs = withSenderIdentity(quote.messages || [], rfq);
                if (!msgs.length) continue;
                rows.push({
                    ...base,
                    key: `${rfq._id}:vendor:${quote.vendorId}`,
                    kind: 'vendor',
                    vendorId: String(quote.vendorId || ''),
                    counterpart: quote.vendorName,
                    adminRole: 'participant',
                    participants: [{ side: 'admin', role: 'Super Admin', name: 'PLE Super Admin' }, { side: 'vendor', role: 'Vendor', name: quote.vendorName }],
                    messageCount: msgs.length,
                    lastMessage: lastOf(msgs),
                    lastActivity: msgs[msgs.length - 1].createdAt,
                });
            }
        }
    }

    const filtered = rows
        .filter((r) => scope === 'all' || r.adminRole === scope)
        .filter((r) => !q || [r.rfqId, r.item, r.companyName, r.counterpart, r.lastMessage?.senderName].some((v) => String(v || '').toLowerCase().includes(q)))
        .sort((a, b) => new Date(b.lastActivity) - new Date(a.lastActivity));

    const counts = {
        participant: rows.filter((r) => r.adminRole === 'participant').length,
        monitor: rows.filter((r) => r.adminRole === 'monitor').length,
    };
    res.status(200).json(new ApiResponse(200, { conversations: filtered, counts }, 'RFQ conversations fetched.'));
});

// GET /api/admin/rfq/create-options
// Companies, vendors and shops the Super Admin can raise an RFQ for.
export const getAdminRFQCreateOptions = asyncHandler(async (req, res) => {
    const [companies, vendors, shops] = await Promise.all([
        B2BCompany.find({ status: { $ne: 'Inactive' } }).select('companyName').sort({ companyName: 1 }).lean(),
        Vendor.find({ status: 'approved', isDeleted: { $ne: true } }).select('storeName name').sort({ storeName: 1 }).lean(),
        ManagedShop.find({ status: 'active' }).select('name').sort({ name: 1 }).lean(),
    ]);
    res.status(200).json(new ApiResponse(200, { companies, vendors, shops }, 'RFQ options fetched.'));
});

// GET /api/admin/rfq/create-options/products?vendorId=|shopId=
export const getAdminRFQTargetProducts = asyncHandler(async (req, res) => {
    const { vendorId, shopId } = req.query;
    const filter = vendorId && mongoose.isValidObjectId(vendorId)
        ? { vendorId, shopId: null }
        : shopId && mongoose.isValidObjectId(shopId) ? { shopId } : null;
    if (!filter) throw new ApiError(400, 'Choose a vendor or a shop.');
    const products = await Product.find({ ...filter, isActive: { $ne: false }, 'adminBlock.isBlocked': { $ne: true } }).select('name price').sort({ name: 1 }).limit(500).lean();
    res.status(200).json(new ApiResponse(200, products, 'Products fetched.'));
});

// POST /api/admin/rfq/:id/flag   { flagged: boolean, reason?: string }
// Marks an RFQ as spam / suspicious (or clears the mark). Only admins see it.
export const flagRFQ = asyncHandler(async (req, res) => {
    const flagged = req.body?.flagged === true;
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const rfq = await RFQ.findOne({ _id: req.params.id, ...ADMIN_VISIBLE });
    if (!rfq) throw new ApiError(404, 'RFQ not found.');

    rfq.spamFlag = flagged
        ? { flagged: true, reason: reason || 'Flagged by the Super Admin.', by: req.user.id, at: new Date() }
        : { flagged: false };
    rfq.approvalHistory.push({
        status: rfq.status,
        action: flagged ? 'Flagged as Spam' : 'Spam Flag Cleared',
        updatedBy: req.user.id,
        updaterType: 'SuperAdmin',
        notes: flagged ? (reason || 'Flagged by the Super Admin.') : 'Spam flag cleared.',
    });
    await rfq.save();
    res.status(200).json(new ApiResponse(200, { spamFlag: rfq.spamFlag }, flagged ? 'RFQ flagged as spam.' : 'Spam flag cleared.'));
});
