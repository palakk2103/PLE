import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Award, CheckCircle, Clock, Layers, Lock, RefreshCw, Search, Send, XCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../../kit/Text';
import { TextField } from '../../../kit/form';
import { Spinner } from '../../../kit/Spinner';
import api from '../../utils/api';
import { formatPrice } from '../../utils/helpers';

/**
 * Native Multi-item RFQ screens (Procurement Requirements §3), shared by the User app (role "company")
 * and the Vendor app (role "seller"). Keep both copies identical. The backend decides what each role
 * may see and do: a vendor only ever receives its own lines (all lines when authorised for the package).
 */
const API = { company: '/b2b-user/admin/multi-rfq', seller: '/vendor/multi-rfq' };
const STATUSES = ['Submitted', 'Quotations Received', 'Partially Awarded', 'Awarded', 'Closed', 'Cancelled'];
const OPEN_QUOTE = ['active', 'partially_awarded'];
const CLOSED_LINE = ['Awarded', 'Not Awarded', 'Cancelled'];
const GST_RATES = [0, 5, 12, 18, 28];
const TONE = {
  Submitted: 'bg-yellow-100 text-yellow-800', 'Quotations Received': 'bg-blue-100 text-blue-800', 'Partially Awarded': 'bg-indigo-100 text-indigo-800',
  Awarded: 'bg-green-100 text-green-800', Closed: 'bg-gray-200 text-gray-700', Cancelled: 'bg-red-100 text-red-800', Open: 'bg-yellow-100 text-yellow-800',
  Quoted: 'bg-blue-100 text-blue-800', 'Not Awarded': 'bg-gray-200 text-gray-700', active: 'bg-blue-100 text-blue-800', superseded: 'bg-gray-100 text-gray-500',
  withdrawn: 'bg-gray-100 text-gray-500', partially_awarded: 'bg-indigo-100 text-indigo-800', awarded: 'bg-green-100 text-green-800', not_awarded: 'bg-gray-200 text-gray-700',
};
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const money = (n) => formatPrice(Math.round(Number(n || 0) * 100) / 100);
const num = (v) => String(v ?? '').replace(/[^0-9.]/g, '');

export function MultiRfqStatus({ status }) {
  const [bg, fg] = (TONE[status] || 'bg-gray-100 text-gray-700').split(' ');
  return <View className={`px-2 py-0.5 rounded-full self-start ${bg}`}><Text className={`text-[10px] font-bold ${fg}`}>{String(status || '').replace('_', ' ')}</Text></View>;
}

