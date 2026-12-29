import asyncHandler from '../../../utils/asyncHandler.js';
import { assertWithinSpendingLimits } from '../../../services/b2bSpendingLimit.service.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { uploadRfqKycFile, wantsPrivateRfqUpload, rfqKycValueFromClient } from '../../../services/kycFiles.service.js';
import RFQ from '../../../models/RFQ.model.js';
import Product from '../../../models/Product.model.js';
import User from '../../../models/User.model.js';
import Vendor from '../../../models/Vendor.model.js';
import Order from '../../../models/Order.model.js';
import Address from '../../../models/Address.model.js';
import { generateOrderId } from '../../../utils/generateOrderId.js';
import { generateTrackingNumber } from '../../../utils/generateTrackingNumber.js';
import { createNotification } from '../../../services/notification.service.js';
import { sendRfqSubmittedCustomerEmail } from '../../../services/customerNotification.service.js';
import {
    sendRfqSubmittedEmail,
    sendRfqReceivedEmail,
    sendRfqAcceptedEmail,
    sendRfqRejectedEmail
} from '../../../services/sourcingNotification.service.js';
import mongoose from 'mongoose';
import {
    resolveProductGST,
    calculateItemGST,
    gstChargedOnTop,
    resolveSellerState,
    resolveBuyerState,
    determineSupplyType,
    applyGSTSplit,
    summarizeGST,
} from '../../../utils/gstUtils.js';

import {
    uploadLocalFileToCloudinaryAndCleanup,
    cleanupLocalFiles
} from '../../../services/upload.service.js';
import { CATALOGUE_ONLY_MESSAGE } from '../../../utils/rfqCatalogueOnly.js';
import { assertDeliveryDateNotPast } from '../../../utils/deliveryDate.js';

// Generate a random RFQ ID
const generateRfqId = () => {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomDigits = Math.floor(1000 + Math.random() * 9000);
    return `RFQ-${dateStr}-${randomDigits}`;
};

// POST /api/user/rfq/upload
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
            // Browsers cannot show HEIC, so hand back Cloudinary's JPG rendition of it.
            new ApiResponse(200, { url: uploaded.url.replace(/(\/image\/upload\/.+)\.hei[cf]$/i, '$1.jpg') }, 'Attachment uploaded successfully.')
        );
    } catch (error) {
        await cleanupLocalFiles([req.file?.path]).catch(() => null);
        throw error;
    }
});

// POST /api/user/rfq
export const createRFQ = asyncHandler(async (req, res) => {
    const { productId, quantity, targetPrice, requirementDetails, expectedDeliveryDate, attachment } = req.body;

    if (!productId) {
        throw new ApiError(400, CATALOGUE_ONLY_MESSAGE);
    }
    assertDeliveryDateNotPast(expectedDeliveryDate);
    const product = await Product.findById(productId);
    if (!product || product.adminBlock?.isBlocked) {
        throw new ApiError(404, 'Product not found.');
    }
    const sellerId = product.vendorId;
    const productName = product.name;

    const rfq = await RFQ.create({
        rfqId: generateRfqId(),
        buyerId: req.user.id,
        sellerId,
        productId,
        quantity,
        targetPrice,
        requirementDetails,
        expectedDeliveryDate,
        attachment: rfqKycValueFromClient(attachment),
        status: 'Pending',
        timeline: [{
            senderType: 'buyer',
            senderId: req.user.id,
            price: targetPrice,
            quantity,
            notes: requirementDetails || 'Initial RFQ submitted.'
        }]
    });

    // Notify Vendor if assigned
    if (sellerId) {
        await createNotification({
            recipientId: sellerId,
            recipientType: 'vendor',
            title: 'New RFQ Received',
            message: `You have received a new bulk order RFQ for ${productName}.`,
            type: 'system',
            data: {
                rfqId: rfq.rfqId,
                id: String(rfq._id)
            }
        });
    }

    // Customer Notification Item 16: RFQ Submitted confirmation
    // Customer Notification Item 16: RFQ Submitted confirmation
    if (req.user?.email) {
        sendRfqSubmittedCustomerEmail({
            customerEmail: req.user.email,
            customerName: req.user.name,
            rfq: {
                rfqId: rfq.rfqId,
                _id: rfq._id,
                title: productName,
                productName,
                quantity,
                quoteDeadline: expectedDeliveryDate
            }
        }).catch(err => console.error('[CustomerNotification] RFQ submit email error:', err.message));

        // Phase 5 RFQ Notifications (Items 213 & 214)
        sendRfqSubmittedEmail({
            customer: req.user,
            rfq
        }).catch(err => console.error('[SourcingNotification] RFQ submitted email error:', err.message));

        sendRfqReceivedEmail({
            customer: req.user,
            rfq
        }).catch(err => console.error('[SourcingNotification] RFQ received email error:', err.message));
    }

    res.status(201).json(new ApiResponse(201, rfq, 'RFQ submitted successfully.'));
});

