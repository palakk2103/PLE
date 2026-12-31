import '../../../models/ManagedShop.model.js'; // registers ManagedShop for bulk orders by managed vendors
import { resolveProductGST, calculateItemGST, resolveSellerState, resolveBuyerState, determineSupplyType, applyGSTSplit, summarizeGST } from '../../../utils/gstUtils.js';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Order from '../../../models/Order.model.js';
import Product from '../../../models/Product.model.js';
import Commission from '../../../models/Commission.model.js';
import Settlement from '../../../models/Settlement.model.js';
import mongoose from 'mongoose';
import { createNotification } from '../../../services/notification.service.js';
import { createShipment } from '../../delivery/deliveryManager.js';
import { isCashOnDelivery, isSplitOrder, shipmentReference, vendorShipmentAmount } from '../../delivery/vendorShipment.js';
import { assertAndLockPreDispatchEvidenceForOrder } from '../../../services/b2cReturn.service.js';
import { createOrSyncPayoutForDeliveredOrder } from '../../../services/vendorPayout.service.js';
import { resolvePickupLocation } from '../../delivery/vendorPickup.js';
import DeliveryShipment from '../../../models/DeliveryShipment.model.js';
import { handleOrderStatusTransition } from '../../../services/orderStatus.service.js';
import { sendVendorOrderProgressEmail } from '../../../services/vendorNotification.service.js';

const deriveTopLevelOrderStatus = (vendorItems = [], fallback = 'pending') => {
    const statuses = (vendorItems || [])
        .map((item) => String(item?.status || '').toLowerCase())
        .filter(Boolean);

    if (!statuses.length) return String(fallback || 'pending').toLowerCase();

    if (statuses.every((s) => s === 'cancelled')) return 'cancelled';
    if (statuses.every((s) => s === 'delivered')) return 'delivered';
    if (statuses.includes('shipped')) return 'shipped';
    if (statuses.includes('processing')) return 'processing';
    if (statuses.includes('pending')) return 'pending';

    return String(fallback || 'pending').toLowerCase();
};

// A seller needs to know that an order is on hold, not the buyer's PO number or amounts.
const forSeller = (order) => {
    const o = typeof order?.toObject === 'function' ? order.toObject() : order;
    return o?.companyPo ? { ...o, companyPo: { reviewStatus: o.companyPo.reviewStatus } } : o;
};

// GET /api/vendor/orders
export const getVendorOrders = asyncHandler(async (req, res) => {
    const { status, page = 1, limit = 20 } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.max(1, Number(limit) || 20);
    const skip = (numericPage - 1) * numericLimit;

    const vendorIdsToMatch = req.user.role === 'managed_vendor'
        ? [req.user.shopId, req.user.id].filter(Boolean)
        : [req.user.id];

    const filter = status
        ? { vendorItems: { $elemMatch: { vendorId: { $in: vendorIdsToMatch }, status } } }
        : { 'vendorItems.vendorId': { $in: vendorIdsToMatch } };
    filter.awaitingPayment = { $ne: true };

    const orders = await Order.find(filter)
        .populate('userId', 'name email phone')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(numericLimit);
    const total = await Order.countDocuments(filter);
    res.status(200).json(new ApiResponse(200, { orders: orders.map(forSeller), total, page: numericPage, pages: Math.ceil(total / numericLimit) }, 'Orders fetched.'));
});

// GET /api/vendor/orders/:id
export const getVendorOrderById = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) {
        idFilter.push({ _id: id });
    }

    const vendorIdsToMatch = req.user.role === 'managed_vendor'
        ? [req.user.shopId, req.user.id].filter(Boolean)
        : [req.user.id];

    const order = await Order.findOne({
        $or: idFilter,
        'vendorItems.vendorId': { $in: vendorIdsToMatch },
        awaitingPayment: { $ne: true },
    }).populate('userId', 'name email phone');
    if (!order) throw new ApiError(404, 'Order not found.');

    // Only a real courier booking: every order also has PLE's own tracking number, which is not one.
    const ownGroup = order.vendorItems.find((vi) => vendorIdsToMatch.map(String).includes(String(vi.vendorId?._id || vi.vendorId)));
    const shipment = await DeliveryShipment.findOne({
        orderId: shipmentReference(order, ownGroup),
        status: { $nin: ['failed', 'cancelled'] },
    }).select('providerName awbCode courierName status trackingUrl').lean();

    res.status(200).json(new ApiResponse(200, { ...forSeller(order), shipment }, 'Order fetched.'));
});

