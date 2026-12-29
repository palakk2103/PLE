import { toDeliveryDate } from '../../../utils/deliveryEstimate.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import ProductRequest from '../../../models/ProductRequest.model.js';
import Notification from '../../../models/Notification.model.js';
import Product from '../../../models/Product.model.js';
import Vendor from '../../../models/Vendor.model.js';
import User from '../../../models/User.model.js';
import { ManagedShop } from '../../../models/ManagedShop.model.js';
import ManagedVendorUser from '../../../models/ManagedVendorUser.model.js';
import Admin from '../../../models/Admin.model.js';

// req.user carries only the JWT claims; the audit trail needs the admin's name.
const adminDisplayName = async (req) => req.user?.name
    || (await Admin.findById(req.user?._id || req.user?.id).select('name').lean())?.name
    || 'Admin';
import { sendSourceNowUpdateEmail } from '../../../services/customerNotification.service.js';
import {
    sendSourceNowQuoteAvailableEmail,
    sendVendorSelectedEmail,
    sendVendorNewSourcingRequestEmail
} from '../../../services/sourcingNotification.service.js';
import { validateAllocation, applyAllocation, isVendorSpecific, isAllocatedTo } from '../../../services/sourceNowAllocation.service.js';
import { STATES, setState, advanceIfIn, legacyStatusToState, currentState, BINDING_STATES, STATE_LABELS } from '../../../services/sourceNowTransaction.service.js';

