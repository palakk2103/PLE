import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import Notification from '../../../models/Notification.model.js';
import Vendor from '../../../models/Vendor.model.js';
import { getIO } from '../../../config/socket.js';
import { moderateMessage, checkMultiMessageEvasion, validateMonetaryOffer, MODERATION_ACTION } from '../../../services/chatModeration.service.js';
import ChatViolation from '../../../models/ChatViolation.model.js';
import ChatReport from '../../../models/ChatReport.model.js';
import ChatTransactionProposal from '../../../models/ChatTransactionProposal.model.js';
import { decryptMessage } from '../../../utils/chatEncryption.util.js';
import { presentChatSender } from '../../../utils/chatChangeRequest.js';
import { normalizeReportReason } from '../../../utils/chatReport.util.js';
import { assertTextLength } from '../../../utils/chatLimits.js';
import { resolveProductGST } from '../../../utils/gstUtils.js';
import { receiptFields, stampDeliveryOnSend, markDeliveredFor, markSeenFor } from '../../../services/chatReceipts.service.js';
import { notifyAdminOfChatReport, notifyAdminOfChatViolation } from '../../../services/chatModerationAlert.service.js';

const buildThreadSeedFromOrder = (order) => {
    const customerName =
        order?.shippingAddress?.name ||
        order?.guestInfo?.name ||
        'Customer';
    const customerEmail =
        order?.shippingAddress?.email ||
        order?.guestInfo?.email ||
        '';
    const customerPhone =
        order?.shippingAddress?.phone ||
        order?.guestInfo?.phone ||
        '';
    const orderDisplayId = order?.orderId || String(order?._id || '');

    return {
        orderDisplayId,
        customerUserId: order?.userId || null,
        customerName,
        customerEmail,
        customerPhone,
        status: 'active',
    };
};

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


export const getVendorChatThreads = asyncHandler(async (req, res) => {
    const vendorId = req.user.id;

    const recentOrders = await Order.find({
        $or: [
            { 'vendorItems.vendorId': vendorId },
            { 'items.vendorId': vendorId },
        ],
    })
        .sort({ createdAt: -1 })
        .limit(100)
        .select('_id orderId userId guestInfo shippingAddress createdAt')
        .lean();

    // One order-scoped thread per order, created in a single batch (no fake
    // opening message: the thread stays empty until someone actually writes).
    const ops = recentOrders.map((order) => {
        const seed = buildThreadSeedFromOrder(order);
        return {
            updateOne: {
                filter: { vendorId, orderRef: order._id },
                update: {
                    $setOnInsert: {
                        vendorId,
                        orderRef: order._id,
                        lastMessage: '',
                        lastActivity: order?.createdAt || new Date(),
                        unreadCount: 0,
                        status: 'active',
                    },
                    $set: {
                        orderDisplayId: seed.orderDisplayId,
                        customerUserId: seed.customerUserId,
                        customerName: seed.customerName,
                        customerEmail: seed.customerEmail,
                        customerPhone: seed.customerPhone,
                    },
                },
                upsert: true,
            },
        };
    });
    if (ops.length) {
        try {
            await VendorChatThread.bulkWrite(ops, { ordered: false });
        } catch (err) {
            // Duplicate-key races between concurrent loads are harmless here.
            if (err?.code !== 11000 && !err?.writeErrors?.every?.((e) => e.code === 11000)) throw err;
        }
    }

    const threads = await VendorChatThread.find({ vendorId, hiddenForVendor: { $ne: true } }).sort({ lastActivity: -1 }).lean();

    // The seller's app now has everything customers sent: delivered
    await markDeliveredFor(threads, 'vendor');

    // Mask customer contact details in thread listing to prevent off-platform diversion
    const sanitized = threads.map(t => {
        const threadObj = { ...t };
        if (threadObj.lastMessage) {
            threadObj.lastMessage = decryptMessage(threadObj.lastMessage);
        }
        if (threadObj.customerEmail) {
            const parts = String(threadObj.customerEmail).split('@');
            threadObj.customerEmail = (parts[0].slice(0, 2) || '**') + '***@' + (parts[1] || 'customer.com');
        }
        if (threadObj.customerPhone) {
            threadObj.customerPhone = '******' + String(threadObj.customerPhone).slice(-4);
        }
        return threadObj;
    });

    res.status(200).json(new ApiResponse(200, sanitized, 'Chat threads fetched.'));

});

