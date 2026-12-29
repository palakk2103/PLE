import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import {
    getAdminQarpsPolicy,
    updateAdminQarpsPolicy,
    getAdminQarpsDisputes,
    assignAdminQarpsPersonnel,
    issueAdminQarpsBindingNudge,
    accrueAdminQarpsBilling,
    closeAdminQarpsDispute,
    evaluateAdminQarpsDeadlines,
    recordAdminQarpsFinancialAdjustment,
} from '../../../../shared/services/qarpsService';

const PILL_BADGE = {
    pink: 'bg-pink-100 text-pink-800 border-pink-300',
    green: 'bg-emerald-100 text-emerald-800 border-emerald-300',
    grey: 'bg-slate-100 text-slate-700 border-slate-300',
};

export default function AdminQarpsDashboard() {
    const [loading, setLoading] = useState(true);
    const [policy, setPolicy] = useState(null);
    const [assessments, setAssessments] = useState([]);
    const [filterSlot, setFilterSlot] = useState('ALL');

    const loadAll = async () => {
        setLoading(true);
        try {
            const [pRes, dRes] = await Promise.all([
                getAdminQarpsPolicy(),
                getAdminQarpsDisputes(),
            ]);
            setPolicy(pRes?.data?.policy || null);
            setAssessments(dRes?.data?.assessments || []);
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to load QARPS dashboard.');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadAll();
    }, []);

    const handleAssignPersonnel = async (orderId, disputeId) => {
        const personnelName = window.prompt('Enter PLE Personnel Name:');
        if (!personnelName) return;
        const genderInput = window.prompt('Enter Gender for Colour Pill (FEMALE = Pink, MALE = Green):', 'FEMALE');
        const gender = String(genderInput || 'UNASSIGNED').toUpperCase();
        try {
            await assignAdminQarpsPersonnel(orderId, disputeId, { personnelName, gender });
            toast.success('Personnel assigned & colour pill updated.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to assign personnel.');
        }
    };

    const handleBindingNudge = async (orderId, disputeId) => {
        const resolution = window.prompt('Enter PLE Binding Nudge official direction:');
        if (!resolution) return;
        try {
            await issueAdminQarpsBindingNudge(orderId, disputeId, resolution);
            toast.success('PLE Binding Nudge issued.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to issue binding nudge.');
        }
    };

    const handleAccrueBilling = async (orderId, disputeId) => {
        try {
            await accrueAdminQarpsBilling(orderId, disputeId);
            toast.success('Dispute fee (Day 31+ ₹10/day) & Slow-Slot status updated.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to accrue billing.');
        }
    };

    const handlePleClose = async (orderId, disputeId, isPleDirected) => {
        const resolutionOutcome = window.prompt('Resolution outcome:', 'Closed by PLE Decision');
        if (!resolutionOutcome) return;
        try {
            await closeAdminQarpsDispute(orderId, disputeId, { resolutionOutcome, isPleDirected });
            toast.success(isPleDirected ? 'Dispute closed by PLE Binding Decision.' : 'Dispute closed.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to close dispute.');
        }
    };

    const handleEvaluateDeadlines = async (orderId) => {
        try {
            await evaluateAdminQarpsDeadlines(orderId);
            toast.success('2-day IST deadlines evaluated.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to evaluate deadlines.');
        }
    };

    const handleRecordAdjustment = async (orderId, requestId) => {
        const eligibleSalesReversedInr = Number(window.prompt('Eligible Sales Reversed for QMF (₹):', '0') || 0);
        const commissionReversedInr = Number(window.prompt('Commission Reversed (₹):', '0') || 0);
        const refundAmount = Number(window.prompt('Buyer Refund Amount (₹):', '0') || 0);
        try {
            await recordAdminQarpsFinancialAdjustment(orderId, requestId, {
                eligibleSalesReversedInr,
                commissionReversedInr,
                refundAmount,
            });
            toast.success('Separate QMF & Commission adjustment recorded.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to record adjustment.');
        }
    };

    const handleSavePolicy = async () => {
        try {
            await updateAdminQarpsPolicy(policy);
            toast.success('QARPS policy rules saved.');
            loadAll();
        } catch (err) {
            toast.error(err?.response?.data?.message || 'Failed to save QARPS policy.');
        }
    };

    return (
        <div className="p-6 max-w-7xl mx-auto space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900">QARPS B2B Return & Dispute Console</h1>
                    <p className="text-xs text-slate-600">
                        High-Speed (Days 1–30 fee-free) & Slow-Slot (Day 31+ ₹10/day Buyer & Seller), Colour Pills, PLE Binding Nudges & Return QMF Adjustments.
                    </p>
                </div>
                <div className="flex gap-2">
                    <select
                        value={filterSlot}
                        onChange={(e) => setFilterSlot(e.target.value)}
                        className="px-3 py-2 border rounded-lg text-xs bg-white"
                    >
                        <option value="ALL">All Slots</option>
                        <option value="HIGH_SPEED">High-Speed</option>
                        <option value="SLOW_SLOT">Slow-Slot (Day 31+)</option>
                    </select>
                    <button onClick={loadAll} className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold">
                        Refresh
                    </button>
                </div>
            </div>

            {policy && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                        <span className="font-bold text-sm text-slate-900">Active QARPS Rules (IST Calendar Days)</span>
                        <button onClick={handleSavePolicy} className="px-3 py-1.5 rounded bg-indigo-600 text-white font-semibold">
                            Save Policy
                        </button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="p-2.5 rounded bg-slate-50 border">Return Window: <strong>{policy.returnWindowDays}d (Day 1 = Delivery)</strong></div>
                        <div className="p-2.5 rounded bg-slate-50 border">Fee-Free Period: <strong>First {policy.freeDisputeDays ?? 30} days</strong></div>
                        <div className="p-2.5 rounded bg-slate-50 border">Daily Fee (Day 31+): <strong>₹{policy.dailyDisputeChargeInr}/day each</strong></div>
                        <div className="p-2.5 rounded bg-slate-50 border">2-Day Clocks: <strong>Seller Response & Post-Receipt Objection</strong></div>
                    </div>
                </div>
            )}

            {loading ? (
                <div className="py-12 text-center text-slate-500">Loading QARPS disputes & returns...</div>
            ) : assessments.length === 0 ? (
                <div className="rounded-xl border bg-white p-8 text-center text-slate-500 text-sm">
                    No active QARPS disputes or return requests yet.
                </div>
            ) : (
                <div className="space-y-4">
                    {assessments.map((a) => {
                        const visibleDisputes = (a.disputes || []).filter(
                            (d) => filterSlot === 'ALL' || d.prioritySlot === filterSlot
                        );
                        return (
                            <div key={a._id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-4 shadow-sm">
                                <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                                    <div>
                                        <span className="font-bold text-slate-900">Order {a.orderNumber}</span>
                                        <span className="text-xs text-slate-500 ml-2">
                                            Seller: {a.vendorStoreName} · Channel: {a.channelType} · Status: {a.status}
                                        </span>
                                    </div>
                                    <button
                                        onClick={() => handleEvaluateDeadlines(a.orderId)}
                                        className="px-3 py-1.5 rounded bg-amber-600 text-white text-xs font-semibold"
                                    >
                                        Evaluate 2-Day IST Deadlines
                                    </button>
                                </div>

                                {(a.returnRequests || []).map((req) => (
                                    <div key={req._id} className="rounded-lg border bg-slate-50 p-3 text-xs space-y-2">
                                        <div className="flex flex-wrap justify-between gap-2">
                                            <span>
                                                <strong>{req.requestNumber}</strong> ({req.requestType} · {req.scope}) · Reason: {req.reasonCategory}
                                            </span>
                                            <span className="font-semibold">{req.status} · Settlement: {req.settlementStatus}</span>
                                        </div>
                                        {req.qmfAdjustmentRecord?.adjustmentRef ? (
                                            <div className="text-emerald-700 font-medium">
                                                Adjustment {req.qmfAdjustmentRecord.adjustmentRef}: QMF Reversed ₹{req.qmfAdjustmentRecord.eligibleSalesReversedInr} · Commission Reversed ₹{req.qmfAdjustmentRecord.commissionReversedInr}
                                                {req.qmfAdjustmentRecord.isReplacementNoCharge && ' (Replacement: No Duplicate QMF/Commission)'}
                                            </div>
                                        ) : (
                                            <button
                                                onClick={() => handleRecordAdjustment(a.orderId, req._id)}
                                                className="px-3 py-1 rounded bg-slate-900 text-white font-semibold"
                                            >
                                                Record QMF & Commission Adjustment
                                            </button>
                                        )}
                                    </div>
                                ))}

                                {visibleDisputes.map((d) => {
                                    const pill = d.assignedPersonnel?.pillColor || 'grey';
                                    return (
                                        <div key={d._id} className="rounded-lg border p-4 space-y-2 text-xs bg-indigo-50/30">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <strong className="text-sm">{d.disputeNumber}</strong>
                                                    <span className="px-2 py-0.5 rounded bg-white border font-semibold">{d.prioritySlot}</span>
                                                    <span className={`px-2.5 py-0.5 rounded-full border font-semibold ${PILL_BADGE[pill] || PILL_BADGE.grey}`}>
                                                        {d.assignedPersonnel?.name || 'Unassigned'} ({pill})
                                                    </span>
                                                </div>
                                                <span className="font-bold">{d.status}</span>
                                            </div>
                                            <div className="text-slate-700">
                                                Chargeable Days (Day 31+): <strong>{d.billing?.chargeableDays || 0}</strong> ·
                                                Buyer Due: <strong>₹{d.billing?.buyerDueInr || 0} ({d.billing?.buyerPaymentStatus})</strong> ·
                                                Seller Due: <strong>₹{d.billing?.sellerDueInr || 0} ({d.billing?.sellerPaymentStatus})</strong>
                                            </div>
                                            {d.status !== 'CLOSED' && (
                                                <div className="flex flex-wrap gap-2 pt-1">
                                                    <button onClick={() => handleAssignPersonnel(a.orderId, d._id)} className="px-3 py-1 rounded bg-indigo-600 text-white font-semibold">
                                                        Assign Personnel (Pill)
                                                    </button>
                                                    <button onClick={() => handleBindingNudge(a.orderId, d._id)} className="px-3 py-1 rounded bg-amber-600 text-white font-semibold">
                                                        Issue PLE Binding Nudge
                                                    </button>
                                                    <button onClick={() => handleAccrueBilling(a.orderId, d._id)} className="px-3 py-1 rounded border border-slate-300 bg-white font-semibold">
                                                        Accrue Billing / Slot
                                                    </button>
                                                    <button onClick={() => handlePleClose(a.orderId, d._id, true)} className="px-3 py-1 rounded bg-rose-600 text-white font-semibold">
                                                        PLE Binding Close
                                                    </button>
                                                    <button onClick={() => handlePleClose(a.orderId, d._id, false)} className="px-3 py-1 rounded bg-emerald-600 text-white font-semibold">
                                                        Voluntary Close
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
