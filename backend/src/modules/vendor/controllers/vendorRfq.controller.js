import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { uploadRfqKycFile, wantsPrivateRfqUpload, rfqKycValuesFromClient } from '../../../services/kycFiles.service.js';
import RFQ from '../../../models/RFQ.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { createNotification } from '../../../services/notification.service.js';
import {
    uploadLocalFileToCloudinaryAndCleanup,
    cleanupLocalFiles
} from '../../../services/upload.service.js';
import { getIO } from '../../../config/socket.js';
import { assertTextLength } from '../../../utils/chatLimits.js';
import { sendOwnerQuoteForApproval, notifyCompanyOfOwnerQuote } from '../../../services/rfqRouting.service.js';
import User from '../../../models/User.model.js';
import { postThreadMessage, assertConversationOpen, vendorInThread, adminInThread, conversationInfo, withSenderIdentity } from '../../../services/rfqConversation.service.js';
import { filterNegotiationMessages, SPAM_ACTIONS } from '../../../utils/rfqVisibility.js';
import { sendRfqResponseCustomerEmail } from '../../../services/customerNotification.service.js';
import {
    sendRfqVendorResponseReceivedEmail,
    sendRfqMultipleQuotesAvailableEmail
} from '../../../services/sourcingNotification.service.js';

/**
 * Vendor-safe view of a managed RFQ. A vendor must only ever see its own
 * quotation and its own line with PLE admin – never competing vendors' bids,
 * internal notes, or audit entries that quote other vendors' messages.
 * When the RFQ is routed to this vendor (its own product, or raised for it by the
 * Super Admin), the vendor is a participant in the main conversation with the buyer.
 */
const NEGOTIATION_HISTORY_ACTIONS = new Set(['Admin Negotiation Message Sent', 'Vendor Negotiation Message Sent']);

export const toVendorRfqView = (rfqDoc, vendorId) => {
    if (!rfqDoc) return rfqDoc;
    const rfq = typeof rfqDoc.toObject === 'function' ? rfqDoc.toObject() : { ...rfqDoc };
    const me = String(vendorId);

    const myQuotes = (rfq.quotations || []).filter((q) => String(q.vendorId?._id || q.vendorId) === me);
    const myNames = new Set(myQuotes.map((q) => q.vendorName).filter(Boolean));

    rfq.quotations = myQuotes;
    rfq.assignedVendorIds = (rfq.assignedVendorIds || []).filter((v) => String(v?._id || v) === me);
    rfq.negotiationMessages = vendorInThread(rfq, me)
        ? withSenderIdentity(filterNegotiationMessages(rfq.negotiationMessages, 'vendor'), rfq)
        : [];
    rfq.quotations.forEach((q) => { q.messages = withSenderIdentity(q.messages, rfq); });
    rfq.conversation = { ...conversationInfo(rfq), vendorInThread: vendorInThread(rfq, me) };
    // History notes quote vendor names and prices ("Selected quotation from vendor X (Total: ...)"),
    // so a vendor gets notes only for its own entries and for admin messages sent to it. Other entries
    // keep their status and date; entries about other vendors are left out altogether.
    rfq.approvalHistory = (rfq.approvalHistory || []).reduce((visible, h) => {
        const own = String(h.updatedBy) === me;
        // Admin -> vendor messages are logged as `... sent message to vendor <name>: "..."`
        const toMe = h.action === 'Admin Negotiation Message Sent'
            && [...myNames].some((name) => String(h.notes || '').includes(`to vendor ${name}:`));
        if (own || toMe) return [...visible, h];
        if (NEGOTIATION_HISTORY_ACTIONS.has(h.action) || /^(Vendor|Re-negotiation)\b/.test(h.action || '')) return visible;
        const { notes, updatedBy, ...safe } = h;
        return [...visible, safe];
    }, []);
    delete rfq.timeline; // legacy buyer/seller/admin price timeline
    delete rfq.spamFlag; // admin moderation only
    rfq.approvalHistory = rfq.approvalHistory.filter((h) => !SPAM_ACTIONS.has(h.action));
    return rfq;
};

