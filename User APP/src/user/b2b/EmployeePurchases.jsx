import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Search, ShoppingBag, CreditCard, RotateCcw, TrendingUp, ChevronRight, Download } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import { getEmployeePurchaseSummary } from '../../modules/B2BAdmin/services/b2bAdminService';
import { B2BShell } from './B2BShell';
import { money, fmtDate, StatCard, StatGrid, StatusPill, Pager, Card, Empty, PageTitle, shareCsv } from './purchaseUi';

const SORTS = [['netSpent', 'Net spend'], ['totalOrders', 'Orders'], ['lastOrderAt', 'Last order'], ['name', 'Name']];
const SORT_OPTIONS = SORTS.flatMap(([v, l]) => [
  { value: `${v}:desc`, label: `${l} ${v === 'name' ? '(Z–A)' : '(high → low)'}` },
  { value: `${v}:asc`, label: `${l} ${v === 'name' ? '(A–Z)' : '(low → high)'}` },
]);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== ''));

/** Port of B2BAdmin/pages/EmployeePurchases.jsx */
export function EmployeePurchases() {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ search: '', from: '', to: '', status: '', sortBy: 'netSpent', order: 'desc' });
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => { const t = setTimeout(() => { setFilters((f) => ({ ...f, search })); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);
  // Only the latest request may update the screen.
  const latest = useRef(0);
  const load = useCallback(async () => {
    const id = ++latest.current;
    setLoading(true);
    try {
      const res = await getEmployeePurchaseSummary(clean({ ...filters, page, limit: 20 }));
      if (id === latest.current) { setData(res.data); setError(null); }
    } catch (err) {
      if (id === latest.current) { const m = err.response?.data?.message || 'Could not load employee purchases. Please try again.'; setError(m); toast.error(m); }
    } finally { if (id === latest.current) setLoading(false); }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);
  const setFilter = (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); };

  const exportCsv = async () => {
    try {
      const res = await getEmployeePurchaseSummary(clean({ ...filters, page: 1, limit: 100 }));
      const rows = res.data?.items || [];
      if (!rows.length) { toast.error('Nothing to export'); return; }
      await shareCsv(rows, [
        { label: 'Employee', accessor: (r) => r.employee.name },
        { label: 'Email', accessor: (r) => r.employee.email },
        { label: 'Department', accessor: (r) => r.employee.department || '' },
        { label: 'Designation', accessor: (r) => r.employee.designation || '' },
        { label: 'Status', accessor: (r) => (r.employee.isActive === false ? 'Inactive' : 'Active') },
        { label: 'Orders', accessor: (r) => r.stats.totalOrders },
        { label: 'Placed', accessor: (r) => r.stats.placedOrders },
        { label: 'Cancelled', accessor: (r) => r.stats.cancelledOrders },
        { label: 'Items Purchased', accessor: (r) => r.stats.itemsPurchased },
        { label: 'Gross Spend', accessor: (r) => r.stats.grossSpent },
        { label: 'Paid From Wallet', accessor: (r) => r.stats.walletSpent },
        { label: 'Returns', accessor: (r) => r.stats.totalReturns },
        { label: 'Refunded', accessor: (r) => r.stats.refundedAmount },
        { label: 'Net Spend', accessor: (r) => r.stats.netSpent },
        { label: 'Wallet Balance', accessor: (r) => r.employee.b2bWalletBalance || 0 },
        { label: 'Last Order', accessor: (r) => (r.stats.lastOrderAt ? new Date(r.stats.lastOrderAt).toISOString().slice(0, 10) : '') },
      ], 'employee-purchases');
    } catch { toast.error('Export failed'); }
  };

  const totals = data?.totals;
  const rows = data?.items || [];
  return (
    <B2BShell>
      <View className="gap-3">
        <PageTitle title="Employee Purchases" sub="What each employee has bought, returned and spent from their wallet." />
        <Pressable onPress={exportCsv} className="self-start flex-row items-center gap-2 px-4 py-2 border border-gray-200 rounded-lg bg-white"><Download size={14} color="#374151" /><Text className="text-sm font-medium text-gray-700">Export CSV</Text></Pressable>
      </View>
      <StatGrid>
        <StatCard label="Net spend" icon={TrendingUp} value={money(totals?.netSpent)} hint={`${money(totals?.grossSpent)} gross − ${money(totals?.refundedAmount)} refunded`} />
        <StatCard label="Orders placed" icon={ShoppingBag} value={totals?.placedOrders ?? 0} hint={`${totals?.cancelledOrders ?? 0} cancelled (not counted)`} />
        <StatCard label="Paid from wallets" icon={CreditCard} value={money(totals?.walletSpent)} hint={`${money(totals?.walletBalanceRemaining)} still in wallets`} />
        <StatCard label="Returns" icon={RotateCcw} value={totals?.totalReturns ?? 0} hint={`${money(totals?.refundedAmount)} refunded`} />
      </StatGrid>
      <Card>
        <View className="p-4 gap-3 border-b border-gray-100">
          <TextField icon={Search} value={search} onChangeText={setSearch} placeholder="Search by name, email, department…" />
          <View className="flex-row gap-2">
            <View className="flex-1"><Text className="text-xs text-gray-500 mb-1">From</Text><DateInput value={filters.from} onChange={(v) => setFilter('from', v)} clearable /></View>
            <View className="flex-1"><Text className="text-xs text-gray-500 mb-1">To</Text><DateInput value={filters.to} onChange={(v) => setFilter('to', v)} clearable /></View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Select value={filters.status} onChange={(v) => setFilter('status', v)} options={[{ value: '', label: 'All employees' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} title="Employee status" /></View>
            <View className="flex-1"><Select value={`${filters.sortBy}:${filters.order}`} onChange={(v) => { const [sortBy, order] = v.split(':'); setFilters((f) => ({ ...f, sortBy, order })); setPage(1); }} options={SORT_OPTIONS} title="Sort" /></View>
          </View>
        </View>
        {loading && !rows.length ? <Empty>Loading…</Empty> : null}
        {!loading && error ? <Empty><Text className="text-sm text-gray-500 text-center">{error} <Text onPress={load} className="text-sm text-[#D71920] font-medium">Retry</Text></Text></Empty> : null}
        {!loading && !error && !rows.length ? <Empty>No employees match these filters.</Empty> : null}
        {rows.map(({ employee: e, stats: s }, i) => (
          <Pressable key={e._id} onPress={() => navigate(`/b2b-dashboard/employees/${e._id}`)} className={`p-4 gap-3 ${i ? 'border-t border-gray-100' : ''}`}>
            <View className="flex-row items-center gap-3">
              <View className="w-9 h-9 rounded-full bg-red-50 items-center justify-center"><Text className="text-[#D71920] font-bold text-xs">{(e.name || '?').split(' ').map((p) => p[0]).join('').slice(0, 2).toUpperCase()}</Text></View>
              <View className="flex-1">
                <Text className="font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{e.name}</Text>
                <Text className="text-xs text-gray-500" numberOfLines={1}>{[e.department, e.designation].filter(Boolean).join(' · ') || e.email}</Text>
              </View>
              {e.isActive === false ? <StatusPill value="inactive" /> : null}
              <ChevronRight size={16} color="#9CA3AF" />
            </View>
            <View className="flex-row flex-wrap gap-y-2">
              {[
                ['Orders', String(s.placedOrders), s.cancelledOrders > 0 ? `${s.cancelledOrders} cancelled` : null],
                ['Net spend', money(s.netSpent)],
                ['From wallet', money(s.walletSpent)],
                ['Returns', String(s.totalReturns), [s.refundedAmount > 0 ? money(s.refundedAmount) : null, s.pendingRefunds > 0 ? `${s.pendingRefunds} refund pending` : null].filter(Boolean).join(' · ') || null],
                ['Wallet balance', money(e.b2bWalletBalance)],
                ['Last order', fmtDate(s.lastOrderAt)],
              ].map(([k, v, sub]) => (
                <View key={k} style={{ width: '33%' }}>
                  <Text className="text-[10px] uppercase tracking-wide text-gray-500">{k}</Text>
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white">{v}</Text>
                  {sub ? <Text className="text-[10px] text-gray-500">{sub}</Text> : null}
                </View>
              ))}
            </View>
          </Pressable>
        ))}
        <Pager page={data?.page} pages={data?.pages} total={data?.total} onChange={setPage} />
      </Card>
    </B2BShell>
  );
}

export default EmployeePurchases;
