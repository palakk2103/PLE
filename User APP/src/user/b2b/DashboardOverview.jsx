import { useEffect, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { FileText, Activity, CheckCircle, DollarSign, TrendingUp, Users, Award, Package, RefreshCw, ArrowRight, ShoppingBag, BarChart2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Navigate, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { VBarChart, HBarChart, SplitBar } from '../../kit/charts';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { useWalletStore } from '../../shared/store/walletStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { B2BShell, CompanyLogo } from './B2BShell';

const COLORS = ['#D71920', '#D18B4A', '#6366f1', '#10b981', '#f59e0b', '#ef4444'];
const statusVariant = (s) => (['Purchase Order Generated', 'Completed'].includes(s) ? 'success' : ['Awaiting B2B Approval', 'Vendor Selected', 'Approved'].includes(s) ? 'warning' : s === 'Rejected' ? 'danger' : 'default');
const lakh = (v) => (v > 0 ? `₹${(v / 100000).toFixed(1)}L` : '0');

export const Panel = ({ title, icon: Icon, iconColor = '#D71920', right, children }) => (
  <View className="bg-white dark:bg-[#121212] rounded-2xl p-5 border border-gray-100 dark:border-white/10 gap-4">
    <View className="flex-row items-center justify-between gap-2">
      <View className="flex-row items-center gap-2 flex-1">{Icon ? <Icon size={16} color={iconColor} /> : null}<Text className="font-extrabold text-gray-800 dark:text-white text-sm uppercase tracking-wide">{title}</Text></View>
      {right}
    </View>
    {children}
  </View>
);

/** Port of B2BAdmin/pages/DashboardOverview.jsx. Charts are native bars (the web's recharts needs the DOM). */
export function DashboardOverview() {
  const navigate = useNavigate();
  const adminProfile = useB2BAdminStore((s) => s.adminProfile);
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState(null);
  const { balance: walletBalance, fetchWallet } = useWalletStore();

  const load = async (isRefresh = false) => {
    try {
      if (isRefresh) setRefreshing(true); else setLoading(true);
      const res = await api.get('/b2b-user/admin/dashboard');
      const payload = res?.data?.data || res?.data || res;
      if (payload && typeof payload === 'object') setData(payload);
    } catch { toast.error('Failed to load dashboard analytics'); } finally { setLoading(false); setRefreshing(false); }
  };
  useEffect(() => { if (!isEmployee) { load(); fetchWallet(); } }, [isEmployee]); // eslint-disable-line react-hooks/exhaustive-deps

  // The dashboard index sends employees to their RFQs (B2BRoutes' B2BIndexRoute).
  if (isEmployee) return <Navigate to="/b2b-dashboard/rfqs" replace />;

  const cards = data ? [
    ['Total RFQs', data.rfq?.total ?? 0, `${data.rfq?.draft ?? 0} drafts`, FileText, '#D71920', 'bg-red-50', '/b2b-dashboard/rfqs'],
    ['In Progress', data.rfq?.inProgress ?? 0, `${data.rfq?.submitted ?? 0} submitted`, Activity, '#4F46E5', 'bg-indigo-50', '/b2b-dashboard/rfqs'],
    ['Completed RFQs', data.rfq?.completed ?? 0, `${data.rfq?.rejected ?? 0} rejected`, CheckCircle, '#059669', 'bg-emerald-50', '/b2b-dashboard/rfqs'],
    ['Order Confirmations', data.procurement?.totalPOs ?? 0, `${data.procurement?.thisMonthPOs ?? 0} this month`, Package, '#9333EA', 'bg-purple-50', '/b2b-dashboard/purchase-orders'],
    ['Total Spend', formatPrice(data.procurement?.totalSpend || 0), `Avg PO: ${formatPrice(data.procurement?.avgPOValue || 0)}`, DollarSign, '#2563EB', 'bg-blue-50', null],
    ['Employees', data.employees?.total ?? 0, `${data.employees?.active ?? 0} active`, Users, '#D97706', 'bg-amber-50', '/b2b-dashboard/employees'],
    ['Wallet Balance', formatPrice(walletBalance), 'Tap to view wallet page', DollarSign, '#DC2626', 'bg-red-50', '/wallet'],
  ] : [];
  const total = data?.rfq?.total || 0;
  const health = [
    ['Completion Rate', total ? `${Math.round(((data?.rfq?.completed || 0) / total) * 100)}%` : '0%', 'bg-emerald-500', total ? ((data?.rfq?.completed || 0) / total) * 100 : 0],
    ['Active Pipeline', total ? `${Math.round(((data?.rfq?.inProgress || 0) / total) * 100)}%` : '0%', 'bg-indigo-500', total ? ((data?.rfq?.inProgress || 0) / total) * 100 : 0],
    ['Avg PO Value', formatPrice(data?.procurement?.avgPOValue || 0), 'bg-[#D71920]', 100],
  ];
  const ViewAll = ({ to }) => <Pressable onPress={() => navigate(to)} className="flex-row items-center gap-1"><Text className="text-[11px] font-bold text-[#C07A3D]">View all</Text><ArrowRight size={12} color="#C07A3D" /></Pressable>;

  return (
    <B2BShell refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(true)} colors={['#D71920']} />}>
      {loading ? <View className="items-center py-20"><Spinner size={36} color="#D71920" /></View> : (
        <>
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-row items-start gap-3 flex-1">
              <CompanyLogo size={48} />
              <View className="flex-1">
                <Text className="text-[11px] font-bold uppercase tracking-widest text-[#D71920]">Enterprise Dashboard</Text>
                <Text className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">{data?.company?.name || 'RFQ Sourcing'} Analytics</Text>
                <Text className="text-gray-500 text-sm mt-1">Live procurement overview — RFQs, spend, vendors & orders.</Text>
              </View>
            </View>
            <Pressable onPress={() => load(true)} disabled={refreshing} className="flex-row items-center gap-2 px-3 py-2 bg-white border border-gray-200 rounded-xl">
              <RefreshCw size={13} color="#374151" /><Text className="text-xs font-bold text-gray-700">Refresh</Text>
            </Pressable>
          </View>

          {data?.procurement?.thisMonthSpend > 0 ? (
            <LinearGradient colors={['#D71920', '#B51218']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 16, padding: 20, gap: 12 }}>
              <Text className="text-xs font-bold text-white/75 uppercase tracking-wider">This Month Procurement Spend</Text>
              <Text className="text-3xl font-black text-white">{formatPrice(data.procurement.thisMonthSpend)}</Text>
              <Text className="text-xs text-white/70">{data.procurement.thisMonthPOs} order confirmations issued</Text>
              <Pressable onPress={() => navigate('/b2b-dashboard/purchase-orders')} className="self-start flex-row items-center gap-2 bg-white/20 px-4 py-2 rounded-xl"><Text className="text-white text-xs font-bold">View All POs</Text><ArrowRight size={13} color="#FFFFFF" /></Pressable>
            </LinearGradient>
          ) : null}

          <View className="flex-row flex-wrap gap-3">
            {cards.map(([title, value, sub, Icon, color, bg, to]) => (
              <Pressable key={title} disabled={!to} onPress={() => to && navigate(to)} style={{ width: '48%' }} className="bg-white dark:bg-[#121212] rounded-2xl border border-gray-100 dark:border-white/10 p-4">
                <View className={`p-2.5 rounded-xl self-start ${bg} mb-3`}><Icon size={18} color={color} /></View>
                <Text className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">{title}</Text>
                <Text className="font-extrabold text-gray-900 dark:text-white mt-1 text-lg" numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
                <Text className="text-[10px] text-gray-400 font-medium mt-0.5">{sub}</Text>
              </Pressable>
            ))}
          </View>

          <Panel title="Monthly Procurement Activity" icon={BarChart2} right={<View className="bg-red-50 px-2.5 py-1 rounded-full"><Text className="text-xs font-bold text-[#D71920]">Last 6 Months</Text></View>}>
            {(data?.charts?.monthlyTrend || []).length ? (
              <>
                <VBarChart data={data.charts.monthlyTrend} valueKey="RFQs" height={140} sub={(d) => lakh(Number(d.Spend) || 0)} />
                <View className="flex-row gap-4"><View className="flex-row items-center gap-1.5"><View className="w-2.5 h-2.5 rounded-sm bg-[#D71920]" /><Text className="text-[11px] text-gray-500">RFQs</Text></View><View className="flex-row items-center gap-1.5"><View className="w-2.5 h-2.5 rounded-sm bg-indigo-500" /><Text className="text-[11px] text-gray-500">Spend</Text></View></View>
              </>
            ) : <Text className="text-sm text-gray-400 text-center py-6">No activity yet</Text>}
          </Panel>

          <Panel title="RFQ Status Split">
            {(data?.charts?.statusDistribution || []).length ? (
              <>
                <View className="flex-row items-center justify-between"><Text className="text-[9px] text-gray-400 font-bold uppercase">Total</Text><Text className="text-2xl font-black text-gray-800 dark:text-white">{total}</Text></View>
                <SplitBar data={data.charts.statusDistribution} colors={COLORS} />
                <View className="gap-2">
                  {data.charts.statusDistribution.map((item, i) => (
                    <View key={i} className="flex-row items-center justify-between">
                      <View className="flex-row items-center gap-1.5 flex-1"><View className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: COLORS[i % COLORS.length] }} /><Text className="text-xs text-gray-600 font-medium" numberOfLines={1}>{item.name}</Text></View>
                      <Text className="text-xs font-extrabold text-gray-900 dark:text-white">{item.value}</Text>
                    </View>
                  ))}
                </View>
              </>
            ) : <Text className="text-sm text-gray-400 font-medium text-center py-6">No RFQ data</Text>}
          </Panel>

          <Panel title="Vendor Bids Per RFQ" icon={Award}>
            {(data?.charts?.vendorParticipation || []).length
              ? <VBarChart data={data.charts.vendorParticipation} valueKey="Bids" colors={COLORS} height={140} />
              : <Text className="text-sm text-gray-400 font-medium text-center py-6">No bids yet</Text>}
          </Panel>

          <Panel title="Procurement Health" icon={TrendingUp}>
            <View className="gap-3">
              {health.map(([label, value, color, pct]) => (
                <View key={label} className="gap-1.5">
                  <View className="flex-row justify-between"><Text className="text-xs text-gray-500 font-medium">{label}</Text><Text className="text-xs font-extrabold text-gray-900 dark:text-white">{value}</Text></View>
                  <View className="h-1.5 bg-gray-100 rounded-full overflow-hidden"><View className={`h-full rounded-full ${color}`} style={{ width: `${Math.min(pct, 100)}%` }} /></View>
                </View>
              ))}
              <View className="pt-3 border-t border-gray-100 flex-row gap-3">
                <View className="flex-1 bg-gray-50 rounded-xl p-3"><Text className="text-[10px] text-gray-400 font-bold uppercase">Total Spend</Text><Text className="text-sm font-extrabold text-gray-900 mt-0.5">{formatPrice(data?.procurement?.totalSpend || 0)}</Text></View>
                <View className="flex-1 bg-gray-50 rounded-xl p-3"><Text className="text-[10px] text-gray-400 font-bold uppercase">Active Staff</Text><Text className="text-sm font-extrabold text-gray-900 mt-0.5">{data?.employees?.active || 0}</Text></View>
              </View>
            </View>
          </Panel>

          <Panel title="Employee Spend Breakdown" icon={Users} iconColor="#C07A3D">
            {(data?.charts?.employeeSpending || []).length
              ? <HBarChart data={data.charts.employeeSpending} valueKey="spend" format={formatPrice} />
              : <Text className="text-sm text-gray-400 font-medium text-center py-6">No employee spending recorded</Text>}
          </Panel>

          <Panel title="Recent RFQs" icon={FileText} iconColor="#C07A3D" right={<ViewAll to="/b2b-dashboard/rfqs" />}>
            {(data?.recentRFQs || []).length ? data.recentRFQs.map((rfq) => (
              <Pressable key={rfq._id} onPress={() => navigate(`/b2b-dashboard/rfqs/${rfq._id}`)} className="flex-row items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-2">
                <View className="flex-1"><Text className="text-xs font-extrabold text-gray-900 dark:text-white" numberOfLines={1}>{rfq.product}</Text><Text className="text-[10px] text-gray-400 font-mono">{rfq.rfqId} · {rfq.quantity} units</Text></View>
                <Badge variant={statusVariant(rfq.status)} textClassName="text-[9px]">{rfq.status}</Badge>
              </Pressable>
            )) : <View className="items-center py-8"><FileText size={30} color="#D1D5DB" /><Text className="text-xs text-gray-400 font-medium mt-2">No RFQs yet</Text></View>}
          </Panel>

          <Panel title="Recent Order Confirmations" icon={ShoppingBag} iconColor="#C07A3D" right={<ViewAll to="/b2b-dashboard/purchase-orders" />}>
            {(data?.recentPOs || []).length ? data.recentPOs.map((po) => (
              <View key={po._id} className="flex-row items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-2">
                <View className="flex-1"><Text className="text-xs font-extrabold text-gray-900 dark:text-white" numberOfLines={1}>{po.product}</Text><Text className="text-[10px] text-gray-400">{po.poNumber} · {po.vendorName}</Text></View>
                <View className="items-end"><Text className="text-xs font-extrabold text-[#C07A3D]">{formatPrice(po.total)}</Text><Text className="text-[10px] text-gray-400">{po.status}</Text></View>
              </View>
            )) : (
              <View className="items-center py-8"><Package size={30} color="#D1D5DB" /><Text className="text-xs text-gray-400 font-medium mt-2">No order confirmations yet</Text><Text className="text-[10px] text-gray-400 mt-1">Approve an RFQ to generate your first PO</Text></View>
            )}
          </Panel>
        </>
      )}
    </B2BShell>
  );
}

export default DashboardOverview;
