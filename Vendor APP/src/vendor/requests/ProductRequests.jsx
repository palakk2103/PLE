import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Search, Inbox, Check, X, Info, Eye, User, Calendar, Package, IndianRupee, MessageSquare, Maximize2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Chips, Empty, fmtDate } from '../components/ui';
import api from '../../shared/utils/api';
import TransactionBox from '../../shared/components/sourceNow/TransactionBox';

// SourceNow states in which the transaction is confirmed and binding (mirrors the backend).
const BINDING_STATES = ['TRANSACTION_CONFIRMED', 'PO_GENERATED', 'PAYMENT_PENDING', 'PAYMENT_COMPLETED', 'FULFILMENT_IN_PROGRESS', 'COMPLETED'];
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { submitUnflagAppeal } from '../../modules/Vendor/services/vendorService';

const idOf = (v) => (v?._id ? String(v._id) : String(v || ''));

/** The buyer's latest counter-offer while the vendor still has to answer it. */
function pendingChangeOf(req, vendorId) {
  if (req?.status !== 'Negotiation') return null;
  if (idOf(req.acceptedVendorId) !== String(vendorId)) return null;
  const latest = req.changeRequests?.[req.changeRequests.length - 1];
  if (latest) return latest;
  const log = [...(req.auditLog || [])].reverse().find((a) => a.action === 'CUSTOMER_REQUESTED_CHANGES'
    && (!req.vendorAcceptedAt || new Date(a.timestamp) >= new Date(req.vendorAcceptedAt)));
  return log ? { message: log.reason, requestedAt: log.timestamp } : null;
}

