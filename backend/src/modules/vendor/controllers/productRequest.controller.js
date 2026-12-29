import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import ProductRequest from '../../../models/ProductRequest.model.js';
import Notification from '../../../models/Notification.model.js';
import {
    sendVendorQuoteSubmittedEmail,
    sendSourceNowQuoteAvailableEmail
} from '../../../services/sourcingNotification.service.js';
import { ensureProductRequestThread } from './chat.controller.js';
import { vendorVisibilityFilter, isAllocatedTo } from '../../../services/sourceNowAllocation.service.js';
import { isFullyPaid } from '../../../services/sourceNowPayment.service.js';
import { STATES, advanceIfIn, setState, currentState, BINDING_STATES, submitProposal, vendorRequestView } from '../../../services/sourceNowTransaction.service.js';

// Ids arrive as strings from the JWT; aggregation-free find() casts them, but $in inside $or needs real ObjectIds to be safe.
const toObjectId = (id) => (id && mongoose.Types.ObjectId.isValid(String(id)) ? new mongoose.Types.ObjectId(String(id)) : null);

// The ids a request can be allocated to for this user (a managed vendor acts for their shop).
const ownIds = (req) => [req.user._id || req.user.id, req.user.role === 'managed_vendor' ? req.user.shopId : null].filter(Boolean);

// @desc    Get product requests visible to the vendor
// @route   GET /api/vendor/product-requests
// @access  Private (Vendor / Managed Vendor)
export const getVendorProductRequests = asyncHandler(async (req, res) => {
    const { type, status, page = 1, limit = 10 } = req.query;

    const isIndependentVendor = req.user.role === 'vendor';
    const isManagedVendor = req.user.role === 'managed_vendor';
    const sellerId = req.user._id || req.user.id;

    let visibilityFilter = {};

    if (isIndependentVendor) {
        // A vendor sees a SourceNow request only after PLE Admin has allocated it to them
        // (general or vendor-specific alike), plus legacy requests they were already working on.
        visibilityFilter = vendorVisibilityFilter([toObjectId(sellerId)]);
    } else if (isManagedVendor) {
        if (!req.user.shopId) {
            // Not linked to a shop yet: nothing to show (an empty list, not an Error 400 page).
            const pageNum = Math.max(1, parseInt(page, 10) || 1);
            const limitNum = Math.max(1, parseInt(limit, 10) || 10);
            return res.status(200).json(new ApiResponse(200, {
                requests: [],
                pagination: { total: 0, page: pageNum, limit: limitNum, pages: 0 },
                notice: 'Your account is not linked to a shop yet. Please contact the admin.'
            }, 'Product requests fetched successfully'));
        }
        visibilityFilter = vendorVisibilityFilter([toObjectId(req.user.shopId), toObjectId(sellerId)]);
    } else {
        throw new ApiError(403, 'Unauthorized access.');
    }

    const filter = { ...visibilityFilter };

    // Apply status filter
    if (status) {
        if (status === 'Pending') {
            filter.status = { $in: ['Submitted', 'Under Review', 'Vendor Sourcing', 'Vendor Window Open', 'Vendor Accepted', 'Negotiation'] };
        } else {
            filter.status = status;
        }
    }

    // Apply type filter (All, General, Direct)
    if (type === 'General') {
        filter.requestType = 'GENERAL';
    } else if (type === 'Direct') {
        filter.requestType = 'SHOP_SPECIFIC';
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const total = await ProductRequest.countDocuments(filter);
    const requests = await ProductRequest.find(filter)
        // Buyer's name only: SourceNow contact stays on PLE (chat is moderated; no phone or email to vendors).
        .populate('userId', 'name')
        .populate({
            path: 'targetEntityId',
            select: 'storeName storeLogo rating address name logo location'
        })
        .populate({
            path: 'acceptedVendorId',
            select: 'name storeName email phone'
        })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum);

    res.status(200).json(
        new ApiResponse(200, {
            requests: requests.map((r) => vendorRequestView(r, ownIds(req))),
            pagination: {
                total,
                page: pageNum,
                limit: limitNum,
                pages: Math.ceil(total / limitNum)
            }
        }, 'Product requests fetched successfully')
    );
});

