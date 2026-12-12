import api from '../shared/utils/api';
import { requestPushToken, onForegroundPush, deletePushToken } from './push';

/**
 * The web's services/pushNotificationService.js, on native FCM.
 *
 * Same functions, same server contract: the device token goes to
 * POST /fcm-tokens/save, here with `platform: 'app'` so the server files it
 * under the account's mobile tokens (fcmTokenMobile), as the old Play app did.
 */

const TOKEN_KEY = 'fcm_token_app';

/** Nothing to set up natively (the web registers its service worker here). */
export async function initializePushNotifications() {
  return true;
}

/** Ask for permission (Android 13+), read this phone's token and save it on the account. */
export async function registerFCMToken(forceUpdate = false, authToken) {
  const token = await requestPushToken();
  if (!token) return null;
  const saved = localStorage.getItem(TOKEN_KEY);
  if (!forceUpdate && saved === token) return token;
  await api.post('/fcm-tokens/save', { token, platform: 'app' }, {
    silent: true,
    skipErrorToast: true,
    ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
  });
  localStorage.setItem(TOKEN_KEY, token);
  return token;
}

/**
 * Detach this phone from the account that is signing out, so the next person
 * to sign in here does not receive the previous one's pushes. Best-effort.
 */
export async function unregisterFCMToken(authToken) {
  const saved = localStorage.getItem(TOKEN_KEY);
  if (!saved) return;
  try {
    await api.delete('/fcm-tokens/remove', {
      // Sign-out clears the session at once: the caller hands over its token first.
      ...(authToken ? { headers: { Authorization: `Bearer ${authToken}` } } : {}),
      data: { token: saved, platform: 'app' },
      silent: true,
      skipErrorToast: true,
    });
  } catch {
    /* already gone, or the session has ended */
  }
  localStorage.removeItem(TOKEN_KEY);
  await deletePushToken();
}

/** `handler(payload)` for pushes that arrive while the app is open. Returns an unsubscribe. */
export function setupForegroundNotificationHandler(handler) {
  return onForegroundPush((msg) => handler({
    notification: {
      title: msg?.notification?.title || msg?.data?.title || '',
      body: msg?.notification?.body || msg?.data?.body || '',
    },
    data: msg?.data || {},
  }));
}
