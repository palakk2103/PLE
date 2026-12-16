import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { MessageSquare, Send, Inbox, CheckCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { Img } from '../../kit/web';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { B2BShell } from './B2BShell';

const Logo = ({ src, name }) => (
  <View className="w-10 h-10 rounded-full bg-white border border-gray-100 overflow-hidden items-center justify-center">
    {src ? <Img src={src} className="w-full h-full" /> : <Text className="font-bold text-gray-500">{(name || 'S').charAt(0)}</Text>}
  </View>
);

/** Port of B2BAdmin/pages/ShopChats.jsx: the company's conversations with vendor shops. */
export function ShopChats() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryThreadId = searchParams.get('threadId');
  const [threads, setThreads] = useState([]);
  const [selected, setSelected] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  const loadMessages = async (threadId) => {
    try {
      const res = await api.get(`/user/chat/vendor/threads/${threadId}/messages`);
      setMessages(res?.data?.data || res?.data || []);
      api.patch(`/user/chat/vendor/threads/${threadId}/read`).catch(() => {});
    } catch { toast.error('Failed to load message history'); }
  };
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const res = await api.get('/user/chat/vendor/threads');
        const list = res?.data?.data || res?.data || [];
        setThreads(Array.isArray(list) ? list : []);
        if (list.length) setSelected(list.find((t) => t._id === queryThreadId) || list[0]);
      } catch { toast.error('Failed to load shop conversations'); } finally { setLoading(false); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!selected) return undefined;
    loadMessages(selected._id);
    setSearchParams({ threadId: selected._id }, { replace: true });
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    socket.emit('join_chat_room', selected._id);
    const onMessage = (msg) => setMessages((prev) => (prev.some((m) => m.id === msg.id || m._id === msg.id) ? prev : [...prev, msg]));
    socket.on('new_message', onMessage);
    return () => { socket.emit('leave_chat_room', selected._id); socket.off('new_message', onMessage); };
  }, [selected?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    const t = text.trim();
    if (!t || !selected || sending) return;
    try {
      setSending(true);
      const res = await api.post(`/user/chat/vendor/threads/${selected._id}/messages`, { message: t });
      setMessages((prev) => [...prev, res?.data?.data || res?.data || res]);
      setText('');
    } catch { toast.error('Failed to send message'); } finally { setSending(false); }
  };

  const name = (t) => t?.vendorId?.storeName || t?.vendorId?.name || 'Store';
  return (
    <B2BShell scroll={false}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="px-4 pt-4 gap-1">
          <View className="flex-row items-center gap-2"><MessageSquare size={20} color="#D71920" /><Text className="text-2xl font-black text-gray-900 dark:text-white">Shop Conversations</Text></View>
          <Text className="text-sm text-gray-500">Direct messaging logs with registered vendor shops.</Text>
        </View>
        {loading && !threads.length ? <View className="items-center py-24"><Spinner size={36} color="#D71920" /></View> : !threads.length ? (
          <View className="m-4 bg-white dark:bg-[#121212] rounded-3xl p-10 items-center border border-gray-100">
            <Inbox size={36} color="#D1D5DB" />
            <Text className="text-lg font-bold text-gray-800 dark:text-white mt-3">No Shop Conversations</Text>
            <Text className="text-xs text-gray-500 text-center mt-1">You haven&apos;t initiated chat with any store yet. Visit any vendor shop and click &quot;Chat with Store&quot; to start a conversation.</Text>
          </View>
        ) : (
          <View className="flex-1">
            <View className="flex-row items-center gap-2 px-4 pt-4 pb-2">
              <Text className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Active Shops</Text>
              <View className="px-2 py-0.5 rounded-full bg-gray-100"><Text className="text-[10px] font-bold text-gray-600">{threads.length}</Text></View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
              {threads.map((t) => {
                const on = selected?._id === t._id;
                return (
                  <Pressable key={t._id} onPress={() => setSelected(t)} style={{ width: 220 }} className={`p-3 rounded-2xl flex-row items-center gap-3 ${on ? 'bg-[#D71920]' : 'bg-white dark:bg-[#121212] border border-gray-100'}`}>
                    <Logo src={t.vendorId?.storeLogo} name={name(t)} />
                    <View className="flex-1">
                      <View className="flex-row items-center gap-1"><Text className={`font-bold text-xs flex-shrink ${on ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`} numberOfLines={1}>{name(t)}</Text>{t.vendorId?.isVerified ? <CheckCircle size={10} color={on ? '#FFFFFF' : '#3B82F6'} /> : null}</View>
                      <Text className={`text-[10px] mt-0.5 ${on ? 'text-white/80' : 'text-gray-400'}`} numberOfLines={1}>{t.lastMessage || 'Chat started'}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
            {selected ? (
              <View className="flex-1 mx-4 mb-4 bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 overflow-hidden">
                <View className="p-4 border-b border-gray-100 flex-row items-center gap-3">
                  <Logo src={selected.vendorId?.storeLogo} name={name(selected)} />
                  <View>
                    <View className="flex-row items-center gap-1"><Text className="font-bold text-sm text-gray-800 dark:text-white">{name(selected)}</Text>{selected.vendorId?.isVerified ? <CheckCircle size={12} color="#3B82F6" /> : null}</View>
                    <Text className="text-[10px] text-gray-400">Direct Chat</Text>
                  </View>
                </View>
                <ScrollView ref={scrollRef} style={{ flex: 1 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 12 }}>
                  {messages.map((m, i) => {
                    if (m.sender === 'system') {
                      return <View key={m._id || m.id || i} className="items-center"><View className="bg-gray-100 dark:bg-white/10 px-3 py-1 rounded-full"><Text className="text-[11px] text-gray-500">{m.message}</Text></View></View>;
                    }
                    const mine = m.sender === 'customer';
                    const fromAdmin = m.sender === 'admin';
                    return (
                      <View key={m._id || m.id || i} className={mine ? 'items-end' : 'items-start'}>
                        <Text className={`text-[10px] font-bold mb-1 px-1 ${fromAdmin ? 'text-amber-700' : 'text-gray-500'}`}>{mine ? 'You' : fromAdmin ? 'Admin' : `Seller · ${name(selected)}`}</Text>
                        <View className={`max-w-[85%] rounded-2xl p-3.5 ${mine ? 'bg-[#D71920] rounded-tr-none' : fromAdmin ? 'bg-amber-50 border border-amber-200 rounded-tl-none' : 'bg-white dark:bg-[#1A1A1A] border border-gray-100 rounded-tl-none'}`}>
                          <Text className={`text-xs leading-relaxed font-medium ${mine ? 'text-white' : fromAdmin ? 'text-amber-950' : 'text-gray-800 dark:text-gray-100'}`}>{m.message}</Text>
                          <Text className={`text-[9px] text-right mt-1 font-semibold ${mine ? 'text-white/75' : 'text-gray-400'}`}>{new Date(m.time || m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                        </View>
                      </View>
                    );
                  })}
                </ScrollView>
                <View className="p-3 border-t border-gray-100 flex-row items-center gap-2">
                  <TextInput value={text} onChangeText={setText} placeholder="Type your message..." placeholderTextColor="#9CA3AF" multiline className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 max-h-28" />
                  <Pressable onPress={send} disabled={!text.trim() || sending} className={`p-2.5 bg-[#D71920] rounded-xl ${!text.trim() || sending ? 'opacity-50' : ''}`} accessibilityLabel="Send">{sending ? <Spinner size={15} /> : <Send size={15} color="#FFFFFF" />}</Pressable>
                </View>
              </View>
            ) : (
              <View className="flex-1 items-center justify-center"><MessageSquare size={36} color="#D1D5DB" /><Text className="text-xs text-gray-400 mt-2">Select a conversation to start chatting</Text></View>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </B2BShell>
  );
}

export default ShopChats;
