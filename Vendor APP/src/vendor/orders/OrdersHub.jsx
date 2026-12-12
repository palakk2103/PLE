import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { ShoppingBag, Clock, CheckCircle, Package, Truck, XCircle, List, MapPin } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getAllVendorOrders } from '../../modules/Vendor/services/vendorService';

const STATS = [
  { key: 'total', title: 'Total Orders', icon: ShoppingBag, box: 'bg-blue-50 dark:bg-blue-950/30', iconBox: 'bg-blue-600' },
  { key: 'pending', title: 'Pending', icon: Clock, box: 'bg-yellow-50 dark:bg-yellow-950/30', iconBox: 'bg-amber-500' },
  { key: 'processing', title: 'Processing', icon: Package, box: 'bg-indigo-50 dark:bg-indigo-950/30', iconBox: 'bg-indigo-600' },
  { key: 'shipped', title: 'Shipped', icon: Truck, box: 'bg-cyan-50 dark:bg-cyan-950/30', iconBox: 'bg-cyan-600' },
  { key: 'delivered', title: 'Delivered', icon: CheckCircle, box: 'bg-green-50 dark:bg-green-950/30', iconBox: 'bg-green-600' },
  { key: 'cancelled', title: 'Cancelled', icon: XCircle, box: 'bg-red-50 dark:bg-red-950/30', iconBox: 'bg-red-600' },
];

const OPTIONS = [
  { path: '/vendor/orders/all-orders', label: 'All Orders', description: 'View and manage your orders', icon: List, box: 'bg-blue-50 dark:bg-blue-950/30', iconBox: 'bg-blue-600' },
  { path: '/vendor/orders/bulk-orders', label: 'Bulk Orders', description: 'Create & upload orders in bulk', icon: ShoppingBag, box: 'bg-emerald-50 dark:bg-emerald-950/30', iconBox: 'bg-emerald-600' },
  { path: '/vendor/orders/order-tracking', label: 'Order Tracking', description: 'Track order status', icon: MapPin, box: 'bg-purple-50 dark:bg-purple-950/30', iconBox: 'bg-purple-600' },
];

/** Port of Vendor/pages/Orders: order counts by status and the three order tools. */
export function VendorOrders() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const data = await getAllVendorOrders({ limit: 100 });
      setOrders(data?.orders ?? []);
    } catch {
      /* api.js shows the error */
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const stats = useMemo(() => {
    const s = { pending: 0, processing: 0, shipped: 0, delivered: 0, cancelled: 0, total: orders.length };
    orders.forEach((o) => {
      const vi = o.vendorItems?.find((v) => String(v.vendorId) === String(vendorId));
      const st = String(vi?.status ?? o.status ?? '').toLowerCase();
      if (st === 'canceled') s.cancelled += 1;
      else if (s[st] !== undefined && st !== 'total') s[st] += 1;
    });
    return s;
  }, [orders, vendorId]);

  return (
    <VendorShell title="Orders" refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <Text className="text-2xl font-bold text-gray-900 dark:text-white">Orders</Text>
        <Text className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage and track your orders</Text>
      </View>

      <View className="flex-row flex-wrap justify-between gap-y-2.5">
        {STATS.map((s) => (
          <View key={s.key} style={{ width: '32%' }} className={`rounded-xl p-3 ${s.box}`}>
            <View className={`w-8 h-8 rounded-lg items-center justify-center mb-2 ${s.iconBox}`}><s.icon size={16} color="#FFFFFF" /></View>
            <Text className="text-[11px] text-gray-600 dark:text-gray-400" numberOfLines={1}>{s.title}</Text>
            <Text className="text-lg font-bold text-gray-900 dark:text-white">{loading && !orders.length ? '—' : stats[s.key]}</Text>
          </View>
        ))}
      </View>

      <View className="gap-3">
        {OPTIONS.map((o) => (
          <Pressable key={o.path} onPress={() => navigate(o.path)} className={`flex-row items-center gap-3 p-4 rounded-2xl border border-gray-100 dark:border-white/5 ${o.box}`}>
            <View className={`w-12 h-12 rounded-xl items-center justify-center ${o.iconBox}`}><o.icon size={22} color="#FFFFFF" /></View>
            <View className="flex-1">
              <Text className="text-[15px] font-bold text-gray-900 dark:text-white">{o.label}</Text>
              <Text className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">{o.description}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </VendorShell>
  );
}

export default VendorOrders;
