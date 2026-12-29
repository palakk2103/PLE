import axios from 'axios';
import { announceSessionEnded } from './sessionNotice';
import toast from 'react-hot-toast';
import { API_BASE_URL, AUTH_REDIRECT_LOCK_KEY, AUTH_REDIRECT_LOCK_MS } from './constants';
import { products as mockProductsList } from '../../data/products';
import { ADMIN_BASE_ROUTE, ADMIN_LOGIN_ROUTE } from '../../modules/Admin/config/adminRoutesConfig';

// A failed request is announced once. The interceptor below shows the server's message and puts it
// on error.message; a screen that then shows error.message again repeats the same text, which this
// merges into the one toast already on screen (react-hot-toast updates a toast that has the same id).
if (!toast.__mergedErrors) {
  const showError = toast.error;
  toast.error = (message, opts) =>
    showError(message, typeof message === 'string' && !opts?.id ? { ...opts, id: `error:${message}` } : opts);
  toast.__mergedErrors = true;
}

const AUTH_SCOPES = {
  admin: {
    prefix: '/admin',
    accessKey: 'adminToken',
    refreshKey: 'adminRefreshToken',
    persistKey: 'admin-auth-storage',
    loginPath: ADMIN_LOGIN_ROUTE,
    areaPrefix: ADMIN_BASE_ROUTE,
  },
  vendor: {
    prefix: '/vendor',
    accessKey: 'vendor-token',
    refreshKey: 'vendor-refresh-token',
    persistKey: 'vendor-auth-storage',
    loginPath: '/vendor/login',
    areaPrefix: '/vendor',
  },
  delivery: {
    prefix: '/delivery',
    accessKey: 'delivery-token',
    refreshKey: 'delivery-refresh-token',
    persistKey: 'delivery-auth-storage',
    loginPath: '/delivery/login',
    areaPrefix: '/delivery',
  },
  b2bAdmin: {
    prefix: '/b2b-user',
    accessKey: 'b2bAdminToken',
    refreshKey: 'b2bAdminRefreshToken', // renewed via POST /b2b-user/auth/refresh
    persistKey: 'b2badmin-auth-storage', // Need to match exactly what is in b2bAdminStore.js
    loginPath: '/',
    areaPrefix: '/b2b-dashboard',
  },
  user: {
    prefix: '/user',
    accessKey: 'token',
    refreshKey: 'refresh-token',
    persistKey: 'auth-storage',
    loginPath: '/',
    areaPrefix: '/',
  },
};

const EXCLUDED_AUTH_SUFFIXES = [
  '/auth/login',
  '/auth/register',
  '/auth/verify-otp',
  '/auth/resend-otp',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
  '/auth/refresh',
  '/auth/logout',
  '/auth/application/status',
  '/auth/application/upload',
  '/auth/application/phone/code',
  '/auth/application/phone/verify',
];

const refreshInFlight = {
  admin: null,
  vendor: null,
  delivery: null,
  b2bAdmin: null,
  user: null,
};

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

const getStorageItem = (key) => {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(key) || sessionStorage.getItem(key);
};

const setStorageItem = (key, value) => {
  if (typeof window === 'undefined') return;
  localStorage.setItem(key, value);
  sessionStorage.removeItem(key);
};

const removeStorageItem = (key) => {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
};

const redirectTo = (path) => {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  const currentPath = window.location.pathname;
  const lockUntil = Number(sessionStorage.getItem(AUTH_REDIRECT_LOCK_KEY) || 0);

  if (currentPath === path) return;
  if (now < lockUntil) return;

  sessionStorage.setItem(AUTH_REDIRECT_LOCK_KEY, String(now + AUTH_REDIRECT_LOCK_MS));
  window.location.href = path;
};

