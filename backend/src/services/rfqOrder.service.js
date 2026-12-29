/**
 * The fulfilment order created when a company approves an RFQ quotation, so RFQ purchases are
 * tracked, delivered, cancelled and charged to a company PO exactly like any other purchase.
 *
 * Payment is online (rfqPayment.service.js). Until then the order is `awaitingPayment`.
 */
import Order from '../models/Order.model.js';
import Product from '../models/Product.model.js';
import ManagedShop from '../models/ManagedShop.model.js';
import { generateOrderId } from '../utils/generateOrderId.js';
import { generateTrackingNumber } from '../utils/generateTrackingNumber.js';
import { companyPoForPurchase } from './companyPoOrder.service.js';
import ApiError from '../utils/ApiError.js';

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const companyShippingAddress = (company) => ({
    name: company.companyName,
    email: company.businessEmail,
    phone: company.businessPhone,
    address: company.companyAddress,
    city: company.addressDetails?.city,
    state: company.addressDetails?.state,
    zipCode: company.addressDetails?.pincode,
    country: company.addressDetails?.country || 'India',
});

/** Takes what stock there is (RFQ quantities may exceed it) and returns how much was taken. */
export const takeStock = async (productId, quantity, session) => {
    const product = await Product.findById(productId).select('stockQuantity lowStockThreshold').session(session);
    if (!product) return 0;
    const taken = Math.min(quantity, Math.max(0, product.stockQuantity || 0));
    if (taken > 0) {
        const left = product.stockQuantity - taken;
        await Product.updateOne(
            { _id: productId },
            { $set: { stockQuantity: left, stock: left <= 0 ? 'out_of_stock' : (left <= (product.lowStockThreshold || 0) ? 'low_stock' : 'in_stock') } },
            { session }
        );
    }
    return taken;
};

/**
 * Must run inside the approval transaction. `product` is the RFQ's catalogue product (or null for a
 * custom item) and `vendor` the selling vendor (null when PLE is the seller).
 */
export const createRfqOrder = async ({ rfq, quote, pricing, company, product, vendor, approver, companyPoId, session }) => {
    // A courier cannot be booked without these, so this is asked for now and not discovered after payment.
    const shippingAddress = companyShippingAddress(company);
    const missing = [['city', 'city'], ['state', 'state'], ['zipCode', 'PIN code']]
        .filter(([key]) => !String(shippingAddress[key] || '').trim())
        .map(([, label]) => label);
    if (missing.length) {
        throw new ApiError(400, `Your company's delivery address is incomplete (${missing.join(', ')} missing). Add it in Company Profile, then approve again.`);
    }

    const orderId = generateOrderId();
    const sellerShop = vendor ? null : (
        (product?.shopId ? await ManagedShop.findById(product.shopId).session(session) : null)
        || await ManagedShop.findOne({ name: 'PLE Shop' }).session(session)
    );
    const sellerId = vendor?._id || sellerShop?._id;
    const sellerName = vendor ? (vendor.storeName || vendor.name) : (sellerShop?.name || quote.vendorName);

    // The PO is checked and reserved first, so a PO problem stops the approval before anything changes.
    const companyPo = await companyPoForPurchase({
        poId: companyPoId,
        userId: approver,
        amount: pricing.total,
        lines: [{ vendorId: sellerId, categoryId: product?.categoryId?._id || product?.categoryId, categoryName: product?.categoryId?.name }],
        orderRef: orderId,
        session,
    });

    const stockDeducted = 0; // taken when the order is paid
    const item = {
        productId: product?._id,
        vendorId: sellerId,
        name: product?.name || rfq.customProductName || 'Product',
        image: product?.image,
        price: round2(pricing.subtotal / rfq.quantity),
        quantity: rfq.quantity,
        gstRate: pricing.subtotal ? round2((pricing.tax / pricing.subtotal) * 100) : 0,
        gstAmount: pricing.tax,
        taxableAmount: pricing.subtotal,
        taxIncluded: false,
        stockDeducted,
    };

    const [order] = await Order.create([{
        orderId,
        userId: approver,
        companyId: company._id,
        items: [item],
        vendorItems: [{ vendorId: sellerId, vendorName: sellerName, items: [item], subtotal: pricing.subtotal, shipping: 0, tax: pricing.tax, discount: 0, status: 'pending' }],
        shippingAddress,
        paymentMethod: 'card',
        paymentStatus: 'pending',
        awaitingPayment: true,
        subtotal: pricing.subtotal,
        shipping: 0,
        tax: pricing.tax,
        discount: 0,
        total: pricing.total,
        status: 'pending',
        estimatedDelivery: rfq.expectedDeliveryDate,
        trackingNumber: generateTrackingNumber(),
        orderType: 'rfq',
        rfqId: rfq._id,
        companyPo,
    }], { session });
    return order;
};
