import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Package, ShoppingBag, TrendingUp, IndianRupee, ArrowRight, BarChart2, CreditCard, AlertCircle } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { VBarChart } from '../../kit/charts';
import { VendorShell } from '../layout/VendorShell';
import { BankDetailsSheet } from '../components/BankDetailsSheet';
import { Card, Chips, Pill, Thumb, money, fmtDate } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';
import {
  getVendorOrders, getVendorEarnings, getVendorAnalyticsOverview, getVendorFinanceBankDetails,
} from '../../modules/Vendor/services/vendorService';

const PERIODS = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
  { value: 'year', label: 'Year' },
];

const STAT_STYLES = {
  blue: { box: 'bg-blue-50 dark:bg-blue-950/40', icon: 'bg-blue-500', text: 'text-blue-700 dark:text-blue-300', color: '#1D4ED8' },
  green: { box: 'bg-green-50 dark:bg-green-950/40', icon: 'bg-green-500', text: 'text-green-700 dark:text-green-300', color: '#15803D' },
  orange: { box: 'bg-orange-50 dark:bg-orange-950/40', icon: 'bg-orange-500', text: 'text-orange-700 dark:text-orange-300', color: '#C2410C' },
  purple: { box: 'bg-purple-50 dark:bg-purple-950/40', icon: 'bg-purple-500', text: 'text-purple-700 dark:text-purple-300', color: '#7E22CE' },
};

function StatCard({ icon: Icon, label, value, tone, onPress, badge, loading }) {
  const s = STAT_STYLES[tone];
  return (
    <Pressable onPress={onPress} className={`${s.box} rounded-xl p-3.5`} style={{ width: '48.5%' }}>
      <View className="flex-row items-center justify-between mb-2">
        <View className={`${s.icon} p-2 rounded-lg`}><Icon size={18} color="#FFFFFF" /></View>
        {badge ? (
          <View className="flex-row items-center gap-1 bg-amber-500 px-2 py-0.5 rounded-full">
            <AlertCircle size={10} color="#FFFFFF" />
            <Text className="text-[9px] font-black text-white uppercase">{badge}</Text>
          </View>
        ) : <ArrowRight size={16} color={s.color} />}
      </View>
      <Text className={`${s.text} text-xs font-medium mb-1`} numberOfLines={1}>{label}</Text>
      <Text className={`${s.text} text-xl font-bold`} numberOfLines={1}>{loading ? '—' : value}</Text>
    </Pressable>
  );
}

/** Bars for a time series, scrolling sideways when there are many points. */
function SeriesChart({ data, valueKey, color, format }) {
  if (!data.length) return <Text className="text-xs text-gray-400 text-center py-8">No data for this period</Text>;
  const width = Math.max(300, data.length * 34);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ width }}>
        <VBarChart data={data} valueKey={valueKey} labelKey="dateLabel" colors={[color]} height={130} format={format} />
      </View>
    </ScrollView>
  );
}

const shortMoney = (v) => (v >= 100000 ? `₹${(v / 100000).toFixed(1)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(1)}k` : `₹${Math.round(v)}`);

