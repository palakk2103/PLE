import React, { useEffect, useState } from 'react';
import {
  FiRefreshCw,
  FiClock,
  FiCheckCircle,
  FiAlertTriangle,
  FiPauseCircle,
  FiPlay,
  FiInfo,
  FiSliders,
  FiX,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getAdminVendorPayouts,
  runAdminPayoutLifecycle,
  initiateAdminVendorPayout,
  confirmAdminVendorPayoutSettled,
  markAdminVendorPayoutFailed,
  retryAdminVendorPayout,
  holdAdminVendorPayout,
  releaseAdminVendorPayoutHold,
  adjustAdminVendorPayout,
} from '../../../../shared/services/vendorPayoutService';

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
    const h = Math.floor(Math.abs(diff) / (1000 * 60 * 60));
    const m = Math.floor((Math.abs(diff) % (1000 * 60 * 60)) / (1000 * 60));
    return `Exceeded ${h}h ${m}m`;
  }
  const h = Math.floor(diff / (1000 * 60 * 60));
  const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${h}h ${m}m left`;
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

const RECON_LABELS = {
  NOT_INITIATED: 'Not Initiated',
  INITIATED: 'Initiated by PLE',
  PROVIDER_PROCESSING: 'Provider Processing',
  BANK_CONFIRMED: 'Bank Confirmed',
  FAILED: 'Failed',
};

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

const AdminPayoutManagement = () => {
  const [payouts, setPayouts] = useState([]);
  const [summary, setSummary] = useState({
    totalRecords: 0,
    awaitingAmount: 0,
    processingAmount: 0,
    onHoldAmount: 0,
    failedCount: 0,
    paidAmount: 0,
    approaching72hCount: 0,
    exceeded72hCount: 0,
  });
  const [loading, setLoading] = useState(true);
  const [nowMs, setNowMs] = useState(Date.now());

  // Complete Filter State
  const [filters, setFilters] = useState({
    search: '',
    vendorId: '',
    status: '',
    fromDate: '',
    toDate: '',
    minAmount: '',
    maxAmount: '',
    approachingDeadline: false,
  });

  // Per-row action inputs
  const [refInputById, setRefInputById] = useState({});
  const [reasonInputById, setReasonInputById] = useState({});
  const [amountInputById, setAmountInputById] = useState({});
  const [expandedId, setExpandedId] = useState(null);

  // Proper Manual Adjustment Modal (replaces window.prompt)
  const [adjustTarget, setAdjustTarget] = useState(null);
  const [adjustDelta, setAdjustDelta] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);

  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const loadData = async (overrideFilters = filters) => {
    setLoading(true);
    try {
      const params = {};
      if (overrideFilters.search) params.search = overrideFilters.search;
      if (overrideFilters.vendorId) params.vendorId = overrideFilters.vendorId;
      if (overrideFilters.status) params.status = overrideFilters.status;
      if (overrideFilters.fromDate) params.fromDate = overrideFilters.fromDate;
      if (overrideFilters.toDate) params.toDate = overrideFilters.toDate;
      if (overrideFilters.minAmount !== '') params.minAmount = overrideFilters.minAmount;
      if (overrideFilters.maxAmount !== '') params.maxAmount = overrideFilters.maxAmount;
      if (overrideFilters.approachingDeadline) params.approachingDeadline = 'true';

      const res = await getAdminVendorPayouts(params);
      const data = res?.data?.data || res?.data || {};
      setPayouts(data.payouts || []);
      if (data.summary) setSummary(data.summary);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load vendor payouts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [filters.status, filters.approachingDeadline]);

  const handleResetFilters = () => {
    const empty = {
      search: '',
      vendorId: '',
      status: '',
      fromDate: '',
      toDate: '',
      minAmount: '',
      maxAmount: '',
      approachingDeadline: false,
    };
    setFilters(empty);
    loadData(empty);
  };

  const handleRunLifecycle = async () => {
    try {
      const res = await runAdminPayoutLifecycle();
      const s = res?.data?.data || res?.data || {};
      toast.success(
        `Lifecycle processed: ${s.transitionedToAwaiting || 0} eligible, ${s.deadlineAlerts || 0} SLA alerts sent`
      );
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to run payout lifecycle');
    }
  };

  const handleAction = async (fn, successMsg) => {
    try {
      await fn();
      setRefInputById({});
      setAmountInputById({});
      setReasonInputById({});
      toast.success(successMsg);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Action failed');
    }
  };

  const handleSubmitAdjustment = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const delta = Number(adjustDelta);
    if (!delta || Number.isNaN(delta)) {
      toast.error('Enter a valid non-zero adjustment amount.');
      return;
    }
    if (!adjustReason.trim()) {
      toast.error('Reason is mandatory for manual payout adjustments.');
      return;
    }
    setAdjustSubmitting(true);
    try {
      await adjustAdminVendorPayout(adjustTarget.payoutId, {
        amountDelta: delta,
        reason: adjustReason.trim(),
      });
      toast.success('Manual payout adjustment recorded with audit entry.');
      setAdjustTarget(null);
      setAdjustDelta('');
      setAdjustReason('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Adjustment failed');
    } finally {
      setAdjustSubmitting(false);
    }
  };

  const kpis = [
    { label: 'Records', value: summary.totalRecords, isCount: true, color: 'text-slate-900' },
    { label: 'Awaiting Payout', value: summary.awaitingAmount, color: 'text-amber-700' },
    { label: 'Processing', value: summary.processingAmount, color: 'text-purple-700' },
    { label: 'On Hold', value: summary.onHoldAmount, color: 'text-orange-700' },
    { label: 'Total Paid', value: summary.paidAmount, color: 'text-emerald-700' },
    { label: 'Approaching 72h', value: summary.approaching72hCount, isCount: true, color: 'text-amber-700' },
    { label: 'Exceeded 72h', value: summary.exceeded72hCount, isCount: true, color: 'text-red-700' },
    { label: 'Failed', value: summary.failedCount, isCount: true, color: 'text-red-600' },
  ];

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vendor Payout &amp; Settlement Management</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track 7-day eligibility + 72-hour IST deadlines, initiate transfers, confirm bank UTRs, and manage holds, retries &amp; audited adjustments.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleRunLifecycle}
            className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
          >
            Run 7-Day / 72h Lifecycle
          </button>
          <button
            type="button"
            onClick={() => loadData()}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50"
          >
            <FiRefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="bg-white rounded-xl border border-slate-200 p-3 shadow-sm">
            <div className="text-[11px] font-medium text-slate-500">{k.label}</div>
            <div className={`text-base font-bold mt-1 ${k.color}`}>
              {k.isCount ? k.value || 0 : money(k.value)}
            </div>
          </div>
        ))}
      </div>

      {/* Complete Filter Bar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-6 gap-3">
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            placeholder="Search Payout ID / Order / UTR..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={filters.vendorId}
            onChange={(e) => setFilters((f) => ({ ...f, vendorId: e.target.value }))}
            placeholder="Vendor ID (ObjectId)..."
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs bg-white"
          >
            {ALL_STATUSES.map((s) => (
              <option key={s || 'ALL'} value={s}>
                {s || 'All Payout Statuses'}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={filters.fromDate}
            onChange={(e) => setFilters((f) => ({ ...f, fromDate: e.target.value }))}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            title="Delivered From Date"
          />
          <input
            type="date"
            value={filters.toDate}
            onChange={(e) => setFilters((f) => ({ ...f, toDate: e.target.value }))}
            className="rounded-lg border border-slate-300 px-3 py-2 text-xs"
            title="Delivered To Date"
          />
          <div className="flex gap-2">
            <input
              type="number"
              value={filters.minAmount}
              onChange={(e) => setFilters((f) => ({ ...f, minAmount: e.target.value }))}
              placeholder="Min ₹"
              className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-xs"
            />
            <input
              type="number"
              value={filters.maxAmount}
              onChange={(e) => setFilters((f) => ({ ...f, maxAmount: e.target.value }))}
              placeholder="Max ₹"
              className="w-1/2 rounded-lg border border-slate-300 px-2 py-2 text-xs"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex items-center gap-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={filters.approachingDeadline}
              onChange={(e) => setFilters((f) => ({ ...f, approachingDeadline: e.target.checked }))}
            />
            Approaching / Exceeded 72h Deadline Only
          </label>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => loadData()}
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-black"
            >
              Apply Filters
            </button>
            <button
              type="button"
              onClick={handleResetFilters}
              className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Payout Records List */}
      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading vendor payouts...</div>
      ) : payouts.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No vendor payouts match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {payouts.map((p) => {
            const refVal = refInputById[p.payoutId] || '';
            const reasonVal = reasonInputById[p.payoutId] || '';
            const amtVal = amountInputById[p.payoutId] || '';
            const isExpanded = expandedId === p._id;
            const approaching =
              p.eligibilityCompletedAt && p.netPayableAmount > p.paidAmount && !['ON_HOLD', 'PAID'].includes(p.status) &&
              p.payoutDeadlineAt &&
              new Date(p.payoutDeadlineAt).getTime() - nowMs < 24 * 60 * 60 * 1000;
            const exceeded =
              p.eligibilityCompletedAt && p.netPayableAmount > p.paidAmount && !['ON_HOLD', 'PAID'].includes(p.status) &&
              p.payoutDeadlineAt &&
              new Date(p.payoutDeadlineAt).getTime() <= nowMs;

            return (
              <div key={p._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-bold text-slate-900">{p.payoutId}</span>
                    <span className="text-xs text-slate-600">
                      Vendor: <strong>{p.vendorId?.storeName || p.vendorId?.name || 'Vendor'}</strong>
                    </span>
                    <span className="text-xs font-mono text-slate-500">Order: {p.orderNumber}</span>
                    {p.reconciliationStatus && (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {RECON_LABELS[p.reconciliationStatus] || p.reconciliationStatus}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {approaching && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full ${
                          exceeded ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        <FiClock className="w-3 h-3" />
                        {formatRemaining(p.payoutDeadlineAt, nowMs)}
                      </span>
                    )}
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">
                      {p.status}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs text-slate-600">
                  <div>Delivered: <strong>{formatIst(p.deliveredAt)}</strong></div>
                  <div>Eligibility Expires: <strong>{formatIst(p.eligibilityExpiresAt)}</strong></div>
                  <div>72h Deadline: <strong>{formatIst(p.payoutDeadlineAt)}</strong></div>
                  <div>
                    Net Payable: <strong className="text-emerald-700">{money(p.netPayableAmount)}</strong>{' '}
                    (Paid: {money(p.paidAmount || 0)})
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <input
                    type="text"
                    value={refVal}
                    onChange={(e) => setRefInputById((prev) => ({ ...prev, [p.payoutId]: e.target.value }))}
                    placeholder="Provider Ref / Bank UTR Reference..."
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={reasonVal}
                    onChange={(e) => setReasonInputById((prev) => ({ ...prev, [p.payoutId]: e.target.value }))}
                    placeholder="Reason (required for Hold / Release / Fail)..."
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="number"
                    value={amtVal}
                    onChange={(e) => setAmountInputById((prev) => ({ ...prev, [p.payoutId]: e.target.value }))}
                    placeholder="Partial ₹ Amount (optional for Settle/Hold)"
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    {p.eligibilityCompletedAt && p.netPayableAmount > p.paidAmount && ['AWAITING_PAYOUT', 'ELIGIBILITY_COMPLETED', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(
                      p.status
                    ) && (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () => initiateAdminVendorPayout(p.payoutId, { paymentProviderRef: refVal }),
                            'Payout initiated (PAYOUT_PROCESSING)'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                      >
                        <FiPlay className="w-3 h-3" />
                        Initiate Payout
                      </button>
                    )}

                    {p.status === 'PAYOUT_PROCESSING' && p.reconciliationStatus === 'INITIATED' && (
                      <button type="button" disabled={!refVal.trim()}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold disabled:opacity-50"
                        onClick={() => handleAction(() => initiateAdminVendorPayout(p.payoutId, { paymentProviderRef: refVal }),
                          'Provider reference recorded')}>
                        Record provider reference
                      </button>
                    )}
                    {['PAYOUT_PROCESSING', 'PARTIALLY_PAID'].includes(p.status) && (
                      <>
                        <button
                          type="button"
                          disabled={!refVal.trim()}
                          onClick={() => {
                            const amount = amtVal === '' ? p.netPayableAmount - p.paidAmount : Number(amtVal);
                            if (!window.confirm('Have you verified bank credit of ' + money(amount) + ' for ' + p.orderNumber + ' against reference ' + refVal + '?')) return;
                            handleAction(
                              () =>
                                confirmAdminVendorPayoutSettled(p.payoutId, {
                                  creditVerified: true,
                                  bankSettlementRef: refVal,
                                  ...(amtVal !== '' ? { settledAmount: Number(amtVal) } : {}),
                                }),
                              'Bank settlement confirmed'
                            );
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          <FiCheckCircle className="w-3 h-3" />
                          Confirm Bank Paid (UTR)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleAction(
                              () => markAdminVendorPayoutFailed(p.payoutId, { failureReason: reasonVal }),
                              'Marked as PAYOUT_FAILED'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                        >
                          <FiAlertTriangle className="w-3 h-3" />
                          Mark Failed
                        </button>
                      </>
                    )}

                    {p.status === 'PAYOUT_FAILED' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () => retryAdminVendorPayout(p.payoutId, { paymentProviderRef: refVal }),
                            'Payout retry initiated'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-semibold hover:bg-purple-700"
                      >
                        Retry Payout
                      </button>
                    )}

                    {p.status !== 'PAID' && p.status !== 'ON_HOLD' && (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () =>
                              holdAdminVendorPayout(p.payoutId, {
                                reason: reasonVal,
                                ...(amtVal !== '' ? { holdAmount: Number(amtVal) } : {}),
                              }),
                            'Payout hold recorded'
                          )
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                      >
                        <FiPauseCircle className="w-3 h-3" />
                        Place Hold
                      </button>
                    )}

                    {p.heldAmount > (p.returnHeldAmount || 0) && (
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () => releaseAdminVendorPayoutHold(p.payoutId, { reason: reasonVal }),
                            'Hold released'
                          )
                        }
                        className="px-3 py-1.5 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                      >
                        Release Hold
                      </button>
                    )}

                    {p.status !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => {
                          setAdjustTarget(p);
                          setAdjustDelta('');
                          setAdjustReason(reasonVal);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                      >
                        <FiSliders className="w-3 h-3" />
                        Manual Adjust
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : p._id)}
                    className="inline-flex items-center gap-1 text-indigo-600 text-xs font-semibold hover:underline"
                  >
                    <FiInfo className="w-3.5 h-3.5" />
                    {isExpanded ? 'Hide Breakdown & Audit' : 'Breakdown & Audit History'}
                  </button>
                </div>

                {/* Expanded Breakdown & Audit Trail */}
                {isExpanded && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-3 mt-2">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      <div>Gross: <strong>{money(p.grossAmount)}</strong></div>
                      <div>Gateway Fee: <strong>-{money(p.gatewayCharges)}</strong></div>
                      <div>Contractual Ded: <strong>-{money(p.contractualDeductions)}</strong></div>
                      <div>QMF Deducted: <strong>{money(p.qmfDeducted || 0)}</strong></div>
                      <div>Refund Adjusted: <strong className="text-red-700">-{money(p.refundAdjustedAmount || 0)}</strong></div>
                      <div>Held Amount: <strong className="text-orange-700">-{money(p.heldAmount || 0)}</strong></div>
                      <div>Manual Adj: <strong>{money(p.manualAdjustmentAmount || 0)}</strong></div>
                      <div>Net Payable: <strong className="text-emerald-700">{money(p.netPayableAmount)}</strong></div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-2 border-t border-slate-200">
                      <div>Provider Ref: <strong className="font-mono">{p.paymentProviderRef || '—'}</strong></div>
                      <div>Bank UTR Ref: <strong className="font-mono">{p.bankSettlementRef || '—'}</strong></div>
                      <div>Paid At: <strong>{formatIst(p.paidAt)}</strong></div>
                    </div>

                    {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ') && (
                      <div className="p-2 rounded bg-orange-50 border border-orange-200 text-orange-900">
                        <strong>Active Hold Reason:</strong> {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ')}
                      </div>
                    )}

                    {Array.isArray(p.items) && p.items.length > 0 && (
                      <div className="bg-white rounded-lg border border-slate-200 overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-slate-100 border-b border-slate-200">
                              <th className="py-1.5 px-3">Item</th>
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
                                <td className="py-1.5 px-3">{it.itemStatus}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {Array.isArray(p.auditTrail) && p.auditTrail.length > 0 && (
                      <div className="bg-white rounded-lg border border-slate-200 p-3 space-y-1">
                        <div className="font-semibold text-slate-800">Immutable Audit Trail</div>
                        <div className="max-h-40 overflow-y-auto space-y-1">
                          {[...p.auditTrail].reverse().map((a, i) => (
                            <div key={i} className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-1 text-[11px]">
                              <span>
                                <strong>{a.action}</strong> ({a.actorRole} {a.actorId || ''})
                                {a.details?.bankSettlementRef && <span> · {money(a.details.settledAmount)} · {a.details.bankSettlementRef}</span>}
                                {a.details?.paymentProviderRef && <span> · {a.details.paymentProviderRef}</span>}
                                {a.details?.amountDelta != null && <span> · {money(a.details.amountDelta)}</span>}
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

      {/* Manual Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Manual Payout Adjustment</h3>
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="p-1 rounded hover:bg-slate-100"
              >
                <FiX className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-slate-600 space-y-1 bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div>Payout ID: <strong>{adjustTarget.payoutId}</strong></div>
              <div>Order: <strong>{adjustTarget.orderNumber}</strong></div>
              <div>Current Net Payable: <strong>{money(adjustTarget.netPayableAmount)}</strong></div>
              {adjustDelta !== '' && !Number.isNaN(Number(adjustDelta)) && (
                <div className="text-indigo-700 font-semibold">
                  Preview New Net Payable:{' '}
                  {money(Math.max(0, Number(adjustTarget.netPayableAmount || 0) + Number(adjustDelta)))}
                </div>
              )}
            </div>
            <form onSubmit={handleSubmitAdjustment} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Adjustment Amount (+ to credit, - to deduct)
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                  placeholder="e.g. -500 or 250"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mandatory Reason (recorded in audit trail)
                </label>
                <textarea
                  rows={3}
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="Explain why this manual adjustment is authorised..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjustTarget(null)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={adjustSubmitting}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {adjustSubmitting ? 'Saving...' : 'Save Adjustment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPayoutManagement;