export const getVendorChatMessages = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
        hiddenForVendor: { $ne: true },
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    await markDeliveredFor([thread], 'vendor');
    // Return only real messages. Never fabricate messages on behalf of either party.
    const messages = await VendorChatMessage.find({ threadId: thread._id }).sort({ createdAt: 1 });

    res
        .status(200)
        .json(new ApiResponse(200, messages.map(serializeMessage), 'Chat messages fetched.'));
});

export const sendVendorChatMessage = asyncHandler(async (req, res) => {
    const message = String(req.body?.message || '').trim();
    if (!message) throw new ApiError(400, 'Message is required.');
    assertTextLength(message);

    // 1. Account-level chat restriction check
    const vendor = await Vendor.findById(req.user.id);
    if (vendor?.chatMutedUntil && new Date(vendor.chatMutedUntil) > new Date()) {
        throw new ApiError(403, `Your chat messaging is temporarily restricted until ${new Date(vendor.chatMutedUntil).toLocaleString()}.`);
    }

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    // 2. Thread-level block check
    if (thread.isBlocked) {
        throw new ApiError(403, 'Communication in this chat is currently blocked.');
    }

    // 3. Thread status check
    if (['resolved', 'closed'].includes(thread.status)) {
        throw new ApiError(400, 'This conversation has been closed.');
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
            const isAuthorizedVendor = pr.acceptedVendorId?.toString() === req.user.id;
            const isFulfilling = pr.vendorFulfillmentStatus === 'IN_PROGRESS';
            const isTerminal = ['Vendor Released', 'Expired', 'Cancelled', 'Completed', 'Rejected'].includes(pr.status);
            if (!isAuthorizedVendor || !isFulfilling || isTerminal) {
                thread.status = 'closed';
                await thread.save();
                throw new ApiError(400, 'This sourcing conversation is closed or has been reassigned.');
            }
        }
    }

    // ── Moderation Layer ──────────────────────────────────────
    const moderationResult = moderateMessage(message);

    if (moderationResult.action !== MODERATION_ACTION.ALLOW) {
        // Log the violation (no message content stored for privacy)
        try {
            const violation = await ChatViolation.create({
                threadId:   thread._id,
                senderId:   req.user.id,
                senderType: 'vendor',
                vendorId:   req.user.id,
                category:   moderationResult.category,
                action:     moderationResult.action,
                direction:  'VENDOR_TO_USER',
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
        // FLAG: log but allow through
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
                senderType: 'vendor',
                vendorId:   req.user.id,
                category:   evasionResult.category,
                action:     evasionResult.action,
                direction:  'VENDOR_TO_USER',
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
        senderType: 'vendor',
        senderId: req.user.id,
        message,
    });
    await stampDeliveryOnSend(created, { thread, recipientId: thread.customerUserId });

    thread.lastMessage = message;
    thread.lastActivity = created.createdAt;
    thread.unreadCountCustomer = (thread.unreadCountCustomer || 0) + 1;
    await thread.save();

    // Create in-app notification for the customer (unless they muted this chat)
    if (thread.customerUserId && !thread.customerMuted) {
        try {
            const vendorObj = await Vendor.findById(req.user.id);
            const vendorName = vendorObj?.storeName || vendorObj?.name || 'Store';
            await Notification.create({
                recipientId: thread.customerUserId,
                recipientType: 'user',
                title: `New message from ${vendorName}`,
                message: message.length > 50 ? `${message.substring(0, 50)}...` : message,
                type: 'chat',
                data: {
                    threadId: String(thread._id),
                    vendorId: String(req.user.id),
                },
            });
        } catch (nErr) {
            console.warn('Failed to create in-app notification:', nErr.message);
        }
    }

    // Broadcast the message via Socket.io to the thread room
    try {
        const io = getIO();
        if (io) {
            io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(created));
            // Also notify the customer in their user room
            if (thread.customerUserId && !thread.customerMuted) {
                const vendorObj = await Vendor.findById(req.user.id).select('storeName name');
                io.to(`user_${thread.customerUserId}`).emit('customer_chat_notification', {
                    threadId: thread._id,
                    vendorName: vendorObj?.storeName || vendorObj?.name || 'Store',
                    message,
                });
            }
        }
    } catch (err) {
        console.warn('Socket broadcast failed:', err.message);
    }

    res.status(201).json(new ApiResponse(201, serializeMessage(created), 'Message sent.'));
});

