/** An online order whose money has not arrived: it must not be shown as confirmed. */
export const isAwaitingPayment = (order) =>
  String(order?.status || '').toLowerCase() === 'pending' &&
  ['pending', 'failed'].includes(String(order?.paymentStatus || '').toLowerCase()) &&
  ['card', 'mixed', 'online', 'upi', 'razorpay'].includes(String(order?.paymentMethod || '').toLowerCase());

/** Cancelled before any money arrived: it was never an order, so no progress, tracking or invoice. */
export const wasNeverPaid = (order) =>
  String(order?.status || '').toLowerCase() === 'cancelled' &&
  isAwaitingPayment({ ...order, status: 'pending' });
