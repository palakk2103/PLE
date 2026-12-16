import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ArrowLeft, Send, User, CheckCircle, BellOff, Bell, Star, Shield, MoreVertical, Lock, Slash, Flag, AlertTriangle, X } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ActionSheet } from '../../kit/ActionSheet';
import { Select } from '../../kit/form';
import TransactionBox from '../../shared/components/TransactionBox';
import SourceNowTransactionBox from '../../shared/components/sourceNow/TransactionBox';
import { CompanyPoSelector } from '../shop/CheckoutParts';
import MessageTicks from '../../shared/components/Chat/MessageTicks';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { useChatReceipts } from '../../shared/hooks/useChatReceipts';
import { getChatBlockMessage, preflightCheckMessage } from '../../shared/utils/chatModerationMessages';

const REPORT_REASONS = [
  { value: 'CONTACT_SHARING', label: 'Asking to chat or pay off-platform' },
  { value: 'HARASSMENT', label: 'Inappropriate or abusive language' },
  { value: 'SCAM_FRAUD', label: 'Suspected scam or fake product' },
  { value: 'SPAM', label: 'Spam or unwanted advertising' },
  { value: 'OTHER', label: 'Other safety or policy concern' },
];

/** Port of UserApp/pages/CustomerVendorChat.jsx: a buyer's conversation with one store. */
export function CustomerVendorChat() {
  const { threadId } = useParams();
  const navigate = useNavigate();
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [warningBanner, setWarningBanner] = useState(null);
  const [preflightWarning, setPreflightWarning] = useState(null);
  const [showMenu, setShowMenu] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('CONTACT_SHARING');
  const [reportDetails, setReportDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [proposal, setProposal] = useState(null);
  const [showDeal, setShowDeal] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoading(true);
        const threadsRes = await api.get('/user/chat/vendor/threads');
        const threads = threadsRes?.data?.data || threadsRes?.data || [];
        const current = (Array.isArray(threads) ? threads : []).find((t) => t._id === threadId);
        if (!current) { toast.error('Chat thread not found.'); navigate('/home', { replace: true }); return; }
        if (active) setThread(current);
        const msgRes = await api.get(`/user/chat/vendor/threads/${threadId}/messages`);
        if (active) setMessages(msgRes?.data?.data || msgRes?.data || []);
        try {
          const propRes = await api.get(`/user/chat/vendor/threads/${threadId}/proposal`, { skipErrorToast: true });
          if (active) setProposal(propRes?.data?.data || propRes?.data || null);
        } catch { /* no proposal yet */ }
      } catch {
        toast.error('Failed to load conversation history.');
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [threadId, navigate]);

  // Tell the seller we have read their messages (their ticks turn blue).
  const markThreadRead = useCallback(() => api.patch(`/user/chat/vendor/threads/${threadId}/read`), [threadId]);
  useChatReceipts({ threadId, mySide: 'customer', setMessages, markRead: markThreadRead, enabled: !loading });
  useEffect(() => { if (!loading && threadId) markThreadRead().catch(() => {}); }, [loading, threadId, markThreadRead]);

  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const joinRoom = () => socket.emit('join_chat_room', threadId);
    joinRoom();
    socket.on('connect', joinRoom); // rooms are lost on reconnect
    const onMessage = (msg) => setMessages((prev) => (prev.some((m) => m.id === msg.id || m._id === msg.id) ? prev : [...prev, msg]));
    const onProposal = (p) => {
      setProposal(p);
      if (p?.status === 'pending_customer_confirmation') {
        if (document.visibilityState === 'visible') markThreadRead().catch(() => {});
        toast('New price proposal received from seller!', { icon: '🏷️', duration: 4000 });
      }
    };
    socket.on('new_message', onMessage);
    socket.on('transaction_proposal_updated', onProposal);
    return () => {
      socket.emit('leave_chat_room', threadId);
      socket.off('connect', joinRoom);
      socket.off('new_message', onMessage);
      socket.off('transaction_proposal_updated', onProposal);
    };
  }, [threadId, markThreadRead]);

  const respond = async (proposalId, body, ok, fail) => {
    try {
      setBusy(true);
      const res = await api.post(`/user/chat/vendor/threads/${threadId}/proposal/${proposalId}/respond`, body);
      setProposal(res?.data?.data || res?.data);
      toast.success(ok);
    } catch (err) { toast.error(err?.response?.data?.message || fail); } finally { setBusy(false); }
  };
  const accept = (id) => respond(id, { action: 'ACCEPT' }, 'Proposal accepted! You can proceed to official checkout.', 'Failed to accept proposal.');
  const decline = (reason) => proposal?._id && respond(proposal._id, { action: 'REJECT', rejectionReason: reason }, 'Proposal declined.', 'Failed to decline proposal.');
  const checkout = async (p) => {
    try {
      setBusy(true);
      const res = await api.post(`/user/chat/vendor/threads/${threadId}/proposal/${p._id}/checkout`);
      setShowDeal(false);
      navigate('/checkout', { state: { proposalCheckout: res?.data?.data || res?.data } });
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to prepare official checkout.'); } finally { setBusy(false); }
  };

  const send = async () => {
    const text = newMessage.trim();
    if (!text || sending) return;
    const localWarn = preflightCheckMessage(text);
    if (localWarn) { setPreflightWarning(localWarn); toast.error(localWarn); return; }
    setSending(true);
    try {
      const res = await api.post(`/user/chat/vendor/threads/${threadId}/messages`, { message: text });
      const created = res?.data?.data || res?.data || res;
      if (created) {
        setMessages((prev) => (prev.some((m) => m.id === created.id || m._id === created.id) ? prev : [...prev, created]));
        setNewMessage(''); setWarningBanner(null); setPreflightWarning(null);
      }
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'MESSAGE_BLOCKED') {
        const warning = getChatBlockMessage(data?.category);
        setWarningBanner(warning);
        toast.error(warning, { duration: 6000 });
      } else toast.error(data?.message || 'Failed to send message.');
    } finally { setSending(false); }
  };

  const toggleBlock = async () => {
    try {
      setBusy(true); setShowMenu(false);
      const res = await api.post(`/user/chat/vendor/threads/${threadId}/block`, { reason: thread?.isBlocked ? undefined : 'Blocked by buyer' });
      const data = res?.data?.data || res?.data;
      const blocked = data?.isBlocked ?? !thread?.isBlocked;
      setThread((p) => ({ ...p, isBlocked: blocked }));
      toast.success(blocked ? 'Store blocked.' : 'Store unblocked.');
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to update block status.'); } finally { setBusy(false); }
  };
  const toggleEnded = async () => {
    const ending = !(thread?.status === 'resolved' || thread?.status === 'closed');
    try {
      setBusy(true); setShowMenu(false);
      await api.patch(`/user/chat/vendor/threads/${threadId}/status`, { status: ending ? 'closed' : 'active' });
      setThread((p) => ({ ...p, status: ending ? 'closed' : 'active', closedBy: ending ? 'customer' : null, endedAt: ending ? new Date().toISOString() : null }));
      toast.success(ending ? 'Conversation ended.' : 'Conversation re-opened.');
    } catch (err) { toast.error(err?.response?.data?.message || 'Could not update the conversation.'); } finally { setBusy(false); }
  };
  const toggleMute = async () => {
    try {
      setBusy(true); setShowMenu(false);
      const res = await api.post(`/user/chat/vendor/threads/${threadId}/mute`);
      const data = res?.data?.data || res?.data;
      const muted = data?.customerMuted ?? !thread?.customerMuted;
      setThread((p) => ({ ...p, customerMuted: muted }));
      toast.success(muted ? 'Notifications muted.' : 'Notifications unmuted.');
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to update notification settings.'); } finally { setBusy(false); }
  };
  const submitReport = async () => {
    if (!reportReason) return;
    try {
      setBusy(true);
      await api.post(`/user/chat/vendor/threads/${threadId}/report`, { reason: reportReason, details: reportDetails.trim() });
      toast.success('Report submitted to moderation team. Thank you.');
      setShowReport(false); setReportDetails('');
    } catch (err) { toast.error(err?.response?.data?.message || 'Failed to submit report.'); } finally { setBusy(false); }
  };

  if (loading) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-500 mt-3">Loading conversation...</Text></Screen>;
  }

  const vendor = thread?.vendorId || {};
  const isClosed = thread?.status === 'resolved' || thread?.status === 'closed';
  const isBlocked = !!thread?.isBlocked;
  const isMuted = !!thread?.customerMuted;
  const menuItems = [
    { label: isMuted ? 'Unmute Notifications' : 'Mute Notifications', icon: isMuted ? Bell : BellOff, onPress: toggleMute },
    ...(!(isClosed && thread?.closedBy === 'admin') ? [{ label: isClosed ? 'Re-open Conversation' : 'End Conversation', icon: Lock, onPress: toggleEnded }] : []),
    { label: isBlocked ? 'Unblock Store' : 'Block Store', icon: Slash, onPress: toggleBlock, danger: true },
    { label: 'Report Store / Chat', icon: Flag, onPress: () => { setShowMenu(false); setShowReport(true); } },
  ];

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-3 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center justify-between gap-3">
        <View className="flex-row items-center gap-2 flex-1">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="w-10 h-10 rounded-full bg-gray-100 overflow-hidden border border-gray-200">
            {vendor.storeLogo ? <Img src={vendor.storeLogo} className="w-full h-full" /> : <View className="w-full h-full items-center justify-center bg-primary-100"><User size={16} color="#950A0A" /></View>}
          </View>
          <View className="flex-1">
            <View className="flex-row items-center gap-1">
              <Text className="text-sm font-bold text-gray-800 dark:text-white flex-shrink" numberOfLines={1}>{vendor.storeName || vendor.name || 'Store'}</Text>
              {vendor.isVerified ? <CheckCircle size={12} color="#3B82F6" /> : null}
              {isMuted ? <BellOff size={12} color="#9CA3AF" /> : null}
            </View>
            {vendor.rating ? (
              <View className="flex-row items-center gap-0.5"><Star size={10} color="#FACC15" fill="#FACC15" /><Text className="text-xs text-gray-500">{vendor.rating} Store Rating</Text></View>
            ) : <Text className="text-[10px] text-gray-400 font-semibold uppercase">Official Seller Store</Text>}
          </View>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable onPress={() => setShowDeal(true)} className="flex-row items-center gap-1.5 px-2.5 py-1.5 bg-[#14161F] rounded-xl border border-zinc-700">
            <Shield size={12} color="#FBBF24" /><Text className="text-zinc-100 text-xs font-bold">{thread?.productRequestId ? 'Transaction Box' : 'Proposal'}</Text>
            {proposal?.status === 'pending_customer_confirmation' ? <View className="w-2 h-2 rounded-full bg-amber-400 absolute -top-0.5 -right-0.5" /> : null}
          </Pressable>
          <Pressable onPress={() => setShowMenu(true)} className="p-2 rounded-full" accessibilityLabel="Chat options"><MoreVertical size={18} color="#4B5563" /></Pressable>
        </View>
      </View>

      {isBlocked ? (
        <View className="p-3 bg-red-50 border-b border-red-200 flex-row items-center justify-between px-4 gap-2">
          <View className="flex-row items-center gap-1.5 flex-1"><Slash size={13} color="#DC2626" /><Text className="text-xs text-red-800 font-medium flex-1">This conversation is blocked. Messages cannot be sent.</Text></View>
          <Pressable onPress={toggleBlock} disabled={busy}><Text className="text-xs font-bold underline text-red-700">Unblock</Text></Pressable>
        </View>
      ) : isClosed ? (
        <View className="p-3 bg-gray-100 border-b border-gray-200 flex-row items-center gap-2 px-4"><Lock size={13} color="#6B7280" /><Text className="text-xs text-gray-700 flex-1">This conversation is closed as the inquiry or order has concluded. Chat is read-only.</Text></View>
      ) : null}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 16 }}>
          <View className="items-center py-2">
            <View className="bg-gray-200 px-3 py-1 rounded-full"><Text className="text-[10px] text-gray-600 font-bold uppercase tracking-wider">{thread?.productName ? 'Product Enquiry' : 'Direct Store Inquiry Room'}</Text></View>
          </View>
          {thread?.productName ? (
            <View className="self-center w-full max-w-sm flex-row items-center gap-3 bg-white dark:bg-zinc-900 border border-gray-200 rounded-2xl p-2.5">
              {thread.productImage ? <Img src={thread.productImage} style={{ width: 48, height: 48, borderRadius: 12 }} /> : <View className="w-12 h-12 rounded-xl bg-gray-100" />}
              <View className="flex-1">
                <Text className="text-[10px] font-bold uppercase tracking-wider text-gray-400">You are asking about</Text>
                <Text className="text-sm font-semibold text-gray-800 dark:text-white" numberOfLines={1}>{thread.productName}</Text>
                {thread.productVariant ? <Text className="text-xs text-gray-500" numberOfLines={1}>{thread.productVariant}</Text> : null}
              </View>
            </View>
          ) : null}
          {messages.length === 0 && !isClosed && !isBlocked ? (
            <View className="items-center pt-4 gap-3">
              <Text className="text-sm font-bold text-gray-800">Start the conversation</Text>
              <Text className="text-xs text-gray-500 text-center">Ask the store a question, or pick one below and edit it before you send.</Text>
              {['Is this item in stock?', 'Can you give a better price for a larger quantity?', 'How soon can you deliver?'].map((question) => (
                <Pressable key={question} onPress={() => setNewMessage(question)} className="px-3 py-2 bg-white border border-gray-200 rounded-xl">
                  <Text className="text-xs font-medium text-gray-700">{question}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          {messages.map((msg, idx) => {
            if (msg.sender === 'system') {
              return <View key={msg.id || idx} className="items-center"><View className="bg-gray-100 px-3 py-1 rounded-full"><Text className="text-[11px] text-gray-500">{msg.message}</Text></View></View>;
            }
            const mine = msg.sender === 'customer';
            const fromAdmin = msg.sender === 'admin';
            const senderLabel = mine ? (msg.kind === 'change_request' ? 'You · Change requested' : 'You') : fromAdmin ? 'Admin' : `Seller · ${vendor.storeName || vendor.name || 'Store'}`;
            return (
              <View key={msg.id || idx} className={mine ? 'items-end' : 'items-start'}>
                <Text className={`text-[10px] font-bold mb-1 px-1 ${fromAdmin ? 'text-amber-700' : 'text-gray-500'}`}>{senderLabel}</Text>
                <View className={`max-w-[80%] p-3.5 rounded-2xl ${mine ? 'bg-[#7B0A0A] rounded-br-none' : fromAdmin ? 'bg-amber-50 border border-amber-200 rounded-bl-none' : 'bg-white dark:bg-zinc-900 border border-gray-100 rounded-bl-none'}`}>
                  <Text className={`text-sm leading-relaxed ${mine ? 'text-white' : fromAdmin ? 'text-amber-950' : 'text-gray-800 dark:text-white'}`}>{msg.message}</Text>
                </View>
                <View className="flex-row items-center gap-1 mt-1 px-1">
                  <Text className="text-[9px] text-gray-400">{new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                  {mine && msg.kind !== 'change_request' ? <MessageTicks status={msg.status} tone="onLight" /> : null}
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View className="px-4 py-2 bg-amber-50 border-t border-amber-100 flex-row items-center gap-1.5">
          <Shield size={12} color="#B45309" /><Text className="text-[10px] text-amber-800 flex-1">Safety Tip: Never share phone numbers or make direct payments outside the app.</Text>
        </View>

        {isBlocked || isClosed ? (
          <View className="bg-gray-100 border-t border-gray-200 py-3 px-4"><Text className="text-center text-xs text-gray-500 font-semibold">{isBlocked ? 'Unblock this store from the top-right menu to send messages.' : 'This chat thread is resolved and read-only.'}</Text></View>
        ) : (
          <View className="bg-white dark:bg-zinc-950 border-t border-gray-200 dark:border-zinc-800 px-4 py-3 gap-2">
            {preflightWarning ? (
              <View className="flex-row items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2"><AlertTriangle size={13} color="#B45309" /><Text className="text-xs text-amber-800 flex-1">{preflightWarning}</Text></View>
            ) : null}
            {warningBanner ? (
              <View className="flex-row items-start gap-2 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                <AlertTriangle size={13} color="#DC2626" /><Text className="text-xs text-red-800 flex-1">{warningBanner}</Text>
                <Pressable onPress={() => setWarningBanner(null)} hitSlop={6}><X size={14} color="#B91C1C" /></Pressable>
              </View>
            ) : null}
            <View className="flex-row items-center gap-3">
              <TextInput
                value={newMessage}
                onChangeText={(val) => { setNewMessage(val); setPreflightWarning(preflightCheckMessage(val)); if (warningBanner) setWarningBanner(null); }}
                placeholder="Ask about stock, sizes, custom orders..." placeholderTextColor="#9CA3AF" multiline
                className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 max-h-28"
              />
              <Pressable onPress={send} disabled={!newMessage.trim() || sending} className={`p-2.5 bg-[#7B0A0A] rounded-xl ${!newMessage.trim() || sending ? 'opacity-50' : ''}`} accessibilityLabel="Send">
                {sending ? <Spinner size={18} /> : <Send size={18} color="#FFFFFF" />}
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      <ActionSheet open={showMenu} onClose={() => setShowMenu(false)} title="Chat options" actions={menuItems} />

      <BottomSheet open={showReport} onClose={() => setShowReport(false)} title="Report Conversation">
        <View className="gap-3">
          <Text className="text-xs font-semibold text-gray-700">Reason for report</Text>
          <Select value={reportReason} onChange={setReportReason} options={REPORT_REASONS} title="Reason for report" />
          <Text className="text-xs font-semibold text-gray-700">Additional details (optional)</Text>
          <TextInput value={reportDetails} onChangeText={setReportDetails} multiline numberOfLines={3} textAlignVertical="top" placeholder="Provide context for our safety team..." placeholderTextColor="#9CA3AF"
            className="border border-gray-200 rounded-xl p-2.5 text-sm text-gray-800 min-h-[80px]" />
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={() => setShowReport(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 items-center"><Text className="text-sm font-semibold text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={submitReport} disabled={busy} className={`flex-1 py-2.5 rounded-xl bg-red-600 items-center ${busy ? 'opacity-50' : ''}`}><Text className="text-sm font-bold text-white">{busy ? 'Submitting...' : 'Submit Report'}</Text></Pressable>
          </View>
        </View>
      </BottomSheet>

      <BottomSheet open={showDeal} onClose={() => setShowDeal(false)} title={thread?.productRequestId ? 'Transaction Box' : 'Deal details'}>
        {thread?.productRequestId ? (
          <SourceNowTransactionBox role="customer" requestId={thread.productRequestId} renderCompanyPo={(props) => <CompanyPoSelector productIds={[]} {...props} />} />
        ) : (
          <TransactionBox proposal={proposal} onAccept={accept} onDecline={decline} onCheckout={checkout} isSubmitting={busy} />
        )}
      </BottomSheet>
    </Screen>
  );
}

export default CustomerVendorChat;
