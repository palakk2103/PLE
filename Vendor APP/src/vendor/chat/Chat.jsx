import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Pressable, RefreshControl, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ArrowLeft, Send, User, BellOff, Bell, Shield, MoreVertical, Lock, Slash, Flag, AlertTriangle, X, Search, MessageCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ActionSheet } from '../../kit/ActionSheet';
import { Select } from '../../kit/form';
import { VendorShell } from '../layout/VendorShell';
import TransactionBox from '../../shared/components/TransactionBox';
import SourceNowTransactionBox from '../../shared/components/sourceNow/TransactionBox';
import MessageTicks from '../../shared/components/Chat/MessageTicks';
import socketService from '../../shared/utils/socket';
import { useChatReceipts } from '../../shared/hooks/useChatReceipts';
import { getChatBlockMessage, preflightCheckMessage } from '../../shared/utils/chatModerationMessages';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import {
  getVendorChatThreads, getVendorChatMessages, sendVendorChatMessage, markVendorChatRead, updateVendorChatStatus,
  reportVendorChat, toggleBlockVendorChat, toggleMuteVendorChat, getVendorProposal, createVendorProposal, cancelVendorProposal,
} from '../../modules/Vendor/services/vendorService';

const REPORT_REASONS = [
  { value: 'CONTACT_SHARING', label: 'Off-platform contact or payment solicitation' },
  { value: 'HARASSMENT', label: 'Harassment or abusive language' },
  { value: 'SCAM_FRAUD', label: 'Fraudulent inquiry or suspicious activity' },
  { value: 'SPAM', label: 'Spam or irrelevant messages' },
  { value: 'OTHER', label: 'Other violation' },
];

const isEnded = (c) => c?.status === 'resolved' || c?.status === 'closed';
const subject = (c, long) => {
  if (c.productRequestId) return `📦 ${long ? 'Source Now' : 'Req'}: ${c.productRequestId}`;
  if (c.productName) return long ? `🛍️ Enquiry about ${c.productName}${c.productVariant ? ` — ${c.productVariant}` : ''}` : `🛍️ Enquiry: ${c.productName}${c.productVariant ? ` (${c.productVariant})` : ''}`;
  if (c.orderDisplayId) return `Order: ${c.orderDisplayId}`;
  return 'Direct Customer Inquiry';
};

