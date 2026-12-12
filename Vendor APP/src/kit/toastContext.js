import { createContext, useContext } from 'react';

/**
 * The app's toast API (the host lives in VendorToast.jsx) —
 * `addToast({ message, type, duration })`, as on the web.
 * Outside a provider it is a silent no-op rather than a crash.
 */
export const ToastContext = createContext(null);

const NOOP = { addToast: () => null, removeToast: () => {} };

export function useVendorToast() {
  const ctx = useContext(ToastContext);
  return ctx ? { addToast: ctx.addToast, removeToast: ctx.removeToast } : NOOP;
}

export const useToast = useVendorToast;

/** The server's message for a failed request, or `fallback`. */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  return err?.response?.data?.message || err?.data?.message || (typeof err?.message === 'string' && err.message) || fallback;
}