const getContextScope = (url = '', currentPath = (typeof window !== 'undefined' ? window.location.pathname : '')) => {
  const cleanUrl = String(url || '').replace(/^(https?:\/\/[^/]+)?(\/?api)?/, '');
  const normalizedUrl = cleanUrl.startsWith('/') ? cleanUrl : `/${cleanUrl}`;

  if (normalizedUrl.startsWith('/admin') || normalizedUrl.startsWith('/wallet/admin')) return 'admin';
  if (normalizedUrl.startsWith('/vendor') || normalizedUrl.startsWith('/wallet/vendor')) return 'vendor';
  if (normalizedUrl.startsWith('/delivery') || normalizedUrl.startsWith('/wallet/delivery')) return 'delivery';
  if (normalizedUrl.startsWith('/b2b-user')) return 'b2bAdmin';

  // Context-aware fallback: if URL is a shared endpoint (e.g. /settings, /categories, /brands, /chat, /wallet, /notifications, etc.),
  // check which dashboard portal the user is currently browsing!
  if (currentPath.startsWith(ADMIN_BASE_ROUTE) || currentPath.startsWith('/admin')) return 'admin';
  if (currentPath.startsWith('/vendor')) return 'vendor';
  if (currentPath.startsWith('/delivery')) return 'delivery';
  if (currentPath.startsWith('/b2b-dashboard')) return 'b2bAdmin';

  return 'user';
};

const getScopeFromUrl = (url = '') => {
  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
  return getContextScope(url, currentPath);
};

const getScopeFromPath = (path = (typeof window !== 'undefined' ? window.location.pathname : '')) => {
  if (path.startsWith(ADMIN_BASE_ROUTE) || path.startsWith('/admin')) return 'admin';
  if (path.startsWith('/vendor')) return 'vendor';
  if (path.startsWith('/delivery')) return 'delivery';
  if (path.startsWith('/b2b-dashboard')) return 'b2bAdmin';
  return 'user';
};

const isExcludedAuthRequest = (scope, url = '') => {
  const { prefix } = AUTH_SCOPES[scope];
  return EXCLUDED_AUTH_SUFFIXES.some((suffix) => url.startsWith(`${prefix}${suffix}`));
};

const clearScopeAuth = async (scope) => {
  const config = AUTH_SCOPES[scope];
  removeStorageItem(config.accessKey);
  removeStorageItem(config.refreshKey);
  removeStorageItem(config.persistKey);
  
  try {
    if (scope === 'b2bAdmin') {
      const { useB2BAdminStore } = await import('../../modules/B2BAdmin/store/b2bAdminStore');
      if (useB2BAdminStore && useB2BAdminStore.getState) {
        useB2BAdminStore.getState().logout();
      }
    } else if (scope === 'user') {
      const { useAuthStore } = await import('../store/authStore');
      if (useAuthStore && useAuthStore.getState) {
        useAuthStore.getState().logout();
      }
    } else if (scope === 'admin') {
      const { useAdminAuthStore } = await import('../../modules/Admin/store/adminStore');
      if (useAdminAuthStore && useAdminAuthStore.getState) {
        useAdminAuthStore.getState().logout();
      }
    } else if (scope === 'vendor') {
      const { useVendorAuthStore } = await import('../../modules/Vendor/store/vendorAuthStore');
      if (useVendorAuthStore && useVendorAuthStore.getState) {
        useVendorAuthStore.getState().logout();
      }
    } else if (scope === 'delivery') {
      const { useDeliveryAuthStore } = await import('../../modules/Delivery/store/deliveryStore');
      if (useDeliveryAuthStore && useDeliveryAuthStore.getState) {
        useDeliveryAuthStore.getState().logout();
      }
    }
  } catch (err) {
    console.error(`Failed to dynamically import and logout store for scope: ${scope}`, err);
  }
};

const shouldAttemptRefresh = (error, scope) => {
  if (error?.response?.status !== 401) return false;
  if (!scope || !AUTH_SCOPES[scope]) return false;

  const refreshToken = getStorageItem(AUTH_SCOPES[scope].refreshKey);
  if (!refreshToken) return false;

  const originalRequest = error.config || {};
  if (originalRequest._retry) return false;

  const url = originalRequest.url || '';
  if (isExcludedAuthRequest(scope, url)) return false;

  return true;
};

const runRefresh = async (scope) => {
  if (refreshInFlight[scope]) {
    return refreshInFlight[scope];
  }

  const config = AUTH_SCOPES[scope];
  const currentRefreshToken = getStorageItem(config.refreshKey);
  if (!currentRefreshToken) {
    throw new Error('No refresh token available.');
  }

  refreshInFlight[scope] = axios
    .post(`${API_BASE_URL}${config.prefix}/auth/refresh`, {
      refreshToken: currentRefreshToken,
    })
    .then((response) => {
      const payload = response?.data?.data || response?.data || {};
      const nextAccessToken = payload?.accessToken;
      const nextRefreshToken = payload?.refreshToken;
      if (!nextAccessToken || !nextRefreshToken) {
        throw new Error('Invalid refresh response from server.');
      }

      setStorageItem(config.accessKey, nextAccessToken);
      setStorageItem(config.refreshKey, nextRefreshToken);

      return nextAccessToken;
    })
    .finally(() => {
      refreshInFlight[scope] = null;
    });

  return refreshInFlight[scope];
};