export const markVendorChatRead = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOneAndUpdate(
        { _id: req.params.id, vendorId: req.user.id },
        { unreadCount: 0 },
        { new: true }
    );
    if (!thread) throw new ApiError(404, 'Chat thread not found.');
    const seen = await markSeenFor(thread, 'vendor');

    res.status(200).json(new ApiResponse(200, { unreadCount: 0, seen }, 'Chat marked as read.'));
});

export const updateVendorChatStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    if (!['active', 'resolved', 'closed'].includes(status)) {
        throw new ApiError(400, 'Invalid status.');
    }

    const existing = await VendorChatThread.findOne({ _id: req.params.id, vendorId: req.user.id });
    if (!existing) throw new ApiError(404, 'Chat thread not found.');
    // A seller may not re-open a conversation the customer or PLE support closed.
    if (status === 'active' && existing.closedBy && existing.closedBy !== 'vendor') {
        throw new ApiError(403, 'This conversation was closed by the customer or PLE support and cannot be re-opened by the seller.');
    }
    existing.status = status;
    existing.closedBy = status === 'active' ? null : 'vendor';
    await existing.save();

    res.status(200).json(new ApiResponse(200, existing, 'Chat status updated.'));
});

// @desc    Report a chat message or user
// @route   POST /api/vendor/chat/threads/:id/report
export const reportVendorChatMessage = asyncHandler(async (req, res) => {
    const { messageId, reason, description, details } = req.body;
    if (!reason) throw new ApiError(400, 'Reason is required.');

    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    if (!thread.customerUserId) {
        throw new ApiError(400, 'This chat has no registered customer account to report.');
    }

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
        reporterType: 'vendor',
        reportedUserId: thread.customerUserId,
        reportedUserType: 'customer',
        reason: normalizeReportReason(reason),
        description: description || details || '',
    });

    const vendorDoc = await Vendor.findById(req.user.id).select('storeName name').lean().catch(() => null);
    notifyAdminOfChatReport({
        report,
        thread,
        vendorName: vendorDoc?.storeName || vendorDoc?.name,
        reporterName: vendorDoc?.storeName || vendorDoc?.name || 'Vendor',
    }).catch(() => {});

    res.status(201).json(new ApiResponse(201, report, 'Report submitted successfully.'));
});

// @desc    Block/Unblock chat thread
// @route   POST /api/vendor/chat/threads/:id/block
export const toggleBlockVendorChat = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    if (thread.isBlocked && thread.blockedBy && thread.blockedBy !== 'vendor') {
        throw new ApiError(403, 'This chat was blocked by the customer or by PLE support, so you cannot unblock it.');
    }

    thread.isBlocked = !thread.isBlocked;
    thread.blockedBy = thread.isBlocked ? 'vendor' : null;
    thread.blockReason = thread.isBlocked ? (req.body?.reason || 'Blocked by vendor') : null;
    await thread.save();

    res.status(200).json(new ApiResponse(200, { isBlocked: thread.isBlocked }, thread.isBlocked ? 'Chat blocked.' : 'Chat unblocked.'));
});

// @desc    Mute/Unmute thread notifications
// @route   POST /api/vendor/chat/threads/:id/mute
export const toggleMuteVendorChat = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    thread.vendorMuted = !thread.vendorMuted;
    await thread.save();

    res.status(200).json(new ApiResponse(200, { vendorMuted: thread.vendorMuted }, thread.vendorMuted ? 'Chat muted.' : 'Chat unmuted.'));
});

