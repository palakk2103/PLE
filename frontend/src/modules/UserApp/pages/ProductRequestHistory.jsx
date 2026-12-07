import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import {
  FiArrowLeft, FiPlus, FiInbox, FiChevronRight, FiCalendar, FiPackage,
  FiSearch, FiX, FiAlertCircle, FiRefreshCw, FiClock, FiCheckCircle,
  FiLoader, FiXCircle, FiShoppingBag, FiTag,
} from "react-icons/fi";
import { motion } from "framer-motion";
import MobileLayout from "../components/Layout/MobileLayout";
import PageTransition from "../../../shared/components/PageTransition";
import api from "../../../shared/utils/api";

// ─── Status vocabulary ────────────────────────────────────────────────────────
// Statuses where the buyer must do something next.
const ACTION_STATUSES = ["Quotation Submitted", "Final Proposal", "Seller Responded"];
const ACTIVE_STATUSES = [
  "Submitted", "Under Review", "Admin Review", "PLE Sourcing", "Vendor Sourcing",
  "Vendor Window Open", "Vendor Accepted", "Vendor Fulfillment", "Vendor Released",
  "Negotiation", "Quotation Approved", "Customer Approved", "Accepted", "Disputed",
];
// "Transaction Confirmed": both parties confirmed the SourceNow terms (payment may still be due).
const DONE_STATUSES = ["Transaction Confirmed", "Confirmed", "Completed", "Product Added"];
const CLOSED_STATUSES = [
  "Rejected", "Cancelled", "Expired", "Vendor Window Expired", "Fulfillment Window Expired",
];

const GROUPS = [
  { key: "All", label: "All", statuses: null, icon: FiInbox },
  { key: "action", label: "Needs action", statuses: ACTION_STATUSES, icon: FiAlertCircle },
  { key: "active", label: "In progress", statuses: ACTIVE_STATUSES, icon: FiLoader },
  { key: "done", label: "Confirmed", statuses: DONE_STATUSES, icon: FiCheckCircle },
  { key: "closed", label: "Closed", statuses: CLOSED_STATUSES, icon: FiXCircle },
];

const STATUS_LABELS = {
  "Quotation Submitted": "Quote received",
  "Final Proposal": "Proposal ready",
  "Vendor Window Open": "Finding sellers",
  "Vendor Accepted": "Seller assigned",
  "Vendor Fulfillment": "Seller preparing quote",
  "Vendor Released": "Finding another seller",
  "PLE Sourcing": "Sourcing",
  "Vendor Sourcing": "Sourcing",
  "Seller Responded": "Seller responded",
  "Admin Review": "Under review",
  "Customer Approved": "Waiting for seller to confirm",
  "Transaction Confirmed": "Deal confirmed",
  "Disputed": "Under dispute",
  "Vendor Window Expired": "Window expired",
  "Fulfillment Window Expired": "Window expired",
};

const STATUS_STYLES = {
  action: "bg-amber-50 text-amber-800 border-amber-200",
  active: "bg-indigo-50 text-indigo-700 border-indigo-200",
  done: "bg-emerald-50 text-emerald-700 border-emerald-200",
  closed: "bg-gray-100 text-gray-600 border-gray-200",
};

const groupOf = (status) => {
  if (ACTION_STATUSES.includes(status)) return "action";
  if (DONE_STATUSES.includes(status)) return "done";
  if (CLOSED_STATUSES.includes(status)) return "closed";
  return "active";
};

// Progress tracker: Submitted → Sourcing → Quote → Confirmed → Delivered
const STEPS = ["Submitted", "Sourcing", "Quote", "Confirmed", "Completed"];
const stepIndexOf = (status) => {
  if (status === "Completed" || status === "Product Added") return 4;
  if (status === "Confirmed" || status === "Transaction Confirmed") return 3;
  if (["Quotation Submitted", "Final Proposal", "Seller Responded", "Negotiation",
       "Quotation Approved", "Customer Approved", "Accepted"].includes(status)) return 2;
  if (status === "Submitted") return 0;
  return 1;
};

