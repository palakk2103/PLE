import VendorBankAccountsPanel from '../../components/vendors/VendorBankAccountsPanel';
import VendorKycPanel from '../../components/vendors/VendorKycPanel';
import VendorDocumentReviewPanel from '../../components/vendors/VendorDocumentReviewPanel';
import VendorMonitoringPanel from '../../components/vendors/VendorMonitoringPanel';
import VendorChatsPanel from '../../components/vendors/VendorChatsPanel';
import VendorProductsPanel from '../../components/vendors/VendorProductsPanel';
import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import {
  FiArrowLeft,
  FiMail,
  FiPhone,
  FiMapPin,
  FiShoppingBag,
  FiDollarSign,
  FiClock,
  FiEdit,
  FiPackage,
  FiCheckCircle,
  FiXCircle,
  FiTrendingUp,
  FiUser,
  FiFileText,
  FiShield,
} from "react-icons/fi";
import { motion } from "framer-motion";
import { useVendorStore } from "../../store/vendorStore";
import { getAllOrders, getVendorCommissions, getVendorDocuments, updateVendorDocumentStatus, verifyVendorBusiness, rejectVendorBusiness, toggleVendorActive, rejectVendorApplicationAppeal } from "../../services/adminService";
import { getAdminVendorDynamicDashboard, getAdminQmfos } from "../../../../shared/services/qmfService";
import Badge from "../../../../shared/components/Badge";
import DataTable from "../../components/DataTable";
import { formatPrice } from "../../../../shared/utils/helpers";
// import { formatDateTime } from '../../../utils/adminHelpers';
import toast from "react-hot-toast";
import api from "../../../../shared/utils/api";

