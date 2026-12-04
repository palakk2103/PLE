/**
 * The few browser globals the web user module's services and stores lean on,
 * so they can be ported with their logic intact:
 *
 *   localStorage    → the app's synchronous storage cache (persisted to disk)
 *   sessionStorage  → in memory, gone when the app process ends (as a tab's is)
 *   window events   → `cart-updated`, `tc:payment-complete`, … between screens
 *   CustomEvent     → `new CustomEvent(name, { detail })`
 *
 * Imported first thing in index.js. Nothing here touches the DOM: screens
 * themselves are rewritten with native components.
 */
import { storage } from '../services/storage';

const g = globalThis;

g.localStorage = {
  getItem: (k) => storage.getItem(k),
  setItem: (k, v) => storage.setItem(k, v),
  removeItem: (k) => storage.removeItem(k),
  clear: () => {},
};

const session = new Map();
g.sessionStorage = {
  getItem: (k) => (session.has(k) ? session.get(k) : null),
  setItem: (k, v) => session.set(k, String(v)),
  removeItem: (k) => session.delete(k),
  clear: () => session.clear(),
};

if (typeof g.Event === 'undefined') {
  g.Event = class Event {
    constructor(type) {
      this.type = type;
    }
  };
}
if (typeof g.CustomEvent === 'undefined') {
  g.CustomEvent = class CustomEvent extends g.Event {
    constructor(type, init = {}) {
      super(type);
      this.detail = init.detail ?? null;
    }
  };
}

const listeners = new Map();
const win = g.window || g;
win.addEventListener = (type, fn) => {
  if (!listeners.has(type)) listeners.set(type, new Set());
  listeners.get(type).add(fn);
};
win.removeEventListener = (type, fn) => {
  listeners.get(type)?.delete(fn);
};
win.dispatchEvent = (event) => {
  const set = listeners.get(event?.type);
  if (set) {
    [...set].forEach((fn) => {
      try {
        fn(event);
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn(`window "${event.type}" listener failed:`, err?.message);
      }
    });
  }
  return true;
};

/* ── window.location ─────────────────────────────────────────
 * The web code reads `window.location.pathname` to know which portal it is in
 * (api.js picks the customer or the business token by it) and assigns
 * `window.location.href = '/login'` to redirect. Here the pathname is the
 * focused screen's URL (kept current by router/AppNavigator), and assigning a
 * URL opens that screen as a fresh start, like a full page load.
 */
let current = { pathname: '/', search: '' };
export function setCurrentLocation(pathname, search = '') {
  current = { pathname: pathname || '/', search: search || '' };
}
const go = (url, opts) => {
  const s = String(url || '/');
  // An absolute link to the site itself opens the matching screen.
  const path = s.replace(/^https?:\/\/(www\.)?peoplesleagueofelectronics\.com/i, '') || '/';
  if (/^https?:\/\//i.test(path)) {
    require('react-native').Linking.openURL(path).catch(() => {});
    return;
  }
  require('../router').openUrl(path, opts);
};
win.location = {
  get pathname() { return current.pathname; },
  get search() { return current.search; },
  get hash() { return ''; },
  get href() { return `https://peoplesleagueofelectronics.com${current.pathname}${current.search}`; },
  set href(url) { go(url, { reset: true }); },
  get origin() { return 'https://peoplesleagueofelectronics.com'; },
  get host() { return 'peoplesleagueofelectronics.com'; },
  get hostname() { return 'peoplesleagueofelectronics.com'; },
  get protocol() { return 'https:'; },
  assign(url) { go(url, {}); },
  replace(url) { go(url, { replace: true }); },
  reload() {},
};
win.history = win.history || { length: 2, back: () => require('../router').goBack?.() };
win.scrollTo = () => {};
win.open = (url) => {
  if (url) require('react-native').Linking.openURL(String(url)).catch(() => {});
  return null;
};
win.innerWidth = require('react-native').Dimensions.get('window').width;
win.innerHeight = require('react-native').Dimensions.get('window').height;

/* ── document ────────────────────────────────────────────────
 * Only what the shared stores and hooks touch: the dark-mode class toggle
 * (no-op: the app is light, like the storefront), visibility for read
 * receipts (from AppState) and its change events.
 */
const noopClassList = { add() {}, remove() {}, toggle() {}, contains: () => false };
/* The theme store toggles `dark` on <html>: here that switches NativeWind's
   colour scheme, so every `dark:` class in the ported markup follows it. */
let dark = false;
const setScheme = (on) => {
  dark = on;
  try { require('nativewind').colorScheme.set(on ? 'dark' : 'light'); } catch { /* before NativeWind loads */ }
};
const rootClassList = {
  add(c) { if (c === 'dark') setScheme(true); },
  remove(c) { if (c === 'dark') setScheme(false); },
  toggle(c) { if (c === 'dark') setScheme(!dark); },
  contains: (c) => c === 'dark' && dark,
};
const docListeners = new Map();
g.document = g.document || {
  documentElement: { classList: rootClassList, style: { setProperty() {}, removeProperty() {} } },
  body: { classList: noopClassList, style: {} },
  referrer: '',
  get visibilityState() {
    return require('react-native').AppState.currentState === 'active' ? 'visible' : 'hidden';
  },
  get hidden() { return this.visibilityState === 'hidden'; },
  querySelector: () => null,
  querySelectorAll: () => [],
  getElementById: () => null,
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, new Set());
    docListeners.get(type).add(fn);
  },
  removeEventListener(type, fn) { docListeners.get(type)?.delete(fn); },
};
require('react-native').AppState.addEventListener('change', () => {
  docListeners.get('visibilitychange')?.forEach((fn) => { try { fn(); } catch { /* listener's problem */ } });
});
