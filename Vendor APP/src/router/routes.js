/**
 * Every screen of the PLE vendor app and the web URL(s) it answers to: the
 * routes of frontend/src/routes/VendorRoutes.jsx (mounted at /vendor on the
 * website), one entry per page. Several URLs opening the same page are
 * aliases of one screen, as they are one component on the web.
 *
 * `web` is the source file it is ported from (frontend/src/modules/…), so a
 * change on the web can be found here and carried over. Which screens are
 * ported is decided in ./screens.js; the rest open a placeholder in debug.
 *
 * `vendor: true` needs a signed-in vendor (the web's VendorProtectedRoute).
 * The web's redirects are aliases of their target: /vendor and
 * /vendor/pickup-locations and /vendor/my-offers open the dashboard,
 * /vendor/delivery-settings opens shipping management.
 */

/** The bottom tabs (VendorBottomNav). Order is the tab bar's; managed vendors have no Earnings. */
export const TAB_ROUTES = [
  { name: 'VendorDashboard', path: '/vendor/dashboard', web: 'Vendor/pages/Dashboard' },
  { name: 'VendorProducts', path: '/vendor/products', web: 'Vendor/pages/Products' },
  { name: 'VendorOrders', path: '/vendor/orders', web: 'Vendor/pages/Orders' },
  { name: 'VendorEarnings', path: '/vendor/earnings', web: 'Vendor/pages/Earnings' },
];

/** URLs that open a tab (the web's <Navigate> redirects to it). */
export const TAB_ALIASES = {
  '/vendor': 'VendorDashboard',
  '/vendor/pickup-locations': 'VendorDashboard',
  '/vendor/my-offers': 'VendorDashboard',
};

