import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, TextInput, View } from 'react-native';
import { AlertCircle, CheckCircle, Clock, MessageSquare, Package, Search, Send, ShoppingBag, XCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Select, TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Button, Empty, Pager, Thumb } from '../components/ui';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { formatPrice } from '../../shared/utils/helpers';

/**
 * Port of shared/components/consumerRfq/ConsumerRFQViews.jsx, seller role
 * (/vendor/consumer-rfq): customers asking for a price on the seller's own
 * products, and the quote / counter / accept negotiation.
 */
const API = '/vendor/consumer-rfq';
const STATUS_STYLE = {
  Pending: ['bg-yellow-100', 'text-yellow-800'],
  Negotiating: ['bg-blue-100', 'text-blue-800'],
  'Quotation Sent': ['bg-indigo-100', 'text-indigo-800'],
  'Counter Offer': ['bg-orange-100', 'text-orange-800'],
  Accepted: ['bg-green-100', 'text-green-800'],
  Rejected: ['bg-red-100', 'text-red-800'],
  'Converted To Order': ['bg-emerald-100', 'text-emerald-800'],
};
const STATUS_OPTIONS = [{ value: 'all', label: 'All statuses' }, ...Object.keys(STATUS_STYLE).map((s) => ({ value: s, label: s }))];
const ACTION_LABEL = {
  rfq_created: 'RFQ submitted', quotation: 'Quotation', counter_offer: 'Counter offer',
  message: 'Message', accepted: 'Accepted', rejected: 'Rejected', converted: 'Order created',
};

function StatusChip({ status }) {
  const [box, text] = STATUS_STYLE[status] || ['bg-gray-100', 'text-gray-700'];
  return <View className={`self-start px-2.5 py-0.5 rounded-full ${box}`}><Text className={`text-[11px] font-semibold ${text}`}>{status}</Text></View>;
}
const awaitingText = (rfq) => (!rfq.awaiting ? null : rfq.awaiting === 'customer' ? 'Waiting for customer' : 'Your response is needed');
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');

function useLiveRefresh(onEvent) {
  useEffect(() => {
    const socket = socketService.getSocket();
    socket?.on('consumer_rfq_updated', onEvent);
    return () => socket?.off('consumer_rfq_updated', onEvent);
  }, [onEvent]);
}

const Label = ({ children }) => <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;