// GET /api/user/rfq
export const getBuyerRFQs = asyncHandler(async (req, res) => {
    const rfqs = await RFQ.find({ buyerId: req.user.id, rfqType: { $ne: 'consumer' } })
        .populate('productId', 'name image price')
        .populate('sellerId', 'storeName name')
        .sort({ createdAt: -1 });

    res.status(200).json(new ApiResponse(200, rfqs, 'RFQs fetched successfully.'));
});

// GET /api/user/rfq/:id
export const getRFQDetail = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, buyerId: req.user.id, rfqType: { $ne: 'consumer' } })
        .populate('productId', 'name image price unit stockQuantity')
        .populate('sellerId', 'storeName name')
        .populate('buyerId', 'name companyName email phone');

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    res.status(200).json(new ApiResponse(200, rfq, 'RFQ details fetched successfully.'));
});

// POST /api/user/rfq/:id/counter
export const buyerCounterOffer = asyncHandler(async (req, res) => {
    const { price, quantity, notes } = req.body;
    const rfq = await RFQ.findOne({ _id: req.params.id, buyerId: req.user.id, rfqType: { $ne: 'consumer' } });

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (['Accepted', 'Rejected', 'Converted To Order'].includes(rfq.status)) {
        throw new ApiError(400, 'Cannot counter offer on an completed RFQ.');
    }

    rfq.status = 'Negotiating';
    rfq.timeline.push({
        senderType: 'buyer',
        senderId: req.user.id,
        price,
        quantity,
        notes
    });

    await rfq.save();

    // Notify Seller
    await createNotification({
        recipientId: rfq.sellerId,
        recipientType: 'vendor',
        title: 'New Counter Offer Received',
        message: `Buyer submitted a counter offer of Rs. ${price} for RFQ ${rfq.rfqId}.`,
        type: 'system',
        data: {
            rfqId: rfq.rfqId,
            id: String(rfq._id)
        }
    });

    res.status(200).json(new ApiResponse(200, rfq, 'Counter offer submitted successfully.'));
});