// PATCH /api/vendor/orders/:id/status
export const updateOrderStatus = asyncHandler(async (req, res) => {
    const { status } = req.body;
    const allowed = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) throw new ApiError(400, `Status must be one of: ${allowed.join(', ')}`);
    const transitionMap = {
        // Mirrors the vendor UI: no skipping steps (a vendor cannot jump straight to
        // "delivered" and release earnings without the shipping step), and no cancelling
        // once the parcel is out.
        pending: ['pending', 'processing', 'cancelled'],
        processing: ['processing', 'shipped', 'cancelled'],
        shipped: ['shipped', 'delivered'],
        delivered: ['delivered'],
        cancelled: ['cancelled'],
    };

    const { id } = req.params;
    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) {
        idFilter.push({ _id: id });
    }

    const vendorIdsToMatch = [
        req.user.id,
        req.user._id,
        req.user.vendorId,
        req.user.shopId,
    ].filter(Boolean).map(String);

    // The order must match the requested id AND belong to this vendor.
    // (Two `$or` keys in one object silently drop the first — use `$and`.)
    const order = await Order.findOne({
        $and: [
            { $or: idFilter },
            { 'vendorItems.vendorId': { $in: vendorIdsToMatch } },
            { awaitingPayment: { $ne: true } },
        ],
    });
    if (!order) throw new ApiError(404, 'Order not found.');

    const vendorItem = (order.vendorItems || []).find((vi) => {
        const viVid = String(vi.vendorId?._id || vi.vendorId || '');
        return vendorIdsToMatch.includes(viVid);
    });
    if (!vendorItem) throw new ApiError(404, 'Vendor order item not found.');

    const currentStatus = String(vendorItem.status || 'pending');
    const allowedNextStatuses = transitionMap[currentStatus] || [];
    if (!allowedNextStatuses.includes(status)) {
        throw new ApiError(409, `Cannot move order from ${currentStatus} to ${status}.`);
    }

    if (status === 'shipped' && order.orderType !== 'b2b') {
        await assertAndLockPreDispatchEvidenceForOrder({
            orderId: order._id,
            sellerId: req.user?.id || req.user?._id,
        });
    }

    // Update vendor items status
    order.vendorItems = (order.vendorItems || []).map((vi) => {
        const viVid = String(vi.vendorId?._id || vi.vendorId || '');
        const isMatch = vendorIdsToMatch.includes(viVid);
        return isMatch ? { ...vi.toObject(), status } : vi;
    });

    const oldStatus = order.status;
    const nextDerivedStatus = deriveTopLevelOrderStatus(order.vendorItems, status);

    if (nextDerivedStatus !== oldStatus) {
        order.status = nextDerivedStatus;
        await handleOrderStatusTransition(order, nextDerivedStatus, {
            updatedBy: req.user?.id || req.user?._id,
            updatedByRole: 'vendor',
            note: `Vendor updated status to ${status}`,
            notifyCustomer: true,
        });
        // The transition returns early without saving when the order has been at this status before
        // (e.g. back to 'pending' while another seller has not started). This seller's update must still be saved.
        if (order.isModified()) await order.save();
    } else {
        await order.save();
    }

    if (nextDerivedStatus === 'delivered') {
        createOrSyncPayoutForDeliveredOrder(order.toObject ? order.toObject() : order).catch(() => {});
    }

    const notificationTasks = [];
    if (order.userId) {
        notificationTasks.push(
            createNotification({
                recipientId: order.userId,
                recipientType: 'user',
                title: 'Order item status updated',
                message: `An item in your order ${order.orderId || order._id} is now ${status}.`,
                type: 'order',
                data: {
                    orderId: String(order.orderId || order._id),
                    status: String(status),
                    scope: 'vendor_item',
                },
            })
        );
    }

    notificationTasks.push(
        createNotification({
            recipientId: req.user.id,
            recipientType: 'vendor',
            title: 'Order status updated',
            message: `Order ${order.orderId || order._id} moved to ${status}.`,
            type: 'order',
            data: {
                orderId: String(order.orderId || order._id),
                status: String(status),
            },
        })
    );

    await Promise.allSettled(notificationTasks);

    // Vendor Notification Items 94-108: Fulfillment Progress
    sendVendorOrderProgressEmail({
        vendorId: req.user.id,
        order,
        stage: status === 'processing' ? 'packed' : (status === 'shipped' ? 'picked_up' : status),
    }).catch(err => console.error('[VendorNotification] Progress email error:', err.message));

    res.status(200).json(new ApiResponse(200, forSeller(order), 'Order status updated.'));
});