function ChangePanel({ change }) {
  return (
    <View className="bg-amber-50 border border-amber-300 rounded-xl p-3 gap-2">
      <View className="flex-row justify-between gap-2">
        <Text className="text-xs font-extrabold text-amber-800">🔄 Customer Requested Changes</Text>
        {change.requestedAt ? <Text className="text-[10px] text-amber-700">{new Date(change.requestedAt).toLocaleString()}</Text> : null}
      </View>
      <View className="flex-row flex-wrap gap-3">
        {change.quotedUnitPrice ? <Text className="text-xs text-gray-600">Your Quoted: <Text className="font-bold">₹{change.quotedUnitPrice}/unit</Text></Text> : null}
        {change.desiredPrice ? <Text className="text-xs text-amber-800">Customer's New Price: <Text className="font-bold">₹{change.desiredPrice}/unit</Text></Text> : null}
        {change.desiredDelivery ? <Text className="text-xs text-gray-700">Desired Delivery: <Text className="font-bold">{change.desiredDelivery}</Text></Text> : null}
      </View>
      <Text className="text-xs text-gray-800 font-medium">{change.message}</Text>
      <Text className="text-[11px] text-amber-700">Submit a revised quotation to respond.</Text>
    </View>
  );
}

const countdown = (expiresAt) => {
  if (!expiresAt) return '—';
  const diff = new Date(expiresAt) - new Date();
  if (diff <= 0) return 'Expired';
  return `${Math.floor(diff / 86400000)}d ${Math.floor((diff % 86400000) / 3600000)}h remaining`;
};

const statusBox = (s) => (s === 'Submitted' ? 'bg-blue-50 border-blue-100' : s === 'Under Review' ? 'bg-yellow-50 border-yellow-100' : 'bg-purple-50 border-purple-100');
const statusText = (s) => (s === 'Submitted' ? 'text-blue-700' : s === 'Under Review' ? 'text-yellow-700' : 'text-purple-700');

function StatusTag({ status }) {
  return <View className={`px-2 py-0.5 rounded-full border ${statusBox(status)}`}><Text className={`text-[10px] font-extrabold uppercase ${statusText(status)}`}>{status}</Text></View>;
}

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

const TABS = [
  { value: 'all', label: 'All Requests' },
  { value: 'pending', label: 'Pending' },
  { value: 'responded', label: 'Responded' },
  { value: 'open_windows', label: '🏪 Open Windows' },
];
const CHANNELS = [{ value: 'All', label: 'All Channels' }, { value: 'General', label: 'Marketplace' }, { value: 'Direct', label: 'Direct' }];
const EMPTY_QUOTE = { unitPrice: '', totalPrice: '', deliveryEstimate: '', additionalTerms: '', notes: '' };

/** Port of Vendor/pages/ProductRequests ("Source Now"): buyers' custom product requests. */
export function VendorProductRequests() {
  const navigate = useNavigate();
  const { vendor, refreshProfile } = useVendorAuthStore();
  const vendorId = vendor?._id || vendor?.id || '';
  const [requests, setRequests] = useState([]);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('all');
  const [channel, setChannel] = useState('All');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(false);
  const [details, setDetails] = useState(null);
  const [respond, setRespond] = useState(null); // { req, type: 'supply' | 'need_info' }
  const [respondData, setRespondData] = useState({ price: '', days: '', comment: '' });
  const [quoteFor, setQuoteFor] = useState(null);
  const [txFor, setTxFor] = useState(null);
  const [quote, setQuote] = useState(EMPTY_QUOTE);
  const [busy, setBusy] = useState(false);
  const [releaseFor, setReleaseFor] = useState(null);
  const [releaseReason, setReleaseReason] = useState('');
  const [extendFor, setExtendFor] = useState(null);
  const [extendDays, setExtendDays] = useState('');
  const [extendReason, setExtendReason] = useState('');
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealReason, setAppealReason] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = { page, limit: 10 };
      if (tab === 'pending') params.status = 'Pending';
      if (tab === 'responded') params.status = 'Seller Responded';
      if (channel !== 'All') params.type = channel;
      const res = await api.get('/vendor/product-requests', { params });
      if (res?.success || res?.statusCode === 200) {
        setRequests((res.data?.requests || []).map((r) => ({ ...r, id: r.requestId, date: r.createdAt })));
        setPages(res.data?.pagination?.pages || 1);
      }
    } catch {
      toast.error('Failed to load requests.');
    } finally {
      setLoading(false);
    }
  }, [tab, channel, page]);

  useEffect(() => { load(); }, [load]);

  const ok = (res) => res?.success || res?.statusCode === 200;

  const submitRespond = async () => {
    const { req, type } = respond;
    if (type === 'supply') {
      if (!respondData.price || Number(respondData.price) <= 0) return toast.error('Please enter a valid price');
      if (!respondData.days || Number(respondData.days) <= 0) return toast.error('Please enter valid delivery days');
    } else if (!respondData.comment.trim()) return toast.error('Please enter information request comments');
    try {
      const res = await api.put(`/vendor/product-requests/${req.id}/respond`, {
        responseType: type === 'supply' ? 'Can Supply' : 'Need Info',
        offeredPrice: type === 'supply' ? Number(respondData.price) : undefined,
        deliveryTimeline: type === 'supply' ? Number(respondData.days) : undefined,
        message: respondData.comment || (type === 'supply' ? 'We can fulfill this product request.' : ''),
      });
      if (ok(res)) {
        toast.success('Response submitted successfully!');
        setRespond(null);
        if (details?.id === req.id) setDetails(null);
        load();
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit response.');
    }
    return null;
  };

  const cannotSupply = async (req) => {
    try {
      const res = await api.put(`/vendor/product-requests/${req.id}/respond`, { responseType: 'Need Info', message: 'We are unable to fulfill this request at this moment.' });
      if (ok(res)) { toast.success('Response submitted successfully!'); load(); }
    } catch {
      toast.error('Failed to submit response.');
    }
  };

  const acceptWindow = async (req) => {
    if (vendor?.isFlagged) return toast.error('Your account is FLAGGED. You cannot accept new product requests.');
    setBusy(true);
    try {
      const res = await api.post(`/vendor/product-requests/${req.requestId || req.id}/accept-window`, {});
      if (ok(res)) { toast.success('✅ Request accepted! You have 7 days to submit a quotation.'); load(); }
    } catch (err) {
      toast.error(err?.message || 'Failed to accept request. Another vendor may have accepted first.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const submitQuote = async () => {
    if (!quote.unitPrice || !quote.totalPrice) return toast.error('Unit price and total price are required.');
    setBusy(true);
    try {
      const res = await api.post(`/vendor/product-requests/${quoteFor.requestId || quoteFor.id}/submit-quotation`, {
        unitPrice: Number(quote.unitPrice), totalPrice: Number(quote.totalPrice), deliveryEstimate: quote.deliveryEstimate, additionalTerms: quote.additionalTerms, notes: quote.notes,
      });
      if (ok(res)) {
        toast.success('Quotation submitted! Customer and Admin have been notified.');
        setQuoteFor(null);
        setQuote(EMPTY_QUOTE);
        load();
      }
    } catch (err) {
      toast.error(err?.message || 'Failed to submit quotation.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const release = async () => {
    setBusy(true);
    try {
      const res = await api.post(`/vendor/product-requests/${releaseFor.requestId || releaseFor.id}/release`, { reason: releaseReason || 'Vendor unable to fulfill the request.' });
      if (ok(res)) { toast.success('Request released. Other vendors can now accept.'); setReleaseFor(null); setReleaseReason(''); load(); }
    } catch (err) {
      toast.error(err?.message || 'Failed to release request.');
    } finally {
      setBusy(false);
    }
  };

  const extend = async () => {
    const days = parseInt(extendDays, 10);
    if (!days || days < 1 || days > 30) return toast.error('Please enter a number of days between 1 and 30.');
    if (!extendReason.trim()) return toast.error('Please provide a reason for the extension request.');
    setBusy(true);
    try {
      const res = await api.post(`/vendor/product-requests/${extendFor.requestId || extendFor.id}/request-extension`, { additionalDays: days, reason: extendReason.trim() });
      if (ok(res)) {
        toast.success('✅ Extension request submitted! Customer has been notified.');
        setExtendFor(null); setExtendDays(''); setExtendReason('');
        load();
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit extension request.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const appeal = async () => {
    if (!appealReason.trim()) return toast.error('Please provide an explanation or reason for your unflag appeal.');
    setBusy(true);
    try {
      await submitUnflagAppeal(appealReason.trim());
      toast.success('Unflag appeal submitted! Administrator has been notified.');
      setAppealOpen(false);
      setAppealReason('');
      await refreshProfile?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit appeal.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const chat = async (req) => {
    const reqId = req.requestId || req.id;
    try {
      const res = await api.post(`/vendor/product-requests/${reqId}/chat/initiate`);
      const threadId = res?.data?._id;
      toast.success('Opening chat with customer...');
      navigate(threadId ? `/vendor/chat?threadId=${threadId}&requestId=${reqId}` : `/vendor/chat?requestId=${reqId}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Navigating to chat...');
      navigate(`/vendor/chat?requestId=${reqId}`);
    }
  };

  const visible = requests.filter((r) => {
    const q = query.toLowerCase();
    if (!(String(r.productName || '').toLowerCase().includes(q) || String(r.id || '').toLowerCase().includes(q) || String(r.description || '').toLowerCase().includes(q))) return false;
    if (channel === 'General' && r.requestType !== 'GENERAL') return false;
    if (channel === 'Direct' && r.requestType !== 'SHOP_SPECIFIC') return false;
    const mine = idOf(r.acceptedVendorId) === String(vendorId);
    const responded = r.sellerResponses?.some((s) => String(s.sellerId) === String(vendorId))
      || r.assignedVendors?.some((v) => String(v.vendorId) === String(vendorId) && v.status === 'RESPONDED')
      || (r.windowStatus === 'VENDOR_LOCKED' && mine);
    if (tab === 'pending') return mine || (!responded && !['Rejected', 'Product Added', 'Confirmed', 'Completed'].includes(r.status));
    if (tab === 'responded') return responded;
    if (tab === 'open_windows') return r.windowStatus === 'OPEN' || r.windowStatus === 'REOPENED' || mine;
    return true;
  });

  const canExtend = (r) => !r.extensionRequest || ['NONE', 'REJECTED', 'APPROVED'].includes(r.extensionRequest.status);

  return (
    <VendorShell title="Source Now" back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Source Now</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Respond to custom product requests from buyers on the marketplace</Text>
      </View>

      {vendor?.isFlagged ? (
        <View className="bg-rose-50 border border-rose-200 rounded-xl p-4 gap-2">
          <View className="flex-row items-center gap-2 flex-wrap">
            <Text className="font-bold text-rose-900 text-sm">⚠️ Your Vendor Account is Currently FLAGGED</Text>
            {vendor?.strikeCount > 0 ? <View className="px-2 py-0.5 rounded-full bg-rose-200"><Text className="text-xs font-bold text-rose-800">{vendor.strikeCount} {vendor.strikeCount === 1 ? 'Strike' : 'Strikes'}</Text></View> : null}
          </View>
          <Text className="text-xs text-rose-700"><Text className="font-bold">Reason:</Text> {vendor?.flagReason || 'You failed to fulfill or release an accepted product request within the deadline.'}</Text>
          <Text className="text-xs text-rose-700">⛔ You are temporarily restricted from accepting new product requests.</Text>
          {vendor?.unflagAppeal?.status === 'PENDING' ? (
            <View className="p-3 rounded-lg bg-amber-50 border border-amber-200 gap-1">
              <Text className="text-xs font-bold text-amber-800">⏳ Unflag Appeal Submitted & Under Admin Review</Text>
              <Text className="text-xs text-amber-700 italic">"{vendor.unflagAppeal.reason}"</Text>
              {vendor.unflagAppeal.requestedAt ? <Text className="text-[11px] text-amber-600">Submitted on: {new Date(vendor.unflagAppeal.requestedAt).toLocaleString()}</Text> : null}
            </View>
          ) : (
            <Pressable onPress={() => setAppealOpen(true)} className="self-start px-3.5 py-2 bg-amber-600 rounded-lg">
              <Text className="text-white text-xs font-bold">📝 {vendor?.unflagAppeal?.status === 'REJECTED' ? 'Re-submit Unflag Appeal' : 'Request Unflag / Appeal'}</Text>
            </Pressable>
          )}
          {vendor?.unflagAppeal?.status === 'REJECTED' ? (
            <View className="p-2.5 rounded-lg bg-red-50 border border-red-200">
              <Text className="text-xs font-bold text-red-700">❌ Previous Appeal Rejected by Administrator</Text>
              {vendor.unflagAppeal.adminRemarks ? <Text className="text-xs text-red-600 mt-0.5"><Text className="font-bold">Admin Remarks:</Text> {vendor.unflagAppeal.adminRemarks}</Text> : null}
            </View>
          ) : null}
        </View>
      ) : null}

      <Chips options={TABS} value={tab} onChange={(v) => { setTab(v); setPage(1); }} />
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search requests..." />
      <Chips options={CHANNELS} value={channel} onChange={(v) => { setChannel(v); setPage(1); }} />

      {visible.length === 0 ? (
        loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading requests...</Text> : (
          <View className="items-center py-10 gap-2"><Inbox size={36} color="#D1D5DB" /><Text className="font-bold text-gray-700 dark:text-gray-200">No Source Now requests found</Text><Text className="text-xs text-gray-500">Check back later for new requests</Text></View>
        )
      ) : visible.map((r) => {
        const mine = idOf(r.acceptedVendorId) === String(vendorId) && Boolean(vendorId);
        const myResponse = r.sellerResponses?.find((s) => String(s.sellerId) === String(vendorId));
        const change = pendingChangeOf(r, vendorId);
        const windowOpen = (r.windowStatus === 'OPEN' || r.windowStatus === 'REOPENED') && !mine;
        const lockedMine = (r.windowStatus === 'VENDOR_LOCKED' || r.status === 'Vendor Accepted') && mine;
        return (
          <View key={r.id} className="bg-white dark:bg-[#1A1A1A] rounded-2xl p-4 border border-gray-200 dark:border-white/5 gap-3">
            <View className="flex-row items-center justify-between gap-2">
              <Text className="text-[11px] font-bold text-gray-400" numberOfLines={1}>{r.id}</Text>
              <View className="flex-row items-center gap-2">
                <StatusTag status={r.status} />
                <Pressable onPress={() => setDetails(r)} className="flex-row items-center gap-1 px-2 py-1 rounded-lg bg-gray-100 dark:bg-white/10"><Eye size={12} color="#374151" /><Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-200">Details</Text></Pressable>
              </View>
            </View>
            <Pressable onPress={() => setDetails(r)} className="flex-row gap-3">
              {r.image ? <Img src={r.image} style={{ width: 56, height: 56, borderRadius: 10 }} /> : (
                <View className="w-14 h-14 rounded-xl bg-indigo-50 items-center justify-center"><Text className="text-xl font-bold text-indigo-600">{r.productName?.charAt(0).toUpperCase() || 'P'}</Text></View>
              )}
              <View className="flex-1 gap-1">
                <Text className="font-bold text-sm text-gray-900 dark:text-white" numberOfLines={2}>{r.productName}</Text>
                <View className="flex-row flex-wrap gap-1.5">
                  {r.category ? <View className="px-2 py-0.5 rounded bg-gray-100 dark:bg-white/10"><Text className="text-[10px] text-gray-600 dark:text-gray-300">{r.category}</Text></View> : null}
                  <Text className="text-[10px] font-semibold text-indigo-600">{r.requestType === 'SHOP_SPECIFIC' ? `🏪 Direct: ${r.targetEntityId?.storeName || r.targetEntityId?.name || 'Direct Store'}` : '🌐 Marketplace Request'}</Text>
                </View>
              </View>
            </Pressable>
            <View className="flex-row flex-wrap gap-x-4 gap-y-1 p-2.5 rounded-lg bg-gray-50 dark:bg-white/5">
              <View className="flex-row items-center gap-1"><Package size={12} color="#6B7280" /><Text className="text-xs text-gray-600 dark:text-gray-300">Qty: <Text className="font-bold">{r.quantity}</Text></Text></View>
              <View className="flex-row items-center gap-1"><IndianRupee size={12} color="#6B7280" /><Text className="text-xs text-gray-600 dark:text-gray-300">Budget: <Text className="font-bold">₹{r.expectedBudget}</Text></Text></View>
              <View className="flex-row items-center gap-1"><Calendar size={12} color="#6B7280" /><Text className="text-xs text-gray-600 dark:text-gray-300">{fmtDate(r.date)}</Text></View>
              {r.userId?.name ? <View className="flex-row items-center gap-1"><User size={12} color="#6B7280" /><Text className="text-xs text-gray-600 dark:text-gray-300">{r.userId.name}</Text></View> : null}
            </View>
            {r.description ? <View><Text className="text-[11px] font-bold text-gray-500">Specifications:</Text><Text className="text-xs text-gray-700 dark:text-gray-300" numberOfLines={3}>{r.description}</Text></View> : null}

            {windowOpen ? (
              <View className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 gap-1">
                <View className="flex-row justify-between"><Text className="text-xs font-bold text-emerald-800">🏪 Vendor Window Open</Text><Text className="text-[11px] text-emerald-700">{countdown(r.windowExpiresAt)}</Text></View>
                <Text className="text-[11px] text-emerald-700">{r.requestType === 'SHOP_SPECIFIC' ? 'PLE Admin allocated this request, made specifically for your store, to you.' : 'PLE Admin allocated this request to you.'} Accept it to lock it for 7 days.</Text>
              </View>
            ) : null}
            {r.windowStatus === 'VENDOR_LOCKED' && !mine ? <Text className="text-xs text-gray-500 p-2.5 rounded-lg bg-gray-100 dark:bg-white/10">🔒 This request is currently assigned to another vendor</Text> : null}
            {lockedMine ? (
              <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 gap-2">
                <View className="flex-row justify-between"><Text className="text-xs font-bold text-blue-800">✅ You accepted this request</Text><Text className="text-[11px] text-blue-700">{countdown(r.vendorFulfillmentExpiresAt)}</Text></View>
                <Text className="text-[11px] text-blue-700">Submit a quotation to the customer within your 7-day window.</Text>
                {r.extensionRequest?.status === 'PENDING' ? <Text className="text-[11px] text-amber-700">⏳ Extension Request Pending: awaiting customer approval for {r.extensionRequest.requestedDays} extra day(s)</Text> : null}
                {r.extensionRequest?.status === 'APPROVED' ? <Text className="text-[11px] text-emerald-700">✅ Last Extension Approved. New deadline: {r.vendorFulfillmentExpiresAt ? new Date(r.vendorFulfillmentExpiresAt).toDateString() : '—'}</Text> : null}
                {r.extensionRequest?.status === 'REJECTED' ? <Text className="text-[11px] text-red-700">❌ Extension Request Rejected. Original deadline applies. You may submit a new request.</Text> : null}
                {r.userId ? (
                  <View className="flex-row items-center gap-2 flex-wrap">
                    <Text className="text-[11px] font-semibold text-gray-700">Buyer: {r.userId.name || 'Customer'}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {change ? <ChangePanel change={change} /> : null}

            {windowOpen ? (
              <Pressable onPress={() => acceptWindow(r)} disabled={busy || vendor?.isFlagged} className={`h-11 rounded-xl items-center justify-center ${vendor?.isFlagged ? 'bg-gray-300' : 'bg-emerald-600'} ${busy ? 'opacity-60' : ''}`}>
                <Text className="font-bold text-white text-sm">{vendor?.isFlagged ? '⛔ Account Flagged (Cannot Accept)' : busy ? 'Accepting...' : '🏪 Accept This Request'}</Text>
              </Pressable>
            ) : lockedMine ? (
              <View className="gap-2">
                <Pressable testID="open-transaction-box" onPress={() => setTxFor(r)} className="h-11 rounded-xl bg-blue-600 items-center justify-center"><Text className="font-bold text-white text-sm">{BINDING_STATES.includes(r.procurementState) ? '📦 Open Transaction Box (confirmed)' : r.procurementState === 'AWAITING_VENDOR_CONFIRMATION' ? '✅ Customer confirmed: review & confirm' : change ? '📋 Revise Proposal (Transaction Box)' : '📋 Transaction Box: Send Quotation'}</Text></Pressable>
                <View className="flex-row gap-2">
                  <Pressable onPress={() => chat(r)} className="flex-1 h-10 rounded-xl border border-blue-300 flex-row items-center justify-center gap-1.5"><MessageSquare size={13} color="#2563EB" /><Text className="text-xs font-semibold text-blue-700">Chat</Text></Pressable>
                  {canExtend(r) ? <Pressable onPress={() => { setExtendFor(r); setExtendDays(''); setExtendReason(''); }} className="flex-1 h-10 rounded-xl border border-amber-300 flex-row items-center justify-center gap-1.5"><Calendar size={13} color="#D97706" /><Text className="text-xs font-semibold text-amber-700">+Days</Text></Pressable> : null}
                  {!BINDING_STATES.includes(r.procurementState) && r.procurementState !== 'DISPUTED' ? <Pressable onPress={() => setReleaseFor(r)} className="flex-1 h-10 rounded-xl border border-red-300 items-center justify-center"><Text className="text-xs font-semibold text-red-600">Release</Text></Pressable> : null}
                </View>
              </View>
            ) : myResponse ? (
              <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-1">
                <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-800 dark:text-gray-100">Your Response: {myResponse.responseType}</Text><Text className="text-[11px] text-gray-400">{fmtDate(myResponse.date)}</Text></View>
                {myResponse.message ? <Text className="text-xs text-gray-600 dark:text-gray-300">{myResponse.message}</Text> : null}
                {myResponse.responseType === 'Can Supply' ? <Text className="text-xs font-semibold text-emerald-700">Offered Price: ₹{myResponse.offeredPrice} | Delivery: {myResponse.deliveryTimeline} days</Text> : null}
              </View>
            ) : (
              <View className="flex-row gap-2">
                <Pressable onPress={() => { setRespond({ req: r, type: 'supply' }); setRespondData({ price: '', days: '', comment: '' }); }} className="flex-1 h-10 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-1"><Check size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Can Supply</Text></Pressable>
                <Pressable onPress={() => cannotSupply(r)} className="flex-1 h-10 rounded-xl bg-red-50 border border-red-200 flex-row items-center justify-center gap-1"><X size={14} color="#DC2626" /><Text className="text-xs font-bold text-red-600">Cannot</Text></Pressable>
                <Pressable onPress={() => { setRespond({ req: r, type: 'need_info' }); setRespondData({ price: '', days: '', comment: '' }); }} className="flex-1 h-10 rounded-xl bg-amber-50 border border-amber-200 flex-row items-center justify-center gap-1"><Info size={14} color="#D97706" /><Text className="text-xs font-bold text-amber-700">Need Info</Text></Pressable>
              </View>
            )}
          </View>
        );
      })}

      {pages > 1 ? (
        <View className="flex-row items-center justify-center gap-3">
          <Pressable disabled={page <= 1} onPress={() => setPage((p) => p - 1)} className={`px-4 h-9 rounded-lg border border-gray-300 justify-center ${page <= 1 ? 'opacity-40' : ''}`}><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Previous</Text></Pressable>
          <Text className="text-xs text-gray-500">Page {page} of {pages}</Text>
          <Pressable disabled={page >= pages} onPress={() => setPage((p) => p + 1)} className={`px-4 h-9 rounded-lg border border-gray-300 justify-center ${page >= pages ? 'opacity-40' : ''}`}><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Next</Text></Pressable>
        </View>
      ) : null}

      {/* Full request details */}
      <BottomSheet open={!!details} onClose={() => setDetails(null)} title={details?.productName || 'Request'} subtitle={details?.id} fullScreen>
        {details ? (() => {
          const mine = idOf(details.acceptedVendorId) === String(vendorId) && Boolean(details.acceptedVendorId);
          const change = pendingChangeOf(details, vendorId);
          const ext = details.extensionRequest;
          return (
            <View className="gap-4 pb-6">
              <StatusTag status={details.status} />
              {details.image ? (
                <View className="gap-2">
                  <L>Reference Image Uploaded by Buyer</L>
                  <Img src={details.image} style={{ width: '100%', height: 220, borderRadius: 12 }} resizeMode="contain" />
                  <Pressable onPress={() => Linking.openURL(details.image)} className="flex-row items-center gap-1.5 self-start"><Maximize2 size={13} color="#4F46E5" /><Text className="text-xs font-semibold text-indigo-600">View Full Image</Text></Pressable>
                </View>
              ) : null}
              <View className="flex-row flex-wrap gap-y-3">
                {[
                  ['Category', details.category],
                  ['Quantity Required', `${details.quantity} units`],
                  ['Expected Budget', `₹${details.expectedBudget}`],
                  ['Request Type', details.requestType === 'SHOP_SPECIFIC' ? 'Direct Shop Request' : 'Marketplace Request'],
                  ['Target Store', details.targetEntityId?.storeName || details.targetEntityId?.name || (details.requestType === 'SHOP_SPECIFIC' ? 'Direct Shop' : 'All Marketplace Vendors')],
                  ['Submitted Date', fmtDate(details.date)],
                ].map(([k, v]) => (
                  <View key={k} style={{ width: '50%' }}><Text className="text-[11px] text-gray-500">{k}</Text><Text className="text-sm font-bold text-gray-900 dark:text-white">{v}</Text></View>
                ))}
              </View>
              <View>
                <L>Full Requirements & Specifications</L>
                <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5"><Text className="text-sm text-gray-700 dark:text-gray-300">{details.description || 'No specific detailed description provided by buyer.'}</Text></View>
              </View>
              {details.userId ? <View><L>Buyer Information</L><Text className="text-sm text-gray-700 dark:text-gray-300">Name: <Text className="font-bold">{details.userId.name || 'Buyer'}</Text></Text></View> : null}
              {mine && ext && ext.status !== 'NONE' ? (
                <View className={`p-3 rounded-xl border gap-1 ${ext.status === 'PENDING' ? 'bg-amber-50 border-amber-200' : ext.status === 'APPROVED' ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'}`}>
                  <Text className="text-sm font-extrabold text-gray-800">{ext.status === 'PENDING' ? '⏳ Extension Request Pending' : ext.status === 'APPROVED' ? '✅ Last Extension Approved' : '❌ Last Extension Rejected'}</Text>
                  <Text className="text-xs text-gray-700">Requested: {ext.requestedDays} day(s) · Current deadline: {ext.currentDeadline ? new Date(ext.currentDeadline).toDateString() : '—'} · Proposed: {ext.proposedDeadline ? new Date(ext.proposedDeadline).toDateString() : '—'}</Text>
                  {ext.reason ? <Text className="text-xs text-gray-700">Reason: {ext.reason}</Text> : null}
                  {ext.respondedAt ? <Text className="text-[11px] text-gray-500">Responded on: {new Date(ext.respondedAt).toLocaleString()}</Text> : null}
                </View>
              ) : null}
              {change ? <ChangePanel change={change} /> : null}
              {mine ? (
                <View className="gap-2">
                  <Pressable onPress={() => { const r = details; setDetails(null); setTxFor(r); }} className="h-11 rounded-xl bg-blue-600 items-center justify-center"><Text className="font-bold text-white">📋 Transaction Box</Text></Pressable>
                  {canExtend(details) ? <Pressable onPress={() => { const r = details; setDetails(null); setExtendFor(r); setExtendDays(''); setExtendReason(''); }} className="h-11 rounded-xl border border-amber-300 items-center justify-center"><Text className="font-semibold text-amber-700">Request More Days</Text></Pressable> : null}
                  <Pressable onPress={() => { const r = details; setDetails(null); chat(r); }} className="h-11 rounded-xl border border-blue-300 items-center justify-center"><Text className="font-semibold text-blue-700">Chat with Customer</Text></Pressable>
                </View>
              ) : (
                <View className="gap-2">
                  <Pressable onPress={() => { setRespond({ req: details, type: 'supply' }); setRespondData({ price: '', days: '', comment: '' }); }} className="h-11 rounded-xl bg-emerald-600 items-center justify-center"><Text className="font-bold text-white">Offer Supply Proposal</Text></Pressable>
                  <Pressable onPress={() => { setRespond({ req: details, type: 'need_info' }); setRespondData({ price: '', days: '', comment: '' }); }} className="h-11 rounded-xl border border-amber-300 items-center justify-center"><Text className="font-semibold text-amber-700">Request Information</Text></Pressable>
                </View>
              )}
            </View>
          );
        })() : null}
      </BottomSheet>

      {/* Supply / need info */}
      <BottomSheet open={!!respond} onClose={() => setRespond(null)} title={respond?.type === 'supply' ? 'Offer to Supply' : 'Request More Information'} subtitle={respond?.req?.productName} footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setRespond(null)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={submitRespond} className="flex-[2] h-12 rounded-xl bg-[#AE020B] items-center justify-center"><Text className="font-bold text-white">Submit Response</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          {respond?.type === 'supply' ? (
            <View className="flex-row gap-2">
              <View className="flex-1"><L>Your Price Offer (₹)</L><TextField value={respondData.price} onChangeText={(v) => setRespondData((d) => ({ ...d, price: v }))} keyboardType="decimal-pad" placeholder="E.g. 4800" /></View>
              <View className="flex-1"><L>Delivery Time (Days)</L><TextField value={respondData.days} onChangeText={(v) => setRespondData((d) => ({ ...d, days: v }))} keyboardType="number-pad" placeholder="E.g. 5" /></View>
            </View>
          ) : null}
          <View>
            <L>{respond?.type === 'supply' ? 'Message (optional)' : 'What information do you need?'}</L>
            <TextField multiline value={respondData.comment} onChangeText={(v) => setRespondData((d) => ({ ...d, comment: v }))} placeholder={respond?.type === 'supply' ? 'Details about warranty, brand, accessories...' : 'What size, color preference, compatibility model are you looking for?'} />
          </View>
        </View>
      </BottomSheet>

      {/* Quotation */}
      <BottomSheet open={!!quoteFor} onClose={() => setQuoteFor(null)} title="Submit Quotation" subtitle={quoteFor ? `${quoteFor.productName} · Qty ${quoteFor.quantity} · Budget ₹${quoteFor.expectedBudget || 'N/A'}` : ''} footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setQuoteFor(null)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={submitQuote} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-blue-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">{busy ? 'Submitting...' : 'Submit Quotation'}</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          {quoteFor && pendingChangeOf(quoteFor, vendorId) ? <ChangePanel change={pendingChangeOf(quoteFor, vendorId)} /> : null}
          <View className="flex-row gap-2">
            <View className="flex-1"><L>Unit Price (₹) *</L><TextField value={quote.unitPrice} onChangeText={(v) => setQuote((q) => ({ ...q, unitPrice: v, totalPrice: v ? String(Number(v) * (quoteFor?.quantity || 1)) : '' }))} keyboardType="decimal-pad" placeholder="Price per unit" /></View>
            <View className="flex-1"><L>Total Price (₹) *</L><TextField value={quote.totalPrice} onChangeText={(v) => setQuote((q) => ({ ...q, totalPrice: v }))} keyboardType="decimal-pad" placeholder="Total amount" /></View>
          </View>
          <View><L>Delivery Estimate</L><TextField value={quote.deliveryEstimate} onChangeText={(v) => setQuote((q) => ({ ...q, deliveryEstimate: v }))} placeholder="e.g. 3-5 business days" /></View>
          <View><L>Additional Terms / Warranty</L><TextField multiline value={quote.additionalTerms} onChangeText={(v) => setQuote((q) => ({ ...q, additionalTerms: v }))} placeholder="e.g. 1-year brand warranty, free delivery included" /></View>
          <View><L>Notes to Customer & Admin</L><TextField multiline value={quote.notes} onChangeText={(v) => setQuote((q) => ({ ...q, notes: v }))} placeholder="Specifications or brand information..." /></View>
        </View>
      </BottomSheet>

      {/* Extension */}
      <BottomSheet open={!!extendFor} onClose={() => setExtendFor(null)} title="Request Extended Days" subtitle={extendFor?.productName} footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setExtendFor(null)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={extend} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-amber-600 items-center justify-center ${busy ? 'opacity-60' : ''}`}><Text className="font-bold text-white">{busy ? 'Submitting...' : '📅 Submit Extension Request'}</Text></Pressable>
        </View>
      )}>
        {extendFor ? (
          <View className="gap-3 pb-2">
            <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-1">
              <Text className="text-xs text-gray-600 dark:text-gray-300">Current deadline: <Text className="font-bold">{extendFor.vendorFulfillmentExpiresAt ? new Date(extendFor.vendorFulfillmentExpiresAt).toDateString() : '—'}</Text></Text>
              <Text className="text-xs text-gray-600 dark:text-gray-300">Time remaining: <Text className="font-bold">{countdown(extendFor.vendorFulfillmentExpiresAt)}</Text></Text>
              {parseInt(extendDays, 10) > 0 && extendFor.vendorFulfillmentExpiresAt ? (
                <Text className="text-xs text-emerald-700">Proposed new deadline: <Text className="font-bold">{new Date(new Date(extendFor.vendorFulfillmentExpiresAt).getTime() + parseInt(extendDays, 10) * 86400000).toDateString()}</Text></Text>
              ) : null}
            </View>
            <View><L>Additional Days Requested *</L><TextField value={extendDays} onChangeText={setExtendDays} keyboardType="number-pad" placeholder="1 – 30 days" maxLength={2} /><Text className="text-[11px] text-gray-400 mt-1">Maximum 30 additional days per request.</Text></View>
            <View><L>Reason for Extension *</L><TextField multiline value={extendReason} onChangeText={(v) => setExtendReason(v.slice(0, 500))} placeholder="e.g. Awaiting import clearance, supplier delay, custom manufacturing required..." /><Text className="text-[11px] text-gray-400 mt-1">{extendReason.length}/500 characters</Text></View>
            <Text className="text-[11px] text-amber-800 bg-amber-50 p-2.5 rounded-lg"><Text className="font-bold">Note:</Text> The customer must approve this extension request before the new deadline takes effect. You will be notified of their decision.</Text>
          </View>
        ) : null}
      </BottomSheet>

      {/* SourceNow Transaction Box */}
      <BottomSheet open={!!txFor} onClose={() => { setTxFor(null); load(); }} title="Transaction Box" subtitle={txFor ? `${txFor.productName} · Qty ${txFor.quantity}` : ''}>
        {txFor ? <TransactionBox role="vendor" requestId={txFor.requestId || txFor.id} onChanged={load} /> : null}
      </BottomSheet>

      {/* Release */}
      <BottomSheet open={!!releaseFor} onClose={() => setReleaseFor(null)} title="Release Product Request" footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => { setReleaseFor(null); setReleaseReason(''); }} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={release} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-red-600 items-center justify-center ${busy ? 'opacity-60' : ''}`}><Text className="font-bold text-white">{busy ? 'Releasing...' : 'Confirm Release'}</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          <Text className="text-sm text-gray-700 dark:text-gray-300">Are you sure you want to release <Text className="font-bold">{releaseFor?.productName}</Text>? The request will be reopened for other vendors to accept.</Text>
          <View><L>Reason for Releasing (Optional)</L><TextField multiline value={releaseReason} onChangeText={setReleaseReason} placeholder="e.g. Stock unavailable, unable to meet timeline..." /></View>
        </View>
      </BottomSheet>

      {/* Unflag appeal */}
      <BottomSheet open={appealOpen} onClose={() => setAppealOpen(false)} title="Submit Unflag Appeal" footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setAppealOpen(false)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={appeal} disabled={busy || !appealReason.trim()} className={`flex-[2] h-12 rounded-xl bg-amber-600 items-center justify-center ${busy || !appealReason.trim() ? 'opacity-60' : ''}`}><Text className="font-bold text-white">{busy ? 'Submitting...' : 'Send Appeal to Admin'}</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          <View className="p-3 rounded-xl bg-rose-50 border border-rose-200">
            <Text className="text-xs font-bold text-rose-800">Current Strike / Flag Info:</Text>
            <Text className="text-xs text-rose-700">• Reason: {vendor?.flagReason || 'Fulfillment deadline lapsed'}</Text>
            <Text className="text-xs text-rose-700">• Strikes: {vendor?.strikeCount || 1}</Text>
          </View>
          <View><L>Why should your account be unflagged?</L><TextField multiline value={appealReason} onChangeText={setAppealReason} placeholder="e.g. Stock has been replenished from our warehouse and we have dedicated staff to fulfill product requests on time..." /></View>
        </View>
      </BottomSheet>
    </VendorShell>
  );
}

export default VendorProductRequests;
