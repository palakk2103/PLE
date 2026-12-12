import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { FileText, MessageSquare, Send, User, Package, Shield, AlertTriangle, X, Lock, Search, Inbox, Eye } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { Button, Empty, Pager } from '../components/ui';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { getChatBlockMessage, preflightCheckMessage } from '../../shared/utils/chatModerationMessages';

const STATUS_STYLE = {
  'Pending Vendor': ['bg-amber-100', 'text-amber-800'],
  Negotiating: ['bg-blue-100', 'text-blue-800'],
  'Vendor Accepted': ['bg-green-100', 'text-green-800'],
  'Pending Admin Approval': ['bg-blue-100', 'text-blue-800'],
  'PO Generated': ['bg-green-100', 'text-green-800'],
  Rejected: ['bg-red-100', 'text-red-800'],
};
const STATUS_OPTIONS = [{ value: 'all', label: 'All Statuses' }, ...Object.keys(STATUS_STYLE).map((s) => ({ value: s, label: s }))];
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;
const day = (d, month = 'short') => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month, year: 'numeric' }) : 'N/A');

function StatusBadge({ status }) {
  const [box, text] = STATUS_STYLE[status] || ['bg-gray-100', 'text-gray-700'];
  return <View className={`self-start px-2.5 py-0.5 rounded-full ${box}`}><Text className={`text-[11px] font-semibold ${text}`}>{status}</Text></View>;
}

