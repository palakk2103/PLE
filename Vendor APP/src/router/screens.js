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
  VendorRegister: () => require('../vendor/auth/Register').VendorRegister,
  VendorVerification: () => require('../vendor/auth/Recovery').VendorVerification,
  VendorForgotPassword: () => require('../vendor/auth/Recovery').VendorForgotPassword,
  VendorResetPassword: () => require('../vendor/auth/Recovery').VendorResetPassword,
  VendorPrivacyPolicy: () => require('../vendor/legal/PrivacyPolicy').VendorPrivacyPolicy,
  VendorSupport: () => require('../vendor/legal/Support').VendorSupport,

  /* tabs */
  VendorDashboard: () => require('../vendor/dashboard/Dashboard').VendorDashboard,
  VendorProducts: () => require('../vendor/products/ProductsHub').VendorProducts,
  VendorOrders: () => require('../vendor/orders/OrdersHub').VendorOrders,
  VendorEarnings: () => require('../vendor/earnings/Earnings').VendorEarnings,
  VendorEarningsSection: () => require('../vendor/earnings/Earnings').VendorEarnings,

  /* products */
  VendorManageProducts: () => require('../vendor/products/ManageProducts').VendorManageProducts,
  VendorAddProduct: () => require('../vendor/products/ProductEditor').VendorAddProduct,
  VendorProductForm: () => require('../vendor/products/ProductEditor').VendorProductForm,
  VendorStockManagement: () => require('../vendor/products/StockManagement').VendorStockManagement,
  VendorInventoryReports: () => require('../vendor/products/InventoryReports').VendorInventoryReports,
  VendorProductReviews: () => require('../vendor/products/ProductReviews').VendorProductReviews,
  VendorProductEnquiries: () => require('../vendor/products/ProductEnquiries').VendorProductEnquiries,
  VendorBulkProducts: () => require('../vendor/products/BulkProducts').VendorBulkProducts,
  VendorProductRequests: () => require('../vendor/requests/ProductRequests').VendorProductRequests,

  /* orders */
  VendorAllOrders: () => require('../vendor/orders/AllOrders').VendorAllOrders,
  VendorOrderDetail: () => require('../vendor/orders/OrderDetail').VendorOrderDetail,
  VendorOrderTracking: () => require('../vendor/orders/OrderTracking').VendorOrderTracking,
  VendorBulkOrders: () => require('../vendor/orders/BulkOrders').VendorBulkOrders,
  VendorReturnRequests: () => require('../vendor/returns/ReturnRequests').VendorReturnRequests,
  VendorReturnRequestDetail: () => require('../vendor/returns/ReturnRequestDetail').VendorReturnRequestDetail,
  VendorCustomers: () => require('../vendor/customers/Customers').VendorCustomers,
  VendorCustomerDetail: () => require('../vendor/customers/Customers').VendorCustomerDetail,
  VendorShippingManagement: () => require('../vendor/settings/ShippingManagement').VendorShippingManagement,
  VendorWalletHistory: () => require('../vendor/earnings/WalletHistory').VendorWalletHistory,
  VendorNotifications: () => require('../vendor/account/Notifications').VendorNotifications,
  VendorAnalytics: () => require('../vendor/reports/Analytics').VendorAnalytics,
  VendorReports: () => require('../vendor/reports/Reports').VendorReports,
  VendorPerformanceMetrics: () => require('../vendor/reports/PerformanceMetrics').VendorPerformanceMetrics,
  VendorFestivalCampaigns: () => require('../vendor/reports/FestivalCampaigns').VendorFestivalCampaigns,
  VendorSettings: () => require('../vendor/settings/Settings').VendorSettings,
  VendorProfile: () => require('../vendor/settings/ProfileSettings').VendorProfile,
  VendorDocuments: () => require('../vendor/account/Documents').VendorDocuments,
  VendorLanguageSettings: () => require('../vendor/account/Documents').VendorLanguageSettings,
  VendorLegalDocuments: () => require('../vendor/account/LegalDocuments').VendorLegalDocuments,
  VendorSupportTickets: () => require('../vendor/account/Support').VendorSupportTickets,
  VendorSupportEscalations: () => require('../vendor/account/Support').VendorSupportEscalations,

  /* chat */
  VendorChat: () => require('../vendor/chat/Chat').VendorChat,
  VendorAdminChat: () => require('../vendor/chat/AdminChat').VendorAdminChat,

  /* RFQs */
  VendorConsumerRFQs: () => require('../vendor/rfq/ConsumerRFQs').VendorConsumerRFQs,
  VendorConsumerRFQDetail: () => require('../vendor/rfq/ConsumerRFQs').VendorConsumerRFQDetail,
  VendorDirectRFQs: () => require('../vendor/rfq/DirectRFQs').VendorDirectRFQs,
  VendorDirectRFQDetail: () => require('../vendor/rfq/DirectRFQs').VendorDirectRFQDetail,
};

export default SCREENS;