// Find or create the customer<->vendor chat thread for an accepted ProductRequest (SourceNow).
// `request.userId` may be populated or a plain ObjectId.
export const ensureProductRequestThread = async (request, vendorId) => {
    const { default: ProductRequest } = await import('../../../models/ProductRequest.model.js');
    let customer = request.userId;
    if (customer && !customer.name && !customer.email) {
        const { default: User } = await import('../../../models/User.model.js');
        customer = (await User.findById(request.userId).select('name email phone').lean()) || { _id: request.userId };
    }
    const customerId = customer?._id || request.userId || null;

    let thread = await VendorChatThread.findOne({
        vendorId,
        productRequestRef: request._id,
        hiddenForVendor: { $ne: true }
    });

    if (thread) {
        // Re-open a thread that was auto-closed while the request is actively being fulfilled
        if (thread.status === 'closed' && !thread.isReleased && request.vendorFulfillmentStatus === 'IN_PROGRESS') {
            thread.status = 'active';
            await thread.save();
        }
        if (String(request.chatThreadId || '') !== String(thread._id)) {
            await ProductRequest.updateOne({ _id: request._id }, { $set: { chatThreadId: thread._id } });
        }
        return thread;
    }

    thread = await VendorChatThread.create({
        vendorId,
        orderRef: null,
        orderDisplayId: '',
        productRequestRef: request._id,
        productRequestId: request.requestId,
        customerUserId: customerId,
        customerName: customer?.name || 'Customer',
        customerEmail: customer?.email || '',
        customerPhone: customer?.phone || '',
        lastMessage: `Chat started for product request: ${request.productName}`,
        lastActivity: new Date(),
        status: 'active'
    });

    await ProductRequest.updateOne({ _id: request._id }, { $set: { chatThreadId: thread._id } });

    await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'system',
        senderId: null,
        message: `Chat opened for product request #${request.requestId} — "${request.productName}" (Qty: ${request.quantity}). Please discuss product specifications, pricing, and delivery details here.`
    });

    return thread;
};

// @desc    Create or retrieve a chat thread linked to a ProductRequest (Vendor Window)
// @route   POST /api/vendor/product-requests/:requestId/chat/initiate
// @access  Private (Vendor)
export const initiateProductRequestChat = asyncHandler(async (req, res) => {
    const vendorId = req.user.id || req.user._id;
    const requestId = req.params.id || req.params.requestId;

    const { default: ProductRequest } = await import('../../../models/ProductRequest.model.js');
    const queryConditions = [{ requestId }];
    if (mongoose.isValidObjectId(requestId)) {
        queryConditions.push({ _id: requestId });
    }
    const request = await ProductRequest.findOne({ $or: queryConditions })
        .populate('userId', 'name email phone');

    if (!request) throw new ApiError(404, 'Product request not found.');

    // Only the accepted vendor can initiate chat
    if (String(request.acceptedVendorId) !== String(vendorId)) {
        throw new ApiError(403, 'Only the accepted vendor can initiate the chat for this request.');
    }

    const thread = await ensureProductRequestThread(request, vendorId);
    // SourceNow keeps all contact on PLE (§10): the vendor never receives the buyer's email or phone.
    const { customerEmail, customerPhone, ...vendorView } = typeof thread?.toObject === 'function' ? thread.toObject() : thread;

    res.status(200).json(new ApiResponse(200, vendorView, 'Product request chat thread ready.'));
});

