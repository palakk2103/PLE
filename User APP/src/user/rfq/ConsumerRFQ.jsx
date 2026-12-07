import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, ScrollView, TextInput, View } from 'react-native';
import { AlertCircle, ArrowLeft, CheckCircle, Clock, MessageSquare, Package, RefreshCw, Search, Send, ShoppingBag, XCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Select } from '../../kit/form';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { formatPrice } from '../../shared/utils/helpers';

/**
 * Port of shared/components/consumerRfq/ConsumerRFQViews.jsx for the customer
 * role (/user/consumer-rfq): the list (/consumer-rfqs) and the negotiation
 * screen (/consumer-rfqs/:id).
 */
const API = '/user/consumer-rfq';
const STATUS_STYLE = {
  Pending: ['bg-yellow-100', 'text-yellow-800'],
  Negotiating: ['bg-blue-100', 'text-blue-800'],
  'Quotation Sent': ['bg-indigo-100', 'text-indigo-800'],
  'Counter Offer': ['bg-orange-100', 'text-orange-800'],
  Accepted: ['bg-green-100', 'text-green-800'],
  Rejected: ['bg-red-100', 'text-red-800'],
  'Converted To Order': ['bg-emerald-100', 'text-emerald-800'],
};
const STATUSES = Object.keys(STATUS_STYLE);
const ACTION_LABEL = { rfq_created: 'RFQ submitted', quotation: 'Quotation', counter_offer: 'Counter offer', message: 'Message', accepted: 'Accepted', rejected: 'Rejected', converted: 'Order created' };

export function StatusChip({ status }) {
  const [bg, text] = STATUS_STYLE[status] || ['bg-gray-100', 'text-gray-700'];
  return <View className={`self-start px-2.5 py-1 rounded-full ${bg}`}><Text className={`text-xs font-bold ${text}`}>{status}</Text></View>;
}
const awaitingText = (rfq) => {
  if (!rfq.awaiting) return null;
  return rfq.awaiting === 'customer'
    ? (rfq.status === 'Accepted' ? 'Your confirmation is needed to place the order' : 'Waiting for your response')
    : `Waiting for ${rfq.targetType === 'admin' ? 'PLE (Admin)' : rfq.ownerLabel} to respond`;
};
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

function useLiveRefresh(onEvent) {
  useEffect(() => {
    let socket;
    try { socketService.connect(); socket = socketService.getSocket(); socket?.on('consumer_rfq_updated', onEvent); } catch { /* best-effort */ }
    return () => { try { socket?.off('consumer_rfq_updated', onEvent); } catch { /* ignore */ } };
  }, [onEvent]);
}

function Thumb({ src, size = 56 }) {
  return src
    ? <Img src={src} style={{ width: size, height: size, borderRadius: 12 }} />
    : <View style={{ width: size, height: size }} className="rounded-xl bg-gray-100 items-center justify-center"><Package size={18} color="#9CA3AF" /></View>;
}