const formatINR = (n) =>
  typeof n === "number" && !Number.isNaN(n)
    ? `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
    : "—";

const relativeDate = (d) => {
  if (!d) return "";
  const date = new Date(d);
  const days = Math.floor((Date.now() - date.getTime()) / 86400000);
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return date.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
};

const timeLeft = (d) => {
  if (!d) return null;
  const ms = new Date(d).getTime() - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3600000);
  if (h >= 48) return `${Math.floor(h / 24)}d left`;
  if (h >= 1) return `${h}h left`;
  return `${Math.max(1, Math.floor(ms / 60000))}m left`;
};

// Best price the buyer has been offered so far, if any.
const quotedPrice = (req) => {
  if (req.selectedFulfillment?.finalPrice) return req.selectedFulfillment.finalPrice;
  const quotes = (req.vendorQuotations || []).filter((q) => q.status !== "Rejected" && q.totalPrice);
  if (!quotes.length) return null;
  return Math.min(...quotes.map((q) => q.totalPrice));
};

const actionHint = (req) => {
  if (req.extensionRequest?.status === "PENDING") return "Seller asked for more time — approve or decline";
  if (req.status === "Quotation Submitted") return "Review the seller's quotation";
  if (req.status === "Final Proposal") return "Your proposal is ready — confirm to proceed";
  if (req.status === "Seller Responded") return "A seller has responded to your request";
  if (req.status === "Transaction Confirmed" && req.procurementState === "PAYMENT_PENDING") return "Payment due: pay in the Transaction Box";
  return null;
};

// ─── Component ────────────────────────────────────────────────────────────────
const ProductRequestHistory = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const isB2B = location.pathname.startsWith("/b2b-dashboard");

  const [requests, setRequests] = useState([]);
  const [statusCounts, setStatusCounts] = useState({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeGroup, setActiveGroup] = useState("All");
  const [activeType, setActiveType] = useState("All");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalResults, setTotalResults] = useState(0);

  // Debounce the search box
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(searchInput.trim());
      setCurrentPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const fetchRequests = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const params = { page: currentPage, limit: 10 };
      const group = GROUPS.find((g) => g.key === activeGroup);
      if (group?.statuses) params.status = group.statuses.join(",");
      if (activeType !== "All") params.type = activeType;
      if (search) params.search = search;

      const response = await api.get("/user/product-requests", { params });
      if (response.success || response.statusCode === 200) {
        const payload = response.data;
        const raw = Array.isArray(payload) ? payload : payload?.requests || [];
        setRequests(raw.map((r) => ({ ...r, id: r.requestId, date: r.createdAt })));
        setStatusCounts(payload?.statusCounts || {});
        setTotalPages(payload?.pagination?.pages || 1);
        setTotalResults(payload?.pagination?.total ?? raw.length);
      }
    } catch (err) {
      console.error("Failed to fetch product requests:", err);
      setError(err?.message || "Could not load your requests.");
    } finally {
      setIsLoading(false);
    }
  }, [activeGroup, activeType, search, currentPage]);

  useEffect(() => {
    fetchRequests();
  }, [fetchRequests]);

  const groupCounts = useMemo(() => {
    const sum = (list) => list.reduce((n, s) => n + (statusCounts[s] || 0), 0);
    const all = Object.values(statusCounts).reduce((n, c) => n + c, 0);
    return {
      All: all,
      action: sum(ACTION_STATUSES),
      active: sum(ACTIVE_STATUSES),
      done: sum(DONE_STATUSES),
      closed: sum(CLOSED_STATUSES),
    };
  }, [statusCounts]);

  const hasFilters = activeGroup !== "All" || activeType !== "All" || !!search;
  const clearFilters = () => {
    setActiveGroup("All");
    setActiveType("All");
    setSearchInput("");
    setSearch("");
    setCurrentPage(1);
  };

  const getDetailPath = (reqId) =>
    isB2B ? `/b2b-dashboard/product-requests/${reqId}` : `/product-requests/${reqId}`;
  const getCreatePath = () =>
    isB2B ? `/b2b-dashboard/product-requests/new` : `/product-requests/new`;

  const pageNumbers = useMemo(() => {
    const pages = [];
    const start = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
    const end = Math.min(totalPages, start + 4);
    for (let i = start; i <= end; i++) pages.push(i);
    return pages;
  }, [currentPage, totalPages]);

  const summaryCards = [
    { key: "All", label: "Total requests", icon: FiInbox, tone: "text-gray-800 bg-gray-50" },
    { key: "action", label: "Needs your action", icon: FiAlertCircle, tone: "text-amber-700 bg-amber-50" },
    { key: "active", label: "In progress", icon: FiLoader, tone: "text-indigo-700 bg-indigo-50" },
    { key: "done", label: "Confirmed", icon: FiCheckCircle, tone: "text-emerald-700 bg-emerald-50" },
  ];

  const content = (
    <div className={`w-full max-w-4xl mx-auto min-h-screen px-4 py-6 ${isB2B ? "bg-white rounded-3xl border border-gray-100 p-6 shadow-sm" : "bg-gray-50"}`}>
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-4">
          {!isB2B && (
            <button
              onClick={() => {
                if (window.history.state && window.history.state.idx > 0) navigate(-1);
                else navigate("/profile");
              }}
              aria-label="Go back"
              className="p-2 hover:bg-gray-100 rounded-full transition-colors bg-white shadow-sm border border-gray-200"
            >
              <FiArrowLeft className="text-xl text-gray-700" />
            </button>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-black text-gray-800">Product Sourcing Requests</h1>
            <p className="text-xs text-gray-500">Can't find a product? Request it and we'll source it for you.</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* RFQs are B2B-only; B2C customers never see this switch */}
          {isB2B && (
            <button
              onClick={() => navigate("/b2b-dashboard/rfqs")}
              className="flex items-center gap-1.5 px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-extrabold rounded-xl text-xs transition-all shrink-0"
              title="Switch to Request for Quotations (RFQ)"
            >
              <span>Switch to RFQs →</span>
            </button>
          )}
          <button
            onClick={() => navigate(getCreatePath())}
            className="flex items-center gap-2 px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold rounded-xl text-xs shadow-md transition-all shrink-0"
          >
            <FiPlus className="text-lg" />
            <span>New Request</span>
          </button>
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
        {summaryCards.map((c) => {
          const Icon = c.icon;
          const selected = activeGroup === c.key;
          return (
            <button
              key={c.key}
              onClick={() => { setActiveGroup(c.key); setCurrentPage(1); }}
              className={`text-left bg-white rounded-2xl p-3.5 border transition-all ${selected ? "border-indigo-400 ring-2 ring-indigo-100" : "border-gray-100 hover:border-gray-200"}`}
            >
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-2 ${c.tone}`}>
                <Icon className="text-base" />
              </div>
              <p className="text-xl font-black text-gray-800 leading-none">{groupCounts[c.key] ?? 0}</p>
              <p className="text-[11px] font-semibold text-gray-500 mt-1">{c.label}</p>
            </button>
          );
        })}
      </div>

      {/* Search + filters */}
      <div className="bg-white p-3 rounded-2xl border border-gray-100 mb-5 space-y-3">
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by product, category or request ID"
              className="w-full pl-9 pr-9 py-2.5 text-sm bg-gray-50 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-100 focus:border-indigo-300"
            />
            {searchInput && (
              <button
                onClick={() => setSearchInput("")}
                aria-label="Clear search"
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <FiX />
              </button>
            )}
          </div>
          <select
            value={activeType}
            onChange={(e) => { setActiveType(e.target.value); setCurrentPage(1); }}
            className="text-xs bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 font-bold text-gray-700 focus:outline-none"
          >
            <option value="All">All types</option>
            <option value="GENERAL">General requests</option>
            <option value="SHOP_SPECIFIC">Shop requests</option>
          </select>
        </div>

        <div className="flex gap-2 overflow-x-auto pb-0.5 -mx-1 px-1">
          {GROUPS.map((g) => {
            const selected = activeGroup === g.key;
            return (
              <button
                key={g.key}
                onClick={() => { setActiveGroup(g.key); setCurrentPage(1); }}
                className={`shrink-0 flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-all ${
                  selected
                    ? "bg-gray-900 text-white border-gray-900"
                    : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50"
                }`}
              >
                {g.label}
                <span className={`text-[10px] px-1.5 rounded-full ${selected ? "bg-white/20" : g.key === "action" && groupCounts.action ? "bg-amber-100 text-amber-800" : "bg-gray-100"}`}>
                  {groupCounts[g.key] ?? 0}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Result line */}
      {!isLoading && !error && requests.length > 0 && (
        <div className="flex items-center justify-between mb-3 text-xs text-gray-500">
          <span>
            {totalResults} request{totalResults === 1 ? "" : "s"}
            {search && <> matching “<span className="font-semibold text-gray-700">{search}</span>”</>}
          </span>
          {hasFilters && (
            <button onClick={clearFilters} className="font-bold text-indigo-600 hover:underline">
              Clear filters
            </button>
          )}
        </div>
      )}

      {/* List / states */}
      {isLoading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="bg-white rounded-2xl p-5 border border-gray-100 animate-pulse flex gap-4">
              <div className="w-16 h-16 rounded-xl bg-gray-100 shrink-0" />
              <div className="flex-1 space-y-2.5 py-1">
                <div className="h-3 w-32 bg-gray-100 rounded" />
                <div className="h-4 w-2/3 bg-gray-100 rounded" />
                <div className="h-3 w-1/2 bg-gray-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="bg-white rounded-3xl p-10 border border-red-100 text-center max-w-md mx-auto my-8">
          <FiAlertCircle className="mx-auto text-5xl text-red-300 mb-3" />
          <h3 className="text-base font-bold text-gray-800">Couldn't load your requests</h3>
          <p className="text-sm text-gray-500 mt-1 mb-5">{error}</p>
          <button
            onClick={fetchRequests}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-gray-900 hover:bg-gray-800 text-white font-bold rounded-xl text-sm"
          >
            <FiRefreshCw /> Try again
          </button>
        </div>
      ) : requests.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-gray-100 shadow-sm text-center max-w-md mx-auto my-8">
          <FiInbox className="mx-auto text-6xl text-gray-300 mb-4" />
          {hasFilters ? (
            <>
              <h3 className="text-lg font-bold text-gray-800">No matching requests</h3>
              <p className="text-sm text-gray-500 mt-1 mb-6">Try a different search or filter.</p>
              <button
                onClick={clearFilters}
                className="px-6 py-2.5 bg-white border border-gray-200 hover:bg-gray-50 text-gray-800 font-bold rounded-xl text-sm"
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <h3 className="text-lg font-bold text-gray-800">No requests yet</h3>
              <p className="text-sm text-gray-500 mt-1 mb-6">
                Looking for something that isn't listed, or need it in bulk? Tell us what you need and we'll find sellers for you.
              </p>
              <button
                onClick={() => navigate(getCreatePath())}
                className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-sm shadow-md transition-all"
              >
                Create your first request
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {requests.map((req, idx) => {
            const group = groupOf(req.status);
            const hint = actionHint(req);
            const price = quotedPrice(req);
            const step = stepIndexOf(req.status);
            const closed = group === "closed";
            const deadline = req.status === "Vendor Window Open" ? timeLeft(req.windowExpiresAt) : null;
            const shopName = req.requestType === "SHOP_SPECIFIC"
              ? req.targetEntityId?.storeName || req.targetEntityId?.name
              : null;

            return (
              <motion.div
                key={req.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.04 }}
                onClick={() => navigate(getDetailPath(req.id))}
                onKeyDown={(e) => { if (e.key === "Enter") navigate(getDetailPath(req.id)); }}
                role="button"
                tabIndex={0}
                className={`bg-white rounded-2xl border shadow-xs hover:shadow-md transition-all cursor-pointer group overflow-hidden focus:outline-none focus:ring-2 focus:ring-indigo-200 ${hint ? "border-amber-200" : "border-gray-100"}`}
              >
                <div className="p-4 sm:p-5 flex gap-4">
                  {req.image ? (
                    <div className="w-16 h-16 rounded-xl overflow-hidden bg-gray-50 shrink-0 border border-gray-100">
                      <img src={req.image} alt={req.productName} className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-indigo-50 flex items-center justify-center shrink-0 border border-indigo-100 text-indigo-600 font-black text-xl">
                      {req.productName?.charAt(0).toUpperCase() || "P"}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap mb-1">
                          <span className={`text-[10px] uppercase tracking-wider font-extrabold px-2 py-0.5 rounded-full border ${STATUS_STYLES[group]}`}>
                            {STATUS_LABELS[req.status] || req.status}
                          </span>
                          {deadline && (
                            <span className="text-[10px] font-bold text-orange-700 bg-orange-50 border border-orange-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                              <FiClock /> {deadline}
                            </span>
                          )}
                          <span className="text-[11px] text-gray-400 font-mono">{req.id}</span>
                        </div>
                        <h3 className="font-extrabold text-gray-800 text-base truncate group-hover:text-indigo-600 transition-colors">
                          {req.productName}
                        </h3>
                      </div>
                      <FiChevronRight className="text-gray-300 group-hover:text-gray-600 transition-colors text-xl shrink-0 mt-1" />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 mt-1.5">
                      {req.category && (
                        <span className="flex items-center gap-1"><FiTag /> {req.category}</span>
                      )}
                      <span className="flex items-center gap-1"><FiPackage /> Qty {req.quantity}</span>
                      <span className="flex items-center gap-1"><FiCalendar /> {relativeDate(req.date)}</span>
                      {shopName && (
                        <span className="flex items-center gap-1 text-indigo-700 font-semibold"><FiShoppingBag /> {shopName}</span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-end gap-x-6 gap-y-1 mt-3">
                      <div>
                        <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">Your budget</p>
                        <p className="text-sm font-bold text-gray-700">{formatINR(req.expectedBudget)}</p>
                      </div>
                      {price != null && (
                        <div>
                          <p className="text-[10px] uppercase tracking-wider font-bold text-gray-400">
                            {req.selectedFulfillment?.finalPrice ? "Final price" : "Best quote"}
                          </p>
                          <p className="text-sm font-black text-emerald-700">{formatINR(price)}</p>
                        </div>
                      )}
                    </div>

                    {/* Progress tracker */}
                    {!closed && (
                      <div className="mt-4">
                        <div className="flex items-center gap-1">
                          {STEPS.map((s, i) => (
                            <div
                              key={s}
                              className={`h-1.5 flex-1 rounded-full ${i <= step ? (group === "done" ? "bg-emerald-500" : "bg-indigo-500") : "bg-gray-100"}`}
                            />
                          ))}
                        </div>
                        <div className="hidden sm:flex justify-between mt-1.5">
                          {STEPS.map((s, i) => (
                            <span key={s} className={`text-[10px] font-semibold ${i <= step ? "text-gray-600" : "text-gray-300"}`}>
                              {s}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {hint && (
                  <div className="bg-amber-50 border-t border-amber-100 px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-xs font-bold text-amber-800">
                      <FiAlertCircle className="shrink-0" /> {hint}
                    </span>
                    <span className="text-xs font-extrabold text-amber-900 shrink-0">Review →</span>
                  </div>
                )}
              </motion.div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {!isLoading && !error && totalPages > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-8">
          <button
            disabled={currentPage === 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 disabled:opacity-40 hover:bg-gray-50"
          >
            Previous
          </button>
          {pageNumbers.map((n) => (
            <button
              key={n}
              onClick={() => setCurrentPage(n)}
              className={`w-8 h-8 rounded-xl text-xs font-bold border ${n === currentPage ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"}`}
            >
              {n}
            </button>
          ))}
          <button
            disabled={currentPage === totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="px-3 py-1.5 bg-white border border-gray-200 rounded-xl text-xs font-bold text-gray-700 disabled:opacity-40 hover:bg-gray-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );

  if (isB2B) {
    return <PageTransition>{content}</PageTransition>;
  }

  return (
    <PageTransition>
      <MobileLayout showBottomNav={true} showCartBar={true}>
        {content}
      </MobileLayout>
    </PageTransition>
  );
};

export default ProductRequestHistory;
