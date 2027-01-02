import React, { useEffect, useMemo, useState } from 'react';
import {
  FiClock,
  FiDollarSign,
  FiRefreshCw,
  FiInfo,
  FiShield,
  FiSearch,
  FiCheckCircle,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import { getVendorPayoutsDashboard } from '../../../../shared/services/vendorPayoutService';

const formatIst = (dt) => {
  if (!dt) return '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }).format(new Date(dt)) + ' IST'
  );
};

const formatRemaining = (deadline, nowMs) => {
  if (!deadline) return '—';
  const diff = new Date(deadline).getTime() - nowMs;
  if (diff <= 0) {
    const overdueHrs = Math.floor(Math.abs(diff) / (1000 * 60 * 60));
    const overdueMins = Math.floor((Math.abs(diff) % (1000 * 60 * 60)) / (1000 * 60));
    return `Exceeded by ${overdueHrs}h ${overdueMins}m`;
  }
  const hrs = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const secs = Math.floor((diff % (1000 * 60)) / 1000);
  return `${hrs}h ${mins}m ${String(secs).padStart(2, '0')}s remaining`;
};

const STATUS_LABELS = {
  RETURN_WINDOW_ACTIVE: 'Return Window Active',
  ELIGIBILITY_COMPLETED: 'Eligibility Completed',
  AWAITING_PAYOUT: 'Awaiting Payout',
  PAYOUT_PROCESSING: 'Payout Processing',
  PAID: 'Paid',
  PARTIALLY_PAID: 'Partially Paid',
  ON_HOLD: 'On Hold',
  PAYOUT_FAILED: 'Payout Failed',
  REFUND_ADJUSTED: 'Refund Adjusted',
};

const STATUS_BADGE = {
  RETURN_WINDOW_ACTIVE: 'bg-blue-100 text-blue-800',
  ELIGIBILITY_COMPLETED: 'bg-indigo-100 text-indigo-800',
  AWAITING_PAYOUT: 'bg-amber-100 text-amber-800',
  PAYOUT_PROCESSING: 'bg-purple-100 text-purple-800',
  PAID: 'bg-emerald-100 text-emerald-800',
  PARTIALLY_PAID: 'bg-teal-100 text-teal-800',
  ON_HOLD: 'bg-orange-100 text-orange-800',
  PAYOUT_FAILED: 'bg-red-100 text-red-800',
  REFUND_ADJUSTED: 'bg-slate-200 text-slate-800',
};

const RECON_LABELS = {
  NOT_INITIATED: 'Not Initiated',
  INITIATED: 'Initiated by PLE',
  PROVIDER_PROCESSING: 'Payment Provider Processing',
  BANK_CONFIRMED: 'Bank Credit Confirmed',
  FAILED: 'Transfer Failed',
};

