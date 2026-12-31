import { lazy, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import ProtectedRoute from "../shared/components/Auth/ProtectedRoute";
import RouteWrapper from "../shared/components/RouteWrapper";
import { useUIStore } from "../shared/store/useStore";

// Lazy Loaded Pages
const UserProductRequestForm = lazy(() => import("../modules/UserApp/pages/ProductRequestForm"));
const UserProductRequestHistory = lazy(() => import("../modules/UserApp/pages/ProductRequestHistory"));
const UserProductRequestDetail = lazy(() => import("../modules/UserApp/pages/ProductRequestDetail"));

// Core Mobile/UserApp Pages (Statically Imported for Quick Opening)
import MobileHome from "../modules/UserApp/pages/Home";
import MobileProductDetail from "../modules/UserApp/pages/ProductDetail";
import MobileCategories from "../modules/UserApp/pages/categories";
import MobileSearch from "../modules/UserApp/pages/Search";

// Secondary Mobile/UserApp Pages (Lazy Loaded)
const RefurbishedCatalog = lazy(() => import("../modules/UserApp/pages/RefurbishedCatalog"));
const MobileSeller = lazy(() => import("../modules/UserApp/pages/Seller"));
const AllSellers = lazy(() => import("../modules/UserApp/pages/AllSellers"));
const CompareProducts = lazy(() => import("../modules/UserApp/pages/Compare"));
const MobileCategory = lazy(() => import("../modules/UserApp/pages/Category"));
const MobileBrand = lazy(() => import("../modules/UserApp/pages/Brand"));
const VerifyPhone = lazy(() => import("../modules/UserApp/pages/VerifyPhone"));
const AllBrands = lazy(() => import("../modules/UserApp/pages/Brands"));
const MobileCheckout = lazy(() => import("../modules/UserApp/pages/Checkout"));
const MobileLogin = lazy(() => import("../modules/UserApp/pages/Login"));
const MobileHelpSupport = lazy(() => import("../modules/UserApp/pages/HelpSupport"));
const MySupportTickets = lazy(() => import("../modules/UserApp/pages/MySupportTickets"));
const SupportChat = lazy(() => import("../modules/UserApp/pages/SupportChat"));
const CustomerVendorChat = lazy(() => import("../modules/UserApp/pages/CustomerVendorChat"));
const CustomerChatsList = lazy(() => import("../modules/UserApp/pages/CustomerChatsList"));
const MobileRegister = lazy(() => import("../modules/UserApp/pages/Register"));
const MobileVerification = lazy(() => import("../modules/UserApp/pages/Verification"));
const MobileForgotPassword = lazy(() => import("../modules/UserApp/pages/ForgotPassword"));
const MobileResetPassword = lazy(() => import("../modules/UserApp/pages/ResetPassword"));
const MobileProfile = lazy(() => import("../modules/UserApp/pages/Profile"));
const MobileWallet = lazy(() => import("../modules/UserApp/pages/Wallet"));
const MobileSettings = lazy(() => import("../modules/UserApp/pages/Settings"));

const UserNotifications = lazy(() => import("../modules/UserApp/pages/Notifications"));
const MobileOrders = lazy(() => import("../modules/UserApp/pages/Orders"));
const MobileOrderDetail = lazy(() => import("../modules/UserApp/pages/OrderDetail"));
const LoyaltyHistory = lazy(() => import("../modules/UserApp/pages/LoyaltyHistory"));
const MobileRFQDetail = lazy(() => import("../modules/UserApp/pages/RFQDetail"));
const RFQList = lazy(() => import("../modules/UserApp/pages/RFQList"));
const ConsumerRFQs = lazy(() => import("../modules/UserApp/pages/ConsumerRFQs"));
const ConsumerRFQDetailPage = lazy(() => import("../modules/UserApp/pages/ConsumerRFQDetail"));
const MobileAddresses = lazy(() => import("../modules/UserApp/pages/Addresses"));
const MobileWishlist = lazy(() => import("../modules/UserApp/pages/Wishlist"));
const MobileCart = lazy(() => import("../modules/UserApp/pages/Cart"));
const MobileOffers = lazy(() => import("../modules/UserApp/pages/Offers"));
const FestivalLandingPage = lazy(() => import("../modules/UserApp/pages/FestivalLandingPage"));
const B2BApplicationStatus = lazy(() => import("../modules/UserApp/pages/B2BApplicationStatus"));
const MobileDailyDeals = lazy(() => import("../modules/UserApp/pages/DailyDeals"));
const MobileFlashSale = lazy(() => import("../modules/UserApp/pages/FlashSale"));
const MobileNewArrivals = lazy(() => import("../modules/UserApp/pages/NewArrivals"));
const MobileCampaignSale = lazy(() => import("../modules/UserApp/pages/CampaignSale"));
const MobileTrackOrder = lazy(() => import("../modules/UserApp/pages/TrackOrder"));
const MobileOrderConfirmation = lazy(() => import("../modules/UserApp/pages/OrderConfirmation"));
const PortalSelection = lazy(() => import("../modules/UserApp/pages/PortalSelection"));
const PortalWelcome = lazy(() => import("../modules/UserApp/pages/PortalWelcome"));
const PortalPoliciesHub = lazy(() => import("../modules/UserApp/pages/PortalPoliciesHub"));
const EditablePolicy = lazy(() => import("../modules/UserApp/components/EditablePolicy"));
const UserPrivacyPolicy = lazy(() => import("../modules/UserApp/pages/PrivacyPolicy"));
const UserSupport = lazy(() => import("../modules/UserApp/pages/Support"));
const UserTermsConditions = lazy(() => import("../modules/UserApp/pages/TermsConditions"));
const UserAgreement = lazy(() => import("../modules/UserApp/pages/UserAgreement"));
const LegalPage = lazy(() => import("../modules/UserApp/pages/LegalPage"));
const UserReturnPolicy = lazy(() => import("../modules/UserApp/pages/ReturnPolicy"));
const UserWarrantyPolicy = lazy(() => import("../modules/UserApp/pages/WarrantyPolicy"));
const BusinessOnboardingPolicy = lazy(() => import("../modules/UserApp/pages/BusinessOnboardingPolicy"));
const ExecutionAcceptancePolicy = lazy(() => import("../modules/UserApp/pages/ExecutionAcceptancePolicy"));
const ShippingDeliveryPolicy = lazy(() => import("../modules/UserApp/pages/ShippingDeliveryPolicy"));
const AboutUs = lazy(() => import("../modules/UserApp/pages/AboutUs"));
const Returns = lazy(() => import("../modules/UserApp/pages/Returns"));
const ReturnRequestForm = lazy(() => import("../modules/UserApp/pages/ReturnRequestForm"));
const ReturnDetail = lazy(() => import("../modules/UserApp/pages/ReturnDetail"));
const SharedRegistryPage = lazy(() => import("../modules/UserApp/pages/SharedRegistryPage"));

// Sub-routes modules
import AdminRoutes from "./AdminRoutes";
import { ADMIN_BASE_ROUTE } from "../modules/Admin/config/adminRoutesConfig";
import VendorRoutes from "./VendorRoutes";
import DeliveryRoutes from "./DeliveryRoutes";
import B2BRoutes from "./B2BRoutes";

const CartRouteHandler = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const openCart = useUIStore((state) => state.openCart);
  const toggleCart = useUIStore((state) => state.toggleCart);

  useEffect(() => {
    if (typeof openCart === "function") {
      openCart();
    } else if (typeof toggleCart === "function") {
      toggleCart();
    }
    const stateFrom = location.state?.from;
    if (stateFrom && stateFrom !== "/cart") {
      navigate(stateFrom, { replace: true });
    } else if (window.history.length > 2) {
      navigate(-1, { replace: true });
    } else {
      navigate("/home", { replace: true });
    }
  }, [openCart, toggleCart, navigate, location]);

  return null;
};

