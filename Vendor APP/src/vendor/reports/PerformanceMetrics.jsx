import { useCallback, useEffect, useState } from 'react';
import { RefreshControl, View } from 'react-native';
import { TrendingUp, IndianRupee, ShoppingBag, Users, Package } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';
import { Card, money } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorPerformanceMetrics } from '../../modules/Vendor/services/vendorService';

const EMPTY = { totalRevenue: 0, totalOrders: 0, totalProducts: 0, avgOrderValue: 0, conversionRate: 0, customerCount: 0 };

/** Port of Vendor/pages/PerformanceMetrics. */
export function VendorPerformanceMetrics() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [m, setM] = useState(EMPTY);
  const [earnings, setEarnings] = useState(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorPerformanceMetrics();
      const data = res?.data ?? res;
      setM({ ...EMPTY, ...(data?.metrics || {}) });
      setEarnings(data?.earnings || null);
    } catch {
      setM(EMPTY);
      setEarnings(null);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const cards = [
    { l: 'Net Earnings (after commission)', v: money(m.totalRevenue), icon: IndianRupee, box: 'bg-green-50 dark:bg-green-950/30', c: '#16A34A' },
    { l: 'Total Orders', v: m.totalOrders, icon: ShoppingBag, box: 'bg-blue-50 dark:bg-blue-950/30', c: '#2563EB' },
    { l: 'Total Products', v: m.totalProducts, icon: Package, box: 'bg-purple-50 dark:bg-purple-950/30', c: '#7E22CE' },
    { l: 'Avg. Earnings per Order', v: money(m.avgOrderValue), icon: TrendingUp, box: 'bg-indigo-50 dark:bg-indigo-950/30', c: '#4F46E5' },
    { l: 'Total Customers', v: m.customerCount, icon: Users, box: 'bg-orange-50 dark:bg-orange-950/30', c: '#EA580C' },
    { l: 'Delivery Completion Rate', v: `${Number(m.conversionRate || 0).toFixed(1)}%`, icon: TrendingUp, box: 'bg-teal-50 dark:bg-teal-950/30', c: '#0D9488' },
  ];

  return (
    <VendorShell title="Performance Metrics" back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <View className="flex-row items-center gap-2"><TrendingUp size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Performance Metrics</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Advanced analytics and performance tracking</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2.5" style={{ opacity: loading ? 0.6 : 1 }}>
        {cards.map((c) => (
          <View key={c.l} style={{ width: '48.5%' }} className={`rounded-xl p-3.5 ${c.box}`}>
            <View className="flex-row justify-between items-start"><Text className="text-[11px] text-gray-600 dark:text-gray-300 flex-1">{c.l}</Text><c.icon size={15} color={c.c} /></View>
            <Text className="text-lg font-bold text-gray-900 dark:text-white mt-1" numberOfLines={1}>{c.v}</Text>
          </View>
        ))}
      </View>
      <Card title="Revenue Breakdown">
        {[['Total Earnings', earnings?.totalEarnings], ['Pending Earnings', earnings?.pendingEarnings], ['Paid Earnings', earnings?.paidEarnings]].map(([l, v]) => (
          <View key={l} className="flex-row justify-between py-2 border-b border-gray-100 dark:border-white/5">
            <Text className="text-sm text-gray-600 dark:text-gray-300">{l}</Text>
            <Text className="text-sm font-bold text-gray-900 dark:text-white">{money(v || 0)}</Text>
          </View>
        ))}
      </Card>
    </VendorShell>
  );
}

export default VendorPerformanceMetrics;
