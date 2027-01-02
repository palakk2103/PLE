// Delivery is day one. India uses a fixed UTC+05:30 offset.
const IST_OFFSET = 330 * 60 * 1000;
export function returnWindowEnd(deliveredAt, days = 7) {
  const local = new Date(new Date(deliveredAt).getTime() + IST_OFFSET);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + Number(days)) - IST_OFFSET - 1);
}

export function recordedDeliveryTime(order) {
  return order.deliveredAt || order.statusHistory?.find(entry => entry.status === 'delivered')?.timestamp;
}
