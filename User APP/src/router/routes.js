/**
 * Every screen of the PLE user app and the web URL(s) it answers to: the
 * routes of frontend/src/routes/PortalRoutes.jsx (storefront, retail and
 * business buyers) and B2BRoutes.jsx (the company dashboard), one entry per
 * page. Several URLs opening the same page are aliases of one screen.
 *
 * `web` is the source file it is ported from (frontend/src/modules/…), so a
 * change on the web can be found here and carried over. Which screens are
 * ported is decided in ./screens.js; the rest open a placeholder in debug.
 *
 * `auth: true` needs a signed-in buyer (the web's ProtectedRoute);
 * `b2b: true` needs a signed-in business account (B2BProtectedRoute).
 */

/** The bottom tabs (MobileBottomNav). Order is the tab bar's. */
export const TAB_ROUTES = [
  { name: 'Home', path: '/home', web: 'UserApp/pages/Home' },
  { name: 'Categories', path: '/categories', web: 'UserApp/pages/categories' },
  { name: 'Search', path: '/search', web: 'UserApp/pages/Search' },
  { name: 'Wishlist', path: '/wishlist', web: 'UserApp/pages/Wishlist' },
  { name: 'Profile', path: '/profile', web: 'UserApp/pages/Profile' },
];

export const ROUTES = [
  /* ── entry, portals, policies ── */
  { name: 'PortalSelection', path: '/', aliases: ['/portal'], web: 'UserApp/pages/PortalSelection' },
  { name: 'PortalWelcome', path: '/retail', aliases: ['/business', '/portal/retail', '/portal/business'], web: 'UserApp/pages/PortalWelcome' },
  { name: 'PortalPoliciesHub', path: '/portal/policies/:portalType', aliases: ['/portal/policies'], web: 'UserApp/pages/PortalPoliciesHub' },

  /* ── auth ── */
  { name: 'Login', path: '/login', aliases: ['/b2b/login'], web: 'UserApp/pages/Login' },
  { name: 'Register', path: '/register', aliases: ['/b2b/register'], web: 'UserApp/pages/Register' },
  { name: 'Verification', path: '/verification', web: 'UserApp/pages/Verification' },
  { name: 'VerifyPhone', path: '/verify-phone', auth: true, web: 'UserApp/pages/VerifyPhone' },
  { name: 'ForgotPassword', path: '/forgot-password', web: 'UserApp/pages/ForgotPassword' },
  { name: 'ResetPassword', path: '/reset-password', web: 'UserApp/pages/ResetPassword' },
  { name: 'B2BApplicationStatus', path: '/b2b/application-status', web: 'UserApp/pages/B2BApplicationStatus' },

  /* ── catalogue ── */
  { name: 'ProductDetail', path: '/product/:id', web: 'UserApp/pages/ProductDetail' },
  { name: 'Compare', path: '/compare', web: 'UserApp/pages/Compare' },
  { name: 'AllSellers', path: '/sellers', web: 'UserApp/pages/AllSellers' },
  { name: 'Seller', path: '/seller/:id', web: 'UserApp/pages/Seller' },
  { name: 'Category', path: '/category/:id', web: 'UserApp/pages/Category' },
  { name: 'Brand', path: '/brand/:id', web: 'UserApp/pages/Brand' },
  { name: 'Brands', path: '/brands', web: 'UserApp/pages/Brands' },
  { name: 'RefurbishedCatalog', path: '/refurbished-categories', web: 'UserApp/pages/RefurbishedCatalog' },
  { name: 'Offers', path: '/offers', web: 'UserApp/pages/Offers' },
  { name: 'FestivalLandingPage', path: '/festival-campaign', web: 'UserApp/pages/FestivalLandingPage' },
  { name: 'DailyDeals', path: '/daily-deals', web: 'UserApp/pages/DailyDeals' },
  { name: 'FlashSale', path: '/flash-sale', web: 'UserApp/pages/FlashSale' },
  { name: 'NewArrivals', path: '/new-arrivals', web: 'UserApp/pages/NewArrivals' },
  { name: 'CampaignSale', path: '/sale/:slug', web: 'UserApp/pages/CampaignSale' },

  /* ── cart, checkout, orders ── */
  { name: 'Cart', path: '/cart', web: 'UserApp/pages/Cart' },
  { name: 'Checkout', path: '/checkout', auth: true, web: 'UserApp/pages/Checkout' },
  { name: 'OrderConfirmation', path: '/order-confirmation/:orderId', auth: true, web: 'UserApp/pages/OrderConfirmation' },
  { name: 'Orders', path: '/orders', auth: true, web: 'UserApp/pages/Orders' },
  { name: 'OrderDetail', path: '/orders/:orderId', auth: true, web: 'UserApp/pages/OrderDetail' },
  { name: 'TrackOrder', path: '/track-order/:orderId', web: 'UserApp/pages/TrackOrder' },
  { name: 'Returns', path: '/returns', auth: true, web: 'UserApp/pages/Returns' },
  { name: 'ReturnRequestForm', path: '/returns/request/:orderId', auth: true, web: 'UserApp/pages/ReturnRequestForm' },
  { name: 'ReturnDetail', path: '/returns/:id', auth: true, web: 'UserApp/pages/ReturnDetail' },

  /* ── RFQs and sourcing ── */
  { name: 'RFQDetail', path: '/rfq/:id', auth: true, web: 'UserApp/pages/RFQDetail' },
  { name: 'RFQList', path: '/rfqs', auth: true, web: 'UserApp/pages/RFQList' },
  { name: 'ConsumerRFQs', path: '/consumer-rfqs', auth: true, web: 'UserApp/pages/ConsumerRFQs' },
  { name: 'ConsumerRFQDetail', path: '/consumer-rfqs/:id', auth: true, web: 'UserApp/pages/ConsumerRFQDetail' },
  { name: 'ProductRequestForm', path: '/product-requests/new', aliases: ['/product-request/new'], auth: true, web: 'UserApp/pages/ProductRequestForm' },
  { name: 'ProductRequestHistory', path: '/product-requests', auth: true, web: 'UserApp/pages/ProductRequestHistory' },
  { name: 'ProductRequestDetail', path: '/product-requests/:id', auth: true, web: 'UserApp/pages/ProductRequestDetail' },

  /* ── account ── */
  { name: 'Wallet', path: '/wallet', auth: true, web: 'UserApp/pages/Wallet' },
  { name: 'Settings', path: '/settings', auth: true, web: 'UserApp/pages/Settings' },
  { name: 'LoyaltyHistory', path: '/loyalty-history', auth: true, web: 'UserApp/pages/LoyaltyHistory' },
  { name: 'Addresses', path: '/addresses', auth: true, web: 'UserApp/pages/Addresses' },
  { name: 'Notifications', path: '/notifications', auth: true, web: 'UserApp/pages/Notifications' },

  /* ── support and chat ── */
  { name: 'HelpSupport', path: '/help-support', auth: true, web: 'UserApp/pages/HelpSupport' },
  { name: 'MySupportTickets', path: '/support-tickets', auth: true, web: 'UserApp/pages/MySupportTickets' },
  { name: 'SupportChat', path: '/support-chat/:id', auth: true, web: 'UserApp/pages/SupportChat' },
  { name: 'CustomerChatsList', path: '/chats', auth: true, web: 'UserApp/pages/CustomerChatsList' },
  { name: 'CustomerVendorChat', path: '/chat/vendor/:threadId', auth: true, web: 'UserApp/pages/CustomerVendorChat' },

  /* ── legal and info ── */
  { name: 'PrivacyPolicy', path: '/privacy-policy', web: 'UserApp/pages/PrivacyPolicy' },
  { name: 'Support', path: '/support', web: 'UserApp/pages/Support' },
  { name: 'TermsConditions', path: '/terms-and-conditions', web: 'UserApp/pages/TermsConditions' },
  { name: 'UserAgreement', path: '/user-agreement', web: 'UserApp/pages/UserAgreement' },
  { name: 'BusinessOnboardingPolicy', path: '/business-onboarding-policy', web: 'UserApp/pages/BusinessOnboardingPolicy' },
  { name: 'ExecutionAcceptancePolicy', path: '/execution-acceptance-policy', web: 'UserApp/pages/ExecutionAcceptancePolicy' },
  { name: 'ShippingDeliveryPolicy', path: '/shipping-and-delivery-policy', web: 'UserApp/pages/ShippingDeliveryPolicy' },
  { name: 'LegalPage', path: '/legal/:type', web: 'UserApp/pages/LegalPage' },
  { name: 'CookiePolicy', path: '/cookie-policy', web: 'UserApp/pages/LegalPage (cookie)' },
  { name: 'ReturnPolicy', path: '/return-policy', web: 'UserApp/pages/ReturnPolicy' },
  { name: 'WarrantyPolicy', path: '/warranty-policy', web: 'UserApp/pages/WarrantyPolicy' },
  { name: 'AboutUs', path: '/about-us', web: 'UserApp/pages/AboutUs' },

  /* ── B2B company dashboard (B2BRoutes.jsx) ── */
  { name: 'B2BOverview', path: '/b2b-dashboard/overview', aliases: ['/b2b-dashboard'], b2b: true, web: 'B2BAdmin/pages/DashboardOverview' },
  { name: 'B2BEmployees', path: '/b2b-dashboard/employees', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/EmployeeManagement' },
  { name: 'B2BEmployeeProfile', path: '/b2b-dashboard/employees/:id', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/EmployeeProfile' },
  { name: 'B2BEmployeePurchases', path: '/b2b-dashboard/employee-purchases', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/EmployeePurchases' },
  { name: 'B2BWalletRequests', path: '/b2b-dashboard/wallet-requests', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/WalletRequests' },
  { name: 'B2BRFQs', path: '/b2b-dashboard/rfqs', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/RFQs' },
  { name: 'B2BCreateRFQ', path: '/b2b-dashboard/rfqs/new', aliases: ['/b2b-dashboard/rfqs/:id/edit'], b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/CreateRFQ' },
  { name: 'B2BRFQDetail', path: '/b2b-dashboard/rfqs/:id', aliases: ['/b2b-dashboard/direct-rfqs/:id'], b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/RFQDetail' },
  { name: 'B2BMultiRFQs', path: '/b2b-dashboard/multi-rfqs', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/MultiRFQs' },
  { name: 'B2BMultiRFQCart', path: '/b2b-dashboard/multi-rfqs/cart', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/MultiRFQs' },
  { name: 'B2BMultiRFQDetail', path: '/b2b-dashboard/multi-rfqs/:id', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/MultiRFQs' },
  { name: 'B2BQuotations', path: '/b2b-dashboard/quotations', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/Quotations' },
  { name: 'B2BRFQDiscussions', path: '/b2b-dashboard/discussions', b2b: true, permission: 'rfq', web: 'B2BAdmin/pages/RFQDiscussions' },
  { name: 'B2BShopChats', path: '/b2b-dashboard/shop-chats', b2b: true, permission: 'shopChats', web: 'B2BAdmin/pages/ShopChats' },
  { name: 'B2BPurchaseOrders', path: '/b2b-dashboard/purchase-orders', b2b: true, web: 'B2BAdmin/pages/PurchaseOrders' },
  { name: 'B2BRfqPayments', path: '/b2b-dashboard/rfq-payments', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/RfqPayments' },
  { name: 'B2BCompanyPOs', path: '/b2b-dashboard/company-pos', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/CompanyPOs' },
  { name: 'B2BPOSignatories', path: '/b2b-dashboard/po-signatories', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/POSignatories' },
  { name: 'B2BPORequests', path: '/b2b-dashboard/po-requests', b2b: true, web: 'B2BAdmin/pages/PORequests' },
  { name: 'B2BCompanyProfile', path: '/b2b-dashboard/company-profile', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/CompanyProfile' },
  { name: 'B2BLegalDocuments', path: '/b2b-dashboard/legal-documents', b2b: true, web: 'B2BAdmin/pages/LegalDocuments' },
  { name: 'B2BAdminProfile', path: '/b2b-dashboard/admin-profile', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/AdminProfile' },
  { name: 'B2BActivityLogs', path: '/b2b-dashboard/activity-logs', b2b: true, adminOnly: true, web: 'B2BAdmin/pages/ActivityLogs' },
  { name: 'B2BNotifications', path: '/b2b-dashboard/notifications', b2b: true, web: 'B2BAdmin/pages/Notifications' },
  { name: 'B2BSettings', path: '/b2b-dashboard/settings', b2b: true, web: 'B2BAdmin/pages/Settings' },
  { name: 'B2BProductRequestHistory', path: '/b2b-dashboard/product-requests', b2b: true, permission: 'sourceNow', web: 'UserApp/pages/ProductRequestHistory' },
  { name: 'B2BProductRequestForm', path: '/b2b-dashboard/product-requests/new', b2b: true, permission: 'sourceNow', web: 'UserApp/pages/ProductRequestForm' },
  { name: 'B2BProductRequestDetail', path: '/b2b-dashboard/product-requests/:id', b2b: true, permission: 'sourceNow', web: 'UserApp/pages/ProductRequestDetail' },
  { name: 'B2BSupportDesk', path: '/b2b-dashboard/support', aliases: ['/b2b-dashboard/support-desk'], b2b: true, permission: 'supportDesk', web: 'B2BAdmin/pages/AdminSupportDesk' },
];
