import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import Vendor from '../../../models/Vendor.model.js';
import User from '../../../models/User.model.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';
import { getPLEShopVendor } from '../../admin/controllers/pleShopChat.controller.js';
import { receiptFields, stampDeliveryOnSend, markDeliveredFor, markSeenFor } from '../../../services/chatReceipts.service.js';
import { getIO } from '../../../config/socket.js';
import { moderateMessage, checkMultiMessageEvasion, MODERATION_ACTION } from '../../../services/chatModeration.service.js';
import ChatViolation from '../../../models/ChatViolation.model.js';
import ChatReport from '../../../models/ChatReport.model.js';
import Notification from '../../../models/Notification.model.js';
import { assertTextLength } from '../../../utils/chatLimits.js';
import ChatTransactionProposal from '../../../models/ChatTransactionProposal.model.js';
import { decryptMessage } from '../../../utils/chatEncryption.util.js';
import { presentChatSender } from '../../../utils/chatChangeRequest.js';
import { normalizeReportReason } from '../../../utils/chatReport.util.js';
import { notifyAdminOfChatReport, notifyAdminOfChatViolation } from '../../../services/chatModerationAlert.service.js';

const serializeMessage = (messageDoc) => {
    const { senderType, message, kind } = presentChatSender(messageDoc.senderType, decryptMessage(messageDoc.message));
    return {
        id: messageDoc._id,
        sender: senderType,
        message,
        ...(kind ? { kind } : {}),
        time: messageDoc.createdAt,
        ...receiptFields(messageDoc),
    };
};

export const initiateVendorChat = asyncHandler(async (req, res) => {
    const { vendorId } = req.body;
    if (!vendorId) throw new ApiError(400, 'Vendor ID is required.');

    const vendor = await Vendor.findById(vendorId);
    if (!vendor || vendor.isDeleted || vendor.status !== 'approved') {
        throw new ApiError(404, 'This seller is not available for chat.');
    }

    // The auth token carries no name, so read the buyer from the database; a B2B buyer
    // is shown to the seller with their company, so the seller can tell who is writing.
    const user = await User.findById(req.user.id)
        .select('name email phone companyId')
        .populate('companyId', 'companyName')
        .lean();
    const personName = user?.name || req.user.name || '';
    const companyName = user?.companyId?.companyName || '';
    const customerName =
        (companyName && personName ? `${personName} (${companyName})` : companyName || personName) || 'Customer';

    // Find existing general chat thread for this user and vendor (no orderRef)
    let thread = await VendorChatThread.findOne({
        vendorId,
        customerUserId: req.user.id,
        orderRef: null,
        productRequestRef: null,
        productRef: null,
        isReleased: { $ne: true },
    });

    if (!thread) {
        thread = await VendorChatThread.create({
            vendorId,
            customerUserId: req.user.id,
            customerName,
            customerEmail: user?.email || req.user.email || '',
            customerPhone: user?.phone || req.user.phone || '',
            lastMessage: 'Chat initiated.',
            status: 'active',
        });
    } else if (thread.customerName !== customerName && customerName !== 'Customer') {
        // Threads opened before this fix were all named "Customer"
        thread.customerName = customerName;
        await thread.save();
    }

    res.status(200).json(new ApiResponse(200, thread, 'Chat thread initialized.'));
});

export const getCustomerChatThreads = asyncHandler(async (req, res) => {
    const threads = await VendorChatThread.find({ customerUserId: req.user.id })
        .populate('vendorId', 'name storeName storeLogo isVerified rating')
        .sort({ lastActivity: -1 });

    // The customer's app now has everything the sellers sent: delivered
    await markDeliveredFor(threads, 'customer');

    const decryptedThreads = threads.map((t) => {
        const threadObj = t.toObject ? t.toObject({ getters: true }) : { ...t };
        if (threadObj.lastMessage) {
            threadObj.lastMessage = decryptMessage(threadObj.lastMessage);
        }
        // The customer's own unread counter (the stored `unreadCount` belongs to the vendor side).
        threadObj.unreadCount = threadObj.unreadCountCustomer || 0;
        return threadObj;
    });

    res.status(200).json(new ApiResponse(200, decryptedThreads, 'Chat threads fetched.'));
});