// POST /api/user/rfq/:id/accept
export const buyerAcceptQuote = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, buyerId: req.user.id, rfqType: { $ne: 'consumer' } })
        // Category is needed to resolve the product's GST rate (same rule as checkout).
        .populate({ path: 'productId', populate: { path: 'categoryId', select: 'name gstRate parentId' } })
        .populate('sellerId');

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (rfq.status === 'Converted To Order') {
        throw new ApiError(400, 'This RFQ has already been converted to an order.');
    }

    // Get latest seller quote from timeline
    const latestSellerOffer = [...rfq.timeline]
        .reverse()
        .find(t => t.senderType === 'seller');

    if (!latestSellerOffer) {
        throw new ApiError(400, 'No active quote from seller to accept.');
    }

    const negotiatedPrice = latestSellerOffer.price;
    const negotiatedQty = latestSellerOffer.quantity;

    // Verify stock
    if (rfq.productId.stockQuantity < negotiatedQty) {
        throw new ApiError(400, `Insufficient stock in inventory. Only ${rfq.productId.stockQuantity} units available.`);
    }

    // Get shipping address
    let shippingAddress = await Address.findOne({ userId: req.user.id, isDefault: true }).lean();
    if (!shippingAddress) {
        shippingAddress = {
            name: req.user.name,
            email: req.user.email,
            phone: req.user.phone || '9876543210',
            address: req.user.businessAddress || 'Default Business Address',
            city: req.user.city || 'Mumbai',
            state: req.user.state || 'Maharashtra',
            zipCode: req.user.pincode || '400001',
            country: 'India'
        };
    }

    // GST: the product's configured rate (product -> seller category -> seller default -> category),
    // honouring a tax-inclusive price, exactly like checkout. Only GST charged on top is added.
    const product = rfq.productId;
    const subtotal = parseFloat((negotiatedPrice * negotiatedQty).toFixed(2));
    const gstRate = resolveProductGST(product, product.categoryId, rfq.sellerId);
    const { taxableAmount, gstAmount } = calculateItemGST(negotiatedPrice, negotiatedQty, gstRate, 0, product.taxIncluded);
    const tax = parseFloat(gstAmount.toFixed(2));

    // CGST+SGST (same state) or IGST (different states): seller state vs delivery state.
    const buyerState = resolveBuyerState(shippingAddress);
    const supplyType = determineSupplyType(resolveSellerState(rfq.sellerId), buyerState);
    const orderItem = applyGSTSplit({
        productId: product._id,
        vendorId: rfq.sellerId._id,
        name: product.name,
        image: product.image,
        price: negotiatedPrice,
        quantity: negotiatedQty,
        variant: {},
        gstMode: product.gstMode || 'category',
        gstRate,
        gstAmount: tax,
        taxableAmount,
        taxIncluded: !!product.taxIncluded,
        stockDeducted: 0 // taken when the order is paid
    }, supplyType);
    const total = parseFloat((subtotal + gstChargedOnTop([orderItem])).toFixed(2));
    const taxBreakdown = summarizeGST([orderItem]);

    const session = await mongoose.startSession();
    let order = null;
    try {
        await session.withTransaction(async () => {
            await assertWithinSpendingLimits({ userId: req.user.id, role: req.user.role, amount: total, session });
            order = await Order.create([{
                orderId: generateOrderId(),
                userId: req.user.id,
                items: [orderItem],
                vendorItems: [{
                    vendorId: rfq.sellerId._id,
                    vendorName: rfq.sellerId.storeName || rfq.sellerId.name,
                    items: [orderItem],
                    subtotal,
                    shipping: 0,
                    tax,
                    discount: 0,
                    status: 'pending',
                    supplyType,
                    cgst: taxBreakdown.cgst,
                    sgst: taxBreakdown.sgst,
                    igst: taxBreakdown.igst,
                }],
                shippingAddress,
                paymentMethod: 'card',
                paymentStatus: 'pending',
                awaitingPayment: true,
                status: 'pending',
                subtotal,
                shipping: 0,
                tax,
                taxBreakdown,
                placeOfSupply: buyerState ? { state: buyerState.name, code: buyerState.code } : undefined,
                discount: 0,
                total,
                trackingNumber: generateTrackingNumber(),
                estimatedDelivery: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
                orderType: 'rfq',
                rfqId: rfq._id
            }], { session });
        });
    } finally {
        await session.endSession();
    }

    // Update RFQ Status
    rfq.status = 'Converted To Order';
    rfq.timeline.push({
        senderType: 'buyer',
        senderId: req.user.id,
        price: negotiatedPrice,
        quantity: negotiatedQty,
        notes: `Accepted offer. Generated Order ${order[0].orderId}`
    });
    await rfq.save();

    // Send Notifications
    await createNotification({
        recipientId: req.user.id,
        recipientType: 'user',
        title: 'RFQ Accepted: Payment Pending',
        message: `Pay online for order ${order[0].orderId} (RFQ ${rfq.rfqId}) to send it to the seller.`,
        type: 'system',
        data: {
            rfqId: rfq.rfqId,
            orderId: order[0].orderId
        }
    });

    await createNotification({
        recipientId: rfq.sellerId._id,
        recipientType: 'vendor',
        title: 'RFQ Accepted: Awaiting Payment',
        message: `Buyer accepted your quote for RFQ ${rfq.rfqId}. The order reaches you once the buyer pays.`,
        type: 'system',
        data: {
            rfqId: rfq.rfqId,
            orderId: order[0].orderId
        }
    });

    // Phase 5 RFQ Accepted Notification (Item 218)
    sendRfqAcceptedEmail({
        customer: req.user,
        vendor: rfq.sellerId,
        rfq,
        quotation: {
            vendorName: rfq.sellerId?.storeName || rfq.sellerId?.name,
            totalPrice: total,
            unitPrice: negotiatedPrice,
            deliveryTime: 'Standard'
        }
    }).catch(err => console.error('[SourcingNotification] RFQ accepted email error:', err.message));

    // The seller was fully populated for email use above; never hand its
    // contact, bank or identity fields back to the buyer.
    const rfqOut = typeof rfq.toObject === 'function' ? rfq.toObject() : { ...rfq };
    if (rfqOut.sellerId && typeof rfqOut.sellerId === 'object') {
        const { _id, storeName, name, storeLogo } = rfqOut.sellerId;
        rfqOut.sellerId = { _id, storeName, name, storeLogo };
    }
    res.status(200).json(new ApiResponse(200, { rfq: rfqOut, order: order[0] }, 'Quote accepted. Pay now to send the order to the seller.'));
});

// POST /api/user/rfq/:id/reject
export const buyerRejectQuote = asyncHandler(async (req, res) => {
    const rfq = await RFQ.findOne({ _id: req.params.id, buyerId: req.user.id, rfqType: { $ne: 'consumer' } });

    if (!rfq) {
        throw new ApiError(404, 'RFQ not found.');
    }

    if (['Accepted', 'Rejected', 'Converted To Order'].includes(rfq.status)) {
        throw new ApiError(400, 'Cannot reject completed RFQ.');
    }

    rfq.status = 'Rejected';
    rfq.timeline.push({
        senderType: 'buyer',
        senderId: req.user.id,
        notes: req.body.notes || 'Buyer rejected the quote.'
    });

    await rfq.save();

    // Notify Vendor
    await createNotification({
        recipientId: rfq.sellerId,
        recipientType: 'vendor',
        title: 'RFQ Rejected',
        message: `RFQ ${rfq.rfqId} was rejected by the buyer.`,
        type: 'system',
        data: {
            rfqId: rfq.rfqId,
            id: String(rfq._id)
        }
    });

    // Phase 5 RFQ Rejected Notification (Item 219)
    sendRfqRejectedEmail({
        customer: req.user,
        vendor: rfq.sellerId,
        rfq,
        reason: req.body.notes || 'Buyer rejected the quote.'
    }).catch(err => console.error('[SourcingNotification] RFQ rejected email error:', err.message));

    res.status(200).json(new ApiResponse(200, rfq, 'RFQ rejected successfully.'));
});
