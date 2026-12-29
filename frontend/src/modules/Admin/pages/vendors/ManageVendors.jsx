import { useState, useMemo, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  FiSearch,
  FiEdit,
  FiEye,
  FiCheckCircle,
  FiXCircle,
  FiDollarSign,
  FiRotateCcw,
  FiPower,
} from "react-icons/fi";
import { motion } from "framer-motion";
import DataTable from "../../components/DataTable";
import ExportButton from "../../components/ExportButton";
import Badge from "../../../../shared/components/Badge";
import ConfirmModal from "../../components/ConfirmModal";
import AnimatedSelect from "../../components/AnimatedSelect";
import { formatPrice } from "../../../../shared/utils/helpers";
import { useVendorStore } from "../../store/vendorStore";
import { getAllOrders, toggleVendorActive } from "../../services/adminService";
import toast from "react-hot-toast";

const ManageVendors = () => {
  const navigate = useNavigate();
  const { vendors, initialize, updateVendorStatus, updateCommissionRate } =
    useVendorStore();
  const [orders, setOrders] = useState([]);
  const [refurbishedSellers, setRefurbishedSellers] = useState({});

  // Removed localStorage usage for refurbished sellers, it should now come from backend

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("all");
  const [actionModal, setActionModal] = useState({
    isOpen: false,
    type: null, // 'approve', 'suspend', 'commission'
    vendorId: null,
    vendorName: null,
  });
  const [commissionRate, setCommissionRate] = useState("");
  const [statusReason, setStatusReason] = useState("");

  useEffect(() => {
    const bootstrap = async () => {
      await initialize();
      try {
        const fetchedOrders = [];
        let page = 1;
        let pages = 1;
        do {
          const response = await getAllOrders({ page, limit: 200 });
          const payload = response?.data ?? response;
          const orderPage = Array.isArray(payload?.orders) ? payload.orders : [];
          fetchedOrders.push(...orderPage);
          pages = Math.max(Number(payload?.pages) || 1, 1);
          page += 1;
        } while (page <= pages);
        setOrders(fetchedOrders);
      } catch {
        setOrders([]);
      }
    };
    bootstrap();
  }, [initialize]);

  const isSameVendorId = (a, b) => String(a) === String(b);

  // Get vendor statistics
  const getVendorStats = (vendorId) => {
    const vendorOrders = orders.filter((order) => {
      if (order.vendorItems && Array.isArray(order.vendorItems)) {
        return order.vendorItems.some((vi) =>
          isSameVendorId(vi.vendorId, vendorId)
        );
      }
      return false;
    });

    const vendor = vendors.find((v) => String(v.id) === String(vendorId));
    const totalEarnings = vendorOrders.reduce((sum, order) => {
      const vendorItem = order.vendorItems?.find((vi) =>
        isSameVendorId(vi.vendorId, vendorId)
      );
      return sum + Number(vendorItem?.subtotal || 0);
    }, 0);

    return {
      totalOrders: vendorOrders.length,
      totalEarnings,
      pendingEarnings: 0,
      commissionRate: vendor?.commissionRate || 0,
    };
  };

  const filteredVendors = useMemo(() => {
    let filtered = vendors;

    if (searchQuery) {
      filtered = filtered.filter(
        (vendor) =>
          vendor.name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          vendor.email?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          vendor.storeName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          vendor.businessName?.toLowerCase().includes(searchQuery.toLowerCase()) ||
          vendor.ownerName?.toLowerCase().includes(searchQuery.toLowerCase())
      );
    }

    if (selectedStatus !== "all") {
      if (selectedStatus === 'gst') {
        filtered = filtered.filter((vendor) => vendor.gstRegistered === true);
      } else if (selectedStatus === 'nongst') {
        filtered = filtered.filter((vendor) => vendor.gstRegistered === false);
      } else if (selectedStatus === 'msme') {
        filtered = filtered.filter((vendor) => vendor.businessType === 'MSME');
      } else if (selectedStatus === 'home_business') {
        filtered = filtered.filter((vendor) => vendor.businessType === 'Home Business');
      } else if (selectedStatus === 'small_business') {
        filtered = filtered.filter((vendor) => vendor.businessType === 'Small Business');
      } else if (selectedStatus === 'pending_verification') {
        filtered = filtered.filter((vendor) => vendor.verificationStatus === 'Pending');
      } else if (selectedStatus === 'approved_verification') {
        filtered = filtered.filter((vendor) => vendor.verificationStatus === 'Approved');
      } else if (selectedStatus === 'rejected_verification') {
        filtered = filtered.filter((vendor) => vendor.verificationStatus === 'Rejected');
      } else if (selectedStatus === 'flagged') {
        filtered = filtered.filter((vendor) => vendor.isFlagged === true);
      } else if (selectedStatus === 'appeals') {
        filtered = filtered.filter((vendor) => vendor.unflagAppeal?.status === 'PENDING');
      } else {
        filtered = filtered.filter((vendor) => vendor.status === selectedStatus);
      }
    }

    return filtered;
  }, [vendors, searchQuery, selectedStatus]);

  const columns = [
    {
      key: "id",
      label: "ID",
      sortable: true,
    },
    {
      key: "storeName",
      label: "Store Name",
      sortable: true,
      render: (value, row) => (
        <div className="flex items-center gap-3">
          {row.storeLogo && (
            <img
              src={row.storeLogo}
              alt={value}
              className="w-10 h-10 object-cover rounded-lg"
              onError={(e) => {
                e.target.style.display = "none";
              }}
            />
          )}
          <div>
            <span className="font-medium text-gray-800 flex items-center gap-1.5">
              {value || row.name}
              {row.isRefurbishedSeller && (
                <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200 uppercase tracking-wide">
                  Refurbished
                </span>
              )}
            </span>
            <p className="text-xs text-gray-500">{row.name}</p>
          </div>
        </div>
      ),
    },
    {
      key: "email",
      label: "Email",
      sortable: true,
      render: (value) => <span className="text-sm text-gray-700">{value}</span>,
    },
    {
      key: "businessName",
      label: "Business Name",
      sortable: true,
      render: (value, row) => (
        <div>
          <span className="text-sm font-semibold text-gray-800">{value || row.storeName || 'N/A'}</span>
          <p className="text-xs text-gray-500">{row.ownerName || row.name}</p>
        </div>
      )
    },
    {
      key: "businessType",
      label: "Business Type",
      sortable: true,
      render: (value) => <span className="text-sm text-gray-700">{value || 'Other'}</span>,
    },
    {
      key: "gstRegistered",
      label: "GST Registered",
      sortable: true,
      render: (value, row) => (
        <div>
          <Badge variant={value ? "success" : "neutral"}>
            {value ? "Yes" : "No"}
          </Badge>
          {value && row.gstNumber && (
            <p className="text-[10px] font-mono text-gray-500 mt-0.5">{row.gstNumber}</p>
          )}
        </div>
      ),
    },
    {
      key: "verificationStatus",
      label: "Verification Status",
      sortable: true,
      render: (value) => (
        <Badge
          variant={
            value === "Approved"
              ? "success"
              : value === "Pending"
                ? "warning"
                : value === "Rejected"
                  ? "error"
                  : "neutral"
          }>
          {value || "Unsubmitted"}
        </Badge>
      ),
    },
    {
      key: "status",
      label: "Account Status",
      sortable: true,
      render: (value, row) => (
        <div className="flex flex-col gap-1 items-start">
          <Badge
            variant={
              value === "approved"
                ? "success"
                : value === "pending"
                  ? "warning"
                  : "error"
            }>
            {value?.toUpperCase() || "N/A"}
          </Badge>
          {row?.isFlagged && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700 border border-rose-200"
              title={row.flagReason || "Account flagged for unfulfilled request"}>
              ⚠️ FLAGGED {row.strikeCount ? `(${row.strikeCount})` : ""}
            </span>
          )}
          {row?.unflagAppeal?.status === 'PENDING' && (
            <span
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-amber-100 text-amber-900 border border-amber-300 animate-pulse"
              title={`Unflag Appeal: ${row.unflagAppeal.reason}`}>
              📩 APPEAL PENDING
            </span>
          )}
        </div>
      ),
    },
    {
      key: "commissionRate",
      label: "Commission",
      sortable: true,
      render: (value, row) => {
        const rate = value || row.commissionRate || 0;
        return (
          <span className="text-sm font-semibold text-gray-800">
            {(rate * 100).toFixed(1)}%
          </span>
        );
      },
    },
    {
      key: "stats",
      label: "Performance",
      sortable: false,
      render: (_, row) => {
        const stats = getVendorStats(row.id);
        return (
          <div className="text-xs">
            <p className="text-gray-700">
              <span className="font-semibold">{stats.totalOrders}</span> orders
            </p>
            <p className="text-gray-500">
              {formatPrice(stats.totalEarnings)} earned
            </p>
          </div>
        );
      },
    },
    {
      key: "actions",
      label: "Actions",
      sortable: false,
      render: (_, row) => (
        <div className="flex items-center gap-2">
          <button
            onClick={(e) => {
              e.stopPropagation();
              navigate(`/ple-ops-desk/vendors/${row.id}`);
            }}
            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
            title="View Details">
            <FiEye />
          </button>
          {row.status === "pending" && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActionModal({
                  isOpen: true,
                  type: "approve",
                  vendorId: row.id,
                  vendorName: row.storeName || row.name,
                });
              }}
              className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition-colors"
              title="Approve Vendor">
              <FiCheckCircle />
            </button>
          )}
          {row.status === "approved" && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActionModal({
                  isOpen: true,
                  type: "suspend",
                  vendorId: row.id,
                  vendorName: row.storeName || row.name,
                });
              }}
              className="p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="Suspend Vendor">
              <FiXCircle />
            </button>
          )}
          {row.status === "suspended" && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActionModal({
                  isOpen: true,
                  type: "unsuspend",
                  vendorId: row.id,
                  vendorName: row.storeName || row.name,
                });
              }}
              className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors"
              title="Unsuspend Vendor">
              <FiRotateCcw />
            </button>
          )}
          {row.status === "rejected" && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                setActionModal({
                  isOpen: true,
                  type: "unreject",
                  vendorId: row.id,
                  vendorName: row.storeName || row.name,
                });
              }}
              className="p-2 text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
              title="Unreject Vendor (Move to Under Review)">
              <FiRotateCcw />
            </button>
          )}
          <button
            onClick={async (e) => {
              e.stopPropagation();
              const nextActive = row.isActive === false;
              try {
                await toggleVendorActive(row.id, nextActive);
                toast.success(`Vendor marked ${nextActive ? "active" : "inactive"}`);
                await initialize();
              } catch {
                toast.error("Failed to update active state");
              }
            }}
            className={`p-2 rounded-lg transition-colors ${row.isActive === false ? "text-emerald-600 hover:bg-emerald-50" : "text-gray-500 hover:bg-gray-100"}`}
            title={row.isActive === false ? "Activate Vendor (Currently Inactive)" : "Deactivate Vendor (Currently Active)"}>
            <FiPower />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              const vendor = vendors.find((v) => v.id === row.id);
              setCommissionRate(
                ((vendor?.commissionRate || 0) * 100).toFixed(1)
              );
              setActionModal({
                isOpen: true,
                type: "commission",
                vendorId: row.id,
                vendorName: row.storeName || row.name,
              });
            }}
            className="p-2 text-purple-600 hover:bg-purple-50 rounded-lg transition-colors"
            title="Update Commission Rate">
            <FiDollarSign />
          </button>
        </div>
      ),
    },
  ];

  const handleApprove = async () => {
    const success = await updateVendorStatus(actionModal.vendorId, "approved");
    if (success) {
      toast.success("Vendor approved successfully");
      setActionModal({
        isOpen: false,
        type: null,
        vendorId: null,
        vendorName: null,
      });
    } else {
      toast.error(useVendorStore.getState().statusError || "Failed to approve vendor");
    }
  };

  const handleSuspend = async () => {
    const success = await updateVendorStatus(
      actionModal.vendorId,
      "suspended",
      statusReason.trim()
    );
    if (success) {
      toast.success("Vendor suspended successfully");
      setActionModal({
        isOpen: false,
        type: null,
        vendorId: null,
        vendorName: null,
      });
      setStatusReason("");
    } else {
      toast.error("Failed to suspend vendor");
    }
  };

  const handleUnsuspend = async () => {
    const success = await updateVendorStatus(
      actionModal.vendorId,
      "approved",
      statusReason.trim() || "Unsuspended by administrator"
    );
    if (success) {
      toast.success("Vendor unsuspended successfully");
      setActionModal({ isOpen: false, type: null, vendorId: null, vendorName: null });
      setStatusReason("");
    } else {
      toast.error(useVendorStore.getState().statusError || "Failed to unsuspend vendor");
    }
  };

  const handleUnreject = async () => {
    const success = await updateVendorStatus(
      actionModal.vendorId,
      "pending",
      statusReason.trim() || "Unrejected by administrator for re-review"
    );
    if (success) {
      toast.success("Vendor unrejected and moved back to Pending Review");
      setActionModal({ isOpen: false, type: null, vendorId: null, vendorName: null });
      setStatusReason("");
    } else {
      toast.error(useVendorStore.getState().statusError || "Failed to unreject vendor");
    }
  };

  const handleCommissionUpdate = async () => {
    const rate = parseFloat(commissionRate) / 100;
    if (isNaN(rate) || rate < 0 || rate > 1) {
      toast.error("Please enter a valid commission rate (0-100%)");
      return;
    }
    const success = await updateCommissionRate(actionModal.vendorId, rate);
    if (success) {
      toast.success("Commission rate updated successfully");
      setActionModal({
        isOpen: false,
        type: null,
        vendorId: null,
        vendorName: null,
      });
      setCommissionRate("");
    } else {
      toast.error("Failed to update commission rate");
    }
  };

  const getModalContent = () => {
    switch (actionModal.type) {
      case "approve":
        return {
          title: "Approve Vendor?",
          message: `Are you sure you want to approve "${actionModal.vendorName}"? They will be able to start selling on the platform.`,
          confirmText: "Approve",
          onConfirm: handleApprove,
          type: "success",
        };
      case "suspend":
        return {
          title: "Suspend Vendor?",
          message: `Are you sure you want to suspend "${actionModal.vendorName}"? They will not be able to access their vendor dashboard.`,
          confirmText: "Suspend",
          onConfirm: handleSuspend,
          type: "danger",
          customContent: (
            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Suspension Reason (optional)
              </label>
              <textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Provide a reason for suspension..."
              />
            </div>
          ),
        };
      case "unsuspend":
        return {
          title: "Unsuspend Vendor?",
          message: `Restore "${actionModal.vendorName}" back to Approved (Active) status?`,
          confirmText: "Unsuspend",
          onConfirm: handleUnsuspend,
          type: "success",
          customContent: (
            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Note (optional)
              </label>
              <textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Reason for unsuspending..."
              />
            </div>
          ),
        };
      case "unreject":
        return {
          title: "Unreject Vendor?",
          message: `Move "${actionModal.vendorName}" from Rejected back to Pending Review?`,
          confirmText: "Unreject",
          onConfirm: handleUnreject,
          type: "success",
          customContent: (
            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Note (optional)
              </label>
              <textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="Reason for unrejecting..."
              />
            </div>
          ),
        };
      case "commission":
        return {
          title: "Update Commission Rate",
          message: `Update commission rate for "${actionModal.vendorName}"`,
          confirmText: "Update",
          onConfirm: handleCommissionUpdate,
          type: "info",
          customContent: (
            <div className="mt-4">
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Commission Rate (%)
              </label>
              <input
                type="number"
                value={commissionRate}
                onChange={(e) => setCommissionRate(e.target.value)}
                min="0"
                max="100"
                step="0.1"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="10.0"
              />
              <p className="text-xs text-gray-500 mt-1">
                Enter a value between 0 and 100
              </p>
            </div>
          ),
        };
      default:
        return null;
    }
  };

  const modalContent = getModalContent();

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="lg:hidden">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">
            Marketplace Sellers (All Vendors)
          </h1>
          <p className="text-sm sm:text-base text-gray-600">
            View, filter, flag/unflag, and manage all registered marketplace vendors
          </p>
        </div>
      </div>

      <div className="bg-white rounded-xl p-6 shadow-sm border border-gray-200">
        {/* Filters Section */}
        <div className="mb-6 pb-6 border-b border-gray-200">
          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
            <div className="relative flex-1 w-full sm:min-w-[200px]">
              <FiSearch className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search vendors..."
                className="w-full pl-10 pr-4 py-2.5 bg-gray-50 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500 text-sm sm:text-base"
              />
            </div>

            <AnimatedSelect
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              options={[
                { value: "all", label: "All Status" },
                { value: "appeals", label: "📩 Unflag Appeals (Pending)" },
                { value: "flagged", label: "⚠️ Flagged (Restricted)" },
                { value: "approved", label: "Approved (Active)" },
                { value: "pending", label: "Pending Approval" },
                { value: "suspended", label: "Suspended" },
                { value: "rejected", label: "Rejected" },
                { value: "gst", label: "GST Sellers" },
                { value: "nongst", label: "Non GST Sellers" },
                { value: "msme", label: "MSME" },
                { value: "home_business", label: "Home Business" },
                { value: "small_business", label: "Small Business" },
                { value: "pending_verification", label: "Pending Verification" },
                { value: "approved_verification", label: "Approved Verification" },
                { value: "rejected_verification", label: "Rejected Verification" },
              ]}
              className="w-full sm:w-auto min-w-[140px]"
            />

            <div className="w-full sm:w-auto">
              <ExportButton
                data={filteredVendors}
                headers={[
                  { label: "ID", accessor: (row) => row.id },
                  {
                    label: "Store Name",
                    accessor: (row) => row.storeName || row.name,
                  },
                  { label: "Email", accessor: (row) => row.email },
                  { label: "Status", accessor: (row) => row.status },
                  {
                    label: "Commission Rate",
                    accessor: (row) =>
                      `${((row.commissionRate || 0) * 100).toFixed(1)}%`,
                  },
                  {
                    label: "Join Date",
                    accessor: (row) =>
                      new Date(row.joinDate).toLocaleDateString(),
                  },
                ]}
                filename="vendors"
              />
            </div>
          </div>
        </div>

        {/* DataTable */}
        <DataTable
          data={filteredVendors}
          columns={columns}
          pagination={true}
          itemsPerPage={10}
          onRowClick={(row) => navigate(`/ple-ops-desk/vendors/${row.id}`)}
        />
      </div>

      {/* Action Modals */}
      {modalContent && (
        <ConfirmModal
          isOpen={actionModal.isOpen}
          onClose={() => {
            setActionModal({
              isOpen: false,
              type: null,
              vendorId: null,
              vendorName: null,
            });
            setCommissionRate("");
            setStatusReason("");
          }}
          onConfirm={modalContent.onConfirm}
          title={modalContent.title}
          message={modalContent.message}
          confirmText={modalContent.confirmText}
          cancelText="Cancel"
          type={modalContent.type}
          customContent={modalContent.customContent}
        />
      )}
    </motion.div>
  );
};

export default ManageVendors;
