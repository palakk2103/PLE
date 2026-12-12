import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, AlertTriangle, Pencil, Package, Plus, Minus, TrendingDown, Download } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Thumb, Empty, money, humanize, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';

const FILTERS = [{ value: 'all', label: 'All Stock' }, { value: 'in_stock', label: 'In Stock' }, { value: 'low_stock', label: 'Low Stock' }, { value: 'out_of_stock', label: 'Out of Stock' }];
const stockTone = (s) => (s === 'in_stock' ? 'green' : s === 'low_stock' ? 'yellow' : 'red');

/** The web's StockUpdateModal: set a quantity, or add / subtract from the current one. */
function StockSheet({ product, threshold, onClose, onUpdate }) {
  const [qty, setQty] = useState(0);
  const [adjust, setAdjust] = useState('');
  const [mode, setMode] = useState('set');

  useEffect(() => {
    if (product) { setQty(product.stockQuantity || 0); setAdjust(''); setMode('set'); }
  }, [product]);

  if (!product) return null;
  const current = product.stockQuantity || 0;
  const n = Math.max(0, parseInt(adjust, 10) || 0);
  const next = mode === 'set' ? qty : mode === 'add' ? current + n : Math.max(0, current - n);
  const limit = Number(product.lowStockThreshold ?? threshold ?? 10);
  const status = next === 0 ? 'out_of_stock' : next <= limit ? 'low_stock' : 'in_stock';

  return (
    <BottomSheet open onClose={onClose} title="Update Stock" footer={(
      <View className="flex-row gap-2">
        <Pressable onPress={onClose} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
        <Pressable onPress={() => (next < 0 ? toast.error('Stock quantity cannot be negative') : onUpdate(next))} className="flex-[2] h-12 rounded-xl bg-[#AE020B] items-center justify-center"><Text className="font-bold text-white">Update Stock</Text></Pressable>
      </View>
    )}>
      <View className="gap-4 pb-2">
        <View className="flex-row items-center gap-3 p-3 rounded-xl bg-gray-50 dark:bg-white/5">
          <Thumb src={product.image || product.images?.[0]} size={52} />
          <View className="flex-1">
            <Text className="font-semibold text-sm text-gray-900 dark:text-white" numberOfLines={2}>{product.name}</Text>
            <Text className="text-xs text-gray-500">Current stock: <Text className="font-bold">{current.toLocaleString()}</Text></Text>
          </View>
        </View>
        <View className="flex-row gap-2">
          {[{ v: 'set', l: 'Set Quantity' }, { v: 'add', l: 'Add Stock' }, { v: 'subtract', l: 'Remove Stock' }].map((m) => (
            <Pressable key={m.v} onPress={() => setMode(m.v)} className={`flex-1 h-10 rounded-lg border items-center justify-center ${mode === m.v ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-300 dark:border-white/20'}`}>
              <Text className={`text-xs font-semibold ${mode === m.v ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{m.l}</Text>
            </Pressable>
          ))}
        </View>
        {mode === 'set' ? (
          <View className="gap-2">
            <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">Stock Quantity</Text>
            <View className="flex-row items-center gap-2">
              <Pressable onPress={() => setQty((q) => Math.max(0, q - 10))} className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Minus size={16} color="#374151" /></Pressable>
              <View className="flex-1"><TextField value={String(qty)} onChangeText={(v) => setQty(Math.max(0, parseInt(v, 10) || 0))} keyboardType="number-pad" /></View>
              <Pressable onPress={() => setQty((q) => q + 10)} className="w-12 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Plus size={16} color="#374151" /></Pressable>
            </View>
            <View className="flex-row gap-2">
              {[-100, -50, 50, 100].map((d) => (
                <Pressable key={d} onPress={() => setQty((q) => Math.max(0, q + d))} className="flex-1 h-8 rounded-lg border border-gray-200 dark:border-white/10 items-center justify-center">
                  <Text className="text-xs text-gray-700 dark:text-gray-200">{d > 0 ? `+${d}` : d}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : (
          <View className="gap-2">
            <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">{mode === 'add' ? 'Quantity to add' : 'Quantity to remove'}</Text>
            <TextField value={adjust} onChangeText={setAdjust} keyboardType="number-pad" placeholder="0" />
          </View>
        )}
        <View className="flex-row items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-white/5">
          <Text className="text-xs text-gray-600 dark:text-gray-300">New stock: <Text className="font-bold text-gray-900 dark:text-white">{next.toLocaleString()}</Text></Text>
          <Pill label={humanize(status)} tone={stockTone(status)} />
        </View>
      </View>
    </BottomSheet>
  );
}

/** Port of Vendor/pages/StockManagement. */
export function VendorStockManagement() {
  const { vendor } = useVendorAuthStore();
  const { products, isLoading, fetchProducts, patchStock } = useVendorProductStore();
  const vendorId = vendor?.id || vendor?._id;
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [threshold, setThreshold] = useState('10');
  const [editing, setEditing] = useState(null);

  const load = () => fetchProducts({ fetchAll: true, limit: 200 });
  useEffect(() => { if (vendorId) load(); }, [vendorId]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    let list = products;
    if (query) list = list.filter((p) => String(p.name || '').toLowerCase().includes(query.toLowerCase()));
    if (filter !== 'all') list = list.filter((p) => String(p.stock || '') === filter);
    return list;
  }, [products, query, filter]);

  const stats = useMemo(() => ({
    total: products.length,
    inStock: products.filter((p) => p.stock === 'in_stock').length,
    low: products.filter((p) => p.stock === 'low_stock').length,
    out: products.filter((p) => p.stock === 'out_of_stock').length,
  }), [products]);

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Stock Management</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage your product inventory and stock levels</Text>
      </View>
      <View className="flex-row flex-wrap justify-between gap-y-2.5">
        {[
          { l: 'Total Products', v: stats.total, icon: Package, box: 'bg-blue-50 dark:bg-blue-950/30', c: '#2563EB' },
          { l: 'In Stock', v: stats.inStock, icon: Package, box: 'bg-green-50 dark:bg-green-950/30', c: '#16A34A' },
          { l: 'Low Stock', v: stats.low, icon: AlertTriangle, box: 'bg-yellow-50 dark:bg-yellow-950/30', c: '#CA8A04' },
          { l: 'Out of Stock', v: stats.out, icon: TrendingDown, box: 'bg-red-50 dark:bg-red-950/30', c: '#DC2626' },
        ].map((s) => (
          <View key={s.l} style={{ width: '48.5%' }} className={`rounded-xl p-3 ${s.box}`}>
            <View className="flex-row justify-between items-center"><Text className="text-xs text-gray-600 dark:text-gray-300">{s.l}</Text><s.icon size={15} color={s.c} /></View>
            <Text className="text-xl font-bold text-gray-900 dark:text-white mt-1">{s.v}</Text>
          </View>
        ))}
      </View>
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search products..." />
      <View className="flex-row gap-2 items-center">
        <View className="flex-1"><Select value={filter} onChange={setFilter} options={FILTERS} title="Stock" /></View>
        <View style={{ width: 92 }}><TextField value={threshold} onChangeText={setThreshold} keyboardType="number-pad" placeholder="10" /></View>
        <Pressable
          onPress={() => shareCsv(filtered, [
            { label: 'ID', accessor: (r) => String(r._id ?? r.id ?? '') },
            { label: 'Name', accessor: (r) => r.name },
            { label: 'Price', accessor: (r) => money(r.price) },
            { label: 'Stock', accessor: (r) => r.stockQuantity || 0 },
            { label: 'Status', accessor: (r) => r.stock || 'N/A' },
          ], 'vendor-stock')}
          className="w-12 h-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
      <Text className="text-[11px] text-gray-400">Low-stock threshold (used when a product has none of its own): {parseInt(threshold, 10) || 10}</Text>
    </View>
  );

  return (
    <VendorShell title="Stock Management" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(p) => String(p._id ?? p.id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={isLoading ? <Text className="text-center text-gray-400 text-xs py-10">Loading products...</Text> : <Empty title="No products found" />}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => setEditing(p)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 flex-row items-center gap-3">
            <Thumb src={p.image || p.images?.[0]} size={48} />
            <View className="flex-1 min-w-0">
              <Text className="font-semibold text-sm text-gray-900 dark:text-white" numberOfLines={1}>{p.name}</Text>
              <Text className="text-xs text-gray-500">{money(p.price)} · #{String(p._id ?? p.id ?? '').slice(-8).toUpperCase()}</Text>
              <View className="flex-row items-center gap-2 mt-1">
                <Text className="text-xs font-bold text-gray-800 dark:text-gray-100">{Number(p.stockQuantity || 0).toLocaleString()} in stock</Text>
                <Pill label={p.stock ? humanize(p.stock) : 'N/A'} tone={stockTone(p.stock)} />
              </View>
            </View>
            <Pencil size={16} color="#2563EB" />
          </Pressable>
        )}
      />
      <StockSheet
        product={editing}
        threshold={parseInt(threshold, 10) || 10}
        onClose={() => setEditing(null)}
        onUpdate={async (q) => { const ok = await patchStock(editing._id ?? editing.id, q); if (ok) setEditing(null); }}
      />
    </VendorShell>
  );
}

export default VendorStockManagement;