// @desc    Respond to a product request
// @route   PUT /api/vendor/product-requests/:id/respond
// @access  Private (Vendor / Managed Vendor)
export const respondToProductRequest = asyncHandler(async (req, res) => {
    const { responseType, offeredPrice, deliveryTimeline, message } = req.body;

    if (!responseType || !message) {
        throw new ApiError(400, 'Please provide responseType and message.');
    }

    const request = await ProductRequest.findOne({ requestId: req.params.id });

    if (!request) {
        throw new ApiError(404, 'Product request not found.');
    }

    const isIndependentVendor = req.user.role === 'vendor';
    const isManagedVendor = req.user.role === 'managed_vendor';
    const sellerId = req.user._id || req.user.id;

    // Validate ownership/authorization. Nobody may act before PLE Admin has allocated the request to them.
    const actingId = isManagedVendor ? req.user.shopId : sellerId;
    if (!isAllocatedTo(request, actingId)) {
        throw new ApiError(403, 'This SourceNow request has not been allocated to you by PLE Admin.');
    }
    if (request.requestType === 'SHOP_SPECIFIC') {
        if (request.targetEntityType === 'Vendor') {
            if (!isIndependentVendor || String(request.targetEntityId) !== String(sellerId)) {
                throw new ApiError(403, 'Unauthorized. This request was directed to another seller.');
            }
        } else if (request.targetEntityType === 'ManagedShop') {
            if (!isManagedVendor || String(request.targetEntityId) !== String(req.user.shopId)) {
                throw new ApiError(403, 'Unauthorized. This request was directed to another shop.');
            }
        }
    }

    // Once a vendor has accepted the request it is theirs: the others cannot respond (until it is released).
    if (request.acceptedVendorId && String(request.acceptedVendorId) !== String(sellerId)) {
        throw new ApiError(409, 'This request is currently assigned to another vendor.');
    }

    // 2. Validate current stock of vendor's product before accepting response
    const { default: Product } = await import('../../../models/Product.model.js');
    const vendorProduct = await Product.findOne({
        vendorId: sellerId,
        name: { $regex: new RegExp(request.productName, 'i') },
        isActive: true,
        'adminBlock.isBlocked': { $ne: true }
    });

    let finalResponseType = responseType;
    if (responseType === 'Can Supply') {
        if (!vendorProduct || vendorProduct.stockQuantity <= 0 || vendorProduct.stock === 'out_of_stock') {
            finalResponseType = 'Cannot Supply';
        } else if (vendorProduct.stockQuantity < request.quantity) {
            // Partial stock is acceptable but let's log/inform
        }
    }

    // Add to legacy sellerResponses array for B2B user view
    request.sellerResponses.push({
        sellerId,
        sellerType: isIndependentVendor ? 'Vendor' : 'ManagedVendorUser',
        responseType: finalResponseType,
        offeredPrice: finalResponseType === 'Can Supply' ? Number(offeredPrice) : undefined,
        deliveryTimeline: finalResponseType === 'Can Supply' ? Number(deliveryTimeline) : undefined,
        message: finalResponseType === 'Cannot Supply' ? 'Unavailable / Insufficient stock' : message,
        date: new Date()
    });

    // Update assignment tracking subdocument
    const assignmentIdx = request.assignedVendors.findIndex(v => String(v.vendorId) === String(actingId));
    if (assignmentIdx !== -1) {
        request.assignedVendors[assignmentIdx].status = finalResponseType === 'Can Supply' ? 'RESPONDED' : 'UNAVAILABLE';
        request.assignedVendors[assignmentIdx].offeredPrice = offeredPrice;
        request.assignedVendors[assignmentIdx].availableQuantity = vendorProduct ? vendorProduct.stockQuantity : 0;
        request.assignedVendors[assignmentIdx].deliveryTimeline = deliveryTimeline;
        request.assignedVendors[assignmentIdx].message = message;
        request.assignedVendors[assignmentIdx].respondedAt = new Date();
    }

    const previousStatus = request.status;
    
    // If vendor cannot supply, fallback request status back to Admin Review/Vendor Sourcing
    if (finalResponseType === 'Cannot Supply') {
        request.status = 'Admin Review';
    } else {
        request.status = 'Seller Responded';
    }

    advanceIfIn(request, [STATES.VENDOR_ASSIGNED], STATES.VENDOR_RESPONDED, { by: sellerId, byRole: 'vendor', note: `Response: ${finalResponseType}` });

    // Add to timeline
    request.timeline.push({
        status: request.status,
        comment: message || `Vendor submitted a response: ${finalResponseType}`
    });

    // Add to audit log
    request.auditLog.push({
        action: 'Responded',
        performedBy: sellerId,
        performerType: isIndependentVendor ? 'Vendor' : 'ManagedVendorUser',
        reason: `Vendor responded: ${finalResponseType}. Request status transitioned from ${previousStatus} to ${request.status}.`
    });

    await request.save();

    // Notify Super Admin
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Sourcing Response',
        message: `Vendor ${req.user.name} responded to sourcing request "${request.productName}" with: ${finalResponseType}.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(request, ownIds(req)), 'Response submitted successfully')
    );
});

// @desc    Atomically accept the vendor window (race-condition safe)
// @route   POST /api/vendor/product-requests/:id/accept-window
// @access  Private (Vendor)
export const acceptVendorWindow = asyncHandler(async (req, res) => {
    const isIndependentVendor = req.user.role === 'vendor';
    const sellerId = req.user._id || req.user.id;

    if (!isIndependentVendor) {
        throw new ApiError(403, 'Only independent vendors can accept vendor windows.');
    }

    // Verify vendor is approved
    const { default: Vendor } = await import('../../../models/Vendor.model.js');
    const vendorDoc = await Vendor.findById(sellerId);
    if (!vendorDoc || vendorDoc.status !== 'approved') {
        throw new ApiError(403, 'Only approved vendors can accept vendor windows.');
    }

    if (vendorDoc.isFlagged) {
        throw new ApiError(403, 'Your account is currently FLAGGED due to an unfulfilled product request deadline. You cannot accept new product requests until reviewed and unflagged by Administrator.');
    }

    // Verify product request exists
    const requestCheck = await ProductRequest.findOne({ requestId: req.params.id });
    if (!requestCheck) {
        throw new ApiError(404, 'Product request not found.');
    }

    const now = new Date();
    const fulfillmentExpiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000); // +7 days

    // Only a vendor PLE Admin allocated this request to may accept it (vendor-specific requests
    // are only ever allocated to the selected vendor, see sourceNowAllocation.service.js).
    if (!isAllocatedTo(requestCheck, sellerId)) {
        throw new ApiError(403, 'This SourceNow request has not been allocated to you by PLE Admin.');
    }

    // ATOMIC: Only succeeds if windowStatus is still OPEN/REOPENED, not expired, not yet taken,
    // and the caller is still among the allocated vendors.
    const updated = await ProductRequest.findOneAndUpdate(
        {
            requestId: req.params.id,
            'assignedVendors.vendorId': sellerId,
            windowStatus: { $in: ['OPEN', 'REOPENED'] },
            windowExpiresAt: { $gt: now },
            acceptedVendorId: null
        },
        {
            $set: {
                windowStatus: 'VENDOR_LOCKED',
                acceptedVendorId: sellerId,
                vendorAcceptedAt: now,
                vendorFulfillmentExpiresAt: fulfillmentExpiresAt,
                vendorFulfillmentStatus: 'IN_PROGRESS',
                status: 'Vendor Accepted',
                procurementState: STATES.VENDOR_RESPONDED
            },
            $push: {
                stateHistory: { state: STATES.VENDOR_RESPONDED, at: now, by: sellerId, byRole: 'vendor', note: 'Vendor accepted the request.' },
                timeline: {
                    status: 'Vendor Accepted',
                    date: now,
                    comment: `Vendor ${vendorDoc.storeName || vendorDoc.name} accepted the request. 7-day fulfillment window starts now. Deadline: ${fulfillmentExpiresAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`
                },
                auditLog: {
                    action: 'VENDOR_ACCEPTED',
                    performedBy: sellerId,
                    performerType: 'Vendor',
                    timestamp: now,
                    reason: `Vendor ${vendorDoc.storeName || vendorDoc.name} accepted the open window. Fulfillment deadline: ${fulfillmentExpiresAt.toISOString()}`
                }
            }
        },
        { new: true }
    );

    if (!updated) {
        // Race condition — another vendor got there first, or window expired
        throw new ApiError(409, 'This request has already been accepted by another vendor or the window has expired.');
    }

    // Open the buyer<->vendor chat immediately so the customer can reach the vendor
    try {
        await ensureProductRequestThread(updated, sellerId);
    } catch (chatErr) {
        console.warn('Failed to auto-create sourcing chat thread:', chatErr.message);
    }

    // Notify Admin
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Accepted Product Request',
        message: `Vendor "${vendorDoc.storeName || vendorDoc.name}" has accepted the vendor window for "${updated.productName}". They have a 7-day fulfillment deadline.`,
        data: {
            relatedId: updated._id.toString(),
            onModel: 'ProductRequest',
            requestId: updated.requestId
        }
    });

    // Notify the customer
    await Notification.create({
        recipientId: updated.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Vendor Accepted Your Request',
        message: `Great news! A vendor has accepted your product request for "${updated.productName}" and will work with you on the details.`,
        data: {
            relatedId: updated._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(updated, ownIds(req)), 'Request accepted successfully. You have 7 days to fulfill.')
    );
});

// @desc    Vendor releases the locked request
// @route   POST /api/vendor/product-requests/:id/release
// @access  Private (Vendor)
export const releaseRequest = asyncHandler(async (req, res) => {
    const { reason } = req.body;
    const sellerId = req.user._id || req.user.id;

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found.');
    }

    // Only the vendor who accepted can release
    if (String(request.acceptedVendorId) !== String(sellerId)) {
        throw new ApiError(403, 'You are not the accepted vendor for this request.');
    }

    if (request.vendorFulfillmentStatus !== 'IN_PROGRESS') {
        throw new ApiError(400, 'Request is not in an active fulfillment state.');
    }
    // §11.2: after mutual confirmation a vendor cannot walk away unilaterally.
    if (BINDING_STATES.has(currentState(request)) || currentState(request) === STATES.DISPUTED) {
        throw new ApiError(409, 'This transaction is confirmed and binding. Request a cancellation in the Transaction Box instead of releasing it.');
    }
    // A pending customer confirmation is withdrawn with the release.
    for (const p of request.transactionProposals || []) if (p.status === 'active') p.status = 'withdrawn';
    if (request.transaction?.customerConfirmation?.at) {
        request.transaction.customerConfirmation = undefined;
        request.transaction.proposalVersion = undefined;
    }

    const now = new Date();
    const releaseReason = reason || 'Vendor unable to fulfill the request.';

    // Archive and detach any active chat thread for this vendor on this request
    const { default: VendorChatThread } = await import('../../../models/VendorChatThread.model.js');
    const activeChatThread = await VendorChatThread.findOne({
        vendorId: sellerId,
        productRequestRef: request._id
    });

    let archivedThreadId = null;
    if (activeChatThread) {
        archivedThreadId = activeChatThread._id;
        activeChatThread.status = 'closed';
        activeChatThread.isReleased = true;
        activeChatThread.hiddenForVendor = true;
        activeChatThread.archivedProductRequestRef = request._id;
        activeChatThread.productRequestRef = null; // Unlink to free up unique index for any future re-acceptance
        await activeChatThread.save();
    }

    // Track this vendor in releasedVendors along with archived chat reference
    request.releasedVendors.push({
        vendorId: sellerId,
        releasedAt: now,
        reason: releaseReason,
        chatThreadId: archivedThreadId
    });

    // Release the lock and clear active chat thread reference on the request
    request.acceptedVendorId = null;
    request.vendorAcceptedAt = null;
    request.vendorFulfillmentExpiresAt = null;
    request.vendorFulfillmentStatus = 'RELEASED';
    request.chatThreadId = null;

    // Check if overall window still valid
    const windowStillValid = request.windowExpiresAt && request.windowExpiresAt > now;

    if (windowStillValid) {
        request.windowStatus = 'REOPENED';
        request.status = 'Vendor Window Open';
        setState(request, STATES.VENDOR_ASSIGNED, { by: sellerId, byRole: 'vendor', note: `Vendor released the request: ${releaseReason}` });
        request.timeline.push({
            status: 'Vendor Window Open',
            date: now,
            comment: `Vendor released the request. Window reopened for eligible vendors. ${releaseReason}`
        });
    } else {
        request.windowStatus = 'EXPIRED';
        request.status = 'Expired';
        setState(request, STATES.EXPIRED, { by: sellerId, byRole: 'vendor', note: `Vendor released the request after the window expired: ${releaseReason}` });
        request.timeline.push({
            status: 'Expired',
            date: now,
            comment: `Vendor released the request but the 14-day window has expired. Admin review required.`
        });
    }

    request.auditLog.push({
        action: 'VENDOR_RELEASED',
        performedBy: sellerId,
        performerType: 'Vendor',
        timestamp: now,
        reason: releaseReason
    });

    await request.save();

    // Notify Admin
    const { default: Notification } = await import('../../../models/Notification.model.js');
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Released Product Request',
        message: `A vendor has released the product request "${request.productName}". ${windowStillValid ? 'Window reopened for other vendors.' : 'Window expired — admin action required.'}`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest',
            requestId: request.requestId
        }
    });

    // Notify customer
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Vendor Update on Your Request',
        message: windowStillValid
            ? `The vendor for your request "${request.productName}" was unable to proceed. We are finding another vendor for you.`
            : `The vendor for your request "${request.productName}" was unable to proceed and the search window has expired. Please contact support.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(request, ownIds(req)), windowStillValid ? 'Request released. Window reopened for other vendors.' : 'Request released. Window has expired.')
    );
});