// @desc    Get all product requests (for admin)
// @route   GET /api/admin/product-requests
// @access  Private (Admin)
export const getAllProductRequests = asyncHandler(async (req, res) => {
    const { 
        type, 
        status, 
        sellerType, 
        sellerId, 
        category, 
        search, 
        startDate, 
        endDate, 
        page = 1, 
        limit = 10 
    } = req.query;

    const filter = {};

    // 1. Request Type Filter
    if (type === 'General') {
        filter.requestType = 'GENERAL';
    } else if (type === 'Shop') {
        filter.requestType = 'SHOP_SPECIFIC';
    }

    // 2. Status Filter
    if (status) {
        if (status === 'Pending') {
            filter.status = { $in: ['Submitted', 'Under Review'] };
        } else {
            filter.status = status;
        }
    }

    // 3. Seller Type Filter
    if (sellerType) {
        filter.targetEntityType = sellerType;
    }

    // 4. Seller ID Filter
    if (sellerId) {
        filter.targetEntityId = sellerId;
    }

    // 5. Category Filter
    if (category) {
        filter.category = category;
    }

    // 6. Search Filter
    if (search) {
        filter.$or = [
            { productName: { $regex: search, $options: 'i' } },
            { requestId: { $regex: search, $options: 'i' } },
            { description: { $regex: search, $options: 'i' } }
        ];
    }

    // 7. Date Range Filter
    if (startDate || endDate) {
        filter.createdAt = {};
        if (startDate) {
            filter.createdAt.$gte = new Date(startDate);
        }
        if (endDate) {
            filter.createdAt.$lte = new Date(endDate);
        }
    }

    const pageNum = Math.max(1, parseInt(page, 10));
    const limitNum = Math.max(1, parseInt(limit, 10));
    const skip = (pageNum - 1) * limitNum;

    const total = await ProductRequest.countDocuments(filter);
    const requests = await ProductRequest.find(filter)
        .populate('userId', 'name email role phone')
        .populate({
            path: 'targetEntityId',
            select: 'storeName storeLogo rating address name logo location'
        })
        .populate({
            path: 'acceptedVendorId',
            select: 'name storeName email phone companyName storeLogo'
        })
        .populate('releasedVendors.vendorId', 'name storeName email phone companyName storeLogo')
        .populate('chatThreadId')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum);

    // Display names for allocated vendors/shops (assignedVendors keeps raw ids, which the UI relies on).
    const allocatedIds = [...new Set(requests.flatMap((r) => (r.assignedVendors || []).map((a) => String(a.vendorId))))];
    const [allocVendors, allocShops] = allocatedIds.length
        ? await Promise.all([
            Vendor.find({ _id: { $in: allocatedIds } }).select('storeName name').lean(),
            ManagedShop.find({ _id: { $in: allocatedIds } }).select('name').lean(),
        ])
        : [[], []];
    const allocNames = new Map([
        ...allocVendors.map((v) => [String(v._id), v.storeName || v.name]),
        ...allocShops.map((sh) => [String(sh._id), sh.name]),
    ]);

    // Format for admin dashboard matching frontend needs
    const formattedRequests = requests.map(reqItem => ({
        id: reqItem.requestId,
        _id: reqItem._id,
        requestId: reqItem.requestId,
        procurementState: currentState(reqItem),
        procurementStateLabel: STATE_LABELS[currentState(reqItem)],
        transactionProposalCount: (reqItem.transactionProposals || []).length,
        productName: reqItem.productName,
        category: reqItem.category,
        quantity: reqItem.quantity,
        expectedBudget: reqItem.expectedBudget,
        description: reqItem.description,
        image: reqItem.image,
        status: reqItem.status,
        date: reqItem.createdAt,
        userId: reqItem.userId,
        timeline: reqItem.timeline,
        sellerResponses: reqItem.sellerResponses,
        requestType: reqItem.requestType,
        targetEntityType: reqItem.targetEntityType,
        targetEntityId: reqItem.targetEntityId,
        fulfillmentType: reqItem.fulfillmentType,
        assignedVendors: (reqItem.assignedVendors || []).map((av) => ({
            ...(av.toObject ? av.toObject() : av),
            vendorName: allocNames.get(String(av.vendorId)) || undefined,
        })),
        allocationHistory: reqItem.allocationHistory || [],
        auditLog: reqItem.auditLog,
        windowStatus: reqItem.windowStatus,
        windowOpenedAt: reqItem.windowOpenedAt,
        windowExpiresAt: reqItem.windowExpiresAt,
        acceptedVendorId: reqItem.acceptedVendorId,
        vendorAcceptedAt: reqItem.vendorAcceptedAt,
        vendorFulfillmentExpiresAt: reqItem.vendorFulfillmentExpiresAt,
        vendorFulfillmentStatus: reqItem.vendorFulfillmentStatus,
        vendorQuotations: reqItem.vendorQuotations,
        releasedVendors: reqItem.releasedVendors || [],
        chatThreadId: reqItem.chatThreadId || null
    }));

    res.status(200).json(
        new ApiResponse(200, {
            requests: formattedRequests,
            pagination: {
                total,
                page: pageNum,
                limit: limitNum,
                pages: Math.ceil(total / limitNum)
            }
        }, 'Product requests fetched successfully')
    );
});

