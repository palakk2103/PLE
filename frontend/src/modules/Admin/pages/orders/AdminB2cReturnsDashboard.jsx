import React, { useEffect, useState } from 'react';
import { FiClock, FiCheckCircle, FiXCircle, FiShield, FiRefreshCw, FiSettings } from 'react-icons/fi';
import toast from 'react-hot-toast';
import {
  getAdminB2cReturns,
  submitPleInitialAssessment,
  recordAdminB2cShipmentReceipt,
  submitPleInternalDetermination,
  updateAdminB2cReturnPolicy,
  runAdminB2cTimers,
} from '../../../../shared/services/b2cReturnService';

const TABS = [
  { id: 'ASSESSMENT', label: '1. Initial Assessment (12h)' },
  { id: 'DISPUTES', label: '2. Seller Disputes (Internal Review)' },
  { id: 'ALL', label: '3. All B2C Returns & Shipments' },
  { id: 'POLICY', label: '4. Section-18 Policy Config' },
];

const AdminB2cReturnsDashboard = () => {
  const [activeTab, setActiveTab] = useState('ASSESSMENT');
  const [requests, setRequests] = useState([]);
  const [policy, setPolicy] = useState({});
  const [loading, setLoading] = useState(true);
  const [reasonByReq, setReasonByReq] = useState({});
  const [shipmentByReq, setShipmentByReq] = useState({});

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await getAdminB2cReturns();
      const data = res?.data?.data || res?.data || {};
      setRequests(data.requests || []);
      setPolicy(data.policy || {});
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load B2C Returns Dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleInitialVerdict = async (req, decision) => {
    const reason = (reasonByReq[req.requestId] || '').trim();
    if (!reason) return toast.error('Internal assessment reason is mandatory.');
    try {
      await submitPleInitialAssessment(req.requestId, {
        decision,
        reason,
        evidenceReviewed: (req.evidence || []).map((e) => e.evidenceId),
      });
      toast.success(`Verdict recorded: ${decision}`);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to record verdict');
    }
  };

  const handleInternalDetermination = async (req, responsibility) => {
    const reason = (reasonByReq[req.requestId] || '').trim();
    if (!reason) return toast.error('Internal explanation is mandatory.');
    try {
      await submitPleInternalDetermination(req.requestId, {
        responsibility,
        reason,
        evidenceReviewed: (req.evidence || []).map((e) => e.evidenceId),
      });
      toast.success(`Final determination recorded: ${responsibility}`);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to record determination');
    }
  };

  const handleRecordShipmentOrReceipt = async (req, confirmReceipt) => {
    try {
      await recordAdminB2cShipmentReceipt(req.requestId, {
        returnShipmentId: shipmentByReq[req.requestId] || req.returnShipmentId || `RET-SHP-${req.requestId.slice(-4)}`,
        ...(confirmReceipt ? { sellerReceivedAt: new Date() } : {}),
      });
      toast.success(confirmReceipt ? 'Seller receipt recorded (32h timer started).' : 'Return shipment recorded.');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to update shipment/receipt');
    }
  };

  const handleRunTimers = async () => {
    try {
      const res = await runAdminB2cTimers();
      const s = res?.data?.data || res?.data || {};
      toast.success(`Timers processed: ${s.expiredDisputeCount || 0} expired 32h windows`);
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to run timers');
    }
  };

  const handleSavePolicy = async (e) => {
    e.preventDefault();
    try {
      await updateAdminB2cReturnPolicy(policy);
      toast.success('Section-18 B2C Return Policy saved.');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save policy');
    }
  };

  const assessmentQueue = requests.filter((r) =>
    ['PLE_ASSESSMENT_PENDING', 'REQUEST_SUBMITTED', 'CUSTOMER_EVIDENCE_PENDING'].includes(r.finalStatus)
  );
  const disputeQueue = requests.filter((r) =>
    ['PLE_INTERNAL_REVIEW', 'SELLER_DISPUTE_SUBMITTED'].includes(r.finalStatus)
  );

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">B2C Return, Refund &amp; Replacement Console</h1>
          <p className="text-sm text-slate-600 mt-1">
            Dedicated PLE B2C assessment (12h timer), return tracking, 32-hour Seller dispute review, and Section-18 configuration.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={handleRunTimers}
            className="px-3 py-2 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700"
          >
            Process 12h / 32h Timers Now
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

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id)}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${
              activeTab === t.id ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-10 text-center text-sm text-slate-500">Loading B2C return records...</div>
      ) : (
        <>
          {activeTab === 'ASSESSMENT' && (
            <div className="space-y-4">
              {assessmentQueue.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No pending 12-hour initial assessments.
                </div>
              ) : (
                assessmentQueue.map((req) => (
                  <div key={req._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900">
                        {req.requestId} — {req.productName} ({req.requestType})
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">
                        <FiClock className="w-3.5 h-3.5" />
                        12h Deadline: {new Date(req.pleAssessmentDeadline).toLocaleString()}
                      </span>
                    </div>
                    <div className="text-xs text-slate-600 flex flex-wrap gap-4">
                      <span>Order: <strong>{req.orderNumber}</strong></span>
                      <span>Customer: <strong>{req.customerId?.name || 'Customer'}</strong></span>
                      <span>Seller: <strong>{req.sellerId?.storeName || req.sellerId?.name || 'Seller'}</strong></span>
                      <span>Reason: <strong>{req.reason}</strong></span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs bg-slate-50 p-3 rounded-lg border border-slate-200">
                      <div>
                        <div className="font-semibold text-slate-800">Customer Evidence ({(req.evidence || []).filter((e) => e.uploaderRole === 'customer').length})</div>
                        {(req.evidence || []).filter((e) => e.uploaderRole === 'customer').map((ev) => (
                          <div key={ev.evidenceId} className="truncate text-indigo-600">{ev.label}: {ev.fileReference}</div>
                        ))}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-800">Vendor Pre-Dispatch ZIP</div>
                        {req.preDispatchEvidenceId ? (
                          <div className="text-emerald-700 font-medium">
                            {req.preDispatchEvidenceId.zipFileName} (v{req.preDispatchEvidenceId.version})
                          </div>
                        ) : (
                          <div className="text-slate-500">No pre-dispatch ZIP linked</div>
                        )}
                      </div>
                    </div>
                    <input
                      type="text"
                      value={reasonByReq[req.requestId] || ''}
                      onChange={(e) => setReasonByReq((p) => ({ ...p, [req.requestId]: e.target.value }))}
                      placeholder="Mandatory internal assessment reason..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleInitialVerdict(req, 'APPROVE')}
                        className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        <FiCheckCircle className="w-3.5 h-3.5" />
                        APPROVE
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInitialVerdict(req, 'REJECT')}
                        className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                      >
                        <FiXCircle className="w-3.5 h-3.5" />
                        REJECT
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'DISPUTES' && (
            <div className="space-y-4">
              {disputeQueue.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                  No Seller disputes pending internal determination.
                </div>
              ) : (
                disputeQueue.map((req) => (
                  <div key={req._id} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-bold text-slate-900">
                        {req.sellerDisputeId} — {req.requestId} ({req.productName})
                      </div>
                      <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-orange-100 text-orange-800">
                        {req.finalStatus}
                      </span>
                    </div>
                    <div className="text-xs text-slate-700">
                      <strong>Seller Dispute Reason:</strong> {req.sellerDisputeReason} — {req.sellerDisputeDescription}
                    </div>
                    <input
                      type="text"
                      value={reasonByReq[req.requestId] || ''}
                      onChange={(e) => setReasonByReq((p) => ({ ...p, [req.requestId]: e.target.value }))}
                      placeholder="Mandatory internal determination explanation..."
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleInternalDetermination(req, 'SELLER_RESPONSIBLE')}
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                      >
                        SELLER RESPONSIBLE (Initiate Refund)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInternalDetermination(req, 'CUSTOMER_RESPONSIBLE')}
                        className="px-4 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                      >
                        CUSTOMER RESPONSIBLE (Return Product + Shipping)
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {activeTab === 'ALL' && (
            <div className="space-y-3">
              {requests.map((req) => (
                <div key={req._id} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div>
                    <div className="font-bold text-slate-900">
                      {req.requestId} — {req.productName} ({req.requestType})
                    </div>
                    <div className="text-slate-600 mt-0.5">
                      Status: <strong>{req.finalStatus}</strong> • Dispute: <strong>{req.sellerDisputeStatus}</strong> • Refund: <strong>{req.refundStatus}</strong>
                    </div>
                  </div>
                  {['PLE_APPROVED', 'RETURN_IN_TRANSIT'].includes(req.finalStatus) && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={shipmentByReq[req.requestId] ?? req.returnShipmentId ?? ''}
                        onChange={(e) => setShipmentByReq((p) => ({ ...p, [req.requestId]: e.target.value }))}
                        placeholder="Return Shipment ID"
                        className="rounded border border-slate-300 px-2.5 py-1 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRecordShipmentOrReceipt(req, false)}
                        className="px-2.5 py-1 rounded bg-slate-800 text-white font-semibold"
                      >
                        Save Shipment
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRecordShipmentOrReceipt(req, true)}
                        className="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold"
                      >
                        Confirm Seller Receipt (32h)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {activeTab === 'POLICY' && (
            <form onSubmit={handleSavePolicy} className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 shadow-sm max-w-3xl">
              <div className="flex items-center gap-2 font-bold text-slate-900">
                <FiSettings className="w-5 h-5 text-indigo-600" />
                Section 18 — Business Configuration Settings
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(policy.applySevenDayWindowToReplacement)}
                  onChange={(e) => setPolicy((p) => ({ ...p, applySevenDayWindowToReplacement: e.target.checked }))}
                />
                Apply 7-calendar-day window to Replacement requests as well
              </label>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={Boolean(policy.pauseTwelveHourOnMissingEvidence)}
                  onChange={(e) => setPolicy((p) => ({ ...p, pauseTwelveHourOnMissingEvidence: e.target.checked }))}
                />
                Allow 12-hour assessment exception for missing/unusable evidence
              </label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Return Shipment Arrangement</label>
                  <select
                    value={policy.returnShipmentArrangement || 'PLE_PICKUP'}
                    onChange={(e) => setPolicy((p) => ({ ...p, returnShipmentArrangement: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="PLE_PICKUP">PLE Pickup</option>
                    <option value="SELLER_PICKUP">Seller Pickup</option>
                    <option value="CUSTOMER_SELF_SHIP">Customer Self-Ship</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Seller Receipt Confirmation Mode</label>
                  <select
                    value={policy.sellerReceiptConfirmationMode || 'EITHER'}
                    onChange={(e) => setPolicy((p) => ({ ...p, sellerReceiptConfirmationMode: e.target.value }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  >
                    <option value="EITHER">Manual or Courier Webhook</option>
                    <option value="MANUAL_SELLER_CONFIRM">Manual Seller Confirm</option>
                    <option value="COURIER_WEBHOOK">Courier Webhook Only</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Default Inbound Shipping Charge (₹)</label>
                  <input
                    type="number"
                    value={policy.defaultInboundShippingCharge ?? 150}
                    onChange={(e) => setPolicy((p) => ({ ...p, defaultInboundShippingCharge: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Default Outbound Shipping Charge (₹)</label>
                  <input
                    type="number"
                    value={policy.defaultOutboundShippingCharge ?? 150}
                    onChange={(e) => setPolicy((p) => ({ ...p, defaultOutboundShippingCharge: Number(e.target.value) }))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2"
                  />
                </div>
              </div>
              <button type="submit" className="px-5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-semibold hover:bg-indigo-700">
                Save Policy Configuration
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
};

export default AdminB2cReturnsDashboard;