export default function PortalRoutes() {
  return (
    <Routes>
      {/* Backward Compatibility Redirects */}
      <Route path="/portal" element={<Navigate to="/" replace />} />
      <Route path="/portal/retail" element={<Navigate to="/retail" replace />} />
      <Route path="/portal/business" element={<Navigate to="/business" replace />} />

      {/* Main Selection & Welcome pages directly on root domain */}
      <Route
        path="/"
        element={
          <RouteWrapper>
            <PortalSelection />
          </RouteWrapper>
        }
      />
      <Route
        path="/retail"
        element={
          <RouteWrapper>
            <PortalWelcome type="retail" />
          </RouteWrapper>
        }
      />
      <Route
        path="/business"
        element={
          <RouteWrapper>
            <PortalWelcome type="business" />
          </RouteWrapper>
        }
      />
      <Route
        path="/portal/policies/:portalType"
        element={
          <RouteWrapper>
            <PortalPoliciesHub />
          </RouteWrapper>
        }
      />
      <Route
        path="/portal/policies"
        element={<Navigate to="/portal/policies/b2c" replace />}
      />

      {/* Delegated Route Domains */}
      <Route path={`${ADMIN_BASE_ROUTE}/*`} element={<AdminRoutes />} />
      {/* Decommissioned /admin routes safely redirect to public portal root */}
      <Route path="/admin/*" element={<Navigate to="/" replace />} />
      <Route path="/admin" element={<Navigate to="/" replace />} />
      <Route path="/vendor/*" element={<VendorRoutes />} />
      <Route path="/delivery/*" element={<DeliveryRoutes />} />
      <Route path="/b2b-dashboard/*" element={<B2BRoutes />} />

      {/* Mobile Portal Pages */}
      <Route
        path="/home"
        element={
          <RouteWrapper>
            <MobileHome />
          </RouteWrapper>
        }
      />
      <Route
        path="/product/:id"
        element={
          <RouteWrapper>
            <MobileProductDetail />
          </RouteWrapper>
        }
      />
      <Route
        path="/compare"
        element={
          <RouteWrapper>
            <CompareProducts />
          </RouteWrapper>
        }
      />
      <Route
        path="/sellers"
        element={
          <RouteWrapper>
            <AllSellers />
          </RouteWrapper>
        }
      />
      <Route
        path="/seller/:id"
        element={
          <RouteWrapper>
            <MobileSeller />
          </RouteWrapper>
        }
      />
      <Route
        path="/category/:id"
        element={
          <RouteWrapper>
            <MobileCategory />
          </RouteWrapper>
        }
      />
      <Route
        path="/brand/:id"
        element={
          <RouteWrapper>
            <MobileBrand />
          </RouteWrapper>
        }
      />
      <Route
        path="/brands"
        element={
          <RouteWrapper>
            <AllBrands />
          </RouteWrapper>
        }
      />
      <Route
        path="/categories"
        element={
          <RouteWrapper>
            <MobileCategories />
          </RouteWrapper>
        }
      />
      <Route
        path="/refurbished-categories"
        element={
          <RouteWrapper>
            <RefurbishedCatalog />
          </RouteWrapper>
        }
      />
      <Route
        path="/search"
        element={
          <RouteWrapper>
            <MobileSearch />
          </RouteWrapper>
        }
      />
      <Route
        path="/cart"
        element={
          <RouteWrapper>
            <MobileCart />
          </RouteWrapper>
        }
      />
      <Route
        path="/checkout"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileCheckout />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />

      <Route
        path="/login"
        element={
          <RouteWrapper>
            <MobileLogin isB2BRoute={false} />
          </RouteWrapper>
        }
      />
      <Route path="/b2b/application-status" element={<RouteWrapper><B2BApplicationStatus /></RouteWrapper>} />
      <Route
        path="/b2b/login"
        element={
          <RouteWrapper>
            <MobileLogin isB2BRoute={true} />
          </RouteWrapper>
        }
      />
      <Route
        path="/register"
        element={
          <RouteWrapper>
            <MobileRegister isB2BRoute={false} />
          </RouteWrapper>
        }
      />
      <Route
        path="/b2b/register"
        element={
          <RouteWrapper>
            <MobileRegister isB2BRoute={true} />
          </RouteWrapper>
        }
      />
      <Route
        path="/verification"
        element={
          <RouteWrapper>
            <MobileVerification />
          </RouteWrapper>
        }
      />
      <Route
        path="/verify-phone"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <VerifyPhone />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/forgot-password"
        element={
          <RouteWrapper>
            <MobileForgotPassword />
          </RouteWrapper>
        }
      />
      <Route
        path="/reset-password"
        element={
          <RouteWrapper>
            <MobileResetPassword />
          </RouteWrapper>
        }
      />
      <Route
        path="/wishlist"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileWishlist />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/offers"
        element={
          <RouteWrapper>
            <MobileOffers />
          </RouteWrapper>
        }
      />
      <Route
        path="/festival-campaign"
        element={
          <RouteWrapper>
            <FestivalLandingPage />
          </RouteWrapper>
        }
      />
      <Route
        path="/daily-deals"
        element={
          <RouteWrapper>
            <MobileDailyDeals />
          </RouteWrapper>
        }
      />
      <Route
        path="/flash-sale"
        element={
          <RouteWrapper>
            <MobileFlashSale />
          </RouteWrapper>
        }
      />
      <Route
        path="/new-arrivals"
        element={
          <RouteWrapper>
            <MobileNewArrivals />
          </RouteWrapper>
        }
      />
      <Route
        path="/sale/:slug"
        element={
          <RouteWrapper>
            <MobileCampaignSale />
          </RouteWrapper>
        }
      />
      <Route
        path="/order-confirmation/:orderId"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileOrderConfirmation />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/orders/:orderId"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileOrderDetail />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/rfq/:id"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileRFQDetail />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/consumer-rfqs"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <ConsumerRFQs />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/consumer-rfqs/:id"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <ConsumerRFQDetailPage />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/rfqs"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <RFQList />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/track-order/:orderId"
        element={
          <RouteWrapper>
            <MobileTrackOrder />
          </RouteWrapper>
        }
      />
      <Route
        path="/profile"
        element={
          <RouteWrapper>
            <MobileProfile />
          </RouteWrapper>
        }
      />
      <Route
        path="/wallet"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileWallet />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/settings"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileSettings />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />

      <Route
        path="/loyalty-history"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <LoyaltyHistory />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/help-support"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileHelpSupport />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/support-tickets"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MySupportTickets />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/support-chat/:id"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <SupportChat />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/chat/vendor/:threadId"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <CustomerVendorChat />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/chats"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <CustomerChatsList />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/privacy-policy"
        element={
          <RouteWrapper>
            <EditablePolicy slug="privacy"><UserPrivacyPolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/support"
        element={
          <RouteWrapper>
            <UserSupport />
          </RouteWrapper>
        }
      />
      <Route
        path="/terms-and-conditions"
        element={
          <RouteWrapper>
            <EditablePolicy slug="terms" b2bSlug="business-terms"><UserTermsConditions /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/user-agreement"
        element={
          <RouteWrapper>
            <EditablePolicy slug="user-agreement" b2bSlug="business-user-agreement"><UserAgreement /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/business-onboarding-policy"
        element={
          <RouteWrapper>
            <EditablePolicy slug="business-onboarding"><BusinessOnboardingPolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/execution-acceptance-policy"
        element={
          <RouteWrapper>
            <EditablePolicy slug="execution-acceptance"><ExecutionAcceptancePolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/shipping-and-delivery-policy"
        element={
          <RouteWrapper>
            <EditablePolicy b2bSlug="business-shipping-policy"><ShippingDeliveryPolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/legal/policy/:slug"
        element={
          <RouteWrapper>
            <EditablePolicy><LegalPage /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/legal/:type"
        element={
          <RouteWrapper>
            <EditablePolicy><LegalPage /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route path="/cookie-policy" element={<Navigate to="/legal/cookie" replace />} />
      <Route
        path="/return-policy"
        element={
          <RouteWrapper>
            <EditablePolicy slug="return-policy" b2bSlug="business-return-policy"><UserReturnPolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/warranty-policy"
        element={
          <RouteWrapper>
            <EditablePolicy b2bSlug="business-warranty-policy"><UserWarrantyPolicy /></EditablePolicy>
          </RouteWrapper>
        }
      />
      <Route
        path="/about-us"
        element={
          <RouteWrapper>
            <AboutUs />
          </RouteWrapper>
        }
      />
      <Route
        path="/notifications"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <UserNotifications />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/orders"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileOrders />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/addresses"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <MobileAddresses />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/returns"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <Returns />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/returns/request/:orderId"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <ReturnRequestForm />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/returns/:id"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <ReturnDetail />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/product-request/new"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <UserProductRequestForm />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/product-requests/new"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <UserProductRequestForm />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/product-requests"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <UserProductRequestHistory />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />
      <Route
        path="/product-requests/:id"
        element={
          <RouteWrapper>
            <ProtectedRoute>
              <UserProductRequestDetail />
            </ProtectedRoute>
          </RouteWrapper>
        }
      />

      {/* Central Brand & Category Registry Shared URLs */}
      <Route path="/brands/:slug" element={<RouteWrapper><SharedRegistryPage type="BRAND" /></RouteWrapper>} />
      <Route path="/categories/:slug" element={<RouteWrapper><SharedRegistryPage type="CATEGORY" /></RouteWrapper>} />

      {/* Portal fallback for unknown routes redirects to selection */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