// @desc    Vendor submits a quotation for the accepted request
// @route   POST /api/vendor/product-requests/:id/submit-quotation
// @access  Private (Vendor)
export const submitQuotation = asyncHandler(async (req, res) => {
    const { unitPrice, deliveryEstimate, additionalTerms, notes } = req.body;
    const sellerId = req.user._id || req.user.id;

    if (!unitPrice) {
        throw new ApiError(400, 'Unit price is required.');
    }

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found.');
    }

    // Only the accepted vendor can submit quotation
    if (String(request.acceptedVendorId) !== String(sellerId)) {
        throw new ApiError(403, 'You are not the accepted vendor for this request.');
    }

    if (request.vendorFulfillmentStatus !== 'IN_PROGRESS') {
        throw new ApiError(400, 'Request is not in an active fulfillment state.');
    }

    // Check if 7-day window is still valid
    if (request.vendorFulfillmentExpiresAt && request.vendorFulfillmentExpiresAt < new Date()) {
        throw new ApiError(400, 'Your 7-day fulfillment window has expired.');
    }

    // Every quotation becomes a versioned Transaction Box proposal (§8): amounts are computed on the
    // server, older versions are kept as 'superseded', and kind 'final' starts mutual confirmation.
    await submitProposal(request, sellerId, {
        kind: req.body.kind,
        itemName: req.body.itemName,
        specifications: req.body.specifications,
        quantity: req.body.quantity,
        unit: req.body.unit,
        unitPrice,
        gstRate: req.body.gstRate,
        deliveryCharge: req.body.deliveryCharge,
        warranty: req.body.warranty,
        deliveryEstimate,
        deliveryTerms: req.body.deliveryTerms,
        paymentTerms: req.body.paymentTerms,
        otherTerms: req.body.otherTerms ?? additionalTerms,
        validUntil: req.body.validUntil,
        remarks: req.body.remarks ?? notes,
    });
    const quotationData = request.vendorQuotations.find((q) => String(q.vendorId) === String(sellerId));

    // Notify Admin and customer
    const { default: Notification } = await import('../../../models/Notification.model.js');
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Submitted Quotation',
        message: `Vendor submitted a ${req.body.kind === 'final' ? 'final proposal' : 'quotation'} for "${request.productName}" — ₹${quotationData?.totalPrice} total.`,
        data: { relatedId: request._id.toString(), onModel: 'ProductRequest', requestId: request.requestId }
    });
    // Notify Vendor (Item 208)
    sendVendorQuoteSubmittedEmail({
        vendor: sellerId,
        request,
        quotation: quotationData
    }).catch(err => console.warn(`[VendorQuoteSubmittedEmail] Failed: ${err.message}`));

    // Notify Customer (Item 200)
    sendSourceNowQuoteAvailableEmail({
        customer: request.userId,
        request,
        quote: quotationData
    }).catch(err => console.warn(`[SourceNowQuoteAvailableEmail] Failed: ${err.message}`));

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(request, ownIds(req)), 'Quotation submitted successfully')
    );
});

