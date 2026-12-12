import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { MessageSquare, Search, Plus, AlertTriangle, Send } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, fmtDate, fmtDateTime, humanize } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useSupportStore } from '../../shared/store/supportStore';

const STATUS_TONE = { open: 'red', in_progress: 'yellow', waiting_for_user: 'blue', resolved: 'green', closed: 'gray' };
const PRIORITY_TONE = { high: 'red', medium: 'yellow', low: 'blue' };
const TYPES = ['Technical Support', 'Billing Inquiry', 'Product Inquiry', 'Other'];

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

function TicketCard({ t, onPress, children, showUser }) {
  return (
    <Pressable onPress={onPress} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
      <View className="flex-row items-center justify-between gap-2">
        <Text className="text-[11px] font-bold text-gray-400" numberOfLines={1}>{t.id}</Text>
        <View className="flex-row gap-1.5">
          {t.priority ? <Pill label={t.priority} tone={PRIORITY_TONE[t.priority] || 'gray'} /> : null}
          <Pill label={humanize(t.status || 'open')} tone={STATUS_TONE[t.status] || 'gray'} />
        </View>
      </View>
      <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={2}>{t.subject}</Text>
      {showUser ? <Text className="text-xs text-gray-500">{t.customer?.name || 'Anonymous User'}{t.customer?.email ? ` · ${t.customer.email}` : ''}</Text> : null}
      {t.description ? <Text className="text-xs text-gray-600 dark:text-gray-300" numberOfLines={2}>{t.description}</Text> : null}
      <Text className="text-[11px] text-gray-400">{t.category || t.type} · {fmtDate(t.createdAt)}</Text>
      {children}
    </Pressable>
  );
}