// @desc    Update product request status
// @route   PUT /api/admin/product-requests/:id/status
// @access  Private (Admin)
export const updateProductRequestStatus = asyncHandler(async (req, res) => {
    const { status, comment } = req.body;
    
    if (!status) {
        throw new ApiError(400, 'Please provide status');
    }

    const request = await ProductRequest.findOne({ requestId: req.params.id });

    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    const isWindowActive = Boolean(
        (request.windowStatus && request.windowStatus !== 'NONE' && request.windowStatus !== 'CLOSED' && request.windowStatus !== 'EXPIRED') ||
        request.status === 'Vendor Window Open' ||
        request.status === 'Vendor Accepted' ||
        request.status === 'Vendor Fulfillment' ||
        request.acceptedVendorId
    );

    if (isWindowActive) {
        throw new ApiError(400, 'Cannot modify or edit request status while vendor window is active. Request is in view-only mode.');
    }

    if (BINDING_STATES.has(currentState(request))) {
        throw new ApiError(400, 'This SourceNow transaction is confirmed and binding. Use the cancellation / dispute decision instead of changing its status.');
    }

    const previousStatus = request.status;
    request.status = status;
    const mappedState = legacyStatusToState(status);
    if (mappedState) setState(request, mappedState, { by: req.user._id || req.user.id, byRole: 'admin', note: comment || `Status set to ${status} by Admin.` });
    
    // Add to timeline
    request.timeline.push({
        status,
        comment: comment || `Status updated to ${status} by Administrator.`
    });

    // Add to audit log
    request.auditLog.push({
        action: `Updated Status to ${status}`,
        performedBy: req.user._id || req.user.id,
        performerType: 'Admin',
        reason: comment || `Status transition from ${previousStatus} to ${status}.`
    });

    await request.save();

    // Notify the user
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Product Request Updated',
        message: `Your product request "${request.productName}" status has been updated to ${status}.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    res.status(200).json(
        new ApiResponse(200, request, 'Product request status updated')
    );
});

// @desc    Delete product request
// @route   DELETE /api/admin/product-requests/:id
// @access  Private (Admin)
export const deleteProductRequest = asyncHandler(async (req, res) => {
    const request = await ProductRequest.findOne({ requestId: req.params.id });

    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    const isWindowActive = Boolean(
        (request.windowStatus && request.windowStatus !== 'NONE' && request.windowStatus !== 'CLOSED' && request.windowStatus !== 'EXPIRED') ||
        request.status === 'Vendor Window Open' ||
        request.status === 'Vendor Accepted' ||
        request.status === 'Vendor Fulfillment' ||
        request.acceptedVendorId
    );

    if (isWindowActive) {
        throw new ApiError(400, 'Cannot delete product request while vendor window is active.');
    }

    // Add to audit log before delete (or we can just delete)
    await ProductRequest.deleteOne({ _id: request._id });

    res.status(200).json(
        new ApiResponse(200, null, 'Product request deleted successfully')
    );
});

// @desc    Sourcing check (PLE inventory and vendor availability)
// @route   GET /api/admin/product-requests/:id/sourcing-check
// @access  Private (Admin)
export const sourcingCheck = asyncHandler(async (req, res) => {
    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    // 1. PLE Shop Check
    // Locate the PLE Shop entity
    const pleShop = await ManagedShop.findOne({ name: 'PLE Shop' }) || await ManagedShop.findOne({ status: 'active' });
    let pleAvailableQty = 0;
    let pleStatus = 'NOT_AVAILABLE';

    if (pleShop) {
        // Find matching product listed under PLE Shop
        const pleProduct = await Product.findOne({
            shopId: pleShop._id,
            name: { $regex: new RegExp(request.productName, 'i') },
            isActive: true,
            'adminBlock.isBlocked': { $ne: true }
        });

        if (pleProduct) {
            pleAvailableQty = pleProduct.stockQuantity || 0;
            if (pleAvailableQty >= request.quantity) {
                pleStatus = 'AVAILABLE';
            } else if (pleAvailableQty > 0) {
                pleStatus = 'PARTIAL';
            }
        }
    }

    // 2. Vendor Matching & Eligibility
    // Find all external vendor products matching the name/category
    const matchingProducts = await Product.find({
        name: { $regex: new RegExp(request.productName, 'i') },
        vendorId: { $exists: true, $ne: null },
        isActive: true,
        'adminBlock.isBlocked': { $ne: true }
    }).populate('vendorId');

    const vendorsList = [];
    for (const prod of matchingProducts) {
        const vendor = prod.vendorId;
        if (!vendor) continue;

        let status = 'Eligible';
        if (vendor.status !== 'approved') {
            status = 'Vendor Inactive';
        } else if (prod.stockQuantity <= 0 || prod.stock === 'out_of_stock') {
            status = 'Out of Stock';
        } else if (prod.stockQuantity < request.quantity) {
            status = 'Partially Available';
        }

        vendorsList.push({
            vendorId: vendor._id,
            vendorName: vendor.storeName || vendor.name,
            productName: prod.name,
            productId: prod._id,
            normalB2BPrice: prod.price || prod.b2bWholesalePrice || 0,
            availableQuantity: prod.stockQuantity || 0,
            status
        });
    }

    res.status(200).json(
        new ApiResponse(200, {
            requestedQuantity: request.quantity,
            pleAvailability: {
                shopId: pleShop?._id,
                availableQuantity: pleAvailableQty,
                shortfall: Math.max(0, request.quantity - pleAvailableQty),
                status: pleStatus
            },
            vendors: vendorsList
        }, 'Sourcing check completed')
    );
});

// @desc    Assign request to vendors / PLE
// @route   POST /api/admin/product-requests/:id/assign-sourcing
// @access  Private (Admin)
export const assignSourcing = asyncHandler(async (req, res) => {
    const { fulfillmentType, pleQuantity, vendors } = req.body;
    // vendors is array of { vendorId }

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    const isWindowActive = Boolean(
        (request.windowStatus && request.windowStatus !== 'NONE' && request.windowStatus !== 'CLOSED' && request.windowStatus !== 'EXPIRED') ||
        request.status === 'Vendor Window Open' ||
        request.status === 'Vendor Accepted' ||
        request.status === 'Vendor Fulfillment' ||
        request.acceptedVendorId
    );

    if (isWindowActive) {
        throw new ApiError(400, 'Cannot reassign sourcing strategy while vendor window is active. Request is in view-only mode.');
    }

    // Validate the allocation before changing anything (vendor-specific requests: selected vendor only).
    const vendorIdsToAllocate = Array.isArray(vendors) ? vendors.map((v) => v?.vendorId || v) : [];
    const allocated = vendorIdsToAllocate.length ? await validateAllocation(request, vendorIdsToAllocate) : null;
    if (fulfillmentType === 'VENDOR' && !allocated) {
        throw new ApiError(400, 'Select at least one vendor to allocate this SourceNow request to.');
    }

    request.fulfillmentType = fulfillmentType || 'NONE';

    if (fulfillmentType === 'PLE_SHOP') {
        const pleShop = await ManagedShop.findOne({ name: 'PLE Shop' }) || await ManagedShop.findOne({ status: 'active' });
        const pleProduct = pleShop ? await Product.findOne({ shopId: pleShop._id, name: { $regex: new RegExp(request.productName, 'i') }, isActive: true, 'adminBlock.isBlocked': { $ne: true } }) : null;
        const available = pleProduct ? pleProduct.stockQuantity : 0;

        request.pleFulfillment = {
            availableQuantity: available,
            status: available >= request.quantity ? 'AVAILABLE' : (available > 0 ? 'PARTIAL' : 'NOT_AVAILABLE')
        };
        request.status = 'PLE Sourcing';
    } else {
        request.status = 'Vendor Sourcing';
    }

    if (allocated) {
        const { added } = applyAllocation(request, allocated, { adminId: req.user._id || req.user.id, adminName: await adminDisplayName(req), note: req.body.note });
        advanceIfIn(request, [STATES.TICKET_CREATED, STATES.AWAITING_ADMIN_REVIEW, STATES.VENDOR_ASSIGNED, STATES.EXPIRED], STATES.VENDOR_ASSIGNED, { by: req.user._id || req.user.id, byRole: 'admin', note: `Allocated to ${allocated.map((a) => a.name).join(', ')}` });

        // Notify only newly allocated vendors (re-saving the same allocation does not spam them).
        // A PLE shop is notified through its managed users.
        const shopIds = new Set(allocated.filter((a) => a.kind === 'ManagedShop').map((a) => String(a._id)));
        for (const vendorId of added) {
            const recipients = shopIds.has(String(vendorId))
                ? (await ManagedVendorUser.find({ shopId: vendorId }).select('_id').lean()).map((u) => u._id)
                : [vendorId];
            if (!shopIds.has(String(vendorId))) {
                sendVendorNewSourcingRequestEmail({ vendor: vendorId, request })
                    .catch((err) => console.warn(`[VendorSourcingRequestEmail] Failed: ${err.message}`));
            }
            for (const recipientId of recipients) {
                await Notification.create({
                    recipientId,
                    recipientType: 'vendor',
                    type: 'system',
                    title: 'SourceNow Request Allocated to You',
                    message: `PLE Admin allocated a SourceNow request to you: "${request.productName}" (Qty: ${request.quantity}).`,
                    data: {
                        relatedId: request._id.toString(),
                        onModel: 'ProductRequest'
                    }
                });
            }
        }
    }

    request.timeline.push({
        status: request.status,
        comment: `Request placed in sourcing pool: Mode - ${request.fulfillmentType}.`
    });

    request.auditLog.push({
        action: 'Assigned Sourcing',
        performedBy: req.user.id || req.user._id,
        performerType: 'Admin',
        reason: `Admin assigned sourcing targets under mode ${request.fulfillmentType}.`
    });

    await request.save();

    res.status(200).json(
        new ApiResponse(200, request, 'Sourcing assigned successfully')
    );
});

// @desc    Admin reviews vendor/PLE offers and creates final proposal
// @route   POST /api/admin/product-requests/:id/select-fulfillment
// @access  Private (Admin)
export const selectFulfillment = asyncHandler(async (req, res) => {
    const { pleQuantity, vendors, finalPrice, estimatedDelivery, notes } = req.body;
    // vendors: array of { vendorId, quantity, price }

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    if ((request.transactionProposals || []).length || BINDING_STATES.has(currentState(request))) {
        throw new ApiError(409, 'This request uses the Transaction Box: the customer and the vendor confirm the final proposal themselves.');
    }

    // The final proposal may only use vendors this request was allocated to (vendor-specific: the selected vendor only).
    // (acceptedVendorId also counts, for legacy requests accepted before allocation was recorded.)
    const strayVendor = (vendors || []).find((v) => !isAllocatedTo(request, v?.vendorId)
        && String(request.acceptedVendorId || '') !== String(v?.vendorId || ''));
    if (strayVendor) {
        throw new ApiError(403, 'A final proposal can only include vendors this SourceNow request was allocated to.');
    }

    request.selectedFulfillment = {
        pleQuantity: pleQuantity || 0,
        vendors: vendors || [],
        finalPrice,
        estimatedDelivery: estimatedDelivery ? new Date(estimatedDelivery) : undefined,
        notes
    };

    request.status = 'Final Proposal';
    // PLE-mediated proposal (PLE shop / legacy quotation path): PLE acts for the seller, the customer confirms by paying.
    setState(request, STATES.AWAITING_CUSTOMER_CONFIRMATION, { by: req.user._id || req.user.id, byRole: 'admin', note: 'Final proposal prepared by PLE Admin.' });

    request.timeline.push({
        status: 'Final Proposal',
        comment: `Fulfillment options selected. Final price proposed: ₹${finalPrice}.`
    });

    request.auditLog.push({
        action: 'Proposed Fulfillment',
        performedBy: req.user.id || req.user._id,
        performerType: 'Admin',
        reason: `Fulfillment options chosen and proposed to buyer.`
    });

    await request.save();

    // Notify buyer
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Product Proposal Received',
        message: `Your product request "${request.productName}" has a finalized proposal available at ₹${finalPrice}. Please confirm.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    const buyer = await User.findById(request.userId).select('name email').lean();
    if (buyer?.email) {
        sendSourceNowQuoteAvailableEmail({
            customer: buyer,
            request,
            quote: {
                finalPrice,
                estimatedDelivery,
                notes
            }
        }).catch(err => console.warn(`[SourceNowQuoteAvailableEmail] Failed: ${err.message}`));
    }

    // Notify selected vendors (Item 211)
    if (Array.isArray(vendors)) {
        for (const vItem of vendors) {
            if (vItem.vendorId) {
                sendVendorSelectedEmail({
                    vendor: vItem.vendorId,
                    request,
                    quote: {
                        finalPrice: vItem.price,
                        estimatedDelivery
                    }
                }).catch(err => console.warn(`[VendorSelectedEmail] Failed: ${err.message}`));
            }
        }
    }

    res.status(200).json(
        new ApiResponse(200, request, 'Fulfillment proposal sent to user')
    );
});