// GET /api/vendor/earnings
export const getEarnings = asyncHandler(async (req, res) => {
    const {
        page = 1,
        limit = 50,
        settlementsPage = 1,
        settlementsLimit = 50,
    } = req.query;
    const numericPage = Math.max(1, Number(page) || 1);
    const numericLimit = Math.max(1, Number(limit) || 50);
    const commissionSkip = (numericPage - 1) * numericLimit;
    const numericSettlementsPage = Math.max(1, Number(settlementsPage) || 1);
    const numericSettlementsLimit = Math.max(1, Number(settlementsLimit) || 50);
    const settlementSkip = (numericSettlementsPage - 1) * numericSettlementsLimit;

    const vendorIdsToMatch = req.user.role === 'managed_vendor'
        ? [req.user.shopId, req.user.id].filter(Boolean)
        : [req.user.id];

    const [commissionDocs, totalCommissions, settlements, totalSettlements] = await Promise.all([
        Commission.find({ vendorId: { $in: vendorIdsToMatch } })
            .populate('orderId', 'orderId status')
            .sort({ createdAt: -1 })
            .skip(commissionSkip)
            .limit(numericLimit),
        Commission.countDocuments({ vendorId: { $in: vendorIdsToMatch } }),
        Settlement.find({ vendorId: { $in: vendorIdsToMatch } })
            .sort({ createdAt: -1 })
            .skip(settlementSkip)
            .limit(numericSettlementsLimit),
        Settlement.countDocuments({ vendorId: { $in: vendorIdsToMatch } }),
    ]);
    const allCommissionsForSummary = await Commission.find({ vendorId: { $in: vendorIdsToMatch } })
        .populate('orderId', 'orderId status')
        .sort({ createdAt: -1 });

    const commissions = commissionDocs.map((doc) => {
        const commission = doc.toObject();
        const orderRef = commission.orderId?._id || commission.orderId;
        const orderDisplayId = commission.orderId?.orderId || String(orderRef || '');
        const orderStatus = String(commission.orderId?.status || '').toLowerCase();
        const effectiveStatus = orderStatus === 'cancelled' ? 'cancelled' : String(commission.status || 'pending');
        return {
            ...commission,
            orderRef,
            orderDisplayId,
            effectiveStatus,
        };
    });

    const summary = allCommissionsForSummary.reduce((acc, doc) => {
        const c = doc.toObject();
        const status = String(c.status || 'pending');
        const orderStatus = String(c.orderId?.status || '').toLowerCase();
        const effectiveStatus = orderStatus === 'cancelled' ? 'cancelled' : status;
        const earnings = Number(c.vendorEarnings || 0);
        const commissionAmount = Number(c.commission || 0);

        // Cancelled commissions should not contribute to active earnings totals.
        if (effectiveStatus !== 'cancelled') {
            acc.totalEarnings += earnings;
            acc.totalCommission += commissionAmount;
            acc.totalOrders += 1;
        }

        if (effectiveStatus === 'pending') acc.pendingEarnings += earnings;
        if (effectiveStatus === 'paid') acc.paidEarnings += earnings;
        if (effectiveStatus === 'cancelled') acc.cancelledEarnings += earnings;
        return acc;
    }, {
        totalEarnings: 0,
        pendingEarnings: 0,
        paidEarnings: 0,
        cancelledEarnings: 0,
        totalCommission: 0,
        totalOrders: 0
    });

    res.status(200).json(
        new ApiResponse(
            200,
            {
                summary,
                commissions,
                settlements,
                pagination: {
                    totalCommissions,
                    page: numericPage,
                    limit: numericLimit,
                    pages: Math.max(1, Math.ceil(totalCommissions / numericLimit)),
                },
                settlementsPagination: {
                    totalSettlements,
                    page: numericSettlementsPage,
                    limit: numericSettlementsLimit,
                    pages: Math.max(1, Math.ceil(totalSettlements / numericSettlementsLimit)),
                },
            },
            'Earnings fetched.'
        )
    );
});