const VendorDetail = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { getVendor, updateVendorStatus, updateCommissionRate } =
    useVendorStore();

  const [vendor, setVendor] = useState(null);
  const [vendorOrders, setVendorOrders] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [earningsSummary, setEarningsSummary] = useState(null);
  const [activeTab, setActiveTab] = useState("overview");
  const [isEditingCommission, setIsEditingCommission] = useState(false);
  const [commissionRate, setCommissionRate] = useState("");
  const [isRefurbishedEnabled, setIsRefurbishedEnabled] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectRemark, setRejectRemark] = useState("");
  const [showB2BRejectModal, setShowB2BRejectModal] = useState(false);
  const [b2bRejectRemark, setB2bRejectRemark] = useState("");
  const [showUnflagModal, setShowUnflagModal] = useState(false);
  const [unflagReason, setUnflagReason] = useState("");
  const [isUnflagging, setIsUnflagging] = useState(false);
  const [showFlagModal, setShowFlagModal] = useState(false);
  const [manualFlagReason, setManualFlagReason] = useState("");
  const [isFlagging, setIsFlagging] = useState(false);
  const [showRejectAppealModal, setShowRejectAppealModal] = useState(false);
  const [rejectAppealRemarks, setRejectAppealRemarks] = useState("");
  const [isRejectingAppeal, setIsRejectingAppeal] = useState(false);
  const [billingSystem, setBillingSystem] = useState({ loading: false, dashboard: null, qmfos: [] });
  const isSameVendorId = (a, b) => String(a) === String(b);

  useEffect(() => {
    if (activeTab !== "settings" || !id) return;
    setBillingSystem((prev) => ({ ...prev, loading: true }));
    Promise.all([
      getAdminVendorDynamicDashboard(id).catch(() => ({ data: null })),
      getAdminQmfos({ vendorId: id }).catch(() => ({ data: { qmfos: [] } })),
    ]).then(([dashRes, qRes]) => {
      setBillingSystem({
        loading: false,
        dashboard: dashRes?.data || null,
        qmfos: qRes?.data?.qmfos || [],
      });
    });
  }, [activeTab, id]);

  const handleVerifyBusiness = async () => {
    try {
      await verifyVendorBusiness(id);
      setVendor(prev => ({
        ...prev,
        verificationStatus: 'Approved',
        status: 'approved'
      }));
      toast.success("Business verified and vendor approved!");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to verify business.");
    }
  };

  const handleRejectBusinessSubmit = async () => {
    if (!rejectRemark.trim()) {
      toast.error("Please enter a remark.");
      return;
    }
    try {
      await rejectVendorBusiness(id, rejectRemark);
      setVendor(prev => ({
        ...prev,
        verificationStatus: 'Rejected',
        status: 'rejected',
        verificationRemark: rejectRemark
      }));
      setShowRejectModal(false);
      setRejectRemark("");
      toast.success("Business verification rejected.");
    } catch {
      toast.error("Failed to reject business.");
    }
  };

  const handleApproveB2B = async () => {
    try {
      await api.patch(`/admin/vendors/b2b-applications/${id}/approve`);
      setVendor(prev => ({
        ...prev,
        b2bSellingStatus: 'approved',
        b2bSellingApprovedAt: new Date().toISOString()
      }));
      toast.success("B2B wholesale selling authorization approved!");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to approve B2B selling.");
    }
  };

  const handleRejectB2BSubmit = async () => {
    if (!b2bRejectRemark.trim()) {
      toast.error("Please enter a rejection remark.");
      return;
    }
    try {
      await api.patch(`/admin/vendors/b2b-applications/${id}/reject`, { remark: b2bRejectRemark.trim() });
      setVendor(prev => ({
        ...prev,
        b2bSellingStatus: 'rejected',
        b2bSellingRejectionReason: b2bRejectRemark.trim()
      }));
      setShowB2BRejectModal(false);
      setB2bRejectRemark("");
      toast.success("B2B application rejected.");
    } catch (err) {
      toast.error(err.response?.data?.message || "Failed to reject B2B application.");
    }
  };

  const handleToggleRefurbished = async () => {
    try {
      const newVal = !isRefurbishedEnabled;
      
      // Update via backend API instead of local storage
      await api.patch(`/admin/vendors/${id}/status`, { isRefurbishedSeller: newVal });
      
      setIsRefurbishedEnabled(newVal);
      if (newVal) {
        toast.success("Refurbished selling permission enabled for this seller.");
      } else {
        toast.error("Refurbished selling permission disabled.");
      }
    } catch {
      toast.error("Failed to update refurbished selling status.");
    }
  };

  const handleUnflagSubmit = async () => {
    if (!unflagReason.trim()) {
      toast.error("Please enter remarks/reason for unflagging.");
      return;
    }
    setIsUnflagging(true);
    try {
      const res = await api.patch(`/admin/vendors/${id}/unflag`, { reason: unflagReason.trim() });
      if (res?.data || res?.statusCode === 200 || res?.success) {
        setVendor(prev => ({
          ...prev,
          isFlagged: false,
          flagReason: null,
          unflagAppeal: prev?.unflagAppeal?.status === 'PENDING' ? {
            ...prev.unflagAppeal,
            status: 'APPROVED',
            adminRemarks: unflagReason.trim(),
            reviewedAt: new Date().toISOString()
          } : prev?.unflagAppeal
        }));
        setShowUnflagModal(false);
        setUnflagReason("");
        toast.success("Vendor account unflagged successfully! Sourcing access restored.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to unflag vendor.");
    } finally {
      setIsUnflagging(false);
    }
  };

  const handleRejectAppealSubmit = async () => {
    if (!rejectAppealRemarks.trim()) {
      toast.error("Please enter remarks/reason for rejecting the appeal.");
      return;
    }
    setIsRejectingAppeal(true);
    try {
      const res = await api.patch(`/admin/vendors/${id}/reject-unflag-appeal`, { remarks: rejectAppealRemarks.trim() });
      if (res?.data || res?.statusCode === 200 || res?.success) {
        setVendor(prev => ({
          ...prev,
          unflagAppeal: {
            ...prev?.unflagAppeal,
            status: 'REJECTED',
            adminRemarks: rejectAppealRemarks.trim(),
            reviewedAt: new Date().toISOString()
          }
        }));
        setShowRejectAppealModal(false);
        setRejectAppealRemarks("");
        toast.success("Vendor unflag appeal has been rejected.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to reject appeal.");
    } finally {
      setIsRejectingAppeal(false);
    }
  };

  const handleManualFlagSubmit = async () => {
    if (!manualFlagReason.trim()) {
      toast.error("Please enter a reason for flagging this vendor.");
      return;
    }
    setIsFlagging(true);
    try {
      const res = await api.patch(`/admin/vendors/${id}/flag`, { reason: manualFlagReason.trim() });
      if (res?.data || res?.statusCode === 200 || res?.success) {
        setVendor(prev => ({
          ...prev,
          isFlagged: true,
          flagReason: manualFlagReason.trim(),
          flaggedAt: new Date().toISOString(),
          strikeCount: (prev?.strikeCount || 0) + 1
        }));
        setShowFlagModal(false);
        setManualFlagReason("");
        toast.success("Vendor account has been FLAGGED.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || "Failed to flag vendor.");
    } finally {
      setIsFlagging(false);
    }
  };

  useEffect(() => {
    const fetchVendorData = async () => {
      // 1. Fetch Vendor Details
      const data = await getVendor(id);
      if (data) {
        setVendor(data);
        setCommissionRate(((data.commissionRate || 0) * 100).toFixed(1));
        setIsRefurbishedEnabled(!!data.isRefurbishedSeller);

        // 2. Fetch Vendor Orders (all pages)
        try {
          const fetchedOrders = [];
          let page = 1;
          let pages = 1;
          do {
            const ordersResponse = await getAllOrders({
              vendorId: id,
              page,
              limit: 200,
            });
            const payload = ordersResponse?.data ?? ordersResponse;
            const orderPage = Array.isArray(payload?.orders) ? payload.orders : [];
            fetchedOrders.push(...orderPage);
            pages = Math.max(Number(payload?.pages) || 1, 1);
            page += 1;
          } while (page <= pages);

          const normalizedOrders = fetchedOrders.map((order) => ({
            ...order,
            id: order.orderId || order._id,
            date: order.date || order.createdAt,
          }));
          setVendorOrders(normalizedOrders);
        } catch (error) {
          console.error("Failed to fetch vendor orders:", error);
          toast.error("Failed to load vendor orders");
        }

        // 3. Fetch vendor commissions for commissions tab + earnings summary
        try {
          const fetchedCommissions = [];
          let page = 1;
          let pages = 1;
          do {
            const response = await getVendorCommissions(id, { page, limit: 200 });
            const payload = response?.data ?? response;
            const pageCommissions = Array.isArray(payload?.commissions)
              ? payload.commissions
              : [];
            fetchedCommissions.push(...pageCommissions);
            pages = Math.max(Number(payload?.pages) || 1, 1);
            page += 1;
          } while (page <= pages);
          setCommissions(fetchedCommissions);
        } catch {
          setCommissions([]);
        }

        // 4. Fetch vendor documents
        try {
          const docsResponse = await getVendorDocuments(id);
          const docsData = docsResponse?.data ?? docsResponse;
          setDocuments(Array.isArray(docsData) ? docsData : []);
        } catch {
          setDocuments([]);
        }
      } else {
        toast.error("Vendor not found");
        navigate("/ple-ops-desk/vendors");
      }
    };
    fetchVendorData();
  }, [id, getVendor, navigate]);

  useEffect(() => {
    if (!vendor) return;

    const summary = commissions.reduce(
      (acc, row) => {
        const earnings = Number(row.vendorEarnings || 0);
        acc.totalEarnings += earnings;
        if (row.status === "pending") acc.pendingEarnings += earnings;
        return acc;
      },
      { totalEarnings: 0, pendingEarnings: 0 }
    );

    setEarningsSummary(summary);
  }, [vendor, commissions]);

  const handleStatusUpdate = async (newStatus) => {
    const success = await updateVendorStatus(vendor.id, newStatus);
    if (success) {
      setVendor({ ...vendor, status: newStatus });
      toast.success(`Vendor status updated to ${newStatus}`);
    } else {
      toast.error(useVendorStore.getState().statusError || "Failed to update vendor status");
    }
  };

  const handleDocumentStatusUpdate = async (docId, status) => {
    try {
      await updateVendorDocumentStatus(docId, status);
      setDocuments((prevDocs) =>
        prevDocs.map((doc) =>
          doc._id === docId ? { ...doc, status } : doc
        )
      );
      toast.success(`Document marked as ${status}`);
    } catch {
      toast.error("Failed to update document status");
    }
  };

  const handleCommissionUpdate = async () => {
    const rate = parseFloat(commissionRate) / 100;
    if (isNaN(rate) || rate < 0 || rate > 1) {
      toast.error("Please enter a valid commission rate (0-100%)");
      return;
    }
    const success = await updateCommissionRate(vendor.id, rate);
    if (success) {
      setVendor({ ...vendor, commissionRate: rate });
      setIsEditingCommission(false);
      toast.success("Commission rate updated successfully");
    } else {
      toast.error("Failed to update commission rate");
    }
  };

  if (!vendor) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Loading...</p>
      </div>
    );
  }

  const orderColumns = [
    {
      key: "id",
      label: "Order ID",
      sortable: true,
    },
    {
      key: "date",
      label: "Date",
      sortable: true,
      render: (value) => new Date(value).toLocaleDateString(),
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => (
        <Badge
          variant={
            value === "delivered"
              ? "success"
              : value === "pending"
                ? "warning"
                : value === "cancelled" || value === "canceled"
                  ? "error"
                  : "info"
          }>
          {value?.toUpperCase() || "N/A"}
        </Badge>
      ),
    },
    {
      key: "total",
      label: "Amount",
      sortable: true,
      render: (_, row) => {
        const vendorItem = row.vendorItems?.find(
          (vi) => isSameVendorId(vi.vendorId, vendor.id)
        );
        return formatPrice(vendorItem?.subtotal || 0);
      },
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <button
          onClick={() => navigate(`/ple-ops-desk/orders/${row.id}`)}
          className="px-3 py-1 text-sm text-blue-600 hover:bg-blue-50 rounded-lg transition-colors">
          View
        </button>
      ),
    },
  ];

  const commissionColumns = [
    {
      key: "orderId",
      label: "Order ID",
      sortable: true,
    },
    {
      key: "createdAt",
      label: "Date",
      sortable: true,
      render: (value) => new Date(value).toLocaleDateString(),
    },
    {
      key: "subtotal",
      label: "Subtotal",
      sortable: true,
      render: (value) => formatPrice(value),
    },
    {
      key: "commission",
      label: "Commission",
      sortable: true,
      render: (value) => (
        <span className="text-red-600">-{formatPrice(value)}</span>
      ),
    },
    {
      key: "vendorEarnings",
      label: "Vendor Earnings",
      sortable: true,
      render: (value) => (
        <span className="text-green-600">{formatPrice(value)}</span>
      ),
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => (
        <Badge
          variant={
            value === "paid"
              ? "success"
              : value === "pending"
                ? "warning"
                : "error"
          }>
          {value?.toUpperCase()}
        </Badge>
      ),
    },
  ];

  const documentColumns = [
    {
      key: "name",
      label: "Document Name",
      sortable: true,
    },
    {
      key: "category",
      label: "Category",
      sortable: true,
      render: (value) => value === "LOA"
        ? <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-purple-100 text-purple-700" data-testid="admin-loa-tag">LOA</span>
        : value,
    },
    {
      key: "status",
      label: "Status",
      sortable: true,
      render: (value) => (
        <Badge
          variant={
            value === "approved"
              ? "success"
              : value === "pending"
                ? "warning"
                : "error"
          }>
          {value?.toUpperCase()}
        </Badge>
      ),
    },
    {
      key: "expiryDate",
      label: "Expiry Date",
      sortable: true,
      render: (value) => value ? new Date(value).toLocaleDateString() : 'N/A',
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-2">
          <a
            href={row.fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-3 py-1 text-sm bg-blue-50 text-blue-600 rounded hover:bg-blue-100 transition-colors">
            View
          </a>
          {row.status === "pending" && (
            <>
              <button
                onClick={() => handleDocumentStatusUpdate(row._id, "approved")}
                className="px-3 py-1 text-sm bg-green-50 text-green-600 rounded hover:bg-green-100 transition-colors">
                Approve
              </button>
              <button
                onClick={() => handleDocumentStatusUpdate(row._id, "rejected")}
                className="px-3 py-1 text-sm bg-red-50 text-red-600 rounded hover:bg-red-100 transition-colors">
                Reject
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between bg-white rounded-lg p-4 shadow-sm border border-gray-200">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate(-1)}
            className="p-1.5 hover:bg-gray-100 rounded-lg transition-colors">
            <FiArrowLeft className="text-lg text-gray-600" />
          </button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-gray-800">
              {vendor.storeName || vendor.name}
            </h1>
            <p className="text-xs text-gray-500">Vendor ID: {vendor.id}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 font-bold">
          {vendor.isFlagged && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200 animate-pulse">
              ⚠️ FLAGGED {vendor.strikeCount ? `(${vendor.strikeCount} strikes)` : ''}
            </span>
          )}
          {vendor.unflagAppeal?.status === 'PENDING' && (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-black bg-amber-100 text-amber-900 border border-amber-300 animate-pulse">
              📩 APPEAL PENDING
            </span>
          )}
          {isRefurbishedEnabled && (
            <Badge variant="warning">REFURBISHED SELLER</Badge>
          )}
          <Badge
            variant={
              vendor.status === "approved"
                ? "success"
                : vendor.status === "pending"
                  ? "warning"
                  : "error"
            }>
            {vendor.status?.toUpperCase()}
          </Badge>

          {vendor.isFlagged ? (
            <button
              onClick={() => setShowUnflagModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors text-sm font-semibold shadow-xs">
              <FiShield />
              Unflag Account
            </button>
          ) : (
            <button
              onClick={() => setShowFlagModal(true)}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-100 hover:bg-rose-50 text-gray-700 hover:text-rose-600 border border-gray-300 rounded-lg transition-colors text-sm font-medium">
              <FiShield />
              Flag
            </button>
          )}

          {vendor.status === "pending" && (
            <>
              <button
                onClick={() => handleStatusUpdate("approved")}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm">
                <FiCheckCircle />
                Approve
              </button>
              <button
                onClick={() => handleStatusUpdate("rejected")}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm">
                <FiXCircle />
                Reject
              </button>
            </>
          )}
          {vendor.status === "approved" && (
            <button
              onClick={() => handleStatusUpdate("suspended")}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-red-600 text-white rounded-lg hover:bg-red-700 transition-colors text-sm">
              <FiXCircle />
              Suspend
            </button>
          )}
          {vendor.status === "suspended" && (
            <button
              onClick={() => handleStatusUpdate("approved")}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-colors text-sm">
              <FiCheckCircle />
              Unsuspend
            </button>
          )}
          {vendor.status === "rejected" && (
            <button
              onClick={() => handleStatusUpdate("pending")}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 text-white rounded-lg hover:bg-amber-700 transition-colors text-sm">
              <FiCheckCircle />
              Unreject
            </button>
          )}
          <button
            onClick={async () => {
              const nextActive = vendor.isActive === false;
              try {
                await toggleVendorActive(vendor.id, nextActive);
                setVendorData((prev) => ({ ...prev, isActive: nextActive }));
                toast.success(`Vendor marked ${nextActive ? "active" : "inactive"}.`);
              } catch {
                toast.error("Failed to update active state.");
              }
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg transition-colors text-sm ${vendor.isActive === false ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200" : "bg-gray-100 text-gray-700 hover:bg-gray-200"}`}>
            {vendor.isActive === false ? "Activate" : "Set Inactive"}
          </button>
        </div>
      </div>

      {vendor.rejectionAppeal?.status === 'PENDING' && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="text-sm text-amber-950">
            <strong>Rejection Appeal Pending:</strong> "{vendor.rejectionAppeal.reason}"
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => handleStatusUpdate("pending")}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700">
              Unreject (Accept Appeal)
            </button>
            <button
              onClick={async () => {
                const remarks = window.prompt("Decline appeal remarks:");
                if (!remarks) return;
                try {
                  await rejectVendorApplicationAppeal(vendor.id, remarks);
                  setVendorData((prev) => ({
                    ...prev,
                    rejectionAppeal: { ...(prev.rejectionAppeal || {}), status: 'REJECTED', adminRemarks: remarks },
                  }));
                  toast.success("Rejection appeal declined.");
                } catch {
                  toast.error("Failed to decline appeal.");
                }
              }}
              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700">
              Decline Appeal
            </button>
          </div>
        </div>
      )}

      {/* Flag Warning Banner */}
      {vendor.isFlagged && (
        <div className="space-y-3">
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
            <div className="flex items-start gap-3.5">
              <div className="p-2.5 bg-rose-100 text-rose-600 rounded-xl text-xl flex-shrink-0 mt-0.5">
                <FiShield />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-bold text-rose-900 text-base">
                    This Vendor Account is Currently FLAGGED
                  </h3>
                  {vendor.strikeCount > 0 && (
                    <span className="bg-rose-200 text-rose-800 text-xs px-2 py-0.5 rounded-full font-bold">
                      {vendor.strikeCount} {vendor.strikeCount === 1 ? 'Strike' : 'Strikes'}
                    </span>
                  )}
                </div>
                <p className="text-sm text-rose-800 mt-1">
                  <strong>Reason:</strong> {vendor.flagReason || 'Failed to fulfill or release product request within deadline.'}
                </p>
                {vendor.flaggedAt && (
                  <p className="text-xs text-rose-600 mt-1">
                    Flagged Date: {new Date(vendor.flaggedAt).toLocaleString()}
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={() => setShowUnflagModal(true)}
              className="self-start sm:self-center px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold rounded-lg shadow-sm transition-colors whitespace-nowrap">
              Review & Unflag Account
            </button>
          </div>

          {/* Pending Appeal Action Card */}
          {vendor.unflagAppeal?.status === 'PENDING' && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 sm:p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <span className="text-2xl mt-0.5">📩</span>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h4 className="font-extrabold text-amber-950 text-base">
                      Pending Unflag Appeal from Vendor
                    </h4>
                    <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-amber-200 text-amber-900 border border-amber-300 animate-pulse">
                      Action Required
                    </span>
                  </div>
                  <div className="mt-2 bg-white/80 p-3 rounded-xl border border-amber-200">
                    <p className="text-xs text-gray-500 font-semibold mb-1">Vendor's Explanation:</p>
                    <p className="text-sm text-gray-800 font-medium italic">
                      "{vendor.unflagAppeal.reason}"
                    </p>
                  </div>
                  {vendor.unflagAppeal.requestedAt && (
                    <p className="text-xs text-amber-800 mt-2">
                      Submitted on: {new Date(vendor.unflagAppeal.requestedAt).toLocaleString()}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2.5 self-start md:self-center flex-shrink-0">
                <button
                  onClick={() => {
                    setUnflagReason(`Approved Vendor Appeal: ${vendor.unflagAppeal.reason}`);
                    setShowUnflagModal(true);
                  }}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FiCheckCircle />
                  Approve & Unflag
                </button>
                <button
                  onClick={() => setShowRejectAppealModal(true)}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold rounded-lg shadow-sm transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <FiXCircle />
                  Reject Appeal
                </button>
              </div>
            </div>
          )}

          {/* Rejected Appeal History */}
          {vendor.unflagAppeal?.status === 'REJECTED' && (
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs text-gray-700">
              <span className="font-bold text-gray-900">Last Appeal Status: REJECTED by Administrator</span>
              {vendor.unflagAppeal.adminRemarks && (
                <p className="mt-0.5 text-gray-600">Rejection Remarks: {vendor.unflagAppeal.adminRemarks}</p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-lg shadow-sm border border-gray-200">
        <div className="flex overflow-x-auto border-b border-gray-200">
          {["overview", "products", "monitoring", "chats", "orders", "commissions", "settings", "documents"].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-6 py-3 font-semibold text-sm transition-colors ${activeTab === tab
                ? "text-primary-600 border-b-2 border-primary-600"
                : "text-gray-600 hover:text-gray-800"
                }`}>
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </button>
          ))}
        </div>

        <div className="p-6">
          {/* Overview Tab */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              {/* Vendor Info */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <h2 className="text-lg font-bold text-gray-800 mb-4">
                    Vendor Information
                  </h2>
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <FiUser className="text-gray-400 mt-1" />
                      <div>
                        <p className="text-xs text-gray-600">Name</p>
                        <p className="font-semibold text-gray-800">
                          {vendor.name}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <FiMail className="text-gray-400 mt-1" />
                      <div>
                        <p className="text-xs text-gray-600">Email</p>
                        <p className="font-semibold text-gray-800">
                          {vendor.email}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3">
                      <FiPhone className="text-gray-400 mt-1" />
                      <div>
                        <p className="text-xs text-gray-600">Phone</p>
                        <p className="font-semibold text-gray-800">
                          {vendor.phone || "N/A"}
                        </p>
                      </div>
                    </div>
                    {vendor.address && (
                      <div className="flex items-start gap-3">
                        <FiMapPin className="text-gray-400 mt-1" />
                        <div>
                          <p className="text-xs text-gray-600">Address</p>
                          <p className="font-semibold text-gray-800">
                            {vendor.address.street || ""}
                            {vendor.address.city && `, ${vendor.address.city}`}
                            {vendor.address.state &&
                              `, ${vendor.address.state}`}
                            {vendor.address.zipCode &&
                              ` ${vendor.address.zipCode}`}
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="flex items-start gap-3">
                      <FiClock className="text-gray-400 mt-1" />
                      <div>
                        <p className="text-xs text-gray-600">Join Date</p>
                        <p className="font-semibold text-gray-800">
                          {new Date(vendor.joinDate).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Performance Stats */}
                <div>
                  <h2 className="text-lg font-bold text-gray-800 mb-4">
                    Performance
                  </h2>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-blue-50 rounded-lg p-4">
                      <p className="text-xs text-blue-600 mb-1">Total Orders</p>
                      <p className="text-2xl font-bold text-blue-800">
                        {vendorOrders.length}
                      </p>
                    </div>
                    <div className="bg-green-50 rounded-lg p-4">
                      <p className="text-xs text-green-600 mb-1">
                        Total Earnings
                      </p>
                      <p className="text-2xl font-bold text-green-800">
                        {earningsSummary
                          ? formatPrice(earningsSummary.totalEarnings)
                          : formatPrice(0)}
                      </p>
                    </div>
                    <div className="bg-yellow-50 rounded-lg p-4">
                      <p className="text-xs text-yellow-600 mb-1">
                        Pending Earnings
                      </p>
                      <p className="text-2xl font-bold text-yellow-800">
                        {earningsSummary
                          ? formatPrice(earningsSummary.pendingEarnings)
                          : formatPrice(0)}
                      </p>
                    </div>
                    <div className="bg-purple-50 rounded-lg p-4">
                      <p className="text-xs text-purple-600 mb-1">
                        Commission Rate
                      </p>
                      <p className="text-2xl font-bold text-purple-800">
                        {((vendor.commissionRate || 0) * 100).toFixed(1)}%
                      </p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Business Verification Profile */}
              <div className="border-t border-gray-200 pt-6 mt-6">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-gray-800">
                    Business Verification Profile
                  </h2>
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-gray-500 mr-1">Verification:</span>
                    <Badge
                      variant={
                        vendor.verificationStatus === "Approved"
                          ? "success"
                          : vendor.verificationStatus === "Pending"
                            ? "warning"
                            : vendor.verificationStatus === "Rejected"
                              ? "error"
                              : "neutral"
                      }>
                      {vendor.verificationStatus || "Unsubmitted"}
                    </Badge>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 bg-gray-50 p-6 rounded-xl border">
                  <div className="space-y-3">
                    <p className="text-sm"><strong className="text-gray-600">Business Type:</strong> <span className="font-semibold text-gray-800">{vendor.businessType || 'Other'}</span></p>
                    <p className="text-sm"><strong className="text-gray-600">GST Registered:</strong> <span className="font-semibold text-gray-800">{vendor.gstRegistered ? 'Yes' : 'No'}</span></p>
                    {vendor.gstRegistered ? (
                      <>
                        <p className="text-sm"><strong className="text-gray-600">Business Legal Name:</strong> <span className="font-semibold text-gray-800">{vendor.businessName || 'N/A'}</span></p>
                        <p className="text-sm"><strong className="text-gray-600">Trade Name:</strong> <span className="font-semibold text-gray-800">{vendor.tradeName || 'N/A'}</span></p>
                        <p className="text-sm"><strong className="text-gray-600">GST Number:</strong> <span className="font-semibold text-gray-800 font-mono">{vendor.gstNumber || 'N/A'}</span></p>
                        <p className="text-sm"><strong className="text-gray-600">PAN Number:</strong> <span className="font-semibold text-gray-800 font-mono">{vendor.panNumber || 'N/A'}</span></p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm"><strong className="text-gray-600">Business Name:</strong> <span className="font-semibold text-gray-800">{vendor.businessName || 'N/A'}</span></p>
                        <p className="text-sm"><strong className="text-gray-600">Owner Name:</strong> <span className="font-semibold text-gray-800">{vendor.ownerName || 'N/A'}</span></p>
                      </>
                    )}
                    <p className="text-sm">
                      <strong className="text-gray-600">Address:</strong>{' '}
                      <span className="font-semibold text-gray-800">
                        {vendor.businessAddress || 'N/A'}
                        {vendor.city && `, ${vendor.city}`}
                        {vendor.state && `, ${vendor.state}`}
                        {vendor.pincode && ` - ${vendor.pincode}`}
                      </span>
                    </p>
                  </div>

                  <div className="space-y-4">
                    <h4 className="font-bold text-gray-800 text-sm">Uploaded Verification Documents</h4>
                    <div className="space-y-2">
                      {vendor.gstRegistered ? (
                        <>
                          <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                            <span className="text-xs font-semibold text-gray-700">GST Certificate (Mandatory)</span>
                            {vendor.gstCertificate ? (
                              <a href={vendor.gstCertificate} target="_blank" rel="noreferrer" className="text-xs text-purple-600 hover:underline font-semibold">View File</a>
                            ) : (
                              <span className="text-xs text-red-500 font-semibold">Not Uploaded</span>
                            )}
                          </div>
                          <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                            <span className="text-xs font-semibold text-gray-700">MSME Certificate (Optional)</span>
                            {vendor.msmeCertificate ? (
                              <a href={vendor.msmeCertificate} target="_blank" rel="noreferrer" className="text-xs text-purple-600 hover:underline font-semibold">View File</a>
                            ) : (
                              <span className="text-xs text-gray-400">Not Uploaded</span>
                            )}
                          </div>
                        </>
                      ) : (
                        <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                          <span className="text-xs font-semibold text-gray-700">Identity Proof (Mandatory)</span>
                          {vendor.identityProof ? (
                            <a href={vendor.identityProof} target="_blank" rel="noreferrer" className="text-xs text-purple-600 hover:underline font-semibold">View File</a>
                          ) : (
                            <span className="text-xs text-red-500 font-semibold">Not Uploaded</span>
                          )}
                        </div>
                      )}

                      {vendor.registrationProofUrl && (
                        <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                          <div className="flex flex-col min-w-0 mr-4">
                            <span className="text-xs font-semibold text-gray-700 truncate">
                              {vendor.registrationProofName || 'Registration Proof'}
                            </span>
                            {vendor.registrationProofUploadedAt && (
                              <span className="text-[10px] text-gray-400">
                                Uploaded: {new Date(vendor.registrationProofUploadedAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <a 
                              href={vendor.registrationProofUrl} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Preview
                            </a>
                            <span className="text-gray-300 text-xs">|</span>
                            <a 
                              href={vendor.registrationProofUrl} 
                              download
                              onClick={(e) => {
                                e.preventDefault();
                                fetch(vendor.registrationProofUrl)
                                  .then(response => response.blob())
                                  .then(blob => {
                                    const url = window.URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    const filename = vendor.registrationProofUrl.split('/').pop() || 'document';
                                    a.download = filename;
                                    document.body.appendChild(a);
                                    a.click();
                                    document.body.removeChild(a);
                                    window.URL.revokeObjectURL(url);
                                  })
                                  .catch(() => {
                                    window.open(vendor.registrationProofUrl, '_blank');
                                  });
                              }}
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      )}

                      {vendor.businessLetterUrl && (
                        <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                          <div className="flex flex-col min-w-0 mr-4">
                            <span className="text-xs font-semibold text-gray-700 truncate">
                              {vendor.businessLetterName || 'Signed Declaration Letter'}
                            </span>
                            {vendor.businessLetterUploadedAt && (
                              <span className="text-[10px] text-gray-400">
                                Uploaded: {new Date(vendor.businessLetterUploadedAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <a 
                              href={vendor.businessLetterUrl} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Preview
                            </a>
                            <span className="text-gray-300 text-xs">|</span>
                            <a 
                              href={vendor.businessLetterUrl} 
                              download
                              onClick={(e) => {
                                e.preventDefault();
                                fetch(vendor.businessLetterUrl)
                                  .then(response => response.blob())
                                  .then(blob => {
                                    const url = window.URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    const filename = vendor.businessLetterUrl.split('/').pop() || 'business_letter';
                                    a.download = filename;
                                    document.body.appendChild(a);
                                    a.click();
                                    document.body.removeChild(a);
                                    window.URL.revokeObjectURL(url);
                                  })
                                  .catch(() => {
                                    window.open(vendor.businessLetterUrl, '_blank');
                                  });
                              }}
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      )}

                      {vendor.partnershipAgreementUrl && (
                        <div className="flex items-center justify-between bg-white p-3 rounded-lg border">
                          <div className="flex flex-col min-w-0 mr-4">
                            <span className="text-xs font-semibold text-gray-700 truncate">
                              {vendor.partnershipAgreementName || 'Signed Partnership Agreement'}
                            </span>
                            {vendor.partnershipAgreementUploadedAt && (
                              <span className="text-[10px] text-gray-400">
                                Uploaded: {new Date(vendor.partnershipAgreementUploadedAt).toLocaleString()}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2">
                            <a 
                              href={vendor.partnershipAgreementUrl} 
                              target="_blank" 
                              rel="noreferrer" 
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Preview
                            </a>
                            <span className="text-gray-300 text-xs">|</span>
                            <a 
                              href={vendor.partnershipAgreementUrl} 
                              download
                              onClick={(e) => {
                                e.preventDefault();
                                fetch(vendor.partnershipAgreementUrl)
                                  .then(response => response.blob())
                                  .then(blob => {
                                    const url = window.URL.createObjectURL(blob);
                                    const a = document.createElement('a');
                                    a.href = url;
                                    const filename = vendor.partnershipAgreementUrl.split('/').pop() || 'partnership_agreement';
                                    a.download = filename;
                                    document.body.appendChild(a);
                                    a.click();
                                    document.body.removeChild(a);
                                    window.URL.revokeObjectURL(url);
                                  })
                                  .catch(() => {
                                    window.open(vendor.partnershipAgreementUrl, '_blank');
                                  });
                              }}
                              className="text-xs text-purple-600 hover:underline font-semibold"
                            >
                              Download
                            </a>
                          </div>
                        </div>
                      )}
                    </div>

                    {vendor.verificationStatus === 'Pending' && (
                      <div className="pt-4 border-t flex gap-2">
                        <button
                          onClick={() => handleVerifyBusiness()}
                          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-lg transition-colors font-semibold text-xs"
                        >
                          <FiCheckCircle />
                          Verify Business
                        </button>
                        <button
                          onClick={() => setShowRejectModal(true)}
                          className="flex items-center gap-1.5 px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg transition-colors font-semibold text-xs"
                        >
                          <FiXCircle />
                          Reject Business
                        </button>
                      </div>
                    )}

                    {vendor.verificationStatus === 'Rejected' && vendor.verificationRemark && (
                      <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-700">
                        <strong>Rejection Reason:</strong> {vendor.verificationRemark}
                      </div>
                    )}
                  </div>
                </div>

                <VendorDocumentReviewPanel key={vendor.status} vendorId={vendor._id || vendor.id} />

                <VendorKycPanel vendorId={vendor._id || vendor.id} businessType={vendor.businessType} />

                {/* Bank Details Section */}
                <div className="mt-6">
                  <VendorBankAccountsPanel vendorId={vendor._id || vendor.id} legacy={vendor.bankDetails} />
                </div>

                {/* B2B Selling Authorization Section */}
                <div className="mt-8 border-t border-gray-200 pt-6">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                        <FiShield className="text-primary-600" /> B2B Wholesale Selling Authorization
                      </h3>
                      <p className="text-xs text-gray-500 mt-0.5">
                        Controls whether this vendor is authorized to list products and sell in B2B Wholesale channels.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge
                        variant={
                          vendor.b2bSellingStatus === "approved"
                            ? "success"
                            : vendor.b2bSellingStatus === "pending"
                              ? "warning"
                              : vendor.b2bSellingStatus === "rejected"
                                ? "error"
                                : "neutral"
                        }
                      >
                        {vendor.b2bSellingStatus === "approved" 
                          ? "B2B Approved" 
                          : vendor.b2bSellingStatus === "pending" 
                            ? "Pending Review" 
                            : vendor.b2bSellingStatus === "rejected" 
                              ? "B2B Rejected" 
                              : "Not Applied"}
                      </Badge>
                    </div>
                  </div>

                  <div className="bg-gray-50 p-5 rounded-xl border border-gray-200 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                      <div>
                        <span className="text-gray-500 block">GST Status:</span>
                        <span className="font-bold text-gray-800">
                          {vendor.b2bSellingGstStatus === 'gst_registered' || vendor.gstRegistered ? 'GST Registered' : 'Non-GST Seller'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">GST Number:</span>
                        <span className="font-bold font-mono text-gray-800">
                          {vendor.b2bSellingGstNumber || vendor.gstNumber || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-500 block">GST Certificate:</span>
                        {(vendor.b2bSellingGstCertificate || vendor.gstCertificate) ? (
                          <a
                            href={vendor.b2bSellingGstCertificate || vendor.gstCertificate}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-primary-600 hover:text-primary-800 inline-flex items-center gap-1"
                          >
                            <FiFileText /> View Certificate &rarr;
                          </a>
                        ) : (
                          <span className="text-gray-400">Not Uploaded</span>
                        )}
                      </div>
                    </div>

                    {vendor.b2bSellingRejectionReason && (
                      <div className="p-3 bg-red-50 border border-red-100 rounded-lg text-xs text-red-700">
                        <strong>B2B Rejection Reason:</strong> {vendor.b2bSellingRejectionReason}
                      </div>
                    )}

                    <div className="pt-3 border-t flex flex-wrap items-center gap-3">
                      {vendor.b2bSellingStatus !== 'approved' ? (
                        <button
                          onClick={handleApproveB2B}
                          disabled={!vendor.b2bSellingGstNumber && !vendor.gstNumber}
                          className="flex items-center gap-1.5 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-lg transition-colors font-semibold text-xs shadow-sm"
                        >
                          <FiCheckCircle />
                          Approve B2B Selling
                        </button>
                      ) : (
                        <span className="text-xs text-green-700 font-bold flex items-center gap-1">
                          <FiCheckCircle /> B2B Selling is active for this seller
                        </span>
                      )}

                      <button
                        onClick={() => { setB2bRejectRemark(""); setShowB2BRejectModal(true); }}
                        className="flex items-center gap-1.5 px-4 py-2 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg transition-colors font-semibold text-xs"
                      >
                        <FiXCircle />
                        Reject / Revoke B2B Access
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Orders Tab */}
          {activeTab === "products" && <VendorProductsPanel vendorId={id} />}
          {activeTab === "monitoring" && <VendorMonitoringPanel vendorId={id} />}
          {activeTab === "chats" && <VendorChatsPanel vendorId={id} storeName={vendor?.storeName || vendor?.name} />}

          {activeTab === "orders" && (
            <div>
              <h2 className="text-lg font-bold text-gray-800 mb-4">
                Vendor Orders
              </h2>
              {vendorOrders.length > 0 ? (
                <DataTable
                  data={vendorOrders}
                  columns={orderColumns}
                  pagination={true}
                  itemsPerPage={10}
                />
              ) : (
                <p className="text-gray-500 text-center py-8">
                  No orders found
                </p>
              )}
            </div>
          )}

          {/* Commissions Tab */}
          {activeTab === "commissions" && (
            <div>
              <h2 className="text-lg font-bold text-gray-800 mb-4">
                Commission History
              </h2>
              {commissions.length > 0 ? (
                <DataTable
                  data={commissions}
                  columns={commissionColumns}
                  pagination={true}
                  itemsPerPage={10}
                />
              ) : (
                <p className="text-gray-500 text-center py-8">
                  No commission records found
                </p>
              )}
            </div>
          )}

          {/* Settings Tab */}
          {activeTab === "settings" && (
            <div className="space-y-6">
              <div>
                <h2 className="text-lg font-bold text-gray-800 mb-4">
                  Commission Rate
                </h2>
                <div className="flex items-center gap-4">
                  {isEditingCommission ? (
                    <>
                      <input
                        type="number"
                        value={commissionRate}
                        onChange={(e) => setCommissionRate(e.target.value)}
                        min="0"
                        max="100"
                        step="0.1"
                        className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 w-32"
                        placeholder="10.0"
                      />
                      <button
                        onClick={handleCommissionUpdate}
                        className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors font-bold">
                        Save
                      </button>
                      <button
                        onClick={() => {
                          setIsEditingCommission(false);
                          setCommissionRate(
                            ((vendor.commissionRate || 0) * 100).toFixed(1)
                          );
                        }}
                        className="px-4 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200 transition-colors font-bold">
                        Cancel
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-2xl font-bold text-gray-800">
                        {((vendor.commissionRate || 0) * 100).toFixed(1)}%
                      </p>
                      <button
                        onClick={() => setIsEditingCommission(true)}
                        className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center gap-2 font-bold">
                        <FiEdit />
                        Edit
                      </button>
                    </>
                  )}
                </div>
              </div>

              <hr className="border-gray-200" />
              
              <div>
                <h2 className="text-lg font-bold text-gray-800 mb-2">
                  Refurbished Selling Control
                </h2>
                <p className="text-xs text-gray-500 mb-4">
                  Authorize this vendor to submit Refurbished, Renewed, and Open-Box product listings for approval.
                </p>
                <div className="flex items-center gap-3">
                  <button
                    onClick={handleToggleRefurbished}
                    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isRefurbishedEnabled ? "bg-[#C07A3D]" : "bg-gray-200"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                        isRefurbishedEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                  <span className="text-sm font-semibold text-gray-700">
                    {isRefurbishedEnabled ? "Refurbished Selling Enabled" : "Refurbished Selling Disabled"}
                  </span>
                </div>
              </div>

              <hr className="border-gray-200" />

              {/* Billing System Section */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-lg font-bold text-gray-800">Billing System</h2>
                    <p className="text-xs text-gray-500">
                      QMF Configuration, Turnover Classification, CNS/SourceNow/ARC Rates, Pending Earnings & Previous Billing Records (Accounts & Admin Team).
                    </p>
                  </div>
                  <button
                    onClick={() => navigate("/ple-ops-desk/vendors/qmf-management")}
                    className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-slate-800"
                  >
                    Open Dynamic Billing Console
                  </button>
                </div>

                {billingSystem.loading ? (
                  <p className="text-sm text-gray-500">Loading Billing System...</p>
                ) : (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-sm">
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">Current Turnover Classification</div>
                        <div className="font-bold text-gray-900">{vendor?.turnoverClassification?.category || "UNCLASSIFIED"}</div>
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">Applicable QMF Slab</div>
                        <div className="font-bold text-gray-900">
                          {billingSystem.dashboard?.suggestedSlab?.label || "Exempt"} ({billingSystem.dashboard?.suggestedSlab?.ratePercent ?? 0}%)
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">QMF Configuration (Completed vs Pending)</div>
                        <div className="font-bold text-gray-900">
                          Eligible: ₹{Number(billingSystem.dashboard?.salesBreakdown?.completedEligibleSales || 0).toLocaleString("en-IN")} · Pending: ₹{Number(billingSystem.dashboard?.salesBreakdown?.pendingEarnings || 0).toLocaleString("en-IN")}
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">CNS Usage Charge</div>
                        <div className="font-bold text-gray-900">
                          {billingSystem.dashboard?.policyRates?.cnsFeePercent ?? 0.5}% (Eligible: ₹{Number(billingSystem.dashboard?.salesBreakdown?.cnsEligibleSales || 0).toLocaleString("en-IN")})
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">SourceNow Usage Charge</div>
                        <div className="font-bold text-gray-900">
                          {billingSystem.dashboard?.policyRates?.sourceNowFeePercent ?? 0.9}% (Eligible: ₹{Number(billingSystem.dashboard?.salesBreakdown?.sourceNowEligibleSales || 0).toLocaleString("en-IN")})
                        </div>
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200 bg-gray-50">
                        <div className="text-xs text-gray-500">ARC Eligibility & Rate</div>
                        <div className="font-bold text-gray-900">
                          {billingSystem.dashboard?.arcEligibility?.eligible ? "ELIGIBLE" : "Not Eligible"} · {billingSystem.dashboard?.policyRates?.arcRatePercent ?? 0.969}%
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      <div className="p-3 rounded-lg border border-gray-200">
                        <h3 className="text-sm font-bold text-gray-800 mb-2">Previous Billing Records (QMFOs)</h3>
                        {billingSystem.qmfos.length === 0 ? (
                          <p className="text-xs text-gray-500">No QMFO billing records yet.</p>
                        ) : (
                          <div className="space-y-1.5 text-xs">
                            {billingSystem.qmfos.slice(0, 5).map((q) => (
                              <div key={q._id} className="flex justify-between border-b border-gray-100 pb-1">
                                <span><strong>{q.qmfoNumber}</strong> ({q.billingPeriod}) · {q.status}</span>
                                <span className="font-semibold">₹{Number(q.totalAmount).toLocaleString("en-IN")}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="p-3 rounded-lg border border-gray-200">
                        <h3 className="text-sm font-bold text-gray-800 mb-2">Billing Configuration History</h3>
                        {(vendor?.qmfRateConfig?.rateHistory || []).length === 0 && (vendor?.turnoverClassification?.history || []).length === 0 ? (
                          <p className="text-xs text-gray-500">No configuration changes recorded yet.</p>
                        ) : (
                          <div className="space-y-1.5 text-xs">
                            {(vendor?.turnoverClassification?.history || []).slice(-3).map((h, idx) => (
                              <div key={`th-${idx}`} className="border-b border-gray-100 pb-1">
                                Turnover: {h.previousCategory || "NONE"} → <strong>{h.newCategory}</strong> ({h.reason})
                              </div>
                            ))}
                            {(vendor?.qmfRateConfig?.rateHistory || []).slice(-3).map((h, idx) => (
                              <div key={`rh-${idx}`} className="border-b border-gray-100 pb-1">
                                Rate Update: {new Date(h.changedAt).toLocaleDateString()} — {h.reason}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Documents Tab */}
          {activeTab === "documents" && (
            <div>
              <h2 className="text-lg font-bold text-gray-800 mb-4">
                Vendor Documents
              </h2>
              {documents.length > 0 ? (
                <DataTable
                  data={documents}
                  columns={documentColumns}
                  pagination={true}
                  itemsPerPage={10}
                />
              ) : (
                <p className="text-gray-500 text-center py-8">
                  No documents found for this vendor.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Reject Business Verification Modal */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-gray-900">Reject Business Verification</h3>
            <p className="text-sm text-gray-600">Please provide a reason for rejecting the verification request. This remark will be sent to the vendor.</p>
            <textarea
              value={rejectRemark}
              onChange={(e) => setRejectRemark(e.target.value)}
              rows={4}
              placeholder="Enter rejection remark..."
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 text-gray-800 text-sm"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowRejectModal(false); setRejectRemark(""); }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleRejectBusinessSubmit}
                className="px-4 py-2 text-sm text-white bg-red-600 rounded-lg hover:bg-red-700 font-semibold"
              >
                Reject Verification
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject B2B Application Modal */}
      {showB2BRejectModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <h3 className="text-lg font-bold text-red-600">Reject / Revoke B2B Selling Access</h3>
            <p className="text-sm text-gray-600">Please provide a reason for rejecting the B2B wholesale application. This remark will be visible to the vendor.</p>
            <textarea
              value={b2bRejectRemark}
              onChange={(e) => setB2bRejectRemark(e.target.value)}
              rows={4}
              placeholder="Enter B2B rejection remark (e.g. Invalid GST certificate, Non-GST seller)..."
              className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500 text-gray-800 text-sm"
              required
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowB2BRejectModal(false); setB2bRejectRemark(""); }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleRejectB2BSubmit}
                className="px-4 py-2 text-sm text-white bg-red-600 rounded-lg hover:bg-red-700 font-semibold"
              >
                Confirm B2B Rejection
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unflag Vendor Modal */}
      {showUnflagModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-amber-600">
              <FiShield className="text-xl" />
              <h3 className="text-lg font-bold text-gray-900">Unflag Vendor Account</h3>
            </div>
            <p className="text-sm text-gray-600">
              This will lift all sourcing bidding restrictions on <strong>{vendor.storeName || vendor.name}</strong> and restore their access to accept bulk product requests.
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Resolution Remarks / Reason <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={unflagReason}
                onChange={(e) => setUnflagReason(e.target.value)}
                rows={4}
                placeholder="e.g. Vendor contacted support, issue resolved, or granted second chance..."
                className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 text-gray-800 text-sm"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowUnflagModal(false); setUnflagReason(""); }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 font-semibold transition-colors"
                disabled={isUnflagging}
              >
                Cancel
              </button>
              <button
                onClick={handleUnflagSubmit}
                disabled={isUnflagging}
                className="px-4 py-2 text-sm text-white bg-amber-600 hover:bg-amber-700 rounded-lg font-semibold transition-colors disabled:opacity-50"
              >
                {isUnflagging ? "Unflagging..." : "Confirm & Unflag"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Flag Vendor Modal */}
      {showFlagModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-rose-600">
              <FiShield className="text-xl" />
              <h3 className="text-lg font-bold text-gray-900">Flag Vendor Account</h3>
            </div>
            <p className="text-sm text-gray-600">
              Flagging <strong>{vendor.storeName || vendor.name}</strong> will restrict them from accepting any new product requests and add a strike to their record.
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Reason for Flagging <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={manualFlagReason}
                onChange={(e) => setManualFlagReason(e.target.value)}
                rows={4}
                placeholder="e.g. Repeated delay in response, non-fulfillment of agreed items, SLA breach..."
                className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 text-gray-800 text-sm"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowFlagModal(false); setManualFlagReason(""); }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 font-semibold transition-colors"
                disabled={isFlagging}
              >
                Cancel
              </button>
              <button
                onClick={handleManualFlagSubmit}
                disabled={isFlagging}
                className="px-4 py-2 text-sm text-white bg-rose-600 hover:bg-rose-700 rounded-lg font-semibold transition-colors disabled:opacity-50"
              >
                {isFlagging ? "Flagging..." : "Confirm & Flag"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reject Unflag Appeal Modal */}
      {showRejectAppealModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2 text-rose-600">
              <FiXCircle className="text-xl" />
              <h3 className="text-lg font-bold text-gray-900">Reject Unflag Appeal</h3>
            </div>
            <p className="text-sm text-gray-600">
              Vendor appeal: <em>"{vendor.unflagAppeal?.reason}"</em>. Please provide reasons for rejecting this appeal.
            </p>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Rejection Remarks <span className="text-rose-500">*</span>
              </label>
              <textarea
                value={rejectAppealRemarks}
                onChange={(e) => setRejectAppealRemarks(e.target.value)}
                rows={4}
                placeholder="e.g. Stock proof insufficient, repeated SLA breaches, please provide warehouse replenishment proof..."
                className="w-full px-3 py-2 border rounded-lg focus:outline-none focus:ring-2 focus:ring-rose-500 text-gray-800 text-sm"
                required
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                onClick={() => { setShowRejectAppealModal(false); setRejectAppealRemarks(""); }}
                className="px-4 py-2 text-sm text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 font-semibold transition-colors"
                disabled={isRejectingAppeal}
              >
                Cancel
              </button>
              <button
                onClick={handleRejectAppealSubmit}
                disabled={isRejectingAppeal || !rejectAppealRemarks.trim()}
                className="px-4 py-2 text-sm text-white bg-rose-600 hover:bg-rose-700 rounded-lg font-semibold transition-colors disabled:opacity-50"
              >
                {isRejectingAppeal ? "Rejecting..." : "Confirm & Reject Appeal"}
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
};

export default VendorDetail;
