import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import toast from 'react-hot-toast';
import { VendorShell } from '../layout/VendorShell';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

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
    return `Exceeded by ${h}h ${m}m`;
  }
  const h = Math.floor(diff / (1000 * 60 * 60));
  const m = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  const s = Math.floor((diff % (1000 * 60)) / 1000);
  return `${h}h ${m}m ${String(s).padStart(2, '0')}s remaining`;
};

const money = (v) => `₹${Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

export function VendorPayoutsDashboard() {
  const [summary, setSummary] = useState({});
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [nowMs, setNowMs] = useState(Date.now());

  const loadData = () => {
    setLoading(true);
    api
      .get('/vendor/payouts')
      .then((res) => {
        const data = res?.data?.data || res?.data || {};
        setSummary(data.summary || {});
        setPayouts(data.payouts || []);
      })
      .catch((err) => toast.error(err?.response?.data?.message || 'Failed to load payouts'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  // Live IST 72-hour countdown ticker (derived from DB deadline timestamp)
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(timer);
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
    <VendorShell title="Payouts & Settlements">
      <ScrollView className="flex-1 p-4 space-y-4">
        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-slate-900">Payout Overview (7-Day + 72h IST)</Text>
            <Pressable
              onPress={loadData}
              className="px-3 py-1 rounded-lg border border-slate-300 bg-slate-50"
            >
              <Text className="text-xs font-semibold text-slate-700">Refresh</Text>
            </Pressable>
          </View>
          <View className="flex-row flex-wrap gap-2">
            {cards.map((c) => (
              <View
                key={c.label}
                className="w-[48%] rounded-lg border border-slate-200 bg-slate-50 p-2.5"
              >
                <Text className="text-[10px] font-medium text-slate-500">{c.label}</Text>
                <Text className={`text-sm font-bold mt-0.5 ${c.color}`}>{money(c.value)}</Text>
              </View>
            ))}
          </View>
        </View>

        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <Text className="text-sm font-bold text-slate-900">
            Order Payout Records ({payouts.length})
          </Text>
          <Text className="text-xs text-slate-600 mb-3">
            Vendor Payout Policy · Delivery is day one. The return window ends on day seven in IST.
            PLE processes eligible balances within the next 72 hours. No request is needed.
            Paid means credit has been confirmed.
          </Text>
          {loading ? (
            <Spinner />
          ) : payouts.length === 0 ? (
            <Text className="text-xs text-slate-500">
              No delivered order payouts yet. Payouts appear automatically once orders are delivered.
            </Text>
          ) : (
            payouts.map((p) => {
              const isExpanded = expandedId === p._id;
              const remaining = Math.max(0, p.netPayableAmount - p.paidAmount);
              const isCountdownActive = remaining > 0 && nowMs > new Date(p.eligibilityExpiresAt).getTime()
                && !['ON_HOLD', 'PAID'].includes(p.status);
              const isOverdue =
                isCountdownActive &&
                p.payoutDeadlineAt &&
                new Date(p.payoutDeadlineAt).getTime() <= nowMs;

              return (
                <View key={p._id} className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                  <View className="flex-row justify-between items-center">
                    <Text className="text-xs font-bold text-slate-900">{p.payoutId}</Text>
                    <Text className="text-[10px] text-indigo-700 font-bold">
                      {STATUS_LABELS[p.status] || p.status}
                    </Text>
                  </View>
                  <Text className="text-[11px] text-slate-500">Order: {p.orderNumber}</Text>
                  <Text className="text-[11px] text-slate-600">
                    Delivered: {formatIst(p.deliveredAt)}
                  </Text>
                  <Text className="text-[11px] text-slate-600">
                    Eligibility Expires: {formatIst(p.eligibilityExpiresAt)}
                  </Text>
                  <Text className="text-[11px] text-slate-600">
                    72h Deadline: {formatIst(p.payoutDeadlineAt)}
                  </Text>
                  {isCountdownActive ? (
                    <Text
                      className={`text-xs font-bold ${isOverdue ? 'text-red-700' : 'text-indigo-700'}`}
                    >
                      {formatRemaining(p.payoutDeadlineAt, nowMs)}
                    </Text>
                  ) : null}
                  <Text className="text-xs text-slate-800 pt-1">
                    Gross: {money(p.grossAmount)} | Net Payable:{' '}
                    <Text className="font-bold text-emerald-700">{money(p.netPayableAmount)}</Text>
                  </Text>

                  <Text className="text-xs font-semibold text-indigo-700">Remaining payable: {money(remaining)}</Text>
                  <Pressable
                    onPress={() => setExpandedId(isExpanded ? null : p._id)}
                    className="self-start pt-1"
                  >
                    <Text className="text-xs font-semibold text-indigo-600">
                      {isExpanded ? 'Hide Breakdown' : 'Settlement Breakdown'}
                    </Text>
                  </Pressable>

                  {isExpanded ? (
                    <View className="mt-1 p-2.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <Text className="text-[11px] font-bold text-slate-800">
                        Breakdown (QMF Not Auto-Deducted)
                      </Text>
                      <Text className="text-[11px] text-slate-700">
                        Eligibility completed: {formatIst(p.eligibilityCompletedAt)}{'\n'}
                        Processing started: {formatIst(p.payoutProcessingStartedAt)}{'\n'}
                        Payment completed: {formatIst(p.paidAt)}{'\n'}
                        Stage: {p.reconciliationStatus?.replace(/_/g, ' ')}{'\n'}
                        Manual adjustment: {money(p.manualAdjustmentAmount)}{'\n'}
                        Gross Value: {money(p.grossAmount)}
                      </Text>
                      <Text className="text-[11px] text-slate-700">
                        Gateway Charges: -{money(p.gatewayCharges)}
                      </Text>
                      <Text className="text-[11px] text-slate-700">
                        Contractual Deductions: -{money(p.contractualDeductions)}
                      </Text>
                      <Text className="text-[11px] text-slate-700">
                        QMF Deducted: {money(p.qmfDeducted || 0)}
                      </Text>
                      {p.refundAdjustedAmount > 0 ? (
                        <Text className="text-[11px] text-red-700">
                          Refund Adjusted: -{money(p.refundAdjustedAmount)}
                        </Text>
                      ) : null}
                      {p.heldAmount > 0 ? (
                        <Text className="text-[11px] text-orange-700">
                          Held Amount: -{money(p.heldAmount)}
                        </Text>
                      ) : null}
                      <Text className="text-[11px] font-bold text-emerald-800">
                        Net Payable: {money(p.netPayableAmount)} (Paid: {money(p.paidAmount || 0)})
                      </Text>
                      {p.paymentProviderRef ? (
                        <Text className="text-[10px] text-slate-600">
                          Provider Ref: {p.paymentProviderRef}
                        </Text>
                      ) : null}
                      {p.bankSettlementRef ? (
                        <Text className="text-[10px] text-slate-600">
                          Bank UTR Ref: {p.bankSettlementRef}
                        </Text>
                      ) : null}
                      {p.items?.map((item, i) => (
                        <Text key={i} className="text-xs text-slate-700">
                          {item.productName} · Gross {money(item.grossAmount)} · Refund {money(item.refundedAmount)} · Held {money(item.disputedHoldAmount)}
                        </Text>
                      ))}
                      {p.auditTrail?.map((event, i) => (
                        <Text key={i} className="text-xs text-slate-600">
                          {formatIst(event.timestamp)} · {event.action.replace(/_/g, ' ')} {event.reason}
                          {event.details?.bankSettlementRef ? ' · ' + event.details.bankSettlementRef + ' ' + money(event.details.settledAmount) : ''}
                        </Text>
                      ))}
                      {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ') ? (
                        <Text className="text-[10px] font-semibold text-orange-800">
                          Hold Reason: {[p.activeHoldReason, p.returnHoldReason].filter(Boolean).join(' · ')}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </VendorShell>
  );
}

export default VendorPayoutsDashboard;