export function VendorConsumerRFQs() {
  const navigate = useNavigate();
  const [state, setState] = useState({ items: [], total: 0, pages: 1, page: 1 });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get(`${API}?${params.toString()}`);
      setState(res.data || { items: [] });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [status, search, page]);

  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);
  const onLive = useCallback(() => load(true), [load]);
  useLiveRefresh(onLive);

  const onRefresh = async () => { setRefreshing(true); await load(true); setRefreshing(false); };
  const items = state.items || [];

  return (
    <VendorShell title="Customer RFQs" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <Text className="text-xs text-gray-500">Quotation requests from customers for your own products.</Text>
      <View className="flex-row items-center gap-2 px-3 h-11 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10">
        <Search size={16} color="#9CA3AF" />
        <TextInput value={search} onChangeText={(v) => { setSearch(v); setPage(1); }} placeholder="Search by RFQ ID..." placeholderTextColor="#9CA3AF" className="flex-1 text-sm text-gray-800 dark:text-white" />
      </View>
      <Select value={status} onChange={(v) => { setStatus(v); setPage(1); }} options={STATUS_OPTIONS} title="Status" />
      {loading ? (
        <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /></View>
      ) : error ? (
        <View className="p-4 rounded-xl bg-red-50 border border-red-200 flex-row items-center gap-2">
          <AlertCircle size={16} color="#DC2626" /><Text className="text-xs text-red-800 flex-1">{error}</Text>
          <Pressable onPress={() => load()}><Text className="text-xs font-bold text-red-700 underline">Retry</Text></Pressable>
        </View>
      ) : items.length === 0 ? (
        <Empty title="No RFQs found" body="New customer requests will appear here." />
      ) : (
        <>
          {items.map((r) => {
            const waiting = awaitingText(r);
            return (
              <Pressable key={r._id} onPress={() => navigate(`/vendor/consumer-rfqs/${r._id}`)} className="p-3.5 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-2.5">
                <View className="flex-row gap-3">
                  {r.productId?.image ? <Thumb src={r.productId.image} size={48} /> : <View className="w-12 h-12 rounded-lg bg-gray-100 items-center justify-center"><Package size={18} color="#9CA3AF" /></View>}
                  <View className="flex-1 min-w-0">
                    <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{r.productId?.name || 'Product unavailable'}</Text>
                    <Text className="text-[11px] text-gray-500">{r.rfqId} · {dt(r.createdAt)}</Text>
                    <Text className="text-[11px] text-gray-500">Customer: {r.buyerId?.name || '-'}</Text>
                  </View>
                </View>
                <View className="flex-row">
                  {[['Qty', r.quantity], ['Expected', r.expectedPrice ? formatPrice(r.expectedPrice) : '-'], [r.finalAgreedPrice ? 'Agreed' : 'Quoted', (r.finalAgreedPrice || r.quotedPrice) ? formatPrice(r.finalAgreedPrice || r.quotedPrice) : '-']].map(([k, v]) => (
                    <View key={k} className="flex-1"><Text className="text-[10px] text-gray-400">{k}</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-200">{v}</Text></View>
                  ))}
                </View>
                <View className="flex-row items-center gap-2 flex-wrap">
                  <StatusChip status={r.status} />
                  {waiting ? <View className="flex-row items-center gap-1"><Clock size={11} color="#6B7280" /><Text className="text-[11px] text-gray-500">{waiting}</Text></View> : null}
                </View>
              </Pressable>
            );
          })}
          <Pager page={page} pages={state.pages} onChange={setPage} />
        </>
      )}
    </VendorShell>
  );
}