const memoryCache = new Map();
const CACHE_TTL_MS = 60 * 1000; // 60 seconds

const isCacheableUrl = (url = '') => {
  if (url.includes('/categories') || url.includes('/admin/categories')) {
    return true;
  }
  if (url.includes('/products') && !url.includes('/products/refurb_')) {
    return true;
  }
  return false;
};

const getCacheKey = (config) => {
  const url = config.url || '';
  const params = config.params ? JSON.stringify(config.params) : '';
  const scope = getScopeFromUrl(url);
  // What the catalogue contains depends on who is asking (B2B-only products, wholesale prices).
  const viewer = String(config.headers?.Authorization || 'guest').slice(-24);
  return `${scope}:${viewer}:${url}:${params}`;
};

const clearCacheByUrlMatch = (url = '') => {
  const lowerUrl = url.toLowerCase();
  for (const key of memoryCache.keys()) {
    if (lowerUrl.includes('/products') && key.includes('/products')) {
      memoryCache.delete(key);
    } else if (lowerUrl.includes('/categories') && key.includes('/categories')) {
      memoryCache.delete(key);
    }
  }
};

api.interceptors.request.use(
  (config) => {
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '';
    const scope = getContextScope(config.url || '', currentPath);
    let token = getStorageItem(AUTH_SCOPES[scope]?.accessKey || 'token');

    // Only apply B2B Admin token for storefront requests if explicitly in business buyer context and NOT on another portal dashboard
    if (scope === 'user' && !currentPath.startsWith(ADMIN_BASE_ROUTE) && !currentPath.startsWith('/admin') && !currentPath.startsWith('/vendor') && !currentPath.startsWith('/delivery')) {
      const isBusinessBuyer = localStorage.getItem('b2b-storage') || sessionStorage.getItem('b2b-storage');
      const b2bToken = getStorageItem('b2bAdminToken');
      if (b2bToken && isBusinessBuyer) {
        token = b2bToken;
      }
    }

    if (token) {
      if (typeof config.headers.set === 'function') {
        config.headers.set('Authorization', `Bearer ${token}`);
      } else {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }

    if (config.data instanceof FormData) {
      if (typeof config.headers.delete === 'function') {
        config.headers.delete('Content-Type');
        config.headers.delete('content-type');
      } else if (config.headers) {
        delete config.headers['Content-Type'];
        delete config.headers['content-type'];
      }
    }

    // In-memory caching logic
    const method = config.method?.toLowerCase() || '';
    if (method === 'get' && isCacheableUrl(config.url)) {
      const cacheKey = getCacheKey(config);
      const cached = memoryCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
        config.adapter = () => {
          return Promise.resolve({
            data: cached.data,
            headers: config.headers,
            config,
            request: null,
            status: 200,
            statusText: 'OK',
          });
        };
      }
    } else if (method !== 'get') {
      // Invalidate related cache entries on mutation
      clearCacheByUrlMatch(config.url || '');
    }

    // Invalidate full cache on logout requests
    if (config.url?.includes('/logout') || config.url?.includes('/auth/logout')) {
      memoryCache.clear();
    }

    return config;
  },
  (error) => Promise.reject(error)
);

const getFilteredMockCircularProducts = (params = {}) => {
  let list = mockProductsList.filter(p => p.condition && p.condition !== 'brand_new');
  
  if (params.category) {
    const catId = String(params.category).trim();
    list = list.filter(p => String(p.categoryId).trim() === catId);
  }
  
  if (params.brand) {
    const brandId = String(params.brand).trim();
    list = list.filter(p => String(p.brandId).trim() === brandId);
  }
  
  if (params.vendor) {
    const vendorId = String(params.vendor).trim();
    list = list.filter(p => String(p.vendorId).trim() === vendorId);
  }

  if (params.condition) {
    const condition = String(params.condition).trim();
    if (condition !== 'all' && condition !== 'brand_new') {
      list = list.filter(p => String(p.condition).trim() === condition);
    } else if (condition === 'brand_new') {
      return [];
    }
  }
  
  if (params.q) {
    const q = String(params.q).trim().toLowerCase();
    list = list.filter(p => 
      p.name.toLowerCase().includes(q) || 
      (p.description && p.description.toLowerCase().includes(q))
    );
  }
  
  if (params.minPrice) {
    const min = parseFloat(params.minPrice);
    if (!isNaN(min)) {
      list = list.filter(p => p.price >= min);
    }
  }
  
  if (params.maxPrice) {
    const max = parseFloat(params.maxPrice);
    if (!isNaN(max)) {
      list = list.filter(p => p.price <= max);
    }
  }
  
  return list;
};

