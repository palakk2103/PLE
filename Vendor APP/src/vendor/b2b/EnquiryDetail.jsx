import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { FileText, Plus, XCircle, DollarSign, User, Briefcase, Mail, Phone, MapPin, Clock, Send } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { ReasonSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Button, Empty } from '../components/ui';
import { formatPrice } from '../../shared/utils/helpers';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import socketService from '../../shared/utils/socket';
import { useVendorB2BStore } from '../../modules/Vendor/store/vendorB2BStore';
import { ENQUIRY_STATUS, PRIORITY, Tag, box } from './shared';
import RfqRoutingBanner from '../../shared/components/RfqRoutingBanner';
import { senderLabel } from '../../shared/utils/rfqConversation';

const outcomeTag = { accepted: ['', 'bg-green-100', 'text-green-700'], rejected: ['', 'bg-red-100', 'text-red-700'], pending: ['', 'bg-amber-100', 'text-amber-700'] };
const H = ({ icon: Icon, children }) => <View className="flex-row items-center gap-1.5 mb-2"><Icon size={15} color="#AE020B" /><Text className="text-sm font-bold text-gray-900 dark:text-white">{children}</Text></View>;

/** Port of Vendor/pages/b2b/B2BEnquiryDetail. */
export function VendorB2BEnquiryDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { enquiries, getEnquiryById, updateEnquiryStatus, sendNegotiationMessage, fetchEnquiries } = useVendorB2BStore();
  const [enquiry, setEnquiry] = useState(null);
  const [loading, setLoading] = useState(true);
  const [chatMessage, setChatMessage] = useState('');
  const [sendingChat, setSendingChat] = useState(false);
  const [rejecting, setRejecting] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      let data = getEnquiryById(id);
      if (!data) {
        await fetchEnquiries();
        data = getEnquiryById(id);
      }
      if (active) { setEnquiry(data); setLoading(false); }
    })();
    return () => { active = false; };
  }, [id, enquiries, getEnquiryById, fetchEnquiries]);

  // Live negotiation messages go onto the active quote.
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket || !id) return undefined;
    const join = () => socket.emit('join_rfq_room', id);
    join();
    socket.on('connect', join);
    const onMessage = (data) => {
      if (String(data.rfqId) !== String(id)) return;
      setEnquiry((prev) => {
        if (!prev?.quotes?.length) return prev;
        const quotes = [...prev.quotes];
        quotes[0] = { ...quotes[0], messages: [...(quotes[0].messages || []), data.message] };
        return { ...prev, quotes };
      });
    };
    // Buyer <-> vendor conversation (RFQ routed to this vendor)
    const onThread = (data) => {
      if (String(data.rfqId) !== String(id) || !data.message) return;
      setEnquiry((prev) => {
        if (!prev) return prev;
        const list = prev.threadMessages || [];
        if (list.some((m) => String(m._id) === String(data.message._id))) return prev;
        return { ...prev, threadMessages: [...list, data.message] };
      });
    };
    socket.on('new_admin_message', onMessage);
    socket.on('new_message', onMessage);
    socket.on('new_internal_message', onThread);
    return () => {
      socket.emit('leave_rfq_room', id);
      socket.off('connect', join);
      socket.off('new_admin_message', onMessage);
      socket.off('new_message', onMessage);
      socket.off('new_internal_message', onThread);
    };
  }, [id]);

  const reject = async (notes) => {
    setRejecting(false);
    try {
      await updateEnquiryStatus(enquiry.id, 'rejected', notes);
      toast.success('RFQ invitation declined successfully.');
    } catch { /* api.js shows the error */ }
  };

  const direct = !!enquiry?.conversation?.vendorInThread;
  const sendChat = async () => {
    if (!chatMessage.trim()) return;
    setSendingChat(true);
    try {
      await sendNegotiationMessage(enquiry.id, chatMessage.trim());
      setChatMessage('');
      toast.success(direct ? `Message sent to ${enquiry.companyName || 'the buyer'}.` : 'Negotiation message sent.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to send message.');
    } finally {
      setSendingChat(false);
    }
  };

  if (loading) return <VendorShell title="Enquiry" back><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading enquiry details...</Text></View></VendorShell>;
  if (!enquiry) {
    return (
      <VendorShell title="Enquiry" back>
        <Empty title="Enquiry not found" body={`Enquiry #${id} could not be found or may have been deleted.`}>
          <View className="mt-3"><Button small tone="outline" label="Back to B2B Enquiries" onPress={() => navigate('/vendor/b2b-enquiries')} /></View>
        </Empty>
      </VendorShell>
    );
  }

  const canAct = !['Awaiting B2B Approval', 'Vendor Selected'].includes(enquiry.originalRfq?.status) && ['new', 'responded', 'quoted'].includes(enquiry.status);
  const quotes = enquiry.quotes || [];
  // RFQ routed to this vendor: the buyer conversation. Brokered RFQ: the private line with the Super Admin.
  const messages = direct ? (enquiry.threadMessages || []) : (quotes[0]?.messages || []);
  const buyerCompany = enquiry.companyName || 'the buyer';
  const b = enquiry.buyer;
  const Info = ({ label, icon: Icon, value, onPress }) => (
    <View className="py-1.5">
      <Text className="text-[10px] font-bold uppercase text-gray-400">{label}</Text>
      <Pressable disabled={!onPress} onPress={onPress} className="flex-row items-center gap-1.5 mt-0.5">
        {Icon ? <Icon size={13} color={onPress ? '#2563EB' : '#6B7280'} /> : null}
        <Text className={`text-sm flex-1 ${onPress ? 'text-blue-600' : 'text-gray-800 dark:text-gray-200'}`}>{value}</Text>
      </Pressable>
    </View>
  );

  return (
    <VendorShell title={`Enquiry #${enquiry.enquiryNumber}`} back>
      <View className={`${box} gap-2`}>
        <View className="flex-row flex-wrap gap-2">
          <Tag map={ENQUIRY_STATUS} value={enquiry.status} label={enquiry.status.toUpperCase()} />
          <Tag map={PRIORITY} value={enquiry.priority} label={`${enquiry.priority.toUpperCase()} PRIORITY`} />
        </View>
        <Text className="text-xs text-gray-500">Received on {new Date(enquiry.createdAt).toLocaleString()}</Text>
        <RfqRoutingBanner rfq={{ ...enquiry.originalRfq, conversation: enquiry.conversation }} />
        {canAct ? (
          <View className="flex-row gap-2 mt-1">
            {enquiry.status !== 'quoted' ? <Button className="flex-1" small tone="outline" icon={XCircle} label="Reject" onPress={() => setRejecting(true)} /> : null}
            <Button className="flex-1" small icon={Plus} label={quotes.length ? 'Revise / Update Quote' : 'Create Quote'} onPress={() => navigate(`/vendor/b2b-enquiries/${enquiry.id}/create-quote`)} />
          </View>
        ) : null}
      </View>

      <View className={box}>
        <H icon={FileText}>Buyer message & requirements</H>
        <Text className="text-sm text-gray-700 dark:text-gray-300 leading-5">{enquiry.message || 'No buyer message provided.'}</Text>
        {enquiry.originalRfq?.attachment ? (
          <Pressable onPress={() => Linking.openURL(getDownloadUrl(enquiry.originalRfq.attachment))} className="flex-row items-center gap-1.5 mt-3"><FileText size={13} color="#2563EB" /><Text className="text-xs font-bold text-blue-600">View buyer's attachment</Text></Pressable>
        ) : null}
      </View>

      <View className={box}>
        <H icon={FileText}>Requested Products</H>
        {enquiry.products.map((p, i) => (
          <View key={i} className={`py-2 gap-1 ${i ? 'border-t border-gray-100 dark:border-white/5' : ''}`}>
            <Text className="text-sm font-semibold text-gray-900 dark:text-white">{p.name}</Text>
            {p.notes ? <Text className="text-[11px] text-gray-500">Note: {p.notes}</Text> : null}
            <Text className="text-[11px] text-gray-400">SKU: {p.sku || '—'}</Text>
            <View className="flex-row justify-between">
              <Text className="text-xs text-gray-600 dark:text-gray-400">{p.qty} {p.unit || 'pcs'} × {formatPrice(p.targetPrice)}</Text>
              <Text className="text-xs font-bold text-gray-900 dark:text-white">{formatPrice(p.qty * p.targetPrice)}</Text>
            </View>
          </View>
        ))}
        <View className="flex-row justify-between pt-2 mt-1 border-t border-gray-200 dark:border-white/10">
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-400">Total Estimated Target Value:</Text>
          <Text className="text-sm font-extrabold text-[#AE020B]">{formatPrice(enquiry.totalEstimatedValue)}</Text>
        </View>
      </View>

      {quotes.length ? (
        <View className={box}>
          <H icon={DollarSign}>Your Quotes ({quotes.length})</H>
          {quotes.map((q, i) => (
            <Pressable key={i} onPress={() => navigate(`/vendor/b2b-enquiries/${enquiry.id}/quote/${q.id}`)} className={`py-2.5 gap-1 ${i ? 'border-t border-gray-100 dark:border-white/5' : ''}`}>
              <View className="flex-row items-center justify-between gap-2">
                <Text className="text-xs font-bold text-blue-600 flex-1" numberOfLines={1}>Quote #{q.id}</Text>
                <Tag map={outcomeTag} value={q.outcome} label={q.statusLabel} />
              </View>
              <Text className="text-[11px] text-gray-500">Submitted on {new Date(q.createdAt).toLocaleDateString()} · Validity: {new Date(q.validUntil).toLocaleDateString()}</Text>
              <View className="flex-row justify-between items-center">
                <Text className="text-sm font-extrabold text-gray-900 dark:text-white">{formatPrice(q.totalValue)}</Text>
                <Text className="text-[11px] font-bold text-[#AE020B]">View Quote Detail →</Text>
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {direct || quotes.length ? (
        <View className={`${box} gap-3`}>
          <View>
            <Text className="text-sm font-bold text-gray-900 dark:text-white">{direct ? `Conversation with ${buyerCompany}` : 'Negotiation with PLE Super Admin'}</Text>
            <Text className="text-[11px] text-gray-500 mt-0.5">
              {direct
                ? (enquiry.conversation.raisedBySuperAdmin
                  ? `Raised by ${enquiry.conversation.initiatedBy?.name} (Super Admin) for ${buyerCompany}. The buyer and the Super Admin both see this conversation.`
                  : `This RFQ is for your product, so you talk to ${buyerCompany} directly. You can ask questions before you quote.`)
                : 'PLE is sourcing this item for a buyer and comparing quotes. This line is between you and the Super Admin; the buyer does not see it.'}
            </Text>
          </View>
          {messages.length === 0 ? (
            <Text className="text-xs text-gray-500 text-center py-4">No messages yet. Send a message to {direct ? buyerCompany : 'the PLE Super Admin'}.</Text>
          ) : messages.map((m, i) => {
            const me = m.senderType === 'Vendor';
            const admin = m.senderType === 'SuperAdmin';
            return (
              <View key={m._id || i} className={me ? 'items-end' : 'items-start'}>
                <Text className={`text-[10px] mb-0.5 ${admin ? 'text-indigo-600' : 'text-gray-400'}`}>{senderLabel(m)} • {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                <View className={`max-w-[85%] p-3 rounded-2xl ${me ? 'bg-amber-800 rounded-tr-none' : admin ? 'bg-indigo-50 border border-indigo-200 rounded-tl-none' : 'bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-tl-none'}`}>
                  <Text className={`text-sm ${me ? 'text-white' : 'text-gray-800 dark:text-white'}`}>{m.message}</Text>
                </View>
              </View>
            );
          })}
          <View className="flex-row items-center gap-2">
            <View className="flex-1"><TextField value={chatMessage} onChangeText={setChatMessage} placeholder={enquiry.originalRfq?.status === 'Rejected' ? 'This RFQ is closed.' : direct ? `Message ${buyerCompany}...` : 'Message the PLE Super Admin...'} editable={!sendingChat && enquiry.originalRfq?.status !== 'Rejected'} /></View>
            <Pressable onPress={sendChat} disabled={sendingChat || !chatMessage.trim()} className={`w-12 h-12 rounded-xl bg-amber-800 items-center justify-center ${sendingChat || !chatMessage.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send">
              {sendingChat ? <Spinner size={16} /> : <Send size={17} color="#FFFFFF" />}
            </Pressable>
          </View>
        </View>
      ) : null}

      <View className={box}>
        <H icon={User}>Buyer Details</H>
        <Info label="Company Name" icon={Briefcase} value={b.company} />
        <Info label="Raised By" icon={User} value={b.name} />
        <Info label="Business Type" value={b.businessType || 'Wholesaler'} />
        <Info label="GSTIN" icon={FileText} value={b.gstNumber || 'N/A'} />
        <Info label="Verification Status" value={b.verificationStatus === 'Approved' || b.verified !== false ? 'Verified Business ✅' : 'Verification Pending ⏳'} />
        <View className="h-px bg-gray-100 dark:bg-white/5 my-1" />
        <Info label="Email Address" icon={b.email ? Mail : null} value={b.email || 'Not shared'} onPress={b.email ? () => Linking.openURL(`mailto:${b.email}`) : null} />
        <Info label="Phone Number" icon={b.phone ? Phone : null} value={b.phone || 'Not shared'} onPress={b.phone ? () => Linking.openURL(`tel:${b.phone}`) : null} />
        <Info label="Shipping Destination" icon={MapPin} value={b.address || 'Not shared'} />
      </View>

      <View className={box}>
        <H icon={Clock}>Activity Timeline</H>
        {enquiry.timeline.map((t, i) => (
          <View key={i} className="flex-row gap-3 pb-3">
            <View className="items-center"><View className="w-2.5 h-2.5 rounded-full bg-[#AE020B] mt-1" />{i < enquiry.timeline.length - 1 ? <View className="w-px flex-1 bg-gray-200 dark:bg-white/10 mt-1" /> : null}</View>
            <View className="flex-1">
              <Text className="text-xs font-semibold text-gray-900 dark:text-white">{t.action}</Text>
              <Text className="text-[10px] text-gray-500">{new Date(t.timestamp).toLocaleString()} • By {t.by}</Text>
              {t.notes ? <Text className="text-[11px] text-gray-600 dark:text-gray-400 mt-0.5">{t.notes}</Text> : null}
            </View>
          </View>
        ))}
      </View>

      <ReasonSheet open={rejecting} title="Decline this RFQ request?" message="Please enter a reason for declining this RFQ request:" defaultValue="Capacity limits / Out of stock"
        submitLabel="Reject" danger onSubmit={reject} onCancel={() => setRejecting(false)} />
    </VendorShell>
  );
}

export default VendorB2BEnquiryDetail;