const ALL_STATUSES = [
  '',
  'RETURN_WINDOW_ACTIVE',
  'ELIGIBILITY_COMPLETED',
  'AWAITING_PAYOUT',
  'PAYOUT_PROCESSING',
  'PAID',
  'PARTIALLY_PAID',
  'ON_HOLD',
  'PAYOUT_FAILED',
  'REFUND_ADJUSTED',
];

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const VendorPayoutsDashboard = () => {
  const [summary, setSummary] = useState({
    totalSales: 0,
    pendingEligibility: 0,
    awaitingPayout: 0,
    payoutProcessing: 0,
    paid: 0,
    onHold: 0,
    totalPaid: 0,
  });
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedPayoutId, setSelectedPayoutId] = useState(null);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [nowMs, setNowMs] = useState(Date.now());

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getVendorPayoutsDashboard();
      const data = res?.data?.data || res?.data || {};
      if (data.summary) setSummary(data.summary);
      setPayouts(data.payouts || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load payouts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Live 1-second IST countdown ticker (never resets on logout/refresh because it computes from DB deadline)
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const filteredPayouts = useMemo(() => {
    return payouts.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          String(p.payoutId || '').toLowerCase().includes(q) ||
          String(p.orderNumber || '').toLowerCase().includes(q) ||
          String(p.bankSettlementRef || '').toLowerCase().includes(q) ||
          String(p.paymentProviderRef || '').toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [payouts, statusFilter, searchQuery]);

  const cards = [
    { label: 'Total Sales', value: summary.totalSales, color: 'text-slate-900' },
    { label: 'Pending Eligibility', value: summary.pendingEligibility, color: 'text-blue-700' },
    { label: 'Awaiting Payout', value: summary.awaitingPayout, color: 'text-amber-700' },
    { label: 'Payout Processing', value: summary.payoutProcessing, color: 'text-purple-700' },
    { label: 'Paid', value: summary.paid, color: 'text-emerald-700' },
    { label: 'On Hold', value: summary.onHold, color: 'text-orange-700' },
    { label: 'Total Paid', value: summary.totalPaid, color: 'text-emerald-900' },
  ];

  return (
    <div className="max-w-7xl mx-auto p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payouts &amp; Settlements</h1>
          <p className="text-sm text-slate-600 mt-1">
            Delivery is day one. The return window ends on day seven in IST. PLE processes eligible amounts within the next 72 hours. No request is needed.{' '}
            <a className="text-indigo-700 underline" href="/legal/policy/vendor-payout">Vendor Payout Policy</a>
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50"
        >
          <FiRefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* 7 Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">{c.label}</div>
            <div className={`text-lg font-bold mt-1 ${c.color}`}>{money(c.value)}</div>
          </div>
        ))}
      </div>

      {/* Search & Status Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-3 shadow-sm">
        <div className="relative flex-1 min-w-[220px]">
          <FiSearch className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Payout ID, Order #, UTR, or Provider Ref..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
        >
          {ALL_STATUSES.map((s) => (
            <option key={s || 'ALL'} value={s}>
              {s ? STATUS_LABELS[s] : 'All Payout Statuses'}
            </option>
          ))}
        </select>
      </div>

      {/* Order-Level Payout List */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Order Payout Records ({filteredPayouts.length})
          </h2>
          <span className="text-xs text-slate-500">All timestamps in IST (Asia/Kolkata)</span>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading payouts...</div>
        ) : filteredPayouts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No matching delivered order payouts found. Payouts appear automatically once orders are delivered.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredPayouts.map((p) => {
              const isExpanded = selectedPayoutId === p._id;
              const remaining = Math.max(0, p.netPayableAmount - p.paidAmount);
              const isCountdownActive = remaining > 0 && nowMs > new Date(p.eligibilityExpiresAt).getTime()
                && !['ON_HOLD', 'PAID'].includes(p.status);
              const isOverdue =
                isCountdownActive &&
                p.payoutDeadlineAt &&
                new Date(p.payoutDeadlineAt).getTime() <= nowMs;

              return (
                <div key={p._id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <FiDollarSign className="w-4 h-4 text-indigo-600" />
                      <span className="font-bold text-slate-900">{p.payoutId}</span>
                      <span className="text-xs text-slate-500 font-mono">Order: {p.orderNumber}</span>
                      {p.reconciliationStatus && p.reconciliationStatus !== 'NOT_INITIATED' && (
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700 inline-flex items-center gap-1">
                          <FiCheckCircle className="w-3 h-3 text-emerald-600" />
                          {RECON_LABELS[p.reconciliationStatus] || p.reconciliationStatus}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_BADGE[p.status] || 'bg-slate-100'}`}
                    >
                      {STATUS_LABELS[p.status] || p.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs text-slate-600">
                    <div>
                      Delivered: <strong>{formatIst(p.deliveredAt)}</strong>
                    </div>
                    <div>
                      7-Day Eligibility Expires: <strong>{formatIst(p.eligibilityExpiresAt)}</strong>
                    </div>
                    <div>
                      Payout Deadline (72h): <strong>{formatIst(p.payoutDeadlineAt)}</strong>
                    </div>
                    <div
                      className={`flex items-center gap-1 font-semibold ${isOverdue ? 'text-red-700' : 'text-indigo-700'}`}
                    >
                      <FiClock className="w-3.5 h-3.5 shrink-0" />
                      {isCountdownActive
                        ? formatRemaining(p.payoutDeadlineAt, nowMs)
                        : p.status === 'PAID'
                          ? `Credited: ${formatIst(p.paidAt)}`
                          : STATUS_LABELS[p.status] || p.status}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                    <div className="flex flex-wrap gap-4">
                      <span>
                        Remaining payable: <strong>{money(remaining)}</strong>
                      </span>
                      <span>
                        Gross: <strong>{money(p.grossAmount)}</strong>
                      </span>
                      <span>
                        Gateway: <strong>-{money(p.gatewayCharges)}</strong>
                      </span>
                      {p.contractualDeductions > 0 && (
                        <span>
                          Deductions: <strong>-{money(p.contractualDeductions)}</strong>
                        </span>
                      )}
                      {p.refundAdjustedAmount > 0 && (
                        <span className="text-red-700">
                          Refund Adj: <strong>-{money(p.refundAdjustedAmount)}</strong>
                        </span>
                      )}
                      {p.heldAmount > 0 && (
                        <span className="text-orange-700">
                          Held: <strong>-{money(p.heldAmount)}</strong>
                        </span>
                      )}
                      <span className="text-emerald-700 font-bold">
                        Net Payable: {money(p.netPayableAmount)}
                      </span>
                      {p.paidAmount > 0 && (
                        <span className="text-emerald-900 font-semibold">
                          Paid: {money(p.paidAmount)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedPayoutId(isExpanded ? null : p._id)}
                      className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
                    >
                      <FiInfo className="w-3.5 h-3.5" />
                      {isExpanded ? 'Hide Breakdown' : 'Settlement Breakdown'}
                    </button>
                  </div>

                  {isExpanded && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-4">
                      <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                        <FiShield className="w-3.5 h-3.5 text-indigo-600" />
                        Detailed Financial Breakdown (QMF Not Auto-Deducted)
                      </div>

                      <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                              <th className="py-2 px-3">Particulars</th>
                              <th className="py-2 px-3 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            <tr>
                              <td className="py-1.5 px-3">Gross transaction value</td>
                              <td className="py-1.5 px-3 text-right font-medium">{money(p.grossAmount)}</td>
                            </tr>
                            <tr>
                              <td className="py-1.5 px-3">Payment gateway charges</td>
                              <td className="py-1.5 px-3 text-right">-{money(p.gatewayCharges)}</td>
                            </tr>
                            <tr>
                              <td className="py-1.5 px-3">Other applicable contractual deductions</td>
                              <td className="py-1.5 px-3 text-right">-{money(p.contractualDeductions)}</td>
                            </tr>
                            <tr>
                              <td className="py-1.5 px-3">QMF deducted (only if separately authorised)</td>
                              <td className="py-1.5 px-3 text-right">{money(p.qmfDeducted || 0)}</td>
                            </tr>
                            {p.refundAdjustedAmount > 0 && (
                              <tr className="text-red-700">
                                <td className="py-1.5 px-3">Approved refund adjustment</td>
                                <td className="py-1.5 px-3 text-right">-{money(p.refundAdjustedAmount)}</td>
                              </tr>
                            )}
                            {p.heldAmount > 0 && (
                              <tr className="text-orange-700">
                                <td className="py-1.5 px-3">Disputed / Financial hold amount</td>
                                <td className="py-1.5 px-3 text-right">-{money(p.heldAmount)}</td>
                              </tr>
                            )}
                            {p.manualAdjustmentAmount !== 0 && p.manualAdjustmentAmount !== undefined && (
                              <tr>
                                <td className="py-1.5 px-3">Manual adjustment</td>
                                <td className="py-1.5 px-3 text-right">
                                  {p.manualAdjustmentAmount > 0 ? '+' : ''}
                                  {money(p.manualAdjustmentAmount)}
                                </td>
                              </tr>
                            )}
                            <tr className="bg-emerald-50 font-bold text-emerald-900">
                              <td className="py-2 px-3">Net payable to vendor</td>
                              <td className="py-2 px-3 text-right">{money(p.netPayableAmount)}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>

                      {/* References & Timestamps */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-slate-700">
                        <div>Eligibility Completed: <strong>{formatIst(p.eligibilityCompletedAt)}</strong></div>
                        <div>Processing Started: <strong>{formatIst(p.payoutProcessingStartedAt)}</strong></div>
                        <div>Paid / Credited At: <strong>{formatIst(p.paidAt)}</strong></div>
                        <div>Provider Ref: <strong className="font-mono">{p.paymentProviderRef || '—'}</strong></div>
                        <div>Bank Settlement / UTR: <strong className="font-mono">{p.bankSettlementRef || '—'}</strong></div>
                        <div>Stage: <strong>{RECON_LABELS[p.reconciliationStatus] || p.reconciliationStatus || '—'}</strong></div>
                      </div>

                      {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ') && (
                        <div className="p-2.5 rounded-lg bg-orange-50 border border-orange-200 text-orange-900">
                          <strong>Active Hold Reason:</strong> {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ')}
                        </div>
                      )}

                      {/* Item-Level Breakdown */}
                      {Array.isArray(p.items) && p.items.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="font-semibold text-slate-800">Item-Level Isolation Breakdown</div>
                          <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                            <table className="w-full text-left border-collapse">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                                  <th className="py-1.5 px-3">Product</th>
                                  <th className="py-1.5 px-2 text-center">Qty</th>
                                  <th className="py-1.5 px-2 text-right">Gross</th>
                                  <th className="py-1.5 px-2 text-right">Refunded</th>
                                  <th className="py-1.5 px-2 text-right">Held</th>
                                  <th className="py-1.5 px-2 text-right">Payable</th>
                                  <th className="py-1.5 px-3">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {p.items.map((it, idx) => (
                                  <tr key={`${it.productId || idx}-${idx}`}>
                                    <td className="py-1.5 px-3">{it.productName}</td>
                                    <td className="py-1.5 px-2 text-center">{it.quantity}</td>
                                    <td className="py-1.5 px-2 text-right">{money(it.grossAmount)}</td>
                                    <td className="py-1.5 px-2 text-right text-red-700">{money(it.refundedAmount)}</td>
                                    <td className="py-1.5 px-2 text-right text-orange-700">{money(it.disputedHoldAmount)}</td>
                                    <td className="py-1.5 px-2 text-right font-semibold text-emerald-700">{money(it.payableAmount)}</td>
                                    <td className="py-1.5 px-3 font-medium">{it.itemStatus}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      {/* Hold & Retry History */}
                      {(p.holdHistory?.length > 0 || p.retryHistory?.length > 0 || p.adjustmentHistory?.length > 0) && (
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          {p.holdHistory?.length > 0 && (
                            <div className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-1">
                              <div className="font-semibold text-orange-800">Hold / Release History</div>
                              {p.holdHistory.map((h, i) => (
                                <div key={i} className="border-t border-slate-100 pt-1 text-[11px]">
                                  <strong>{h.action}</strong> {money(h.amount)} — {h.reason}
                                  <div className="text-slate-400">{formatIst(h.timestamp)}</div>
                                </div>
                              ))}
                            </div>
                          )}
                          {p.retryHistory?.length > 0 && (
                            <div className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-1">
                              <div className="font-semibold text-red-800">Failed / Retry History</div>
                              {p.retryHistory.map((r, i) => (
                                <div key={i} className="border-t border-slate-100 pt-1 text-[11px]">
                                  <strong>#{r.attempt} {r.status}</strong> {r.failureReason || r.providerRef || ''}
                                  <div className="text-slate-400">{formatIst(r.timestamp)}</div>
                                </div>
                              ))}
                            </div>
                          )}
                          {p.adjustmentHistory?.length > 0 && (
                            <div className="bg-white rounded-lg border border-slate-200 p-2.5 space-y-1">
                              <div className="font-semibold text-slate-800">Adjustment History</div>
                              {p.adjustmentHistory.map((a, i) => (
                                <div key={i} className="border-t border-slate-100 pt-1 text-[11px]">
                                  <strong>{a.amountDelta > 0 ? '+' : ''}{money(a.amountDelta)}</strong> — {a.reason}
                                  <div className="text-slate-400">{formatIst(a.timestamp)}</div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Immutable Audit Trail */}
                      {Array.isArray(p.auditTrail) && p.auditTrail.length > 0 && (
                        <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1.5">
                          <div className="font-semibold text-slate-800">Immutable Audit History</div>
                          <div className="max-h-40 overflow-y-auto space-y-1">
                            {[...p.auditTrail].reverse().map((a, idx) => (
                              <div key={idx} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-1 text-[11px]">
                                <span>
                                  <strong>{a.action}</strong> ({a.actorRole})
                                  {a.reason ? ` — ${a.reason}` : ''}
                                </span>
                                <span className="text-slate-500 font-mono">{formatIst(a.timestamp)}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

export default VendorPayoutsDashboard;
