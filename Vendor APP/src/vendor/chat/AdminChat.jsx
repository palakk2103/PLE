import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { MessageSquare, Send, RefreshCw, CheckCircle, Users } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';

// The same message can come back from the POST and from the socket: match by id, or by text and time.
const addOnce = (prev, msg) => {
  const id = String(msg.id || msg._id || '');
  const exists = prev.some((m) => {
    const mid = String(m.id || m._id || '');
    if (mid && id && mid === id) return true;
    return m.senderType === msg.senderType && m.message?.trim() === msg.message?.trim() && Math.abs(new Date(m.createdAt || 0) - new Date(msg.createdAt || 0)) < 5000;
  });
  return exists ? prev : [...prev, msg];
};

/** Port of Vendor/pages/ManagedVendorAdminChat: a managed shop's direct line to the PLE admin. */
export function VendorAdminChat() {
  const navigate = useNavigate();
  const [thread, setThread] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      const threadRes = await api.get('/vendor/admin-chat/thread');
      const t = threadRes?.data?.data || threadRes?.data;
      setThread(t);
      if (t?._id) {
        const msgRes = await api.get('/vendor/admin-chat/messages');
        const list = msgRes?.data?.data || msgRes?.data || [];
        setMessages(Array.isArray(list) ? list : []);
        await api.patch('/vendor/admin-chat/read');
      }
    } catch {
      toast.error('Failed to load chat with Admin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const threadId = thread?._id;
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const joinRoom = () => threadId && socket.emit('join_chat_room', threadId);
    joinRoom();
    socket.on('connect', joinRoom); // rooms are lost on reconnect
    const onMessage = (msg) => { if (threadId && msg.threadId === threadId) setMessages((prev) => addOnce(prev, msg)); };
    const onNotify = (n) => { if (n.senderName === 'Admin') toast.success(`New message from Admin: ${n.message}`, { icon: '💬' }); };
    socket.on('new_admin_managed_vendor_message', onMessage);
    socket.on('managed_vendor_chat_notification', onNotify);
    return () => {
      if (threadId) socket.emit('leave_chat_room', threadId);
      socket.off('connect', joinRoom);
      socket.off('new_admin_managed_vendor_message', onMessage);
      socket.off('managed_vendor_chat_notification', onNotify);
    };
  }, [threadId]);

  const send = async () => {
    const text = newMessage.trim();
    if (!text || sending) return;
    setNewMessage('');
    setSending(true);
    try {
      const res = await api.post('/vendor/admin-chat/messages', { message: text });
      const sent = res?.data?.data || res?.data;
      if (sent) setMessages((prev) => addOnce(prev, sent));
    } catch {
      toast.error('Failed to send message.');
      setNewMessage(text);
    } finally {
      setSending(false);
    }
  };

  return (
    <VendorShell title="Admin Support Chat" scroll={false}
      right={<Pressable onPress={load} hitSlop={8} accessibilityLabel="Refresh" className="p-2 rounded-full"><RefreshCw size={18} color="#6B7280" /></Pressable>}>
      <View className="flex-row items-center gap-3 px-4 py-3 bg-white dark:bg-[#1A1A1A] border-b border-gray-200 dark:border-white/5">
        <View className="w-10 h-10 rounded-full bg-amber-100 items-center justify-center"><Text className="text-lg">👑</Text></View>
        <View className="flex-1">
          <View className="flex-row items-center gap-1.5">
            <Text className="text-sm font-bold text-gray-900 dark:text-white">Platform Admin</Text>
            <View className="flex-row items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-100"><CheckCircle size={10} color="#059669" /><Text className="text-[10px] font-bold text-emerald-700">Official Support</Text></View>
          </View>
          <Text className="text-[11px] text-gray-500">Catalog, orders or support: real-time messaging</Text>
        </View>
        <Pressable onPress={() => navigate('/vendor/chat')} className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-white/10">
          <Users size={13} color="#4B5563" /><Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300">Customers</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 14, flexGrow: 1 }}>
          {loading ? (
            <View className="flex-1 items-center justify-center py-10"><Spinner size={22} color="#059669" /><Text className="text-xs text-gray-500 mt-2">Connecting to conversation...</Text></View>
          ) : messages.length === 0 ? (
            <View className="flex-1 items-center justify-center py-10 gap-2">
              <View className="w-14 h-14 rounded-2xl bg-gray-100 dark:bg-white/5 items-center justify-center"><MessageSquare size={24} color="#9CA3AF" /></View>
              <Text className="text-sm font-semibold text-gray-700 dark:text-gray-300">No previous messages</Text>
              <Text className="text-xs text-gray-500 text-center">Type a message below to connect with the Admin directly.</Text>
            </View>
          ) : messages.map((msg, i) => {
            const mine = msg.senderType === 'managed_vendor';
            return (
              <View key={msg.id || msg._id || i} className={mine ? 'items-end' : 'items-start'}>
                <View className="flex-row items-center gap-1.5 mb-1 px-1">
                  <Text className="text-[10px] font-bold text-gray-500">{mine ? 'You' : 'Admin'}</Text>
                  <Text className="text-[10px] text-gray-400">{new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                </View>
                <View className={`max-w-[78%] px-3.5 py-2.5 rounded-2xl ${mine ? 'bg-emerald-600 rounded-tr-none' : 'bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 rounded-tl-none'}`}>
                  <Text className={`text-sm ${mine ? 'text-white' : 'text-gray-800 dark:text-white'}`}>{msg.message}</Text>
                </View>
              </View>
            );
          })}
        </ScrollView>
        <View className="flex-row items-center gap-3 px-4 py-3 bg-white dark:bg-[#121212] border-t border-gray-200 dark:border-white/10">
          <TextInput value={newMessage} onChangeText={setNewMessage} placeholder="Type your message to Admin..." placeholderTextColor="#9CA3AF" multiline
            className="flex-1 bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 rounded-xl px-4 py-2.5 text-sm text-gray-800 dark:text-white max-h-28" />
          <Pressable onPress={send} disabled={!newMessage.trim() || sending} className={`p-2.5 bg-emerald-600 rounded-xl ${!newMessage.trim() || sending ? 'opacity-50' : ''}`} accessibilityLabel="Send">
            {sending ? <Spinner size={18} /> : <Send size={18} color="#FFFFFF" />}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </VendorShell>
  );
}

export default VendorAdminChat;
