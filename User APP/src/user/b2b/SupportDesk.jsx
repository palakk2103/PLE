import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Send, Plus, MessageSquare, Paperclip, Search, RefreshCw, Shield, Inbox, X, Check, PhoneCall, Mail, Info, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { TextField, Select } from '../../kit/form';
import { useSupportStore } from '../../shared/store/supportStore';
import { pickImageDataUrl } from '../../services/imagePick';
import { B2BShell } from './B2BShell';

const CATEGORIES = ['Order Issue', 'Delivery & Logistics Delay', 'Defective / Damaged Goods', 'RFQ & Bulk Sourcing', 'Payment & Wallet Dispute', 'Invoices & GST Filing', 'Technical Support', 'Other Inquiries'];
const PRIORITIES = [{ value: 'low', label: 'Low - Routine Query' }, { value: 'medium', label: 'Medium - Standard Operational' }, { value: 'high', label: 'High - Urgent / Blocked Workflow' }];
const STATUS = {
  open: ['Open', 'bg-amber-500/10 border-amber-500/20', 'text-amber-500'], in_progress: ['In Progress', 'bg-blue-500/10 border-blue-500/20', 'text-blue-500'],
  waiting_for_user: ['Awaiting Reply', 'bg-purple-500/10 border-purple-500/20', 'text-purple-400'], resolved: ['Resolved', 'bg-emerald-500/10 border-emerald-500/20', 'text-emerald-500'],
  closed: ['Closed', 'bg-gray-500/10 border-gray-500/20', 'text-gray-400'],
};
const PRIORITY = { high: ['Urgent', 'bg-red-500/15', 'text-red-500'], medium: ['Normal', 'bg-amber-500/15', 'text-amber-500'], low: ['Low', 'bg-blue-500/15', 'text-blue-400'] };
const StatusBadge = ({ status }) => { const [l, b, t] = STATUS[status] || [status || 'Open', STATUS.closed[1], STATUS.closed[2]]; return <View className={`px-2.5 py-0.5 rounded-full border ${b}`}><Text className={`text-[10px] font-bold ${t}`}>{l}</Text></View>; };
const PriorityBadge = ({ priority }) => { const p = PRIORITY[priority]; return p ? <View className={`px-2 py-0.5 rounded ${p[1]}`}><Text className={`text-[10px] font-extrabold ${p[2]}`}>{p[0]}</Text></View> : null; };
const EMPTY_TICKET = { subject: '', category: 'Order Issue', priority: 'medium', description: '', screenshot: null };
const tidOf = (t) => t.ticketNumber || t.id || t._id;

