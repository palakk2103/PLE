import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { MessageSquare, Send, ArrowRight, Inbox } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { Checkbox } from '../../kit/web';
import api from '../../shared/utils/api';
import socketService from '../../shared/utils/socket';
import { B2BShell } from './B2BShell';

const isSelf = (m) => ['b2badmin', 'b2bemployee', 'employee'].includes(String(m.senderType || '').toLowerCase());

import RfqRoutingBanner from '../../shared/components/RfqRoutingBanner';
import { senderLabel, counterpartName } from '../../shared/utils/rfqConversation';

/** Port of B2BAdmin/pages/RFQDiscussions.jsx: one conversation per submitted RFQ, with whoever it is routed to. */
export function RFQDiscussions() {
  const navigate = useNavigate();
  const [rfqs, setRfqs] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [internal, setInternal] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef(null);
  const selectedRef = useRef(null);
  selectedRef.current = selected;

  const load = async () => {
    try {
      setLoading(true);
      const res = await api.get('/b2b-user/admin/rfq');
      const active = (Array.isArray(res?.data) ? res.data : []).filter((r) => r.status !== 'Draft' && !r.rfqId?.startsWith('DRFQ-'));
      setRfqs(active);
      const cur = selectedRef.current;
      if (!cur && active.length) setSelected(active[0]);
      else if (cur) { const u = active.find((r) => r._id === cur._id); if (u) setSelected(u); }
    } catch { toast.error('Failed to load discussions'); } finally { setLoading(false); }
  };
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const socket = socketService.getSocket();
    const rfqId = selected?._id;
    if (!socket || !rfqId) return undefined;
    socket.emit('join_rfq_room', rfqId);
    const addMsg = (r, m) => (r.negotiationMessages?.some((x) => String(x._id) === String(m._id)) ? r : { ...r, negotiationMessages: [...(r.negotiationMessages || []), m] });
    const onMessage = (data) => {
      if (String(data.rfqId) !== String(rfqId)) return;
      setSelected((p) => (p ? addMsg(p, data.message) : p));
      setRfqs((list) => list.map((r) => (r._id === rfqId ? addMsg(r, data.message) : r)));
    };
    const onStatus = (data) => {
      if (String(data.rfqId) !== String(rfqId)) return;
      setSelected((p) => (p ? { ...p, status: data.status } : p));
      setRfqs((list) => list.map((r) => (r._id === rfqId ? { ...r, status: data.status } : r)));
    };
    socket.on('new_internal_message', onMessage);
    socket.on('status_update', onStatus);
    return () => { socket.emit('leave_rfq_room', rfqId); socket.off('new_internal_message', onMessage); socket.off('status_update', onStatus); };
  }, [selected?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const send = async () => {
    if (!message.trim() || !selected) return;
    try {
      setSending(true);
      const res = await api.post(`/b2b-user/admin/rfq/${selected._id}/message`, { message, attachments: [], isInternalNote: internal });
      if (res && (res.success || res.data)) { setMessage(''); setInternal(false); await load(); }
    } catch { toast.error('Failed to send message'); } finally { setSending(false); }
  };

  return (
    <B2BShell scroll={false}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <View className="px-4 pt-4 gap-1">
          <View className="flex-row items-center gap-2"><MessageSquare size={20} color="#C07A3D" /><Text className="text-2xl font-black text-gray-900 dark:text-white">Discussion Panel</Text></View>
          <Text className="text-sm text-gray-500">Each RFQ's conversation goes to whoever it is routed to: the vendor, a PLE shop, or the Super Admin for brokered sourcing.</Text>
        </View>
        {loading && !rfqs.length ? <View className="items-center py-24"><Spinner size={36} color="#C07A3D" /></View> : !rfqs.length ? (
          <View className="m-4 bg-white dark:bg-[#121212] rounded-3xl p-10 items-center border border-gray-100">
            <Inbox size={44} color="#D1D5DB" />
            <Text className="font-extrabold text-sm text-gray-800 dark:text-white mt-3">No Discussions Active</Text>
            <Text className="text-xs text-gray-400 text-center mt-1">Discussions will become active once you submit an RFQ.</Text>
          </View>
        ) : (
          <View className="flex-1">
            <View className="flex-row items-center gap-2 px-4 pt-4 pb-2">
              <Text className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Sourcing Campaigns</Text>
              <View className="px-2 py-0.5 rounded-full bg-gray-100"><Text className="text-[10px] font-bold text-gray-600">{rfqs.length}</Text></View>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingBottom: 8 }}>
              {rfqs.map((r) => {
                const on = selected?._id === r._id;
                const last = r.negotiationMessages?.[r.negotiationMessages.length - 1]?.message || 'No messages yet';
                return (
                  <Pressable key={r._id} onPress={() => setSelected(r)} style={{ width: 210 }} className={`p-3 rounded-2xl gap-1 ${on ? 'bg-[#C07A3D]' : 'bg-white dark:bg-[#121212] border border-gray-100'}`}>
                    <View className="flex-row justify-between items-center gap-2">
                      <Text className={`font-mono font-bold text-xs ${on ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{r.rfqId}</Text>
                      <View className={`px-1.5 py-0.5 rounded ${on ? 'bg-white/20' : 'bg-gray-200'}`}><Text className={`text-[9px] font-bold uppercase ${on ? 'text-white' : 'text-gray-600'}`} numberOfLines={1}>{r.status}</Text></View>
                    </View>
                    <Text className={`font-semibold text-xs ${on ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`} numberOfLines={1}>{r.productId?.name || r.customProductName}</Text>
                    <Text className={`text-[10px] font-bold ${on ? 'text-white/90' : 'text-gray-500'}`} numberOfLines={1}>With: {counterpartName(r, 'b2b')}{r.conversation?.raisedBySuperAdmin ? ' · Raised by Super Admin' : ''}</Text>
                    <Text className={`text-[10px] ${on ? 'text-white/80' : 'text-gray-400'}`} numberOfLines={1}>{last}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
            {selected ? (
              <View className="flex-1 mx-4 mb-4 bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 overflow-hidden">
                <View className="p-4 border-b border-gray-100 flex-row items-center justify-between gap-2">
                  <View className="flex-1">
                    <Text className="text-xs font-bold text-[#C07A3D] font-mono">{selected.rfqId}</Text>
                    <Text className="font-bold text-sm text-gray-800 dark:text-white" numberOfLines={1}>{selected.productId?.name || selected.customProductName}</Text>
                  </View>
                  <Pressable onPress={() => navigate(`/b2b-dashboard/rfqs/${selected._id}`)} className="flex-row items-center gap-1"><Text className="text-xs font-bold text-[#C07A3D]">View Details Sheet</Text><ArrowRight size={12} color="#C07A3D" /></Pressable>
                </View>
                <RfqRoutingBanner rfq={selected} className="mx-3 mt-3" />
                <ScrollView ref={scrollRef} style={{ flex: 1 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 16 }}>
                  {(selected.negotiationMessages || []).length ? selected.negotiationMessages.map((m, i) => {
                    const self = isSelf(m);
                    return (
                      <View key={i} className={self ? 'items-end' : 'items-start'}>
                        <View className={`max-w-[85%] rounded-2xl p-4 ${m.isInternalNote ? 'bg-amber-50 border border-amber-200' : self ? 'bg-[#C07A3D] rounded-tr-none' : 'bg-white dark:bg-[#1A1A1A] border border-gray-100 rounded-tl-none'}`}>
                          <View className="flex-row items-center justify-between gap-3 mb-1">
                            <Text className={`text-[9px] font-black uppercase ${m.isInternalNote ? 'text-amber-900' : self ? 'text-white' : 'text-gray-800 dark:text-gray-100'}`}>{senderLabel(m)}</Text>
                            {m.isInternalNote ? <View className="bg-amber-200 px-1.5 py-0.5 rounded"><Text className="text-[8px] font-bold text-amber-800">Internal Note</Text></View> : null}
                          </View>
                          <Text className={`text-xs leading-relaxed font-medium ${m.isInternalNote ? 'text-amber-900' : self ? 'text-white' : 'text-gray-800 dark:text-gray-100'}`}>{m.message}</Text>
                        </View>
                        <Text className="text-[9px] text-gray-400 mt-1">{new Date(m.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</Text>
                      </View>
                    );
                  }) : <Text className="text-center py-12 text-gray-400 text-xs font-bold">Start the conversation with {counterpartName(selected, 'b2b')} by sending a message below.</Text>}
                </ScrollView>
                <View className="p-3 border-t border-gray-100 gap-2">
                  <View className="flex-row items-center gap-3">
                    <TextInput value={message} onChangeText={setMessage} multiline placeholder={`Message ${counterpartName(selected, 'b2b')}...`} placeholderTextColor="#9CA3AF" className="flex-1 bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-xs text-gray-800 max-h-28" />
                    <Pressable onPress={send} disabled={sending || !message.trim()} className={`p-3 bg-[#D71920] rounded-xl ${sending || !message.trim() ? 'opacity-50' : ''}`} accessibilityLabel="Send">{sending ? <Spinner size={16} /> : <Send size={16} color="#FFFFFF" />}</Pressable>
                  </View>
                  <Pressable onPress={() => setInternal(!internal)} className="flex-row items-center gap-2">
                    <Checkbox checked={internal} onChange={() => setInternal(!internal)} color="#D71920" /><Text className="text-xs text-gray-600 font-semibold">Internal Note (only visible to B2B staff members)</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View className="flex-1 items-center justify-center p-8">
                <MessageSquare size={44} color="#D1D5DB" />
                <Text className="font-extrabold text-sm text-gray-800 dark:text-white mt-3">Select Sourcing Thread</Text>
                <Text className="text-xs text-gray-400 text-center">Choose an active sourcing campaign from the list to begin discussions.</Text>
              </View>
            )}
          </View>
        )}
      </KeyboardAvoidingView>
    </B2BShell>
  );
}

export default RFQDiscussions;
