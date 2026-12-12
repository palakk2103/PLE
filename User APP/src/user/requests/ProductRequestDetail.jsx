import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, TextInput, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowLeft, CheckCircle, Clock, AlertCircle, MessageSquare, Check, X, RefreshCw } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import SourceNowPayment from './SourceNowPayment';
import TransactionBox from '../../shared/components/sourceNow/TransactionBox';
import { CompanyPoSelector } from '../shop/CheckoutParts';

const STATUS_STYLE = {
  Submitted: ['bg-blue-50 border-blue-200', 'text-blue-700'],
  'Under Review': ['bg-yellow-50 border-yellow-200', 'text-yellow-700'],
  'Vendor Sourcing': ['bg-purple-50 border-purple-200', 'text-purple-700'],
  'Vendor Window Open': ['bg-orange-50 border-orange-200', 'text-orange-700'],
  'Vendor Accepted': ['bg-blue-50 border-blue-200', 'text-blue-700'],
  'Quotation Submitted': ['bg-indigo-50 border-indigo-200', 'text-indigo-700'],
  'Quotation Approved': ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  'Final Proposal': ['bg-indigo-50 border-indigo-200', 'text-indigo-700'],
  Confirmed: ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  Accepted: ['bg-green-50 border-green-200', 'text-green-700'],
  Completed: ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  Rejected: ['bg-red-50 border-red-200', 'text-red-700'],
  Negotiation: ['bg-yellow-50 border-yellow-200', 'text-yellow-800'],
  'Customer Approved': ['bg-emerald-50 border-emerald-200', 'text-emerald-700'],
  Cancelled: ['bg-red-50 border-red-200', 'text-red-700'],
  Expired: ['bg-red-50 border-red-200', 'text-red-700'],
};
const EXT_TONE = {
  PENDING: { grad: ['#FFFBEB', '#FFF7ED'], border: 'border-amber-300', icon: '⏳', iconBox: 'bg-amber-100', title: 'text-amber-800', pill: ['bg-amber-200', 'text-amber-800'], body: 'text-amber-700' },
  APPROVED: { grad: ['#ECFDF5', '#F0FDFA'], border: 'border-emerald-200', icon: '✅', iconBox: 'bg-emerald-100', title: 'text-emerald-800', pill: ['bg-emerald-200', 'text-emerald-800'], body: 'text-emerald-700' },
  REJECTED: { grad: ['#FEF2F2', '#FFF1F2'], border: 'border-red-200', icon: '❌', iconBox: 'bg-red-100', title: 'text-red-800', pill: ['bg-red-200', 'text-red-800'], body: 'text-red-600' },
};
const formatCountdown = (expiresAt) => {
  if (!expiresAt) return null;
  const diff = new Date(expiresAt) - new Date();
  if (diff <= 0) return 'Expired';
  return `${Math.floor(diff / 86400000)}d ${Math.floor((diff % 86400000) / 3600000)}h remaining`;
};
const Box = ({ children, className = '' }) => <View className={`bg-white dark:bg-zinc-900 rounded-3xl p-5 border border-gray-100 dark:border-zinc-800 ${className}`}>{children}</View>;
const Stat = ({ label, value, labelClass = 'text-gray-400', valueClass = 'text-gray-700 dark:text-white font-bold text-xs' }) => (
  <View style={{ width: '47%' }}><Text className={`text-xs font-medium ${labelClass}`}>{label}</Text><Text className={valueClass}>{value}</Text></View>
);
const confirmThen = (title, message, fn) => Alert.alert(title, message, [{ text: 'Cancel', style: 'cancel' }, { text: 'Yes', onPress: fn }]);

