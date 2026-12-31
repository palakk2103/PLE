import React, { useEffect, useState } from 'react';
import { FiRefreshCw, FiClock, FiCheckCircle, FiAlertTriangle, FiPauseCircle, FiPlay } from 'react-icons/fi';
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

const AdminPayoutManagement = () => {
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [approachingOnly, setApproachingOnly] = useState(false);
  const [refInputById, setRefInputById] = useState({});
  const [reasonInputById, setReasonInputById] = useState({});

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getAdminVendorPayouts({
        status: statusFilter,
        approachingDeadline: approachingOnly ? 'true' : '',
      });
      const data = res?.data?.data || res?.data || {};
      setPayouts(data.payouts || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load vendor payouts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter, approachingOnly]);

  const handleRunLifecycle = async () => {
    try {
      const res = await runAdminPayoutLifecycle();
      const s = res?.data?.data || res?.data || {};
      toast.success(`Lifecycle processed: ${s.transitionedToAwaiting || 0} moved to Awaiting Payout`);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to run payout lifecycle');
    }
  };

  const handleAction = async (fn, successMsg) => {
    try {
      await fn();
      toast.success(successMsg);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Action failed');
    }
  };

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vendor Payout &amp; Settlement Management</h1>
          <p className="text-sm text-slate-600 mt-1">
            Track 7-day eligibility + 72-hour IST settlement deadlines, initiate transfers, confirm bank UTRs, and manage holds/retries.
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
            onClick={loadData}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-300 text-sm font-medium hover:bg-slate-50"
          >
            <FiRefreshCw className="w-4 h-4" />
            Refresh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center gap-4">
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
        >
          {ALL_STATUSES.map((s) => (
            <option key={s || 'ALL'} value={s}>
              {s || 'All Payout Statuses'}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
          <input
            type="checkbox"
            checked={approachingOnly}
            onChange={(e) => setApproachingOnly(e.target.checked)}
          />
          Approaching / Exceeded 72h Deadline Only
        </label>
      </div>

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
            const approaching =
              ['AWAITING_PAYOUT', 'PAYOUT_PROCESSING'].includes(p.status) &&
              p.payoutDeadlineAt &&
              new Date(p.payoutDeadlineAt).getTime() - Date.now() < 24 * 60 * 60 * 1000;

            return (
              <div key={p._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <span className="font-bold text-slate-900">{p.payoutId}</span>
                    <span className="text-xs text-slate-600">
                      Vendor: <strong>{p.vendorId?.storeName || p.vendorId?.name || 'Vendor'}</strong>
                    </span>
                    <span className="text-xs font-mono text-slate-500">Order: {p.orderNumber}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {approaching && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                        <FiClock className="w-3 h-3" />
                        72h Deadline Alert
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
                    Net Payable: <strong className="text-emerald-700">₹{p.netPayableAmount}</strong> (Paid: ₹{p.paidAmount || 0})
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                    placeholder="Reason (required for Hold, Release, Fail, or Adjustment)..."
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  {['AWAITING_PAYOUT', 'ELIGIBILITY_COMPLETED', 'REFUND_ADJUSTED', 'PARTIALLY_PAID'].includes(p.status) && (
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

                  {['PAYOUT_PROCESSING', 'PARTIALLY_PAID'].includes(p.status) && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(
                            () => confirmAdminVendorPayoutSettled(p.payoutId, { bankSettlementRef: refVal }),
                            'Bank settlement confirmed (PAID)'
                          )
                        }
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
                          () => holdAdminVendorPayout(p.payoutId, { reason: reasonVal }),
                          'Payout placed ON_HOLD'
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-600 text-white text-xs font-semibold hover:bg-orange-700"
                    >
                      <FiPauseCircle className="w-3 h-3" />
                      Place Hold
                    </button>
                  )}

                  {p.status === 'ON_HOLD' && (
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
                        const delta = window.prompt('Enter adjustment amount (+ or -, e.g. -500 or 250):');
                        if (!delta) return;
                        handleAction(
                          () => adjustAdminVendorPayout(p.payoutId, { amountDelta: Number(delta), reason: reasonVal }),
                          'Manual adjustment recorded'
                        );
                      }}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                    >
                      Manual Adjust
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default AdminPayoutManagement;
