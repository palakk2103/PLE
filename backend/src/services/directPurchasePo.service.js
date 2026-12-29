import PurchaseOrder from '../models/PurchaseOrder.model.js';
import Order from '../models/Order.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import ManagedShop from '../models/ManagedShop.model.js';

/**
 * Purchase Orders for B2B purchases that are paid through an Order (cart checkout and Source Now).
 * RFQ purchases get their PO when the quotation is confirmed (see rfq.controller.js).
 */

const NA = 'Not available';

const PO_PAYMENT_METHODS = { card: 'Card', upi: 'UPI', netbanking: 'NetBanking', wallet: 'NetBanking' };

const poPaymentMethod = (order) =>
    PO_PAYMENT_METHODS[order.paymentDetails?.paymentMethod] || PO_PAYMENT_METHODS[order.paymentMethod] || 'None';

const poStatus = (order) =>
    order.status === 'cancelled' ? 'Cancelled' : (order.status === 'delivered' ? 'Completed' : 'Approved');

const formatAddress = (a) =>
    a ? [a.address, a.city, a.state].filter(Boolean).join(', ') + (a.zipCode ? ` - ${a.zipCode}` : '') : '';

// A seller id on an order is either a Vendor or a PLE-managed shop (which has no vendor account).
const resolveSeller = async (group, session) => {
    const vendor = await Vendor.findById(group.vendorId).session(session);
    const shop = vendor ? null : await ManagedShop.findById(group.vendorId).session(session);
    const storeName = vendor?.storeName || shop?.name || group.vendorName || 'Vendor Store';
    return {
        sellerType: shop ? 'admin' : 'vendor',
        vendorId: shop ? undefined : group.vendorId,
        vendorDetails: {
            storeName,
            name: vendor?.name || storeName,
            email: vendor?.email || NA,
            phone: vendor?.phone || NA,
        },
    };
};

/**
 * Creates the missing PO (one per order line) if the buyer belongs to a B2B company.
 * Safe to call more than once: the PO number is derived from the order line, so it cannot be issued twice.
 */
export const ensurePurchaseOrdersForOrder = async (order, { session = null } = {}) => {
    if (!order?.vendorItems?.length) return;
    // A SourceNow purchase already has its PO, issued at mutual confirmation: never issue a second one.
    if (order.requestProductId && await PurchaseOrder.exists({ productRequestId: order.requestProductId, sourceType: 'SourceNow' }).session(session)) return;

    let companyId = order.companyId;
    if (!companyId && order.userId) {
        const buyer = await User.findById(order.userId).select('companyId').session(session);
        companyId = buyer?.companyId;
    }
    if (!companyId) return;

    const existing = await PurchaseOrder.find({ orderId: order._id }).select('poNumber').session(session);

    const orderDate = order.createdAt ? new Date(order.createdAt) : new Date();
    const prefix = `PO-${orderDate.toISOString().slice(0, 10).replace(/-/g, '')}-${String(order._id).slice(-8).toUpperCase()}`;
    const existingNumbers = new Set(existing.map((po) => po.poNumber));
    // POs issued before this numbering scheme already cover the whole order.
    if (existing.some((po) => !po.poNumber.startsWith(prefix))) return;

    const company = await B2BCompany.findById(companyId).session(session);
    if (!company) return;

    const address = order.shippingAddress;
    let line = 0;
    for (const group of order.vendorItems) {
        let seller = null;
        for (const item of group.items) {
            line += 1;
            const poNumber = `${prefix}-${line}`;
            if (existingNumbers.has(poNumber)) continue;
            seller = seller || await resolveSeller(group, session);

            const gross = item.price * item.quantity;
            const tax = item.gstAmount || 0;
            const subtotal = item.taxableAmount || gross;

            await PurchaseOrder.create([{
                poNumber,
                companyId: company._id,
                orderId: order._id,
                orderNumber: order.orderId,
                sourceType: 'DirectPurchase',
                companyDetails: {
                    name: company.companyName || address?.name || 'B2B Procurement Buyer',
                    email: company.businessEmail || address?.email || NA,
                    phone: company.businessPhone || address?.phone || NA,
                    address: company.companyAddress || formatAddress(address) || NA,
                    gstin: company.gstNumber || '',
                },
                ...seller,
                productId: item.productId,
                productDetails: {
                    name: item.name,
                    qty: item.quantity,
                    unitPrice: item.price,
                    totalPrice: gross,
                },
                terms: {
                    warranty: 'Standard Warranty',
                    paymentTerms: order.paymentMethod === 'wallet'
                        ? 'Wallet Paid'
                        : (order.orderType === 'product_request' ? 'Source Now (Online Payment)' : 'Direct B2B Checkout'),
                    deliveryTerms: 'Standard Delivery',
                    termsConditions: 'Direct Wholesale Order from Platform.',
                },
                // Taxable value + GST holds for both tax-inclusive and tax-exclusive prices.
                pricing: { subtotal, tax, total: Math.round((subtotal + tax) * 100) / 100 },
                deliveryInformation: {
                    expectedDeliveryDate: order.estimatedDelivery,
                    shippingAddress: formatAddress(address) || company.companyAddress || NA,
                },
                status: poStatus(order),
                paymentStatus: order.paymentStatus === 'paid' ? 'Paid' : 'Unpaid',
                paymentMethod: poPaymentMethod(order),
                createdAt: orderDate,
            }], { session });
        }
    }
};

/** Call once an online payment is verified: issues any missing PO and marks the order's POs as paid. */
export const syncPurchaseOrdersAfterPayment = async (order) => {
    await ensurePurchaseOrdersForOrder(order);
    await PurchaseOrder.updateMany(
        { orderId: order._id, paymentStatus: { $ne: 'Paid' } },
        {
            $set: {
                paymentStatus: 'Paid',
                paymentMethod: poPaymentMethod(order),
                'paymentDetails.transactionId': order.paymentDetails?.razorpayPaymentId,
                'paymentDetails.paidAt': new Date(),
            },
        }
    );
};

/** Backfills POs for a company's earlier orders. One bad order must not block the rest. */
export const backfillCompanyPurchaseOrders = async (companyId, userIds) => {
    const orders = await Order.find({ $or: [{ companyId }, { userId: { $in: userIds } }] }).lean();
    for (const order of orders) {
        const paid = order.paymentStatus === 'paid';
        // Source Now is a purchase only once paid; a cancelled order that was never paid is not one at all.
        if (!paid && (order.orderType === 'product_request' || order.status === 'cancelled')) continue;
        try {
            await ensurePurchaseOrdersForOrder({ ...order, companyId });
        } catch (err) {
            console.error(`Error creating PO for order ${order.orderId}:`, err.message);
        }
    }
};