/** Port of Vendor/pages/Dashboard. Recharts line/bar charts become simple bar charts. */
export function VendorDashboard() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const { products, total: totalProductsCount, fetchProducts } = useVendorProductStore();
  const vendorId = vendor?.id || vendor?._id;
  const isManagedVendor = vendor?.role === 'managed_vendor';

  const [stats, setStats] = useState({ totalOrders: 0, pendingOrders: 0, totalEarnings: 0 });
  const [recentOrders, setRecentOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [period, setPeriod] = useState('month');
  const [series, setSeries] = useState([]);
  const [chartLoading, setChartLoading] = useState(false);
  const [hasBank, setHasBank] = useState(null);
  const [bankOpen, setBankOpen] = useState(false);

  const authHasBank = useCallback(() => {
    const b = vendor?.bankDetails;
    return Boolean((b?.accountNumber && b?.ifscCode) || b?.upiId || vendor?.upiId);
  }, [vendor]);

  const loadDashboard = useCallback(async () => {
    setIsLoading(true);
    try {
      const [ordersRes, earningsRes, pendingRes, processingRes, bankRes] = await Promise.all([
        getVendorOrders({ page: 1, limit: 5 }),
        getVendorEarnings(),
        getVendorOrders({ page: 1, limit: 1, status: 'pending' }),
        getVendorOrders({ page: 1, limit: 1, status: 'processing' }),
        // Managed (PLE-run) shops have no payout wallet: the finance API 404s for them.
        isManagedVendor ? Promise.resolve(null) : getVendorFinanceBankDetails().catch(() => null),
      ]);
      const ordersData = ordersRes?.data ?? ordersRes;
      const summary = (earningsRes?.data ?? earningsRes)?.summary ?? {};
      const pending = Number((pendingRes?.data ?? pendingRes)?.total || 0) + Number((processingRes?.data ?? processingRes)?.total || 0);
      const orders = ordersData?.orders ?? [];
      setStats({ totalOrders: ordersData?.total ?? orders.length, pendingOrders: pending, totalEarnings: summary.totalEarnings ?? 0 });
      setRecentOrders(orders);
      if (isManagedVendor) setHasBank(true);
      else if (bankRes) setHasBank(Boolean((bankRes?.data ?? bankRes)?.hasConfiguredBank));
      else setHasBank(authHasBank());
    } catch {
      setHasBank(authHasBank());
    } finally {
      setIsLoading(false);
    }
  }, [isManagedVendor, authHasBank]);

  useEffect(() => {
    if (!vendorId) return;
    if (products.length === 0) fetchProducts();
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId]);

  useEffect(() => {
    if (!vendorId) return;
    let alive = true;
    (async () => {
      setChartLoading(true);
      try {
        const res = await getVendorAnalyticsOverview({ period });
        const data = res?.data ?? res;
        if (alive) setSeries(Array.isArray(data?.timeseries) ? data.timeseries : []);
      } catch {
        if (alive) setSeries([]);
      } finally {
        if (alive) setChartLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [vendorId, period]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadDashboard(), fetchProducts()]).catch(() => {});
    setRefreshing(false);
  };

  const topProducts = useMemo(() => products.slice(0, 5), [products]);
  const b2bProducts = useMemo(() => products.filter((p) => p.b2bEnabled === true), [products]);
  const refurbished = useMemo(() => products.filter((p) => p.condition && p.condition !== 'brand_new'), [products]);

  return (
    <VendorShell title="Dashboard" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <View>
        <Text className="text-xl font-bold text-gray-800 dark:text-white">Dashboard</Text>
        <Text className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">
          Welcome back, {vendor?.storeName || vendor?.name}! Here's your store overview.
        </Text>
      </View>

      {vendor?.isFlagged ? (
        <View className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-4 gap-2">
          <View className="flex-row items-center gap-2 flex-wrap">
            <Text className="font-bold text-rose-900 dark:text-rose-200 text-sm">⚠️ Account Flagged — Action Required</Text>
            {vendor?.strikeCount > 0 ? (
              <View className="bg-rose-200 dark:bg-rose-900 px-2 py-0.5 rounded-full">
                <Text className="text-rose-800 dark:text-rose-200 text-xs font-bold">{vendor.strikeCount} Strike(s)</Text>
              </View>
            ) : null}
          </View>
          <Text className="text-xs text-rose-700 dark:text-rose-300">{vendor?.flagReason || 'Your account has been flagged due to unfulfilled product request deadline.'}</Text>
          <Text className="text-xs text-rose-600 dark:text-rose-400">Accepting new bulk product requests is restricted. Please contact Administrator to unflag your account.</Text>
          <View className="flex-row gap-2 flex-wrap mt-1">
            {vendor?.unflagAppeal?.status === 'PENDING' ? (
              <View className="px-3 py-1.5 bg-amber-100 border border-amber-300 rounded-lg"><Text className="text-amber-800 text-xs font-bold">⏳ Appeal Under Review</Text></View>
            ) : (
              <Pressable onPress={() => navigate('/vendor/product-requests')} className="px-3.5 py-1.5 bg-amber-600 rounded-lg">
                <Text className="text-white text-xs font-bold">{vendor?.unflagAppeal?.status === 'REJECTED' ? 'Review & Re-appeal' : 'Request Unflag'}</Text>
              </Pressable>
            )}
            <Pressable onPress={() => navigate('/vendor/product-requests')} className="px-3.5 py-1.5 bg-rose-600 rounded-lg">
              <Text className="text-white text-xs font-bold">View Requests</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {hasBank === false ? (
        <View className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950/50 p-4 gap-3">
          <View className="flex-row items-start gap-3">
            <View className="p-2.5 bg-amber-500 rounded-xl"><CreditCard size={20} color="#FFFFFF" /></View>
            <View className="flex-1 gap-1">
              <Text className="font-extrabold text-amber-950 dark:text-amber-100 text-sm">Payout Bank Details Missing — Action Required</Text>
              <Text className="text-xs text-amber-900 dark:text-amber-200 leading-5">
                You haven't added a Bank Account Number or UPI ID yet. Until bank details are added, you won't be able to withdraw your earnings. Add them now to avoid payout delays.
              </Text>
            </View>
          </View>
          <Pressable onPress={() => setBankOpen(true)} className="h-11 bg-amber-600 rounded-xl flex-row items-center justify-center gap-2">
            <CreditCard size={16} color="#FFFFFF" />
            <Text className="text-white font-bold text-sm">Add Bank Details</Text>
            <ArrowRight size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      ) : null}

      <View className="flex-row flex-wrap justify-between gap-y-3">
        <StatCard icon={Package} label="Total Products" value={Number(totalProductsCount || 0)} tone="blue" onPress={() => navigate('/vendor/products')} />
        <StatCard icon={ShoppingBag} label="Total Orders" value={stats.totalOrders} tone="green" loading={isLoading} onPress={() => navigate('/vendor/orders')} />
        <StatCard icon={TrendingUp} label="Pending Orders" value={stats.pendingOrders} tone="orange" loading={isLoading} onPress={() => navigate('/vendor/orders')} />
        <StatCard icon={IndianRupee} label="Total Earnings" value={money(stats.totalEarnings)} tone="purple" loading={isLoading} badge={hasBank === false ? 'Bank Missing' : null} onPress={() => navigate('/vendor/earnings')} />
      </View>

      <Card title="Revenue & Performance Analytics" subtitle="Sales, revenue trends, and order status breakdown." action="Full Report" onAction={() => navigate('/vendor/analytics')}>
        <View className="flex-row items-center gap-2 mb-3">
          <BarChart2 size={16} color="#AE020B" />
          <Chips options={PERIODS} value={period} onChange={setPeriod} />
        </View>
        {chartLoading ? (
          <Text className="py-10 text-center text-gray-400 text-xs">Loading analytics charts...</Text>
        ) : (
          <View className="gap-4">
            <View>
              <Text className="text-xs font-bold text-gray-600 dark:text-gray-300 mb-2">Revenue</Text>
              <SeriesChart data={series} valueKey="revenue" color="#7E22CE" format={shortMoney} />
            </View>
            <View>
              <Text className="text-xs font-bold text-gray-600 dark:text-gray-300 mb-2">Orders</Text>
              <SeriesChart data={series} valueKey="orders" color="#16A34A" format={(v) => String(v)} />
            </View>
          </View>
        )}
      </Card>

      {b2bProducts.length > 0 ? (
        <Card title="B2B / Wholesale Overview" subtitle="Real-time statistics for your bulk business operations." action="Manage" onAction={() => navigate('/vendor/products')}>
          <View className="flex-row gap-2">
            <View className="flex-1 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-100 dark:border-amber-800/40">
              <Text className="text-[11px] text-amber-800 dark:text-amber-300">Active B2B Products</Text>
              <Text className="text-xl font-bold text-amber-900 dark:text-amber-100 mt-1">{b2bProducts.length}</Text>
            </View>
            <View className="flex-1 bg-blue-50 dark:bg-blue-950/40 p-3 rounded-xl border border-blue-100 dark:border-blue-800/40">
              <Text className="text-[11px] text-blue-800 dark:text-blue-300">Wholesale Orders (Month)</Text>
              <Text className="text-xl font-bold text-blue-900 dark:text-blue-100 mt-1">0</Text>
            </View>
            <View className="flex-1 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-100 dark:border-emerald-800/40">
              <Text className="text-[11px] text-emerald-800 dark:text-emerald-300">Pending RFQs</Text>
              <Text className="text-xl font-bold text-emerald-900 dark:text-emerald-100 mt-1">0</Text>
            </View>
          </View>
        </Card>
      ) : null}

      {refurbished.length > 0 ? (
        <Card title="Refurbished & Renewed Overview" subtitle="Vetting status, grading, and warranty insights." action="Manage" onAction={() => navigate('/vendor/products/manage-products')}>
          <View className="flex-row gap-2">
            <View className="flex-1 bg-cyan-50 dark:bg-cyan-950/40 p-3 rounded-xl border border-cyan-100 dark:border-cyan-800/40">
              <Text className="text-[11px] text-cyan-800 dark:text-cyan-300">Circular Listings</Text>
              <Text className="text-xl font-bold text-cyan-900 dark:text-cyan-100 mt-1">{refurbished.length}</Text>
            </View>
            <View className="flex-1 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl border border-amber-100 dark:border-amber-800/40">
              <Text className="text-[11px] text-amber-800 dark:text-amber-300">Pending Vetting</Text>
              <Text className="text-xl font-bold text-amber-900 dark:text-amber-100 mt-1">{refurbished.filter((p) => p.refurbishedApprovalStatus === 'pending').length}</Text>
            </View>
            <View className="flex-1 bg-emerald-50 dark:bg-emerald-950/40 p-3 rounded-xl border border-emerald-100 dark:border-emerald-800/40">
              <Text className="text-[11px] text-emerald-800 dark:text-emerald-300">Certified</Text>
              <Text className="text-xl font-bold text-emerald-900 dark:text-emerald-100 mt-1">{refurbished.filter((p) => p.isCertified === true).length}</Text>
            </View>
          </View>
        </Card>
      ) : null}

      <Card title="Quick Actions">
        <View className="gap-2.5">
          {[
            { icon: Package, title: 'Add New Product', sub: 'Create a new product listing', to: '/vendor/products/add-product', box: 'bg-red-50 dark:bg-red-950/30', iconBox: 'bg-[#AE020B]' },
            { icon: ShoppingBag, title: 'View Orders', sub: 'Manage your orders', to: '/vendor/orders', box: 'bg-green-50 dark:bg-green-950/30', iconBox: 'bg-green-500' },
            ...(isManagedVendor ? [] : [{ icon: IndianRupee, title: 'View Earnings', sub: 'Check your earnings', to: '/vendor/earnings', box: 'bg-purple-50 dark:bg-purple-950/30', iconBox: 'bg-purple-500' }]),
          ].map((a) => (
            <Pressable key={a.title} onPress={() => navigate(a.to)} className={`flex-row items-center gap-3 p-3.5 rounded-xl ${a.box}`}>
              <View className={`${a.iconBox} p-2 rounded-lg`}><a.icon size={18} color="#FFFFFF" /></View>
              <View className="flex-1">
                <Text className="font-semibold text-sm text-gray-800 dark:text-gray-100">{a.title}</Text>
                <Text className="text-xs text-gray-600 dark:text-gray-400">{a.sub}</Text>
              </View>
            </Pressable>
          ))}
        </View>
      </Card>

      <Card title="Recent Orders" action="View All" onAction={() => navigate('/vendor/orders')}>
        {isLoading ? (
          <Text className="text-gray-400 text-center py-6 text-xs">Loading orders...</Text>
        ) : recentOrders.length ? (
          <View className="gap-2.5">
            {recentOrders.map((order) => {
              const vi = order.vendorItems?.find((v) => String(v.vendorId) === String(vendorId));
              const status = vi?.status ?? order.status;
              const amount = vi?.subtotal ?? order.totalAmount ?? order.total ?? 0;
              const id = order.orderId ?? order._id;
              return (
                <Pressable key={order._id ?? order.orderId} onPress={() => navigate(`/vendor/orders/${id}`)} className="flex-row items-center justify-between p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
                  <View className="flex-1 mr-2">
                    <Text className="font-semibold text-sm text-gray-800 dark:text-white" numberOfLines={1}>{id}</Text>
                    <Text className="text-xs text-gray-500 dark:text-gray-400">{fmtDate(order.createdAt)}</Text>
                  </View>
                  <View className="items-end gap-1">
                    <Text className="font-semibold text-sm text-gray-800 dark:text-white">{money(amount)}</Text>
                    <Pill label={status} />
                  </View>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text className="text-gray-500 text-center py-6 text-xs">No orders yet</Text>
        )}
      </Card>

      <Card title="Your Products" action="View All" onAction={() => navigate('/vendor/products')}>
        {topProducts.length ? (
          <View className="gap-2.5">
            {topProducts.map((p) => (
              <Pressable key={p._id ?? p.id} onPress={() => navigate(`/vendor/products/${p._id ?? p.id}`)} className="flex-row items-center gap-3 p-3 bg-gray-50 dark:bg-white/5 rounded-lg">
                <Thumb src={p.image || p.images?.[0]} size={44} />
                <View className="flex-1 min-w-0">
                  <Text className="font-semibold text-sm text-gray-800 dark:text-white" numberOfLines={1}>{p.name}</Text>
                  <Text className="text-xs text-gray-600 dark:text-gray-300">{money(p.price || 0)}</Text>
                </View>
                <Pill label={p.stock === 'in_stock' ? 'In Stock' : p.stock === 'low_stock' ? 'Low Stock' : 'Out of Stock'} tone={p.stock === 'in_stock' ? 'green' : p.stock === 'low_stock' ? 'yellow' : 'red'} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Text className="text-gray-500 text-center py-6 text-xs">No products yet</Text>
        )}
      </Card>

      <BankDetailsSheet open={bankOpen} onClose={() => setBankOpen(false)} onUpdated={() => { setHasBank(true); loadDashboard(); }} />
    </VendorShell>
  );
}

export default VendorDashboard;