export const getCustomerChatMessages = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    await markDeliveredFor([thread], 'customer');
    const messages = await VendorChatMessage.find({ threadId: thread._id }).sort({ createdAt: 1 });

    res.status(200).json(new ApiResponse(200, messages.map(serializeMessage), 'Chat messages fetched.'));
});

export const sendCustomerChatMessage = asyncHandler(async (req, res) => {
    const message = String(req.body?.message || '').trim();
    if (!message) throw new ApiError(400, 'Message is required.');
    assertTextLength(message);

    // 1. Account-level chat restriction check
    const user = await User.findById(req.user.id);
    if (user?.chatMutedUntil && new Date(user.chatMutedUntil) > new Date()) {
        throw new ApiError(403, `Your chat messaging is temporarily restricted until ${new Date(user.chatMutedUntil).toLocaleString()}.`);
    }

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    // 2. Thread-level block check
    if (thread.isBlocked) {
        throw new ApiError(403, 'Communication in this chat is currently blocked.');
    }

    // 3. Thread status check
    if (thread.isReleased || ['resolved', 'closed'].includes(thread.status)) {
        throw new ApiError(400, thread.isReleased ? 'The vendor has released this product request. This conversation has ended.' : 'This conversation has been closed.');
    }

    // 4. Order lifecycle check
    if (thread.orderRef) {
        const order = await Order.findById(thread.orderRef).select('status paymentStatus');
        if (order && (['delivered', 'completed', 'cancelled', 'returned'].includes(order.status) || order.paymentStatus === 'refunded')) {
            thread.status = 'resolved';
            await thread.save();
            throw new ApiError(400, 'This conversation is closed for this order.');
        }
    }

    // 5. ProductRequest / SourceNow lifecycle check
    if (thread.productRequestRef) {
        const { default: ProductRequest } = await import('../../../models/ProductRequest.model.js');
        const pr = await ProductRequest.findById(thread.productRequestRef).select('acceptedVendorId vendorFulfillmentStatus status');
        if (pr) {
            const isFulfilling = pr.vendorFulfillmentStatus === 'IN_PROGRESS';
            const isTerminal = ['Vendor Released', 'Expired', 'Cancelled', 'Completed', 'Rejected'].includes(pr.status);
            if (!isFulfilling || isTerminal) {
                thread.status = 'closed';
                await thread.save();
                throw new ApiError(400, 'This sourcing conversation is closed or has been reassigned.');
            }
        }
    }

    // ── Moderation Layer ──────────────────────────────────────
    const moderationResult = moderateMessage(message);

    if (moderationResult.action !== MODERATION_ACTION.ALLOW) {
        try {
            const violation = await ChatViolation.create({
                threadId:   thread._id,
                senderId:   req.user.id,
                senderType: 'customer',
                vendorId:   thread.vendorId,
                category:   moderationResult.category,
                action:     moderationResult.action,
                direction:  'USER_TO_VENDOR',
                reason:     moderationResult.reason,
            });
            notifyAdminOfChatViolation({ violation, thread }).catch(() => {});
        } catch (logErr) {
            console.warn('Failed to log chat violation:', logErr.message);
        }

        if (moderationResult.action === MODERATION_ACTION.BLOCK) {
            return res.status(422).json({
                success:  false,
                code:     'MESSAGE_BLOCKED',
                category: moderationResult.category,
                message:  moderationResult.userMessage,
            });
        }
    }

    // ── Multi-Message Evasion Check ───────────────────────────
    const recentMsgs = await VendorChatMessage.find({
        threadId: thread._id,
        senderId: req.user.id,
        // Look back a full day (not 2 minutes): a scammer can send half a number now and the rest later.
        createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) }
    }).sort({ createdAt: -1 }).limit(10); // the 10 NEWEST messages, restored to chronological order below

    const evasionResult = checkMultiMessageEvasion(message, recentMsgs.reverse().map(m => m.message));
    if (evasionResult.action === MODERATION_ACTION.BLOCK) {
        try {
            const violation = await ChatViolation.create({
                threadId:   thread._id,
                senderId:   req.user.id,
                senderType: 'customer',
                vendorId:   thread.vendorId,
                category:   evasionResult.category,
                action:     evasionResult.action,
                direction:  'USER_TO_VENDOR',
                reason:     evasionResult.reason,
            });
            notifyAdminOfChatViolation({ violation, thread }).catch(() => {});
        } catch {}
        return res.status(422).json({
            success:  false,
            code:     'MESSAGE_BLOCKED',
            category: evasionResult.category,
            message:  evasionResult.userMessage,
        });
    }
    // ── End Moderation ────────────────────────────────────────

    const created = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'customer',
        senderId: req.user.id,
        message,
    });
    await stampDeliveryOnSend(created, { thread, recipientId: thread.vendorId });

    thread.lastMessage = message;
    thread.lastActivity = created.createdAt;
    thread.unreadCount += 1;
    await thread.save();

    // Persistent notification for the vendor (unless they muted this chat)
    if (!thread.vendorMuted) {
        try {
            await Notification.create({
                recipientId: thread.vendorId,
                recipientType: 'vendor',
                title: `New message from ${req.user.name || 'a customer'}`,
                message: message.length > 50 ? `${message.substring(0, 50)}...` : message,
                type: 'chat',
                data: { threadId: String(thread._id) },
            });
        } catch (nErr) {
            console.warn('Failed to create vendor chat notification:', nErr.message);
        }
    }

    // Broadcast the message via Socket.io to the thread room
    try {
        const io = getIO();
        if (io) {
            io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(created));
            // Also notify the vendor specifically in their user room
            if (!thread.vendorMuted) {
            io.to(`user_${thread.vendorId}`).emit('vendor_chat_notification', {
                threadId: thread._id,
                customerName: thread.customerName || req.user.name || 'Customer',
                message,
            });
            }
        }
    } catch (err) {
        console.warn('Socket broadcast failed:', err.message);
    }

    res.status(201).json(new ApiResponse(201, serializeMessage(created), 'Message sent.'));
});

