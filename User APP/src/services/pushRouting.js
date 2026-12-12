import { openUrl } from '../router';

/**
 * What tapping a push does on this phone.
 *
 * The server's pushes (backend utils/pushNotificationHelper.js) carry
 * `data: { type, link, …ids }`, where `link` is a storefront URL such as
 * `/orders/PLE123`. The router resolves those to native screens, so a tap
 * opens the same page it opens on the website. A full URL to the site works
 * too; anything the app has no screen for opens Notifications.
 */

const SITE = /^https?:\/\/(www\.)?(peoplesleagueofelectronics|plebusiness)\.com/i;

function linkFor(data = {}) {
  const raw = data.link || data.url || data.actionUrl || '';
  if (raw) return String(raw).replace(SITE, '') || '/home';
  if (data.type === 'order' && data.orderId) return `/orders/${data.orderId}`;
  if (data.type === 'wallet_request') return '/b2b-dashboard/wallet-requests';
  return '';
}

/** Open the push's page. Returns false when the app has nothing to open. */
export function openPushLink(data = {}) {
  const link = linkFor(data);
  if (link && openUrl(link)) return true;
  return openUrl('/notifications');
}

/** Firebase's background handler (index.js): Android shows these pushes itself. */
export async function handleBackgroundMessage() {}
