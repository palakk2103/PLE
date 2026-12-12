import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  BarChart2, TrendingUp, TrendingDown, Package, ShoppingBag, IndianRupee, RotateCcw, Percent, Clock, CheckCircle, AlertTriangle, Award, Download,
} from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { DateInput } from '../../kit/DateInput';
import { VendorShell } from '../layout/VendorShell';
import { Card as Box, Chips, Thumb, money, shareCsv } from '../components/ui';
import { SeriesChart, StatusSplit, shortMoney } from '../components/charts';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorAnalyticsOverview } from '../../modules/Vendor/services/vendorService';

const EMPTY_SUMMARY = {
  totalRevenue: 0, refundsOnSales: 0, netSales: 0, averageOrderValue: 0, totalOrders: 0, cancelledOrders: 0, cancelRate: 0, totalProducts: 0,
  lowStockProducts: 0, outOfStockProducts: 0, commission: 0, netEarnings: 0, pendingEarnings: 0, paidEarnings: 0,
};
const EMPTY_RETURNS = { totalReturns: 0, pendingReturns: 0, completedReturns: 0, rejectedReturns: 0, returnValue: 0, refundedAmount: 0, pendingRefundAmount: 0, returnRate: 0 };
const EMPTY_COMPARISON = { previousRevenue: 0, previousOrders: 0, revenueChange: null, ordersChange: null };
const PERIODS = [{ value: 'today', label: 'Today' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }];

function Growth({ value }) {
  if (value === null || value === undefined) return <Text className="text-[10px] text-gray-400 mt-1">No earlier sales to compare</Text>;
  const up = value >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <View className="flex-row items-center gap-1 mt-1">
      <Icon size={11} color={up ? '#16A34A' : '#DC2626'} />
      <Text className={`text-[10px] font-bold ${up ? 'text-green-600' : 'text-red-600'}`}>{up ? '+' : ''}{value}%</Text>
      <Text className="text-[10px] text-gray-400">vs previous</Text>
    </View>
  );
}

function Stat({ title, value, sub, icon: Icon, color, children }) {
  return (
    <View style={{ width: '48.5%' }} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5">
      <View className="flex-row items-center justify-between">
        <Text className="text-[11px] text-gray-500 flex-1" numberOfLines={1}>{title}</Text>
        <Icon size={14} color={color} />
      </View>
      <Text className="text-base font-bold text-gray-900 dark:text-white mt-1" numberOfLines={1}>{value}</Text>
      {sub ? <Text className="text-[10px] text-gray-500 mt-0.5">{sub}</Text> : null}
      {children}
    </View>
  );
}

