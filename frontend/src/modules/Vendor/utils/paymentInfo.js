/** How the customer is paying: cash on delivery, or online (with the method used). */
export const paymentOf = (order) => {
  const method = String(order?.paymentMethod || '').toLowerCase();
  const status = String(order?.paymentStatus || 'pending').toLowerCase();
  const isCod = method === 'cod' || method === 'cash';
  const names = { card: 'Card', upi: 'UPI', bank: 'Bank', wallet: 'Wallet' };
  const label = !method ? 'N/A' : isCod ? 'COD' : `Online${names[method] ? ` (${names[method]})` : ''}`;
  return { isCod, label, status };
};