const Card = ({ children, className = '' }) => <View className={`bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-3 ${className}`}>{children}</View>;
const Btn = ({ onPress, disabled, children, icon: Icon, ghost, testID }) => (
  <Pressable testID={testID} onPress={onPress} disabled={disabled} className={`flex-row items-center justify-center gap-2 px-4 py-3 rounded-xl ${ghost ? 'border border-gray-300 bg-white dark:bg-zinc-900' : 'bg-[#7B0A0A]'} ${disabled ? 'opacity-50' : ''}`}>
    {Icon ? <Icon size={15} color={ghost ? '#374151' : '#FFFFFF'} /> : null}
    <Text className={`text-sm font-bold ${ghost ? 'text-gray-700 dark:text-gray-200' : 'text-white'}`}>{children}</Text>
  </Pressable>
);
const Chip = ({ on, label, onPress }) => (
  <Pressable onPress={onPress} className={`px-3 py-1.5 rounded-full border ${on ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'bg-white dark:bg-zinc-900 border-gray-300'}`}>
    <Text className={`text-xs font-bold ${on ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{label}</Text>
  </Pressable>
);
const Label = ({ children }) => <Text className="text-[11px] uppercase font-bold text-gray-400">{children}</Text>;

/* ───────────────────────────── LIST ───────────────────────────── */

export function MultiRfqListView({ role, onOpen }) {
  const [state, setState] = useState({ items: [], pages: 1 });
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '15' });
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get(`${API[role]}?${params.toString()}`);
      setState(res.data || { items: [] });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [role, status, search, page]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);

  return (
    <View className="gap-3">
      <TextField icon={Search} value={search} onChangeText={(t) => { setSearch(t); setPage(1); }} placeholder="Search by RFQ reference or title" />
      <View className="flex-row flex-wrap gap-2">
        {['all', ...STATUSES].map((s) => <Chip key={s} on={status === s} label={s === 'all' ? 'All' : s} onPress={() => { setStatus(s); setPage(1); }} />)}
      </View>
      {loading ? <View className="py-12 items-center"><Spinner size={24} color="#AE020B" /></View> : !state.items?.length ? (
        <View className="items-center py-12 gap-2"><Layers size={36} color="#D1D5DB" /><Text className="text-sm text-gray-500">No multi-item RFQs yet.</Text></View>
      ) : state.items.map((r) => (
        <Pressable key={r._id} onPress={() => onOpen(r._id)} className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-1.5">
          <View className="flex-row justify-between items-start gap-2">
            <Text className="font-mono text-xs font-bold text-[#7B0A0A]">{r.masterRfqId}</Text>
            <MultiRfqStatus status={r.status} />
          </View>
          <Text className="font-bold text-gray-900 dark:text-white">{r.title}</Text>
          {role === 'seller' && <Text className="text-xs text-gray-500">{r.companyName}{r.packageAuthorised ? ' · package quotation invited' : ''}</Text>}
          <Text className="text-xs text-gray-500">
            {r.lineCount} {role === 'seller' ? 'line(s) for you' : `line(s) · ${r.sellerCount} seller(s)`} · {r.quotationCount} quotation(s) · {r.awardCount} award(s) · {day(r.createdAt)}
          </Text>
        </Pressable>
      ))}
      {state.pages > 1 && (
        <View className="flex-row justify-center items-center gap-3">
          <Btn ghost disabled={page <= 1} onPress={() => setPage(page - 1)}>Previous</Btn>
          <Text className="text-xs text-gray-500">{page} / {state.pages}</Text>
          <Btn ghost disabled={page >= state.pages} onPress={() => setPage(page + 1)}>Next</Btn>
        </View>
      )}
    </View>
  );
}

/* ───────────────────────────── DETAIL ───────────────────────────── */

/** Company: ask one seller for a better quotation. Target prices are optional. */
function RequoteForm({ q, rfq, onSend, onCancel, busy }) {
  const [message, setMessage] = useState('');
  const [targets, setTargets] = useState({});
  const openLines = q.lines.filter((ql) => !CLOSED_LINE.includes(rfq.lines.find((l) => l.lineId === ql.lineId)?.status));
  return (
    <View className="gap-2 p-3 rounded-lg border border-gray-200 dark:border-zinc-800">
      <View><Label>What should {q.sellerName} change?</Label><TextField value={message} onChangeText={setMessage} multiline placeholder="e.g. Please reduce the unit price" /></View>
      {openLines.map((ql) => (
        <View key={ql.lineId}>
          <Label>Target ₹ for {rfq.lines.find((l) => l.lineId === ql.lineId)?.productName || ql.lineId} (quoted {money(ql.unitPrice)})</Label>
          <TextField value={targets[ql.lineId] || ''} keyboardType="decimal-pad" onChangeText={(t) => setTargets({ ...targets, [ql.lineId]: num(t) })} placeholder="Optional" />
        </View>
      ))}
      <Btn icon={Send} disabled={busy || !message.trim()} onPress={() => onSend({ message: message.trim(), targets: openLines.filter((ql) => Number(targets[ql.lineId]) > 0).map((ql) => ({ lineId: ql.lineId, targetPrice: Number(targets[ql.lineId]) })) })}>Send request</Btn>
      <Btn ghost onPress={onCancel}>Cancel</Btn>
    </View>
  );
}

/** The re-quote request on a quotation and how the seller answered it. */
function RequoteNote({ q, rfq, seller }) {
  const r = q.requote;
  if (!r) return null;
  const open = OPEN_QUOTE.includes(q.status);
  return (
    <View className="p-2 rounded-lg bg-amber-50 border border-amber-200 gap-0.5">
      <Text className="text-xs text-amber-900"><Text className="text-xs font-bold text-amber-900">Re-quote asked</Text>{r.requestedByName ? ` by ${r.requestedByName}` : ''} on {day(r.requestedAt)}: {r.message}</Text>
      {r.targets?.length > 0 && <Text className="text-xs text-amber-900">Target: {r.targets.map((t) => `${rfq.lines.find((l) => l.lineId === t.lineId)?.productName || t.lineId} ${money(t.targetPrice)}`).join(' · ')}</Text>}
      {r.status === 'pending' && open && <Text className="text-xs font-bold text-amber-900">{seller ? 'Revise your quotation, or keep your price.' : 'Waiting for the seller. The current price can still be awarded.'}</Text>}
      {r.status === 'answered' && <Text className="text-xs font-bold text-amber-900">A new quotation was sent.</Text>}
      {r.status === 'declined' && <Text className="text-xs font-bold text-amber-900">{seller ? 'You kept your price.' : 'The seller kept the price.'}{r.reply ? ` “${r.reply}”` : ''}</Text>}
    </View>
  );
}

function QuotationCard({ q, rfq, onWithdraw, onRequote, onDecline, seller, busy }) {
  const [confirm, setConfirm] = useState(false);
  const [asking, setAsking] = useState(false);
  const [keeping, setKeeping] = useState(false);
  const [reply, setReply] = useState('');
  const open = OPEN_QUOTE.includes(q.status);
  const pending = q.requote?.status === 'pending';
  return (
    <View className="border border-gray-200 dark:border-zinc-800 rounded-xl p-3 gap-1.5">
      <View className="flex-row justify-between items-center gap-2">
        <Text className="font-bold text-gray-900 dark:text-white flex-1">{q.sellerName} v{q.version}{q.kind === 'PACKAGE' ? ' · package' : ''}</Text>
        <MultiRfqStatus status={q.status} />
      </View>
      {q.lines.map((ql) => (
        <View key={ql.lineId} className="flex-row justify-between gap-2">
          <Text className="text-xs text-gray-600 dark:text-gray-300 flex-1">{rfq.lines.find((l) => l.lineId === ql.lineId)?.productName || ql.lineId}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-300">{ql.quotedQty} × {money(ql.unitPrice)} · GST {ql.gstRate}%</Text>
        </View>
      ))}
      <Text className="text-xs text-gray-500">
        {[q.deliveryCharge > 0 && `Delivery ${money(q.deliveryCharge)}`, q.deliveryTime && `Lead time ${q.deliveryTime}`, q.validUntil && `Valid until ${day(q.validUntil)}`].filter(Boolean).join(' · ')}
      </Text>
      <Text className="font-bold text-gray-900 dark:text-white">Total {money(q.total)}</Text>
      <RequoteNote q={q} rfq={rfq} seller={seller} />
      {onRequote && open && !pending && (asking
        ? <RequoteForm q={q} rfq={rfq} busy={busy} onCancel={() => setAsking(false)} onSend={(body) => onRequote(q, body).then((ok) => ok && setAsking(false))} />
        : <Btn ghost icon={RefreshCw} disabled={busy} onPress={() => setAsking(true)}>Request re-quote</Btn>)}
      {onDecline && open && pending && (keeping
        ? (
          <View className="gap-2">
            <View><Label>Message to the buyer (optional)</Label><TextField value={reply} onChangeText={setReply} /></View>
            <Btn disabled={busy} onPress={() => onDecline(q, reply).then((ok) => ok && setKeeping(false))}>Confirm: keep my price</Btn>
          </View>
        )
        : <Btn ghost disabled={busy} onPress={() => setKeeping(true)}>Keep my price</Btn>)}
      {onWithdraw && q.status === 'active' && (
        <Pressable disabled={busy} onPress={() => (confirm ? onWithdraw(q) : setConfirm(true))}>
          <Text className="text-xs font-bold text-red-700">{confirm ? 'Tap again to withdraw' : 'Withdraw quotation'}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Vendor quotation form: own lines (or the package), partial quantities allowed, revisions start from the current quotation. */
function QuoteForm({ quotable, previous, busy, onSubmit }) {
  const [rows, setRows] = useState({});
  const [common, setCommon] = useState({ deliveryCharge: '', deliveryTime: '', warranty: '', paymentTerms: '', validUntil: '', remarks: '' });
  // Reset the form only when the lines or the seller's own saved quotation change, not on every reload:
  // a refused send reloads the RFQ, and the seller must not lose the prices they typed.
  const formKey = `${quotable.map((l) => `${l.lineId}:${l.awardedQty || 0}`).join(',')}|${previous?.quotationId || ''}:${previous?.version || ''}`;
  useEffect(() => {
    const init = {};
    for (const l of quotable) {
      const prev = previous?.lines.find((x) => x.lineId === l.lineId);
      const remaining = l.quantity - (l.awardedQty || 0);
      init[l.lineId] = prev
        ? { on: true, qty: String(Math.min(prev.quotedQty, remaining)), price: String(prev.unitPrice), gst: prev.gstRate }
        : { on: !l.otherSeller, qty: String(remaining), price: '', gst: 18 };
    }
    setRows(init);
    // Delivery of a part-awarded quotation is already on that order.
    if (previous) setCommon({ deliveryCharge: previous.deliveryCharge && previous.status !== 'partially_awarded' ? String(previous.deliveryCharge) : '', deliveryTime: previous.deliveryTime || '', warranty: previous.warranty || '', paymentTerms: previous.paymentTerms || '', validUntil: previous.validUntil ? previous.validUntil.slice(0, 10) : '', remarks: previous.remarks || '' });
  }, [formKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  const chosen = quotable.filter((l) => rows[l.lineId]?.on);
  const total = chosen.reduce((s, l) => { const r = rows[l.lineId]; const sub = Number(r.qty || 0) * Number(r.price || 0); return s + sub + (sub * Number(r.gst)) / 100; }, 0) + Number(common.deliveryCharge || 0);

  const submit = () => {
    if (!chosen.length) return toast.error('Select at least one line to quote.');
    if (chosen.some((l) => !(Number(rows[l.lineId].price) > 0))) return toast.error('Enter a unit price for every selected line.');
    if (common.validUntil && !/^\d{4}-\d{2}-\d{2}$/.test(common.validUntil)) return toast.error('Validity date must be YYYY-MM-DD.');
    return onSubmit({
      lines: chosen.map((l) => ({ lineId: l.lineId, quotedQty: Number(rows[l.lineId].qty), unitPrice: Number(rows[l.lineId].price), gstRate: Number(rows[l.lineId].gst) })),
      deliveryCharge: Number(common.deliveryCharge || 0),
      deliveryTime: common.deliveryTime || undefined, warranty: common.warranty || undefined, paymentTerms: common.paymentTerms || undefined,
      validUntil: common.validUntil || undefined, remarks: common.remarks || undefined,
    });
  };

  return (
    <View className="gap-3">
      {quotable.map((l) => {
        const r = rows[l.lineId] || {};
        const remaining = l.quantity - (l.awardedQty || 0);
        return (
          <View key={l.lineId} className={`border rounded-xl p-3 gap-2 ${r.on ? 'border-[#7B0A0A]' : 'border-gray-200 dark:border-zinc-800'}`}>
            <Pressable onPress={() => set(l.lineId, { on: !r.on })} className="flex-row items-center gap-2">
              <View className={`w-5 h-5 rounded border-2 items-center justify-center ${r.on ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'border-gray-300'}`}>{r.on ? <CheckCircle size={12} color="#FFFFFF" /> : null}</View>
              <View className="flex-1">
                <Text className="font-bold text-gray-900 dark:text-white">{l.productName}</Text>
                <Text className="text-xs text-gray-500">{remaining} {l.unit} requested{l.otherSeller ? ' · package line (another seller)' : ''}</Text>
                {previous?.requote?.status === 'pending' && previous.requote.targets?.filter((t) => t.lineId === l.lineId).map((t) => (
                  <Text key={t.lineId} className="text-xs font-bold text-amber-700">Buyer's target: {money(t.targetPrice)}</Text>
                ))}
              </View>
            </Pressable>
            {r.on && (
              <>
                <View className="flex-row gap-2">
                  <View className="flex-1"><Label>Qty (max {remaining})</Label><TextField value={r.qty} keyboardType="number-pad" onChangeText={(t) => set(l.lineId, { qty: num(t) })} /></View>
                  <View className="flex-1"><Label>Unit price ₹ (excl. GST)</Label><TextField value={r.price} keyboardType="decimal-pad" onChangeText={(t) => set(l.lineId, { price: num(t) })} /></View>
                </View>
                <View className="flex-row flex-wrap gap-2">{GST_RATES.map((g) => <Chip key={g} on={Number(r.gst) === g} label={`GST ${g}%`} onPress={() => set(l.lineId, { gst: g })} />)}</View>
              </>
            )}
          </View>
        );
      })}
      <View className="flex-row gap-2">
        <View className="flex-1"><Label>Delivery charge ₹</Label><TextField value={common.deliveryCharge} keyboardType="decimal-pad" onChangeText={(t) => setCommon({ ...common, deliveryCharge: num(t) })} /></View>
        <View className="flex-1"><Label>Delivery time</Label><TextField value={common.deliveryTime} onChangeText={(t) => setCommon({ ...common, deliveryTime: t })} placeholder="7 days" /></View>
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><Label>Warranty</Label><TextField value={common.warranty} onChangeText={(t) => setCommon({ ...common, warranty: t })} /></View>
        <View className="flex-1"><Label>Valid until</Label><TextField value={common.validUntil} onChangeText={(t) => setCommon({ ...common, validUntil: t })} placeholder="YYYY-MM-DD" /></View>
      </View>
      <View><Label>Remarks</Label><TextField value={common.remarks} onChangeText={(t) => setCommon({ ...common, remarks: t })} multiline /></View>
      <Text className="text-sm text-gray-700 dark:text-gray-200">Quotation total (incl. GST & delivery): <Text className="font-bold">{money(total)}</Text></Text>
      <Btn icon={Send} disabled={busy} onPress={submit}>{previous ? 'Submit revised quotation' : 'Submit quotation'}</Btn>
    </View>
  );
}

/** Company award picker: per line, choose one open quotation and a quantity. Each seller awarded gets its own PO. */
function AwardPicker({ rfq, canAward, busy, onAward, renderCompanyPo }) {
  const [pick, setPick] = useState({});
  const [companyPoId, setCompanyPoId] = useState('');
  const open = rfq.quotations.filter((q) => OPEN_QUOTE.includes(q.status));
  const awardedFrom = (qid, lineId) => rfq.awards.filter((a) => a.quotationId === qid).reduce((s, a) => s + a.lines.filter((l) => l.lineId === lineId).reduce((x, l) => x + l.quantity, 0), 0);
  if (!open.length) return <Text className="text-sm text-gray-500">No open quotations yet. Each seller has been notified about its own lines.</Text>;
  const selected = Object.entries(pick).filter(([, v]) => v);
  return (
    <View className="gap-3">
      {rfq.lines.map((line) => {
        const offers = open.map((q) => ({ q, ql: q.lines.find((x) => x.lineId === line.lineId) })).filter((o) => o.ql);
        const best = Math.min(...offers.map((o) => o.ql.unitPrice));
        const closed = CLOSED_LINE.includes(line.status);
        return (
          <View key={line.lineId} className="border border-gray-200 dark:border-zinc-800 rounded-xl p-3 gap-2">
            <View className="flex-row justify-between gap-2">
              <View className="flex-1"><Text className="font-bold text-gray-900 dark:text-white">{line.productName}</Text><Text className="text-xs text-gray-500">{line.quantity} requested{line.awardedQty ? ` · ${line.awardedQty} awarded` : ''}</Text></View>
              <MultiRfqStatus status={line.status} />
            </View>
            {!offers.length ? <Text className="text-xs text-gray-400">No quotation for this line yet.</Text> : offers.map(({ q, ql }) => {
              const left = Math.min(ql.quotedQty - awardedFrom(q.quotationId, line.lineId), line.quantity - (line.awardedQty || 0));
              const sel = pick[line.lineId]?.quotationId === q.quotationId;
              const disabled = closed || left <= 0 || !canAward;
              return (
                <View key={q.quotationId} className={`rounded-lg border p-2 gap-1 ${sel ? 'border-[#7B0A0A] bg-red-50' : 'border-gray-100 dark:border-zinc-800'}`}>
                  <Pressable disabled={disabled} onPress={() => setPick((p) => ({ ...p, [line.lineId]: sel ? undefined : { quotationId: q.quotationId, quantity: String(left), max: left } }))}>
                    <View className="flex-row justify-between">
                      <Text className="text-sm font-semibold text-gray-800 dark:text-gray-100">{q.sellerName}{q.kind === 'PACKAGE' ? ' (package)' : ''}</Text>
                      <Text className={`text-sm font-bold ${ql.unitPrice === best && offers.length > 1 ? 'text-green-700' : 'text-gray-900 dark:text-white'}`}>{money(ql.unitPrice)}/unit</Text>
                    </View>
                    <Text className="text-[11px] text-gray-500">{ql.quotedQty} qty · GST {ql.gstRate}% · {money(ql.lineTotal)}{left < ql.quotedQty ? ` · ${Math.max(left, 0)} left` : ''}</Text>
                    {q.requote?.status === 'pending' && <Text className="text-[11px] font-bold text-amber-700">Re-quote requested</Text>}
                  </Pressable>
                  {sel && (
                    <View><Label>Award qty (max {pick[line.lineId].max})</Label>
                      <TextField value={pick[line.lineId].quantity} keyboardType="number-pad" onChangeText={(t) => setPick((p) => ({ ...p, [line.lineId]: { ...p[line.lineId], quantity: num(t) } }))} />
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        );
      })}
      {canAward && selected.length && renderCompanyPo
        ? renderCompanyPo({ amount: Math.round(selected.reduce((s, [lineId, v]) => { const ql = open.find((q) => q.quotationId === v.quotationId).lines.find((x) => x.lineId === lineId); const sub = Number(v.quantity || 0) * ql.unitPrice; return s + sub + (sub * ql.gstRate) / 100; }, 0) * 100) / 100, value: companyPoId, onChange: setCompanyPoId })
        : null}
      {canAward ? (
        <Btn icon={Award} disabled={busy || !selected.length} onPress={() => onAward({ awards: selected.map(([lineId, v]) => ({ lineId, quotationId: v.quotationId, quantity: Number(v.quantity) })), companyPoId: companyPoId || undefined }, () => { setPick({}); setCompanyPoId(''); })}>
          {`Award ${selected.length} line(s) & create POs`}
        </Btn>
      ) : (
        <View className="flex-row items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl p-3"><Lock size={14} color="#92400E" /><Text className="text-xs text-amber-900 flex-1">Only your company admin can award lines and create purchase orders.</Text></View>
      )}
    </View>
  );
}

/** `renderCompanyPo` (User app only): company-PO picker for awards; a prop so both app copies stay identical. */
export function MultiRfqDetailView({ role, id, canAward = false, renderCompanyPo, onAwarded }) {
  const [rfq, setRfq] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [quoting, setQuoting] = useState(false);
  const [closing, setClosing] = useState(false);
  const base = `${API[role]}/${id}`;

  const load = useCallback(async () => {
    try { const res = await api.get(base); setRfq(res.data); setError(''); } catch (e) { setError(errMsg(e)); }
  }, [base]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, ok) => {
    setBusy(true);
    try { const res = await fn(); toast.success(res?.message || ok); await load(); return true; } catch (e) { toast.error(errMsg(e)); await load(); return false; } finally { setBusy(false); }
  };

  const quotable = useMemo(() => (rfq && role === 'seller' ? rfq.lines.filter((l) => !CLOSED_LINE.includes(l.status)) : []), [rfq, role]);
  if (error) return <Card><Text className="text-red-700">{error}</Text><Btn ghost icon={RefreshCw} onPress={load}>Retry</Btn></Card>;
  if (!rfq) return <View className="py-16 items-center"><Spinner size={24} color="#AE020B" /></View>;
  const acceptsQuotes = ['Submitted', 'Quotations Received', 'Partially Awarded'].includes(rfq.status);
  // The quotation a revision starts from: the open one, or a part-awarded one the buyer asked to revise.
  const current = role === 'seller' ? rfq.quotations.find((q) => q.status === 'active') || rfq.quotations.find((q) => q.status === 'partially_awarded' && q.requote) : null;
  const canRequote = role === 'company' && canAward && ['Quotations Received', 'Partially Awarded'].includes(rfq.status);
  const onRequote = canRequote ? (q, body) => act(() => api.post(`${base}/quotations/${q.quotationId}/requote`, body), 'Re-quote requested') : undefined;
  const onDecline = (q, reply) => act(() => api.post(`${base}/quotations/${q.quotationId}/requote/decline`, { reply }), 'Buyer told that your price stands');
  const asked = role === 'seller' && rfq.quotations.some((q) => q.requote?.status === 'pending' && OPEN_QUOTE.includes(q.status));

  return (
    <View className="gap-4">
      <Card>
        <View className="flex-row justify-between items-start gap-2">
          <View className="flex-1"><Text className="font-mono text-xs font-bold text-[#7B0A0A]">{rfq.masterRfqId}</Text><Text className="text-lg font-black text-gray-900 dark:text-white">{rfq.title}</Text></View>
          <MultiRfqStatus status={rfq.status} />
        </View>
        {role === 'seller' && (
          <Text className={`text-xs p-2 rounded-lg ${rfq.packageAuthorised ? 'bg-amber-50 text-amber-900' : 'bg-blue-50 text-blue-900'}`}>
            {rfq.packageAuthorised ? 'You are authorised to quote the complete package. Other sellers are not named.' : 'You see only the lines for your own products. Other sellers and their prices are never shown.'}
          </Text>
        )}
        <View className="gap-2">
          <View><Label>Company</Label><Text className="text-sm text-gray-800 dark:text-gray-100">{rfq.companyName || '-'}</Text></View>
          <View><Label>Deliver to</Label><Text className="text-sm text-gray-800 dark:text-gray-100">{[rfq.delivery?.address, rfq.delivery?.city, rfq.delivery?.state, rfq.delivery?.zipCode].filter(Boolean).join(', ')}</Text></View>
          <View className="flex-row gap-4">
            <View className="flex-1"><Label>Required by</Label><Text className="text-sm text-gray-800 dark:text-gray-100">{day(rfq.delivery?.requiredBy)}</Text></View>
          </View>
          {rfq.commonInstructions ? <View><Label>Instructions</Label><Text className="text-sm text-gray-800 dark:text-gray-100">{rfq.commonInstructions}</Text></View> : null}
        </View>
      </Card>

      <Card>
        <Text className="font-bold text-gray-900 dark:text-white">Line items ({rfq.lines.length})</Text>
        {rfq.lines.map((l) => (
          <View key={l.lineId} className="border-t border-gray-100 dark:border-zinc-800 pt-2 gap-0.5">
            <View className="flex-row justify-between gap-2">
              <Text className="font-semibold text-gray-900 dark:text-white flex-1">{l.lineId.split('-').pop()} · {l.productName}</Text>
              <MultiRfqStatus status={l.status} />
            </View>
            <Text className="text-xs text-gray-500">{l.quantity} {l.unit}{role === 'company' ? ` · ${l.sellerName}` : l.otherSeller ? ' · another seller' : ''}{l.awardedQty ? ` · ${l.awardedQty} awarded` : ''}</Text>
            {[l.configuration && `Config: ${l.configuration}`, l.specifications && `Specs: ${l.specifications}`, l.instructions && `Notes: ${l.instructions}`].filter(Boolean).map((t) => <Text key={t} className="text-xs text-gray-600 dark:text-gray-300">{t}</Text>)}
          </View>
        ))}
      </Card>

      {role === 'company' && (
        <Card>
          <Text className="font-bold text-gray-900 dark:text-white">Compare quotations & award</Text>
          <AwardPicker rfq={rfq} busy={busy} renderCompanyPo={renderCompanyPo} canAward={canAward && ['Quotations Received', 'Partially Awarded'].includes(rfq.status)}
            onAward={(body, reset) => act(() => api.post(`${base}/award`, body), 'Awarded').then((ok) => { if (ok) { reset(); onAwarded?.(); } })} />
        </Card>
      )}

      {role === 'seller' && (
        <Card>
          <Text className="font-bold text-gray-900 dark:text-white">Your quotation</Text>
          {asked && acceptsQuotes && <Text className="text-xs p-2 rounded-lg bg-amber-50 text-amber-900">The buyer asked for a re-quote. Revise your quotation, or choose “Keep my price”.</Text>}
          {!acceptsQuotes ? <Text className="text-sm text-gray-500">This RFQ is {rfq.status.toLowerCase()} and no longer accepts quotations.</Text>
            : !quotable.length ? <Text className="text-sm text-gray-500">All your lines are already decided.</Text>
              : quoting ? <QuoteForm quotable={quotable} previous={current} busy={busy} onSubmit={(body) => act(() => api.post(`${base}/quotations`, body), 'Quotation submitted').then((ok) => ok && setQuoting(false))} />
                : <Btn icon={Send} onPress={() => setQuoting(true)}>{current ? 'Revise quotation' : 'Submit quotation'}</Btn>}
          {[...rfq.quotations].reverse().map((q) => <QuotationCard key={q.quotationId} q={q} rfq={rfq} busy={busy} seller onDecline={onDecline} onWithdraw={(qq) => act(() => api.post(`${base}/quotations/${qq.quotationId}/withdraw`), 'Quotation withdrawn')} />)}
        </Card>
      )}

      {role === 'company' && rfq.quotations.length > 0 && (
        <Card>
          <Text className="font-bold text-gray-900 dark:text-white">All quotations</Text>
          {rfq.quotations.filter((q) => OPEN_QUOTE.includes(q.status) || q.status === 'awarded').map((q) => <QuotationCard key={q.quotationId} q={q} rfq={rfq} busy={busy} onRequote={onRequote} />)}
          {rfq.quotations.some((q) => !OPEN_QUOTE.includes(q.status) && q.status !== 'awarded') && <Text className="text-xs text-gray-400">Earlier versions and withdrawn quotations are kept in the history.</Text>}
        </Card>
      )}

      {rfq.awards?.length > 0 && (
        <Card>
          <Text className="font-bold text-gray-900 dark:text-white">{role === 'seller' ? 'Your awards' : 'Awards & purchase orders'}</Text>
          {rfq.awards.map((a) => (
            <View key={a.awardId} className="border border-green-200 bg-green-50 rounded-xl p-3 gap-1">
              <View className="flex-row justify-between"><Text className="font-bold text-gray-900">{a.sellerName}</Text><Text className="font-bold">{money(a.total)}</Text></View>
              <Text className="text-xs text-gray-600">{a.lines.map((l) => `${l.productName} × ${l.quantity}`).join(' · ')}</Text>
              <Text className="text-xs text-gray-700">PO <Text className="font-bold">{a.poNumber}</Text> · Order <Text className="font-bold">{a.orderNumber}</Text></Text>
            </View>
          ))}
        </Card>
      )}

      {role === 'company' && canAward && acceptsQuotes && (
        <Btn ghost icon={XCircle} disabled={busy} onPress={() => (closing ? act(() => api.post(`${base}/close`, {}), 'RFQ closed').then(() => setClosing(false)) : setClosing(true))}>
          {closing ? (rfq.awards.length ? 'Tap again: lines not awarded become Not Awarded' : 'Tap again to cancel this RFQ') : (rfq.awards.length ? 'Close RFQ' : 'Cancel RFQ')}
        </Btn>
      )}

      {role === 'company' && rfq.auditLog?.length > 0 && (
        <Card>
          <View className="flex-row items-center gap-2"><Clock size={14} color="#6B7280" /><Text className="font-bold text-gray-900 dark:text-white">History</Text></View>
          {[...rfq.auditLog].reverse().map((e, i) => (
            <Text key={i} className="text-xs text-gray-600 dark:text-gray-300"><Text className="font-bold">{e.action.replace(/_/g, ' ')}</Text> · {day(e.at)}{e.byName ? ` · ${e.byName}` : ''}{e.note ? ` — ${e.note}` : ''}</Text>
          ))}
        </Card>
      )}
    </View>
  );
}
