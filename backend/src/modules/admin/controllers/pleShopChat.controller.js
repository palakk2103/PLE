import crypto from 'crypto';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import VendorChatThread from '../../../models/VendorChatThread.model.js';
import VendorChatMessage from '../../../models/VendorChatMessage.model.js';
import Vendor from '../../../models/Vendor.model.js';
import Notification from '../../../models/Notification.model.js';
import { getIO } from '../../../config/socket.js';
import { decryptMessage } from '../../../utils/chatEncryption.util.js';
import { receiptFields, stampDeliveryOnSend, markDeliveredFor, markSeenFor } from '../../../services/chatReceipts.service.js';

const serializeMessage = (messageDoc) => ({
    id: messageDoc._id,
    sender: messageDoc.senderType,
    message: decryptMessage(messageDoc.message),
    time: messageDoc.createdAt,
    ...receiptFields(messageDoc),
});

// The PLE Shop vendor is a system account operated by admins through these
// endpoints; nobody should be able to log into it. It gets an unguessable
// random password that is never stored or returned anywhere.
const randomSystemPassword = () => crypto.randomBytes(32).toString('base64url');

// Older builds created this account with a publicly known password.
const LEAKED_DEFAULT_PASSWORD = 'Password123!';
let pleShopPasswordChecked = false;

const rotateLeakedPLEShopPassword = async (vendorId) => {
    if (pleShopPasswordChecked) return;
    pleShopPasswordChecked = true;
    try {
        const withPassword = await Vendor.findById(vendorId).select('+password');
        if (withPassword && await withPassword.comparePassword(LEAKED_DEFAULT_PASSWORD)) {
            withPassword.password = randomSystemPassword();
            await withPassword.save();
            console.warn('[PLE Shop] Rotated leaked default password on system vendor account.');
        }
    } catch (err) {
        pleShopPasswordChecked = false; // retry on next request
        console.warn('[PLE Shop] Password rotation check failed:', err.message);
    }
};

// Helper to get or create PLE Shop vendor
export const getPLEShopVendor = async () => {
    let vendor = await Vendor.findOne({ storeName: 'PLE Shop' });
    if (!vendor) {
        vendor = await Vendor.create({
            name: 'PLE Shop',
            email: 'admin_pleshop@example.com',
            password: randomSystemPassword(),
            storeName: 'PLE Shop',
            status: 'approved',
            isActive: true,
        });
        pleShopPasswordChecked = true;
    } else {
        await rotateLeakedPLEShopPassword(vendor._id);
    }
    return vendor;
};

// Helper to resolve target vendor (defaults to PLE Shop)
const getTargetVendor = async (req) => {
    const vendorId = req.query.vendorId || req.body.vendorId || req.params.vendorId;
    if (vendorId) {
        const vendor = await Vendor.findById(vendorId);
        if (vendor) return vendor;
    }
    return getPLEShopVendor();
};

export const getPLEShopThreads = asyncHandler(async (req, res) => {
    const activeVendor = await getTargetVendor(req);
    const threads = await VendorChatThread.find({ vendorId: activeVendor._id })
        .sort({ lastActivity: -1 });
    await markDeliveredFor(threads, 'vendor');

    const decryptedThreads = threads.map((t) => {
        const threadObj = t.toObject ? t.toObject({ getters: true }) : { ...t };
        if (threadObj.lastMessage) {
            threadObj.lastMessage = decryptMessage(threadObj.lastMessage);
        }
        return threadObj;
    });

    res.status(200).json(new ApiResponse(200, decryptedThreads, 'PLE Shop chat threads fetched.'));
});


// A thread is only reachable through the shop it belongs to. Looking threads up by id alone let this
// endpoint read and post into ANY vendor's customer chat while impersonating the selected shop.
const findShopThread = async (req, activeVendor) => {
    const thread = await VendorChatThread.findOne({ _id: req.params.id, vendorId: activeVendor._id });
    if (!thread) throw new ApiError(404, 'Chat thread not found.');
    return thread;
};

export const getPLEShopMessages = asyncHandler(async (req, res) => {
    const activeVendor = await getTargetVendor(req);
    const thread = await findShopThread(req, activeVendor);

    await markDeliveredFor([thread], 'vendor');
    const messages = await VendorChatMessage.find({ threadId: thread._id }).sort({ createdAt: 1 });

    res.status(200).json(new ApiResponse(200, messages.map(serializeMessage), 'Chat messages fetched.'));
});

export const sendPLEShopMessage = asyncHandler(async (req, res) => {
    const activeVendor = await getTargetVendor(req);
    const message = String(req.body?.message || '').trim();
    if (!message) throw new ApiError(400, 'Message is required.');

    const thread = await findShopThread(req, activeVendor);

    const senderId = activeVendor._id;

    const created = await VendorChatMessage.create({
        threadId: thread._id,
        senderType: 'vendor',
        senderId: senderId,
        message,
    });
    await stampDeliveryOnSend(created, { thread, recipientId: thread.customerUserId });

    thread.lastMessage = message;
    thread.lastActivity = created.createdAt;
    thread.unreadCountCustomer = (thread.unreadCountCustomer || 0) + 1;
    await thread.save();

    // Create in-app notification for the customer
    if (thread.customerUserId) {
        try {
            await Notification.create({
                recipientId: thread.customerUserId,
                recipientType: 'user',
                title: `New message from ${activeVendor?.storeName || 'Store'}`,
                message: message.length > 50 ? `${message.substring(0, 50)}...` : message,
                type: 'chat',
                data: {
                    threadId: String(thread._id),
                    vendorId: String(thread.vendorId || activeVendor._id),
                },
            });
        } catch (nErr) {
            console.warn('Failed to create in-app notification:', nErr.message);
        }
    }

    // Broadcast message via Socket.io
    try {
        const io = getIO();
        if (io) {
            io.to(`chat_${thread._id}`).emit('new_message', serializeMessage(created));
            // Also notify the customer room
            if (thread.customerUserId) {
                io.to(`user_${thread.customerUserId}`).emit('customer_chat_notification', {
                    threadId: thread._id,
                    lastMessage: message,
                });
            }
        }
    } catch (err) {
        console.warn('Socket broadcast failed:', err.message);
    }

    res.status(201).json(new ApiResponse(201, serializeMessage(created), 'Message sent.'));
});

export const markPLEShopRead = asyncHandler(async (req, res) => {
    const activeVendor = await getTargetVendor(req);
    const thread = await findShopThread(req, activeVendor);

    thread.unreadCount = 0; // admin is acting as this shop, so it is the shop's own unread counter
    await thread.save();
    await markSeenFor(thread, 'vendor');

    res.status(200).json(new ApiResponse(200, thread, 'Chat marked as read.'));
});

// GET /api/admin/ple-shop/my-shops
export const getAdminShops = asyncHandler(async (req, res) => {
    const shops = await Vendor.find({ status: 'approved' }).sort({ storeName: 1 });
    res.status(200).json(new ApiResponse(200, shops, 'Approved vendor shops fetched successfully.'));
});