export function VendorConsumerRFQDetail() {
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
  const [confirmReject, setConfirmReject] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.get(`${API}/${rfqId}`);
      setRfq(res.data);
      setError('');
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [rfqId]);

  useEffect(() => { load(); }, [load]);
  const onLive = useCallback((evt) => { if (!evt || evt.id === rfqId) load(true); }, [load, rfqId]);
  useLiveRefresh(onLive);

  const act = async (path, body, okMsg) => {
    setBusy(true);
    try {
      const res = await api.post(`${API}/${rfqId}/${path}`, body || {});
      toast.success(okMsg || res.message || 'Done');
      setPrice(''); setQty(''); setNote(''); setChat('');
      await load(true);
    } catch (e) {
      toast.error(errMsg(e));
      if (e?.response?.status === 409) load(true);
    } finally {
      setBusy(false);
    }
  };

  const timeline = useMemo(() => rfq?.consumerTimeline || [], [rfq]);

  if (loading) return <VendorShell title="RFQ" back><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /></View></VendorShell>;
  if (error || !rfq) {
    return (
      <VendorShell title="RFQ" back>
        <View className="items-center py-12 gap-3">
          <AlertCircle size={32} color="#DC2626" />
          <Text className="text-sm text-gray-700 dark:text-gray-300">{error || 'RFQ not found'}</Text>
          <Button label="Back to RFQs" tone="outline" small onPress={() => navigate('/vendor/consumer-rfqs')} />
        </View>
      </VendorShell>
    );
  }

  const p = rfq.permissions || {};
  const offer = rfq.currentOffer || {};
  const waiting = awaitingText(rfq);
  const sendOffer = () => {
    if (!(Number(price) > 0)) return toast.error('Enter a price per unit.');
    const body = { price: Number(price), ...(qty ? { quantity: Number(qty) } : {}), message: note };
    return p.canQuote ? act('quote', body, 'Quotation sent') : act('counter', body, 'Counter offer sent');
  };
  const summary = [
    ['Requested qty', rfq.quantity],
    ...(rfq.configuration ? [['Configuration', rfq.configuration]] : []),
    ...(rfq.specifications ? [['Specifications', rfq.specifications]] : []),
    ['Customer expected price', rfq.expectedPrice ? formatPrice(rfq.expectedPrice) : '-'],
    ['Latest quotation', rfq.quotedPrice ? formatPrice(rfq.quotedPrice) : '-'],
    [`Current offer (${offer.by === 'customer' ? 'customer' : 'seller'})`, offer.price ? `${formatPrice(offer.price)} x ${offer.quantity}` : '-'],
    ...(rfq.finalAgreedPrice != null ? [['Final agreed price', `${formatPrice(rfq.finalAgreedPrice)} x ${rfq.finalAgreedQuantity || rfq.quantity}`]] : []),
  ];
  const box = 'p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5';

  return (
    <VendorShell title={rfq.rfqId || 'RFQ'} back>
      <View className={`${box} gap-2`}>
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <Text className="text-[10px] font-bold uppercase tracking-wider text-gray-400">RFQ</Text>
            <Text className="text-lg font-bold text-gray-900 dark:text-white">{rfq.rfqId}</Text>
            <Text className="text-[11px] text-gray-500">Created {dt(rfq.createdAt)} · Updated {dt(rfq.updatedAt)}</Text>
          </View>
          <StatusChip status={rfq.status} />
        </View>
        {waiting ? <View className="flex-row items-center gap-1"><Clock size={12} color="#B45309" /><Text className="text-xs font-semibold text-amber-700">{waiting}</Text></View> : null}
      </View>

      <View className={`${box} gap-3`}>
        <Text className="text-sm font-bold text-gray-900 dark:text-white">Product</Text>
        <View className="flex-row gap-3">
          {rfq.productId?.image ? <Thumb src={rfq.productId.image} size={56} /> : <View className="w-14 h-14 rounded-lg bg-gray-100 items-center justify-center"><Package size={20} color="#9CA3AF" /></View>}
          <View className="flex-1">
            <Text className="text-sm font-semibold text-gray-900 dark:text-white">{rfq.productId?.name || 'Product unavailable'}</Text>
            {rfq.productId?.price != null ? <Text className="text-xs text-gray-500">List price {formatPrice(rfq.productId.price)} / {rfq.productId.unit || 'unit'}</Text> : null}
            <Text className="text-xs text-gray-500">Sold by: {rfq.ownerLabel}</Text>
          </View>
        </View>
        <View className="pt-2 border-t border-gray-100 dark:border-white/5">
          <Text className="text-[10px] font-bold uppercase text-gray-400">Customer</Text>
          <Text className="text-sm text-gray-800 dark:text-gray-200">{rfq.buyerId?.name || '-'}</Text>
        </View>
      </View>

      <View className={`${box} gap-2`}>
        <Text className="text-sm font-bold text-gray-900 dark:text-white">Deal summary</Text>
        {summary.map(([k, v]) => (
          <View key={k} className="flex-row justify-between gap-3"><Text className="text-xs text-gray-500 flex-1">{k}</Text><Text className="text-xs font-semibold text-gray-900 dark:text-white text-right flex-1">{v}</Text></View>
        ))}
        {rfq.convertedOrderId ? (
          <Pressable onPress={() => navigate('/vendor/orders')} className="flex-row items-center gap-1.5 pt-1">
            <ShoppingBag size={14} color="#AE020B" /><Text className="text-xs font-bold text-[#AE020B]">View order {rfq.convertedOrderId.orderId}</Text>
          </Pressable>
        ) : null}
      </View>

      {p.canQuote || p.canCounter || p.canAcceptOffer || p.canReject ? (
        <View className={`${box} gap-3`}>
          <Text className="text-sm font-bold text-gray-900 dark:text-white">Actions</Text>
          {p.canAcceptOffer ? (
            <Button tone="green" icon={CheckCircle} disabled={busy} label={`Accept customer's offer (${formatPrice(offer.price)} x ${offer.quantity})`} onPress={() => act('accept-offer', { message: note }, 'Customer offer accepted')} />
          ) : null}
          {p.canQuote || p.canCounter ? (
            <View className="gap-3">
              <View className="flex-row gap-2">
                <View className="flex-1"><Label>{p.canQuote ? 'Quote price / unit (₹)' : 'Counter price / unit (₹)'}</Label><TextField value={price} onChangeText={setPrice} keyboardType="decimal-pad" /></View>
                <View style={{ width: 96 }}><Label>Qty</Label><TextField value={qty} onChangeText={(v) => setQty(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder={String(offer.quantity || rfq.quantity)} /></View>
              </View>
              <View><Label>Message (optional)</Label><TextField value={note} onChangeText={(v) => setNote(v.slice(0, 2000))} /></View>
              <Button icon={Send} disabled={busy} onPress={sendOffer} label={p.canQuote ? (rfq.status === 'Quotation Sent' ? 'Update quotation' : 'Send quotation') : 'Send counter offer'} />
            </View>
          ) : null}
          {p.canReject ? <Button tone="outline" icon={XCircle} disabled={busy} label="Reject RFQ" onPress={() => setConfirmReject(true)} /> : null}
        </View>
      ) : null}

      <View className={`${box} gap-3`}>
        <View className="flex-row items-center gap-1.5"><MessageSquare size={15} color="#AE020B" /><Text className="text-sm font-bold text-gray-900 dark:text-white">Negotiation timeline</Text></View>
        {timeline.map((t) => {
          const mine = t.senderType === 'seller';
          const system = t.senderType === 'system';
          return (
            <View key={t._id} className={mine ? 'items-end' : system ? 'items-center' : 'items-start'}>
              <View className={`max-w-[88%] p-3 rounded-xl ${system ? 'bg-gray-100 dark:bg-white/5' : mine ? 'bg-red-50 border border-red-100' : 'bg-white dark:bg-[#232323] border border-gray-200 dark:border-white/10'}`}>
                <Text className="text-[10px] font-semibold text-gray-500">{system ? 'System' : `${t.senderName || t.senderType} · ${t.senderType}`} · {ACTION_LABEL[t.action] || t.action}</Text>
                {t.priceOffer != null ? <Text className="text-sm font-bold text-gray-900 dark:text-white mt-0.5">{formatPrice(t.priceOffer)} <Text className="text-xs font-normal text-gray-500">x {t.quantity}</Text></Text> : null}
                {t.message ? <Text className="text-xs text-gray-700 dark:text-gray-300 mt-0.5">{t.message}</Text> : null}
                <Text className="text-[10px] text-gray-400 mt-1">{dt(t.createdAt)}</Text>
              </View>
            </View>
          );
        })}
        {p.canMessage ? (
          <>
            <View className="flex-row items-center gap-2">
              <View className="flex-1"><TextField value={chat} onChangeText={(v) => setChat(v.slice(0, 2000))} placeholder="Write a message..." /></View>
              <Pressable onPress={() => chat.trim() && act('message', { message: chat.trim() }, 'Message sent')} disabled={busy || !chat.trim()} className={`w-12 h-12 rounded-xl bg-[#AE020B] items-center justify-center ${busy || !chat.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send message">
                <Send size={18} color="#FFFFFF" />
              </Pressable>
            </View>
            <Text className="text-[10px] text-gray-400">For your safety, phone numbers, emails and payment details are not allowed in messages.</Text>
          </>
        ) : null}
      </View>

      <ConfirmSheet open={confirmReject} title="Reject this RFQ?" message="This cannot be undone." confirmLabel="Reject RFQ" danger
        onCancel={() => setConfirmReject(false)} onConfirm={() => { setConfirmReject(false); act('reject', { message: note }, 'RFQ rejected'); }} />
    </VendorShell>
  );
}

export default VendorConsumerRFQs;
