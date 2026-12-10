/**
 * `react-hot-toast` for the ported web code: `toast.success('Saved')`,
 * `toast.error(msg)`, `toast(msg, { icon })`, `toast.loading` + `toast.dismiss`,
 * `toast.promise`. Messages go to the app's one toast host (kit/VendorToast),
 * registered by App.jsx. metro.config.js points the package name here.
 */
let host = null;
const queued = [];

/** App.jsx hands over `{ addToast, removeToast }` once the provider is up. */
export function registerToastHost(next) {
  host = next;
  if (host) queued.splice(0).forEach((t) => host.addToast(t));
}

const text = (m) => {
  if (typeof m === 'string') return m;
  if (m == null) return '';
  if (typeof m === 'number') return String(m);
  return m?.message ? String(m.message) : '';
};

// A failed request is announced once: api.js shows the server's message and puts it on
// error.message, so a screen that shows error.message again would repeat it. Same error text
// within a toast's lifetime is shown once.
const recentErrors = new Map();

function show(type, message, opts = {}) {
  const msg = text(message);
  if (!msg) return null;
  if (type === 'error') {
    const now = Date.now();
    if (now - (recentErrors.get(msg) || 0) < 4000) return null;
    recentErrors.set(msg, now);
  }
  const t ={ message: msg, type, duration: opts.duration || (type === 'error' ? 4000 : 3000) };
  if (!host) { queued.push(t); return null; }
  return host.addToast(t);
}

function toast(message, opts) { return show('info', message, opts); }
toast.success = (m, o) => show('success', m, o);
toast.error = (m, o) => show('error', m, o);
// Spinners are left to the screens; a loading toast only notes the wait.
toast.loading = (m, o) => show('info', m, { duration: 2000, ...o });
toast.custom = (m, o) => show('info', m, o);
toast.dismiss = (id) => { if (host && id) host.removeToast(id); };
toast.remove = toast.dismiss;
toast.promise = async (promise, msgs = {}, opts) => {
  try {
    const res = await promise;
    show('success', typeof msgs.success === 'function' ? msgs.success(res) : msgs.success, opts);
    return res;
  } catch (err) {
    show('error', typeof msgs.error === 'function' ? msgs.error(err) : msgs.error, opts);
    throw err;
  }
};

export const Toaster = () => null;
export { toast };
export default toast;