/** Port of Vendor/pages/b2b/VendorDirectRFQs: RFQs B2B company employees sent straight to this seller. */
export function VendorDirectRFQs() {
  const navigate = useNavigate();
  const [rfqs, setRfqs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/vendor/direct-rfq');
      const payload = res?.data ?? res;
      const list = Array.isArray(payload) ? payload : [];
      setRfqs([...list].sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)));
    } catch {
      setRfqs([]);
    }
  }, []);
  useEffect(() => { load().finally(() => setLoading(false)); }, [load]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rfqs.filter((r) => (!q || [r.directRfqId, r.customProductName, r.employeeId?.name, r.category].some((v) => String(v || '').toLowerCase().includes(q)))
      && (status === 'all' || r.status === status));
  }, [rfqs, search, status]);
  useEffect(() => setPage(1), [search, status]);
  const pages = Math.max(1, Math.ceil(filtered.length / 10));
  const shown = filtered.slice((page - 1) * 10, page * 10);

  const stats = [
    ['Total', rfqs.length, 'text-gray-800 dark:text-white'],
    ['Pending', rfqs.filter((r) => r.status === 'Pending Vendor').length, 'text-amber-600'],
    ['Negotiating', rfqs.filter((r) => r.status === 'Negotiating').length, 'text-blue-600'],
    ['Accepted', rfqs.filter((r) => r.status === 'Vendor Accepted' || r.status === 'PO Generated').length, 'text-emerald-600'],
  ];
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <VendorShell title="Direct RFQs" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <Text className="text-xs text-gray-500">RFQs sent directly to you by B2B company employees for negotiation</Text>
      <View className="flex-row gap-2">
        {stats.map(([label, value, color]) => (
          <View key={label} className="flex-1 p-2.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5">
            <Text className="text-[10px] font-bold uppercase text-gray-400">{label}</Text>
            <Text className={`text-lg font-extrabold ${color}`}>{value}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row items-center gap-2 px-3 h-11 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10">
        <Search size={16} color="#9CA3AF" />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search by RFQ ID, product, employee..." placeholderTextColor="#9CA3AF" className="flex-1 text-sm text-gray-800 dark:text-white" />
      </View>
      <Select value={status} onChange={setStatus} options={STATUS_OPTIONS} title="Status" />
      {loading ? (
        <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /></View>
      ) : !filtered.length ? (
        <Empty title="No Direct RFQs found" body="Employees haven't sent any Direct RFQs to you yet."><View className="mt-3"><Inbox size={36} color="#D1D5DB" /></View></Empty>
      ) : (
        <>
          {shown.map((r) => (
            <Pressable key={r._id} onPress={() => navigate(`/vendor/direct-rfqs/${r._id}`)} className="p-3.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-2">
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1 min-w-0">
                  <Text className="text-[11px] font-mono font-bold text-[#C07A3D]">{r.directRfqId}</Text>
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{r.customProductName || r.productId?.name || 'N/A'}</Text>
                </View>
                <StatusBadge status={r.status} />
              </View>
              <View className="flex-row items-center gap-1"><User size={11} color="#9CA3AF" /><Text className="text-[11px] text-gray-500">{r.employeeId?.name || 'Unknown'}</Text></View>
              <View className="flex-row items-center">
                <View className="flex-1"><Text className="text-[10px] text-gray-400">Qty</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">{r.quantity}</Text></View>
                <View className="flex-1"><Text className="text-[10px] text-gray-400">Target Price</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">{inr(r.targetPrice)}</Text></View>
                <View className="flex-1"><Text className="text-[10px] text-gray-400">Date</Text><Text className="text-xs text-gray-700 dark:text-gray-300">{day(r.createdAt)}</Text></View>
              </View>
              <View className="flex-row gap-2">
                <Pressable onPress={() => navigate(`/vendor/direct-rfqs/${r._id}`)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-200 dark:border-white/10"><Eye size={13} color="#4B5563" /><Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Details</Text></Pressable>
                <Pressable onPress={() => navigate(`/vendor/direct-rfqs/${r._id}?tab=chat`)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-200 dark:border-white/10"><MessageSquare size={13} color="#4B5563" /><Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Chat</Text></Pressable>
              </View>
            </Pressable>
          ))}
          <Pager page={page} pages={pages} onChange={setPage} />
        </>
      )}
    </VendorShell>
  );
}

/** Port of Vendor/pages/b2b/VendorDirectRFQDetail: the specification and the negotiation with the employee. */
export function VendorDirectRFQDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [rfq, setRfq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(searchParams.get('tab') === 'chat' ? 'chat' : 'details');
  const [message, setMessage] = useState('');
  const [priceOffer, setPriceOffer] = useState('');
  const [sending, setSending] = useState(false);
  const [warningBanner, setWarningBanner] = useState(null);
  const [preflightWarning, setPreflightWarning] = useState(null);
  const scrollRef = useRef(null);

  const fetchDetail = useCallback(async () => {
    try {
      const res = await api.get(`/vendor/direct-rfq/${id}`);
      setRfq(res?.data ?? res);
    } catch {
      toast.error('Failed to load Direct RFQ detail');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchDetail();
    const socket = socketService.getSocket();
    if (!socket || !id) return undefined;
    const join = () => socket.emit('join_rfq_room', id);
    join();
    socket.on('connect', join);
    const onMessage = (data) => {
      if (String(data.rfqId) === String(id)) setRfq((prev) => (prev ? { ...prev, messages: [...(prev.messages || []), data.message] } : prev));
    };
    socket.on('new_message', onMessage);
    return () => {
      socket.emit('leave_rfq_room', id);
      socket.off('connect', join);
      socket.off('new_message', onMessage);
    };
  }, [id, fetchDetail]);

  const send = async () => {
    const text = message.trim();
    if (!text) return;
    const localWarn = preflightCheckMessage(text);
    if (localWarn) { setPreflightWarning(localWarn); toast.error(localWarn); return; }
    const body = { message: text };
    if (priceOffer !== '') {
      // A price that looks like a phone number is a contact-sharing attempt.
      const digits = String(priceOffer).replace(/\D/g, '');
      if ((digits.length === 10 && /^[6-9]/.test(digits)) || digits.length > 10) { toast.error('Invalid price offer: Amount cannot be a phone number or contact code.'); return; }
      const n = Number(priceOffer);
      if (Number.isNaN(n) || n <= 0 || n > 100000000) { toast.error('Price offer must be a valid amount between ₹1 and ₹10,00,00,000.'); return; }
      body.priceOffer = n;
    }
    try {
      setSending(true);
      await api.post(`/vendor/direct-rfq/${id}/message`, body);
      setMessage(''); setPriceOffer(''); setWarningBanner(null); setPreflightWarning(null);
      await fetchDetail();
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'MESSAGE_BLOCKED') {
        const warning = getChatBlockMessage(data?.category);
        setWarningBanner(warning);
        toast.error(warning, { duration: 6000 });
      } else toast.error(data?.message || 'Failed to send message');
    } finally {
      setSending(false);
    }
  };

  const decide = async (action) => {
    try {
      setSending(true);
      await api.post(`/vendor/direct-rfq/${id}/message`, { action, message: action === 'accept' ? 'I accept this RFQ.' : 'I reject this RFQ.' });
      toast.success(`RFQ ${action === 'accept' ? 'Accepted' : 'Rejected'} successfully`);
      await fetchDetail();
    } catch {
      toast.error(`Failed to ${action} RFQ`);
    } finally {
      setSending(false);
    }
  };

  if (loading) return <VendorShell title="Direct RFQ" back><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /></View></VendorShell>;
  if (!rfq) {
    return (
      <VendorShell title="Direct RFQ" back>
        <Empty title="Direct RFQ not found"><View className="mt-3"><Button label="Back to list" tone="outline" small onPress={() => navigate('/vendor/direct-rfqs')} /></View></Empty>
      </VendorShell>
    );
  }

  const closed = ['PO Generated', 'Rejected'].includes(rfq.status);
  const canDecide = ['Pending Vendor', 'Negotiating'].includes(rfq.status);
  const box = 'p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5';
  const Row = ({ k, v, strong }) => (
    <View className="flex-row justify-between gap-3 py-1"><Text className="text-xs text-gray-500">{k}</Text><Text className={`text-xs ${strong ? 'font-extrabold text-emerald-700' : 'font-semibold text-gray-900 dark:text-white'}`}>{v}</Text></View>
  );

  const header = (
    <View className="px-4 pt-3 pb-2 gap-2 bg-white dark:bg-[#121212] border-b border-gray-200 dark:border-white/10">
      <View className="flex-row items-start justify-between gap-2">
        <Text className="text-base font-bold text-gray-900 dark:text-white flex-1">{rfq.customProductName || rfq.productId?.name || 'Product'}</Text>
        <StatusBadge status={rfq.status} />
      </View>
      <Text className="text-[11px] text-gray-500">Category: <Text className="text-[11px] font-bold text-gray-700 dark:text-gray-300">{rfq.category || 'General'}</Text> • Created on {day(rfq.createdAt, 'long')}</Text>
      {rfq.employeeId ? <View className="flex-row items-center gap-1"><User size={11} color="#9CA3AF" /><Text className="text-[11px] text-gray-500">From Employee: {rfq.employeeId.name} ({rfq.employeeId.email})</Text></View> : null}
      <View className="flex-row mt-1">
        {[['details', 'RFQ Specifications', FileText], ['chat', 'Employee Chat', MessageSquare]].map(([key, label, Icon]) => (
          <Pressable key={key} onPress={() => setTab(key)} className={`flex-1 flex-row items-center justify-center gap-1.5 py-2.5 border-b-2 ${tab === key ? 'border-[#C07A3D]' : 'border-transparent'}`}>
            <Icon size={13} color={tab === key ? '#C07A3D' : '#6B7280'} /><Text className={`text-xs font-bold ${tab === key ? 'text-[#C07A3D]' : 'text-gray-500'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );

  return (
    <VendorShell title={rfq.directRfqId || 'Direct RFQ'} back scroll={false}>
      {header}
      {tab === 'details' ? (
        <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
          {rfq.requirementDetails ? (
            <View className={box}><Text className="text-sm font-bold text-gray-900 dark:text-white mb-2">Specifications</Text><Text className="text-xs text-gray-700 dark:text-gray-300 leading-5">{rfq.requirementDetails}</Text></View>
          ) : null}
          <View className={box}>
            <Text className="text-sm font-bold text-gray-900 dark:text-white mb-1">Requested Line Item</Text>
            <Row k="Item Name:" v={rfq.customProductName || rfq.productId?.name || 'Product'} />
            <Row k="Target rate per unit:" v={inr(rfq.targetPrice)} />
            <Row k="Required Quantity:" v={rfq.quantity} />
            {rfq.finalAgreedPrice ? <Row k="Agreed Price:" v={inr(rfq.finalAgreedPrice)} strong /> : null}
          </View>
          <View className={box}>
            <Text className="text-sm font-bold text-gray-900 dark:text-white mb-1">Delivery Details</Text>
            <Row k="Expected Delivery:" v={rfq.expectedDeliveryDate ? day(rfq.expectedDeliveryDate) : 'Flexible'} />
            <Row k="Category:" v={rfq.category || 'General'} />
          </View>
          {rfq.attachment ? (
            <Pressable onPress={() => Linking.openURL(getDownloadUrl(rfq.attachment))} className={box}><Text className="text-sm font-bold text-gray-900 dark:text-white mb-1">Attached Documents</Text><Text className="text-xs font-bold text-blue-600">📎 View Attachment</Text></Pressable>
          ) : null}
          <View className={box}>
            <View className="flex-row items-center gap-1.5 mb-1"><Package size={14} color="#C07A3D" /><Text className="text-sm font-bold text-gray-900 dark:text-white">Quick Summary</Text></View>
            <Row k="Quantity" v={rfq.quantity} />
            <Row k="Target Price" v={inr(rfq.targetPrice)} />
            <Row k="Total Value" v={inr((rfq.finalAgreedPrice || rfq.targetPrice) * rfq.quantity)} />
            <Row k="Messages" v={rfq.messages?.length || 0} />
            {canDecide ? (
              <View className="flex-row gap-2 mt-3">
                <Button className="flex-1" tone="green" label="Accept RFQ" disabled={sending} onPress={() => decide('accept')} />
                <Button className="flex-1" tone="outline" label="Reject" disabled={sending} onPress={() => decide('reject')} />
              </View>
            ) : null}
          </View>
        </ScrollView>
      ) : (
        <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
          <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 12 }}>
            {rfq.messages?.length ? rfq.messages.map((msg, i) => {
              const mine = msg.senderType === 'Vendor';
              return (
                <View key={i} className={mine ? 'items-end' : 'items-start'}>
                  <View className={`max-w-[80%] rounded-2xl p-3.5 ${mine ? 'bg-[#C07A3D] rounded-tr-none' : 'bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 rounded-tl-none'}`}>
                    <Text className={`text-[10px] font-bold mb-1 ${mine ? 'text-white/80' : 'text-gray-500'}`}>{msg.senderName} ({msg.senderType})</Text>
                    <Text className={`text-xs ${mine ? 'text-white' : 'text-gray-800 dark:text-white'}`}>{msg.message}</Text>
                    {msg.priceOffer ? <View className={`mt-2 px-2 py-1 rounded-lg ${mine ? 'bg-white/20' : 'bg-emerald-100'}`}><Text className={`text-[10px] font-extrabold ${mine ? 'text-white' : 'text-emerald-800'}`}>💰 Price Offer: {inr(msg.priceOffer)}</Text></View> : null}
                  </View>
                  <Text className="text-[9px] text-gray-400 mt-1 px-1">{msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'N/A'}</Text>
                </View>
              );
            }) : <Text className="text-center text-xs text-gray-500 py-10">No messages yet. Start negotiating with the Employee.</Text>}
          </ScrollView>
          {closed ? (
            <View className="flex-row items-center justify-center gap-2 py-3 px-4 bg-gray-100 border-t border-gray-200"><Lock size={13} color="#6B7280" /><Text className="text-xs text-gray-600">This RFQ discussion is {rfq.status.toLowerCase()} and closed for further messages.</Text></View>
          ) : (
            <View className="bg-white dark:bg-[#121212] border-t border-gray-200 dark:border-white/10 px-4 py-3 gap-2">
              <View className="flex-row items-center gap-1.5"><Shield size={11} color="#B45309" /><Text className="text-[10px] text-amber-800 flex-1">Platform Policy: Direct payments or sharing phone numbers is strictly prohibited.</Text></View>
              {preflightWarning ? <View className="flex-row items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><AlertTriangle size={13} color="#B45309" /><Text className="text-xs text-amber-800 flex-1">{preflightWarning}</Text></View> : null}
              {warningBanner ? (
                <View className="flex-row items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                  <AlertTriangle size={13} color="#DC2626" /><Text className="text-xs text-red-800 flex-1">{warningBanner}</Text>
                  <Pressable onPress={() => setWarningBanner(null)} hitSlop={6}><X size={14} color="#B91C1C" /></Pressable>
                </View>
              ) : null}
              <View className="flex-row items-end gap-2">
                <TextInput value={message} multiline placeholder="Enter message for Employee..." placeholderTextColor="#9CA3AF"
                  onChangeText={(v) => { setMessage(v); setPreflightWarning(preflightCheckMessage(v)); if (warningBanner) setWarningBanner(null); }}
                  className="flex-1 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm text-gray-800 dark:text-white max-h-28" />
                <TextInput value={priceOffer} onChangeText={setPriceOffer} keyboardType="decimal-pad" placeholder="₹ Offer" placeholderTextColor="#9CA3AF"
                  className="w-24 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl px-3 py-2.5 text-sm text-gray-800 dark:text-white" />
                <Pressable onPress={send} disabled={sending || !message.trim()} className={`p-3 rounded-xl bg-[#C07A3D] ${sending || !message.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send">
                  {sending ? <Spinner size={16} /> : <Send size={16} color="#FFFFFF" />}
                </Pressable>
              </View>
            </View>
          )}
        </KeyboardAvoidingView>
      )}
    </VendorShell>
  );
}

export default VendorDirectRFQs;
