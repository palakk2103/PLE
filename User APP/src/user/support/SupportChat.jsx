import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { ArrowLeft, Send, Paperclip } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { useSupportStore } from '../../shared/store/supportStore';
import { pickImageDataUrl } from '../../services/imagePick';
import { ticketStatusLabel } from './MySupportTickets';

const STEPS = ['open', 'in_progress', 'waiting_for_user', 'resolved', 'closed'];

/** Port of UserApp/pages/SupportChat.jsx: one support ticket's conversation. */
export function SupportChat() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { fetchTicketById, addReply } = useSupportStore();
  const [ticket, setTicket] = useState(null);
  const [loading, setLoading] = useState(true);
  const [reply, setReply] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const data = await fetchTicketById(id);
      if (!active) return;
      if (!data) { toast.error('Ticket not found'); navigate('/support-tickets', { replace: true }); return; }
      setTicket(data);
      setLoading(false);
    })();
    return () => { active = false; };
  }, [id, fetchTicketById, navigate]);

  const send = async () => {
    const text = reply.trim();
    if ((!text && !attachment) || sending) return;
    setSending(true);
    try {
      const updated = await addReply(id, text || 'Sent an attachment', 'user', attachment);
      if (updated) { setTicket(updated); setReply(''); setAttachment(null); }
    } catch { toast.error('Failed to send message'); } finally { setSending(false); }
  };
  const attach = async () => { const url = await pickImageDataUrl(); if (url) setAttachment(url); };

  if (loading || !ticket) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-500 mt-3">Loading ticket chat...</Text></Screen>;
  }
  const current = STEPS.indexOf(ticket.status);
  const headTone = ticket.status === 'closed' ? ['bg-gray-100 border-gray-200', 'text-gray-700'] : ticket.status === 'resolved' ? ['bg-green-50 border-green-200', 'text-green-700'] : ['bg-primary-50 border-primary-200', 'text-primary-700'];

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-3 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate('/support-tickets')} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Text className="text-base font-bold text-gray-800 dark:text-white">#{ticket.id}</Text>
            <View className="px-2 py-0.5 bg-gray-100 rounded"><Text className="text-[10px] text-gray-600 font-semibold">{ticket.category}</Text></View>
          </View>
          <Text className="text-xs text-gray-600" numberOfLines={1}>{ticket.subject}</Text>
        </View>
        <View className={`px-2.5 py-0.5 rounded-full border ${headTone[0]}`}><Text className={`text-[10px] font-bold ${headTone[1]}`}>{ticketStatusLabel(ticket.status)}</Text></View>
      </View>

      <View className="bg-white dark:bg-zinc-950 border-b border-gray-100 px-4 py-3">
        <View className="flex-row items-start justify-between">
          <View className="absolute top-3 left-3 right-3 h-0.5 bg-gray-200" />
          <View className="absolute top-3 left-3 h-0.5 bg-primary-500" style={{ width: `${Math.max(0, current) / (STEPS.length - 1) * 94}%` }} />
          {STEPS.map((step, idx) => {
            const done = idx <= current;
            return (
              <View key={step} className="items-center" style={{ width: 56 }}>
                <View className={`w-6 h-6 rounded-full items-center justify-center border ${done ? 'bg-primary-600 border-primary-600' : 'bg-white border-gray-300'} ${idx === current ? 'border-4 border-primary-100' : ''}`}>
                  <Text className={`text-[10px] font-bold ${done ? 'text-white' : 'text-gray-400'}`}>{idx + 1}</Text>
                </View>
                <Text className={`text-[8px] mt-1 text-center ${done ? 'text-primary-700 font-bold' : 'text-gray-400 font-semibold'}`}>{ticketStatusLabel(step)}</Text>
              </View>
            );
          })}
        </View>
      </View>

      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 16 }}>
          <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4">
            <Text className="text-[10px] font-bold text-gray-400 mb-1">TICKET DESCRIPTION</Text>
            <Text className="text-gray-800 dark:text-white text-sm">{ticket.description}</Text>
            {ticket.screenshot ? (
              <View className="mt-3">
                <Text className="text-[10px] font-bold text-gray-400 mb-1">ATTACHMENT</Text>
                <Img src={ticket.screenshot} style={{ width: '100%', height: 192, borderRadius: 8 }} resizeMode="contain" />
              </View>
            ) : null}
          </View>
          {(ticket.messages || []).map((msg, idx) => {
            const mine = msg.senderType === 'user';
            return (
              <View key={idx} className={mine ? 'items-end' : 'items-start'}>
                <View className={`max-w-[85%] p-3 rounded-2xl ${mine ? 'bg-primary-600 rounded-br-none' : 'bg-white dark:bg-zinc-900 border border-gray-100 rounded-bl-none'}`}>
                  <Text className={`text-sm ${mine ? 'text-white' : 'text-gray-800 dark:text-white'}`}>{msg.message}</Text>
                  {msg.attachment ? <View className="mt-2 pt-2 border-t border-white/20"><Img src={msg.attachment} style={{ width: 220, height: 160, borderRadius: 4 }} resizeMode="contain" /></View> : null}
                </View>
                <Text className="text-[9px] text-gray-400 mt-1 px-1">{String(msg.senderType || '').toUpperCase()} • {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
              </View>
            );
          })}
        </ScrollView>

        {ticket.status !== 'closed' ? (
          <View className="bg-white dark:bg-zinc-950 border-t border-gray-200 dark:border-zinc-800 px-4 py-3">
            {attachment ? (
              <View className="pb-2 flex-row items-center gap-2">
                <View className="w-12 h-12 border border-gray-200 rounded overflow-hidden">
                  <Image source={{ uri: attachment }} style={{ width: '100%', height: '100%' }} />
                  <Pressable onPress={() => setAttachment(null)} className="absolute top-0 right-0 bg-red-500 rounded-bl px-0.5"><Text className="text-white text-[8px] font-bold">✕</Text></Pressable>
                </View>
                <Text className="text-xs text-gray-500 font-semibold">Image attached</Text>
              </View>
            ) : null}
            <View className="flex-row items-center gap-3">
              <Pressable onPress={attach} className="p-2.5 bg-gray-50 rounded-xl border border-gray-200" accessibilityLabel="Attach image"><Paperclip size={18} color="#6B7280" /></Pressable>
              <TextInput value={reply} onChangeText={setReply} placeholder="Type a message..." placeholderTextColor="#9CA3AF" multiline
                className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-4 py-2.5 text-sm text-gray-800 max-h-28" />
              <Pressable onPress={send} disabled={(!reply.trim() && !attachment) || sending} className={`p-2.5 bg-primary-600 rounded-xl ${(!reply.trim() && !attachment) || sending ? 'opacity-50' : ''}`} accessibilityLabel="Send">
                {sending ? <Spinner size={18} /> : <Send size={18} color="#FFFFFF" />}
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="bg-gray-100 border-t border-gray-200 py-3"><Text className="text-center text-xs text-gray-500 font-bold">This ticket has been resolved and closed.</Text></View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

export default SupportChat;
