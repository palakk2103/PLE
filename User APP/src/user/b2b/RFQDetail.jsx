import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ArrowLeft, FileText, MessageSquare, Clock, CheckCircle, Download, Send, User, Check, XCircle, TrendingUp, Award, Shield, Star, AlertTriangle, X } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useParams, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { Checkbox, imageUri } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { ReasonSheet } from '../../kit/VendorDialogs';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { formatPrice } from '../../shared/utils/helpers';
import { getChatBlockMessage } from '../../shared/utils/chatModerationMessages';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { CompanyPoSelector } from '../shop/CheckoutParts';
import { B2BShell } from './B2BShell';
import RfqRoutingBanner from '../../shared/components/RfqRoutingBanner';
import { senderLabel, counterpartName } from '../../shared/utils/rfqConversation';

const VARIANT = {
  Draft: 'default', Submitted: 'warning', 'Under Review': 'info', 'Under Super Admin Review': 'info', 'Negotiation In Progress': 'info', Approved: 'success', 'Sent To Vendors': 'success',
  'Quotation Received': 'info', 'Quotations Received': 'info', 'Quotation Review': 'info', 'Vendor Evaluation': 'info', 'Vendor Negotiation': 'warning', 'Vendor Selected': 'success',
  'Awaiting B2B Confirmation': 'warning', 'Awaiting B2B Approval': 'warning', 'Purchase Order Generated': 'success', Completed: 'success', Rejected: 'danger',
};
const Box = ({ children, className = '' }) => <View className={`bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 dark:border-white/10 p-5 ${className}`}>{children}</View>;
const H = ({ children, icon: Icon }) => <View className="flex-row items-center gap-2">{Icon ? <Icon size={14} color="#C07A3D" /> : null}<Text className="text-xs font-extrabold text-gray-800 dark:text-white uppercase tracking-wider">{children}</Text></View>;
const KV = ({ k, v }) => <View className="flex-row justify-between gap-3"><Text className="text-xs text-gray-400">{k}</Text><Text className="text-xs font-bold text-gray-800 dark:text-white text-right flex-1">{v}</Text></View>;
const Tile = ({ label, value, accent }) => (
  <View style={{ width: '48%' }} className={`bg-white rounded-xl p-3 border ${accent ? 'border-emerald-200' : 'border-gray-100'}`}>
    <Text className={`text-[9px] font-bold uppercase ${accent ? 'text-emerald-600' : 'text-gray-400'}`}>{label}</Text>
    <Text className={`text-sm font-extrabold ${accent ? 'text-emerald-700' : 'text-gray-900'}`}>{value}</Text>
  </View>
);

