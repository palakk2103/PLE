import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import toast from 'react-hot-toast';
import { VendorShell } from '../layout/VendorShell';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

export function VendorPayoutsDashboard() {
  const [summary, setSummary] = useState({});
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/vendor/payouts')
      .then((res) => {
        const data = res?.data?.data || res?.data || {};
        setSummary(data.summary || {});
        setPayouts(data.payouts || []);
      })
      .catch((err) => toast.error(err?.response?.data?.message || 'Failed to load payouts'))
      .finally(() => setLoading(false));
  }, []);

  return (
    <VendorShell title="Payouts & Settlements">
      <ScrollView className="flex-1 p-4 space-y-4">
        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-2">
          <Text className="text-sm font-bold text-slate-900">Payout Overview (7-Day + 72h IST)</Text>
          <Text className="text-xs text-slate-700">Total Sales: ₹{summary.totalSales || 0}</Text>
          <Text className="text-xs text-blue-700">Pending Eligibility: ₹{summary.pendingEligibility || 0}</Text>
          <Text className="text-xs text-amber-700">Awaiting Payout: ₹{summary.awaitingPayout || 0}</Text>
          <Text className="text-xs text-purple-700">Payout Processing: ₹{summary.payoutProcessing || 0}</Text>
          <Text className="text-xs text-emerald-700">Paid: ₹{summary.paid || 0}</Text>
          <Text className="text-xs text-orange-700">On Hold: ₹{summary.onHold || 0}</Text>
          <Text className="text-xs font-bold text-emerald-900">Total Paid: ₹{summary.totalPaid || 0}</Text>
        </View>

        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <Text className="text-sm font-bold text-slate-900">Order Payouts</Text>
          {loading ? (
            <Spinner />
          ) : payouts.length === 0 ? (
            <Text className="text-xs text-slate-500">No delivered order payouts yet.</Text>
          ) : (
            payouts.map((p) => (
              <View key={p._id} className="border border-slate-200 rounded-lg p-3 space-y-1">
                <Text className="text-xs font-bold text-slate-900">
                  {p.payoutId} — Order {p.orderNumber}
                </Text>
                <Text className="text-xs text-indigo-700 font-semibold">{p.status}</Text>
                <Text className="text-xs text-slate-600">
                  Gross: ₹{p.grossAmount} | Net Payable: ₹{p.netPayableAmount}
                </Text>
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </VendorShell>
  );
}

export default VendorPayoutsDashboard;