/** Port of UserApp/pages/ProductRequestDetail.jsx (also under /b2b-dashboard/product-requests/:id). */
export function ProductRequestDetail() {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const isB2B = String(location.pathname || '').startsWith('/b2b-dashboard');
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showReject, setShowReject] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showChanges, setShowChanges] = useState(false);
  const [changesMessage, setChangesMessage] = useState('');
  const [desiredPrice, setDesiredPrice] = useState('');
  const [desiredDelivery, setDesiredDelivery] = useState('');
  const [chatThread, setChatThread] = useState(null);
  const [chatProposal, setChatProposal] = useState(null);
  const chatThreadId = request?.chatThreadId;
  const reqId = request?.requestId || id;

  const fetchDetail = async () => {
    try {
      const response = await api.get(`/user/product-requests/${id}`);
      if (response.success || response.statusCode === 200) {
        const d = response.data;
        const latest = d.vendorQuotation || (d.vendorQuotations?.length ? d.vendorQuotations[d.vendorQuotations.length - 1] : null);
        setRequest({ ...d, vendorQuotation: latest, id: d.requestId, date: d.createdAt });
      }
    } catch { /* not found below */ } finally { setLoading(false); }
  };
  useEffect(() => { setLoading(true); fetchDetail(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Unread vendor messages and any proposal awaiting a reply in this request's chat.
  useEffect(() => {
    setChatThread(null); setChatProposal(null);
    if (!chatThreadId) return undefined;
    let active = true;
    const refreshChat = async () => {
      try {
        const r = await api.get('/user/chat/vendor/threads', { skipErrorToast: true });
        const thread = (r.data || []).find((t) => String(t._id) === String(chatThreadId));
        if (active) setChatThread(thread || null);
      } catch { /* best-effort */ }
      try {
        const r = await api.get(`/user/chat/vendor/threads/${chatThreadId}/proposal`, { skipErrorToast: true });
        if (active) setChatProposal(r.data || null);
      } catch { /* best-effort */ }
    };
    const onNotify = (data) => { if (String(data?.threadId) === String(chatThreadId)) refreshChat(); };
    refreshChat();
    const socket = socketService.getSocket();
    socket.on('customer_chat_notification', onNotify);
    window.addEventListener('focus', refreshChat);
    const timer = setInterval(refreshChat, 30000);
    return () => { active = false; socket.off('customer_chat_notification', onNotify); window.removeEventListener('focus', refreshChat); clearInterval(timer); };
  }, [chatThreadId]);

  const post = async (path, body, ok, fail, after) => {
    setBusy(true);
    try {
      const res = await api.post(`/user/product-requests/${reqId}/${path}`, body);
      if (res.success || res.statusCode === 200) { toast.success(ok); after?.(); fetchDetail(); }
    } catch (err) { toast.error(err?.response?.data?.message || err?.message || fail); } finally { setBusy(false); }
  };
  const approveQuotation = () => confirmThen('Approve quotation', 'Approve this quotation? PLE will then finalise your order.',
    () => post('approve-quotation', undefined, '✅ Quotation approved! PLE will finalise your order.', 'Failed to approve quotation.'));
  const rejectQuotation = () => {
    if (!rejectReason.trim()) { toast.error('Please enter a reason for rejecting the quotation.'); return; }
    post('reject-quotation', { reason: rejectReason }, 'Quotation rejected. The request has been reopened for other vendors.', 'Failed to reject quotation.', () => { setShowReject(false); setRejectReason(''); });
  };
  const requestChanges = () => {
    if (!changesMessage.trim()) { toast.error('Please describe what changes you would like to request.'); return; }
    if (desiredPrice !== '' && !(Number(desiredPrice) > 0)) { toast.error('Your new unit price must be more than zero.'); return; }
    post('request-changes', { message: changesMessage, desiredPrice: desiredPrice === '' ? undefined : Number(desiredPrice), desiredDelivery: desiredDelivery.trim() || undefined },
      'Change request sent to vendor!', 'Failed to submit change request.', () => { setShowChanges(false); setChangesMessage(''); setDesiredPrice(''); setDesiredDelivery(''); });
  };
  const approveExtension = () => confirmThen('Approve extension', "Approve the vendor's request for extended fulfillment time? This will update their active deadline.",
    () => post('extension/approve', undefined, "✅ Extension approved! The vendor's deadline has been extended.", 'Failed to approve extension.'));
  const rejectExtension = () => confirmThen('Reject extension', "Reject this extension request? The vendor's original deadline will remain unchanged.",
    () => post('extension/reject', undefined, 'Extension rejected. Vendor has been notified.', 'Failed to reject extension.'));

  if (loading && !request) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center" top={!isB2B}><Spinner size={36} color="#950A0A" /><Text className="text-gray-500 font-medium text-sm mt-4">Loading product request details...</Text></Screen>;
  }
  if (!request) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center p-6" top={!isB2B}>
        <View className="w-14 h-14 bg-red-50 rounded-full items-center justify-center"><AlertCircle size={26} color="#EF4444" /></View>
        <Text className="text-xl font-bold text-gray-800 dark:text-white mt-3">Request Not Found</Text>
        <Text className="text-sm text-gray-500 text-center mt-2">The product request <Text className="text-sm font-semibold text-gray-700">&quot;{id}&quot;</Text> could not be found or you do not have permission to view it.</Text>
        <Pressable onPress={() => navigate(-1)} className="mt-4 flex-row items-center gap-2 px-6 py-2.5 bg-[#7B0A0A] rounded-xl"><ArrowLeft size={14} color="#FFFFFF" /><Text className="text-white font-bold">Back to Source Now</Text></Pressable>
      </Screen>
    );
  }

  const isVendorWindowFlow = ['Vendor Window Open', 'Vendor Accepted', 'Quotation Submitted', 'Negotiation', 'Customer Approved'].includes(request.status) || Boolean(request.windowStatus && request.windowStatus !== 'NONE');
  const timelineSteps = isVendorWindowFlow
    ? [['Submitted', 'Awaiting PLE Admin Review'], ['Vendor Window Open', 'Vendor Discovery Window'], ['Vendor Accepted', 'Vendor Assigned'], ['Quotation Submitted', 'Quotation Received'], ['Quotation Approved', 'Quotation Approved'], ['Completed', 'Order Fulfilled']]
    : [['Submitted', 'Awaiting PLE Admin Review'], ['Under Review', 'Under Review'], ['Vendor Sourcing', 'Vendor Sourcing'], ['Final Proposal', 'Proposal Received'], ['Confirmed', 'Confirmed']];
  const statusToStep = isVendorWindowFlow
    ? { Submitted: 'Submitted', 'Under Review': 'Submitted', 'Vendor Window Open': 'Vendor Window Open', 'Vendor Released': 'Vendor Window Open', 'Vendor Accepted': 'Vendor Accepted', 'Vendor Fulfillment': 'Vendor Accepted', 'Quotation Submitted': 'Quotation Submitted', Negotiation: 'Quotation Submitted', 'Customer Approved': 'Quotation Approved', Confirmed: 'Quotation Approved', Completed: 'Completed' }
    : { Submitted: 'Submitted', 'Under Review': 'Under Review', 'PLE Sourcing': 'Vendor Sourcing', 'Vendor Sourcing': 'Vendor Sourcing', 'Seller Responded': 'Vendor Sourcing', 'Admin Review': 'Vendor Sourcing', 'Final Proposal': 'Final Proposal', Accepted: 'Confirmed', Confirmed: 'Confirmed', 'Product Added': 'Confirmed', Completed: 'Confirmed' };
  const stepOrder = timelineSteps.map((s) => s[0]);
  const history = request.timeline || [];
  const furthest = Math.max(0, ...history.map((t) => stepOrder.indexOf(statusToStep[t.status])));
  const isStopped = ['Rejected', 'Cancelled', 'Expired'].includes(request.status);
  const currentIndex = (() => {
    if (isVendorWindowFlow && request.status === 'Final Proposal') {
      return stepOrder.indexOf(history.some((t) => t.status === 'Customer Approved') ? 'Quotation Approved' : 'Quotation Submitted');
    }
    const i = stepOrder.indexOf(statusToStep[request.status]);
    return i === -1 ? furthest : i;
  })();
  const stepState = (name) => {
    const i = stepOrder.indexOf(name);
    if (currentIndex >= i) return 'completed';
    if (currentIndex === i - 1) return isStopped ? 'rejected' : 'active';
    return 'future';
  };
  const stepComment = (name) => [...history].reverse().find((t) => statusToStep[t.status] === name && t.status !== 'Negotiation')?.comment;

  const unreadCount = chatThread?.unreadCount || 0;
  const chatVendorName = chatThread?.vendorId?.storeName || chatThread?.vendorId?.name || 'Vendor';
  const pendingProposal = chatProposal?.status === 'pending_customer_confirmation' ? chatProposal : null;
  const [sBox, sText] = STATUS_STYLE[request.status] || ['bg-gray-50 border-gray-200', 'text-gray-700'];
  const q = request.vendorQuotation;
  const ext = request.extensionRequest && request.extensionRequest.status !== 'NONE' ? request.extensionRequest : null;
  const et = ext ? (EXT_TONE[ext.status] || EXT_TONE.REJECTED) : null;
  const qApproved = q?.status === 'APPROVED' || q?.status === 'Accepted';
  const qRejected = q?.status === 'REJECTED' || q?.status === 'Rejected';

  return (
    <Screen className="bg-gray-50 dark:bg-black" top={!isB2B}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 20, paddingBottom: (unreadCount > 0 || pendingProposal) ? 140 : 56 }}>
        <View className="flex-row items-center gap-4">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white border border-gray-200"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className="text-xs text-gray-400 font-mono">{request.id}</Text>
              <View className={`px-2 py-0.5 rounded-full border ${sBox}`}><Text className={`text-[10px] uppercase tracking-wider font-extrabold ${sText}`}>{request.status}</Text></View>
            </View>
            <Text className="text-xl font-extrabold text-gray-800 dark:text-white" numberOfLines={1}>{request.productName}</Text>
          </View>
        </View>

        {request.windowStatus === 'OPEN' || request.status === 'Vendor Window Open' ? (
          <LinearGradient colors={['#FFF7ED', '#FFFBEB']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#FED7AA' }}>
            <View className="flex-row items-start gap-3">
              <View className="p-2 bg-orange-100 rounded-xl"><Text className="text-lg">🏪</Text></View>
              <View className="flex-1">
                <View className="flex-row items-center justify-between gap-2 flex-wrap">
                  <Text className="font-extrabold text-orange-800 text-sm">Vendor Discovery Window Open</Text>
                  {request.windowExpiresAt ? <View className="flex-row items-center gap-1 bg-orange-100 px-2.5 py-1 rounded-full"><Clock size={11} color="#C2410C" /><Text className="text-xs font-bold text-orange-700">{formatCountdown(request.windowExpiresAt)}</Text></View> : null}
                </View>
                <Text className="text-xs text-orange-700 mt-1">{request.requestType === 'SHOP_SPECIFIC' ? 'PLE Admin has reviewed your request and shared it with the vendor you selected.' : 'PLE Admin has reviewed your request and shared it with selected vendors.'} Once a vendor accepts, they will have 7 days to provide a detailed pricing quotation.</Text>
              </View>
            </View>
          </LinearGradient>
        ) : null}

        {request.windowStatus === 'VENDOR_LOCKED' || request.status === 'Vendor Accepted' ? (
          <LinearGradient colors={['#EFF6FF', '#EEF2FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 20, borderWidth: 1, borderColor: '#BFDBFE' }}>
            <View className="flex-row items-start gap-3">
              <View className="p-2 bg-blue-100 rounded-xl"><Text className="text-lg">🤝</Text></View>
              <View className="flex-1 gap-2">
                <View className="flex-row items-center justify-between gap-2 flex-wrap">
                  <Text className="font-extrabold text-blue-800 text-sm flex-1">{request.status === 'Vendor Accepted' ? 'Vendor Locked & Preparing Quotation' : 'Vendor assigned to your request'}</Text>
                  {request.vendorFulfillmentExpiresAt ? <View className="flex-row items-center gap-1 bg-blue-100 px-2.5 py-1 rounded-full"><Clock size={11} color="#1D4ED8" /><Text className="text-xs font-bold text-blue-700">{formatCountdown(request.vendorFulfillmentExpiresAt)}</Text></View> : null}
                </View>
                <Text className="text-xs text-blue-700">{request.status === 'Vendor Accepted' ? 'A verified vendor has accepted your request. They are finalizing pricing, inventory, and delivery terms to submit a quotation for your review.' : 'A verified vendor is handling your request. You can chat with them here.'}</Text>
                {request.chatThreadId ? (
                  <Pressable onPress={() => navigate(`/chat/vendor/${request.chatThreadId}`)} className="self-start flex-row items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 rounded-xl">
                    <MessageSquare size={13} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Chat with Vendor</Text>
                    {unreadCount > 0 ? <View className="min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 items-center justify-center"><Text className="text-white text-[10px] font-bold">{unreadCount > 99 ? '99+' : unreadCount}</Text></View> : null}
                  </Pressable>
                ) : null}
              </View>
            </View>
          </LinearGradient>
        ) : null}

        {request.windowStatus === 'EXPIRED' || request.status === 'Expired' ? (
          <View className="bg-red-50 border border-red-200 rounded-3xl p-5 flex-row items-start gap-3">
            <AlertCircle size={20} color="#EF4444" />
            <View className="flex-1">
              <Text className="font-extrabold text-red-800 text-sm">Vendor Window Expired</Text>
              <Text className="text-xs text-red-600 mt-1">The sourcing window concluded without a completed quotation. Admin can reopen the vendor window or provide an alternate fulfillment plan.</Text>
            </View>
          </View>
        ) : null}

        {ext ? (
          <LinearGradient colors={et.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 20 }}>
            <View className={`absolute inset-0 rounded-3xl border ${et.border}`} pointerEvents="none" />
            <View className="flex-row items-start gap-3 mb-4">
              <View className={`p-2.5 rounded-xl ${et.iconBox}`}><Text className="text-xl">{et.icon}</Text></View>
              <View className="flex-1">
                <View className="flex-row items-center justify-between gap-2 flex-wrap">
                  <Text className={`font-extrabold text-sm flex-1 ${et.title}`}>{ext.status === 'PENDING' ? 'Vendor Requesting Additional Fulfillment Time' : ext.status === 'APPROVED' ? 'Extension Approved — Deadline Extended' : 'Extension Request — Rejected'}</Text>
                  <View className={`px-2.5 py-0.5 rounded-full ${et.pill[0]}`}><Text className={`text-[10px] font-black uppercase ${et.pill[1]}`}>{ext.status}</Text></View>
                </View>
                <Text className={`text-xs mt-1 ${et.body}`}>{ext.status === 'PENDING' ? 'The vendor has requested more time to fulfill your request. Please review the details and respond.' : ext.status === 'APPROVED' ? "You approved the vendor's extension request. The new active deadline is shown below." : 'You rejected this extension. The vendor must work within the original deadline.'}</Text>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-3 mb-4">
              {[['Additional Days Requested', `${ext.requestedDays} day(s)`, 'text-gray-800'],
                ['Current Deadline', ext.currentDeadline ? new Date(ext.currentDeadline).toDateString() : '—', 'text-gray-800'],
                ['Proposed New Deadline', ext.proposedDeadline ? new Date(ext.proposedDeadline).toDateString() : '—', ext.status === 'APPROVED' ? 'text-emerald-700' : 'text-amber-700'],
                ['Requested On', ext.requestedAt ? new Date(ext.requestedAt).toLocaleDateString() : '—', 'text-gray-800'],
              ].map(([k, v, c]) => (
                <View key={k} style={{ width: '47%' }} className="bg-white/70 rounded-xl p-3 border border-black/5">
                  <Text className="text-gray-400 text-xs mb-0.5">{k}</Text><Text className={`text-sm font-bold ${c}`}>{v}</Text>
                </View>
              ))}
            </View>
            {ext.reason ? (
              <View className="bg-white/60 rounded-xl p-3 border border-black/5 mb-3">
                <Text className="text-gray-400 text-xs mb-1 font-bold uppercase tracking-wider">Vendor&apos;s Reason</Text>
                <Text className="text-gray-800 text-xs leading-relaxed">{ext.reason}</Text>
              </View>
            ) : null}
            {ext.status === 'APPROVED' ? (
              <View className="bg-emerald-100 border border-emerald-200 rounded-xl p-3 flex-row justify-between items-center gap-2">
                <Text className="font-bold text-emerald-700 text-xs flex-1">New Active Fulfillment Deadline</Text>
                <Text className="font-extrabold text-emerald-800 text-sm">{request.vendorFulfillmentExpiresAt ? new Date(request.vendorFulfillmentExpiresAt).toDateString() : '—'}</Text>
              </View>
            ) : null}
            {ext.status === 'PENDING' ? (
              <View className="flex-row gap-3 mt-4 pt-4 border-t border-amber-200/60">
                <Pressable onPress={approveExtension} disabled={busy} className={`flex-1 py-3.5 bg-emerald-600 rounded-xl flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}><Check size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{busy ? 'Processing...' : 'Approve Extension'}</Text></Pressable>
                <Pressable onPress={rejectExtension} disabled={busy} className={`flex-1 py-3.5 bg-white border border-red-200 rounded-xl flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}><X size={16} color="#DC2626" /><Text className="text-red-600 font-bold text-sm">{busy ? 'Processing...' : 'Reject Extension'}</Text></Pressable>
              </View>
            ) : null}
          </LinearGradient>
        ) : null}

        {/* SourceNow Transaction Box: versioned proposals, mutual confirmation, PO (Procurement Requirements §8, §11) */}
        {request.transactionProposals?.length > 0 || (request.acceptedVendorId && !['Cancelled', 'Rejected', 'Expired'].includes(request.status)) ? (
          <TransactionBox role="customer" requestId={request.requestId} onChanged={fetchDetail} renderCompanyPo={(props) => <CompanyPoSelector productIds={[]} {...props} />} />
        ) : null}

        {/* §9.3 allocation history: who PLE allocated the request to, and when (no internal notes) */}
        {request.allocationHistory?.length ? (
          <View testID="allocation-history" className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border border-gray-100 dark:border-zinc-800 gap-2">
            <Text className="text-xs font-black text-gray-800 dark:text-gray-100 uppercase">Allocation history</Text>
            {request.allocationHistory.map((h, i) => (
              <View key={i} className="border-l-2 border-indigo-200 pl-3">
                <Text className="text-sm text-gray-700 dark:text-gray-200"><Text className="text-sm font-bold">{h.label}</Text>{h.vendorNames?.length ? ` · ${h.vendorNames.join(', ')}` : ''}</Text>
                <Text className="text-xs text-gray-500">{new Date(h.at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Vendor quotation card for requests handled before the Transaction Box */}
        {!(request.transactionProposals?.length > 0) && q?.unitPrice ? (
          <View className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border-2 border-indigo-200 gap-4">
            <View className="flex-row items-center justify-between border-b border-gray-100 pb-3 gap-2">
              <View className="flex-1">
                <Text className="text-[10px] font-black uppercase tracking-wider text-indigo-600">Formal Vendor Quotation</Text>
                <Text className="text-lg font-black text-gray-900 dark:text-white mt-1">Pricing & Fulfillment Offer</Text>
              </View>
              <View className={`px-3 py-1 rounded-full border ${qApproved ? 'bg-emerald-50 border-emerald-200' : qRejected ? 'bg-red-50 border-red-200' : 'bg-yellow-50 border-yellow-200'}`}>
                <Text className={`text-xs font-bold ${qApproved ? 'text-emerald-700' : qRejected ? 'text-red-700' : 'text-yellow-800'}`}>{q.status === 'NegotiationRequested' ? 'Changes Requested' : q.status || 'PENDING REVIEW'}</Text>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-3 bg-indigo-50/50 p-4 rounded-2xl">
              <Stat label="Unit Price" value={`₹${q.unitPrice}`} labelClass="text-gray-500" valueClass="text-gray-900 text-base font-black" />
              <Stat label="Quantity" value={`${request.quantity} units`} labelClass="text-gray-500" valueClass="text-gray-900 text-base font-black" />
              <Stat label="Total Sourcing Cost" value={`₹${q.totalPrice}`} labelClass="text-indigo-600" valueClass="text-indigo-700 text-lg font-black" />
              {q.deliveryEstimate ? <View className="w-full"><Text className="text-gray-500 text-xs font-medium">Delivery Timeline</Text><Text className="text-gray-800 font-bold text-sm">{q.deliveryEstimate}</Text></View> : null}
            </View>
            {q.additionalTerms ? <View className="bg-gray-50 p-3 rounded-xl border border-gray-100"><Text className="font-bold text-gray-600 text-xs mb-0.5">Warranty & Terms:</Text><Text className="text-gray-700 text-xs">{q.additionalTerms}</Text></View> : null}
            {q.notes ? <View className="bg-gray-50 p-3 rounded-xl border border-gray-100"><Text className="font-bold text-gray-600 text-xs mb-0.5">Vendor Notes:</Text><Text className="text-gray-700 text-xs">{q.notes}</Text></View> : null}

            {request.status === 'Quotation Submitted' && (q.status === 'Pending' || q.status === 'SUBMITTED' || !q.status) ? (
              <View className="pt-3 border-t border-gray-100 flex-row flex-wrap gap-2">
                <Pressable onPress={approveQuotation} disabled={busy} className="flex-1 min-w-[140px] py-3 bg-emerald-600 rounded-xl flex-row items-center justify-center gap-2"><Check size={15} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Approve Quotation</Text></Pressable>
                <Pressable onPress={() => setShowChanges(true)} disabled={busy} className="flex-1 min-w-[140px] py-3 bg-amber-500 rounded-xl flex-row items-center justify-center gap-2"><RefreshCw size={15} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Request Changes</Text></Pressable>
                <Pressable onPress={() => setShowReject(true)} disabled={busy} className="px-4 py-3 bg-red-50 rounded-xl flex-row items-center justify-center gap-2"><X size={15} color="#DC2626" /><Text className="text-red-600 font-bold text-sm">Decline</Text></Pressable>
              </View>
            ) : null}
            {request.status === 'Negotiation' ? (
              <View className="pt-3 border-t border-gray-100 gap-2">
                <Text className="text-xs text-gray-500">Your change request was sent. The vendor will send a revised quotation.</Text>
                <Pressable onPress={() => setShowChanges(true)} disabled={busy} className="self-start py-2.5 px-4 bg-amber-500 rounded-xl flex-row items-center gap-2"><RefreshCw size={14} color="#FFFFFF" /><Text className="text-white font-bold text-xs">Request More Changes</Text></Pressable>
              </View>
            ) : null}
            {['Quotation Approved', 'Customer Approved', 'Confirmed'].includes(request.status) ? (
              <View className="p-3 bg-emerald-50 rounded-2xl border border-emerald-200 flex-row items-start gap-2">
                <CheckCircle size={18} color="#059669" />
                <Text className="text-xs text-emerald-800 flex-1">
                  {request.status === 'Confirmed'
                    ? <><Text className="text-xs font-bold text-emerald-800">Order confirmed!</Text> Payment received and your procurement order is being processed.{request.associatedOrder?.orderId ? <Text className="text-xs font-mono font-bold text-emerald-800"> Order ID: {request.associatedOrder.orderId}</Text> : null}</>
                    : <><Text className="text-xs font-bold text-emerald-800">Quotation Approved!</Text> PLE is finalising your proposal. You will be asked to confirm and pay online next.</>}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {request.status === 'Final Proposal' && request.selectedFulfillment ? (
          <LinearGradient colors={['#312E81', '#3730A3']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 20, gap: 16 }}>
            <Text className="text-lg font-black text-white tracking-wide">Procurement Proposal Ready</Text>
            <View className="flex-row gap-4 bg-black/20 p-4 rounded-2xl">
              <View className="flex-1"><Text className="text-indigo-200 text-xs">Proposed Price</Text><Text className="font-extrabold text-lg text-white">₹{request.selectedFulfillment.finalPrice}</Text></View>
              <View className="flex-1"><Text className="text-indigo-200 text-xs">Estimated Delivery</Text><Text className="font-extrabold text-lg text-white">{request.selectedFulfillment.estimatedDelivery ? new Date(request.selectedFulfillment.estimatedDelivery).toLocaleDateString() : '3-5 Sourcing Days'}</Text></View>
            </View>
            {request.selectedFulfillment.notes ? <View className="bg-indigo-950/40 p-3 rounded-xl"><Text className="text-xs text-indigo-100"><Text className="text-xs font-bold text-indigo-100">Notes:</Text> {request.selectedFulfillment.notes}</Text></View> : null}
            <SourceNowPayment request={request} onChanged={fetchDetail} />
          </LinearGradient>
        ) : null}

        {request.status === 'Confirmed' && !q?.unitPrice ? (
          <View className="bg-emerald-50 rounded-3xl p-5 border border-emerald-200 gap-2">
            <Text className="font-extrabold text-sm text-emerald-800">✅ Procurement Proposal Confirmed</Text>
            <Text className="text-xs text-emerald-600">You accepted the sourcing proposal{request.associatedOrder?.paymentStatus === 'paid' ? ' and your payment was received' : ''}. Your procurement order is being processed.</Text>
            {request.associatedOrderId ? (
              <View className="pt-1 gap-0.5">
                <Text className="text-xs text-emerald-800">Order ID: <Text className="text-xs font-mono font-bold text-gray-700">{request.associatedOrder?.orderId || request.associatedOrderId}</Text></Text>
                {request.associatedOrder?.total != null ? (
                  <Text className="text-xs text-emerald-800">Amount paid: <Text className="text-xs font-bold text-gray-700">₹{Number(request.associatedOrder.total).toLocaleString('en-IN')}</Text>{request.associatedOrder.paymentStatus === 'paid' ? <Text className="text-xs text-emerald-700 font-bold"> (Paid)</Text> : null}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : null}

        <Box className="gap-4">
          <Text className="text-lg font-bold text-gray-800 dark:text-white">Source Now Request Details</Text>
          {request.image ? <View className="rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 h-56"><Img src={request.image} className="w-full h-full" resizeMode="contain" /></View> : null}
          <View className="flex-row flex-wrap gap-4">
            <Stat label="Category" value={request.category} />
            <Stat label="Quantity Requested" value={`${request.quantity} units`} />
            <Stat label="Expected Budget" value={`₹${request.expectedBudget}`} />
            <Stat label="Requested On" value={new Date(request.createdAt).toLocaleDateString()} />
          </View>
          <View className="pt-4 border-t border-gray-100">
            <Text className="text-gray-400 font-medium text-xs mb-1">Description</Text>
            <Text className="text-gray-600 dark:text-zinc-300 text-sm">{request.description || 'No description provided.'}</Text>
          </View>
        </Box>

        <Box>
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-4">Request Status Tracker</Text>
          {timelineSteps.map(([status, label], i) => {
            const st = stepState(status);
            const last = i === timelineSteps.length - 1;
            const dot = st === 'completed' ? 'bg-emerald-500 border-emerald-600' : st === 'active' ? 'bg-indigo-600 border-indigo-700' : st === 'rejected' ? 'bg-red-500 border-red-600' : 'bg-white border-gray-200';
            const txt = st === 'completed' ? 'text-emerald-700' : st === 'active' ? 'text-indigo-600' : st === 'rejected' ? 'text-red-700' : 'text-gray-400';
            return (
              <View key={status} className="flex-row gap-3">
                <View className="items-center pt-1">
                  <View className={`w-3.5 h-3.5 rounded-full border-2 ${dot}`} />
                  {!last ? <View className="w-0.5 flex-1 bg-gray-200" /> : null}
                </View>
                <View className={`flex-1 ${last ? '' : 'pb-6'}`}>
                  <Text className={`font-bold text-sm ${txt}`}>{label}</Text>
                  {st === 'completed' ? <Text className="text-xs text-gray-500 mt-0.5">{stepComment(status) || 'Updated successfully.'}</Text> : null}
                  {st === 'active' && request.status === 'Negotiation' ? <Text className="text-xs text-amber-600 mt-0.5">Changes requested. Waiting for the vendor&apos;s revised quotation.</Text> : null}
                  {st === 'rejected' ? <Text className="text-xs text-red-500 mt-0.5">{request.status === 'Cancelled' ? 'Request cancelled.' : 'Window expired or declined.'}</Text> : null}
                </View>
              </View>
            );
          })}
        </Box>
      </ScrollView>

      {(unreadCount > 0 || pendingProposal) && chatThreadId ? (
        <Pressable onPress={() => navigate(`/chat/vendor/${chatThreadId}`)} className="absolute left-4 right-4 bottom-6 bg-white border-2 border-blue-500 rounded-2xl p-4 flex-row items-center gap-3" style={{ elevation: 8 }}>
          <View className="w-11 h-11 rounded-full bg-blue-600 items-center justify-center">
            <MessageSquare size={18} color="#FFFFFF" />
            <View className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-500 items-center justify-center"><Text className="text-white text-[10px] font-bold">{unreadCount > 99 ? '99+' : unreadCount || '!'}</Text></View>
          </View>
          <View className="flex-1">
            <Text className="text-sm font-extrabold text-gray-900" numberOfLines={1}>{pendingProposal ? 'Price proposal' : unreadCount === 1 ? 'New message' : 'New messages'} from {chatVendorName}</Text>
            <Text className="text-xs text-gray-500" numberOfLines={1}>{pendingProposal ? `₹${Number(pendingProposal.finalAmount).toLocaleString('en-IN')} for ${pendingProposal.productName} (Qty: ${pendingProposal.quantity}). Awaiting your reply.` : chatThread?.lastMessage}</Text>
          </View>
          <Text className="text-xs font-bold text-blue-600">Open Chat</Text>
        </Pressable>
      ) : null}

      <BottomSheet open={showReject} onClose={() => setShowReject(false)} title="Decline Quotation">
        <View className="gap-3">
          <Text className="text-xs text-gray-600">Are you sure you want to decline this quotation? The request will be reopened so another vendor can accept it.</Text>
          <Text className="text-xs font-bold text-gray-700">Reason for Declining *</Text>
          <TextInput value={rejectReason} onChangeText={setRejectReason} multiline numberOfLines={3} textAlignVertical="top" placeholder="e.g. Price too high, timeline too long..." placeholderTextColor="#9CA3AF" className="p-3 rounded-xl border border-gray-200 text-sm text-gray-800 min-h-[80px]" />
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={rejectQuotation} disabled={busy} className={`flex-1 py-3 bg-red-600 rounded-xl items-center ${busy ? 'opacity-60' : ''}`}><Text className="text-white font-bold text-sm">{busy ? 'Submitting...' : 'Confirm Decline'}</Text></Pressable>
            <Pressable onPress={() => setShowReject(false)} className="px-6 py-3 bg-gray-100 rounded-xl"><Text className="text-gray-700 font-bold text-sm">Cancel</Text></Pressable>
          </View>
        </View>
      </BottomSheet>

      <BottomSheet open={showChanges} onClose={() => setShowChanges(false)} title="Request Changes to Quotation">
        <View className="gap-3">
          <Text className="text-xs text-gray-600">Let the vendor know what adjustments you need (e.g. lower quantity, modified delivery date, price negotiation).</Text>
          <Text className="text-xs font-bold text-gray-700">Your New Unit Price (₹)</Text>
          <TextInput value={desiredPrice} onChangeText={setDesiredPrice} keyboardType="decimal-pad" placeholder={q?.unitPrice ? `Quoted: ${q.unitPrice}` : 'Price per unit'} placeholderTextColor="#9CA3AF" className="p-3 rounded-xl border border-gray-200 text-sm text-gray-800" />
          <Text className="text-xs font-bold text-gray-700">Desired Delivery</Text>
          <TextInput value={desiredDelivery} onChangeText={setDesiredDelivery} placeholder="e.g. Within 3 days" placeholderTextColor="#9CA3AF" className="p-3 rounded-xl border border-gray-200 text-sm text-gray-800" />
          <Text className="text-xs font-bold text-gray-700">Feedback / Desired Changes *</Text>
          <TextInput value={changesMessage} onChangeText={setChangesMessage} multiline numberOfLines={4} textAlignVertical="top" placeholder="e.g. Can you reduce unit price to ₹4,500 if we order 10 units? Can delivery be within 3 days?" placeholderTextColor="#9CA3AF" className="p-3 rounded-xl border border-gray-200 text-sm text-gray-800 min-h-[100px]" />
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={requestChanges} disabled={busy} className={`flex-1 py-3 bg-amber-600 rounded-xl items-center ${busy ? 'opacity-60' : ''}`}><Text className="text-white font-bold text-sm">{busy ? 'Sending...' : 'Send Request to Vendor'}</Text></Pressable>
            <Pressable onPress={() => setShowChanges(false)} className="px-6 py-3 bg-gray-100 rounded-xl"><Text className="text-gray-700 font-bold text-sm">Cancel</Text></Pressable>
          </View>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default ProductRequestDetail;
