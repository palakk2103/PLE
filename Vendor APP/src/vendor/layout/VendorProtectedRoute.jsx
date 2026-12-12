import { Navigate, useLocation } from '../../router';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';

/** Port of Vendor/components/VendorProtectedRoute: signed-out vendors go to the login. */

const decodeJwtPayload = (token) => {
  try {
    const parts = String(token || '').split('.');
    if (parts.length < 2) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(globalThis.atob(base64));
  } catch {
    return null;
  }
};

export const vendorAccessToken = () => {
  const { token } = useVendorAuthStore.getState();
  return token || localStorage.getItem('vendor-token') || sessionStorage.getItem('vendor-token');
};

export const vendorRefreshToken = () => {
  const { refreshToken } = useVendorAuthStore.getState();
  return refreshToken || localStorage.getItem('vendor-refresh-token') || sessionStorage.getItem('vendor-refresh-token');
};

/** Whether this phone has a vendor session to resume (used to pick the first screen). */
export const hasVendorSession = () => {
  const { isAuthenticated } = useVendorAuthStore.getState();
  const payload = decodeJwtPayload(vendorAccessToken());
  const role = String(payload?.role || '').toLowerCase();
  if (role && role !== 'vendor' && role !== 'managed_vendor') return false;
  return Boolean((isAuthenticated && vendorAccessToken()) || vendorRefreshToken());
};

const VendorProtectedRoute = ({ children }) => {
  const { isAuthenticated } = useVendorAuthStore();
  const location = useLocation();
  const accessToken = vendorAccessToken();
  const activeRefreshToken = vendorRefreshToken();
  const payload = decodeJwtPayload(accessToken);
  const role = String(payload?.role || '').toLowerCase();
  const tokenExpiryMs = typeof payload?.exp === 'number' ? payload.exp * 1000 : null;
  const isExpired = tokenExpiryMs ? Date.now() >= tokenExpiryMs : false;

  if (!isAuthenticated && !accessToken && !activeRefreshToken) {
    return <Navigate to="/vendor/login" state={{ from: location }} reset />;
  }

  // An expired access token with a refresh token renews quietly in the background.
  if (isExpired && activeRefreshToken) {
    useVendorAuthStore.getState().refreshSession().catch(() => {});
  } else if (isExpired && !activeRefreshToken) {
    useVendorAuthStore.getState().logout();
    return <Navigate to="/vendor/login" state={{ from: location }} reset />;
  }

  if (role && role !== 'vendor' && role !== 'managed_vendor') {
    useVendorAuthStore.getState().logout();
    return <Navigate to="/vendor/login" state={{ from: location }} reset />;
  }

  return children;
};

export default VendorProtectedRoute;
