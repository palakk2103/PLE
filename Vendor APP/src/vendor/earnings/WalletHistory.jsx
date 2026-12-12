import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { IndianRupee, Clock, CheckCircle, Download } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, money, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorEarnings } from '../../modules/Vendor/services/vendorService';

const TYPES = [{ value: 'all', label: 'All Transactions' }, { value: 'earning', label: 'Earnings Only' }, { value: 'settlement', label: 'Settlements Only' }];

/** Port of Vendor/pages/WalletHistory: earnings and settlements in one list. */
export function VendorWalletHistory() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(null);
  const [type, setType] = useState('all');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorEarnings();
      const data = res?.data ?? res;
      const commissions = Array.isArray(data?.commissions) ? data.commissions : [];
      const settlements = Array.isArray(data?.settlements) ? data.settlements : [];
      setRows([
        ...commissions.map((c) => ({
          id: c._id || c.id, type: 'earning', orderId: c.orderDisplayId || c.orderRef || c.orderId, amount: c.vendorEarnings,
          status: c.effectiveStatus || c.status, date: c.createdAt, description: `Earning from Order ${c.orderDisplayId || c.orderRef || c.orderId}`, paymentMethod: null,
        })),
        ...settlements.map((s) => ({
          id: s._id || s.id, type: 'settlement', orderId: null, amount: s.amount, status: s.status === 'failed' ? 'failed' : 'paid',
          date: s.createdAt, description: 'Settlement Payment', paymentMethod: s.paymentMethod,
        })),
      ].sort((a, b) => new Date(b.date) - new Date(a.date)));
      setSummary(data?.summary || null);
    } catch {
      setRows([]);
      setSummary(null);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let list = rows;
    if (type !== 'all') list = list.filter((t) => t.type === type);
    if (start) list = list.filter((t) => new Date(t.date) >= new Date(start));
    if (end) list = list.filter((t) => new Date(t.date) <= new Date(`${end}T23:59:59`));
    return list;
  }, [rows, type, start, end]);

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Wallet History</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">View your earnings and payment history</Text>
      </View>
      <View className="gap-2">
        {[
          { l: 'Total Earnings', v: summary?.totalEarnings, note: 'All time earnings', icon: IndianRupee, box: 'bg-purple-50 dark:bg-purple-950/30', c: '#7E22CE' },
          { l: 'Available Balance', v: summary?.paidEarnings, note: 'Paid and available', icon: CheckCircle, box: 'bg-green-50 dark:bg-green-950/30', c: '#16A34A' },
          { l: 'Pending Balance', v: summary?.pendingEarnings, note: 'Awaiting settlement', icon: Clock, box: 'bg-yellow-50 dark:bg-yellow-950/30', c: '#CA8A04' },
        ].map((s) => (
          <View key={s.l} className={`rounded-xl p-3.5 flex-row items-center justify-between ${s.box}`}>
            <View>
              <Text className="text-xs text-gray-600 dark:text-gray-300">{s.l}</Text>
              <Text className="text-lg font-bold text-gray-900 dark:text-white">{money(s.v || 0)}</Text>
              <Text className="text-[10px] text-gray-500">{s.note}</Text>
            </View>
            <s.icon size={22} color={s.c} />
          </View>
        ))}
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={type} onChange={setType} options={TYPES} title="Type" /></View>
        <Pressable
          onPress={() => shareCsv(filtered, [
            { label: 'Date', accessor: (r) => new Date(r.date).toLocaleDateString() },
            { label: 'Description', accessor: (r) => r.description },
            { label: 'Type', accessor: (r) => r.type },
            { label: 'Amount', accessor: (r) => money(r.amount) },
            { label: 'Status', accessor: (r) => r.status },
            { label: 'Payment Method', accessor: (r) => r.paymentMethod || 'N/A' },
          ], 'vendor-wallet-history')}
          className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><DateInput value={start} onChange={setStart} placeholder="Start date" clearable /></View>
        <View className="flex-1"><DateInput value={end} onChange={setEnd} placeholder="End date" clearable /></View>
      </View>
    </View>
  );

  return (
    <VendorShell title="Wallet History" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(t, i) => String(t.id ?? i)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading wallet history...</Text> : <Empty title="No transactions found" />}
        renderItem={({ item: t }) => (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="font-semibold text-sm text-gray-900 dark:text-white flex-1" numberOfLines={1}>{t.description}</Text>
              <Text className="font-bold text-sm text-gray-900 dark:text-white">{money(t.amount)}</Text>
            </View>
            <View className="flex-row items-center gap-2 flex-wrap">
              <Pill label={t.type === 'earning' ? 'Earning' : 'Settlement'} tone={t.type === 'earning' ? 'blue' : 'green'} />
              <Pill label={t.status || 'N/A'} tone={t.status === 'paid' ? 'green' : t.status === 'pending' ? 'yellow' : 'red'} />
              <Text className="text-[11px] text-gray-500">{fmtDate(t.date)}</Text>
              {t.paymentMethod ? <Text className="text-[11px] text-gray-500">{String(t.paymentMethod).replace('_', ' ')}</Text> : null}
            </View>
          </View>
        )}
      />
    </VendorShell>
  );
}

export default VendorWalletHistory;