export const markCustomerChatRead = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    thread.unreadCountCustomer = 0;
    await thread.save();
    const seen = await markSeenFor(thread, 'customer');

    res.status(200).json(new ApiResponse(200, { unreadCount: 0, seen }, 'Chat marked as read.'));
});

// "Color: Red | Size: M" from { color: 'Red', size: 'M' } (or a plain string). Kept short and plain.
const toVariantLabel = (variant) => {
    if (!variant) return '';
    if (typeof variant === 'string') return variant.trim().slice(0, 200);
    if (typeof variant !== 'object' || Array.isArray(variant)) return '';
    return Object.entries(variant)
        .map(([axis, value]) => [String(axis || '').replace(/[_-]+/g, ' ').trim(), String(value ?? '').trim()])
        .filter(([axis, value]) => axis && value)
        .slice(0, 10)
        .map(([axis, value]) => `${axis.charAt(0).toUpperCase()}${axis.slice(1)}: ${value}`)
        .join(' | ')
        .slice(0, 200);
};

// @desc    "Enquire Now": open (or resume) a live chat with the seller about one product
// @route   POST /api/user/chat/vendor/enquire   { productId }
// One active chat per customer + product; a new one is started once the earlier one was closed.
export const startProductEnquiryChat = asyncHandler(async (req, res) => {
    const productId = String(req.body?.productId || '');
    if (!mongoose.isValidObjectId(productId)) throw new ApiError(400, 'A valid product is required.');
    const variantLabel = toVariantLabel(req.body?.variant);

    const product = await Product.findById(productId).select('name image images vendorId shopId isActive adminBlock.isBlocked').lean();
    if (!product || product.isActive === false || product.adminBlock?.isBlocked) throw new ApiError(404, 'Product not found.');

    // Same rule as checkout: admin-managed shop products are answered by PLE Shop staff.
    const vendor = product.shopId ? await getPLEShopVendor() : await Vendor.findById(product.vendorId);
    if (!vendor || vendor.isDeleted || vendor.status !== 'approved') {
        throw new ApiError(404, 'This seller is not available for chat.');
    }

    const latest = await VendorChatThread.findOne({
        vendorId: vendor._id,
        customerUserId: req.user.id,
        productRef: product._id,
        orderRef: null,
        productRequestRef: null,
    }).sort({ createdAt: -1 });

    if (latest && (latest.isBlocked || latest.closedBy === 'admin')) {
        throw new ApiError(403, latest.isBlocked
            ? 'Chat with this seller is blocked. Unblock it from your chats to enquire again.'
            : 'PLE support closed your earlier enquiry about this product. Please contact support.');
    }

    const isOpen = latest && !latest.isReleased && !['resolved', 'closed'].includes(latest.status);
    if (isOpen) {
        // Same product, different variant: tell the seller which one the customer is asking about now.
        if (variantLabel && variantLabel !== latest.productVariant) {
            latest.productVariant = variantLabel;
            latest.lastMessage = `Now asking about: ${variantLabel}`;
            latest.lastActivity = new Date();
            await latest.save();
            const note = await VendorChatMessage.create({
                threadId: latest._id, senderType: 'system', senderId: null,
                message: `Customer is now asking about variant: ${variantLabel}`,
            });
            try {
                getIO()?.to(`chat_${latest._id}`).emit('new_message', { id: note._id, sender: 'system', message: note.message, time: note.createdAt });
            } catch { /* socket optional */ }
        }
        return res.status(200).json(new ApiResponse(200, { thread: latest, created: false }, 'Enquiry chat resumed.'));
    }

    const user = await User.findById(req.user.id).select('name email phone').lean();
    const productImage = product.image || (Array.isArray(product.images) ? product.images[0] : '') || '';
    const thread = await VendorChatThread.create({
        vendorId: vendor._id,
        customerUserId: req.user.id,
        customerName: user?.name || req.user.name || 'Customer',
        customerEmail: user?.email || req.user.email || '',
        customerPhone: user?.phone || req.user.phone || '',
        productRef: product._id,
        productName: product.name,
        productImage: typeof productImage === 'string' ? productImage : (productImage?.url || ''),
        productVariant: variantLabel,
        lastMessage: `Enquiry about ${product.name}${variantLabel ? ` (${variantLabel})` : ''}`,
        unreadCount: 1, // the seller has something new to open
        status: 'active',
    });
    await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'system',
        senderId: null,
        message: `Enquiry about "${product.name}"${variantLabel ? ` — Variant: ${variantLabel}` : ''}`,
    });

    if (!vendor.isDeleted) {
        try {
            await Notification.create({
                recipientId: vendor._id,
                recipientType: 'vendor',
                title: 'New product enquiry',
                message: `${thread.customerName} wants to know about ${product.name}${variantLabel ? ` (${variantLabel})` : ''}`,
                type: 'chat',
                data: { threadId: String(thread._id), productId: String(product._id) },
            });
            const io = getIO();
            io?.to(`user_${vendor._id}`).emit('vendor_chat_notification', {
                threadId: thread._id,
                customerName: thread.customerName,
                message: `New enquiry about ${product.name}`,
            });
        } catch (err) {
            console.warn('Enquiry notification failed:', err.message);
        }
    }

    res.status(201).json(new ApiResponse(201, { thread, created: true }, 'Enquiry chat started.'));
});

