import { create } from 'zustand';

/**
 * Stand-in for the web's Vendor/store/vendorAuthStore: that panel is not part of the user app, but
 * the shared API client signs it out on a 401 like every other panel.
 */
export const useVendorAuthStore = create(() => ({
  isAuthenticated: false,
  user: null,
  initialize: () => {},
  logout: () => {},
}));

export default useVendorAuthStore;
