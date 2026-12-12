import { PermissionsAndroid, Platform, TurboModuleRegistry } from 'react-native';

/**
 * Native FCM — the counterpart of the web's `services/firebase.js`.
 *
 * Firebase only initialises when `android/app/google-services.json` was
 * present at build time. Without it every call here quietly does nothing, as
 * the web does when the browser refuses notifications: the in-app bell keeps
 * working, there are just no system notifications.
 */

let messagingModule = null;

function messaging() {
  if (messagingModule) return messagingModule;
  /*
   * Ask the native side first. When Firebase is not linked into the build,
   * requiring the JS package throws "Native module NativeRNFBTurboApp is not
   * registered" while the module loads — and React Native treats a failed
   * module load as fatal, so the try/catch below cannot save it. That is what
   * crashed the app the moment notification permission was granted.
   */
  if (!TurboModuleRegistry.get('NativeRNFBTurboApp')) return null;
  try {
    // Required lazily: a build without Firebase config must still boot.
    const { getApp } = require('@react-native-firebase/app');
    const m = require('@react-native-firebase/messaging');
    const app = getApp();
    messagingModule = { m, instance: m.getMessaging(app) };
  } catch {
    messagingModule = null;
  }
  return messagingModule;
}

/** Android 13+ asks for notifications at runtime; older versions grant at install. */
async function ensurePermission() {
  if (Platform.OS !== 'android' || Platform.Version < 33) return true;
  const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

/** This device's FCM token, or null when push is unavailable or refused. */
export async function requestPushToken() {
  const fm = messaging();
  if (!fm) return null;
  if (!(await ensurePermission())) return null;
  try {
    return await fm.m.getToken(fm.instance);
  } catch {
    return null;
  }
}

/** Run `handler` for pushes that arrive while the app is open. Returns an unsubscribe. */
export function onForegroundPush(handler) {
  const fm = messaging();
  if (!fm) return () => {};
  try {
    return fm.m.onMessage(fm.instance, handler);
  } catch {
    return () => {};
  }
}

/**
 * Run `handler(data)` when the rep taps a system notification — both when the
 * app was in the background and when the tap launched it. `data` is the
 * push's data block (the server puts `link`, `leadId`, `visitId` there).
 */
export function onPushOpened(handler) {
  const fm = messaging();
  if (!fm) return () => {};
  let off = () => {};
  try {
    off = fm.m.onNotificationOpenedApp(fm.instance, (msg) => handler(msg?.data || {}));
    fm.m.getInitialNotification(fm.instance).then((msg) => { if (msg) handler(msg.data || {}); }).catch(() => {});
  } catch { /* push unavailable */ }
  return () => { try { off(); } catch { /* already gone */ } };
}

/** Forget this device's token locally, so the next sign-in gets a fresh one. */
export async function deletePushToken() {
  const fm = messaging();
  if (!fm) return;
  try { await fm.m.deleteToken(fm.instance); } catch { /* already gone */ }
}
