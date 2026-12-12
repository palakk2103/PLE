import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, TextInput, View } from 'react-native';
import { Search, Eye, FileText, Download } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { Empty, Pager, shareCsv } from '../components/ui';
import { formatPrice } from '../../shared/utils/helpers';
import { useVendorB2BStore } from '../../modules/Vendor/store/vendorB2BStore';
import { ENQUIRY_STATUS, PRIORITY, Tag } from './shared';

const PAGE = 10;

/** Port of Vendor/pages/b2b/B2BEnquiries: RFQs PLE's B2B desk sent to this seller. */
export function VendorB2BEnquiries() {
  const navigate = useNavigate();
  const { enquiries, isLoading, fetchEnquiries } = useVendorB2BStore();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { fetchEnquiries(); }, [fetchEnquiries]);

  const filtered = useMemo(() => {
    let list = enquiries;
    const q = search.toLowerCase();
    if (q) {
      list = list.filter((e) => [e.enquiryNumber, e.buyer.name, e.buyer.company, e.buyer.email].some((v) => String(v || '').toLowerCase().includes(q))
        || e.products.some((p) => p.name.toLowerCase().includes(q)));
    }
    if (status !== 'all') list = list.filter((e) => e.status === status);
    if (priority !== 'all') list = list.filter((e) => e.priority === priority);
    if (dateFilter !== 'all') {
      const from = new Date();
      if (dateFilter === 'today') from.setHours(0, 0, 0, 0);
      else if (dateFilter === 'week') from.setDate(from.getDate() - 7);
      else from.setMonth(from.getMonth() - 1);
      list = list.filter((e) => new Date(e.createdAt) >= from);
    }
    return list;
  }, [enquiries, search, status, priority, dateFilter]);
  useEffect(() => setPage(1), [search, status, priority, dateFilter]);

  const count = (s) => enquiries.filter((e) => e.status === s).length;
  const stats = [
    ['Total', enquiries.length, 'text-gray-800 dark:text-white'], ['New', count('new'), 'text-blue-600'], ['Responded', count('responded'), 'text-indigo-600'],
    ['Quoted', count('quoted'), 'text-amber-600'], ['Accepted', count('accepted'), 'text-green-600'], ['Rejected', count('rejected'), 'text-red-600'], ['Expired', count('expired'), 'text-gray-500'],
  ];
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);

  const exportCsv = () => shareCsv(filtered, [
    { label: 'Enquiry #', accessor: (r) => r.enquiryNumber },
    { label: 'Buyer', accessor: (r) => r.buyer.name },
    { label: 'Company', accessor: (r) => r.buyer.company },
    { label: 'Email', accessor: (r) => r.buyer.email },
    { label: 'Products', accessor: (r) => r.products.map((p) => p.name).join(', ') },
    { label: 'Priority', accessor: (r) => r.priority },
    { label: 'Est. Value', accessor: (r) => formatPrice(r.totalEstimatedValue) },
    { label: 'Status', accessor: (r) => r.status },
    { label: 'Date', accessor: (r) => new Date(r.createdAt).toLocaleDateString() },
  ], 'b2b-enquiries');

  const onRefresh = async () => { setRefreshing(true); await fetchEnquiries(); setRefreshing(false); };
  const filtersOn = search || status !== 'all' || priority !== 'all';

  return (
    <VendorShell title="B2B Enquiries" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      right={<Pressable onPress={exportCsv} hitSlop={8} className="p-2 rounded-full" accessibilityLabel="Export"><Download size={18} color="#6B7280" /></Pressable>}>
      <Text className="text-xs text-gray-500">Manage buyer enquiries and quotation requests</Text>
      <View className="flex-row flex-wrap gap-2">
        {stats.map(([label, value, color]) => (
          <View key={label} style={{ width: '23%' }} className="p-2 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5">
            <Text className="text-[9px] font-bold uppercase text-gray-400">{label}</Text>
            <Text className={`text-base font-extrabold ${color}`}>{value}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row items-center gap-2 px-3 h-11 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10">
        <Search size={16} color="#9CA3AF" />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search by ID, buyer, company, product..." placeholderTextColor="#9CA3AF" className="flex-1 text-sm text-gray-800 dark:text-white" />
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={status} onChange={setStatus} title="Status" options={[{ value: 'all', label: 'All Status' }, ...Object.entries(ENQUIRY_STATUS).map(([value, [label]]) => ({ value, label }))]} /></View>
        <View className="flex-1"><Select value={priority} onChange={setPriority} title="Priority" options={[{ value: 'all', label: 'All Priority' }, ...Object.entries(PRIORITY).map(([value, [label]]) => ({ value, label }))]} /></View>
      </View>
      <Select value={dateFilter} onChange={setDateFilter} title="Date" options={[{ value: 'all', label: 'All Time' }, { value: 'today', label: 'Today' }, { value: 'week', label: 'Last 7 Days' }, { value: 'month', label: 'Last 30 Days' }]} />

      {isLoading && !enquiries.length ? (
        <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading enquiries...</Text></View>
      ) : !filtered.length ? (
        <Empty title="No enquiries found" body={filtersOn ? 'Try adjusting your filters' : 'B2B buyer enquiries will appear here'} />
      ) : (
        <>
          {shown.map((e) => {
            const qty = e.products.reduce((s, p) => s + p.qty, 0);
            return (
              <Pressable key={e.id} onPress={() => navigate(`/vendor/b2b-enquiries/${e.id}`)} className="p-3.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-2">
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 min-w-0">
                    <Text className="text-[11px] font-mono font-bold text-[#AE020B]">{e.enquiryNumber}</Text>
                    <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{e.buyer.name}</Text>
                    <Text className="text-[11px] text-gray-500" numberOfLines={1}>{e.buyer.company}</Text>
                  </View>
                  <View className="items-end gap-1"><Tag map={ENQUIRY_STATUS} value={e.status} /><Tag map={PRIORITY} value={e.priority} /></View>
                </View>
                <View className="flex-row">
                  <View className="flex-1"><Text className="text-[10px] text-gray-400">Products</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">{e.products.length} product{e.products.length !== 1 ? 's' : ''} · {qty} units</Text></View>
                  <View className="flex-1"><Text className="text-[10px] text-gray-400">Est. Value</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">{formatPrice(e.totalEstimatedValue)}</Text></View>
                  <View><Text className="text-[10px] text-gray-400">Date</Text><Text className="text-xs text-gray-700 dark:text-gray-300">{new Date(e.createdAt).toLocaleDateString()}</Text></View>
                </View>
                <View className="flex-row gap-2">
                  <Pressable onPress={() => navigate(`/vendor/b2b-enquiries/${e.id}`)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-200 dark:border-white/10"><Eye size={13} color="#4B5563" /><Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Details</Text></Pressable>
                  {e.status === 'new' || e.status === 'responded' ? (
                    <Pressable onPress={() => navigate(`/vendor/b2b-enquiries/${e.id}/create-quote`)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg bg-[#AE020B]"><FileText size={13} color="#FFFFFF" /><Text className="text-[11px] font-bold text-white">Create Quote</Text></Pressable>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
          <Pager page={page} pages={pages} onChange={setPage} />
        </>
      )}
    </VendorShell>
  );
}

export default VendorB2BEnquiries;