// POST /api/vendor/orders/bulk
export const createBulkOrders = asyncHandler(async (req, res) => {
    const { orders } = req.body;
    if (!Array.isArray(orders) || orders.length === 0) {
        throw new ApiError(400, 'Please provide an array of orders to create.');
    }

    if (orders.length > 500) {
        throw new ApiError(400, 'Bulk order upload is limited to 500 orders per batch.');
    }

    const vendorId = req.user.id;
    const isManaged = req.user.role === 'managed_vendor';
    const shopId = req.user.shopId;
    const sellerId = isManaged ? (shopId || vendorId) : vendorId;

    // Seller record: name on the order + state for the CGST/SGST vs IGST split.
    const sellerDoc = isManaged
        ? await mongoose.model('ManagedShop').findById(shopId).select('name gst address warehouse').lean().catch(() => null)
        : await mongoose.model('Vendor').findById(vendorId)
            .select('storeName name categoryGstRates defaultGstRate defaultGstRateSet gstNumber documents.gst b2bSellingGstNumber b2bSellingState state address businessAddress')
            .lean();
    const vendorName = isManaged
        ? (sellerDoc?.name || req.user.storeName || req.user.name || 'Managed Vendor')
        : (sellerDoc?.storeName || sellerDoc?.name || 'Vendor');
    const sellerState = resolveSellerState(sellerDoc);

    // Only this seller's own products (a product id from another vendor used to reduce THEIR stock).
    const ownProductFilter = isManaged
        ? { $or: [{ shopId }, { vendorId }, { vendorUserId: vendorId }] }
        : { vendorId };
    const escapeRx = (str) => String(str).replace(/[-[\]{}()*+?.,\\^$|#\s]/g, '\\$&');

    const createdOrders = [];
    const errors = [];

    for (let index = 0; index < orders.length; index++) {
        const orderData = orders[index] || {};
        const rowNum = index + 1;

        const session = await mongoose.startSession();
        try {
            const { customer, shippingAddress, items, paymentMethod = 'cod', paymentStatus = 'pending' } = orderData;

            const custName = customer?.name || shippingAddress?.name;
            const custPhone = customer?.phone || shippingAddress?.phone;
            const custEmail = customer?.email || shippingAddress?.email;
            const addr = shippingAddress?.address;
            const city = shippingAddress?.city;
            const state = shippingAddress?.state;
            const zipCode = shippingAddress?.zipCode;

            if (!custName || !custPhone || !addr || !city || !state || !zipCode) {
                throw new Error(`Row #${rowNum}: Missing mandatory customer/shipping info (Name, Phone, Address, City, State, Pincode).`);
            }

            if (!Array.isArray(items) || items.length === 0) {
                throw new Error(`Row #${rowNum}: Order must contain at least 1 item.`);
            }

            const orderAddress = {
                name: custName,
                email: custEmail || '',
                phone: custPhone,
                address: addr,
                city,
                state,
                zipCode,
                country: shippingAddress?.country || 'India',
            };
            const buyerState = resolveBuyerState(orderAddress);
            const supplyType = determineSupplyType(sellerState, buyerState);

            // 1. Resolve every item against this seller's catalogue before touching anything.
            const formattedItems = [];
            for (const item of items) {
                const qty = Number(item?.quantity);
                if (!Number.isInteger(qty) || qty < 1) {
                    throw new Error(`Row #${rowNum}: Quantity must be a whole number of at least 1.`);
                }

                let productDoc = null;
                if (item.productId) {
                    if (!mongoose.Types.ObjectId.isValid(item.productId)) {
                        throw new Error(`Row #${rowNum}: Invalid product id.`);
                    }
                    productDoc = await Product.findOne({ _id: item.productId, ...ownProductFilter }).populate('categoryId', 'gstRate parentId');
                    if (!productDoc) throw new Error(`Row #${rowNum}: This product is not in your catalogue.`);
                } else if (item.name || item.productName) {
                    const searchName = String(item.name || item.productName).trim();
                    productDoc = await Product.findOne({ ...ownProductFilter, name: new RegExp(`^${escapeRx(searchName)}$`, 'i') })
                        .populate('categoryId', 'gstRate parentId');
                }

                // A blank/0 price in the sheet means "use my catalogue price" (it used to save the item as free).
                const typedPrice = Number(item.price);
                const rawPrice = typedPrice > 0 ? typedPrice : Number(productDoc?.price || 0);
                if (!Number.isFinite(rawPrice) || !(rawPrice > 0)) {
                    throw new Error(`Row #${rowNum}: Enter a unit price for "${item.name || item.productName || 'this item'}" (it is not in your catalogue).`);
                }

                // GST from the product's own GST settings (it used to be 0 on every bulk order).
                // Items that are not in the catalogue carry no GST, because no rate is known for them.
                const gstRate = productDoc ? resolveProductGST(productDoc, productDoc.categoryId, sellerDoc) : 0;
                const taxIncluded = productDoc ? !!productDoc.taxIncluded : false;
                const { taxableAmount, gstAmount } = calculateItemGST(rawPrice, qty, gstRate, 0, taxIncluded);

                const line = {
                    productId: productDoc?._id || null,
                    vendorId: sellerId,
                    name: item.name || item.productName || productDoc?.name || 'Bulk Order Item',
                    image: productDoc?.image || productDoc?.images?.[0] || '',
                    price: rawPrice,
                    quantity: qty,
                    variant: item.variant || {},
                    gstRate,
                    gstAmount,
                    taxableAmount,
                    taxIncluded,
                };
                applyGSTSplit(line, supplyType);
                formattedItems.push({ line, productDoc });
            }

            const lines = formattedItems.map((f) => f.line);
            const subtotal = round2(lines.reduce((sum, l) => sum + l.price * l.quantity, 0));
            const tax = round2(lines.reduce((sum, l) => sum + (l.gstAmount || 0), 0));
            const taxOnTop = round2(lines.reduce((sum, l) => sum + (l.taxIncluded ? 0 : (l.gstAmount || 0)), 0));
            const shipping = Math.max(0, Number(orderData.shipping || 0));
            const discount = Math.max(0, Number(orderData.discount || 0));
            const gst = summarizeGST(lines);

            const vendorGroup = {
                vendorId: sellerId,
                vendorName,
                items: lines,
                subtotal,
                shipping,
                tax,
                discount,
                status: 'pending',
                sellerState: sellerState?.name,
                sellerStateCode: sellerState?.code,
                supplyType,
                cgst: gst.cgst,
                sgst: gst.sgst,
                igst: gst.igst,
            };

            const validPaymentMethod = ['card', 'cash', 'bank', 'wallet', 'upi', 'cod'].includes(String(paymentMethod).toLowerCase())
                ? String(paymentMethod).toLowerCase()
                : 'cod';

            let newOrder;
            // 2. Stock and the order are saved together: a failed row changes nothing
            //    (stock used to be taken first and lost if the row then failed).
            await session.withTransaction(async () => {
                for (const { line, productDoc } of formattedItems) {
                    if (!productDoc) continue;
                    const updated = await Product.findOneAndUpdate(
                        { _id: productDoc._id, stockQuantity: { $gte: line.quantity } },
                        { $inc: { stockQuantity: -line.quantity } },
                        { new: true, session }
                    );
                    if (!updated) {
                        // (it used to drop stock to 0 and accept the order anyway)
                        throw new Error(`Row #${rowNum}: Not enough stock for ${productDoc.name} (available: ${productDoc.stockQuantity ?? 0}).`);
                    }
                    const nextStock = updated.stockQuantity <= 0
                        ? 'out_of_stock'
                        : (updated.stockQuantity <= (updated.lowStockThreshold || 5) ? 'low_stock' : 'in_stock');
                    await Product.updateOne({ _id: updated._id }, { $set: { stock: nextStock } }, { session });
                }

                [newOrder] = await Order.create([{
                    orderId: `ORD-BLK-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}-${rowNum}`,
                    guestInfo: { name: custName, phone: custPhone, email: custEmail || '' },
                    items: lines,
                    vendorItems: [vendorGroup],
                    shippingAddress: orderAddress,
                    paymentMethod: validPaymentMethod,
                    paymentStatus: paymentStatus === 'paid' ? 'paid' : 'pending',
                    status: 'pending',
                    subtotal,
                    shipping,
                    tax,
                    taxBreakdown: gst,
                    placeOfSupply: buyerState ? { state: buyerState.name, code: buyerState.code } : undefined,
                    discount,
                    total: Math.max(0, round2(subtotal + taxOnTop + shipping - discount)),
                }], { session });
            });

            createdOrders.push({
                row: rowNum,
                orderId: newOrder.orderId,
                id: newOrder._id,
                customer: custName,
                total: newOrder.total,
            });
        } catch (err) {
            errors.push({
                row: rowNum,
                message: err.message || `Error processing row #${rowNum}`,
            });
        } finally {
            await session.endSession();
        }
    }

    res.status(200).json(
        new ApiResponse(
            200,
            {
                totalAttempted: orders.length,
                successCount: createdOrders.length,
                failedCount: errors.length,
                createdOrders,
                errors,
            },
            `Bulk order creation completed. Created: ${createdOrders.length}, Failed: ${errors.length}.`
        )
    );
});

// POST /api/vendor/orders/:id/shiprocket-shipment
export const createShiprocketShipment = asyncHandler(async (req, res) => {
    const { id } = req.params;

    const idFilter = [{ orderId: id }];
    if (mongoose.Types.ObjectId.isValid(id)) {
        idFilter.push({ _id: id });
    }

    const vendorIdsToMatch = req.user.role === 'managed_vendor'
        ? [req.user.shopId, req.user.id].filter(Boolean)
        : [req.user.id];

    const order = await Order.findOne({
        $or: idFilter,
        'vendorItems.vendorId': { $in: vendorIdsToMatch },
        awaitingPayment: { $ne: true },
    });

    if (!order) throw new ApiError(404, 'Order not found or does not belong to your store.');
    if (order.paymentPlan && order.paymentStatus !== 'paid') {
        throw new ApiError(409, 'This order can be shipped once the buyer has paid in full.');
    }

    const vendorItem = order.vendorItems.find((vi) =>
        vendorIdsToMatch.map(String).includes(String(vi.vendorId?._id || vi.vendorId))
    );

    const currentStatus = String(vendorItem?.status ?? order.status ?? 'pending').toLowerCase();
    if (!['pending', 'processing', 'shipped'].includes(currentStatus)) {
        throw new ApiError(400, `Order must be in 'pending', 'processing', or 'shipped' status to create a shipment. Current: ${currentStatus}`);
    }

    const shippingAddr = order.shippingAddress || {};
    const items = vendorItem?.items?.length ? vendorItem.items : (order.items || []);

    const shipmentContext = {
        preferredProvider: 'shiprocket',
        orderId: shipmentReference(order, vendorItem),
        orderMongoId: order._id,
        vendorId: vendorItem?.vendorId,
        // Each seller's parcel is collected from their own address.
        pickupLocation: await resolvePickupLocation(vendorItem?.vendorId),
        splitOrder: isSplitOrder(order),
        orderDate: order.createdAt,
        billingAddress: {
            name: shippingAddr.name || shippingAddr.fullName || order.guestInfo?.name || 'Customer',
            address: shippingAddr.address || shippingAddr.street || 'Address',
            city: shippingAddr.city || 'City',
            state: shippingAddr.state || 'State',
            zipCode: shippingAddr.zipCode || shippingAddr.pincode || '110001',
            country: shippingAddr.country || 'India',
            email: shippingAddr.email || order.guestInfo?.email || 'customer@example.com',
            phone: shippingAddr.phone || order.guestInfo?.phone || '9999999999',
        },
        shippingAddress: {
            name: shippingAddr.name || shippingAddr.fullName || order.guestInfo?.name || 'Customer',
            address: shippingAddr.address || shippingAddr.street || 'Address',
            city: shippingAddr.city || 'City',
            state: shippingAddr.state || 'State',
            zipCode: shippingAddr.zipCode || shippingAddr.pincode || '110001',
            country: shippingAddr.country || 'India',
            email: shippingAddr.email || order.guestInfo?.email || 'customer@example.com',
            phone: shippingAddr.phone || order.guestInfo?.phone || '9999999999',
        },
        orderItems: items.map((item, idx) => ({
            name: item.name || `Item ${idx + 1}`,
            sku: item.sku || item.productId || `SKU-${idx + 1}`,
            quantity: item.quantity || 1,
            price: item.price || 0,
            discount: item.discount || 0,
            tax: item.tax || 0,
            hsn: item.hsn || '',
            productId: item.productId,
        })),
        paymentMethod: isCashOnDelivery(order) ? 'COD' : 'Prepaid',
        // Shiprocket's sub_total is what the courier collects on COD, so it must be the full amount.
        subtotal: vendorShipmentAmount(order, vendorItem),
    };

    const { shipment, result } = await createShipment(shipmentContext);

    res.status(200).json(
        new ApiResponse(200, {
            shipmentId: shipment?._id,
            awbCode: result?.awbCode || null,
            trackingNumber: result?.awbCode || result?.externalShipmentId || null,
            trackingUrl: result?.trackingUrl || null,
            courierName: result?.courierName || null,
            shiprocketOrderId: result?.shiprocketOrderId || null,
            status: shipment?.status || 'created',
        }, 'Shiprocket shipment created successfully.')
    );
});
