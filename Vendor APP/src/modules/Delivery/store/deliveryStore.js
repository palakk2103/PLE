import { create } from 'zustand';

/**
 * Stand-in for the web's Delivery/store/deliveryStore: that panel is not part of the user app, but
 * the shared API client signs it out on a 401 like every other panel.
 */
export const useDeliveryAuthStore = create(() => ({
  isAuthenticated: false,
  user: null,
  initialize: () => {},
  logout: () => {},
}));

export default useDeliveryAuthStore;