/** One open conversation: messages, the deal (TransactionBox) and the thread actions. */
function Conversation({ chat, onBack, onPatch }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newMessage, setNewMessage] = useState('');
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
  const id = chat._id;

  // Hardware back returns to the thread list, as the web's back arrow does.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { onBack(); return true; });
    return () => sub.remove();
  }, [onBack]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    getVendorChatMessages(id)
      .then((res) => { const data = res?.data ?? res; if (active) setMessages(Array.isArray(data) ? data : []); })
      .catch(() => { if (active) setMessages([]); })
      .finally(() => { if (active) setLoading(false); });
    getVendorProposal(id)
      .then((res) => { if (active) setProposal(res?.data?.data ?? res?.data ?? null); })
      .catch(() => { if (active) setProposal(null); });
    return () => { active = false; };
  }, [id]);

  // Ticks for the seller's own messages, and "seen" for the customer while this chat is open.
  const markRead = useCallback(() => markVendorChatRead(id), [id]);
  useChatReceipts({ threadId: id, mySide: 'vendor', setMessages, markRead, enabled: true });

  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const joinRoom = () => socket.emit('join_chat_room', id);
    joinRoom();
    socket.on('connect', joinRoom); // rooms are lost on reconnect
    const onMessage = (msg) => setMessages((prev) => (prev.some((m) => m.id === msg.id || m._id === msg.id) ? prev : [...prev, msg]));
    const onProposal = (p) => { setProposal(p); toast('Transaction proposal updated!', { icon: '🏷️' }); };
    socket.on('new_message', onMessage);
    socket.on('transaction_proposal_updated', onProposal);
    return () => {
      socket.emit('leave_chat_room', id);
      socket.off('connect', joinRoom);
      socket.off('new_message', onMessage);
      socket.off('transaction_proposal_updated', onProposal);
    };
  }, [id]);

  const action = async (fn, ok, fail) => {
    try {
      setBusy(true);
      setShowMenu(false);
      await fn();
      if (ok) toast.success(ok);
    } catch (err) {
      toast.error(err?.response?.data?.message || fail);
    } finally {
      setBusy(false);
    }
  };

  const propose = (data) => action(async () => {
    const res = await createVendorProposal(id, data);
    setProposal(res?.data?.data || res?.data);
  }, 'Transaction proposal sent to buyer!', 'Failed to create proposal.');
  const cancelProposal = (proposalId) => action(async () => {
    const res = await cancelVendorProposal(id, proposalId);
    setProposal(res?.data?.data || res?.data);
  }, 'Proposal cancelled.', 'Failed to cancel proposal.');

  const send = async () => {
    const message = newMessage.trim();
    if (!message || sending) return;
    const localWarn = preflightCheckMessage(message);
    if (localWarn) { setPreflightWarning(localWarn); toast.error(localWarn); return; }
    setSending(true);
    try {
      const res = await sendVendorChatMessage(id, message);
      const created = (res?.data ?? res) || null;
      if (created) {
        // The live socket event can arrive before this response: never add the same message twice.
        setMessages((prev) => (prev.some((m) => m.id === created.id || m._id === created.id) ? prev : [...prev, created]));
        setWarningBanner(null);
        setPreflightWarning(null);
      }
      setNewMessage('');
      onPatch({ lastMessage: message, lastActivity: created?.time || new Date().toISOString(), unreadCount: 0 });
    } catch (err) {
      const data = err?.response?.data;
      if (data?.code === 'MESSAGE_BLOCKED') {
        const warning = getChatBlockMessage(data?.category);
        setWarningBanner(warning);
        toast.error(warning, { duration: 6000 });
      } else toast.error(data?.message || 'Failed to send message.');
    } finally {
      setSending(false);
    }
  };

  const toggleBlock = () => action(async () => {
    const res = await toggleBlockVendorChat(id, { reason: chat.isBlocked ? undefined : 'Blocked by vendor' });
    const blocked = (res?.data?.data || res?.data)?.isBlocked ?? !chat.isBlocked;
    onPatch({ isBlocked: blocked });
    toast.success(blocked ? 'Customer blocked.' : 'Customer unblocked.');
  }, null, 'Failed to update block status.');
  // End the chat (read-only, gets an end time) or re-open one the seller ended.
  const toggleEnded = () => action(async () => {
    const next = isEnded(chat) ? 'active' : 'closed';
    await updateVendorChatStatus(id, next);
    onPatch({ status: next, closedBy: next === 'closed' ? 'vendor' : null, endedAt: next === 'closed' ? new Date().toISOString() : null });
    toast.success(next === 'closed' ? 'Chat ended.' : 'Chat re-opened.');
  }, null, 'Could not update the chat.');
  const toggleMute = () => action(async () => {
    const res = await toggleMuteVendorChat(id);
    const muted = (res?.data?.data || res?.data)?.vendorMuted ?? !chat.vendorMuted;
    onPatch({ vendorMuted: muted });
    toast.success(muted ? 'Notifications muted.' : 'Notifications unmuted.');
  }, null, 'Failed to update notification settings.');
  const submitReport = () => action(async () => {
    await reportVendorChat(id, { reason: reportReason, details: reportDetails.trim() });
    setShowReport(false);
    setReportDetails('');
  }, 'Report submitted to moderation team. Thank you.', 'Failed to submit report.');

  const ended = isEnded(chat);
  const menuItems = [
    { label: chat.vendorMuted ? 'Unmute Notifications' : 'Mute Notifications', icon: chat.vendorMuted ? Bell : BellOff, onPress: toggleMute, disabled: busy },
    { label: ended ? 'Re-open Chat' : 'End Chat', icon: Lock, onPress: toggleEnded, disabled: busy },
    { label: chat.isBlocked ? 'Unblock Customer' : 'Block Customer', icon: Slash, onPress: toggleBlock, danger: true, disabled: busy },
    { label: 'Report Customer', icon: Flag, onPress: () => setShowReport(true) },
  ];

  return (
    <Screen className="bg-gray-50 dark:bg-[#0F0F0F]">
      <View className="px-3 py-2.5 bg-white dark:bg-[#121212] border-b border-gray-200 dark:border-white/10 flex-row items-center gap-2">
        <Pressable onPress={onBack} hitSlop={10} accessibilityLabel="Back to chats" className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="w-9 h-9 rounded-full bg-red-50 items-center justify-center"><User size={16} color="#AE020B" /></View>
        <View className="flex-1 min-w-0">
          <View className="flex-row items-center gap-1">
            <Text className="text-sm font-bold text-gray-900 dark:text-white flex-shrink" numberOfLines={1}>{chat.customerName}</Text>
            {chat.vendorMuted ? <BellOff size={12} color="#9CA3AF" /> : null}
          </View>
          <Text className="text-[11px] text-gray-500" numberOfLines={1}>{subject(chat, true)}</Text>
        </View>
        <View className={`px-2 py-0.5 rounded-full ${chat.status === 'active' ? 'bg-green-100' : 'bg-blue-100'}`}>
          <Text className={`text-[10px] font-bold ${chat.status === 'active' ? 'text-green-700' : 'text-blue-700'}`}>{chat.status === 'active' ? 'Active' : 'Resolved'}</Text>
        </View>
        <Pressable onPress={() => setShowDeal(true)} className="flex-row items-center gap-1 px-2.5 py-1.5 bg-[#14161F] rounded-xl">
          <Shield size={12} color="#FBBF24" /><Text className="text-zinc-100 text-xs font-bold">Deal</Text>
          {proposal?.status === 'pending_customer_confirmation' ? <View className="w-2 h-2 rounded-full bg-amber-400 absolute -top-0.5 -right-0.5" /> : null}
        </Pressable>
        <Pressable onPress={() => setShowMenu(true)} hitSlop={8} className="p-1.5" accessibilityLabel="Chat options"><MoreVertical size={18} color="#4B5563" /></Pressable>
      </View>

      {chat.isBlocked ? (
        <View className="py-2.5 px-4 bg-red-50 border-b border-red-200 flex-row items-center gap-2">
          <Slash size={13} color="#DC2626" /><Text className="text-xs text-red-800 flex-1">This conversation is blocked. Messages cannot be sent.</Text>
          <Pressable onPress={toggleBlock} disabled={busy}><Text className="text-xs font-bold underline text-red-700">Unblock</Text></Pressable>
        </View>
      ) : ended ? (
        <View className="py-2.5 px-4 bg-gray-100 border-b border-gray-200 flex-row items-center gap-2">
          <Lock size={13} color="#6B7280" /><Text className="text-xs text-gray-700 flex-1">This conversation is closed as the order has concluded. Chat is read-only.</Text>
        </View>
      ) : null}

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 12 }}>
          {loading ? (
            <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading messages...</Text></View>
          ) : messages.map((msg, i) => {
            if (msg.sender === 'system') {
              return <View key={msg.id || i} className="items-center"><View className="bg-gray-100 dark:bg-white/10 px-3 py-1 rounded-full"><Text className="text-[11px] text-gray-500">{msg.message}</Text></View></View>;
            }
            const mine = msg.sender === 'vendor';
            const fromAdmin = msg.sender === 'admin';
            const senderLabel = mine ? 'You' : fromAdmin ? 'Admin' : `Customer · ${String(chat.customerName || 'Customer').replace(/^(.+?)\s*\(\1\)$/i, '$1')}${msg.kind === 'change_request' ? ' · Change requested' : ''}`;
            return (
              <View key={msg.id || i} className={mine ? 'items-end' : 'items-start'}>
                <Text className={`text-[10px] font-bold mb-1 px-1 ${fromAdmin ? 'text-amber-700' : 'text-gray-500 dark:text-gray-400'}`} numberOfLines={1}>{senderLabel}</Text>
                <View className={`max-w-[80%] px-3.5 py-2.5 rounded-2xl ${mine ? 'bg-[#AE020B] rounded-br-none' : fromAdmin ? 'bg-amber-50 border border-amber-200 rounded-bl-none' : 'bg-white dark:bg-[#1A1A1A] border border-gray-100 dark:border-white/5 rounded-bl-none'}`}>
                  <Text className={`text-sm ${mine ? 'text-white' : fromAdmin ? 'text-amber-950' : 'text-gray-800 dark:text-white'}`}>{msg.message}</Text>
                </View>
                <View className="flex-row items-center gap-1 mt-1 px-1">
                  <Text className="text-[9px] text-gray-400">{new Date(msg.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                  {mine ? <MessageTicks status={msg.status} tone="onLight" /> : null}
                </View>
              </View>
            );
          })}
        </ScrollView>

        <View className="px-4 py-2 bg-amber-50 border-t border-amber-100 flex-row items-center gap-1.5">
          <Shield size={12} color="#B45309" /><Text className="text-[10px] text-amber-800 flex-1">Policy Reminder: Sharing phone numbers or requesting off-platform payments is strictly prohibited.</Text>
        </View>

        {chat.isBlocked || ended ? (
          <View className="bg-gray-100 border-t border-gray-200 py-3 px-4"><Text className="text-center text-xs text-gray-500 font-semibold">{chat.isBlocked ? 'Unblock this customer from the options menu to send messages.' : 'This conversation has concluded and is read-only.'}</Text></View>
        ) : (
          <View className="bg-white dark:bg-[#121212] border-t border-gray-200 dark:border-white/10 px-4 py-3 gap-2">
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
                placeholder="Type a message..." placeholderTextColor="#9CA3AF" multiline
                className="flex-1 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm text-gray-800 dark:text-white max-h-28"
              />
              <Pressable onPress={send} disabled={!newMessage.trim() || sending} className={`p-2.5 bg-[#AE020B] rounded-xl ${!newMessage.trim() || sending ? 'opacity-50' : ''}`} accessibilityLabel="Send">
                {sending ? <Spinner size={18} /> : <Send size={18} color="#FFFFFF" />}
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>

      <ActionSheet open={showMenu} onClose={() => setShowMenu(false)} title="Chat options" actions={menuItems} />

      <BottomSheet open={showReport} onClose={() => setShowReport(false)} title="Report Customer">
        <View className="gap-3">
          <Text className="text-xs font-semibold text-gray-700">Reason for report</Text>
          <Select value={reportReason} onChange={setReportReason} options={REPORT_REASONS} title="Reason for report" />
          <Text className="text-xs font-semibold text-gray-700">Additional details (optional)</Text>
          <TextInput value={reportDetails} onChangeText={setReportDetails} multiline numberOfLines={3} textAlignVertical="top" placeholder="Provide details for our moderation team..." placeholderTextColor="#9CA3AF"
            className="border border-gray-200 rounded-xl p-2.5 text-sm text-gray-800 min-h-[80px]" />
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={() => setShowReport(false)} className="flex-1 py-2.5 rounded-xl border border-gray-200 items-center"><Text className="text-sm font-semibold text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={submitReport} disabled={busy} className={`flex-1 py-2.5 rounded-xl bg-red-600 items-center ${busy ? 'opacity-50' : ''}`}><Text className="text-sm font-bold text-white">{busy ? 'Submitting...' : 'Submit Report'}</Text></Pressable>
          </View>
        </View>
      </BottomSheet>

      <BottomSheet open={showDeal} onClose={() => setShowDeal(false)} title={chat.productRequestId ? 'Transaction Box' : 'Deal details'}>
        {chat.productRequestId ? (
          <SourceNowTransactionBox role="vendor" requestId={chat.productRequestId} />
        ) : (
          <TransactionBox proposal={proposal} isVendor defaultVariant={chat.productVariant || ''} onPropose={propose} onCancel={cancelProposal} isSubmitting={busy} />
        )}
      </BottomSheet>
    </Screen>
  );
}

/** Port of Vendor/pages/Chat: conversations with customers (enquiries, Source Now, orders). */
export function VendorChat() {
  const { vendor } = useVendorAuthStore();
  const [searchParams] = useSearchParams();
  const targetThreadId = searchParams.get('threadId');
  const targetRequestId = searchParams.get('requestId');
  const [chats, setChats] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterStatus, setFilterStatus] = useState('all');
  const autoOpened = useRef(false);
  const vendorId = vendor?.id || vendor?._id;

  const fetchThreads = useCallback(async () => {
    if (!vendorId) return;
    try {
      const res = await getVendorChatThreads();
      const data = res?.data ?? res;
      setChats(Array.isArray(data) ? data : []);
    } catch {
      setChats([]);
    }
  }, [vendorId]);

  useEffect(() => {
    setLoading(true);
    fetchThreads().finally(() => setLoading(false));
  }, [fetchThreads]);

  // Refresh the list quietly when a customer writes, so the preview and unread count stay current
  const openChatIdRef = useRef(null);
  openChatIdRef.current = selectedId || null;
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const refreshList = async () => {
      try {
        const res = await getVendorChatThreads();
        const data = res?.data ?? res;
        if (Array.isArray(data)) setChats(data.map((c) => (c._id === openChatIdRef.current ? { ...c, unreadCount: 0 } : c)));
      } catch {
        // keep the list already on screen
      }
    };
    socket.on('vendor_chat_notification', refreshList);
    return () => socket.off('vendor_chat_notification', refreshList);
  }, []);

  const open = useCallback((chat) => {
    setSelectedId(chat._id);
    setChats((prev) => prev.map((c) => (c._id === chat._id ? { ...c, unreadCount: 0 } : c)));
    markVendorChatRead(chat._id).catch(() => {});
  }, []);

  // A link with ?threadId= or ?requestId= opens that chat.
  useEffect(() => {
    if (autoOpened.current || !chats.length) return;
    let target = null;
    if (targetThreadId) target = chats.find((c) => String(c._id) === String(targetThreadId));
    if (!target && targetRequestId) target = chats.find((c) => String(c.productRequestId) === String(targetRequestId));
    if (target) { autoOpened.current = true; open(target); }
  }, [chats, targetThreadId, targetRequestId, open]);

  const filtered = useMemo(() => {
    const q = searchQuery.toLowerCase();
    return chats.filter((c) => {
      const matches = !q || String(c.customerName || '').toLowerCase().includes(q) || String(c.orderDisplayId || '').toLowerCase().includes(q) || String(c.productRequestId || '').toLowerCase().includes(q);
      return matches && (filterStatus === 'all' || c.status === filterStatus);
    });
  }, [chats, searchQuery, filterStatus]);

  const selected = chats.find((c) => c._id === selectedId);
  const back = useCallback(() => setSelectedId(null), []);
  const patch = useCallback((changes) => setChats((prev) => prev.map((c) => (c._id === selectedId ? { ...c, ...changes } : c))), [selectedId]);

  if (selected) return <Conversation chat={selected} onBack={back} onPatch={patch} />;

  const activeCount = chats.filter((c) => c.status === 'active').length;
  const unread = chats.reduce((s, c) => s + Number(c.unreadCount || 0), 0);
  const onRefresh = async () => { setRefreshing(true); await fetchThreads(); setRefreshing(false); };

  return (
    <VendorShell title="Chat" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
      <View className="flex-row items-center justify-between">
        <Text className="text-xs text-gray-500">Communicate with customers and support</Text>
        {unread > 0 ? <View className="px-2 py-0.5 rounded-full bg-amber-100"><Text className="text-[11px] font-bold text-amber-800">{unread} Unread</Text></View> : null}
      </View>
      <View className="flex-row items-center gap-2 px-3 h-11 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10">
        <Search size={16} color="#9CA3AF" />
        <TextInput value={searchQuery} onChangeText={setSearchQuery} placeholder="Search chats..." placeholderTextColor="#9CA3AF" className="flex-1 text-sm text-gray-800 dark:text-white" />
      </View>
      <View className="flex-row gap-2">
        {[['all', `All (${chats.length})`], ['active', `Active (${activeCount})`]].map(([v, label]) => (
          <Pressable key={v} onPress={() => setFilterStatus(v)} className={`flex-1 py-2 rounded-lg items-center ${filterStatus === v ? 'bg-[#AE020B]' : 'bg-gray-100 dark:bg-white/5'}`}>
            <Text className={`text-xs font-semibold ${filterStatus === v ? 'text-white' : 'text-gray-700 dark:text-gray-300'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {loading ? (
        <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading chats...</Text></View>
      ) : filtered.length ? (
        <View className="bg-white dark:bg-[#1A1A1A] rounded-xl border border-gray-200 dark:border-white/5 overflow-hidden">
          {filtered.map((c, i) => (
            <Pressable key={c._id} onPress={() => open(c)} className={`p-3.5 gap-1 ${i ? 'border-t border-gray-100 dark:border-white/5' : ''}`}>
              <View className="flex-row items-center gap-2.5">
                <View className="w-9 h-9 rounded-full bg-red-50 items-center justify-center"><User size={16} color="#AE020B" /></View>
                <View className="flex-1 min-w-0">
                  <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{c.customerName}</Text>
                  <Text className="text-[11px] text-gray-500" numberOfLines={1}>{subject(c)}</Text>
                </View>
                {c.unreadCount > 0 ? <View className="min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 items-center justify-center"><Text className="text-[10px] font-bold text-white">{c.unreadCount}</Text></View> : null}
              </View>
              <Text className="text-xs text-gray-600 dark:text-gray-400" numberOfLines={1}>{c.lastMessage || 'No messages yet'}</Text>
              <Text className="text-[10px] text-gray-400">{c.lastActivity ? new Date(c.lastActivity).toLocaleDateString() : 'N/A'}</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View className="py-12 items-center gap-2"><MessageCircle size={36} color="#D1D5DB" /><Text className="text-sm text-gray-500">No chats found</Text></View>
      )}
    </VendorShell>
  );
}

export default VendorChat;
