import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, Package, Truck, CheckCircle, Clock, X } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, money, fmtDate } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getAllVendorOrders } from '../../modules/Vendor/services/vendorService';

const STATUS_STYLE = {
  pending: { icon: Clock, box: 'bg-yellow-100', color: '#854D0E' },
  processing: { icon: Package, box: 'bg-indigo-100', color: '#3730A3' },
  shipped: { icon: Truck, box: 'bg-cyan-100', color: '#155E75' },
  delivered: { icon: CheckCircle, box: 'bg-green-100', color: '#166534' },
  cancelled: { icon: X, box: 'bg-red-100', color: '#991B1B' },
  canceled: { icon: X, box: 'bg-red-100', color: '#991B1B' },
};

/** Port of Vendor/pages/orders/OrderTracking. */
export function VendorOrderTracking() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const data = await getAllVendorOrders({ limit: 100 });
      setOrders(data?.orders ?? []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    if (!query) return orders;
    const q = query.toLowerCase();
    return orders.filter((o) => String(o.orderId ?? o._id ?? '').toLowerCase().includes(q) || String(o.trackingNumber ?? '').toLowerCase().includes(q));
  }, [orders, query]);

  const vendorData = (o) => {
    const vi = o.vendorItems?.find((v) => String(v.vendorId) === String(vendorId));
    if (vi) return { count: vi.items?.length || 0, subtotal: vi.subtotal || 0, status: vi.status };
    const mine = o.items?.filter((it) => String(it.vendorId) === String(vendorId)) || [];
    return { count: mine.length, subtotal: mine.reduce((s, it) => s + (it.price || 0) * (it.quantity || 0), 0), status: o.status };
  };

  return (
    <VendorShell title="Order Tracking" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(o) => String(o.orderId ?? o._id)}
        contentContainerClassName="p-4 pb-10"
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListHeaderComponent={(
          <View className="gap-3 pb-3">
            <View>
              <Text className="text-xl font-bold text-gray-900 dark:text-white">Order Tracking</Text>
              <Text className="text-xs text-gray-500 dark:text-gray-400">Track the status of your orders</Text>
            </View>
            <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by Order ID or Tracking Number..." autoCapitalize="none" />
          </View>
        )}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading orders...</Text> : (
          <Empty title="No orders found" body={query ? 'Try a different search term' : 'Orders containing your products will appear here'} />
        )}
        renderItem={({ item: o }) => {
          const d = vendorData(o);
          const id = o.orderId ?? o._id;
          const st = String(d.status || '').toLowerCase();
          const s = STATUS_STYLE[st] || { icon: Clock, box: 'bg-gray-100', color: '#374151' };
          return (
            <Pressable onPress={() => navigate(`/vendor/orders/${id}`)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-2.5">
              <View className="flex-row items-center gap-3">
                <View className={`p-2 rounded-lg ${s.box}`}><s.icon size={18} color={s.color} /></View>
                <View className="flex-1 min-w-0">
                  <Text className="font-bold text-sm text-gray-900 dark:text-white" numberOfLines={1}>{id}</Text>
                  <Text className="text-xs text-gray-500">{fmtDate(o.createdAt ?? o.date)}</Text>
                </View>
                <Pill label={d.status || 'N/A'} />
              </View>
              <View className="flex-row gap-4 flex-wrap">
                <Text className="text-xs text-gray-500">Items: <Text className="font-semibold text-gray-800 dark:text-gray-200">{d.count}</Text></Text>
                <Text className="text-xs text-gray-500">Amount: <Text className="font-semibold text-gray-800 dark:text-gray-200">{money(d.subtotal)}</Text></Text>
                {o.trackingNumber ? <Text className="text-xs text-gray-500">Tracking: <Text className="font-semibold text-gray-800 dark:text-gray-200">{o.trackingNumber}</Text></Text> : null}
              </View>
            </Pressable>
          );
        }}
      />
    </VendorShell>
  );
}

export default VendorOrderTracking;
