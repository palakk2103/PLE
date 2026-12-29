/**
 * Where a customer notification should take the reader, or null when there is nothing to open.
 */
export const getNotificationPath = (notification, user) => {
  const data = notification?.data || {};
  const text = `${notification?.title || ''} ${notification?.message || ''}`;
  const isCompanyAdmin = Boolean(user?.isCompanyAdmin || user?.role === 'b2bAdmin');
  const isBusiness = isCompanyAdmin || Boolean(user?.companyId) || ['b2bEmployee', 'b2b'].includes(user?.role);

  if (data.threadId) return `/chat/vendor/${data.threadId}`;

  const link = data.actionUrl || data.link;
  if (link) return link;

  if (data.kind === 'company_po') {
    return isCompanyAdmin ? '/b2b-dashboard/company-pos' : '/b2b-dashboard/po-requests';
  }
  if (data.returnId) return `/returns/${data.returnId}`;
  if (data.multiRfqId) return `/b2b-dashboard/multi-rfqs/${data.multiRfqId}`;
  if (data.orderId) return `/orders/${data.orderId}`;

  if (data.rfqId) {
    const id = data.id || data.rfqId;
    if (!isBusiness) return `/consumer-rfqs/${id}`;
    return String(data.rfqId).startsWith('DRFQ') ? `/b2b-dashboard/direct-rfqs/${id}` : `/b2b-dashboard/rfqs/${id}`;
  }

  if (data.ticketId) return '/support-tickets';

  const productRequestId = data.onModel === 'ProductRequest' ? data.relatedId : data.requestId && !data.requestNumber ? data.requestId : null;
  if (productRequestId) return `/product-requests/${productRequestId}`;

  if (notification?.type === 'payment' || /wallet/i.test(text)) return '/wallet';
  if (/account deletion/i.test(text)) return '/profile?tab=personal';
  return null;
};
