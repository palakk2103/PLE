/**
 * How the web vendor order pages read an order: the part that belongs to
 * this vendor (`vendorItems` entry), its status and subtotal, and the order
 * type badge.
 */

export const vendorIdsOf = (vendor) => [
  vendor?.id?.toString(),
  vendor?._id?.toString(),
  vendor?.shopId?.toString(),
  vendor?.shopId?._id?.toString(),
].filter(Boolean);

export function vendorItemOf(order, ids) {
  if (!order?.vendorItems || !Array.isArray(order.vendorItems)) return null;
  return order.vendorItems.find((vi) => ids.includes((vi.vendorId?._id || vi.vendorId)?.toString()))
    || (order.vendorItems.length === 1 ? order.vendorItems[0] : null);
}

export const orderStatusOf = (order, ids) => vendorItemOf(order, ids)?.status ?? order.status ?? 'pending';

export const vendorSubtotalOf = (order, ids) => vendorItemOf(order, ids)?.subtotal ?? order.total ?? order.totalAmount ?? 0;

export const orderTypeOf = (o) => o.orderType || (o.requestProductId ? 'product_request' : (o.rfqId ? 'rfq' : (o.isB2b ? 'b2b' : 'b2c')));

export const ORDER_TYPE_BADGE = {
  b2c: { label: 'B2C', tone: 'green' },
  b2b: { label: 'B2B', tone: 'yellow' },
  product_request: { label: 'Product Req', tone: 'blue' },
  rfq: { label: 'RFQ', tone: 'purple' },
};

/** How the customer is paying: cash on delivery, or online (with the method used). */
export const paymentOf = (order) => {
  const method = String(order?.paymentMethod || '').toLowerCase();
  const status = String(order?.paymentStatus || 'pending').toLowerCase();
  const isCod = method === 'cod' || method === 'cash';
  const names = { card: 'Card', upi: 'UPI', bank: 'Bank', wallet: 'Wallet' };
  const label = !method ? 'N/A' : isCod ? 'COD' : `Online${names[method] ? ` (${names[method]})` : ''}`;
  return { isCod, label, status };
};

/** A company-PO order waits for the buyer's PO to be accepted. */
export const isPoRejected = (order, status) => Boolean(order.companyPo?.reviewStatus === 'rejected' && !['cancelled', 'canceled'].includes(status));

export const STATUS_OPTIONS = [
  { value: 'all', label: 'All Status' },
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

export const TYPE_OPTIONS = [
  { value: 'all', label: 'All Types' },
  { value: 'b2c', label: 'B2C Orders' },
  { value: 'b2b', label: 'B2B Wholesale' },
  { value: 'product_request', label: 'Source Now' },
  { value: 'rfq', label: 'RFQ Orders' },
];
