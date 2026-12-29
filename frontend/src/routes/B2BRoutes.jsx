import { lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import B2BProtectedRoute from "../modules/B2BAdmin/components/B2BProtectedRoute";
import B2BDashboardLayout from "../modules/B2BAdmin/components/Layout/B2BDashboardLayout";
import { useB2BAdminStore } from "../modules/B2BAdmin/store/b2bAdminStore";
import EmployeeAccessGuard from "../modules/B2BAdmin/components/EmployeeAccessGuard";

// Lazy Loaded Pages
const B2BDashboardOverview = lazy(() => import("../modules/B2BAdmin/pages/DashboardOverview"));
const B2BEmployeeManagement = lazy(() => import("../modules/B2BAdmin/pages/EmployeeManagement"));
const B2BCompanyProfile = lazy(() => import("../modules/B2BAdmin/pages/CompanyProfile"));
const B2BLegalDocuments = lazy(() => import("../modules/B2BAdmin/pages/LegalDocuments"));
const B2BAdminProfile = lazy(() => import("../modules/B2BAdmin/pages/AdminProfile"));
const B2BEmployeeProfile = lazy(() => import("../modules/B2BAdmin/pages/EmployeeProfile"));
const B2BEmployeePurchases = lazy(() => import("../modules/B2BAdmin/pages/EmployeePurchases"));
const B2BWalletRequests = lazy(() => import("../modules/B2BAdmin/pages/WalletRequests"));
const B2BActivityLogs = lazy(() => import("../modules/B2BAdmin/pages/ActivityLogs"));
const B2BNotifications = lazy(() => import("../modules/B2BAdmin/pages/Notifications"));
const B2BDashboardSettings = lazy(() => import("../modules/B2BAdmin/pages/Settings"));
const B2BRFQs = lazy(() => import("../modules/B2BAdmin/pages/RFQs"));
const B2BCreateRFQ = lazy(() => import("../modules/B2BAdmin/pages/CreateRFQ"));
const B2BRFQDetail = lazy(() => import("../modules/B2BAdmin/pages/RFQDetail"));
const B2BQuotations = lazy(() => import("../modules/B2BAdmin/pages/Quotations"));
const B2BRFQDiscussions = lazy(() => import("../modules/B2BAdmin/pages/RFQDiscussions"));
const B2BPurchaseOrders = lazy(() => import("../modules/B2BAdmin/pages/PurchaseOrders"));
const B2BRfqPayments = lazy(() => import("../modules/B2BAdmin/pages/RfqPayments"));
const B2BCompanyPOs = lazy(() => import("../modules/B2BAdmin/pages/CompanyPOs"));
const B2BPORequests = lazy(() => import("../modules/B2BAdmin/pages/PORequests"));
const B2BPOSignatories = lazy(() => import("../modules/B2BAdmin/pages/POSignatories"));
const ShopChats = lazy(() => import("../modules/B2BAdmin/pages/ShopChats"));
const UserProductRequestHistory = lazy(() => import("../modules/UserApp/pages/ProductRequestHistory"));
const UserProductRequestDetail = lazy(() => import("../modules/UserApp/pages/ProductRequestDetail"));
const UserProductRequestForm = lazy(() => import("../modules/UserApp/pages/ProductRequestForm"));
const B2BMultiRFQs = lazy(() => import("../modules/B2BAdmin/pages/MultiRFQs").then((m) => ({ default: m.B2BMultiRFQs })));
const B2BMultiRFQCart = lazy(() => import("../modules/B2BAdmin/pages/MultiRFQs").then((m) => ({ default: m.B2BMultiRFQCart })));
const B2BMultiRFQDetail = lazy(() => import("../modules/B2BAdmin/pages/MultiRFQs").then((m) => ({ default: m.B2BMultiRFQDetail })));
const AdminSupportDesk = lazy(() => import("../modules/B2BAdmin/pages/AdminSupportDesk"));

const B2BIndexRoute = () => {
  const { adminProfile } = useB2BAdminStore();
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  if (isEmployee) {
    return <Navigate to="/b2b-dashboard/rfqs" replace />;
  }
  return <Navigate to="/b2b-dashboard/overview" replace />;
};

export default function B2BRoutes() {
  return (
    <Routes>
      <Route
        path="/"
        element={
          <B2BProtectedRoute>
            <B2BDashboardLayout />
          </B2BProtectedRoute>
        }
      >
        <Route index element={<B2BIndexRoute />} />
        <Route path="overview" element={<B2BDashboardOverview />} />
        <Route path="employees" element={<EmployeeAccessGuard adminOnly><B2BEmployeeManagement /></EmployeeAccessGuard>} />
        <Route path="employees/:id" element={<EmployeeAccessGuard adminOnly><B2BEmployeeProfile /></EmployeeAccessGuard>} />
        <Route path="employee-purchases" element={<EmployeeAccessGuard adminOnly><B2BEmployeePurchases /></EmployeeAccessGuard>} />
        <Route path="wallet-requests" element={<EmployeeAccessGuard adminOnly><B2BWalletRequests /></EmployeeAccessGuard>} />
        <Route path="rfqs" element={<EmployeeAccessGuard permission="rfq"><B2BRFQs /></EmployeeAccessGuard>} />
        <Route path="rfqs/new" element={<EmployeeAccessGuard permission="rfq"><B2BCreateRFQ /></EmployeeAccessGuard>} />
        <Route path="rfqs/:id" element={<EmployeeAccessGuard permission="rfq"><B2BRFQDetail /></EmployeeAccessGuard>} />
        <Route path="rfqs/:id/edit" element={<EmployeeAccessGuard permission="rfq"><B2BCreateRFQ /></EmployeeAccessGuard>} />
        <Route path="direct-rfqs/:id" element={<EmployeeAccessGuard permission="rfq"><B2BRFQDetail /></EmployeeAccessGuard>} />
        <Route path="multi-rfqs" element={<EmployeeAccessGuard permission="rfq"><B2BMultiRFQs /></EmployeeAccessGuard>} />
        <Route path="multi-rfqs/cart" element={<EmployeeAccessGuard permission="rfq"><B2BMultiRFQCart /></EmployeeAccessGuard>} />
        <Route path="multi-rfqs/:id" element={<EmployeeAccessGuard permission="rfq"><B2BMultiRFQDetail /></EmployeeAccessGuard>} />
        <Route path="quotations" element={<EmployeeAccessGuard permission="rfq"><B2BQuotations /></EmployeeAccessGuard>} />
        <Route path="discussions" element={<EmployeeAccessGuard permission="rfq"><B2BRFQDiscussions /></EmployeeAccessGuard>} />
        <Route path="shop-chats" element={<EmployeeAccessGuard permission="shopChats"><ShopChats /></EmployeeAccessGuard>} />
        <Route path="purchase-orders" element={<B2BPurchaseOrders />} />
        <Route path="rfq-payments" element={<B2BRfqPayments />} />
        <Route path="company-pos" element={<EmployeeAccessGuard adminOnly><B2BCompanyPOs /></EmployeeAccessGuard>} />
        <Route path="po-signatories" element={<EmployeeAccessGuard adminOnly><B2BPOSignatories /></EmployeeAccessGuard>} />
        <Route path="po-requests" element={<B2BPORequests />} />
        <Route path="company-profile" element={<EmployeeAccessGuard adminOnly><B2BCompanyProfile /></EmployeeAccessGuard>} />
        <Route path="legal-documents" element={<B2BLegalDocuments />} />
        <Route path="admin-profile" element={<EmployeeAccessGuard adminOnly><B2BAdminProfile /></EmployeeAccessGuard>} />
        <Route path="activity-logs" element={<EmployeeAccessGuard adminOnly><B2BActivityLogs /></EmployeeAccessGuard>} />
        <Route path="notifications" element={<B2BNotifications />} />
        <Route path="settings" element={<B2BDashboardSettings />} />
        <Route path="product-requests" element={<EmployeeAccessGuard permission="sourceNow"><UserProductRequestHistory /></EmployeeAccessGuard>} />
        <Route path="product-requests/new" element={<EmployeeAccessGuard permission="sourceNow"><UserProductRequestForm /></EmployeeAccessGuard>} />
        <Route path="product-requests/:id" element={<EmployeeAccessGuard permission="sourceNow"><UserProductRequestDetail /></EmployeeAccessGuard>} />
        <Route path="support" element={<EmployeeAccessGuard permission="supportDesk"><AdminSupportDesk /></EmployeeAccessGuard>} />
        <Route path="support-desk" element={<Navigate to="/b2b-dashboard/support" replace />} />
      </Route>
    </Routes>
  );
}
