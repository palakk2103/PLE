import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Search, Plus, Eye, Edit3, XCircle, MessageCircle, TrendingUp, Inbox, RefreshCw, Download, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Navigate, useNavigate } from '../../router';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField, Select } from '../../kit/form';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { B2BShell, CompanyLogo } from './B2BShell';
import { Card, Empty, Pager, shareCsv } from './purchaseUi';

const PAGE = 10;
const STATUS_OPTIONS = [
  ['all', 'All Statuses'], ['Draft', 'Draft'], ['Submitted', 'Submitted'], ['Under Review', 'Under Review'], ['Sent To Vendors', 'Sent To Vendors'],
  ['Quotations Received', 'Quotations Received'], ['Vendor Evaluation', 'Vendor Evaluation'], ['Vendor Negotiation', 'Vendor Negotiation'], ['Vendor Selected', 'Vendor Selected'],
  ['Awaiting B2B Approval', 'Awaiting Approval'], ['Pending Admin Approval', 'Pending Admin Approval'], ['Pending Vendor', 'Pending Vendor (Direct)'], ['Negotiating', 'Negotiating (Direct)'],
  ['Vendor Accepted', 'Vendor Accepted (Direct)'], ['PO Generated', 'PO Generated'], ['Completed', 'Completed'], ['Rejected', 'Rejected'],
].map(([value, label]) => ({ value, label }));
const DATE_OPTIONS = [{ value: 'all', label: 'All Time' }, { value: 'today', label: 'Today' }, { value: 'week', label: 'Last 7 Days' }, { value: 'month', label: 'Last 30 Days' }];
export const RFQ_STATUS_VARIANT = {
  Draft: 'default', Submitted: 'warning', 'Under Review': 'info', 'Under Super Admin Review': 'info', 'Negotiation In Progress': 'info', Approved: 'success',
  'Sent To Vendors': 'success', 'Quotation Received': 'info', 'Quotations Received': 'info', 'Vendor Evaluation': 'info', 'Vendor Negotiation': 'warning',
  'Vendor Selected': 'success', 'Awaiting B2B Confirmation': 'warning', 'Awaiting B2B Approval': 'warning', 'Purchase Order Generated': 'success', 'PO Generated': 'success',
  'Pending Admin Approval': 'warning', 'Pending Vendor': 'warning', 'Vendor Accepted': 'success', Negotiating: 'info', Completed: 'success', Rejected: 'danger',
};
const pick = (res, keys) => {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.data)) return res.data;
  for (const k of keys) {
    const v = k.split('.').reduce((o, p) => o?.[p], res);
    if (Array.isArray(v)) return v;
  }
  return [];
};