// @desc    Get a single product request by requestId (Admin detail view)
// @route   GET /api/admin/product-requests/:id
// @access  Private (Admin)
export const getProductRequestById = asyncHandler(async (req, res) => {
    const request = await ProductRequest.findOne({ requestId: req.params.id })
        .populate('userId', 'name email phone role')
        .populate({
            path: 'targetEntityId',
            select: 'storeName storeLogo rating address name logo location'
        })
        .populate('acceptedVendorId', 'name storeName email phone storeLogo')
        .populate('releasedVendors.vendorId', 'name storeName')
        .populate('vendorQuotations.vendorId', 'name storeName email phone')
        .populate('chatThreadId');

    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    res.status(200).json(
        new ApiResponse(200, request, 'Product request fetched successfully')
    );
});

// @desc    Admin opens the 14-day vendor window for a product request
// @route   POST /api/admin/product-requests/:id/open-vendor-window
// @access  Private (Admin)
export const openVendorWindow = asyncHandler(async (req, res) => {
    const { windowDays = 14, note } = req.body;
    if (!Number.isInteger(Number(windowDays)) || Number(windowDays) < 1 || Number(windowDays) > 30) {
        throw new ApiError(400, 'The vendor window must be a whole number of days from 1 to 30.');
    }

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    // Validate state — only open if not already active
    if (request.windowStatus === 'OPEN' || request.windowStatus === 'VENDOR_LOCKED' || request.windowStatus === 'REOPENED') {
        throw new ApiError(400, `Vendor window is already ${request.windowStatus}.`);
    }

    // PLE shops are not independent vendors and cannot accept a window: they are allocated via Assign Sourcing.
    if (isVendorSpecific(request) && request.targetEntityType === 'ManagedShop') {
        throw new ApiError(400, 'This request is for a PLE shop. Allocate it with "Assign sourcing" instead of a vendor window.');
    }

    // Admin must explicitly choose the vendors (§5), either one by one or with the explicit
    // "Send to all vendors" option (allVendors: true). Nothing is broadcast by default.
    // A vendor-specific request defaults to, and may only go to, the vendor the customer selected (§6).
    const allVendors = req.body.allVendors === true;
    if (allVendors && isVendorSpecific(request)) {
        throw new ApiError(403, 'This is a vendor-specific SourceNow request. It can only be allocated to the vendor the customer selected.');
    }
    let requestedIds;
    if (allVendors) {
        requestedIds = (await Vendor.find({ status: 'approved' }).select('_id').lean()).map((v) => v._id);
        if (!requestedIds.length) throw new ApiError(400, 'There are no approved vendors to send this request to.');
    } else {
        requestedIds = Array.isArray(req.body.vendorIds) && req.body.vendorIds.length
            ? req.body.vendorIds
            : (isVendorSpecific(request) ? [request.targetEntityId] : []);
    }
    const allocated = await validateAllocation(request, requestedIds);
    applyAllocation(request, allocated, { adminId: req.user._id || req.user.id, adminName: await adminDisplayName(req), note });
    advanceIfIn(request, [STATES.TICKET_CREATED, STATES.AWAITING_ADMIN_REVIEW, STATES.VENDOR_ASSIGNED, STATES.VENDOR_RESPONDED, STATES.EXPIRED], STATES.VENDOR_ASSIGNED, { by: req.user._id || req.user.id, byRole: 'admin', note: `Allocated to ${allocated.map((a) => a.name).join(', ')}` });

    const now = new Date();
    const expiresAt = new Date(now.getTime() + Number(windowDays) * 24 * 60 * 60 * 1000);

    request.windowStatus = 'OPEN';
    request.windowOpenedAt = now;
    request.windowExpiresAt = expiresAt;
    // Reset accepted vendor in case this is a re-open by admin
    request.acceptedVendorId = null;
    request.vendorAcceptedAt = null;
    request.vendorFulfillmentExpiresAt = null;
    request.vendorFulfillmentStatus = 'NONE';
    request.status = 'Vendor Window Open';

    request.timeline.push({
        status: 'Vendor Window Open',
        date: now,
        comment: note || `Vendor window opened by Admin for ${allocated.length === 1 ? 'the allocated vendor' : `${allocated.length} allocated vendors`}. Window closes on ${expiresAt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}.`
    });

    request.auditLog.push({
        action: 'VENDOR_WINDOW_OPENED',
        performedBy: req.user._id || req.user.id,
        performerType: 'Admin',
        timestamp: now,
        reason: note || `Admin opened ${windowDays}-day vendor window for: ${allocated.map((a) => a.name).join(', ')}. Expires: ${expiresAt.toISOString()}`
    });

    await request.save();

    // Notify the requesting user
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Finding Vendor for Your Request',
        message: `We are now finding the best vendor for your product request "${request.productName}". We will notify you once a vendor accepts.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    // Notify ONLY the vendors PLE Admin allocated (every approved vendor only if Admin chose "Send to all").
    await Notification.insertMany(allocated.map((vendor) => ({
            recipientId: vendor._id,
            recipientType: 'vendor',
            type: 'system',
            title: 'SourceNow Request Allocated to You',
            message: isVendorSpecific(request)
                ? `PLE Admin allocated a SourceNow request made specifically for your store: "${request.productName}" (Qty: ${request.quantity}). Accept it to start.`
                : `PLE Admin allocated a SourceNow request to you: "${request.productName}" (Qty: ${request.quantity}). Accept it to start.`,
            data: {
                relatedId: request._id.toString(),
                onModel: 'ProductRequest',
                requestId: request.requestId,
                windowExpiresAt: expiresAt.toISOString()
            }
    })), { ordered: false });
    for (const vendor of allocated) {
        sendVendorNewSourcingRequestEmail({ vendor: vendor._id, request })
            .catch((err) => console.warn(`[VendorSourcingRequestEmail] Failed: ${err.message}`));
    }

    res.status(200).json(
        new ApiResponse(200, request, 'Vendor window opened successfully')
    );
});

// @desc    Admin closes/cancels the vendor window manually
// @route   POST /api/admin/product-requests/:id/close-vendor-window
// @access  Private (Admin)
export const closeVendorWindow = asyncHandler(async (req, res) => {
    const { reason, extendDays } = req.body;

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    if (extendDays && Number(extendDays) > 0) {
        // Extend the window instead of closing
        const extraMs = Number(extendDays) * 24 * 60 * 60 * 1000;
        request.windowExpiresAt = new Date(request.windowExpiresAt.getTime() + extraMs);
        const comment = `Admin extended vendor window by ${extendDays} days. New expiry: ${request.windowExpiresAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}`;

        request.timeline.push({ status: request.status, comment });
        request.auditLog.push({
            action: 'VENDOR_WINDOW_EXTENDED',
            performedBy: req.user._id || req.user.id,
            performerType: 'Admin',
            reason: reason || comment
        });
    } else {
        // Close the window
        if (BINDING_STATES.has(currentState(request))) {
            throw new ApiError(400, 'This SourceNow transaction is already confirmed and binding.');
        }
        request.windowStatus = 'CLOSED';
        request.status = 'Admin Review';
        setState(request, STATES.AWAITING_ADMIN_REVIEW, { by: req.user._id || req.user.id, byRole: 'admin', note: reason || 'Vendor window closed by Admin.' });
        const comment = reason || 'Admin manually closed the vendor window.';
        request.timeline.push({ status: 'Admin Review', comment });
        request.auditLog.push({
            action: 'VENDOR_WINDOW_CLOSED',
            performedBy: req.user._id || req.user.id,
            performerType: 'Admin',
            reason: comment
        });
    }

    await request.save();

    res.status(200).json(
        new ApiResponse(200, request, extendDays ? 'Vendor window extended' : 'Vendor window closed')
    );
});

// @desc    Admin selects a vendor quotation as the final fulfillment proposal
// @route   POST /api/admin/product-requests/:id/select-vendor-quotation
// @access  Private (Admin)
export const selectVendorQuotation = asyncHandler(async (req, res) => {
    const { quotationIndex, notes } = req.body;

    const request = await ProductRequest.findOne({ requestId: req.params.id });
    if (!request) {
        throw new ApiError(404, 'Product request not found');
    }

    // Requests using the Transaction Box are agreed by the customer and vendor themselves (mutual confirmation, §11).
    if ((request.transactionProposals || []).length) {
        throw new ApiError(409, 'This request uses the Transaction Box: the customer and the vendor confirm the final proposal themselves.');
    }

    if (!request.vendorQuotations || request.vendorQuotations.length === 0) {
        throw new ApiError(400, 'No vendor quotations available to select.');
    }

    const idx = Number(quotationIndex);
    if (isNaN(idx) || idx < 0 || idx >= request.vendorQuotations.length) {
        throw new ApiError(400, 'Invalid quotation index provided.');
    }

    const selectedQuote = request.vendorQuotations[idx];

    // Map vendor quotation to selectedFulfillment for compatibility with existing confirmProductRequestProposal flow
    request.selectedFulfillment = {
        pleQuantity: 0,
        vendors: [{ vendorId: selectedQuote.vendorId, quantity: request.quantity, price: selectedQuote.unitPrice }],
        finalPrice: selectedQuote.totalPrice,
        estimatedDelivery: toDeliveryDate(selectedQuote.deliveryEstimate),
        deliveryEstimate: selectedQuote.deliveryEstimate,
        notes: notes || selectedQuote.notes
    };

    request.status = 'Final Proposal';
    // PLE-mediated proposal (PLE shop / legacy quotation path): PLE acts for the seller, the customer confirms by paying.
    setState(request, STATES.AWAITING_CUSTOMER_CONFIRMATION, { by: req.user._id || req.user.id, byRole: 'admin', note: 'Final proposal prepared by PLE Admin.' });

    request.timeline.push({
        status: 'Final Proposal',
        comment: `Admin selected vendor quotation at ₹${selectedQuote.totalPrice}. Proposal sent to buyer for confirmation.`
    });

    request.auditLog.push({
        action: 'VENDOR_QUOTATION_SELECTED',
        performedBy: req.user._id || req.user.id,
        performerType: 'Admin',
        reason: `Admin selected quotation #${idx + 1} at ₹${selectedQuote.totalPrice} as the final proposal.`
    });

    await request.save();

    // Notify buyer
    await Notification.create({
        recipientId: request.userId,
        recipientType: 'user',
        type: 'system',
        title: 'Product Proposal Ready — Action Required',
        message: `Your product request "${request.productName}" has a final vendor proposal at ₹${selectedQuote.totalPrice}. Please review and confirm.`,
        data: {
            relatedId: request._id.toString(),
            onModel: 'ProductRequest'
        }
    });

    res.status(200).json(
        new ApiResponse(200, request, 'Vendor quotation selected as final proposal')
    );
});