// @desc    Report a chat message or vendor
// @route   POST /api/user/chat/vendor/threads/:id/report
export const reportCustomerChatMessage = asyncHandler(async (req, res) => {
    const { messageId, reason, description, details } = req.body;
    if (!reason) throw new ApiError(400, 'Reason is required.');

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    let messageSnippet = '';
    if (messageId) {
        const msg = await VendorChatMessage.findOne({ _id: messageId, threadId: thread._id });
        if (msg) messageSnippet = msg.message.slice(0, 200);
    }

    const report = await ChatReport.create({
        threadId: thread._id,
        messageId: messageId || null,
        messageSnippet,
        reporterId: req.user.id,
        reporterType: 'customer',
        reportedUserId: thread.vendorId,
        reportedUserType: 'vendor',
        reason: normalizeReportReason(reason),
        description: description || details || '',
    });

    const vendorDoc = await Vendor.findById(thread.vendorId).select('storeName name').lean().catch(() => null);
    notifyAdminOfChatReport({
        report,
        thread,
        vendorName: vendorDoc?.storeName || vendorDoc?.name,
        reporterName: req.user.name || thread.customerName || 'Customer',
    }).catch(() => {});

    res.status(201).json(new ApiResponse(201, report, 'Report submitted successfully.'));
});