/** Port of Vendor/pages/SupportTickets: the vendor's own tickets to PLE support. */
export function VendorSupportTickets() {
  const { vendor } = useVendorAuthStore();
  const { tickets, fetchTickets, createTicket } = useSupportStore();
  const vendorId = vendor?.id || vendor?._id;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({ subject: '', type: TYPES[0], priority: 'medium', description: '' });
  const [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { if (vendorId) fetchTickets(); }, [vendorId, fetchTickets]);

  const list = useMemo(() => (tickets || []).map((t) => ({ ...t, type: t.category })).filter((t) => {
    const q = query.toLowerCase();
    return (!q || t.id?.toLowerCase().includes(q) || t.subject?.toLowerCase().includes(q)) && (status === 'all' || t.status === status);
  }), [tickets, query, status]);

  const save = async () => {
    if (!form.subject.trim() || !form.description.trim()) return toast.error('Please fill in the subject and description');
    setBusy(true);
    const created = await createTicket({ subject: form.subject, description: form.description, category: form.type, priority: form.priority });
    setBusy(false);
    if (created) { setFormOpen(false); setForm({ subject: '', type: TYPES[0], priority: 'medium', description: '' }); }
    return null;
  };

  return (
    <VendorShell title="Support Tickets" back scroll={false}>
      <FlatList
        data={list}
        keyExtractor={(t) => String(t.id)}
        contentContainerClassName="p-4 pb-10"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchTickets(); setRefreshing(false); }} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListHeaderComponent={(
          <View className="gap-3 pb-3">
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1">
                <View className="flex-row items-center gap-2"><MessageSquare size={18} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Support Tickets</Text></View>
                <Text className="text-xs text-gray-500 dark:text-gray-400">Create and manage support tickets</Text>
              </View>
              <Pressable onPress={() => setFormOpen(true)} className="flex-row items-center gap-1 px-3 h-10 rounded-xl bg-[#AE020B]"><Plus size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Create Ticket</Text></Pressable>
            </View>
            <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search tickets..." />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'All Status' }, { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In Progress' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' }]} title="Status" />
          </View>
        )}
        ListEmptyComponent={<Empty title="No tickets found" />}
        renderItem={({ item: t }) => <TicketCard t={t} onPress={() => setSelected(t)} />}
      />
      <BottomSheet open={formOpen} onClose={() => setFormOpen(false)} title="Create Support Ticket" footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setFormOpen(false)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={save} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">Create Ticket</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          <View><L>Subject *</L><TextField value={form.subject} onChangeText={(v) => setForm((f) => ({ ...f, subject: v }))} /></View>
          <View className="flex-row gap-2">
            <View className="flex-1"><L>Type</L><Select value={form.type} onChange={(v) => setForm((f) => ({ ...f, type: v }))} options={TYPES} title="Type" /></View>
            <View className="flex-1"><L>Priority</L><Select value={form.priority} onChange={(v) => setForm((f) => ({ ...f, priority: v }))} options={[{ value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' }]} title="Priority" /></View>
          </View>
          <View><L>Description *</L><TextField multiline value={form.description} onChangeText={(v) => setForm((f) => ({ ...f, description: v }))} /></View>
        </View>
      </BottomSheet>
      <BottomSheet open={!!selected} onClose={() => setSelected(null)} title="Ticket Details" subtitle={selected?.id}>
        {selected ? (
          <View className="gap-3 pb-2">
            <Text className="text-base font-bold text-gray-900 dark:text-white">{selected.subject}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Pill label={selected.type || selected.category || 'Other'} tone="gray" />
              <Pill label={selected.priority || 'medium'} tone={PRIORITY_TONE[selected.priority] || 'gray'} />
              <Pill label={humanize(selected.status || 'open')} tone={STATUS_TONE[selected.status] || 'gray'} />
            </View>
            <Text className="text-xs text-gray-500">Created {fmtDateTime(selected.createdAt)}</Text>
            <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5"><Text className="text-sm text-gray-800 dark:text-gray-200">{selected.description}</Text></View>
          </View>
        ) : null}
      </BottomSheet>
    </VendorShell>
  );
}

/** Port of Vendor/pages/SupportEscalations: customer issues escalated to the store, with replies and escalation to admin. */
export function VendorSupportEscalations() {
  const { tickets, isLoading, fetchTickets, addReply, updateTicketStatus } = useSupportStore();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [selected, setSelected] = useState(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  const load = () => fetchTickets({ search: query, status: status === 'all' ? undefined : status });
  useEffect(() => { const t = setTimeout(load, query ? 350 : 0); return () => clearTimeout(t); }, [query, status]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = async (t) => {
    setSelected(t);
    const fresh = await useSupportStore.getState().fetchTicketById(t.id);
    if (fresh) setSelected(fresh);
  };

  const send = async () => {
    const msg = reply.trim();
    if (!msg) return;
    setBusy(true);
    const updated = await addReply(selected.id, msg, 'vendor');
    setBusy(false);
    if (updated) { setReply(''); setSelected(updated); }
  };

  const escalate = async (id) => {
    try {
      const ok = await updateTicketStatus(id, 'in_progress', 'Vendor escalated this ticket to Admin support.');
      if (ok) {
        toast.success('Ticket escalated to Admin support!');
        const fresh = await useSupportStore.getState().fetchTicketById(id);
        if (fresh && selected?.id === id) setSelected(fresh);
      }
    } catch {
      toast.error('Failed to escalate ticket');
    }
  };

  return (
    <VendorShell title="Support Escalations" back scroll={false}>
      <FlatList
        data={tickets || []}
        keyExtractor={(t) => String(t.id)}
        contentContainerClassName="p-4 pb-10"
        refreshControl={<RefreshControl refreshing={!!isLoading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListHeaderComponent={(
          <View className="gap-3 pb-3">
            <View>
              <View className="flex-row items-center gap-2"><MessageSquare size={18} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Vendor Support Escalations</Text></View>
              <Text className="text-xs text-gray-500 dark:text-gray-400">Manage customer complaints, orders, and payment support issues escalated to your store.</Text>
            </View>
            <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search escalations..." />
            <Select value={status} onChange={setStatus} options={[{ value: 'all', label: 'All Statuses' }, { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In Progress' }, { value: 'waiting_for_user', label: 'Waiting For User' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' }]} title="Status" />
          </View>
        )}
        ListEmptyComponent={isLoading ? <Text className="text-center text-gray-400 text-xs py-10">Loading...</Text> : <Empty title="No escalations" />}
        renderItem={({ item: t }) => (
          <TicketCard t={t} onPress={() => open(t)} showUser>
            {t.status !== 'closed' ? (
              <Pressable onPress={() => escalate(t.id)} className="self-end flex-row items-center gap-1 px-3 h-8 rounded-lg bg-amber-50 border border-amber-200"><AlertTriangle size={12} color="#D97706" /><Text className="text-xs font-semibold text-amber-700">Escalate to Admin</Text></Pressable>
            ) : null}
          </TicketCard>
        )}
      />
      <BottomSheet open={!!selected} onClose={() => setSelected(null)} title={selected ? `#${selected.id}` : ''} subtitle={selected?.subject} fullScreen footer={selected && selected.status !== 'closed' ? (
        <View className="gap-2">
          <View className="flex-row gap-2 items-end">
            <View className="flex-1"><TextField multiline value={reply} onChangeText={setReply} placeholder="Type your response as Vendor..." /></View>
            <Pressable onPress={send} disabled={busy || !reply.trim()} className={`w-12 h-12 rounded-xl bg-[#C07A3D] items-center justify-center ${busy || !reply.trim() ? 'opacity-50' : ''}`}>{busy ? <Spinner size={15} /> : <Send size={17} color="#FFFFFF" />}</Pressable>
          </View>
          <Pressable onPress={() => escalate(selected.id)} className="h-10 rounded-xl border border-amber-300 flex-row items-center justify-center gap-1.5"><AlertTriangle size={13} color="#D97706" /><Text className="text-xs font-semibold text-amber-700">Escalate to Admin</Text></Pressable>
        </View>
      ) : null}>
        {selected ? (
          <View className="gap-3 pb-4">
            <Text className="text-xs text-gray-500">User: {selected.customer?.name} {selected.customer?.email ? `(${selected.customer.email})` : ''}</Text>
            <View className="flex-row flex-wrap gap-2">
              <Pill label={selected.category || 'General'} tone="gray" />
              <Pill label={selected.priority || 'medium'} tone={PRIORITY_TONE[selected.priority] || 'gray'} />
              <Pill label={humanize(selected.status || 'open')} tone={STATUS_TONE[selected.status] || 'gray'} />
            </View>
            <Text className="text-[11px] text-gray-400">Created {fmtDateTime(selected.createdAt)}</Text>
            <View>
              <Text className="text-[11px] font-bold text-gray-400 uppercase mb-1">Issue Description</Text>
              <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5"><Text className="text-sm text-gray-800 dark:text-gray-200">{selected.description}</Text></View>
              {selected.screenshot ? <Img src={selected.screenshot} style={{ width: '100%', height: 200, borderRadius: 12, marginTop: 8 }} resizeMode="contain" /> : null}
            </View>
            <Text className="text-sm font-bold text-gray-900 dark:text-white">Messages</Text>
            {(selected.messages || []).map((m, i) => {
              const mine = m.senderType === 'vendor';
              return (
                <View key={i} className={mine ? 'items-end' : 'items-start'}>
                  <View className={`max-w-[85%] p-3 rounded-2xl ${mine ? 'bg-[#C07A3D] rounded-br-none' : 'bg-gray-100 dark:bg-white/10 rounded-bl-none'}`}>
                    <Text className={`text-xs ${mine ? 'text-white' : 'text-gray-800 dark:text-gray-100'}`}>{m.message}</Text>
                  </View>
                  <Text className="text-[10px] text-gray-400 mt-0.5">{String(m.senderType || '').toUpperCase()} | {new Date(m.createdAt).toLocaleTimeString()}</Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </BottomSheet>
    </VendorShell>
  );
}