/* ───────────── LIST ───────────── */
export function ConsumerRFQs() {
  const navigate = useNavigate();
  const [state, setState] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = { page, limit: 15 };
      if (status !== 'all') params.status = status;
      if (search.trim()) params.search = search.trim();
      const res = await api.get(API, { params });
      setState(res.data || { items: [], pages: 1 });
    } catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [status, search, page]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);
  const onLive = useCallback(() => load(true), [load]);
  useLiveRefresh(onLive);

  const renderItem = ({ item: r }) => (
    <Pressable onPress={() => navigate(`/consumer-rfqs/${r._id}`)} className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 mb-3 gap-3">
      <View className="flex-row items-center gap-3">
        <Thumb src={r.productId?.image} />
        <View className="flex-1">
          <Text className="font-bold text-gray-900 dark:text-white" numberOfLines={1}>{r.productId?.name || 'Product unavailable'}</Text>
          <Text className="text-xs text-gray-500">{r.rfqId} · {dt(r.createdAt)}</Text>
          <Text className="text-xs text-gray-600" numberOfLines={1}>Owner: {r.ownerLabel}</Text>
        </View>
      </View>
      <View className="flex-row gap-4">
        {[['Qty', r.quantity], ['Expected', r.expectedPrice ? formatPrice(r.expectedPrice) : '-'], [r.finalAgreedPrice ? 'Agreed' : 'Quoted', (r.finalAgreedPrice || r.quotedPrice) ? formatPrice(r.finalAgreedPrice || r.quotedPrice) : '-']].map(([k, v]) => (
          <View key={k} className="flex-1"><Text className="text-[10px] uppercase font-bold text-gray-400">{k}</Text><Text className="font-bold text-sm text-gray-900 dark:text-white">{v}</Text></View>
        ))}
      </View>
      <View className="flex-row items-center gap-2 flex-wrap">
        <StatusChip status={r.status} />
        {awaitingText(r) ? <View className="flex-row items-center gap-1"><Clock size={11} color="#6B7280" /><Text className="text-xs text-gray-500">{awaitingText(r)}</Text></View> : null}
      </View>
    </Pressable>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 pt-4 pb-3 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 gap-3">
        <View className="flex-row items-start gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-xl font-extrabold text-gray-900 dark:text-white">My Quotation Requests</Text>
            <Text className="text-sm text-gray-500 mt-1">Track quotes from PLE and sellers, negotiate prices and place orders.</Text>
          </View>
        </View>
        <View className="flex-row items-center border border-gray-300 rounded-xl px-3">
          <Search size={15} color="#9CA3AF" />
          <TextInput value={search} onChangeText={(t) => { setSearch(t); setPage(1); }} placeholder="Search by RFQ ID..." placeholderTextColor="#9CA3AF" className="flex-1 py-2.5 pl-2 text-sm text-gray-800 dark:text-white" />
        </View>
        <View className="flex-row gap-2">
          <View className="flex-1"><Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={[{ value: 'all', label: 'All statuses' }, ...STATUSES]} title="Status" /></View>
          <Pressable onPress={() => load()} className="px-3 border border-gray-300 rounded-xl flex-row items-center gap-2 bg-white"><RefreshCw size={14} color="#374151" /><Text className="text-sm font-semibold text-gray-700">Refresh</Text></Pressable>
        </View>
      </View>
      {loading ? (
        <View className="p-4 gap-3">{[0, 1, 2].map((i) => <View key={i} className="h-20 rounded-2xl bg-gray-100" />)}</View>
      ) : error ? (
        <View className="m-4 p-6 rounded-2xl border border-red-200 bg-red-50 flex-row items-center gap-3">
          <AlertCircle size={18} color="#991B1B" /><Text className="flex-1 text-red-800">{error}</Text>
          <Pressable onPress={() => load()}><Text className="font-bold underline text-red-800">Retry</Text></Pressable>
        </View>
      ) : (
        <FlatList
          data={state.items || []}
          keyExtractor={(r) => String(r._id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          ListEmptyComponent={(
            <View className="p-10 items-center rounded-2xl border border-dashed border-gray-300 bg-white dark:bg-zinc-900">
              <Package size={30} color="#9CA3AF" />
              <Text className="font-bold text-gray-800 dark:text-white mt-2">No RFQs found</Text>
              <Text className="text-sm text-gray-500 mt-1 text-center">Open a product and tap &quot;Request Quote&quot; to start negotiating a price.</Text>
            </View>
          )}
          ListFooterComponent={state.pages > 1 ? (
            <View className="flex-row items-center justify-center gap-3 pt-2">
              <Pressable disabled={page <= 1} onPress={() => setPage((p) => p - 1)} className={`px-3 py-1.5 border border-gray-300 rounded-lg ${page <= 1 ? 'opacity-40' : ''}`}><Text className="text-sm text-gray-700">Prev</Text></Pressable>
              <Text className="text-sm text-gray-600">Page {state.page} of {state.pages}</Text>
              <Pressable disabled={page >= state.pages} onPress={() => setPage((p) => p + 1)} className={`px-3 py-1.5 border border-gray-300 rounded-lg ${page >= state.pages ? 'opacity-40' : ''}`}><Text className="text-sm text-gray-700">Next</Text></Pressable>
            </View>
          ) : null}
        />
      )}
    </Screen>
  );
}

/* ───────────── DETAIL ───────────── */
const Card = ({ children }) => <View className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4">{children}</View>;
const Row = ({ k, v, strong }) => <View className="flex-row justify-between py-1.5"><Text className="text-sm text-gray-500 flex-1">{k}</Text><Text className={`text-sm text-right flex-1 ml-3 ${strong ? 'font-extrabold text-emerald-700' : 'font-bold text-gray-900 dark:text-white'}`}>{v}</Text></View>;
export function ConsumerRFQDetail() {
  const { id: rfqId } = useParams();
  const navigate = useNavigate();
  const [rfq, setRfq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [price, setPrice] = useState('');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [chat, setChat] = useState('');
  const [addressHint, setAddressHint] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try { const res = await api.get(`${API}/${rfqId}`); setRfq(res.data); setError(''); }
    catch (e) { setError(errMsg(e)); } finally { setLoading(false); }
  }, [rfqId]);
  useEffect(() => { load(); }, [load]);
  const onLive = useCallback((evt) => { if (!evt || evt.id === rfqId) load(true); }, [load, rfqId]);
  useLiveRefresh(onLive);

  const act = async (path, body, okMsg) => {
    setBusy(true);
    try {
      const res = await api.post(`${API}/${rfqId}/${path}`, body || {});
      toast.success(okMsg || res.message || 'Done');
      setPrice(''); setQty(''); setNote(''); setChat(''); setAddressHint(false);
      await load(true);
      return res.data;
    } catch (e) {
      const m = errMsg(e);
      if (/address/i.test(m)) setAddressHint(true);
      toast.error(m);
      if (e?.response?.status === 409) load(true);
      return null;
    } finally { setBusy(false); }
  };

  const timeline = useMemo(() => rfq?.consumerTimeline || [], [rfq]);
  const back = () => navigate(-1);

  if (loading) return <Screen className="bg-gray-50 dark:bg-black p-6"><View className="h-64 rounded-2xl bg-gray-100" /></Screen>;
  if (error || !rfq) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center p-6">
        <AlertCircle size={30} color="#EF4444" />
        <Text className="font-bold text-gray-900 dark:text-white mt-2 text-center">{error || 'RFQ not found'}</Text>
        <Pressable onPress={() => navigate('/consumer-rfqs')} className="mt-4 px-4 py-2 rounded-xl bg-[#7B0A0A]"><Text className="text-white font-bold text-sm">Back to RFQs</Text></Pressable>
      </Screen>
    );
  }

  const p = rfq.permissions || {};
  const offer = rfq.currentOffer || {};
  const offerTotal = offer.price && offer.quantity ? offer.price * offer.quantity : null;
  const submitOffer = () => {
    if (!(Number(price) > 0)) { toast.error('Enter a price per unit.'); return; }
    const body = { price: Number(price), ...(qty ? { quantity: Number(qty) } : {}), message: note };
    if (p.canQuote) act('quote', body, 'Quotation sent'); else act('counter', body, 'Counter offer sent');
  };
  const confirmAccept = () => {
    Alert.alert('Place order', `Accept ${formatPrice(offer.price)} x ${offer.quantity} (total ${formatPrice(offerTotal)} + GST) and place the order? Payment is Cash on Delivery.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Accept', onPress: () => act('accept', { offerVersion: offer.version }, 'Order placed') },
    ]);
  };
  const confirmReject = () => {
    Alert.alert('Reject RFQ', 'Reject this RFQ? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reject', style: 'destructive', onPress: () => act('reject', { message: note }, 'RFQ rejected') },
    ]);
  };
  const inputCls = 'border border-gray-300 rounded-xl px-3 py-2.5 text-sm text-gray-800 dark:text-white';

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: 48 }}>
        <Pressable onPress={back} className="flex-row items-center gap-2 self-start"><ArrowLeft size={16} color="#4B5563" /><Text className="text-sm font-semibold text-gray-600">Back</Text></Pressable>

        <Card>
          <View className="flex-row items-start justify-between gap-3">
            <View className="flex-1">
              <Text className="text-xs font-bold text-gray-400 uppercase">RFQ</Text>
              <Text className="text-xl font-extrabold text-gray-900 dark:text-white">{rfq.rfqId}</Text>
              <Text className="text-xs text-gray-500 mt-1">Created {dt(rfq.createdAt)} · Updated {dt(rfq.updatedAt)}</Text>
            </View>
            <StatusChip status={rfq.status} />
          </View>
          {awaitingText(rfq) ? <View className="mt-3 flex-row items-center gap-2"><Clock size={14} color="#7B0A0A" /><Text className="text-sm font-semibold text-[#7B0A0A] flex-1">{awaitingText(rfq)}</Text></View> : null}
        </Card>

        <Card>
          <Text className="font-bold text-gray-900 dark:text-white mb-3">Product</Text>
          <View className="flex-row items-center gap-3">
            <Thumb src={rfq.productId?.image} size={64} />
            <View className="flex-1">
              <Text className="font-bold text-gray-900 dark:text-white">{rfq.productId?.name || 'Product unavailable'}</Text>
              {rfq.productId?.price != null ? <Text className="text-sm text-gray-500">List price {formatPrice(rfq.productId.price)} / {rfq.productId.unit || 'unit'}</Text> : null}
              <Text className="text-sm text-gray-500">Sold by: {rfq.ownerLabel}</Text>
            </View>
          </View>
        </Card>

        <Card>
          <Text className="font-bold text-gray-900 dark:text-white mb-2">Deal summary</Text>
          <Row k="Requested qty" v={rfq.quantity} />
          {rfq.configuration ? <Row k="Configuration" v={rfq.configuration} /> : null}
          {rfq.specifications ? <Row k="Specifications" v={rfq.specifications} /> : null}
          <Row k="Customer expected price" v={rfq.expectedPrice ? formatPrice(rfq.expectedPrice) : '-'} />
          <Row k="Latest quotation" v={rfq.quotedPrice ? formatPrice(rfq.quotedPrice) : '-'} />
          <Row k={`Current offer (${offer.by === 'customer' ? 'customer' : 'seller'})`} v={offer.price ? `${formatPrice(offer.price)} x ${offer.quantity}` : '-'} />
          {rfq.finalAgreedPrice != null ? <Row k="Final agreed price" v={`${formatPrice(rfq.finalAgreedPrice)} x ${rfq.finalAgreedQuantity || rfq.quantity}`} strong /> : null}
          {rfq.convertedOrderId ? (
            <Pressable onPress={() => navigate(`/orders/${rfq.convertedOrderId.orderId}`)} className="mt-4 self-start flex-row items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600">
              <ShoppingBag size={14} color="#FFFFFF" /><Text className="text-white text-sm font-bold">View order {rfq.convertedOrderId.orderId}</Text>
            </Pressable>
          ) : null}
        </Card>

        {(p.canQuote || p.canCounter || p.canAccept || p.canConvert || p.canReject) ? (
          <Card>
            <View className="gap-4">
              <Text className="font-bold text-gray-900 dark:text-white">Actions</Text>
              {p.canAccept ? (
                <Pressable disabled={busy} onPress={confirmAccept} className={`px-5 py-3 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                  <CheckCircle size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Accept {formatPrice(offer.price)} x {offer.quantity} &amp; place order</Text>
                </Pressable>
              ) : null}
              {p.canConvert ? (
                <View>
                  <Text className="text-sm text-gray-600 mb-2">The seller accepted your offer of <Text className="text-sm font-bold text-gray-800">{formatPrice(rfq.finalAgreedPrice)}</Text>. Confirm to place the order (Cash on Delivery).</Text>
                  <Pressable disabled={busy} onPress={() => act('convert', {}, 'Order placed')} className={`self-start px-5 py-3 rounded-xl bg-emerald-600 flex-row items-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                    <ShoppingBag size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Confirm &amp; place order</Text>
                  </Pressable>
                </View>
              ) : null}
              {addressHint ? (
                <Text className="text-sm text-red-700">Please add a default delivery address in <Text onPress={() => navigate('/addresses')} className="text-sm underline font-bold text-red-700">My Addresses</Text>, then try again.</Text>
              ) : null}
              {p.canQuote || p.canCounter ? (
                <View className="gap-3">
                  <View>
                    <Text className="text-xs font-bold text-gray-600 mb-1 uppercase">{p.canQuote ? 'Quote price / unit (₹)' : 'Counter price / unit (₹)'}</Text>
                    <TextInput value={price} onChangeText={setPrice} keyboardType="decimal-pad" className={inputCls} />
                  </View>
                  <View>
                    <Text className="text-xs font-bold text-gray-600 mb-1 uppercase">Qty</Text>
                    <TextInput value={qty} onChangeText={setQty} keyboardType="number-pad" placeholder={String(offer.quantity || rfq.quantity)} placeholderTextColor="#9CA3AF" className={inputCls} />
                  </View>
                  <View>
                    <Text className="text-xs font-bold text-gray-600 mb-1 uppercase">Message (optional)</Text>
                    <TextInput value={note} onChangeText={setNote} maxLength={2000} className={inputCls} />
                  </View>
                  <Pressable disabled={busy} onPress={submitOffer} className={`self-start px-5 py-2.5 rounded-xl bg-[#7B0A0A] flex-row items-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                    <Send size={14} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{p.canQuote ? (rfq.status === 'Quotation Sent' ? 'Update quotation' : 'Send quotation') : 'Send counter offer'}</Text>
                  </Pressable>
                </View>
              ) : null}
              {p.canReject ? (
                <Pressable disabled={busy} onPress={confirmReject} className="self-start px-4 py-2 rounded-xl border border-red-300 flex-row items-center gap-2">
                  <XCircle size={14} color="#B91C1C" /><Text className="text-red-700 font-bold text-sm">Reject RFQ</Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
        ) : null}

        <Card>
          <View className="flex-row items-center gap-2 mb-4"><MessageSquare size={16} color="#111827" /><Text className="font-bold text-gray-900 dark:text-white">Negotiation timeline</Text></View>
          <View className="gap-3">
            {timeline.map((t) => {
              const mine = t.senderType === 'customer';
              const system = t.senderType === 'system';
              return (
                <View key={t._id} className={system ? 'items-center' : mine ? 'items-end' : 'items-start'}>
                  <View className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${system ? 'bg-gray-100' : mine ? 'bg-[#7B0A0A]' : 'bg-gray-100'}`}>
                    <Text className={`text-[11px] font-bold uppercase ${mine ? 'text-red-100' : 'text-gray-500'}`}>{system ? 'System' : `${t.senderName || t.senderType} · ${t.senderType}`} · {ACTION_LABEL[t.action] || t.action}</Text>
                    {t.priceOffer != null ? <Text className={`font-extrabold text-base mt-0.5 ${mine ? 'text-white' : 'text-gray-900'}`}>{formatPrice(t.priceOffer)} <Text className={`text-xs font-semibold ${mine ? 'text-white' : 'text-gray-900'}`}>x {t.quantity}</Text></Text> : null}
                    {t.message ? <Text className={`mt-0.5 text-sm ${system ? 'text-gray-600' : mine ? 'text-white' : 'text-gray-900'}`}>{t.message}</Text> : null}
                    <Text className={`text-[10px] mt-1 ${mine ? 'text-red-100' : 'text-gray-400'}`}>{dt(t.createdAt)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
          {p.canMessage ? (
            <>
              <View className="mt-4 flex-row gap-2">
                <TextInput value={chat} onChangeText={setChat} maxLength={2000} placeholder="Write a message..." placeholderTextColor="#9CA3AF" className={`flex-1 ${inputCls}`} />
                <Pressable disabled={busy || !chat.trim()} onPress={() => chat.trim() && act('message', { message: chat.trim() }, 'Message sent')} className={`px-4 rounded-xl bg-[#7B0A0A] items-center justify-center ${busy || !chat.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send message">
                  <Send size={16} color="#FFFFFF" />
                </Pressable>
              </View>
              <Text className="text-[11px] text-gray-400 mt-2">For your safety, phone numbers, emails and payment details are not allowed in messages.</Text>
            </>
          ) : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}