// @desc    Block/Unblock chat thread
// @route   POST /api/user/chat/vendor/threads/:id/block
export const toggleBlockCustomerChat = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    if (thread.isBlocked && thread.blockedBy && thread.blockedBy !== 'customer') {
        throw new ApiError(403, 'This chat was blocked by the seller or by PLE support, so you cannot unblock it.');
    }

    thread.isBlocked = !thread.isBlocked;
    thread.blockedBy = thread.isBlocked ? 'customer' : null;
    thread.blockReason = thread.isBlocked ? (req.body?.reason || 'Blocked by customer') : null;
    await thread.save();

    res.status(200).json(new ApiResponse(200, { isBlocked: thread.isBlocked }, thread.isBlocked ? 'Chat blocked.' : 'Chat unblocked.'));
});

// @desc    Customer closes or re-opens a conversation (a seller must not be able to silence a complaint)
// @route   PATCH /api/user/chat/vendor/threads/:id/status
export const updateCustomerChatStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['active', 'closed'].includes(status)) throw new ApiError(400, 'Status must be active or closed.');
    const thread = await VendorChatThread.findOne({ _id: req.params.id, customerUserId: req.user.id });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');
    if (status === 'active' && thread.closedBy === 'admin') {
        throw new ApiError(403, 'This conversation was closed by PLE support.');
    }
    thread.status = status;
    thread.closedBy = status === 'closed' ? 'customer' : null;
    await thread.save();
    res.status(200).json(new ApiResponse(200, { status: thread.status }, status === 'closed' ? 'Conversation closed.' : 'Conversation re-opened.'));
});

// @desc    Mute/Unmute thread notifications
// @route   POST /api/user/chat/vendor/threads/:id/mute
export const toggleMuteCustomerChat = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    thread.customerMuted = !thread.customerMuted;
    await thread.save();

    res.status(200).json(new ApiResponse(200, { customerMuted: thread.customerMuted }, thread.customerMuted ? 'Chat muted.' : 'Chat unmuted.'));
});

// @desc    Get active proposal for customer thread
// @route   GET /api/user/chat/vendor/threads/:id/proposal
export const getCustomerProposal = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const proposal = await ChatTransactionProposal.findOne({
        threadId: thread._id,
        status: { $in: ['pending_customer_confirmation', 'accepted', 'rejected'] }
    }).sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, proposal, 'Transaction proposal fetched.'));
});

// @desc    Customer accepts or rejects transaction proposal
// @route   POST /api/user/chat/vendor/threads/:id/proposal/:proposalId/respond
export const respondCustomerProposal = asyncHandler(async (req, res) => {
    const { action, rejectionReason } = req.body;
    if (!['ACCEPT', 'REJECT'].includes(action)) {
        throw new ApiError(400, 'Invalid response action. Must be ACCEPT or REJECT.');
    }

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    if (thread.isBlocked) {
        throw new ApiError(403, 'Communication is blocked.');
    }

    const proposal = await ChatTransactionProposal.findOne({
        _id: req.params.proposalId,
        threadId: thread._id,
        customerUserId: req.user.id,
    });
    if (!proposal) throw new ApiError(404, 'Proposal not found.');

    if (proposal.status !== 'pending_customer_confirmation') {
        throw new ApiError(400, `Proposal cannot be responded to in status: ${proposal.status}.`);
    }

    if (action === 'ACCEPT') {
        proposal.status = 'accepted';
        proposal.history.push({
            action: 'ACCEPTED',
            actionBy: req.user.id,
            actionByRole: 'customer',
            timestamp: new Date(),
            note: 'Customer agreed to proposed amount.',
        });
        await proposal.save();

        // Create system chat message
        const systemMsg = await VendorChatMessage.create({
            threadId: thread._id,
            senderType: 'system',
            senderId: null,
            message: `[Proposal Confirmed] Buyer agreed to amount of ₹${proposal.finalAmount} for "${proposal.productName}" (Qty: ${proposal.quantity}). Please proceed to official checkout.`,
        });

        thread.lastActivity = new Date();
        thread.lastMessage = `[Proposal Confirmed] Agreed to ₹${proposal.finalAmount}`;
        await thread.save();

        try {
            const io = getIO();
            if (io) {
                io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(systemMsg));
                io.to(`chat_${thread._id}`).emit('transaction_proposal_updated', proposal);
                io.to(`user_${thread.vendorId}`).emit('vendor_chat_notification', {
                    threadId: thread._id,
                    customerName: thread.customerName || req.user.name || 'Customer',
                    message: `Customer accepted proposal for "${proposal.productName}" (₹${proposal.finalAmount})`,
                });
            }
        } catch (sErr) {
            console.warn('Socket broadcast error:', sErr.message);
        }

        return res.status(200).json(new ApiResponse(200, proposal, 'Proposal accepted successfully.'));
    } else {
        proposal.status = 'rejected';
        proposal.rejectionReason = rejectionReason || 'Declined by customer';
        proposal.history.push({
            action: 'REJECTED',
            actionBy: req.user.id,
            actionByRole: 'customer',
            timestamp: new Date(),
            note: proposal.rejectionReason,
        });
        await proposal.save();

        const systemMsg = await VendorChatMessage.create({
            threadId: thread._id,
            senderType: 'system',
            senderId: null,
            message: `[Proposal Declined] Buyer declined proposal for "${proposal.productName}": "${proposal.rejectionReason}".`,
        });

        thread.lastActivity = new Date();
        thread.lastMessage = `[Proposal Declined] ${proposal.rejectionReason}`;
        await thread.save();

        try {
            const io = getIO();
            if (io) {
                io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(systemMsg));
                io.to(`chat_${thread._id}`).emit('transaction_proposal_updated', proposal);
                io.to(`user_${thread.vendorId}`).emit('vendor_chat_notification', {
                    threadId: thread._id,
                    customerName: thread.customerName || req.user.name || 'Customer',
                    message: `Customer declined proposal: ${proposal.rejectionReason}`,
                });
            }
        } catch (sErr) {
            console.warn('Socket broadcast error:', sErr.message);
        }

        return res.status(200).json(new ApiResponse(200, proposal, 'Proposal declined.'));
    }
});