/** The RFQ sourcing centre (B2BAdmin/pages/RFQs.jsx). Also mounted at /rfqs for business buyers. */
function RFQsBody() {
  const navigate = useNavigate();
  const [rfqs, setRfqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [page, setPage] = useState(1);

  const fetchRFQs = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true); else setRefreshing(true);
      const [std, dir, usr] = await Promise.all([
        api.get('/b2b-user/admin/rfq', { skipErrorToast: true }).catch(() => ({ data: [] })),
        api.get('/b2b-user/employee/direct-rfq', { skipErrorToast: true }).catch(() => ({ data: [] })),
        api.get('/user/rfq', { skipErrorToast: true }).catch(() => ({ data: [] })),
      ]);
      const standard = pick(std, ['data.rfqs', 'data.data', 'data.data.rfqs']).filter((r) => !r.rfqId?.startsWith('DRFQ-'));
      const direct = pick(dir, ['data.data']).map((d) => ({ ...d, isDirect: true, rfqId: d.directRfqId, customProductName: d.customProductName || 'Direct RFQ Product', category: 'Direct Sourcing', createdByAdminId: null }));
      const user = pick(usr, ['data.rfqs', 'data.data', 'data.data.rfqs']).map((u) => ({ ...u, rfqId: u.rfqId || `RFQ-${u._id}`, customProductName: u.customProductName || u.productId?.name || 'Wholesale Request', category: u.category || 'General Sourcing', status: u.status || 'Pending' }));
      const all = [...standard, ...direct];
      const ids = new Set(all.map((r) => String(r._id)));
      all.push(...user.filter((r) => !ids.has(String(r._id))));
      all.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setRfqs(all);
    } catch { if (!silent) toast.error('Failed to load RFQs'); } finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => {
    fetchRFQs();
    const socket = socketService.getSocket();
    const onUpdate = () => fetchRFQs(true);
    socket?.on('status_update', onUpdate);
    socket?.on('rfq_status_changed', onUpdate);
    const poll = setInterval(() => fetchRFQs(true), 30000);
    return () => { socket?.off('status_update', onUpdate); socket?.off('rfq_status_changed', onUpdate); clearInterval(poll); };
  }, [fetchRFQs]);

  // Same rules as the server (see the web RFQs page).
  const canWithdraw = (r) => {
    if (r.isDirect) return false;
    if (r.conversation?.raisedBySuperAdmin) return !['Awaiting B2B Approval', 'Purchase Order Generated', 'Completed', 'Rejected'].includes(r.status);
    if (['Submitted', 'Under Super Admin Review'].includes(r.status)) return true;
    return r.targetType === 'vendor' && r.status === 'Sent To Vendors';
  };
  const withdraw = async (id) => {
    const cancelOnly = !!rfqs.find((x) => x._id === id)?.conversation?.raisedBySuperAdmin;
    try {
      const res = await api.post(`/b2b-user/admin/rfq/${id}/withdraw`);
      if (res.success || res.data) { toast.success(cancelOnly ? 'RFQ cancelled.' : 'RFQ successfully withdrawn to Draft'); fetchRFQs(); }
    } catch (e) { toast.error(e.response?.data?.message || 'Failed to withdraw RFQ'); }
  };

  const filtered = useMemo(() => {
    let list = rfqs;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((r) => String(r.rfqId || '').toLowerCase().includes(q) || (r.customProductName || '').toLowerCase().includes(q) || (r.category || '').toLowerCase().includes(q) || (r.productId?.name || '').toLowerCase().includes(q));
    }
    if (status !== 'all') {
      list = list.filter((r) => (status === 'PO Generated' ? ['PO Generated', 'Purchase Order Generated'].includes(r.status) : r.status === status));
    }
    if (dateFilter !== 'all') {
      const d = new Date();
      if (dateFilter === 'today') d.setHours(0, 0, 0, 0);
      if (dateFilter === 'week') d.setDate(d.getDate() - 7);
      if (dateFilter === 'month') d.setMonth(d.getMonth() - 1);
      list = list.filter((r) => new Date(r.createdAt) >= d);
    }
    return list;
  }, [rfqs, query, status, dateFilter]);
  useEffect(() => { setPage(1); }, [query, status, dateFilter]);

  const openDetail = (row) => {
    const b2bToken = sessionStorage.getItem('b2bAdminToken') || localStorage.getItem('b2bAdminToken');
    if (row.isDirect) navigate(`/b2b-dashboard/direct-rfqs/${row._id}`);
    else if (b2bToken || row.companyId) navigate(`/b2b-dashboard/rfqs/${row._id}`);
    else navigate(`/rfq/${row._id}`);
  };
  const exportCsv = async () => {
    if (!filtered.length) { toast.error('No data to export'); return; }
    try {
      await shareCsv(filtered, [
        { label: 'RFQ Number', accessor: (r) => r.rfqId }, { label: 'Title', accessor: (r) => r.productId?.name || r.customProductName },
        { label: 'Category', accessor: (r) => r.category }, { label: 'Quantity', accessor: (r) => r.quantity }, { label: 'Target Rate', accessor: (r) => r.targetPrice },
        { label: 'Status', accessor: (r) => r.status }, { label: 'Bids Received', accessor: (r) => r.quotations?.length || 0 }, { label: 'Created Date', accessor: (r) => r.createdAt },
      ], 'b2b_rfqs_list');
    } catch { toast.error('Export failed'); }
  };
  const creator = (r) => {
    if (r.isDirect) return r.employeeId?.name ? `${r.employeeId.name} (Employee)` : 'Employee';
    if (r.conversation?.raisedBySuperAdmin) return `${r.conversation.initiatedBy?.name} (Super Admin) · For ${r.conversation.targetName}`;
    if (r.createdByAdminId) return r.createdByAdminId?.name ? `${r.createdByAdminId.name} (Admin)` : 'B2B Admin';
    return r.createdByEmployeeId?.name ? `${r.createdByEmployeeId.name} (Employee)` : 'Employee';
  };
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);

  return (
    <>
      <View className="gap-3">
        <View className="flex-row items-center gap-2"><CompanyLogo size={32} rounded={8} /><Text className="text-2xl font-black text-gray-900 dark:text-white tracking-tight flex-1">RFQ Sourcing Center</Text></View>
        <Text className="text-sm text-gray-500">Submit Requests for Quotation, track vendor bids, and place orders.</Text>
        <View className="flex-row gap-2">
          <Pressable onPress={() => fetchRFQs(true)} disabled={refreshing} className="flex-row items-center gap-1.5 px-3 py-2.5 bg-white border border-gray-200 rounded-xl"><RefreshCw size={14} color={refreshing ? '#D71920' : '#374151'} /><Text className="text-xs font-bold text-gray-700">{refreshing ? 'Refreshing...' : 'Refresh'}</Text></Pressable>
          <Pressable onPress={() => navigate('/b2b-dashboard/rfqs/new')} className="flex-1 flex-row items-center justify-center gap-1.5 px-4 py-2.5 bg-[#D71920] rounded-xl"><Plus size={15} color="#FFFFFF" /><Text className="text-white text-sm font-bold">Create RFQ</Text></Pressable>
        </View>
      </View>
      <Card className="p-4 gap-3">
        <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search RFQs by Title, ID, Category..." />
        <View className="flex-row gap-2">
          <View className="flex-1"><Select value={status} onChange={setStatus} options={STATUS_OPTIONS} title="Status" /></View>
          <View className="flex-1"><Select value={dateFilter} onChange={setDateFilter} options={DATE_OPTIONS} title="Date" /></View>
        </View>
        <Pressable onPress={exportCsv} className="self-end flex-row items-center gap-1.5 px-3 py-1.5 bg-green-600 rounded-lg"><Download size={13} color="#FFFFFF" /><Text className="text-white text-xs font-semibold">Export CSV</Text></Pressable>
        {loading ? <Empty><Text className="text-gray-500 font-bold">Loading RFQs...</Text></Empty> : !filtered.length ? (
          <View className="items-center py-14 border border-dashed border-gray-200 rounded-xl px-6">
            <Inbox size={44} color="#D1D5DB" />
            <Text className="font-extrabold text-sm text-gray-800 mt-3">No RFQs Found</Text>
            <Text className="text-xs text-gray-400 mt-1 text-center">Get started by creating a new Request for Quotation to source bids from platform vendors.</Text>
          </View>
        ) : shown.map((r) => {
          const recommended = ['Awaiting B2B Approval', 'Vendor Selected', 'Purchase Order Generated', 'Completed'].includes(r.status);
          return (
            <Pressable key={`${r.isDirect ? 'd' : 's'}-${r._id}`} onPress={() => openDetail(r)} className="border border-gray-100 rounded-xl p-3 gap-2">
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1">
                  <Text className="font-mono font-bold text-gray-900 dark:text-white">{r.rfqId}</Text>
                  <View className="flex-row items-center gap-1.5 flex-wrap">
                    <Text className="font-semibold text-gray-800 dark:text-gray-200 text-sm">{r.productId?.name || r.customProductName || 'Custom Request'}</Text>
                    {r.isDirect ? <View className="bg-amber-100 px-1.5 py-0.5 rounded"><Text className="text-amber-800 text-[10px] font-bold">Direct</Text></View> : null}
                  </View>
                  <Text className="text-[10px] text-gray-400 font-bold uppercase">{r.category || 'General'}</Text>
                </View>
                <Badge variant={RFQ_STATUS_VARIANT[r.status] || 'default'} textClassName="text-[10px]">{r.status}</Badge>
              </View>
              <View className="flex-row items-center justify-between flex-wrap gap-2">
                <Text className="text-xs text-gray-600">{creator(r)} · {new Date(r.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                <View className={`px-2 py-0.5 rounded-full ${recommended ? 'bg-emerald-100' : 'bg-gray-100'}`}><Text className={`text-xs font-extrabold ${recommended ? 'text-emerald-800' : 'text-gray-500'}`}>Quotation {recommended ? 'Available' : 'Pending'}</Text></View>
              </View>
              <View className="flex-row gap-2 pt-1 border-t border-gray-100">
                <Pressable onPress={() => openDetail(r)} className="p-2 rounded-lg bg-primary-50" accessibilityLabel="View RFQ"><Eye size={15} color="#950A0A" /></Pressable>
                {r.status === 'Draft' ? <Pressable onPress={() => navigate(`/b2b-dashboard/rfqs/${r._id}/edit`)} className="p-2 rounded-lg bg-green-50" accessibilityLabel="Edit Draft"><Edit3 size={15} color="#16A34A" /></Pressable> : null}
                {canWithdraw(r) ? <Pressable onPress={() => withdraw(r._id)} className="p-2 rounded-lg bg-red-50" accessibilityLabel={r.conversation?.raisedBySuperAdmin ? 'Cancel RFQ' : 'Withdraw RFQ'}><XCircle size={15} color="#DC2626" /></Pressable> : null}
                <Pressable onPress={() => navigate(r.isDirect ? `/b2b-dashboard/direct-rfqs/${r._id}` : `/b2b-dashboard/rfqs/${r._id}?tab=discussion`)} className="p-2 rounded-lg bg-blue-50" accessibilityLabel="Discussion Panel"><MessageCircle size={15} color="#2563EB" /></Pressable>
                {r.status === 'Awaiting B2B Approval' ? <Pressable onPress={() => navigate(`/b2b-dashboard/rfqs/${r._id}?tab=quotations`)} className="p-2 rounded-lg bg-amber-50" accessibilityLabel="Review Recommendation"><TrendingUp size={15} color="#D97706" /></Pressable> : null}
              </View>
            </Pressable>
          );
        })}
        {filtered.length > PAGE ? <Pager page={page} pages={pages} total={filtered.length} onChange={setPage} /> : null}
      </Card>
    </>
  );
}

/** /b2b-dashboard/rfqs */
export function B2BRFQs() {
  return <B2BShell><RFQsBody /></B2BShell>;
}

/** /rfqs (UserApp/pages/RFQList.jsx): the same page inside the store layout. */
export function RFQList() {
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isB2BSession = useB2BAdminStore((state) => state.isAuthenticated);
  const isB2BUser = isB2BSession || ['b2bAdmin', 'b2bEmployee'].includes(user?.role) || user?.isEmployee;
  // This is the business RFQ screen; a B2C customer's requests live on their own page.
  if (!isB2BUser) return <Navigate to="/consumer-rfqs" replace />;
  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-3 bg-white dark:bg-zinc-950 border-b border-gray-200 flex-row items-center gap-2">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <Text className="text-lg font-bold text-gray-800 dark:text-white">RFQs</Text>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}><RFQsBody /></ScrollView>
    </Screen>
  );
}
