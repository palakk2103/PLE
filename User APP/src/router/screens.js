/**
 * Which screens of routes.js are ported. A screen listed here opens its
 * native component; any other route opens the placeholder, which names the
 * web page still to port. Release builds must have every route listed:
 * `scripts/check-screens.js` fails otherwise.
 *
 * `require` inside a function so each screen's code loads on first open.
 */
export const SCREENS = {
  /* entry */
  PortalSelection: () => require('../user/portal/PortalSelection').PortalSelection,
  PortalWelcome: () => require('../user/portal/PortalWelcome').PortalWelcome,

  /* tabs */
  Home: () => require('../user/home/Home').Home,
  Categories: () => require('../user/catalog/Categories').Categories,
  Search: () => require('../user/catalog/Search').Search,
  Wishlist: () => require('../user/account/Wishlist').Wishlist,
  Profile: () => require('../user/account/Profile').Profile,

  /* catalogue */
  ProductDetail: () => require('../user/catalog/ProductDetail').ProductDetail,

  /* cart and checkout */
  Cart: () => require('../user/shop/Cart').Cart,
  Checkout: () => require('../user/shop/Checkout').Checkout,

  /* auth */
  Login: () => require('../user/auth/Login').Login,
  Register: () => require('../user/auth/Register').Register,
  Verification: () => require('../user/auth/Verification').Verification,
  VerifyPhone: () => require('../user/auth/VerifyPhone').VerifyPhone,
  ForgotPassword: () => require('../user/auth/ForgotPassword').ForgotPassword,
  ResetPassword: () => require('../user/auth/ResetPassword').ResetPassword,
  B2BApplicationStatus: () => require('../user/auth/B2BApplicationStatus').B2BApplicationStatus,

  /* orders */
  Orders: () => require('../user/orders/Orders').Orders,
  OrderConfirmation: () => require('../user/orders/OrderConfirmation').OrderConfirmation,
  OrderDetail: () => require('../user/orders/OrderDetail').OrderDetail,
  TrackOrder: () => require('../user/orders/TrackOrder').TrackOrder,
  /* returns */
  Returns: () => require('../user/returns/Returns').Returns,
  ReturnRequestForm: () => require('../user/returns/ReturnRequestForm').ReturnRequestForm,
  ReturnDetail: () => require('../user/returns/ReturnDetail').ReturnDetail,
  /* account */
  Addresses: () => require('../user/account/Addresses').Addresses,
  Notifications: () => require('../user/account/Notifications').Notifications,
  LoyaltyHistory: () => require('../user/account/LoyaltyHistory').LoyaltyHistory,
  Wallet: () => require('../user/account/Wallet').Wallet,
  Settings: () => require('../user/account/Settings').Settings,
  /* support and chat */
  HelpSupport: () => require('../user/support/HelpSupport').HelpSupport,
  Support: () => require('../user/support/Support').Support,
  MySupportTickets: () => require('../user/support/MySupportTickets').MySupportTickets,
  SupportChat: () => require('../user/support/SupportChat').SupportChat,
  CustomerChatsList: () => require('../user/support/CustomerChatsList').CustomerChatsList,
  CustomerVendorChat: () => require('../user/support/CustomerVendorChat').CustomerVendorChat,
  /* quotations */
  RFQDetail: () => require('../user/rfq/RFQDetail').RFQDetail,
  ConsumerRFQs: () => require('../user/rfq/ConsumerRFQ').ConsumerRFQs,
  ConsumerRFQDetail: () => require('../user/rfq/ConsumerRFQ').ConsumerRFQDetail,
  /* product (Source Now) requests: the same screens serve /b2b-dashboard/product-requests */
  ProductRequestHistory: () => require('../user/requests/ProductRequestHistory').ProductRequestHistory,
  ProductRequestForm: () => require('../user/requests/ProductRequestForm').ProductRequestForm,
  ProductRequestDetail: () => require('../user/requests/ProductRequestDetail').ProductRequestDetail,
  /* catalogue browsing */
  Category: () => require('../user/catalog/Category').Category,
  Brand: () => require('../user/catalog/Brand').Brand,
  Brands: () => require('../user/catalog/Brands').Brands,
  Seller: () => require('../user/catalog/Seller').Seller,
  AllSellers: () => require('../user/catalog/AllSellers').AllSellers,
  Compare: () => require('../user/catalog/Compare').Compare,
  RefurbishedCatalog: () => require('../user/catalog/RefurbishedCatalog').RefurbishedCatalog,
  /* deals and campaigns */
  Offers: () => require('../user/deals/Offers').Offers,
  FestivalLandingPage: () => require('../user/deals/FestivalLandingPage').FestivalLandingPage,
  DailyDeals: () => require('../user/deals/DealsListing').DailyDeals,
  FlashSale: () => require('../user/deals/DealsListing').FlashSale,
  NewArrivals: () => require('../user/deals/NewArrivals').NewArrivals,
  CampaignSale: () => require('../user/deals/CampaignSale').CampaignSale,
  /* B2B dashboard */
  B2BOverview: () => require('../user/b2b/DashboardOverview').DashboardOverview,
  B2BEmployees: () => require('../user/b2b/EmployeeManagement').EmployeeManagement,
  B2BEmployeeProfile: () => require('../user/b2b/EmployeeProfile').EmployeeProfile,
  B2BEmployeePurchases: () => require('../user/b2b/EmployeePurchases').EmployeePurchases,
  B2BWalletRequests: () => require('../user/b2b/WalletRequests').WalletRequests,
  B2BActivityLogs: () => require('../user/b2b/SimplePages').ActivityLogs,
  B2BNotifications: () => require('../user/b2b/SimplePages').B2BNotifications,
  B2BAdminProfile: () => require('../user/b2b/SimplePages').AdminProfile,
  B2BProductRequestHistory: () => require('../user/b2b/B2BProductRequests').B2BProductRequestHistory,
  B2BProductRequestForm: () => require('../user/b2b/B2BProductRequests').B2BProductRequestForm,
  B2BProductRequestDetail: () => require('../user/b2b/B2BProductRequests').B2BProductRequestDetail,
  B2BRFQs: () => require('../user/b2b/RFQs').B2BRFQs,
  RFQList: () => require('../user/b2b/RFQs').RFQList,
  B2BCreateRFQ: () => require('../user/b2b/CreateRFQ').CreateRFQ,
  B2BRFQDetail: () => require('../user/b2b/RFQDetail').RFQDetail,
  B2BMultiRFQs: () => require('../user/b2b/MultiRFQs').B2BMultiRFQs,
  B2BMultiRFQCart: () => require('../user/b2b/MultiRFQs').B2BMultiRFQCart,
  B2BMultiRFQDetail: () => require('../user/b2b/MultiRFQs').B2BMultiRFQDetail,
  B2BQuotations: () => require('../user/b2b/Quotations').Quotations,
  B2BRFQDiscussions: () => require('../user/b2b/RFQDiscussions').RFQDiscussions,
  B2BShopChats: () => require('../user/b2b/ShopChats').ShopChats,
  B2BPOSignatories: () => require('../user/b2b/POSignatories').POSignatories,
  B2BPORequests: () => require('../user/b2b/PORequests').PORequests,
  B2BCompanyPOs: () => require('../user/b2b/CompanyPOs').CompanyPOs,
  B2BPurchaseOrders: () => require('../user/b2b/PurchaseOrders').PurchaseOrders,
  B2BRfqPayments: () => require('../user/b2b/RfqPayments').RfqPayments,
  B2BCompanyProfile: () => require('../user/b2b/CompanyProfile').CompanyProfile,
  B2BLegalDocuments: () => require('../user/b2b/LegalDocuments').LegalDocuments,
  B2BSettings: () => require('../user/b2b/B2BSettings').B2BSettings,
  B2BSupportDesk: () => require('../user/b2b/SupportDesk').SupportDesk,
  /* legal and info */
  PortalPoliciesHub: () => require('../user/legal/PortalPoliciesHub').PortalPoliciesHub,
  LegalPage: () => require('../user/legal/LegalPage').LegalPage,
  AboutUs: () => require('../user/legal/AboutUs').AboutUs,
  PrivacyPolicy: () => require('../user/legal/Policies').PrivacyPolicy,
  TermsConditions: () => require('../user/legal/Policies').TermsConditions,
  UserAgreement: () => require('../user/legal/Policies').UserAgreement,
  CookiePolicy: () => require('../user/legal/Policies').CookiePolicy,
  ReturnPolicy: () => require('../user/legal/Policies').ReturnPolicy,
  WarrantyPolicy: () => require('../user/legal/Policies').WarrantyPolicy,
  ShippingDeliveryPolicy: () => require('../user/legal/Policies').ShippingDeliveryPolicy,
  BusinessOnboardingPolicy: () => require('../user/legal/Policies').BusinessOnboardingPolicy,
  ExecutionAcceptancePolicy: () => require('../user/legal/Policies').ExecutionAcceptancePolicy,
};

export default SCREENS;
