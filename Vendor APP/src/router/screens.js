/**
 * Which screens of routes.js are ported. A screen listed here opens its
 * native component; any other route opens the placeholder, which names the
 * web page still to port. Release builds must have every route listed:
 * `scripts/check-screens.js` fails otherwise.
 *
 * `require` inside a function so each screen's code loads on first open.
 */
export const SCREENS = {
  /* first launch, auth */
  VendorOnboarding: () => require('../vendor/intro/VendorOnboarding').VendorOnboarding,
  VendorLogin: () => require('../vendor/auth/Login').VendorLogin,

  /* tabs */
  VendorDashboard: () => require('../vendor/dashboard/Dashboard').VendorDashboard,
  VendorProducts: () => require('../vendor/products/ProductsHub').VendorProducts,
  VendorOrders: () => require('../vendor/orders/OrdersHub').VendorOrders,
  VendorEarnings: () => require('../vendor/earnings/Earnings').VendorEarnings,
  VendorEarningsSection: () => require('../vendor/earnings/Earnings').VendorEarnings,
};

export default SCREENS;