// GET /api/vendor/rfq
export const getVendorRFQs = asyncHandler(async (req, res) => {
    // Find all RFQs where the vendor is assigned
    const rfqs = await RFQ.find({ assignedVendorIds: req.user.id })
        .populate('productId', 'name image price')
        .sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, rfqs.map((r) => toVendorRfqView(r, req.user.id)), 'Vendor RFQs fetched successfully.'));
});

// POST /api/vendor/rfq/:id/quote
export const vendorSendQuote = asyncHandler(async (req, res) => {
    const { unitPrice, totalPrice, deliveryTime, warranty, taxDetails, additionalNotes, attachments, paymentTerms, shippingTerms, validUntil } = req.body;
    
    if (!unitPrice || !totalPrice || !deliveryTime) {
        throw new ApiError(400, 'Unit price, total price, and delivery time are required.');
    }
    if (!(Number(unitPrice) > 0) || !(Number(totalPrice) > 0) || !Number.isFinite(Number(unitPrice)) || !Number.isFinite(Number(totalPrice))) {
        throw new ApiError(400, 'Unit price and total price must be positive numbers.');
    }
    if ([paymentTerms, shippingTerms].some((t) => String(t || '').trim().length > 200)) {
        throw new ApiError(400, 'Payment and shipping terms can be at most 200 characters.');
    }
    if (validUntil && !(new Date(validUntil).getTime() > Date.now())) {
        throw new ApiError(400, 'Quote validity must be a future date.');
    }

    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) {
        throw new ApiError(404, 'Vendor account not found.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, assignedVendorIds: req.user.id });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found or you are not assigned to it.');
    }

    if (['Completed', 'Purchase Order Generated', 'Rejected'].includes(rfq.status)) {
        throw new ApiError(400, 'Cannot quote on a closed or completed RFQ.');
    }
    // Once a quote is chosen, the price the buyer approves must not change underneath them.
    if (['Vendor Selected', 'Awaiting B2B Approval'].includes(rfq.status)) {
        throw new ApiError(409, 'A quote has already been selected for this RFQ. Quotes can no longer be changed.');
    }

    // The total must at least cover unit price x requested quantity (it may add tax/freight on top).
    const minimumTotal = Math.round(Number(unitPrice) * Number(rfq.quantity || 0) * 100) / 100;
    if (Number(totalPrice) + 0.01 < minimumTotal) {
        throw new ApiError(400, `Total price cannot be less than unit price x quantity (₹${minimumTotal.toLocaleString('en-IN')} for ${rfq.quantity} units).`);
    }

    // Check if vendor already has a quotation in the array
    const existingQuoteIndex = rfq.quotations.findIndex(q => String(q.vendorId) === String(req.user.id));

    const quoteData = {
        vendorId: req.user.id,
        vendorName: vendor.storeName || vendor.name || 'Vendor Representative',
        unitPrice,
        totalPrice,
        deliveryTime,
        warranty,
        taxDetails,
        paymentTerms,
        shippingTerms,
        validUntil: validUntil || undefined,
        additionalNotes,
        attachments: rfqKycValuesFromClient(attachments) || [],
        status: 'Submitted'
    };

    if (existingQuoteIndex > -1) {
        rfq.quotations[existingQuoteIndex] = quoteData;
    } else {
        rfq.quotations.push(quoteData);
    }

    // The product owner's quote goes straight to the buyer; invited vendors' quotes go to PLE admin to compare.
    const isOwnerQuote = rfq.targetType === 'vendor' && String(rfq.sellerId) === String(req.user.id);
    if (isOwnerQuote) {
        rfq.quotations.find(q => String(q.vendorId) === String(req.user.id)).status = 'Selected';
        sendOwnerQuoteForApproval(rfq);
    } else if (rfq.status === 'Sent To Vendors') {
        rfq.status = 'Quotations Received';
    }

    rfq.approvalHistory.push({
        status: rfq.status,
        action: existingQuoteIndex > -1 ? 'Vendor Quotation Updated' : 'Vendor Quotation Submitted',
        updatedBy: req.user.id,
        updaterType: 'System', // system/vendor
        notes: `Vendor ${quoteData.vendorName} submitted quotation of Rs. ${totalPrice} (unit rate: Rs. ${unitPrice}).`
    });

    await rfq.save();

    // The Super Admin compares quotes on a brokered RFQ; on an RFQ routed to this vendor they
    // hear about it only if they raised it or the buyer's thread includes them.
    if (!isOwnerQuote || adminInThread(rfq)) await createNotification({
        recipientType: 'admin',
        title: 'New Vendor Quotation Received',
        message: `Vendor ${quoteData.vendorName} submitted a quote for RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    }).catch(() => null);

    if (isOwnerQuote) {
        await notifyCompanyOfOwnerQuote(rfq, quoteData.vendorName).catch(() => null);
    }

    // Customer Notification Item 17: RFQ Response Received / Quote Available
    if (rfq.buyerId) {
        User.findById(rfq.buyerId).select('name email').then(buyer => {
            if (buyer?.email) {
                sendRfqResponseCustomerEmail({
                    customerEmail: buyer.email,
                    customerName: buyer.name,
                    rfq,
                    quotation: {
                        quotePrice: totalPrice,
                        validUntil: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
                    }
                }).catch(err => console.error('[CustomerNotification] RFQ response email error:', err.message));

                // Phase 5 RFQ Vendor Response Notification (Item 215)
                sendRfqVendorResponseReceivedEmail({
                    customer: buyer,
                    rfq,
                    quotation: quoteData
                }).catch(err => console.error('[SourcingNotification] RFQ response email error:', err.message));

                // If multiple quotes are present, notify buyer to compare (Item 216)
                if (rfq.quotations && rfq.quotations.length > 1) {
                    sendRfqMultipleQuotesAvailableEmail({
                        customer: buyer,
                        rfq,
                        quotations: rfq.quotations
                    }).catch(err => console.error('[SourcingNotification] Multiple RFQ quotes email error:', err.message));
                }
            }
        }).catch(() => null);
    }

    res.status(200).json(new ApiResponse(200, toVendorRfqView(rfq, req.user.id), 'Quotation submitted successfully.'));
});

// POST /api/vendor/rfq/:id/reject
export const vendorRejectRFQ = asyncHandler(async (req, res) => {
    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) {
        throw new ApiError(404, 'Vendor account not found.');
    }

    const rfq = await RFQ.findOne({ _id: req.params.id, assignedVendorIds: req.user.id });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found or you are not assigned to it.');
    }

    const isOwner = rfq.targetType === 'vendor' && String(rfq.sellerId) === String(req.user.id);
    if (isOwner && ['Awaiting B2B Approval', 'Completed', 'Purchase Order Generated', 'Rejected'].includes(rfq.status)) {
        throw new ApiError(409, `This RFQ cannot be declined while it is ${rfq.status}.`);
    }
    // Once this vendor's quote is the one chosen for the buyer, it cannot walk away from it; otherwise the
    // buyer would approve a quote that no longer exists.
    const myQuote = rfq.quotations.find(q => String(q.vendorId) === String(req.user.id));
    if (myQuote?.status === 'Selected' || ['Purchase Order Generated', 'Completed', 'Rejected'].includes(rfq.status)) {
        throw new ApiError(409, myQuote?.status === 'Selected'
            ? 'Your quotation has been selected for the buyer, so the RFQ can no longer be declined. Message the Super Admin if something changed.'
            : `This RFQ cannot be declined while it is ${rfq.status}.`);
    }

    // Mark the vendor's quote as Rejected if it exists, or create a rejected quotation entry
    const existingQuoteIndex = rfq.quotations.findIndex(q => String(q.vendorId) === String(req.user.id));
    
    const storeName = vendor.storeName || vendor.name || 'Vendor Representative';

    if (existingQuoteIndex > -1) {
        rfq.quotations[existingQuoteIndex].status = 'Rejected';
    } else {
        rfq.quotations.push({
            vendorId: req.user.id,
            vendorName: storeName,
            unitPrice: 0,
            totalPrice: 0,
            deliveryTime: 'N/A',
            additionalNotes: req.body.notes || 'Vendor declined to participate.',
            status: 'Rejected'
        });
    }

    // Nobody else can quote on an owner-routed RFQ, so the owner declining closes it.
    if (isOwner) rfq.status = 'Rejected';

    rfq.approvalHistory.push({
        status: rfq.status,
        action: 'Vendor Declined RFQ',
        updatedBy: req.user.id,
        updaterType: 'System',
        notes: `Vendor ${storeName} declined to bid on this RFQ. Notes: ${req.body.notes || 'No notes provided.'}`
    });

    await rfq.save();

    if (!isOwner || adminInThread(rfq)) await createNotification({
        recipientType: 'admin',
        title: 'Vendor Declined RFQ',
        message: `Vendor ${storeName} has declined the invitation to quote for RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    });

    const buyerUserId = rfq.createdByAdminId || rfq.createdByEmployeeId;
    if (isOwner && buyerUserId) {
        await createNotification({
            recipientId: buyerUserId,
            recipientType: 'user',
            title: 'RFQ Declined by Seller',
            message: `${storeName} declined RFQ ${rfq.rfqId}.`,
            type: 'system',
            data: { rfqId: rfq.rfqId, id: String(rfq._id) }
        });
    }

    res.status(200).json(new ApiResponse(200, toVendorRfqView(rfq, req.user.id), 'RFQ invitation declined successfully.'));
});