// @desc    Get chat thread and messages for a product request (Admin view)
// @route   GET /api/admin/product-requests/:id/chat-thread/:threadId
// @access  Private (Admin)
export const getProductRequestChatMessages = asyncHandler(async (req, res) => {
    const { id, threadId } = req.params;

    const { default: VendorChatThread } = await import('../../../models/VendorChatThread.model.js');
    const { default: VendorChatMessage } = await import('../../../models/VendorChatMessage.model.js');
    const { decryptMessage } = await import('../../../utils/chatEncryption.util.js');

    const thread = await VendorChatThread.findById(threadId)
        .populate('vendorId', 'name storeName email phone storeLogo')
        .populate('customerUserId', 'name email phone');

    if (!thread) {
        throw new ApiError(404, 'Chat thread not found.');
    }

    const messages = await VendorChatMessage.find({ threadId: thread._id })
        .sort({ createdAt: 1 });

    const decryptedMessages = messages.map((m) => {
        const obj = m.toObject ? m.toObject({ getters: true }) : { ...m };
        if (obj.message) {
            obj.message = decryptMessage(obj.message);
        }
        return obj;
    });

    const threadObj = thread.toObject ? thread.toObject({ getters: true }) : { ...thread };
    if (threadObj.lastMessage) {
        threadObj.lastMessage = decryptMessage(threadObj.lastMessage);
    }

    res.status(200).json(
        new ApiResponse(200, { thread: threadObj, messages: decryptedMessages }, 'Chat messages fetched successfully.')
    );
});