api.interceptors.response.use(
  (response) => {
    const url = response.config?.url || '';
    
    const method = response.config?.method?.toLowerCase() || '';
    if (method === 'get' && isCacheableUrl(url) && response.status === 200) {
      const cacheKey = getCacheKey(response.config);
      memoryCache.set(cacheKey, {
        data: response.data,
        timestamp: Date.now()
      });
    }

    return response.data;
  },
  async (error) => {
    const originalRequest = error.config || {};
    const scope = getScopeFromUrl(originalRequest.url || '');
    const currentPath = window.location.pathname;
    const pathScope = getScopeFromPath(currentPath);

    // A business buyer on the storefront calls /user/... endpoints with their B2B token,
    // so that request must be renewed with the B2B refresh token, not the customer one.
    const sentAuth = String(originalRequest.headers?.Authorization || originalRequest.headers?.authorization || '');
    const b2bAccess = getStorageItem(AUTH_SCOPES.b2bAdmin.accessKey);
    const refreshScope = scope === 'user' && b2bAccess && sentAuth === `Bearer ${b2bAccess}` ? 'b2bAdmin' : scope;

    if (shouldAttemptRefresh(error, refreshScope)) {
      try {
        const nextAccessToken = await runRefresh(refreshScope);
        if (refreshScope === 'b2bAdmin' && getStorageItem('token') === b2bAccess) {
          // Login also copies the B2B token into the shared storefront key; keep the two in step.
          setStorageItem('token', nextAccessToken);
        }
        originalRequest._retry = true;
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${nextAccessToken}`;
        return api(originalRequest);
      } catch {
        // fallback to existing session-expired handling below
      }
    }

    const status = error.response?.status;
    const isNetworkError = !error.response || error.code === 'ERR_NETWORK' || error.message === 'Network Error';
    const isGatewayError = status === 502 || status === 503 || status === 504;
    
    let rawMessage =
      (Array.isArray(error.response?.data?.errors) && error.response.data.errors.length > 0)
        ? error.response.data.errors.map(e => e.message || e.msg || e).join(', ')
        : (error.response?.data?.message || error.response?.data?.error || '');

    // If backend/nginx returned an HTML page (like 502 Bad Gateway HTML), don't show raw HTML
    if (typeof rawMessage === 'string' && rawMessage.includes('<html')) {
      rawMessage = '';
    }

    const message = rawMessage || (
      isGatewayError
        ? 'Server is temporarily unavailable. Please try again shortly.'
        : isNetworkError
          ? 'Unable to connect to server. Please check your internet connection or server status.'
          : error.message || ''
    );

    // Screens that show error.message get the server's reason, not "Request failed with status code 400".
    if (rawMessage) error.message = rawMessage;

    // Prevent flooding multiple identical network error toasts within 10 seconds
    const now = Date.now();
    const isRecentNetworkToast = isNetworkError && (now - (window._lastNetworkErrorToastTime || 0) < 10000);
    const shouldSkipToast = originalRequest?.skipErrorToast || originalRequest?.silent;

    // Documents the vendor still has to upload: everything but the Documents page is closed until they do
    if (status === 403 && error.response?.data?.data?.code === 'KYC_REQUIRED') {
      if (!window.location.pathname.startsWith('/vendor/legal-documents')) {
        toast.error(rawMessage || 'Upload your registration documents to keep using your account.', { id: 'kyc-required' });
        redirectTo('/vendor/legal-documents');
      }
      return Promise.reject(error);
    }

    // Handle 403 errors: account deleted/closed or role mismatch
    if (status === 403) {
      const isAccountDeleted = typeof rawMessage === 'string' && (
        rawMessage.toLowerCase().includes('account deletion request has been approved') ||
        rawMessage.toLowerCase().includes('store deletion request has been approved') ||
        rawMessage.toLowerCase().includes('permanently closed') ||
        rawMessage.toLowerCase().includes('account has been deleted') ||
        rawMessage.toLowerCase().includes('account is deactivated') ||
        rawMessage.toLowerCase().includes('closed/deleted')
      );

      // A business account switched off while someone is signed in: end the session and say why.
      const isCompanyDeactivated = typeof rawMessage === 'string' && rawMessage.includes('company account has been deactivated');
      if (isCompanyDeactivated && !String(originalRequest.url || '').includes('/auth/')) {
        announceSessionEnded('Your company account has been deactivated. Sign in to see the reason and contact our team.');
        await clearScopeAuth('b2bAdmin');
        await clearScopeAuth('user');
        redirectTo('/b2b/login');
        return Promise.reject(error);
      }

      // A refused login attempt must stay on the login screen, which explains why.
      if (isAccountDeleted && !String(originalRequest.url || '').includes('/auth/login')) {
        if (pathScope === 'vendor' || scope === 'vendor') {
          await clearScopeAuth('vendor');
          toast.error(rawMessage || 'Your vendor account has been closed.');
          redirectTo('/vendor/login');
          return Promise.reject(error);
        } else if (pathScope === 'user' || scope === 'user') {
          await clearScopeAuth('user');
          toast.error(rawMessage || 'Your account has been deleted.');
          redirectTo('/'); // Root is PortalSelection
          return Promise.reject(error);
        }
      }

      const isRoleMismatch = typeof rawMessage === 'string' && (
        rawMessage.toLowerCase().includes('required role') ||
        rawMessage.toLowerCase().includes('access denied')
      );
      if (isRoleMismatch && pathScope !== 'user') {
        const routeConfig = AUTH_SCOPES[pathScope];
        const reqUrl = originalRequest?.url || '';
        
        // Only evict the portal session if the request was to the portal's OWN base auth/profile verification endpoint
        // (e.g. /admin/auth/me or /vendor/auth/profile), indicating the stored token has no access to this portal at all.
        // For feature-level, sub-actions, or shared endpoints (like /wallet), keep the session intact and display the standard error toast.
        const isCorePortalAuth = routeConfig && (
          reqUrl.includes(`${routeConfig.prefix}/auth/me`) ||
          reqUrl.includes(`${routeConfig.prefix}/auth/profile`) ||
          reqUrl.includes(`${routeConfig.prefix}/profile`) ||
          reqUrl.includes(`${routeConfig.prefix}/auth/verify`)
        );

        if (isCorePortalAuth && currentPath.startsWith(routeConfig.areaPrefix) && currentPath !== routeConfig.loginPath) {
          await clearScopeAuth(pathScope);
          toast.error(`Session unauthorized for this portal (${rawMessage}). Please log in with the correct account.`);
          redirectTo(routeConfig.loginPath);
          return Promise.reject(error);
        }
      }
    }

    // Do not show error toast on silent 401 background checks, cancelled requests, or flood
    if (status !== 401 && message && !axios.isCancel(error) && !isRecentNetworkToast && !shouldSkipToast) {
      if (isNetworkError) {
        window._lastNetworkErrorToastTime = now;
      }
      toast.error(message);
    }

    if (status === 401) {
      const hadAuthHeader = !!(originalRequest.headers?.Authorization || originalRequest.headers?.authorization);
      const activeScope = pathScope;
      
      // Only clear scope auth if the request was actually authenticated and refresh failed
      const isAuthRequest = String(originalRequest.url || '').includes('/auth/');
      if (hadAuthHeader) {
        await clearScopeAuth(scope);
        // Buyers (including business buyers browsing the store) are told why they were signed out.
        if (!isAuthRequest && (scope === 'user' || scope === 'b2bAdmin')) announceSessionEnded();
        if (scope !== activeScope) {
          return Promise.reject(error);
        }

        const routeConfig = AUTH_SCOPES[scope];
        if (scope === 'user') {
          const isAuthPage =
            currentPath === '/login' ||
            currentPath === '/register' ||
            currentPath === '/verification' ||
            currentPath === '/forgot-password' ||
            currentPath === '/reset-password';
          if (!isAuthPage) {
            redirectTo(routeConfig.loginPath);
          }
        } else if (currentPath.startsWith(routeConfig.areaPrefix) && currentPath !== routeConfig.loginPath) {
          toast.error('Session expired. Please login again.');
          redirectTo(routeConfig.loginPath);
        }
      }
    }

    return Promise.reject(error);
  }
);

export default api;