// POST /api/vendor/rfq/upload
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

// POST /api/vendor/rfq/:id/message
export const sendVendorNegotiationMessage = asyncHandler(async (req, res) => {
    const { message } = req.body;
    if (!message) {
        throw new ApiError(400, 'Message text is required.');
    }
    assertTextLength(message);

    const rfq = await RFQ.findOne({ _id: req.params.id, assignedVendorIds: req.user.id });
    if (!rfq) {
        throw new ApiError(404, 'RFQ not found or you are not assigned to it.');
    }

    assertConversationOpen(rfq);

    // RFQ routed to this vendor: talk to the buyer directly (no quote needed first).
    if (vendorInThread(rfq, req.user.id)) {
        const vendor = await Vendor.findById(req.user.id).select('storeName name').lean();
        const storeName = vendor?.storeName || vendor?.name || 'Vendor';
        const saved = await postThreadMessage({
            rfq,
            sender: { id: req.user.id, type: 'Vendor', name: storeName, org: storeName },
            message,
        });
        return res.status(200).json(new ApiResponse(200, saved, 'Message sent to the buyer.'));
    }

    // Find the vendor's quotation in the RFQ
    const quotation = rfq.quotations.find(q => String(q.vendorId) === String(req.user.id));
    if (!quotation) {
        throw new ApiError(400, 'Please submit a quotation first before starting negotiation chat.');
    }

    const newMessage = {
        senderId: req.user.id,
        senderType: 'Vendor',
        senderName: quotation.vendorName || 'Vendor Rep',
        senderRole: 'Vendor',
        senderOrg: quotation.vendorName || 'Vendor',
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
        action: 'Vendor Negotiation Message Sent',
        updatedBy: req.user.id,
        updaterType: 'System',
        notes: `Vendor sent message: "${message.substring(0, 60)}${message.length > 60 ? '...' : ''}"`
    });

    await rfq.save();

    // Notify Super Admin
    await createNotification({
        recipientType: 'admin',
        title: 'New Negotiation Message from Vendor',
        message: `Vendor ${quotation.vendorName} sent a message on RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: { rfqId: rfq.rfqId, id: String(rfq._id) }
    });

    const savedMessage = quotation.messages[quotation.messages.length - 1];

    // Emit socket event for vendor-admin chat
    const io = getIO();
    // Only the admins and this vendor's own private line - never other vendors or the B2B buyer.
    io.to([`rfq_${rfq._id}_admin`, `rfq_${rfq._id}_vendor_${req.user.id}`])
        .emit('new_vendor_message', { rfqId: rfq._id, vendorId: req.user.id, message: savedMessage });
    io.to('admin_room').emit('rfq_conversation_update', { rfqId: String(rfq._id) });

    res.status(200).json(new ApiResponse(200, savedMessage, 'Negotiation message sent successfully.'));
});
