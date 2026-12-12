import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { FileText, TrendingUp, Calendar, Users, Repeat, IndianRupee, Download } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import { VendorShell } from '../layout/VendorShell';
import { Chips, Card, Pill, Empty, money, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';
import { getVendorOrders } from '../../modules/Vendor/services/vendorService';

const TABS = [{ value: 'sales', label: 'Sales Report' }, { value: 'products', label: 'Product Performance' }, { value: 'customers', label: 'Customer Insights' }];
const PERIODS = [{ value: 'all', label: 'All Time' }, { value: 'today', label: 'Today' }, { value: 'week', label: 'Last 7 Days' }, { value: 'month', label: 'Last 30 Days' }, { value: 'year', label: 'Last Year' }];
const SORTS = [{ value: 'revenue', label: 'Revenue' }, { value: 'quantity', label: 'Quantity Sold' }, { value: 'orders', label: 'Number of Orders' }, { value: 'rating', label: 'Rating' }];

const mineOf = (order, vendorId) => order.vendorItems?.find((vi) => String(vi.vendorId) === String(vendorId));
const amountOf = (order, vendorId) => { const vi = mineOf(order, vendorId); return vi?.subtotal || vi?.vendorEarnings || 0; };

function Stat({ label, value, sub, icon: Icon, color }) {
  return (
    <View className="flex-1 rounded-xl p-3 bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5">
      <View className="flex-row justify-between items-center"><Text className="text-[10px] text-gray-500 flex-1" numberOfLines={1}>{label}</Text>{Icon ? <Icon size={13} color={color} /> : null}</View>
      <Text className="text-sm font-bold text-gray-900 dark:text-white mt-1" numberOfLines={1}>{value}</Text>
      {sub ? <Text className="text-[10px] text-gray-400">{sub}</Text> : null}
    </View>
  );
}

function ExportBtn({ onPress }) {
  return (
    <Pressable onPress={onPress} className="w-12 h-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center" accessibilityLabel="Export">
      <Download size={16} color="#374151" />
    </Pressable>
  );
}

function SalesReport({ orders, vendorId }) {
  const [period, setPeriod] = useState('all');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');

  const filtered = useMemo(() => {
    let list = orders;
    if (period !== 'all') {
      const from = new Date();
      if (period === 'today') from.setHours(0, 0, 0, 0);
      if (period === 'week') from.setDate(from.getDate() - 7);
      if (period === 'month') from.setMonth(from.getMonth() - 1);
      if (period === 'year') from.setFullYear(from.getFullYear() - 1);
      list = list.filter((o) => new Date(o.createdAt ?? o.date) >= from);
    }
    if (start || end) {
      list = list.filter((o) => {
        const d = new Date(o.createdAt ?? o.date);
        return (!start || d >= new Date(start)) && (!end || d <= new Date(`${end}T23:59:59`));
      });
    }
    return list;
  }, [orders, period, start, end]);

  const total = filtered.reduce((s, o) => s + amountOf(o, vendorId), 0);
  const top = useMemo(() => {
    const map = {};
    filtered.forEach((o) => {
      const vi = mineOf(o, vendorId);
      (vi?.items || []).forEach((it) => {
        const k = it.id || it.productId || it.name;
        if (!map[k]) map[k] = { name: it.name, quantity: 0, revenue: 0 };
        map[k].quantity += it.quantity || 1;
        map[k].revenue += (it.price || 0) * (it.quantity || 1);
      });
    });
    return Object.values(map).sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [filtered, vendorId]);

  return (
    <View className="gap-3">
      <View className="flex-row gap-2">
        <Stat label="Total Sales" value={money(total)} icon={TrendingUp} color="#16A34A" />
        <Stat label="Total Orders" value={filtered.length} icon={Calendar} color="#2563EB" />
        <Stat label="Avg Order Value" value={money(filtered.length ? total / filtered.length : 0)} icon={TrendingUp} color="#7E22CE" />
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={period} onChange={setPeriod} options={PERIODS} title="Period" /></View>
        <ExportBtn onPress={() => shareCsv(filtered, [
          { label: 'Order ID', accessor: (r) => r.orderId ?? r._id },
          { label: 'Date', accessor: (r) => new Date(r.createdAt ?? r.date).toLocaleDateString() },
          { label: 'Amount', accessor: (r) => money(amountOf(r, vendorId)) },
          { label: 'Status', accessor: (r) => r.status },
        ], 'vendor-sales-report')} />
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><DateInput value={start} onChange={setStart} placeholder="Start date" clearable /></View>
        <View className="flex-1"><DateInput value={end} onChange={setEnd} placeholder="End date" clearable /></View>
      </View>
      {top.length ? (
        <Card title="Top Selling Products">
          <View className="gap-2">
            {top.map((p, i) => (
              <View key={`${p.name}-${i}`} className="flex-row justify-between">
                <View className="flex-1"><Text className="text-sm text-gray-800 dark:text-gray-100" numberOfLines={1}>{p.name}</Text><Text className="text-[11px] text-gray-500">Quantity: {p.quantity}</Text></View>
                <Text className="text-sm font-bold text-gray-900 dark:text-white">{money(p.revenue)}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
      {filtered.length ? filtered.map((o) => (
        <View key={o._id ?? o.orderId} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 flex-row items-center justify-between">
          <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{o.orderId ?? o._id}</Text><Text className="text-[11px] text-gray-500">{fmtDate(o.createdAt ?? o.date)}</Text></View>
          <View className="items-end gap-1"><Text className="text-sm font-bold text-gray-900 dark:text-white">{money(amountOf(o, vendorId))}</Text><Pill label={o.status} /></View>
        </View>
      )) : <Empty title="No orders found for the selected period" />}
    </View>
  );
}

function ProductPerformance({ orders, vendorId }) {
  const { products, fetchProducts } = useVendorProductStore();
  const [sort, setSort] = useState('revenue');
  useEffect(() => { if (!products.length) fetchProducts({ fetchAll: true, limit: 200 }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo(() => {
    const map = {};
    products.forEach((p) => {
      const id = p.id || p._id;
      map[id] = { id, name: p.name, stockQuantity: p.stockQuantity || 0, orders: 0, quantitySold: 0, revenue: 0, rating: p.rating || 0, reviewCount: p.reviewCount || 0 };
    });
    orders.forEach((o) => {
      const vi = mineOf(o, vendorId);
      (vi?.items || []).forEach((it) => {
        const k = it.id || it._id || it.productId;
        if (map[k]) { map[k].orders += 1; map[k].quantitySold += it.quantity || 1; map[k].revenue += (it.price || 0) * (it.quantity || 1); }
      });
    });
    return Object.values(map).sort((a, b) => (sort === 'revenue' ? b.revenue - a.revenue : sort === 'quantity' ? b.quantitySold - a.quantitySold : sort === 'orders' ? b.orders - a.orders : b.rating - a.rating));
  }, [products, orders, vendorId, sort]);

  return (
    <View className="gap-3">
      <View className="flex-row flex-wrap justify-between gap-y-2">
        <View style={{ width: '48.5%' }}><Stat label="Total Products" value={products.length} /></View>
        <View style={{ width: '48.5%' }}><Stat label="Total Revenue" value={money(rows.reduce((s, p) => s + p.revenue, 0))} /></View>
        <View style={{ width: '48.5%' }}><Stat label="Total Sold" value={rows.reduce((s, p) => s + p.quantitySold, 0)} /></View>
        <View style={{ width: '48.5%' }}><Stat label="Low Stock Items" value={rows.filter((p) => p.stockQuantity < 10).length} /></View>
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={sort} onChange={setSort} options={SORTS} title="Sort by" /></View>
        <ExportBtn onPress={() => shareCsv(rows, [
          { label: 'Product', accessor: (r) => r.name },
          { label: 'Quantity Sold', accessor: (r) => r.quantitySold },
          { label: 'Orders', accessor: (r) => r.orders },
          { label: 'Revenue', accessor: (r) => money(r.revenue) },
          { label: 'Stock', accessor: (r) => r.stockQuantity },
          { label: 'Rating', accessor: (r) => Number(r.rating).toFixed(1) },
        ], 'vendor-product-performance')} />
      </View>
      {rows.length ? rows.map((p) => (
        <View key={p.id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 gap-1">
          <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={2}>{p.name}</Text>
          <View className="flex-row flex-wrap gap-x-4">
            <Text className="text-xs text-gray-500">Sold: <Text className="font-bold text-gray-800 dark:text-gray-100">{p.quantitySold}</Text></Text>
            <Text className="text-xs text-gray-500">Orders: <Text className="font-bold text-gray-800 dark:text-gray-100">{p.orders}</Text></Text>
            <Text className="text-xs text-gray-500">Revenue: <Text className="font-bold text-emerald-600">{money(p.revenue)}</Text></Text>
            <Text className="text-xs text-gray-500">Stock: <Text className={p.stockQuantity < 10 ? 'font-bold text-red-600' : 'font-bold text-gray-800 dark:text-gray-100'}>{p.stockQuantity}</Text></Text>
            <Text className="text-xs text-gray-500">Rating: <Text className="font-bold text-gray-800 dark:text-gray-100">{Number(p.rating).toFixed(1)}</Text> ({p.reviewCount})</Text>
          </View>
        </View>
      )) : <Empty title="No products found" />}
    </View>
  );
}

function CustomerInsights({ orders, vendorId }) {
  const rows = useMemo(() => {
    const map = {};
    orders.forEach((o) => {
      const vi = mineOf(o, vendorId);
      if (!vi) return;
      const id = String(o.customer?._id || o.userId?._id || o.userId || 'guest');
      if (!map[id]) map[id] = { id, name: o.customer?.name || 'Guest Customer', email: o.customer?.email || '', orders: 0, totalSpent: 0, lastOrderDate: null };
      map[id].orders += 1;
      map[id].totalSpent += vi.subtotal || vi.vendorEarnings || 0;
      const d = o.createdAt ?? o.date;
      if (!map[id].lastOrderDate || new Date(d) > new Date(map[id].lastOrderDate)) map[id].lastOrderDate = d;
    });
    return Object.values(map).sort((a, b) => b.totalSpent - a.totalSpent);
  }, [orders, vendorId]);
  const repeat = rows.filter((c) => c.orders > 1).length;

  return (
    <View className="gap-3">
      <View className="flex-row gap-2">
        <Stat label="Total Customers" value={rows.length} icon={Users} color="#2563EB" />
        <Stat label="Repeat Customers" value={repeat} sub={`${rows.length ? ((repeat / rows.length) * 100).toFixed(1) : 0}% of total`} icon={Repeat} color="#16A34A" />
        <Stat label="Avg Order Value" value={money(rows.length ? rows.reduce((s, c) => s + c.totalSpent, 0) / rows.length : 0)} icon={IndianRupee} color="#7E22CE" />
      </View>
      <View className="flex-row justify-end">
        <ExportBtn onPress={() => shareCsv(rows, [
          { label: 'Customer', accessor: (r) => r.name },
          { label: 'Email', accessor: (r) => r.email },
          { label: 'Orders', accessor: (r) => r.orders },
          { label: 'Total Spent', accessor: (r) => money(r.totalSpent) },
          { label: 'Last Order', accessor: (r) => (r.lastOrderDate ? new Date(r.lastOrderDate).toLocaleDateString() : 'N/A') },
        ], 'vendor-customer-insights')} />
      </View>
      {rows.length ? rows.map((c) => (
        <View key={c.id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 flex-row items-center justify-between">
          <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{c.name}</Text>{c.email ? <Text className="text-[11px] text-gray-500">{c.email}</Text> : null}<Text className="text-[11px] text-gray-500">{c.orders} order(s) · Last {c.lastOrderDate ? fmtDate(c.lastOrderDate) : 'N/A'}</Text></View>
          <Text className="text-sm font-bold text-emerald-600">{money(c.totalSpent)}</Text>
        </View>
      )) : <Empty title="No customer data available" />}
    </View>
  );
}

/** Port of Vendor/pages/Reports with its three report tabs. */
export function VendorReports() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [tab, setTab] = useState('sales');
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorOrders({ limit: 500 });
      setOrders((res?.data ?? res)?.orders ?? []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  return (
    <VendorShell title="Reports" back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <View className="flex-row items-center gap-2"><FileText size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Reports</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">View detailed analytics and reports</Text>
      </View>
      <Chips options={TABS} value={tab} onChange={setTab} />
      {tab === 'sales' ? <SalesReport orders={orders} vendorId={vendorId} /> : null}
      {tab === 'products' ? <ProductPerformance orders={orders} vendorId={vendorId} /> : null}
      {tab === 'customers' ? <CustomerInsights orders={orders} vendorId={vendorId} /> : null}
    </VendorShell>
  );
}

export default VendorReports;