// A proposal keeps the variant as text ("Color: Red | Size: M", or just "M" typed by the seller),
// but placing an order needs an object such as { color: "Red", size: "M" }.
export const toOrderVariant = (label, productVariants) => {
    const text = String(label || '').trim();
    if (!text) return null;

    const norm = (value) => String(value || '').trim().toLowerCase();
    const axes = [
        ...(productVariants?.attributes || []).map((a) => ({ name: a.name, values: a.values || [] })),
        { name: 'size', values: productVariants?.sizes || [] },
        { name: 'color', values: productVariants?.colors || [] },
    ];

    const selection = {};
    for (const part of text.split('|').map((p) => p.trim()).filter(Boolean)) {
        const separator = part.indexOf(':');
        if (separator > 0) {
            selection[norm(part.slice(0, separator)).replace(/\s+/g, '_')] = part.slice(separator + 1).trim();
            continue;
        }
        // No option name given: find which of the product's options has this value
        const axis = axes.find((a) => a.values.some((v) => norm(v) === norm(part)));
        selection[axis ? norm(axis.name).replace(/\s+/g, '_') : 'variant'] = part;
    }
    return selection;
};

// @desc    Prepare official checkout item from accepted proposal
// @route   POST /api/user/chat/vendor/threads/:id/proposal/:proposalId/checkout
export const checkoutCustomerProposal = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        customerUserId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const proposal = await ChatTransactionProposal.findOne({
        _id: req.params.proposalId,
        threadId: thread._id,
        customerUserId: req.user.id,
    });
    if (!proposal) throw new ApiError(404, 'Proposal not found.');

    if (proposal.status === 'converted_to_order') {
        throw new ApiError(409, 'This offer has already been ordered.');
    }
    if (proposal.status !== 'accepted') {
        throw new ApiError(400, 'Only accepted proposals can be converted to checkout.');
    }
    if (!proposal.productId) {
        throw new ApiError(400, 'This offer is not linked to a product. Please ask the seller to send it again.');
    }

    const offeredProduct = await Product.findById(proposal.productId).select('variants').lean();

    // Generate authoritative checkout item payload
    const checkoutPayload = {
        proposalId: proposal._id,
        proposalReference: proposal.proposalReference,
        vendorId: proposal.vendorId,
        productId: proposal.productId || null,
        name: proposal.productName,
        variant: toOrderVariant(proposal.productVariant, offeredProduct?.variants),
        price: proposal.unitPrice,
        quantity: proposal.quantity,
        subtotal: proposal.agreedAmount,
        discount: proposal.discount,
        tax: proposal.tax,
        shipping: proposal.deliveryCharge,
        total: proposal.finalAmount,
    };

    res.status(200).json(new ApiResponse(200, checkoutPayload, 'Checkout payload generated.'));
});
