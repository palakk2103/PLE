import { openUrl } from '../router';

/**
 * What tapping a push does on this phone.
 *
 * A push's `data` may carry a `link` (a /vendor/... page or a full URL to
 * the site): the router resolves it to the native screen. Otherwise the type
 * and ids pick the page, and anything else opens the vendor notifications.
 */

const SITE = /^https?:\/\/(www\.)?(peoplesleagueofelectronics|plebusiness)\.com/i;

function linkFor(data = {}) {
  const raw = data.link || data.url || data.actionUrl || '';
  if (raw) return String(raw).replace(SITE, '') || '/home';
  if (data.kind === 'new_order' || ((data.type === 'order' || data.type === 'new_order') && (data.orderId || data.dbOrderId))) {
    return data.orderId || data.dbOrderId ? `/vendor/orders/${data.orderId || data.dbOrderId}` : '/vendor/orders/all-orders';
  }
  if (data.threadId) return `/vendor/chat?threadId=${data.threadId}`;
  if (data.type === 'consumer_rfq' && data.id) return `/vendor/consumer-rfqs/${data.id}`;
  return '';
}

/** Open the push's page. Returns false when the app has nothing to open. */
export function openPushLink(data = {}) {
  const link = linkFor(data);
  if (link && openUrl(link)) return true;
  return openUrl('/vendor/notifications');
}

/** Firebase's background handler (index.js): new orders ring; Android shows the rest itself. */
export { handleBackgroundOrderPush as handleBackgroundMessage } from './orderAlerts';