export const ROUTES = [
  /* ── first launch ── */
  { name: 'VendorOnboarding', path: '/vendor/welcome', web: 'native/VendorOnboarding' },

  /* ── auth and public pages ── */
  { name: 'VendorLogin', path: '/vendor/login', web: 'Vendor/pages/Login' },
  { name: 'VendorRegister', path: '/vendor/register', web: 'Vendor/pages/Register' },
  { name: 'VendorVerification', path: '/vendor/verification', web: 'Vendor/pages/Verification' },
  { name: 'VendorApplicationStatus', path: '/vendor/application-status', web: 'Vendor/pages/ApplicationStatus' },
  { name: 'VendorForgotPassword', path: '/vendor/forgot-password', web: 'Vendor/pages/ForgotPassword' },
  { name: 'VendorResetPassword', path: '/vendor/reset-password', web: 'Vendor/pages/ResetPassword' },
  { name: 'VendorPrivacyPolicy', path: '/vendor/privacy-policy', web: 'Vendor/pages/PrivacyPolicy' },
  { name: 'VendorSupport', path: '/vendor/support', web: 'Vendor/pages/Support' },

  /* ── products ── */
  { name: 'VendorManageProducts', path: '/vendor/products/manage-products', vendor: true, web: 'Vendor/pages/products/ManageProducts' },
  { name: 'VendorAddProduct', path: '/vendor/products/add-product', vendor: true, web: 'Vendor/pages/products/AddProduct' },
  { name: 'VendorBulkProducts', path: '/vendor/products/bulk-upload', vendor: true, web: 'Vendor/pages/products/BulkProducts' },
  { name: 'VendorProductForm', path: '/vendor/products/:id', vendor: true, web: 'Vendor/pages/products/ProductForm' },
  { name: 'VendorBrandCategoryApplications', path: '/vendor/brand-category-applications', vendor: true, web: 'Vendor/pages/products/BrandCategoryApplications' },
  { name: 'VendorStockManagement', path: '/vendor/stock-management', vendor: true, web: 'Vendor/pages/StockManagement' },
  { name: 'VendorProductReviews', path: '/vendor/product-reviews', vendor: true, web: 'Vendor/pages/ProductReviews' },
  { name: 'VendorInventoryReports', path: '/vendor/inventory-reports', vendor: true, web: 'Vendor/pages/InventoryReports' },
  { name: 'VendorProductRequests', path: '/vendor/product-requests', vendor: true, web: 'Vendor/pages/ProductRequests' },
  { name: 'VendorProductEnquiries', path: '/vendor/product-enquiries', vendor: true, web: 'Vendor/pages/ProductEnquiries' },

  /* ── orders and returns ── */
  { name: 'VendorAllOrders', path: '/vendor/orders/all-orders', vendor: true, web: 'Vendor/pages/orders/AllOrders' },
  { name: 'VendorBulkOrders', path: '/vendor/orders/bulk-orders', vendor: true, web: 'Vendor/pages/orders/BulkOrders' },
  { name: 'VendorOrderTracking', path: '/vendor/orders/order-tracking', vendor: true, web: 'Vendor/pages/orders/OrderTracking' },
  { name: 'VendorOrderDetail', path: '/vendor/orders/:id', vendor: true, web: 'Vendor/pages/orders/OrderDetail' },
  { name: 'VendorB2cReturns', path: '/vendor/b2c-returns', vendor: true, web: 'Vendor/pages/orders/B2cReturnsAndEvidence' },
  { name: 'VendorReturnRequests', path: '/vendor/return-requests', vendor: true, web: 'Vendor/pages/ReturnRequests' },
  { name: 'VendorReturnRequestDetail', path: '/vendor/return-requests/:id', vendor: true, web: 'Vendor/pages/returns/ReturnRequestDetail' },
  { name: 'VendorShippingManagement', path: '/vendor/shipping-management', aliases: ['/vendor/delivery-settings'], vendor: true, web: 'Vendor/pages/ShippingManagement' },
  { name: 'VendorCustomers', path: '/vendor/customers', vendor: true, web: 'Vendor/pages/Customers' },
  { name: 'VendorCustomerDetail', path: '/vendor/customers/:id', vendor: true, web: 'Vendor/pages/CustomerDetail' },

  /* ── money and numbers ── */
  { name: 'VendorEarningsSection', path: '/vendor/earnings/:section', vendor: true, web: 'Vendor/pages/Earnings' },
  { name: 'VendorPayouts', path: '/vendor/payouts', vendor: true, web: 'Vendor/pages/finance/VendorPayoutsDashboard' },
  { name: 'VendorWalletHistory', path: '/vendor/wallet-history', vendor: true, web: 'Vendor/pages/WalletHistory' },
  { name: 'VendorAnalytics', path: '/vendor/analytics', vendor: true, web: 'Vendor/pages/Analytics' },
  { name: 'VendorSalesReport', path: '/vendor/sales-report', vendor: true, web: 'Vendor/pages/salesReport/VendorSalesReport' },
  { name: 'VendorReports', path: '/vendor/reports', vendor: true, web: 'Vendor/pages/Reports' },
  { name: 'VendorPerformanceMetrics', path: '/vendor/performance-metrics', vendor: true, web: 'Vendor/pages/PerformanceMetrics' },
  { name: 'VendorFestivalCampaigns', path: '/vendor/festival-campaigns', vendor: true, web: 'Vendor/pages/FestivalCampaigns' },

  /* ── messages and help ── */
  { name: 'VendorChat', path: '/vendor/chat', vendor: true, web: 'Vendor/pages/Chat' },
  { name: 'VendorAdminChat', path: '/vendor/admin-chat', vendor: true, web: 'Vendor/pages/ManagedVendorAdminChat' },
  { name: 'VendorNotifications', path: '/vendor/notifications', vendor: true, web: 'Vendor/pages/Notifications' },
  { name: 'VendorSupportTickets', path: '/vendor/support-tickets', vendor: true, web: 'Vendor/pages/SupportTickets' },
  { name: 'VendorSupportEscalations', path: '/vendor/support-escalations', vendor: true, web: 'Vendor/pages/SupportEscalations' },

  /* ── account and settings ── */
  { name: 'VendorSettings', path: '/vendor/settings', aliases: ['/vendor/settings/store', '/vendor/settings/gst', '/vendor/settings/payment', '/vendor/settings/payment-settings', '/vendor/settings/shipping', '/vendor/settings/shipping-settings', '/vendor/settings/business'], vendor: true, web: 'Vendor/pages/Settings' },
  { name: 'VendorProfile', path: '/vendor/profile', vendor: true, web: 'Vendor/pages/settings/ProfileSettings' },
  { name: 'VendorDocuments', path: '/vendor/documents', vendor: true, web: 'Vendor/pages/Documents' },
  { name: 'VendorLegalDocuments', path: '/vendor/legal-documents', vendor: true, web: 'Vendor/pages/VendorLegalDocuments' },
  { name: 'VendorQmfPortal', path: '/vendor/qmf-billing', aliases: ['/vendor/qmf-enach'], vendor: true, web: 'Vendor/pages/VendorQmfPortal' },
  { name: 'VendorLanguageSettings', path: '/vendor/language-settings', vendor: true, web: 'Vendor/pages/LanguageSettings' },

  /* ── consumer RFQs, B2B enquiries, direct RFQs ── */
  { name: 'VendorConsumerRFQs', path: '/vendor/consumer-rfqs', vendor: true, web: 'Vendor/pages/consumerRfq/VendorConsumerRFQs' },
  { name: 'VendorConsumerRFQDetail', path: '/vendor/consumer-rfqs/:id', vendor: true, web: 'Vendor/pages/consumerRfq/VendorConsumerRFQs' },
  { name: 'VendorMultiRFQs', path: '/vendor/multi-rfqs', vendor: true, web: 'Vendor/pages/multiRfq/VendorMultiRFQs' },
  { name: 'VendorMultiRFQDetail', path: '/vendor/multi-rfqs/:id', vendor: true, web: 'Vendor/pages/multiRfq/VendorMultiRFQs' },
  { name: 'VendorB2BSellerApplication', path: '/vendor/b2b-application', aliases: ['/vendor/b2b-enquiries/application'], vendor: true, web: 'Vendor/pages/b2b/B2BSellerApplication' },
  { name: 'VendorB2BEnquiries', path: '/vendor/b2b-enquiries', aliases: ['/vendor/b2b-enquiries/all'], vendor: true, web: 'Vendor/pages/b2b/B2BEnquiries' },
  { name: 'VendorB2BOrders', path: '/vendor/b2b-enquiries/orders', vendor: true, web: 'Vendor/pages/b2b/VendorB2BOrders' },
  { name: 'VendorB2BAnalytics', path: '/vendor/b2b-enquiries/analytics', vendor: true, web: 'Vendor/pages/b2b/B2BAnalytics' },
  { name: 'VendorB2BSettings', path: '/vendor/b2b-enquiries/settings', vendor: true, web: 'Vendor/pages/b2b/B2BSettings' },
  { name: 'VendorB2BEnquiryDetail', path: '/vendor/b2b-enquiries/:id', vendor: true, web: 'Vendor/pages/b2b/B2BEnquiryDetail' },
  { name: 'VendorB2BCreateQuote', path: '/vendor/b2b-enquiries/:id/create-quote', vendor: true, web: 'Vendor/pages/b2b/B2BCreateQuote' },
  { name: 'VendorB2BQuoteDetail', path: '/vendor/b2b-enquiries/:id/quote/:quoteId', vendor: true, web: 'Vendor/pages/b2b/B2BQuoteDetail' },
  { name: 'VendorDirectRFQs', path: '/vendor/direct-rfqs', vendor: true, web: 'Vendor/pages/b2b/VendorDirectRFQs' },
  { name: 'VendorDirectRFQDetail', path: '/vendor/direct-rfqs/:id', vendor: true, web: 'Vendor/pages/b2b/VendorDirectRFQDetail' },
];
