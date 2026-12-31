import React, { useEffect, useState } from 'react';
import { FiClock, FiDollarSign, FiRefreshCw, FiInfo, FiShield } from 'react-icons/fi';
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

const formatRemaining = (deadline) => {
  if (!deadline) return '—';
  const diff = new Date(deadline).getTime() - Date.now();
  if (diff <= 0) return 'Deadline Exceeded';
  const hrs = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hrs}h ${mins}m remaining`;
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
  const [selectedPayout, setSelectedPayout] = useState(null);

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
            Automated 7-calendar-day return window + 72-hour IST payout settlement tracker. No manual payout request required.
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50"
        >
          <FiRefreshCw className="w-4 h-4" />
          Refresh
        </button>
      </div>

      {/* 7 Overview Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3">
        {cards.map((c) => (
          <div key={c.label} className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
            <div className="text-xs font-medium text-slate-500">{c.label}</div>
            <div className={`text-lg font-bold mt-1 ${c.color}`}>
              ₹{Number(c.value || 0).toLocaleString('en-IN')}
            </div>
          </div>
        ))}
      </div>

      {/* Order-Level Payout List */}
      <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Order Payout Records</h2>
        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading payouts...</div>
        ) : payouts.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No delivered order payouts recorded yet. Payouts appear automatically once orders are delivered.
          </div>
        ) : (
          <div className="space-y-3">
            {payouts.map((p) => (
              <div key={p._id} className="rounded-xl border border-slate-200 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <FiDollarSign className="w-4 h-4 text-indigo-600" />
                    <span className="font-bold text-slate-900">{p.payoutId}</span>
                    <span className="text-xs text-slate-500 font-mono">Order: {p.orderNumber}</span>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_BADGE[p.status] || 'bg-slate-100'}`}>
                    {STATUS_LABELS[p.status] || p.status}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs text-slate-600">
                  <div>Delivered: <strong>{formatIst(p.deliveredAt)}</strong></div>
                  <div>7-Day Eligibility Expires: <strong>{formatIst(p.eligibilityExpiresAt)}</strong></div>
                  <div>Payout Deadline (72h): <strong>{formatIst(p.payoutDeadlineAt)}</strong></div>
                  <div className="flex items-center gap-1 font-semibold text-indigo-700">
                    <FiClock className="w-3.5 h-3.5" />
                    {['AWAITING_PAYOUT', 'PAYOUT_PROCESSING'].includes(p.status)
                      ? formatRemaining(p.payoutDeadlineAt)
                      : p.status === 'PAID'
                        ? `Credited: ${formatIst(p.paidAt)}`
                        : STATUS_LABELS[p.status]}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 text-xs">
                  <div className="flex flex-wrap gap-4">
                    <span>Gross: <strong>₹{p.grossAmount}</strong></span>
                    <span>Gateway: <strong>-₹{p.gatewayCharges}</strong></span>
                    {p.refundAdjustedAmount > 0 && (
                      <span className="text-red-700">Refund Adj: <strong>-₹{p.refundAdjustedAmount}</strong></span>
                    )}
                    {p.heldAmount > 0 && (
                      <span className="text-orange-700">Held: <strong>-₹{p.heldAmount}</strong></span>
                    )}
                    <span className="text-emerald-700 font-bold">Net Payable: ₹{p.netPayableAmount}</span>
                    {p.bankSettlementRef && (
                      <span className="font-mono text-slate-700">UTR/Ref: {p.bankSettlementRef}</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPayout(selectedPayout?._id === p._id ? null : p)}
                    className="inline-flex items-center gap-1 text-indigo-600 font-semibold hover:underline"
                  >
                    <FiInfo className="w-3.5 h-3.5" />
                    {selectedPayout?._id === p._id ? 'Hide Breakdown' : 'Settlement Breakdown'}
                  </button>
                </div>

                {selectedPayout?._id === p._id && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-2">
                    <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                      <FiShield className="w-3.5 h-3.5 text-indigo-600" />
                      Detailed Financial Breakdown (QMF Not Auto-Deducted)
                    </div>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                      <div>Gross Transaction Value: ₹{p.grossAmount}</div>
                      <div>Payment Gateway Charges: ₹{p.gatewayCharges}</div>
                      <div>Contractual Deductions: ₹{p.contractualDeductions}</div>
                      <div>QMF Deducted: ₹{p.qmfDeducted || 0}</div>
                      <div>Refund Adjusted: ₹{p.refundAdjustedAmount || 0}</div>
                      <div>Net Payable to Vendor: <strong>₹{p.netPayableAmount}</strong></div>
                    </div>
                    {p.activeHoldReason && (
                      <div className="text-orange-800"><strong>Hold Reason:</strong> {p.activeHoldReason}</div>
                    )}
                    {p.payoutProcessingStartedAt && (
                      <div>Processing Started: {formatIst(p.payoutProcessingStartedAt)}</div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default VendorPayoutsDashboard;