/** Port of B2BAdmin/pages/AdminSupportDesk.jsx: the company's tickets with PLE support (list, then the thread). */
export function SupportDesk() {
  const { tickets = [], isLoading, fetchTickets, fetchTicketById, createTicket, addReply } = useSupportStore();
  const [selectedId, setSelectedId] = useState(null);
  const [active, setActive] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [reply, setReply] = useState('');
  const [attachment, setAttachment] = useState(null);
  const [sending, setSending] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(EMPTY_TICKET);
  const scrollRef = useRef(null);

  useEffect(() => { fetchTickets().catch(() => null); }, [fetchTickets]);
  useEffect(() => {
    if (!selectedId) { setActive(null); return undefined; }
    let mounted = true;
    fetchTicketById(selectedId).then((t) => { if (mounted) setActive(t); }).catch(() => {});
    // The web refreshes the open conversation every 8 seconds.
    const iv = setInterval(() => { fetchTicketById(selectedId).then((t) => { if (mounted && t) setActive(t); }).catch(() => {}); }, 8000);
    return () => { mounted = false; clearInterval(iv); };
  }, [selectedId, fetchTicketById]);

  const list = Array.isArray(tickets) ? tickets : [];
  const filtered = useMemo(() => list.filter((t) => {
    const q = query.toLowerCase().trim();
    return (statusFilter === 'all' || t.status === statusFilter) && (!q || [t.ticketNumber, t.id, t.subject, t.category].some((x) => String(x || '').toLowerCase().includes(q)));
  }), [list, statusFilter, query]);
  const stats = useMemo(() => ({
    total: list.length, open: list.filter((t) => t.status === 'open').length, inProgress: list.filter((t) => t.status === 'in_progress').length,
    resolved: list.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
  }), [list]);

  const send = async () => {
    const text = reply.trim();
    if ((!text && !attachment) || !selectedId) return;
    setSending(true);
    try {
      const updated = await addReply(selectedId, text || 'Attached file', 'user', attachment);
      if (updated) { setActive(updated); setReply(''); setAttachment(null); toast.success('Message sent to Platform Admin'); fetchTickets(); }
    } catch { toast.error('Failed to send message. Please try again.'); } finally { setSending(false); }
  };
  const pick = async (target) => {
    const url = await pickImageDataUrl({ maxBytes: 2.5 * 1024 * 1024, tooBig: 'File size must be under 2.5 MB' });
    if (!url) return;
    if (target === 'reply') setAttachment(url); else setForm((f) => ({ ...f, screenshot: url }));
  };
  const create = async () => {
    if (!form.subject.trim()) { toast.error('Please enter a ticket subject'); return; }
    if (!form.description.trim()) { toast.error('Please provide a description of the issue'); return; }
    setSubmitting(true);
    try {
      const created = await createTicket({ subject: form.subject.trim(), category: form.category, priority: form.priority, description: form.description.trim(), screenshot: form.screenshot });
      if (created) {
        toast.success(`Ticket ${created.ticketNumber || created.id} raised successfully!`);
        setShowCreate(false); setForm(EMPTY_TICKET);
        await fetchTickets();
        const id = tidOf(created);
        if (id) setSelectedId(id);
      }
    } catch { toast.error('Failed to create ticket. Please try again.'); } finally { setSubmitting(false); }
  };

  const thread = selectedId ? (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <View className="flex-1 bg-white dark:bg-[#121212]">
        <View className="p-4 border-b border-gray-100 flex-row items-start gap-3">
          <Pressable onPress={() => setSelectedId(null)} className="p-1.5 rounded-full" accessibilityLabel="Back to tickets"><ArrowLeft size={18} color="#374151" /></Pressable>
          <View className="flex-1 gap-1">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className="font-mono text-xs font-bold text-[#D71920]">{active?.ticketNumber || active?.id || selectedId}</Text>
              {active?.category ? <Text className="text-xs font-semibold text-gray-500">• {active.category}</Text> : null}
              {active ? <StatusBadge status={active.status} /> : null}
            </View>
            <Text className="font-black text-sm text-gray-900 dark:text-white">{active?.subject || 'Loading…'}</Text>
          </View>
          <View className="w-8 h-8 rounded-full bg-emerald-100 items-center justify-center"><Shield size={14} color="#059669" /></View>
        </View>
        {active ? (
          <>
            <View className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-2 flex-row items-center justify-between">
              <View className="flex-row items-center gap-1.5"><Info size={12} color="#B45309" /><Text className="text-xs text-amber-700">Ticket Status: <Text className="text-xs font-bold uppercase text-amber-700">{active.status?.replace('_', ' ')}</Text></Text></View>
              <Text className="text-[10px] text-gray-400">Created {new Date(active.createdAt).toLocaleDateString()}</Text>
            </View>
            <ScrollView ref={scrollRef} style={{ flex: 1 }} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })} contentContainerStyle={{ padding: 16, gap: 14 }}>
              {active.description ? (
                <View className="bg-white dark:bg-[#1c1c1c] border border-gray-200 rounded-2xl p-4">
                  <Text className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Initial Request / Description</Text>
                  <Text className="text-xs text-gray-800 dark:text-gray-200 leading-relaxed">{active.description}</Text>
                  {active.screenshot ? <View className="mt-3"><Text className="text-[10px] text-gray-400 mb-1">Attached Screenshot:</Text><Img src={active.screenshot} style={{ width: '100%', height: 180, borderRadius: 12 }} resizeMode="contain" /></View> : null}
                </View>
              ) : null}
              {(active.messages || []).map((m, i) => {
                const admin = m.senderType === 'admin';
                const att = m.attachment || m.attachments?.[0];
                return (
                  <View key={i} className={admin ? 'items-start' : 'items-end'}>
                    <View className="flex-row items-center gap-1.5 mb-1">
                      {admin ? <><Shield size={11} color="#10B981" /><Text className="text-[10px] text-emerald-500 font-bold">PLE Support Executive</Text></> : <Text className="text-[10px] text-gray-500">You (B2B Admin)</Text>}
                      <Text className="text-[10px] text-gray-400">• {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                    </View>
                    <View className={`max-w-[85%] rounded-2xl p-3.5 ${admin ? 'bg-white dark:bg-[#1e1e1e] border border-gray-200 rounded-tl-none' : 'bg-[#D71920] rounded-tr-none'}`}>
                      <Text className={`text-xs leading-relaxed font-medium ${admin ? 'text-gray-800 dark:text-gray-100' : 'text-white'}`}>{m.message}</Text>
                      {att ? <View className="mt-2 pt-2 border-t border-black/10"><Img src={att} style={{ width: 200, height: 150, borderRadius: 8 }} resizeMode="contain" /></View> : null}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
            {active.status === 'closed' ? (
              <View className="p-4 bg-gray-100"><Text className="text-xs text-gray-600 text-center">This ticket has been marked as <Text className="text-xs font-bold">Closed</Text>. If you require further help, please raise a new ticket.</Text></View>
            ) : (
              <View className="p-3 border-t border-gray-100 gap-2">
                {attachment ? (
                  <View className="flex-row items-center gap-2 p-2 bg-gray-50 rounded-lg">
                    <Image source={{ uri: attachment }} style={{ width: 40, height: 40, borderRadius: 4 }} /><Text className="text-[10px] text-gray-500 flex-1">Image attached</Text>
                    <Pressable onPress={() => setAttachment(null)} className="p-1" accessibilityLabel="Remove attachment"><X size={14} color="#9CA3AF" /></Pressable>
                  </View>
                ) : null}
                <View className="flex-row items-center gap-2">
                  <Pressable onPress={() => pick('reply')} className="p-2.5" accessibilityLabel="Attach image"><Paperclip size={17} color="#6B7280" /></Pressable>
                  <TextInput value={reply} onChangeText={setReply} placeholder="Type your message to Platform Support Admin..." placeholderTextColor="#9CA3AF" multiline className="flex-1 px-4 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-xs text-gray-800 max-h-28" />
                  <Pressable onPress={send} disabled={(!reply.trim() && !attachment) || sending} className={`flex-row items-center gap-1.5 px-4 py-2.5 bg-[#D71920] rounded-xl ${(!reply.trim() && !attachment) || sending ? 'opacity-50' : ''}`}><Send size={12} color="#FFFFFF" /><Text className="text-white text-xs font-bold">{sending ? 'Sending...' : 'Send'}</Text></Pressable>
                </View>
              </View>
            )}
          </>
        ) : <View className="flex-1 items-center justify-center"><Text className="text-xs text-gray-400">Loading conversation…</Text></View>}
      </View>
    </KeyboardAvoidingView>
  ) : null;

  const createSheet = (
    <BottomSheet open={showCreate} onClose={() => setShowCreate(false)} title="Raise B2B Support Ticket" subtitle="Direct message to PLE Platform Executives"
      footer={(
        <View className="flex-row justify-end gap-2">
          <Pressable onPress={() => setShowCreate(false)} className="px-4 py-2.5 bg-gray-100 rounded-xl"><Text className="text-xs font-bold text-gray-700">Cancel</Text></Pressable>
          <Pressable onPress={create} disabled={submitting} className={`flex-row items-center gap-1.5 px-5 py-2.5 bg-[#D71920] rounded-xl ${submitting ? 'opacity-60' : ''}`}><Check size={13} color="#FFFFFF" /><Text className="text-white text-xs font-bold">{submitting ? 'Submitting...' : 'Submit Ticket'}</Text></Pressable>
        </View>
      )}
    >
      <View className="gap-4">
        <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Subject / Issue Summary *</Text><TextField value={form.subject} onChangeText={(v) => setForm((f) => ({ ...f, subject: v }))} placeholder="e.g. Delayed shipment on Order #OD8492 or Defective unit in batch" /></View>
        <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Issue Category *</Text><Select value={form.category} onChange={(v) => setForm((f) => ({ ...f, category: v }))} options={CATEGORIES} title="Issue Category" /></View>
        <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Urgency / Priority *</Text><Select value={form.priority} onChange={(v) => setForm((f) => ({ ...f, priority: v }))} options={PRIORITIES} title="Urgency" /></View>
        <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Detailed Description *</Text><TextField value={form.description} onChangeText={(v) => setForm((f) => ({ ...f, description: v }))} multiline numberOfLines={4} placeholder="Provide full details, order numbers, invoice dates, or specific defect reports..." /></View>
        <View>
          <Text className="text-xs font-bold text-gray-700 mb-1.5">Attach Screenshot / Document Image (Optional)</Text>
          <View className="flex-row items-center gap-3">
            <Pressable onPress={() => pick('modal')} className="flex-row items-center gap-1.5 px-4 py-2 bg-gray-100 rounded-lg"><Paperclip size={13} color="#374151" /><Text className="text-xs font-semibold text-gray-700">Choose File</Text></Pressable>
            {form.screenshot ? (
              <View className="flex-row items-center gap-2">
                <Image source={{ uri: form.screenshot }} style={{ width: 32, height: 32, borderRadius: 8 }} /><Text className="text-[10px] text-emerald-500 font-bold">File Attached</Text>
                <Pressable onPress={() => setForm((f) => ({ ...f, screenshot: null }))}><Text className="text-xs text-red-500">Remove</Text></Pressable>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </BottomSheet>
  );

  if (thread) return <B2BShell scroll={false}>{thread}{createSheet}</B2BShell>;

  return (
    <B2BShell>
      <LinearGradient colors={['#181818', '#262626']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 20, gap: 14 }}>
        <View className="flex-row items-center gap-2"><View className="w-2.5 h-2.5 rounded-full bg-emerald-500" /><Text className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Direct Platform Admin Help Desk</Text></View>
        <View className="flex-row items-center gap-2"><Shield size={22} color="#D71920" /><Text className="text-2xl font-black text-white flex-1">B2B Priority Support Desk</Text></View>
        <Text className="text-xs text-gray-400">Connect directly with PLE Platform Executives regarding delivery delays, order defects, RFQ sourcing queries, bulk invoicing, and business account assistance.</Text>
        <View className="flex-row gap-2">
          <Pressable onPress={() => fetchTickets().catch(() => null)} className="p-3 bg-white/5 rounded-xl border border-white/10" accessibilityLabel="Refresh Tickets"><RefreshCw size={16} color="#D1D5DB" /></Pressable>
          <Pressable onPress={() => setShowCreate(true)} className="flex-1 flex-row items-center justify-center gap-2 px-5 py-3 bg-[#D71920] rounded-xl"><Plus size={16} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Raise New Support Ticket</Text></Pressable>
        </View>
        <View className="flex-row flex-wrap gap-2">
          {[['All Tickets', stats.total, 'text-gray-400', 'text-white'], ['Open / Under Review', stats.open, 'text-amber-400', 'text-amber-400'], ['In Progress', stats.inProgress, 'text-blue-400', 'text-blue-400'], ['Resolved & Closed', stats.resolved, 'text-emerald-400', 'text-emerald-400']].map(([l, v, lc, vc]) => (
            <View key={l} style={{ width: '48%' }} className="bg-black/30 rounded-2xl p-3 border border-white/5"><Text className={`text-[11px] ${lc}`}>{l}</Text><Text className={`text-lg font-black ${vc}`}>{v}</Text></View>
          ))}
        </View>
      </LinearGradient>

      <View className="bg-white dark:bg-[#121212] rounded-3xl border border-gray-100 dark:border-white/10 overflow-hidden">
        <View className="p-4 border-b border-gray-100 gap-3">
          <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search ticket #, subject..." />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4 }}>
            {['all', 'open', 'in_progress', 'resolved'].map((s) => (
              <Pressable key={s} onPress={() => setStatusFilter(s)} className={`px-3 py-1 rounded-lg ${statusFilter === s ? 'bg-[#D71920]' : 'bg-gray-100'}`}><Text className={`text-xs font-bold capitalize ${statusFilter === s ? 'text-white' : 'text-gray-600'}`}>{s.replace('_', ' ')}</Text></Pressable>
            ))}
          </ScrollView>
        </View>
        {isLoading && !list.length ? <Text className="py-16 text-center text-xs text-gray-400">Loading support conversations...</Text> : !filtered.length ? (
          <View className="py-16 items-center px-4">
            <Inbox size={28} color="#9CA3AF" />
            <Text className="text-xs font-bold text-gray-700 mt-2">No support tickets found</Text>
            <Text className="text-[11px] text-gray-400 mt-1">Have an issue? Raise a ticket to chat with Admin.</Text>
          </View>
        ) : (
          <View className="p-2 gap-1">
            {filtered.map((t) => {
              const tid = tidOf(t);
              const last = t.messages?.[t.messages.length - 1]?.message || t.description;
              return (
                <Pressable key={tid} onPress={() => setSelectedId(tid)} className="p-3.5 rounded-2xl gap-2 border border-transparent active:bg-gray-50">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="font-mono text-[10px] font-black text-gray-500">{t.ticketNumber || tid}</Text>
                    <View className="flex-row items-center gap-1.5"><PriorityBadge priority={t.priority} /><StatusBadge status={t.status} /></View>
                  </View>
                  <Text className="font-bold text-xs text-gray-900 dark:text-white" numberOfLines={1}>{t.subject}</Text>
                  <Text className="text-[11px] text-gray-500" numberOfLines={1}>{last}</Text>
                  <View className="flex-row items-center justify-between"><Text className="text-[10px] font-medium text-gray-600">{t.category || 'General'}</Text><Text className="text-[10px] text-gray-400">{new Date(t.updatedAt || t.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}</Text></View>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {!list.length && !isLoading ? (
        <View className="items-center py-6 gap-3">
          <View className="w-16 h-16 rounded-3xl bg-red-50 items-center justify-center"><MessageSquare size={26} color="#D71920" /></View>
          <Text className="font-extrabold text-base text-gray-800 dark:text-white">No Support Conversation Selected</Text>
          <Text className="text-xs text-gray-500 text-center">Select an existing ticket to review message history and chat directly with Admin, or create a new support ticket.</Text>
          <Pressable onPress={() => setShowCreate(true)} className="px-5 py-2.5 bg-[#D71920] rounded-xl"><Text className="text-white text-xs font-bold">Raise New Ticket</Text></Pressable>
        </View>
      ) : null}

      {[[PhoneCall, 'bg-emerald-100', '#059669', 'Direct B2B Hotline', 'Available Mon-Sat 9:00 AM – 7:00 PM IST', '+91 9513164326', 'tel:9513164326'],
        [Mail, 'bg-blue-100', '#2563EB', 'Enterprise Escalation Email', 'For contract disputes and legal documentation', 'peoplesleagueofelectronics@gmail.com', 'mailto:peoplesleagueofelectronics@gmail.com']].map(([Icon, bg, color, title, sub, label, href]) => (
        <View key={title} className="bg-white dark:bg-[#141414] border border-gray-100 rounded-2xl p-4 flex-row items-center gap-4">
          <View className={`w-12 h-12 rounded-2xl items-center justify-center ${bg}`}><Icon size={20} color={color} /></View>
          <View className="flex-1"><Text className="text-xs font-extrabold text-gray-900 dark:text-white">{title}</Text><Text className="text-[11px] text-gray-500">{sub}</Text><Pressable onPress={() => Linking.openURL(href)}><Text className="text-xs font-black text-[#D71920] mt-0.5">{label}</Text></Pressable></View>
        </View>
      ))}
      {createSheet}
    </B2BShell>
  );
}

export default SupportDesk;