// @desc    Vendor marks the request as fulfilled
// @route   POST /api/vendor/product-requests/:id/fulfill
// @access  Private (Vendor)
export const markFulfilled = asyncHandler(async (req, res) => {
    const { note } = req.body;
    const sellerId = req.user._id || req.user.id;

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found.');
    }

    if (String(request.acceptedVendorId) !== String(sellerId)) {
        throw new ApiError(403, 'You are not the accepted vendor for this request.');
    }

    if (request.vendorFulfillmentStatus !== 'IN_PROGRESS') {
        throw new ApiError(400, 'Request is not in an active fulfillment state.');
    }

    // Transaction Box purchases are fulfilled only after verified payment (Phase 3 moves them to Fulfilment in Progress).
    const fulfilState = currentState(request);
    if ((request.transactionProposals || []).length && (![STATES.PAYMENT_COMPLETED, STATES.FULFILMENT_IN_PROGRESS].includes(fulfilState) || !isFullyPaid(request))) {
        throw new ApiError(409, `This purchase cannot be marked fulfilled yet (status: ${fulfilState}). It must be confirmed by both parties and fully paid first.`);
    }

    const now = new Date();
    if (!(request.transactionProposals || []).length || fulfilState === STATES.PAYMENT_COMPLETED || fulfilState === STATES.FULFILMENT_IN_PROGRESS) {
        setState(request, STATES.COMPLETED, { by: sellerId, byRole: 'vendor', note: note || 'Vendor marked the request as fulfilled.' });
    }
    request.vendorFulfillmentStatus = 'FULFILLED';
    request.windowStatus = 'CLOSED';
    request.status = 'Completed';

    request.timeline.push({
        status: 'Completed',
        date: now,
        comment: note || 'Vendor marked the request as fulfilled.'
    });
    request.auditLog.push({
        action: 'VENDOR_FULFILLED',
        performedBy: sellerId,
        performerType: 'Vendor',
        timestamp: now,
        reason: note || 'Vendor marked request as fulfilled.'
    });

    await request.save();

    const { default: Notification } = await import('../../../models/Notification.model.js');
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Fulfilled Request',
        message: `Vendor fulfilled the product request "${request.productName}".`,
        data: { relatedId: request._id.toString(), onModel: 'ProductRequest', requestId: request.requestId }
    });
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Request Fulfilled',
        message: `Your product request "${request.productName}" has been fulfilled by the vendor.`,
        data: { relatedId: request._id.toString(), onModel: 'ProductRequest' }
    });

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(request, ownIds(req)), 'Request marked as fulfilled.')
    );
});