/** Port of Vendor/pages/Analytics. Recharts become bar charts and a status split bar. */
export function VendorAnalytics() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [period, setPeriod] = useState('month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState({ summary: EMPTY_SUMMARY, comparison: EMPTY_COMPARISON, returns: EMPTY_RETURNS, timeseries: [], statusBreakdown: [], topProducts: [] });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const custom = Boolean(from && to);
  const incomplete = Boolean(from) !== Boolean(to);
  const invalid = custom && from > to;

  useEffect(() => {
    if (!vendorId || incomplete || invalid) return undefined;
    let alive = true;
    setLoading(true);
    setError('');
    getVendorAnalyticsOverview(custom ? { from, to } : { period })
      .then((res) => {
        if (!alive) return;
        const d = res?.data ?? res;
        setData({
          summary: { ...EMPTY_SUMMARY, ...(d?.summary || {}) },
          comparison: { ...EMPTY_COMPARISON, ...(d?.comparison || {}) },
          returns: { ...EMPTY_RETURNS, ...(d?.returns || {}) },
          timeseries: Array.isArray(d?.timeseries) ? d.timeseries : [],
          statusBreakdown: Array.isArray(d?.statusBreakdown) ? d.statusBreakdown : [],
          topProducts: Array.isArray(d?.topProducts) ? d.topProducts : [],
        });
      })
      .catch((err) => {
        if (!alive) return;
        setData({ summary: EMPTY_SUMMARY, comparison: EMPTY_COMPARISON, returns: EMPTY_RETURNS, timeseries: [], statusBreakdown: [], topProducts: [] });
        setError(err?.response?.data?.message || 'Could not load analytics.');
      })
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [vendorId, period, custom, from, to, incomplete, invalid, tick]);

  const { summary: s, comparison: c, returns: r, timeseries, statusBreakdown, topProducts } = data;

  return (
    <VendorShell title="Analytics" back>
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Analytics & Reports</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Your store performance and metrics</Text>
      </View>

      <Chips options={PERIODS} value={custom ? '' : period} onChange={(p) => { setFrom(''); setTo(''); setPeriod(p); }} />
      <View className="flex-row gap-2 items-center">
        <View className="flex-1"><DateInput value={from} onChange={setFrom} max={to || undefined} placeholder="From" clearable /></View>
        <View className="flex-1"><DateInput value={to} onChange={setTo} min={from || undefined} placeholder="To" clearable /></View>
        <Pressable
          onPress={() => shareCsv(timeseries, [{ label: 'Date', accessor: (x) => x.date }, { label: 'Sales', accessor: (x) => x.revenue }, { label: 'Orders', accessor: (x) => x.orders }], 'vendor-analytics-report')}
          className="w-12 h-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
      {incomplete ? <Text className="text-xs text-amber-600">Pick both a “From” and a “To” date to use a custom range.</Text> : null}
      {invalid ? <Text className="text-xs text-red-600">“From” date must be on or before “To” date.</Text> : null}
      {error ? (
        <View className="flex-row items-center justify-between p-3 rounded-xl bg-red-50 border border-red-200">
          <Text className="text-xs text-red-700 flex-1">{error}</Text>
          <Pressable onPress={() => setTick((n) => n + 1)}><Text className="text-xs font-bold text-red-700">Retry</Text></Pressable>
        </View>
      ) : null}

      <View className="flex-row flex-wrap justify-between gap-y-2.5" style={{ opacity: loading ? 0.6 : 1 }}>
        <Stat title="Total Sales" value={money(s.totalRevenue)} icon={IndianRupee} color="#16A34A"><Growth value={c.revenueChange} /></Stat>
        <Stat title="Orders" value={s.totalOrders} icon={ShoppingBag} color="#2563EB" sub={s.cancelledOrders > 0 ? `${s.cancelledOrders} cancelled (${s.cancelRate}%)` : null}><Growth value={c.ordersChange} /></Stat>
        <Stat title="Average Order Value" value={money(s.averageOrderValue)} icon={BarChart2} color="#4F46E5" sub="Per completed order" />
        <Stat title="Net Sales" value={money(s.netSales)} icon={CheckCircle} color="#0D9488" sub={`After ${money(s.refundsOnSales)} refunded`} />
        <Stat title="Platform Commission" value={money(s.commission)} icon={Percent} color="#EA580C" sub="Deducted from your sales" />
        <Stat title="Your Earnings" value={money(s.netEarnings)} icon={TrendingUp} color="#16A34A" sub="After commission" />
        <Stat title="Pending Earnings" value={money(s.pendingEarnings)} icon={Clock} color="#CA8A04" sub={`Already paid out: ${money(s.paidEarnings)}`} />
        <Stat title="Total Products" value={s.totalProducts} icon={Package} color="#7E22CE" sub={s.lowStockProducts + s.outOfStockProducts > 0 ? `${s.lowStockProducts} low · ${s.outOfStockProducts} out of stock` : 'Stock levels look healthy'} />
        <Stat title="Total Returns" value={r.totalReturns} icon={RotateCcw} color="#EA580C" sub={`${r.pendingReturns} pending · ${r.completedReturns} completed · ${r.rejectedReturns} rejected`} />
        <Stat title="Return Rate" value={`${r.returnRate}%`} icon={Percent} color="#DC2626" sub="Returns ÷ orders in period" />
        <Stat title="Total Refunded" value={money(r.refundedAmount)} icon={IndianRupee} color="#16A34A" sub={`Return value: ${money(r.returnValue)}`} />
        <Stat title="Pending Refunds" value={money(r.pendingRefundAmount)} icon={AlertTriangle} color="#CA8A04" sub="Awaiting processing" />
      </View>

      {timeseries.length ? (
        <>
          <Box title="Sales"><SeriesChart data={timeseries} valueKey="revenue" color="#7E22CE" format={shortMoney} /></Box>
          <Box title="Orders"><SeriesChart data={timeseries} valueKey="orders" color="#2563EB" /></Box>
          <Box title="Order Status"><StatusSplit data={statusBreakdown} /></Box>
        </>
      ) : (
        <View className="items-center py-8 gap-1">
          <BarChart2 size={32} color="#D1D5DB" />
          <Text className="font-semibold text-gray-600 dark:text-gray-300">{loading ? 'Loading analytics...' : 'No sales in this period'}</Text>
          {!loading ? <Text className="text-xs text-gray-400 text-center">Sales will appear here once you receive orders, or try a wider date range.</Text> : null}
        </View>
      )}

      <Box title="Top Selling Products">
        {topProducts.length ? (
          <View className="gap-2.5">
            {topProducts.map((p, i) => (
              <View key={`${p.productId}-${i}`} className="flex-row items-center gap-3">
                <Text className="w-5 text-xs font-bold text-gray-400">{i + 1}</Text>
                <Thumb src={p.image} size={36} />
                <Text className="flex-1 text-sm text-gray-800 dark:text-gray-100" numberOfLines={1}>{p.name}</Text>
                <View className="items-end">
                  <Text className="text-xs font-bold text-gray-900 dark:text-white">{money(p.revenue)}</Text>
                  <Text className="text-[10px] text-gray-500">{p.quantity} sold</Text>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View className="flex-row items-center gap-2"><Award size={14} color="#9CA3AF" /><Text className="text-xs text-gray-500">No product sales in this period.</Text></View>
        )}
      </Box>
    </VendorShell>
  );
}

export default VendorAnalytics;
