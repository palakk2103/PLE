const POST_LOGIN_REDIRECT_KEY = 'post-login-redirect';
const POST_LOGIN_ACTION_KEY = 'post-login-action';

export const setPostLoginRedirect = (path) => {
  if (typeof window === 'undefined') return;
  const normalized = String(path || '/home').trim() || '/home';
  sessionStorage.setItem(POST_LOGIN_REDIRECT_KEY, normalized);
};

export const getPostLoginRedirect = () => {
  if (typeof window === 'undefined') return '/home';
  return sessionStorage.getItem(POST_LOGIN_REDIRECT_KEY) || '/home';
};

export const clearPostLoginRedirect = () => {
  if (typeof window === 'undefined') return;
  sessionStorage.removeItem(POST_LOGIN_REDIRECT_KEY);
};

const AUTH_PAGES = /^\/(?:$|[?#]|(?:b2b\/)?(?:login|register|verification|forgot-password|reset-password)(?:[/?#]|$))/;

/** The page to open after sign-in: a path inside the app, never a sign-in page. */
export const resolveReturnPath = (from) => {
  const path = typeof from === 'string' ? from : `${from?.pathname || ''}${from?.search || ''}`;
  const inApp = path.startsWith('/') && !path.startsWith('//') && !AUTH_PAGES.test(path);
  return inApp ? path : '/home';
};

/** Call before sending a guest to the sign-in page, so they come back here. */
export const rememberCurrentPage = () => {
  if (typeof window === 'undefined') return;
  setPostLoginRedirect(`${window.location.pathname || ''}${window.location.search || ''}`);
};

export const setPostLoginAction = (action) => {
  if (typeof window === 'undefined') return;
  if (!action || typeof action !== 'object' || !action.type) return;
  sessionStorage.setItem(
    POST_LOGIN_ACTION_KEY,
    JSON.stringify({ ...action, createdAt: Date.now() })
  );
};

export const consumePostLoginAction = () => {
  if (typeof window === 'undefined') return null;
  const raw = sessionStorage.getItem(POST_LOGIN_ACTION_KEY);
  if (!raw) return null;
  sessionStorage.removeItem(POST_LOGIN_ACTION_KEY);
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};
