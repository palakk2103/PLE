import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, ShoppingBag, Download } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, money, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getAllVendorOrders } from '../../modules/Vendor/services/vendorService';
import {
  vendorIdsOf, vendorItemOf, orderStatusOf, vendorSubtotalOf, orderTypeOf, ORDER_TYPE_BADGE, isPoRejected, paymentOf, STATUS_OPTIONS, TYPE_OPTIONS,
} from './orderHelpers';

/** Port of Vendor/pages/orders/AllOrders. The data table becomes a list of order cards. */
export function VendorAllOrders() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const ids = useMemo(() => vendorIdsOf(vendor), [vendor]);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [type, setType] = useState('all');

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const data = await getAllVendorOrders({ limit: 100 });
      setOrders(data?.orders ?? []);
    } catch { /* api.js shows the error */ } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let list = orders;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((o) => o.orderId?.toLowerCase().includes(q) || o._id?.toLowerCase().includes(q));
    }
    if (status !== 'all') list = list.filter((o) => String(orderStatusOf(o, ids)).toLowerCase() === status);
    if (type !== 'all') list = list.filter((o) => orderTypeOf(o) === type);
    return list;
  }, [orders, query, status, type, ids]);

  const exportCsv = () => shareCsv(filtered, [
    { label: 'Order ID', accessor: (r) => r.orderId ?? r._id },
    { label: 'Date', accessor: (r) => (r.createdAt ? new Date(r.createdAt).toLocaleDateString() : '—') },
    { label: 'Amount', accessor: (r) => money(vendorSubtotalOf(r, ids)) },
    { label: 'Status', accessor: (r) => orderStatusOf(r, ids) },
    { label: 'Payment Method', accessor: (r) => paymentOf(r).label },
    { label: 'Payment Status', accessor: (r) => paymentOf(r).status },
  ], 'vendor-orders');

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-start justify-between">
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-900 dark:text-white">All Orders</Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">View and manage all your orders</Text>
        </View>
        <Pressable onPress={() => navigate('/vendor/orders/bulk-orders')} className="flex-row items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600">
          <ShoppingBag size={14} color="#FFFFFF" />
          <Text className="text-xs font-bold text-white">+ Bulk Orders</Text>
        </Pressable>
      </View>
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by Order ID..." autoCapitalize="none" />
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={status} onChange={setStatus} options={STATUS_OPTIONS} title="Status" /></View>
        <View className="flex-1"><Select value={type} onChange={setType} options={TYPE_OPTIONS} title="Order type" /></View>
        <Pressable onPress={exportCsv} className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center" accessibilityLabel="Export">
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <VendorShell title="All Orders" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(o) => String(o._id ?? o.orderId)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading orders...</Text> : (
          <Empty title="No orders found" body={query || status !== 'all' ? 'Try adjusting your filters' : 'Orders containing your products will appear here'} />
        )}
        renderItem={({ item: o }) => {
          const st = orderStatusOf(o, ids);
          const vi = vendorItemOf(o, ids);
          const count = vi?.items?.length ?? o.items?.length ?? o.vendorItems?.length ?? 0;
          const badge = ORDER_TYPE_BADGE[orderTypeOf(o)] || ORDER_TYPE_BADGE.b2c;
          return (
            <Pressable onPress={() => navigate(`/vendor/orders/${o.orderId ?? o._id}`)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-2">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-bold text-sm text-gray-900 dark:text-white flex-1" numberOfLines={1}>{o.orderId ?? o._id}</Text>
                <Text className="font-bold text-sm text-gray-900 dark:text-white">{money(vendorSubtotalOf(o, ids))}</Text>
              </View>
              <View className="flex-row items-center gap-2 flex-wrap">
                <Text className="text-xs text-gray-500">{fmtDate(o.createdAt)} · {count} item(s)</Text>
                <Pill label={badge.label} tone={badge.tone} />
                {isPoRejected(o, st) ? <Pill label="PO Rejected" tone="orange" /> : null}
                <Pill label={st || 'N/A'} />
                <Pill label={`${paymentOf(o).label} · ${paymentOf(o).status}`} tone={paymentOf(o).isCod ? 'yellow' : 'blue'} />
              </View>
            </Pressable>
          );
        }}
      />
    </VendorShell>
  );
}

export default VendorAllOrders;