// @desc    Vendor creates or updates an official transaction proposal
// @route   POST /api/vendor/chat/threads/:id/proposal
export const createVendorProposal = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    if (thread.isBlocked) {
        throw new ApiError(403, 'Communication in this chat is currently blocked.');
    }

    if (['resolved', 'closed'].includes(thread.status)) {
        throw new ApiError(400, 'Cannot create proposal in a closed or resolved conversation.');
    }
    if (!thread.customerUserId) {
        throw new ApiError(400, 'This customer has no account, so an offer cannot be sent.');
    }
    // SourceNow chats use the SourceNow Transaction Box (versioned proposals + mutual confirmation, §8/§11).
    if (thread.productRequestRef) {
        throw new ApiError(400, 'This is a SourceNow chat. Send your quotation or final proposal from the SourceNow Transaction Box.');
    }

    const {
        productId,
        productName,
        productImage,
        productVariant,
        quantity = 1,
        unitPrice,
        discount = 0,
        tax = 0,
        deliveryCharge = 0,
        notes = '',
    } = req.body;

    // An offer must be for one of the vendor's own catalogue products, otherwise the buyer
    // could never check it out through the platform (and payment would drift off-platform).
    if (!productId || !mongoose.isValidObjectId(productId)) {
        throw new ApiError(400, 'Please select the product this offer is for.');
    }
    const { default: ProductModel } = await import('../../../models/Product.model.js');
    const ownProduct = await ProductModel.findOne({ _id: productId, vendorId: req.user.id })
        .select('name gstMode gstRate taxRate categoryId variants adminBlock')
        .populate('categoryId', 'gstRate parentId')
        .lean();
    if (!ownProduct) {
        throw new ApiError(400, 'You can only make an offer for one of your own products.');
    }
    if (ownProduct.adminBlock?.isBlocked) {
        throw new ApiError(400, 'This product is blocked by the Admin, so you cannot make an offer for it.');
    }

    const trimmedProductName = String(ownProduct.name || productName || '').trim();
    if (!trimmedProductName) {
        throw new ApiError(400, 'Product name is required.');
    }

    // Security check on proposal text fields to avoid sneaking contact/payment details
    const nameMod = moderateMessage(trimmedProductName);
    if (nameMod.action === MODERATION_ACTION.BLOCK) {
        throw new ApiError(422, 'Product name contains prohibited contact or payment information.');
    }
    if (notes) {
        const notesMod = moderateMessage(String(notes));
        if (notesMod.action === MODERATION_ACTION.BLOCK) {
            throw new ApiError(422, 'Notes contain prohibited contact or payment information.');
        }
    }

    const parsedQty = Math.max(1, parseInt(quantity, 10) || 1);
    const parsedUnitPrice = Number(unitPrice);
    if (discount !== '' && discount !== null && !(Number(discount) >= 0)) {
        throw new ApiError(400, 'Discount must be zero or a positive amount.');
    }
    const parsedDiscount = Number(discount) || 0;
    const parsedDelivery = Math.max(0, Number(deliveryCharge) || 0);

    const priceValidation = validateMonetaryOffer(parsedUnitPrice);
    if (!priceValidation.isValid) {
        throw new ApiError(400, priceValidation.reason || 'Invalid unit price.');
    }

    const agreedAmount = Math.round(parsedQty * parsedUnitPrice * 100) / 100;

    // A discount larger than the goods value would make the taxable value (and the invoice) negative.
    if (parsedDiscount > agreedAmount) {
        throw new ApiError(400, `Discount (₹${parsedDiscount}) cannot be more than the product amount (₹${agreedAmount}).`);
    }

    // GST is worked out from the product's real GST rate, not typed in by hand, so the offer,
    // the order and the invoice always agree. The negotiated price is exclusive of GST.
    const vendorForGst = await Vendor.findById(req.user.id).select('categoryGstRates defaultGstRate defaultGstRateSet').lean();
    const gstRate = resolveProductGST(ownProduct, ownProduct.categoryId, vendorForGst);
    const parsedTax = Math.round((agreedAmount - parsedDiscount) * gstRate) / 100;

    const finalAmount = Math.round((agreedAmount - parsedDiscount + parsedTax + parsedDelivery) * 100) / 100;

    if (finalAmount <= 0) {
        throw new ApiError(400, 'Final payable amount must be greater than zero.');
    }

    const finalVal = validateMonetaryOffer(finalAmount);
    if (!finalVal.isValid) {
        throw new ApiError(400, finalVal.reason || 'Invalid final amount.');
    }

    // Check if there is an active proposal in this thread to supersede
    const existingActive = await ChatTransactionProposal.findOne({
        threadId: thread._id,
        status: { $in: ['pending_customer_confirmation', 'draft'] },
    }).sort({ createdAt: -1 });

    const newVersion = existingActive ? (existingActive.version || 1) + 1 : 1;

    if (existingActive) {
        existingActive.status = 'superseded';
        existingActive.history.push({
            action: 'SUPERSEDED',
            actionBy: req.user.id,
            actionByRole: 'vendor',
            timestamp: new Date(),
            note: `Superseded by version ${newVersion}`,
        });
        await existingActive.save();
    }

    const refCode = `PROP-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

    const newProposal = await ChatTransactionProposal.create({
        proposalReference: refCode,
        threadId: thread._id,
        vendorId: req.user.id,
        customerUserId: thread.customerUserId,
        productId: productId || null,
        productName: trimmedProductName,
        productImage: productImage || '',
        productVariant: String(productVariant || '').trim(),
        quantity: parsedQty,
        unitPrice: parsedUnitPrice,
        agreedAmount,
        discount: parsedDiscount,
        tax: parsedTax,
        gstRate,
        deliveryCharge: parsedDelivery,
        finalAmount,
        status: 'pending_customer_confirmation',
        version: newVersion,
        notes: String(notes || '').trim(),
        history: [
            {
                action: 'PROPOSED',
                actionBy: req.user.id,
                actionByRole: 'vendor',
                timestamp: new Date(),
                note: `Proposed agreed amount of ₹${finalAmount}`,
            },
        ],
    });

    thread.activeProposalId = newProposal._id;
    thread.lastActivity = new Date();
    thread.lastMessage = `[Proposal] Agreed Amount: ₹${finalAmount} for ${trimmedProductName}`;
    // A proposal needs the buyer's attention, so it counts as unread like a normal vendor message
    thread.unreadCountCustomer = (thread.unreadCountCustomer || 0) + 1;
    await thread.save();

    if (!thread.customerMuted) {
        try {
            const vendorObj = await Vendor.findById(req.user.id).select('storeName name');
            await Notification.create({
                recipientId: thread.customerUserId,
                recipientType: 'user',
                title: `New proposal from ${vendorObj?.storeName || vendorObj?.name || 'Store'}`,
                message: `₹${finalAmount} for "${trimmedProductName}". Open the chat to respond.`,
                type: 'chat',
                data: {
                    threadId: String(thread._id),
                    vendorId: String(req.user.id),
                },
            });
        } catch (nErr) {
            console.warn('Failed to create in-app notification:', nErr.message);
        }
    }

    // Create system message in chat
    const systemMsg = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'system',
        senderId: null,
        message: `[Official Proposal] Seller proposed agreed price of ₹${finalAmount} for "${trimmedProductName}" (Qty: ${parsedQty}). Awaiting buyer confirmation.`,
    });

    try {
        const io = getIO();
        if (io) {
            io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(systemMsg));
            io.to(`chat_${thread._id}`).emit('transaction_proposal_updated', newProposal);
            if (thread.customerUserId) {
                const vendorObj = await Vendor.findById(req.user.id).select('storeName name');
                io.to(`user_${thread.customerUserId}`).emit('customer_chat_notification', {
                    threadId: thread._id,
                    vendorName: vendorObj?.storeName || vendorObj?.name || 'Store',
                    message: `New transaction proposal for "${trimmedProductName}" (₹${finalAmount})`,
                });
            }
        }
    } catch (sErr) {
        console.warn('Socket broadcast error:', sErr.message);
    }

    res.status(201).json(new ApiResponse(201, newProposal, 'Transaction proposal created.'));
});

// @desc    Get active proposal for vendor thread
// @route   GET /api/vendor/chat/threads/:id/proposal
export const getVendorProposal = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const proposal = await ChatTransactionProposal.findOne({
        threadId: thread._id,
        status: { $in: ['pending_customer_confirmation', 'accepted', 'rejected'] },
    }).sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, proposal, 'Transaction proposal fetched.'));
});

// @desc    Vendor cancels an active proposal
// @route   PATCH /api/vendor/chat/threads/:id/proposal/:proposalId/cancel
export const cancelVendorProposal = asyncHandler(async (req, res) => {
    const thread = await VendorChatThread.findOne({
        _id: req.params.id,
        vendorId: req.user.id,
    });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');

    const proposal = await ChatTransactionProposal.findOne({
        _id: req.params.proposalId,
        threadId: thread._id,
        vendorId: req.user.id,
    });
    if (!proposal) throw new ApiError(404, 'Proposal not found.');

    if (proposal.status !== 'pending_customer_confirmation') {
        throw new ApiError(400, `Cannot cancel proposal with status: ${proposal.status}.`);
    }

    proposal.status = 'cancelled';
    proposal.history.push({
        action: 'CANCELLED',
        actionBy: req.user.id,
        actionByRole: 'vendor',
        timestamp: new Date(),
        note: 'Cancelled by seller',
    });
    await proposal.save();

    const systemMsg = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'system',
        senderId: null,
        message: `[Proposal Cancelled] Seller cancelled proposal for "${proposal.productName}".`,
    });

    thread.lastActivity = new Date();
    thread.lastMessage = `[Proposal Cancelled] for ${proposal.productName}`;
    await thread.save();

    try {
        const io = getIO();
        if (io) {
            io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(systemMsg));
            io.to(`chat_${thread._id}`).emit('transaction_proposal_updated', proposal);
        }
    } catch (sErr) {
        console.warn('Socket broadcast error:', sErr.message);
    }

    res.status(200).json(new ApiResponse(200, proposal, 'Proposal cancelled.'));
});