// @desc    Vendor requests an extension to the fulfillment deadline
// @route   POST /api/vendor/product-requests/:id/request-extension
// @access  Private (Vendor)
export const requestExtension = asyncHandler(async (req, res) => {
    const { additionalDays, reason } = req.body;
    const sellerId = req.user._id || req.user.id;

    // ── Input Validation ────────────────────────────────────────────────────────
    const parsedDays = parseInt(additionalDays, 10);
    if (!parsedDays || parsedDays < 1 || parsedDays > 30) {
        throw new ApiError(400, 'Additional days must be a positive integer between 1 and 30.');
    }
    if (!reason || !reason.trim()) {
        throw new ApiError(400, 'Reason is required for an extension request.');
    }
    const trimmedReason = reason.trim();
    if (trimmedReason.length > 500) {
        throw new ApiError(400, 'Reason must not exceed 500 characters.');
    }

    // ── Fetch & validate base state ─────────────────────────────────────────────
    const idParam = req.params.id;
    const queryConditions = [{ requestId: idParam }];
    if (mongoose.isValidObjectId(idParam)) {
        queryConditions.push({ _id: idParam });
    }
    const request = await ProductRequest.findOne({ $or: queryConditions });
    if (!request) {
        throw new ApiError(404, 'Product request not found.');
    }

    // Must be the accepted vendor
    if (String(request.acceptedVendorId) !== String(sellerId)) {
        throw new ApiError(403, 'You are not the accepted vendor for this request.');
    }

    // Must not be completed / cancelled / expired / rejected
    const blockedStatuses = ['Completed', 'Cancelled', 'Expired', 'Rejected'];
    if (blockedStatuses.includes(request.status)) {
        throw new ApiError(400, `Cannot request an extension when request is in "${request.status}" state.`);
    }

    // ── Fallback current deadline calculation for older records ─────────────────
    const now = new Date();
    const currentDeadline = request.vendorFulfillmentExpiresAt || 
        (request.vendorAcceptedAt ? new Date(new Date(request.vendorAcceptedAt).getTime() + 7 * 24 * 60 * 60 * 1000) : new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));
    const proposedDeadline = new Date(currentDeadline.getTime() + parsedDays * 24 * 60 * 60 * 1000);

    // ── Atomic update — prevents race condition and duplicate pending extension ──
    const updated = await ProductRequest.findOneAndUpdate(
        {
            _id: request._id,
            acceptedVendorId: sellerId,
            $or: [
                { 'extensionRequest.status': { $exists: false } },
                { 'extensionRequest.status': 'NONE' },
                { 'extensionRequest.status': 'APPROVED' },
                { 'extensionRequest.status': 'REJECTED' }
            ]
        },
        {
            $set: {
                vendorFulfillmentStatus: 'IN_PROGRESS',
                vendorFulfillmentExpiresAt: currentDeadline,
                extensionRequest: {
                    status: 'PENDING',
                    requestedDays: parsedDays,
                    currentDeadline,
                    proposedDeadline,
                    reason: trimmedReason,
                    requestedAt: now,
                    respondedAt: null,
                    respondedBy: null
                }
            },
            $push: {
                timeline: {
                    status: request.status,
                    date: now,
                    comment: `Vendor requested a ${parsedDays}-day extension (reason: "${trimmedReason}"). Proposed new deadline: ${proposedDeadline.toDateString()}. Awaiting customer approval.`
                },
                auditLog: {
                    action: 'EXTENSION_REQUESTED',
                    performedBy: sellerId,
                    performerType: 'Vendor',
                    timestamp: now,
                    reason: `Vendor requested ${parsedDays} extra day(s). Reason: "${trimmedReason}". Proposed deadline: ${proposedDeadline.toISOString()}`
                }
            }
        },
        { new: true }
    );

    if (!updated) {
        throw new ApiError(409, 'An extension request is already pending, or the request state has changed. Please refresh and try again.');
    }

    // ── Notifications ───────────────────────────────────────────────────────────
    const { default: NotificationModel } = await import('../../../models/Notification.model.js');

    // Notify customer
    await NotificationModel.create({
        recipientId: updated.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Vendor Requested Additional Fulfillment Time',
        message: `The vendor for your product request "${updated.productName}" (${updated.requestId}) has requested ${parsedDays} additional day(s) to fulfill your order. Please review and respond.`,
        data: {
            relatedId: updated._id.toString(),
            onModel: 'ProductRequest',
            requestId: updated.requestId
        }
    });

    // Notify Admin
    await NotificationModel.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Extension Request Submitted',
        message: `Vendor requested ${parsedDays} additional day(s) for product request "${updated.productName}" (${updated.requestId}). Customer approval pending.`,
        data: {
            relatedId: updated._id.toString(),
            onModel: 'ProductRequest',
            requestId: updated.requestId
        }
    });

    res.status(200).json(
        new ApiResponse(200, vendorRequestView(updated, ownIds(req)), `Extension request submitted. Awaiting customer approval.`)
    );
});

