import { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Pressable, RefreshControl, View } from 'react-native';
import { Users, Search, Mail, Phone, Download, ShoppingBag, IndianRupee, Clock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, Pager, money, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorCustomers, getVendorCustomerById } from '../../modules/Vendor/services/vendorService';

const EMPTY_PAGE = { total: 0, page: 1, limit: 10, pages: 1 };
const showing = (p, what) => (p.total ? `Showing ${(p.page - 1) * p.limit + 1} to ${Math.min(p.page * p.limit, p.total)} of ${p.total} ${what}` : '');

/** Port of Vendor/pages/Customers. */
export function VendorCustomers() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [query, setQuery] = useState('');
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(EMPTY_PAGE);
  const [summary, setSummary] = useState({ totalCustomers: 0, totalRevenue: 0, averageCustomerValue: 0 });

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorCustomers({ search: query.trim(), page, limit: 10 });
      const data = res?.data ?? res;
      setCustomers(Array.isArray(data?.customers) ? data.customers : []);
      setPagination(data?.pagination || EMPTY_PAGE);
      setSummary(data?.summary || { totalCustomers: 0, totalRevenue: 0, averageCustomerValue: 0 });
    } catch {
      setCustomers([]);
    } finally {
      setLoading(false);
    }
  }, [vendorId, page, query]);

  useEffect(() => { const t = setTimeout(load, query ? 350 : 0); return () => clearTimeout(t); }, [load, query]);
  useEffect(() => { setPage(1); }, [query]);

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <View className="flex-row items-center gap-2"><Users size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Customers</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">View and manage your customers</Text>
      </View>
      <View className="flex-row gap-2">
        {[['Total Customers', summary.totalCustomers], ['Total Revenue', money(summary.totalRevenue)], ['Avg Order Value', money(summary.averageCustomerValue)]].map(([l, v]) => (
          <View key={l} className="flex-1 rounded-xl p-3 bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5">
            <Text className="text-[10px] text-gray-500">{l}</Text>
            <Text className="text-sm font-bold text-gray-900 dark:text-white mt-0.5" numberOfLines={1}>{v}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search customers..." /></View>
        <Pressable
          onPress={() => shareCsv(customers, [
            { label: 'Name', accessor: (r) => r.name },
            { label: 'Email', accessor: (r) => r.email },
            { label: 'Phone', accessor: (r) => r.phone },
            { label: 'Orders', accessor: (r) => r.orders },
            { label: 'Total Spent', accessor: (r) => money(r.totalSpent) },
            { label: 'Last Order', accessor: (r) => (r.lastOrderDate ? new Date(r.lastOrderDate).toLocaleDateString() : 'N/A') },
          ], 'vendor-customers')}
          className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <VendorShell title="Customers" back scroll={false}>
      <FlatList
        data={customers}
        keyExtractor={(c) => String(c.id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading customers...</Text> : <Empty title="No customers found" />}
        ListFooterComponent={<Pager page={pagination.page} pages={pagination.pages} onChange={setPage} note={showing(pagination, 'customers')} />}
        renderItem={({ item: c }) => (
          <Pressable onPress={() => navigate(`/vendor/customers/${c.id}`)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1">
            <View className="flex-row justify-between gap-2">
              <Text className="font-bold text-sm text-gray-900 dark:text-white flex-1" numberOfLines={1}>{c.name}</Text>
              <Text className="font-bold text-sm text-emerald-600">{money(c.totalSpent)}</Text>
            </View>
            {c.email ? <View className="flex-row items-center gap-1"><Mail size={11} color="#9CA3AF" /><Text className="text-xs text-gray-500">{c.email}</Text></View> : null}
            {c.phone ? <View className="flex-row items-center gap-1"><Phone size={11} color="#9CA3AF" /><Text className="text-xs text-gray-500">{c.phone}</Text></View> : null}
            <Text className="text-xs text-gray-500">{c.orders} order(s) · Last order {c.lastOrderDate ? fmtDate(c.lastOrderDate) : 'N/A'}</Text>
          </Pressable>
        )}
      />
    </VendorShell>
  );
}

/** Port of Vendor/pages/CustomerDetail. */
export function VendorCustomerDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [customer, setCustomer] = useState(null);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(EMPTY_PAGE);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorCustomerById(id, { page, limit: 10 });
      const data = res?.data ?? res;
      if (!data?.id) { toast.error('Customer not found'); navigate('/vendor/customers', { replace: true }); return; }
      setCustomer({ id: data.id, name: data.name || 'Guest Customer', email: data.email || '', phone: data.phone || '', orders: data.orders || 0, totalSpent: data.totalSpent || 0, lastOrderDate: data.lastOrderDate || null });
      setOrders(Array.isArray(data.orderHistory) ? data.orderHistory : []);
      setPagination(data?.pagination || EMPTY_PAGE);
    } catch {
      toast.error('Failed to load customer details');
      navigate('/vendor/customers', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, vendorId, page, navigate]);

  useEffect(() => { load(); }, [load]);

  if (!customer) return <VendorShell title="Customer" back><Text className="text-center text-gray-500 py-10">Loading customer details...</Text></VendorShell>;

  const mine = (o) => o.vendorItems?.find((vi) => String(vi.vendorId) === String(vendorId));

  return (
    <VendorShell title={customer.name} back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5 gap-2">
        <Text className="text-lg font-bold text-gray-900 dark:text-white">{customer.name}</Text>
        {customer.email ? <Pressable onPress={() => Linking.openURL(`mailto:${customer.email}`)} className="flex-row items-center gap-1.5"><Mail size={13} color="#2563EB" /><Text className="text-sm text-blue-600">{customer.email}</Text></Pressable> : null}
        {customer.phone ? <Pressable onPress={() => Linking.openURL(`tel:${customer.phone}`)} className="flex-row items-center gap-1.5"><Phone size={13} color="#2563EB" /><Text className="text-sm text-blue-600">{customer.phone}</Text></Pressable> : null}
      </View>
      <View className="flex-row gap-2">
        {[
          { icon: ShoppingBag, l: 'Total Orders', v: customer.orders, box: 'bg-blue-50 dark:bg-blue-950/30', c: '#1D4ED8' },
          { icon: IndianRupee, l: 'Total Spent', v: money(customer.totalSpent), box: 'bg-green-50 dark:bg-green-950/30', c: '#15803D' },
          { icon: Clock, l: 'Last Order', v: customer.lastOrderDate ? fmtDate(customer.lastOrderDate) : 'N/A', box: 'bg-purple-50 dark:bg-purple-950/30', c: '#7E22CE' },
        ].map((s) => (
          <View key={s.l} className={`flex-1 rounded-xl p-3 ${s.box}`}>
            <s.icon size={16} color={s.c} />
            <Text className="text-[10px] text-gray-600 dark:text-gray-300 mt-1">{s.l}</Text>
            <Text className="text-sm font-bold text-gray-900 dark:text-white" numberOfLines={1}>{s.v}</Text>
          </View>
        ))}
      </View>
      <Text className="text-base font-bold text-gray-900 dark:text-white">Order History</Text>
      {orders.length ? orders.map((o) => {
        const vi = mine(o);
        return (
          <Pressable key={o._id ?? o.orderId} onPress={() => navigate(`/vendor/orders/${o.orderId ?? o._id}`)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1">
            <View className="flex-row justify-between gap-2">
              <Text className="font-bold text-sm text-gray-900 dark:text-white flex-1" numberOfLines={1}>{o.orderId ?? o._id}</Text>
              <Pill label={vi?.status || o.status || 'pending'} />
            </View>
            <Text className="text-xs text-gray-500">{fmtDate(o.createdAt ?? o.date)} · {vi?.items?.length || 0} item(s) · <Text className="font-bold text-gray-800 dark:text-gray-100">{money(vi?.subtotal || vi?.vendorEarnings || 0)}</Text></Text>
          </Pressable>
        );
      }) : <Empty title="No orders yet" />}
      <Pager page={pagination.page} pages={pagination.pages} onChange={setPage} note={showing(pagination, 'orders')} />
    </VendorShell>
  );
}
