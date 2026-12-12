import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, MessageSquare, MessageCircle, HelpCircle, CheckCircle, XCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty } from '../components/ui';
import api from '../../shared/utils/api';

const STATUSES = ['Submitted', 'Under Review', 'Need More Information', 'Seller Responded', 'Resolved', 'Closed'];
const STATUS_TONE = { Submitted: 'blue', 'Under Review': 'yellow', 'Need More Information': 'purple', 'Seller Responded': 'indigo', Resolved: 'green', Closed: 'gray' };
const PRIORITY_TONE = { High: 'red', Medium: 'yellow', Low: 'blue' };

const fmt = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

function Label({ children }) {
  return <Text className="text-[11px] font-bold text-gray-400 uppercase mb-1">{children}</Text>;
}

/** Port of Vendor/pages/ProductEnquiries: buyers' questions about a product, with the reply drawer as a sheet. */
export function VendorProductEnquiries() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [priority, setPriority] = useState('all');
  const [selected, setSelected] = useState(null);
  const [reply, setReply] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/vendor/enquiries');
      const data = res?.data || res;
      if (Array.isArray(data)) setItems(data);
      else if (res?.success || res?.statusCode === 200) setItems(res.data || []);
      else if (data && Array.isArray(data.data)) setItems(data.data);
    } catch {
      toast.error('Failed to fetch enquiries.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => items.filter((e) => {
    const q = query.toLowerCase();
    const hit = String(e.id || '').toLowerCase().includes(q) || String(e.productName || '').toLowerCase().includes(q)
      || String(e.userName || '').toLowerCase().includes(q) || String(e.subject || '').toLowerCase().includes(q);
    return hit && (status === 'all' || e.status === status) && (priority === 'all' || e.priority === priority);
  }), [items, query, status, priority]);

  const send = async (nextStatus, text, successMsg) => {
    try {
      const res = await api.put(`/vendor/enquiries/${selected.id}/reply`, { status: nextStatus, responseText: text });
      const data = res?.data || res;
      if (res?.success || res?.statusCode === 200 || data?.success) {
        toast.success(successMsg);
        setReply('');
        load();
        const fresh = data?.data || data;
        setSelected((prev) => ({ ...prev, status: fresh?.status || prev.status, sellerResponse: fresh?.sellerResponse || prev.sellerResponse, timeline: fresh?.timeline || prev.timeline }));
      }
    } catch {
      toast.error('Failed to update the enquiry.');
    }
  };

  const respond = (nextStatus) => {
    if (!reply.trim()) return toast.error('Response content cannot be empty.');
    return send(nextStatus, reply, `Response sent successfully! Status updated to: ${nextStatus}`);
  };

  const isB2b = (e) => String(e?.id || '').includes('b2b') || String(e?.userId || '').includes('b2b') || Boolean(e?.companyName);

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <View className="flex-row items-center gap-2"><MessageSquare size={18} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Product Enquiries</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Respond to questions from B2B and B2C users regarding existing products.</Text>
      </View>
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by ID, product, buyer, subject..." />
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'All Statuses' }, ...STATUSES]} title="Status" /></View>
        <View className="flex-1"><Select value={priority} onChange={setPriority} options={[{ value: 'all', label: 'All Priorities' }, 'Low', 'Medium', 'High']} title="Priority" /></View>
      </View>
    </View>
  );

  const open = selected && selected.status !== 'Closed' && selected.status !== 'Resolved';

  return (
    <VendorShell title="Product Enquiries" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(e) => String(e.id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading enquiries...</Text> : <Empty title="No product enquiries found" body="Product enquiries from buyer detail pages will appear here." />}
        renderItem={({ item: e }) => (
          <Pressable onPress={() => { setSelected(e); setReply(''); }} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-[11px] font-bold text-gray-400" numberOfLines={1}>{e.id}</Text>
              <View className="flex-row gap-1.5"><Pill label={e.priority || 'Low'} tone={PRIORITY_TONE[e.priority] || 'blue'} /><Pill label={e.status} tone={STATUS_TONE[e.status] || 'gray'} /></View>
            </View>
            <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{e.productName}</Text>
            <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200" numberOfLines={1}>{e.subject}</Text>
            <Text className="text-xs text-gray-500" numberOfLines={2}>{e.question}</Text>
            <Text className="text-[11px] text-gray-400">{e.userName} · {e.userEmail}</Text>
          </Pressable>
        )}
      />

      <BottomSheet open={!!selected} onClose={() => setSelected(null)} title={selected?.productName || 'Enquiry'} subtitle={selected ? `${selected.id} · ${selected.status}` : ''} fullScreen>
        {selected ? (
          <View className="gap-4 pb-6">
            <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-2">
              <Label>Buyer Contact Details</Label>
              {isB2b(selected) ? (
                <>
                  <Text className="text-xs text-gray-500">Company Name</Text>
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white">{selected.companyName || '—'}</Text>
                  <Text className="text-xs text-gray-500">Requested By</Text>
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white">{selected.userName}</Text>
                </>
              ) : <Text className="text-sm font-semibold text-gray-900 dark:text-white">{selected.userName}</Text>}
              <Text className="text-xs text-gray-500">Email</Text>
              <Text className="text-sm text-gray-800 dark:text-gray-200">{selected.userEmail}</Text>
            </View>
            <View>
              <Label>Product Question</Label>
              <View className="p-3 rounded-xl border border-gray-200 dark:border-white/10 gap-1">
                <Text className="text-sm font-bold text-gray-900 dark:text-white">Subject: {selected.subject}</Text>
                <Text className="text-sm text-gray-700 dark:text-gray-300">{selected.question}</Text>
                {selected.attachment ? <Text className="text-xs text-blue-600">📎 Attachment: {selected.attachment}</Text> : null}
              </View>
            </View>
            {selected.sellerResponse ? (
              <View>
                <Label>Current Response</Label>
                <View className="p-3 rounded-xl bg-indigo-50 dark:bg-indigo-950/30"><Text className="text-sm text-indigo-900 dark:text-indigo-100">{selected.sellerResponse}</Text></View>
              </View>
            ) : null}
            <View>
              <Label>Activity History</Label>
              {(selected.timeline || []).map((t, i) => (
                <View key={i} className="flex-row gap-2.5 pb-3">
                  <View className="items-center">
                    <View className="w-2.5 h-2.5 rounded-full bg-[#AE020B] mt-1" />
                    {i < selected.timeline.length - 1 ? <View className="w-px flex-1 bg-gray-200 mt-1" /> : null}
                  </View>
                  <View className="flex-1">
                    <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-800 dark:text-gray-100">{t.status}</Text><Text className="text-[10px] text-gray-400">{fmt(t.date)}</Text></View>
                    {t.note ? <Text className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">{t.note}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
            {open ? (
              <View className="gap-2.5">
                <Label>Respond to enquiry</Label>
                <TextField multiline value={reply} onChangeText={setReply} placeholder="Type your response to the buyer..." />
                <View className="flex-row gap-2">
                  <Pressable onPress={() => respond('Seller Responded')} className="flex-1 h-11 rounded-xl bg-indigo-600 flex-row items-center justify-center gap-1.5"><MessageCircle size={14} color="#FFFFFF" /><Text className="font-bold text-white text-sm">Reply</Text></Pressable>
                  <Pressable onPress={() => respond('Need More Information')} className="flex-1 h-11 rounded-xl bg-purple-600 flex-row items-center justify-center gap-1.5"><HelpCircle size={14} color="#FFFFFF" /><Text className="font-bold text-white text-sm">Need Info</Text></Pressable>
                </View>
                <View className="flex-row gap-2">
                  <Pressable onPress={() => send('Resolved', 'Marked resolved by Seller.', 'Enquiry status updated to Resolved')} className="flex-1 h-11 rounded-xl border border-emerald-300 flex-row items-center justify-center gap-1.5"><CheckCircle size={14} color="#059669" /><Text className="font-semibold text-emerald-700 text-sm">Mark Resolved</Text></Pressable>
                  <Pressable onPress={() => send('Closed', 'Enquiry closed by Seller.', 'Enquiry status updated to Closed')} className="flex-1 h-11 rounded-xl border border-gray-300 flex-row items-center justify-center gap-1.5"><XCircle size={14} color="#6B7280" /><Text className="font-semibold text-gray-700 dark:text-gray-200 text-sm">Close Enquiry</Text></Pressable>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </VendorShell>
  );
}

export default VendorProductEnquiries;