/** Port of B2BAdmin/pages/RFQDetail.jsx (/b2b-dashboard/rfqs/:id and /direct-rfqs/:id). */
export function RFQDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const isDirect = String(location.pathname || '').includes('/direct-rfqs/');
  const [rfq, setRfq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState(searchParams.get('tab') || 'details');
  const { adminProfile } = useB2BAdminStore();
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const [message, setMessage] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const [warning, setWarning] = useState(null);
  const [modal, setModal] = useState(null);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [approving, setApproving] = useState(false);
  const [companyPoId, setCompanyPoId] = useState('');
  const scrollRef = useRef(null);
  const detailUrl = isDirect ? `/b2b-user/employee/direct-rfq/${id}` : `/b2b-user/admin/rfq/${id}`;

  const normalize = (d) => (isDirect ? { ...d, rfqId: d.directRfqId, negotiationMessages: d.messages || [] } : d);
  const load = async (silent = false) => {
    try { if (!silent) setLoading(true); const res = await api.get(detailUrl); if (res?.data) setRfq(normalize(res.data)); }
    catch { toast.error('Failed to load RFQ detail'); } finally { setLoading(false); }
  };

  useEffect(() => {
    load();
    const socket = socketService.getSocket();
    if (!socket || !id) return undefined;
    socket.emit('join_rfq_room', id);
    const onMessage = (data) => {
      if (String(data.rfqId) !== String(id)) return;
      setRfq((prev) => (!prev || prev.negotiationMessages?.some((m) => String(m._id) === String(data.message._id)) ? prev : { ...prev, negotiationMessages: [...(prev.negotiationMessages || []), data.message] }));
    };
    const onStatus = (data) => { if (String(data.rfqId) === String(id)) { load(true); toast.success(`RFQ Status updated to: ${data.status}`); } };
    socket.on('new_internal_message', onMessage);
    socket.on('new_vendor_message', onMessage);
    socket.on('new_message', onMessage);
    socket.on('status_update', onStatus);
    return () => {
      socket.emit('leave_rfq_room', id);
      socket.off('new_internal_message', onMessage); socket.off('new_vendor_message', onMessage); socket.off('new_message', onMessage); socket.off('status_update', onStatus);
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!message.trim()) return;
    try {
      setSending(true);
      const res = await api.post(isDirect ? `/b2b-user/employee/direct-rfq/${id}/message` : `/b2b-user/admin/rfq/${id}/message`, { message, attachments: [], isInternalNote: internal });
      if (res && (res.success || res.data)) { setMessage(''); setInternal(false); setWarning(null); await load(true); }
    } catch (error) {
      const d = error?.response?.data;
      if (d?.code === 'MESSAGE_BLOCKED') { const w = getChatBlockMessage(d?.category); setWarning(w); toast.error(w, { duration: 6000 }); }
      else toast.error(d?.message || 'Failed to send message');
    } finally { setSending(false); }
  };

  const employeeAccept = () => {
    // Same rule as the server: only a price the vendor accepted or offered can be locked.
    const price = rfq?.status === 'Vendor Accepted' ? rfq.finalAgreedPrice
      : [...(rfq?.negotiationMessages || [])].reverse().find((m) => m.senderType === 'Vendor' && Number.isFinite(m.priceOffer))?.priceOffer;
    if (!Number.isFinite(price)) { toast.error('The vendor has not offered a price yet. You can only lock a price the vendor has offered.'); return; }
    Alert.alert('Lock price', `Lock the vendor's price of ${formatPrice(price)} per unit and send it for B2B Admin approval?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Lock price', onPress: async () => {
        try { setSending(true); const res = await api.post(`/b2b-user/employee/direct-rfq/${id}/message`, { action: 'accept' }); if (res.success || res.data) { toast.success('Locked price and submitted to B2B Admin!'); load(true); } }
        catch (e) { toast.error(e.response?.data?.message || 'Failed to submit for approval'); } finally { setSending(false); }
      } },
    ]);
  };

  const confirmModal = async () => {
    if (!modal) return;
    if (modal.type === 'approve') {
      try {
        setApproving(true); setModal(null);
        const res = await api.post(`/b2b-user/admin/rfq/${id}/approve`, { companyPoId: companyPoId || undefined });
        if (res.success || res.data) { toast.success('Quotation confirmed. Pay to send the order to the seller.'); navigate('/b2b-dashboard/rfq-payments'); }
        else toast.error('Approval failed. Please try again.');
      } catch (e) { toast.error(e.response?.data?.message || 'Failed to place the order. Please try again.'); } finally { setApproving(false); }
    } else {
      if (!modal.reason.trim()) { toast.error('Notes/Instructions are required for re-negotiation.'); return; }
      try {
        setModal(null);
        const res = await api.post(`/b2b-user/admin/rfq/${id}/request-renegotiation`, { message: modal.reason });
        if (res.success || res.data) { toast.success(`Re-negotiation request sent to ${isDirect ? rfq?.vendorId?.storeName || rfq?.vendorId?.name || 'the vendor' : counterpartName(rfq, 'b2b')}.`); load(true); }
      } catch (e) { toast.error(e.response?.data?.message || 'Failed to request re-negotiation'); }
    }
  };
  const reject = async (reason) => {
    setRejectOpen(false);
    try {
      const res = await api.post(`/b2b-user/admin/rfq/${id}/reject`, { notes: reason || '' });
      if (res.success || res.data) { toast.success(isDirect ? `Quote rejected. ${rfq?.vendorId?.storeName || rfq?.vendorId?.name || 'the vendor'} has been told.` : rfq?.targetType ? `Quote rejected. ${counterpartName(rfq, 'b2b')} has been told.` : 'Recommendation rejected and sent back to the Super Admin.'); load(true); }
    } catch (e) { toast.error(e.response?.data?.message || 'Failed to reject'); }
  };

  if (loading && !rfq) return <B2BShell><View className="items-center py-24"><Spinner size={36} color="#C07A3D" /></View></B2BShell>;
  if (!rfq || !Object.keys(rfq).length) {
    return (
      <B2BShell>
        <View className="items-center py-16">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">RFQ not found</Text>
          <Pressable onPress={() => navigate('/b2b-dashboard/rfqs')} className="mt-4 px-4 py-2 bg-[#D71920] rounded-lg"><Text className="text-white font-semibold">Back to list</Text></Pressable>
        </View>
      </B2BShell>
    );
  }

  const hasSelectedQuote = !!rfq.quotations?.some((q) => q.status === 'Selected');
  const showQuote = ['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Purchase Order Generated', 'Completed'].includes(rfq.status) && rfq.quotations?.length;
  const q = rfq.quotations?.[0];
  const target = rfq.targetPrice * (rfq.quantity || 1);
  const actionable = ['Awaiting B2B Approval', 'Vendor Selected', 'Approved'].includes(rfq.status);
  // What approving will charge. A Direct RFQ is ordered at its locked price, with no GST added.
  const approvalPricing = isDirect
    ? (() => { const t = (rfq.finalAgreedPrice || rfq.targetPrice || 0) * (rfq.quantity || 0); return { subtotal: t, tax: 0, total: t }; })()
    : rfq.approvalPricing;
  const approvalSummary = approvalPricing ? (
    <View className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2">
      <Text className="text-xs text-gray-600 font-semibold">
        Price <Text className="text-xs font-bold text-gray-900">{formatPrice(approvalPricing.subtotal)}</Text>{'  +  '}
        GST <Text className="text-xs font-bold text-gray-900">{formatPrice(approvalPricing.tax)}</Text>{'  =  '}
        <Text className="text-xs font-bold text-emerald-800">Total </Text><Text className="text-sm font-extrabold text-emerald-800">{formatPrice(approvalPricing.total)}</Text>
      </Text>
    </View>
  ) : null;
  const ActionButtons = ({ emoji }) => (
    <View className="flex-row flex-wrap gap-2">
      {approvalSummary ? <View className="w-full">{approvalSummary}</View> : null}
      <Pressable onPress={() => setModal({ type: 'approve', reason: '' })} disabled={approving} className="py-2.5 px-4 bg-emerald-600 rounded-xl flex-row items-center gap-2">{approving ? <Spinner size={14} /> : <CheckCircle size={15} color="#FFFFFF" />}<Text className="text-white text-xs font-bold">{approving ? 'Generating PO...' : `${emoji ? '✅ ' : ''}Approve & Place Order`}</Text></Pressable>
      <Pressable onPress={() => setModal({ type: 'renegotiate', reason: '' })} className="py-2.5 px-4 bg-[#D71920] rounded-xl flex-row items-center gap-2"><Clock size={15} color="#FFFFFF" /><Text className="text-white text-xs font-bold">{emoji ? '🔄 ' : ''}Request Re-Negotiation</Text></Pressable>
      <Pressable onPress={() => setRejectOpen(true)} className="py-2.5 px-4 bg-red-600 rounded-xl flex-row items-center gap-2"><XCircle size={15} color="#FFFFFF" /><Text className="text-white text-xs font-bold">{emoji ? '❌ ' : ''}{rfq.targetType || isDirect ? 'Reject Quote' : emoji ? 'Decline Proposal' : 'Reject Recommendation'}</Text></Pressable>
    </View>
  );
  const TABS = [
    ['details', 'RFQ Specifications', FileText, false],
    ['quotations', hasSelectedQuote && ['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Purchase Order Generated', 'Completed'].includes(rfq.status) ? (rfq.targetType ? 'Seller Quotation' : 'Recommended Vendor Bid') : 'Sourcing Status', Award, hasSelectedQuote && actionable],
    ['discussion', isDirect ? 'Vendor Discussion Thread' : `Discussion with ${counterpartName(rfq, 'b2b')}`, MessageSquare, false],
  ];

  return (
    <B2BShell>
      <View className="flex-row items-center justify-between">
        <Pressable onPress={() => navigate('/b2b-dashboard/rfqs')} className="flex-row items-center gap-2"><ArrowLeft size={15} color="#4B5563" /><Text className="text-sm font-semibold text-gray-600">Back to Sourcing Center</Text></Pressable>
        <Text className="text-xs font-bold font-mono text-gray-800 dark:text-gray-200">RFQ ID: {rfq.rfqId}</Text>
      </View>

      <Box className="gap-4">
        <View className="gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text className="text-xl font-black text-gray-900 dark:text-white">{rfq.productId?.name || rfq.customProductName}</Text>
            <Badge variant={VARIANT[rfq.status] || 'default'} textClassName="text-[10px]">{rfq.status}</Badge>
            <View className="bg-gray-100 px-2 py-0.5 rounded-md"><Text className="text-xs font-bold text-gray-400">{rfq.priority} Priority</Text></View>
          </View>
          <Text className="text-xs text-gray-400 font-semibold">
            Category: <Text className="text-xs font-bold text-gray-700">{rfq.category || 'General'}</Text> • Created on {rfq.createdAt ? new Date(rfq.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' }) : 'N/A'}{isDirect ? <> • Created By: <Text className="text-xs font-bold text-[#C07A3D]">{rfq.employeeId?.name || 'Employee'}</Text></> : null}
          </Text>
          {!isDirect ? <RfqRoutingBanner rfq={rfq} /> : null}
          {isDirect && rfq.vendorId ? <View className="flex-row items-center gap-1"><User size={13} color="#C07A3D" /><Text className="text-[11px] text-[#C07A3D] font-black">Target Vendor: {rfq.vendorId.storeName || rfq.vendorId.name} ({rfq.vendorId.email})</Text></View> : null}
        </View>
        {!isEmployee && (isDirect || hasSelectedQuote) && ['Awaiting B2B Approval', 'Vendor Selected', 'Approved', 'Pending Admin Approval', 'Vendor Accepted'].includes(rfq.status) ? <ActionButtons /> : null}
        {isEmployee && isDirect && ['Pending Vendor', 'Negotiating', 'Vendor Accepted'].includes(rfq.status) ? (
          <Pressable onPress={employeeAccept} disabled={sending} className="self-start py-2.5 px-4 bg-emerald-600 rounded-xl flex-row items-center gap-2"><CheckCircle size={15} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Lock Price & Request PO</Text></Pressable>
        ) : null}
        {rfq.attachment ? <Pressable onPress={() => Linking.openURL(imageUri(rfq.attachment))} className="self-start py-2.5 px-4 bg-gray-100 rounded-xl flex-row items-center gap-2"><Download size={15} color="#374151" /><Text className="text-gray-700 text-xs font-bold">Download Specs</Text></Pressable> : null}
      </Box>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="border-b border-gray-200 flex-grow-0">
        {TABS.map(([key, name, Icon, action]) => (
          <Pressable key={key} onPress={() => setTab(key)} className={`flex-row items-center gap-2 px-4 py-3 border-b-2 ${tab === key ? 'border-[#C07A3D]' : 'border-transparent'}`}>
            <Icon size={15} color={tab === key ? '#C07A3D' : '#6B7280'} /><Text className={`text-xs font-bold ${tab === key ? 'text-[#C07A3D]' : 'text-gray-500'}`}>{name}</Text>
            {action ? <View className="w-2 h-2 rounded-full bg-amber-500" /> : null}
          </Pressable>
        ))}
      </ScrollView>

      {tab === 'details' ? (
        <Box className="gap-6">
          <View className="gap-3"><H>Specifications</H><View className="p-4 bg-gray-50 rounded-2xl"><Text className="text-xs text-gray-700 leading-relaxed">{rfq.requirementDetails || 'No technical specifications provided.'}</Text></View></View>
          <View className="gap-3"><H>Requested Line Item</H><View className="p-4 border border-gray-100 rounded-2xl gap-2">
            <KV k="Item Name:" v={rfq.productId?.name || rfq.customProductName} /><KV k="Target rate per unit:" v={formatPrice(rfq.targetPrice)} /><KV k="Required Quantity:" v={(rfq.quantity || 0).toLocaleString()} />
          </View></View>
          <View className="gap-3"><H>Logistics & Standards</H><View className="p-4 border border-gray-100 rounded-2xl gap-2">
            <KV k="Expected Delivery:" v={rfq.expectedDeliveryDate ? new Date(rfq.expectedDeliveryDate).toLocaleDateString() : 'Flexible'} />
            <KV k="Quality standards:" v={rfq.qualityStandards || 'Standard Certification'} />
            <KV k="Your requested terms:" v={rfq.termsConditions || 'Not specified'} />
          </View></View>
        </Box>
      ) : null}

      {tab === 'quotations' ? (
        <Box>
          {showQuote ? (
            <View className="gap-5">
              <View className="gap-2">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1"><Award size={18} color="#C07A3D" /><Text className="text-sm font-extrabold text-[#C07A3D] uppercase">{rfq.targetType ? 'Seller Quotation' : 'Super Admin Recommended Vendor'}</Text></View>
                  {!rfq.targetType ? <View className="flex-row items-center gap-1 px-3 py-1 bg-emerald-100 rounded-full"><Star size={11} color="#047857" /><Text className="text-[10px] font-black text-emerald-700">Best Match</Text></View> : null}
                </View>
                <Text className="text-xs text-gray-500">
                  {rfq.targetType ? 'The seller of this product has sent the quotation below.' : 'The Super Admin has evaluated all quotations and selected the vendor below as the best option.'}
                  <Text className="text-xs font-bold text-gray-700">{['Purchase Order Generated', 'Completed'].includes(rfq.status) ? ' An order has been placed from this quotation.' : (isEmployee ? ' Waiting for company admin approval.' : ' Approve to place the order.')}</Text>
                </Text>
              </View>
              <View className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/40 p-4 gap-4">
                <View className="flex-row items-center gap-3">
                  <View className="w-12 h-12 rounded-xl bg-emerald-600 items-center justify-center"><Text className="text-white text-lg font-black">{(q.vendorName || 'V').charAt(0).toUpperCase()}</Text></View>
                  <View><Text className="text-base font-extrabold text-gray-900">{q.vendorName}</Text><Text className="text-[10px] text-emerald-600 font-bold uppercase">{rfq.targetType ? 'Product Seller' : 'Selected Vendor Partner'}</Text></View>
                </View>
                <View className="flex-row flex-wrap gap-3">
                  <Tile label="Unit Price" value={formatPrice(q.unitPrice)} /><Tile label="Total Price" value={formatPrice(q.totalPrice)} accent />
                  <Tile label="Delivery Time" value={q.deliveryTime || 'TBD'} /><Tile label="Warranty" value={q.warranty || 'Standard'} />
                  <Tile label="Payment Terms" value={q.paymentTerms || 'Full payment online'} /><Tile label="Shipping Terms" value={q.shippingTerms || 'FOB Origin'} />
                  <Tile label="Quote Valid Until" value={q.validUntil ? new Date(q.validUntil).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not specified'} />
                </View>
                {(q.attachments || []).length ? (
                  <View className="flex-row flex-wrap gap-2">
                    {q.attachments.map((file, n) => {
                      const url = typeof file === 'string' ? file : file?.url;
                      return url ? <Pressable key={url} onPress={() => Linking.openURL(imageUri(url))} className="flex-row items-center gap-1.5 px-3 py-1.5 bg-white border border-gray-200 rounded-lg"><Download size={14} color="#374151" /><Text className="text-xs text-gray-700">Quote document {n + 1}</Text></Pressable> : null;
                    })}
                  </View>
                ) : null}
                {q.taxDetails ? <View className="bg-white rounded-xl p-3 border border-gray-100"><Text className="text-[9px] text-gray-400 font-bold uppercase">Tax / GST Details</Text><Text className="text-xs font-semibold text-gray-700">{q.taxDetails}</Text></View> : null}
                {q.additionalNotes ? <View className="bg-white rounded-xl p-3 border border-gray-100"><Text className="text-[9px] text-gray-400 font-bold uppercase">{rfq.targetType ? 'Seller Notes' : 'Negotiation Summary'}</Text><Text className="text-xs font-semibold text-gray-700 leading-relaxed">{q.additionalNotes}</Text></View> : null}
                {rfq.targetPrice ? (
                  <View className="flex-row items-start gap-3 p-3 rounded-xl bg-white border border-gray-100">
                    <TrendingUp size={15} color={q.totalPrice <= target ? '#059669' : '#D97706'} />
                    <Text className="text-xs text-gray-700 flex-1">
                      <Text className="text-xs font-bold text-gray-700">Your Target Budget: </Text><Text className="text-xs font-extrabold text-gray-900">{formatPrice(target)}</Text>{'  |  '}
                      <Text className="text-xs font-bold text-gray-700">{rfq.targetType ? 'Seller Quoted: ' : 'Vendor Quoted: '}</Text><Text className={`text-xs font-extrabold ${q.totalPrice <= target ? 'text-emerald-600' : 'text-amber-600'}`}>{formatPrice(q.totalPrice)}</Text>
                      {q.totalPrice <= target ? '  ✓ Within Budget' : '  ↑ Above Budget'}
                    </Text>
                  </View>
                ) : null}
              </View>
              {actionable && !isEmployee ? (
                <View className="rounded-2xl border-2 border-dashed border-amber-300 bg-amber-50/50 p-4 gap-3">
                  <View className="flex-row items-start gap-2"><Shield size={15} color="#D97706" /><Text className="text-xs font-bold text-amber-800 flex-1">B2B Admin Action Required — Please review the {rfq.targetType ? 'seller quotation' : 'vendor recommendation'} above and take action:</Text></View>
                  <ActionButtons emoji />
                </View>
              ) : null}
              {['Purchase Order Generated', 'Completed'].includes(rfq.status) ? (
                <View className="flex-row items-center gap-3 p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex-wrap">
                  <CheckCircle size={22} color="#059669" />
                  <View className="flex-1"><Text className="text-sm font-extrabold text-emerald-800">Order Placed!</Text><Text className="text-xs text-emerald-600 mt-0.5">PO has been created. Open <Text className="text-xs font-bold text-emerald-700">Order Confirmations</Text> from the menu to view and download.</Text></View>
                  <Pressable onPress={() => navigate('/b2b-dashboard/purchase-orders')} className="px-4 py-2 bg-emerald-600 rounded-xl"><Text className="text-white text-xs font-bold">View PO →</Text></Pressable>
                </View>
              ) : null}
            </View>
          ) : (
            <View className="items-center py-14 px-4">
              <Clock size={36} color="#C07A3D" />
              <Text className="font-extrabold text-sm text-gray-800 dark:text-white mt-3">{rfq.targetType ? 'Waiting for Quotation' : 'Sourcing Campaign Active'}</Text>
              <Text className="text-xs text-gray-500 text-center mt-1">{rfq.targetType ? "This RFQ has gone to the product's seller. Their quotation will appear here for approval." : 'Vendor quotations are currently being captured, compared, and negotiated by the Super Admin. Specific bid details and vendor names are hidden to protect commercial confidentiality.'}</Text>
            </View>
          )}
        </Box>
      ) : null}

      {tab === 'discussion' ? (
        <View className="bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 overflow-hidden">
          <ScrollView ref={scrollRef} nestedScrollEnabled style={{ maxHeight: 460 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })} contentContainerStyle={{ padding: 16, gap: 16 }}>
            {(rfq.negotiationMessages || []).length ? rfq.negotiationMessages.map((msg, i) => {
              const self = ['b2badmin', 'b2bemployee', 'employee'].includes(String(msg.senderType || '').toLowerCase());
              const isInternal = msg.isInternalNote;
              return (
                <View key={i} className={self ? 'items-end' : 'items-start'}>
                  <View className={`max-w-[80%] rounded-2xl p-4 ${isInternal ? 'bg-amber-50 border border-amber-200' : self ? 'bg-[#C07A3D] rounded-tr-none' : 'bg-gray-100 rounded-tl-none'}`}>
                    <View className="flex-row items-center justify-between gap-3 mb-1">
                      <Text className={`text-[10px] font-black uppercase ${isInternal ? 'text-amber-900' : self ? 'text-white' : 'text-gray-800'}`}>{senderLabel(msg)}</Text>
                      {isInternal ? <View className="bg-amber-200 px-1.5 py-0.5 rounded"><Text className="text-[9px] text-amber-800 font-bold">Internal Note</Text></View> : null}
                    </View>
                    <Text className={`text-xs leading-relaxed font-medium ${isInternal ? 'text-amber-950' : self ? 'text-white' : 'text-gray-800'}`}>{msg.message}</Text>
                    {msg.priceOffer ? <View className={`mt-2 px-2 py-1 rounded-lg ${self ? 'bg-white/20' : 'bg-emerald-100'}`}><Text className={`text-[10px] font-black ${self ? 'text-white' : 'text-emerald-800'}`}>💰 Price Offer: {formatPrice(msg.priceOffer)}</Text></View> : null}
                  </View>
                  <Text className="text-[9px] text-gray-400 font-bold mt-1">{msg.createdAt ? new Date(msg.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : 'N/A'}</Text>
                </View>
              );
            }) : <Text className="text-center py-12 text-gray-400 font-bold text-xs">No messages yet. Type a message below to start the conversation with {isDirect ? 'the vendor' : counterpartName(rfq, 'b2b')}.</Text>}
          </ScrollView>
          <View className="p-4 border-t border-gray-100 bg-gray-50 gap-2">
            {isDirect ? <View className="flex-row items-center gap-1.5 px-3 py-1.5 bg-amber-50 border border-amber-200 rounded-lg"><Shield size={11} color="#D97706" /><Text className="text-[11px] text-amber-800 flex-1">Platform Policy: Direct payments or sharing personal phone numbers with vendors is prohibited.</Text></View> : null}
            {warning ? (
              <View className="p-2.5 bg-red-50 border border-red-200 rounded-lg flex-row items-start gap-1.5">
                <AlertTriangle size={14} color="#DC2626" /><Text className="text-xs font-medium text-red-800 flex-1">{warning}</Text>
                <Pressable onPress={() => setWarning(null)} hitSlop={6}><X size={13} color="#EF4444" /></Pressable>
              </View>
            ) : null}
            <View className="flex-row items-center gap-3">
              <TextInput value={message} onChangeText={(v) => { setMessage(v); if (warning) setWarning(null); }} multiline placeholderTextColor="#9CA3AF"
                editable={isDirect || !['Rejected', 'Draft'].includes(rfq.status)}
                placeholder={!isDirect && ['Rejected', 'Draft'].includes(rfq.status) ? (rfq.status === 'Draft' ? 'Submit the RFQ to start the conversation.' : 'This RFQ is closed.') : isDirect ? 'Enter message for Vendor...' : `Message ${counterpartName(rfq, 'b2b')}...`}
                className="flex-1 bg-white border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-800 max-h-28" />
              <Pressable onPress={send} disabled={sending || !message.trim()} className={`p-3 bg-[#D71920] rounded-xl ${sending || !message.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send">{sending ? <Spinner size={16} /> : <Send size={16} color="#FFFFFF" />}</Pressable>
            </View>
            <Pressable onPress={() => setInternal(!internal)} className="flex-row items-center gap-2">
              <Checkbox checked={internal} onChange={() => setInternal(!internal)} color="#D71920" /><Text className="text-xs text-gray-600 font-semibold flex-1">Post as Internal Note (Visible to company staff only)</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Box className="gap-4">
        <H icon={Clock}>Audit Approval Log</H>
        {(rfq.approvalHistory || []).length ? rfq.approvalHistory.map((log, i) => (
          <View key={i} className="flex-row gap-3">
            <View className="items-center">
              <View className="w-3.5 h-3.5 rounded-full bg-gray-200 items-center justify-center"><Check size={8} color="#6B7280" /></View>
              {i < rfq.approvalHistory.length - 1 ? <View className="w-0.5 flex-1 min-h-[36px] bg-gray-200 mt-1.5" /> : null}
            </View>
            <View className="flex-1 pb-3">
              <View className="flex-row items-center gap-1.5 flex-wrap"><Text className="font-bold text-gray-800 dark:text-white text-sm">{log.action}</Text><Text className="text-[9px] text-gray-400">{log.createdAt ? new Date(log.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'N/A'}</Text></View>
              <Text className="text-[10px] text-gray-500 mt-0.5">By: {log.updaterType}</Text>
              {log.notes ? <Text className="text-xs text-gray-500 mt-1 font-medium bg-gray-50 p-2 rounded-lg">{log.notes}</Text> : null}
            </View>
          </View>
        )) : <Text className="text-center py-4 text-gray-400 font-semibold text-xs">No log records present.</Text>}
      </Box>

      <BottomSheet open={!!modal} onClose={() => setModal(null)} title={modal?.type === 'approve' ? 'Approve & Place Order' : 'Request Re-Negotiation'} subtitle={`RFQ Reference: ${rfq.rfqId}`}
        footer={(
          <View className="flex-row gap-3 justify-end">
            <Pressable onPress={() => setModal(null)} className="px-4 py-2.5 bg-gray-100 rounded-xl"><Text className="text-xs font-bold text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={confirmModal} disabled={modal?.type === 'renegotiate' && !modal?.reason?.trim()} className={`px-4 py-2.5 rounded-xl ${modal?.type === 'approve' ? 'bg-emerald-600' : 'bg-[#C07A3D]'} ${modal?.type === 'renegotiate' && !modal?.reason?.trim() ? 'opacity-50' : ''}`}><Text className="text-white text-xs font-bold">Confirm Action</Text></Pressable>
          </View>
        )}
      >
        {modal?.type === 'approve' ? (
          <View className="gap-4">
            <Text className="text-xs text-gray-600 font-semibold leading-relaxed">Are you sure you want to approve this {rfq.targetType ? 'quotation' : 'vendor recommendation'} and place the order? This action will finalize the transaction.</Text>
            {approvalSummary}
            <CompanyPoSelector productIds={rfq.productId ? [String(rfq.productId._id || rfq.productId)] : []} value={companyPoId} onChange={setCompanyPoId} />
          </View>
        ) : modal ? (
          <View className="gap-3">
            <Text className="text-xs text-gray-600 font-semibold">Please enter specific instructions or feedback for the {rfq.targetType ? 'seller' : 'Super Admin/Vendor'} to guide the re-negotiation:</Text>
            <TextInput value={modal.reason} onChangeText={(v) => setModal({ ...modal, reason: v })} multiline numberOfLines={4} textAlignVertical="top" placeholderTextColor="#9CA3AF"
              placeholder="E.g., Target price needs to be reduced by 5%, or request 15 days faster delivery time..." className="border border-gray-200 rounded-xl p-3 text-xs text-gray-800 min-h-[100px]" />
          </View>
        ) : null}
      </BottomSheet>
      <ReasonSheet open={rejectOpen} title="Reject" message="Please enter the reason for rejection:" placeholder="Reason" submitLabel="Reject" danger onSubmit={reject} onCancel={() => setRejectOpen(false)} />
    </B2BShell>
  );
}

export default RFQDetail;
