import { TurboModuleRegistry } from 'react-native';

/**
 * New-order alerts, as the old PLE Vendor app (Flutter) did them: a "New Order
 * Alerts" channel with the order ringtone (res/raw/order_ringtone.mp3), and an
 * insistent notification that keeps ringing until it is opened or dismissed.
 *
 * The channel id is the old app's, so a phone updating from it keeps the
 * seller's choice for that channel (Android never changes a channel once made).
 */
export const ORDER_CHANNEL_ID = 'critical_order_alerts_v7';
const SOUND = 'order_ringtone';

function notifeeModule() {
  // notifee is linked into the build; guard anyway so a JS-only reload never crashes.
  if (!TurboModuleRegistry.get('NotifeeApiModule') && !require('react-native').NativeModules.NotifeeApiModule) return null;
  try {
    return require('@notifee/react-native');
  } catch {
    return null;
  }
}

/** The old app's test: the push's type, or its title, says it is a new order. */
export function isNewOrderNotification(data = {}) {
  const type = String(data.type || data.notification_type || data.click_action || data.event || '').toLowerCase().trim();
  const title = String(data.title || '').toLowerCase().trim();
  const body = String(data.body || '').toLowerCase().trim();
  if (title.includes('rider arrived') || body.includes('rider arrived')) return false;
  if (['new order', 'new delivery order', 'order received', 'naya order'].some((k) => title.includes(k))) return true;
  return ['new_order', 'new-order', 'neworder', 'create_order', 'order_placed'].includes(type);
}

/** Creates the channel (Android ignores a repeat). Call before posting to it. */
export async function ensureOrderChannel() {
  const mod = notifeeModule();
  if (!mod) return false;
  const { default: notifee, AndroidImportance, AndroidVisibility } = mod;
  await notifee.createChannel({
    id: ORDER_CHANNEL_ID,
    name: 'New Order Alerts',
    description: 'Urgent notifications for new orders',
    importance: AndroidImportance.HIGH,
    sound: SOUND,
    vibration: true,
    lights: true,
    lightColor: '#FF0000',
    badge: true,
    visibility: AndroidVisibility.PUBLIC,
  });
  return true;
}

const orderKey = (data) => String(data.orderId || data.order_id || data.dbOrderId || data.id || data.title || Date.now());
export const orderNotificationId = (data = {}) => `order-${orderKey(data)}`;

/**
 * Posts the ringing notification. `loop` repeats the sound until it is
 * opened (the old app's FLAG_INSISTENT); the popup in the app turns it off.
 */
export async function showOrderAlert({ title, body, data = {}, loop = true }) {
  const mod = notifeeModule();
  if (!mod || !(await ensureOrderChannel())) return null;
  const { default: notifee, AndroidImportance, AndroidVisibility, AndroidStyle } = mod;
  const id = orderNotificationId(data);
  const text = body || (data.orderId ? `Order ID: ${data.orderId}` : 'You have a new order');
  const stringData = Object.fromEntries(Object.entries({ ...data, kind: 'new_order' }).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
  await notifee.displayNotification({
    id,
    title: title || 'New Order Received',
    body: text,
    data: stringData,
    android: {
      channelId: ORDER_CHANNEL_ID,
      smallIcon: 'ic_stat_notify',
      color: '#AE020B',
      importance: AndroidImportance.HIGH,
      visibility: AndroidVisibility.PUBLIC,
      sound: SOUND,
      loopSound: loop,
      autoCancel: true,
      showTimestamp: true,
      ticker: 'New order received',
      style: { type: AndroidStyle.BIGTEXT, text },
      pressAction: { id: 'default', launchActivity: 'default' },
    },
  });
  return id;
}

/** Stops the ringing for one order (accepted, rejected or dismissed in the app). */
export async function clearOrderAlert(data = {}) {
  const mod = notifeeModule();
  if (!mod) return;
  try { await mod.default.cancelNotification(orderNotificationId(data)); } catch { /* already gone */ }
}

/** The page a tapped order alert opens. */
export const orderAlertLink = (data = {}) => (data.orderId || data.dbOrderId ? `/vendor/orders/${data.orderId || data.dbOrderId}` : '/vendor/orders/all-orders');

/**
 * Firebase background handler. Android has already shown a push that carries a
 * `notification` block, silently, on the default channel; for a new order the
 * old app removed that one and posted the ringing alert instead. Same here.
 */
export async function handleBackgroundOrderPush(message) {
  const data = { ...(message?.data || {}) };
  data.title = message?.notification?.title || data.title || '';
  data.body = message?.notification?.body || data.body || data.message || '';
  if (!isNewOrderNotification(data)) return;
  if (message?.notification) {
    await new Promise((r) => setTimeout(r, 400)); // let Android finish showing its copy first
    try { await notifeeModule()?.default.cancelDisplayedNotifications(); } catch { /* nothing shown */ }
  }
  await showOrderAlert({ title: data.title, body: data.body, data });
}

/**
 * notifee's background event handler (index.js): a tap on an order alert while
 * the app is in the background. The app opens; App.jsx routes the tap.
 */
export function registerNotifeeBackgroundHandler() {
  const mod = notifeeModule();
  if (!mod) return;
  mod.default.onBackgroundEvent(async () => {});
}
