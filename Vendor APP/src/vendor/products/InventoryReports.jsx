import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { BarChart2, AlertCircle, Download } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { VendorShell } from '../layout/VendorShell';
import { Empty, money, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorInventoryReport } from '../../modules/Vendor/services/vendorService';

const EMPTY = { totalProducts: 0, totalStockValue: 0, totalUnitsSold: 0, lowStockItems: 0 };

/** Port of Vendor/pages/InventoryReports. */
export function VendorInventoryReports() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState(EMPTY);
  const [loading, setLoading] = useState(false);
  const [lowOnly, setLowOnly] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorInventoryReport({ lowStockOnly: lowOnly });
      const data = res?.data ?? res;
      setRows(Array.isArray(data?.rows) ? data.rows : []);
      setSummary({ ...EMPTY, ...(data?.summary || {}) });
    } catch {
      setRows([]);
      setSummary(EMPTY);
    } finally {
      setLoading(false);
    }
  }, [vendorId, lowOnly]);

  useEffect(() => { load(); }, [load]);

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <View className="flex-row items-center gap-2"><BarChart2 size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Inventory Reports</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">View inventory analysis and stock reports</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2.5">
        {[
          { l: 'Total Products', v: summary.totalProducts || rows.length },
          { l: 'Total Stock Value', v: money(summary.totalStockValue) },
          { l: 'Units Sold', v: summary.totalUnitsSold || 0 },
          { l: 'Low Stock Items', v: summary.lowStockItems || 0, warn: true },
        ].map((s) => (
          <View key={s.l} style={{ width: '48.5%' }} className={`rounded-xl p-3 border ${s.warn ? 'bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-900/40' : 'bg-white border-gray-200 dark:bg-[#1A1A1A] dark:border-white/5'}`}>
            <View className="flex-row items-center gap-1">
              {s.warn ? <AlertCircle size={12} color="#DC2626" /> : null}
              <Text className={`text-xs ${s.warn ? 'text-red-700' : 'text-gray-600 dark:text-gray-300'}`}>{s.l}</Text>
            </View>
            <Text className={`text-lg font-bold mt-1 ${s.warn ? 'text-red-700' : 'text-gray-900 dark:text-white'}`} numberOfLines={1}>{s.v}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row gap-2">
        <Pressable onPress={() => setLowOnly((v) => !v)} className={`flex-1 h-10 rounded-lg border items-center justify-center ${lowOnly ? 'bg-red-100 border-red-200' : 'bg-gray-100 border-gray-200 dark:bg-white/10 dark:border-white/10'}`}>
          <Text className={`text-sm font-semibold ${lowOnly ? 'text-red-700' : 'text-gray-700 dark:text-gray-200'}`}>{lowOnly ? 'Showing Low Stock Only' : 'Show Low Stock Only'}</Text>
        </Pressable>
        <Pressable
          onPress={() => shareCsv(rows, [
            { label: 'Product', accessor: (r) => r.name },
            { label: 'Current Stock', accessor: (r) => r.currentStock },
            { label: 'Price', accessor: (r) => money(r.price) },
            { label: 'Stock Value', accessor: (r) => money(r.stockValue) },
            { label: 'Units Sold', accessor: (r) => r.sold },
          ], 'vendor-inventory-report')}
          className="w-12 h-10 rounded-lg border border-gray-200 dark:border-white/10 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <VendorShell title="Inventory Reports" back scroll={false}>
      <FlatList
        data={rows}
        keyExtractor={(r, i) => String(r._id ?? r.id ?? `${r.name}-${i}`)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading inventory report...</Text> : <Empty title="No inventory rows" />}
        renderItem={({ item: r }) => (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 gap-1">
            <Text className="font-semibold text-sm text-gray-900 dark:text-white" numberOfLines={2}>{r.name}</Text>
            <View className="flex-row justify-between">
              <Text className="text-xs text-gray-500">Stock: <Text className={r.currentStock < 10 ? 'font-bold text-red-600' : 'font-semibold text-gray-800 dark:text-gray-100'}>{r.currentStock}</Text></Text>
              <Text className="text-xs text-gray-500">Price: <Text className="font-semibold text-gray-800 dark:text-gray-100">{money(r.price)}</Text></Text>
            </View>
            <View className="flex-row justify-between">
              <Text className="text-xs text-gray-500">Stock value: <Text className="font-semibold text-gray-800 dark:text-gray-100">{money(r.stockValue)}</Text></Text>
              <Text className="text-xs text-gray-500">Sold: <Text className="font-semibold text-gray-800 dark:text-gray-100">{r.sold}</Text></Text>
            </View>
          </View>
        )}
      />
    </VendorShell>
  );
}

export default VendorInventoryReports;
