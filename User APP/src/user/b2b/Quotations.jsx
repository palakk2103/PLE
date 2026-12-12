import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Search, Eye, TrendingUp, Download } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { B2BShell, CompanyLogo } from './B2BShell';
import { Card, Empty, Pager, shareCsv } from './purchaseUi';

const PAGE = 10;

/** Port of B2BAdmin/pages/Quotations.jsx: every vendor bid across the company's RFQs. */
export function Quotations() {
  const navigate = useNavigate();
  const [rfqs, setRfqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    (async () => {
      try { const res = await api.get('/b2b-user/admin/rfq'); if (res?.data) setRfqs(Array.isArray(res.data) ? res.data : []); }
      catch { toast.error('Failed to load RFQs'); } finally { setLoading(false); }
    })();
  }, []);

  const all = useMemo(() => rfqs.flatMap((r) => (r.quotations || []).map((q) => ({
    id: q._id, rfqDbId: r._id, rfqId: r.rfqId, productName: r.productId?.name || r.customProductName || 'Custom Request',
    vendorName: q.vendorName, unitPrice: q.unitPrice, totalPrice: q.totalPrice, deliveryTime: q.deliveryTime, warranty: q.warranty, status: q.status,
  }))), [rfqs]);
  const filtered = useMemo(() => {
    if (!query) return all;
    const q = query.toLowerCase();
    return all.filter((x) => String(x.rfqId).toLowerCase().includes(q) || String(x.vendorName || '').toLowerCase().includes(q) || x.productName.toLowerCase().includes(q));
  }, [all, query]);
  useEffect(() => { setPage(1); }, [query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  const exportCsv = async () => {
    if (!filtered.length) { toast.error('No data to export'); return; }
    try {
      await shareCsv(filtered, [
        { label: 'RFQ ID', accessor: (r) => r.rfqId }, { label: 'Product', accessor: (r) => r.productName }, { label: 'Vendor', accessor: (r) => r.vendorName },
        { label: 'Unit Price', accessor: (r) => r.unitPrice }, { label: 'Total Bid', accessor: (r) => r.totalPrice }, { label: 'Delivery Time', accessor: (r) => r.deliveryTime },
        { label: 'Warranty', accessor: (r) => r.warranty }, { label: 'Bid Status', accessor: (r) => r.status },
      ], 'b2b_quotations_list');
    } catch { toast.error('Export failed'); }
  };

  return (
    <B2BShell>
      <View className="gap-2">
        <View className="flex-row items-center gap-2"><CompanyLogo size={32} rounded={8} /><Text className="text-2xl font-black text-gray-900 dark:text-white tracking-tight">Quotations Registry</Text></View>
        <Text className="text-sm text-gray-500">Global index of quotations submitted by platform vendors for your RFQ campaigns.</Text>
      </View>
      <Card className="p-4 gap-3">
        <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by RFQ ID, Vendor, Product..." />
        <Pressable onPress={exportCsv} className="self-end flex-row items-center gap-1.5 px-3 py-1.5 bg-green-600 rounded-lg"><Download size={13} color="#FFFFFF" /><Text className="text-white text-xs font-semibold">Export CSV</Text></Pressable>
        {loading ? <Empty><Text className="text-gray-500 font-bold">Loading bids data...</Text></Empty> : !filtered.length ? (
          <View className="items-center py-14 border border-dashed border-gray-200 rounded-xl px-6">
            <TrendingUp size={44} color="#D1D5DB" />
            <Text className="font-extrabold text-sm text-gray-800 mt-3">No Bids Received Yet</Text>
            <Text className="text-xs text-gray-400 mt-1 text-center">Quotations submitted by vendors for dispatched RFQs will be compiled here.</Text>
          </View>
        ) : filtered.slice((page - 1) * PAGE, page * PAGE).map((x) => (
          <Pressable key={x.id} onPress={() => navigate(`/b2b-dashboard/rfqs/${x.rfqDbId}`)} className="border border-gray-100 rounded-xl p-3 gap-2">
            <View className="flex-row justify-between gap-2">
              <View className="flex-1"><Text className="font-mono font-bold text-gray-900 dark:text-white">{x.rfqId}</Text><Text className="text-[10px] text-gray-400 font-semibold">{x.productName}</Text></View>
              <Badge variant={x.status === 'Selected' ? 'success' : x.status === 'Rejected' ? 'danger' : 'warning'} textClassName="text-[10px]">{x.status}</Badge>
            </View>
            <Text className="font-bold text-gray-800 dark:text-gray-200">{x.vendorName}</Text>
            <View className="flex-row flex-wrap gap-y-1">
              {[['Unit Rate', formatPrice(x.unitPrice)], ['Total Bid', formatPrice(x.totalPrice)], ['Delivery', x.deliveryTime || '—'], ['Warranty', x.warranty || 'Standard']].map(([k, v]) => (
                <View key={k} style={{ width: '50%' }}><Text className="text-[10px] uppercase text-gray-400">{k}</Text><Text className={`text-xs font-semibold ${k === 'Total Bid' ? 'text-[#C07A3D] font-extrabold' : 'text-gray-700'}`}>{v}</Text></View>
              ))}
            </View>
            <Pressable onPress={() => navigate(`/b2b-dashboard/rfqs/${x.rfqDbId}?tab=quotations`)} className="self-start flex-row items-center gap-1.5 px-3 py-1.5 bg-primary-50 rounded-lg"><Eye size={13} color="#950A0A" /><Text className="text-xs font-bold text-primary-600">Inspect Bid</Text></Pressable>
          </Pressable>
        ))}
        {filtered.length > PAGE ? <Pager page={page} pages={pages} total={filtered.length} onChange={setPage} /> : null}
      </Card>
    </B2BShell>
  );
}

export default Quotations;
