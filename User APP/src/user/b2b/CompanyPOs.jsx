import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Plus, Upload, Search, FileText, DollarSign, Clock, AlertCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Checkbox } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { ReasonSheet } from '../../kit/VendorDialogs';
import { TextField, Select, pickDocument, filePart } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import {
  getCompanyPOs, getCompanyPOStats, getCompanyPO, createCompanyPO, updateCompanyPO, activateCompanyPO, revokeCompanyPO, closeCompanyPO,
  uploadCompanyPODocument, getCompanyPODocumentLink, getPoSettings, updatePoSettings, getPOSignatories, getEmployees,
} from '../../modules/B2BAdmin/services/b2bAdminService';
import { openPrivateDocument } from '../../modules/B2BAdmin/utils/openPrivateDocument';
import { B2BShell, CompanyLogo } from './B2BShell';
import { money, fmtDate, humanize, StatusPill, StatCard, StatGrid, Pager, Card, Empty, Input } from './purchaseUi';
import { PoItemsEditor, PoLineUsage, PoRequiredSetting, cleanPoItems } from './poParts';

const errMsg = (e, f) => e?.response?.data?.message || e?.message || f;
const PO_TYPES = ['standard', 'blanket', 'contract', 'planned', 'service', 'emergency'];
const USAGE_POLICIES = [['single_use', 'Single use (one order)'], ['multi_use', 'Multi use'], ['blanket', 'Blanket / limit based']];
const TABS = [['', 'All'], ['draft', 'Draft'], ['active', 'Active'], ['unused', 'Unused', 'usage'], ['partially_used', 'Partially used', 'usage'], ['reserved', 'Reserved', 'usage'], ['exhausted', 'Exhausted', 'usage'], ['expired', 'Expired'], ['revoked', 'Revoked']];
const LIFE_TONE = { active: 'green', draft: 'gray', expired: 'red', revoked: 'red', closed: 'gray', awaiting_signature: 'amber', pending_company_approval: 'amber' };
const USAGE_TONE = { unused: 'gray', reserved: 'blue', partially_used: 'amber', exhausted: 'red' };
const REVIEW_TONE = { accepted: 'green', rejected: 'red', pending_verification: 'amber', correction_requested: 'amber', on_hold: 'amber', not_submitted: 'gray' };
const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({
  poNumber: '', title: '', poType: 'standard', department: '', issueDate: today(), expiryDate: '', originalValue: '', usagePolicy: 'multi_use', signatoryId: '',
  paymentTerms: '', scopeNotes: '', items: [], allowDuplicate: false, duplicateReason: '', allocMode: 'company', allocDepartments: '', allocUserIds: [],
});
const idOf = (v) => (v && typeof v === 'object' ? String(v._id || v.id || '') : String(v || ''));
const dateInput = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
const formFromPo = (po) => ({
  ...emptyForm(), poNumber: po.poNumber || '', title: po.title || '', poType: po.poType || 'standard', department: po.department || '',
  issueDate: dateInput(po.issueDate), expiryDate: dateInput(po.expiryDate), originalValue: String(po.originalValue ?? ''), usagePolicy: po.usagePolicy || 'multi_use',
  signatoryId: idOf(po.signatoryId), paymentTerms: po.paymentTerms || '', scopeNotes: po.purchaseScope?.notes || '',
  items: (po.items || []).map((i) => ({ description: i.description || '', sku: i.sku || '', quantity: i.quantity ?? '', unitPrice: i.unitPrice ?? '' })),
  allocMode: po.allocation?.mode || 'company', allocDepartments: (po.allocation?.departments || []).join(', '), allocUserIds: (po.allocation?.userIds || []).map(idOf),
});
const Field = ({ label, hint, children }) => <View><Text className="text-xs font-semibold text-gray-600 mb-1">{label}</Text>{children}{hint ? <Text className="text-[11px] text-gray-400 mt-1">{hint}</Text> : null}</View>;
const Dd = ({ k, v }) => <View style={{ width: '50%' }} className="mb-3 pr-2"><Text className="text-xs text-gray-500">{k}</Text><Text className="text-sm text-gray-800">{v}</Text></View>;

function BalanceBar({ po }) {
  const total = po.originalValue || 1;
  const pct = (n) => Math.min(100, ((n || 0) / total) * 100);
  return (
    <View>
      <View className="h-2.5 rounded-full bg-gray-100 overflow-hidden flex-row">
        <View className="bg-gray-700" style={{ width: `${pct(po.consumedAmount)}%` }} />
        <View className="bg-blue-400" style={{ width: `${pct(po.reservedAmount)}%` }} />
      </View>
      <View className="flex-row mt-2">
        {[['Original', po.originalValue], ['Consumed', po.consumedAmount], ['Reserved', po.reservedAmount], ['Available', po.availableAmount]].map(([k, v]) => (
          <View key={k} className="flex-1"><Text className="text-xs text-gray-500">{k}</Text><Text className={`text-xs font-bold ${k === 'Available' ? 'text-green-700' : 'text-gray-900'}`}>{money(v)}</Text></View>
        ))}
      </View>
    </View>
  );
}

/** Port of B2BAdmin/pages/CompanyPOs.jsx: the company PO registry (the web's side panel is a full sheet). */
export function CompanyPOs() {
  const [tab, setTab] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signatories, setSignatories] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(emptyForm());
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState(null);
  const [editing, setEditing] = useState(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const isEdit = Boolean(editing);
  const locked = isEdit && editing.storedLifecycleStatus !== 'draft';
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    setLoading(true);
    const t = TABS.find((x) => x[0] === tab);
    const params = { page, limit: 15 };
    if (search.trim()) params.q = search.trim();
    if (tab) params[t?.[2] === 'usage' ? 'usage' : 'status'] = tab;
    try {
      const [list, st] = await Promise.all([getCompanyPOs(params), getCompanyPOStats()]);
      setData(list?.data ?? null); setStats(st?.data ?? null);
    } catch (e) { toast.error(errMsg(e, 'Failed to load purchase orders')); } finally { setLoading(false); }
  }, [tab, search, page]);
  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);
  useEffect(() => {
    getPOSignatories().then((r) => setSignatories(r?.data ?? [])).catch(() => null);
    getEmployees().then((r) => { const d = r?.data; setEmployees(Array.isArray(d) ? d : d?.employees || []); }).catch(() => null);
  }, []);

  const openDetail = async (id) => { try { const r = await getCompanyPO(id); setDetail(r?.data); } catch (e) { toast.error(errMsg(e, 'Could not open PO')); } };
  const openAdd = () => { setEditing(null); setForm(emptyForm()); setShowForm(true); };
  const closeForm = () => { setShowForm(false); setEditing(null); setForm(emptyForm()); };
  const openEdit = (po) => { setEditing(po); setForm(formFromPo(po)); setDetail(null); setShowForm(true); };

  const submit = async () => {
    if (!form.poNumber.trim() || !form.title.trim() || !form.issueDate || !(Number(form.originalValue) >= 1)) { toast.error('PO number, title, value and issue date are required.'); return; }
    setBusy(true);
    const payload = {
      poNumber: form.poNumber, title: form.title, poType: form.poType, department: form.department, issueDate: form.issueDate, expiryDate: form.expiryDate || null,
      originalValue: Number(form.originalValue), usagePolicy: form.usagePolicy, signatoryId: form.signatoryId || null, paymentTerms: form.paymentTerms,
      purchaseScope: { notes: form.scopeNotes }, items: cleanPoItems(form.items), allowDuplicate: form.allowDuplicate || undefined,
      duplicateReason: form.allowDuplicate ? form.duplicateReason : undefined,
      allocation: { mode: form.allocMode, departments: form.allocDepartments.split(',').map((x) => x.trim()).filter(Boolean), userIds: form.allocUserIds },
    };
    try {
      if (isEdit) {
        // Send only what the server lets this PO change.
        const live = ['title', 'department', 'paymentTerms', 'purchaseScope', 'allocation'];
        const draftOnly = ['poNumber', 'poType', 'issueDate', 'expiryDate', 'originalValue', 'usagePolicy', 'signatoryId', 'items'];
        const keys = locked ? live : [...live, ...draftOnly];
        await updateCompanyPO(editing.id, Object.fromEntries(keys.map((k) => [k, payload[k]])));
        toast.success('PO updated');
        const id = editing.id;
        closeForm(); load(); openDetail(id);
        return;
      }
      const r = await createCompanyPO(payload);
      toast.success('PO saved as draft. Upload the document, then activate it.');
      closeForm(); setPage(1); load();
      if (r?.data?.id) openDetail(r.data.id);
    } catch (err) { toast.error(errMsg(err, 'Could not save PO')); } finally { setBusy(false); }
  };
  const act = async (fn, ok) => {
    try { await fn(); toast.success(ok); if (detail?.id) await openDetail(detail.id); load(); } catch (err) { toast.error(errMsg(err, 'Action failed')); }
  };
  const uploadDoc = async () => {
    let file;
    try { file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']); } catch { toast.error('Could not open the file.'); return; }
    if (file && detail) act(() => uploadCompanyPODocument(detail.id, filePart(file)), 'Document uploaded');
  };

  const items = data?.items || [];
  return (
    <B2BShell>
      <View className="gap-3">
        <View className="flex-row items-center gap-2"><CompanyLogo size={32} rounded={8} /><Text className="text-xl font-bold text-gray-900 dark:text-white flex-1">Company Purchase Orders</Text></View>
        <Text className="text-sm text-gray-500">Register your POs once and track their balance. Allowed employees can choose an active PO at checkout; Those orders go straight to the seller.</Text>
        <Pressable onPress={openAdd} className="self-start flex-row items-center gap-2 px-4 py-2 bg-[#D71920] rounded-lg"><Plus size={15} color="#FFFFFF" /><Text className="text-white text-sm font-semibold">Register PO</Text></Pressable>
      </View>
      <PoRequiredSetting load={getPoSettings} save={updatePoSettings} />
      {stats ? (
        <StatGrid>
          <StatCard label="Active PO value" value={money(stats.activeValue)} hint={`${stats.active} active POs`} icon={FileText} />
          <StatCard label="Available" value={money(stats.availableValue)} accent="text-green-700" icon={DollarSign} />
          <StatCard label="Reserved" value={money(stats.reservedValue)} hint={`Consumed ${money(stats.consumedValue)}`} accent="text-blue-700" icon={Clock} />
          <StatCard label="Expiring in 30 days" value={stats.expiringIn30Days} hint={`${stats.exhausted} exhausted · ${stats.expired} expired`} accent={stats.expiringIn30Days ? 'text-amber-600' : 'text-gray-900'} icon={AlertCircle} />
        </StatGrid>
      ) : null}
      <TextField icon={Search} value={search} onChangeText={(v) => { setSearch(v); setPage(1); }} placeholder="Search PO number or title" />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {TABS.map(([v, l]) => (
          <Pressable key={v || 'all'} onPress={() => { setTab(v); setPage(1); }} className={`px-3 py-1.5 rounded-full border ${tab === v ? 'bg-black border-black' : 'bg-white border-gray-200'}`}><Text className={`text-xs font-semibold ${tab === v ? 'text-white' : 'text-gray-600'}`}>{l}</Text></Pressable>
        ))}
      </ScrollView>
      <Card>
        {loading ? <Empty>Loading…</Empty> : !items.length ? <Empty>No purchase orders found.</Empty> : items.map((po, i) => (
          <Pressable key={po.id} onPress={() => openDetail(po.id)} className={`p-4 gap-1.5 ${i ? 'border-t border-gray-100' : ''}`}>
            <View className="flex-row justify-between gap-2">
              <View className="flex-1">
                <Text className="font-semibold text-gray-900 dark:text-white">{po.poNumber}</Text>
                <Text className="text-xs text-gray-500" numberOfLines={1}>{po.title} · {humanize(po.poType)}</Text>
                <Text className="text-[10px] font-mono text-gray-400">{po.plePoId}</Text>
              </View>
              <View className="items-end"><Text className="font-semibold text-gray-900 dark:text-white">{money(po.originalValue)}</Text><Text className="text-xs text-green-700">{money(po.availableAmount)} left</Text></View>
            </View>
            <Text className="text-xs text-gray-600">{po.department || '—'} · Signatory: {po.signatoryId?.fullName || 'Not set'}</Text>
            <Text className="text-xs text-gray-600">{fmtDate(po.issueDate)} → {po.expiryDate ? fmtDate(po.expiryDate) : 'no expiry'}</Text>
            <View className="flex-row gap-1.5"><StatusPill value={po.lifecycleStatus} tone={LIFE_TONE[po.lifecycleStatus]} /><StatusPill value={po.usageStatus} tone={USAGE_TONE[po.usageStatus]} /></View>
          </Pressable>
        ))}
        <Pager page={data?.page || 1} pages={data?.pages || 1} total={data?.total || 0} onChange={setPage} />
      </Card>

      <BottomSheet open={showForm} onClose={closeForm} title={isEdit ? `Edit ${editing.poNumber}` : 'Register a Purchase Order'} fullScreen
        footer={(
          <View className="flex-row justify-end gap-2">
            <Pressable onPress={closeForm} className="px-4 py-2.5 rounded-lg border border-gray-200"><Text className="text-sm text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={submit} disabled={busy} className={`px-4 py-2.5 rounded-lg bg-[#D71920] ${busy ? 'opacity-60' : ''}`}><Text className="text-sm text-white font-semibold">{busy ? 'Saving…' : isEdit ? 'Save changes' : 'Save as draft'}</Text></Pressable>
          </View>
        )}
      >
        <View className="gap-4">
          {locked ? <Text className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">This PO is live, so only the title, department, payment terms, scope and who can use it can be changed. Register an amended PO to change anything else.</Text> : null}
          <Field label="PO number *" hint="Must be unique in your company"><Input value={form.poNumber} onChangeText={set('poNumber')} editable={!locked} /></Field>
          <Field label="Title *"><Input value={form.title} onChangeText={set('title')} placeholder="Laptop refresh – Q4" /></Field>
          <Field label="PO type *"><Select value={form.poType} onChange={set('poType')} disabled={locked} options={PO_TYPES.map((t) => ({ value: t, label: humanize(t) }))} title="PO type" /></Field>
          <Field label="Usage policy *"><Select value={form.usagePolicy} onChange={set('usagePolicy')} disabled={locked} options={USAGE_POLICIES.map(([value, label]) => ({ value, label }))} title="Usage policy" /></Field>
          <Field label="Original authorized value (₹) *"><Input value={form.originalValue} onChangeText={set('originalValue')} editable={!locked} keyboardType="decimal-pad" /></Field>
          <Field label="Department / cost centre"><Input value={form.department} onChangeText={set('department')} /></Field>
          <Field label="Issue date *"><DateInput value={form.issueDate} onChange={set('issueDate')} max={today()} disabled={locked} /></Field>
          <Field label="Expiry date" hint="Leave empty if the PO has no end date"><DateInput value={form.expiryDate} onChange={set('expiryDate')} clearable disabled={locked} /></Field>
          <Field label="Authorized signatory" hint="Must be verified and within limit before the PO can be activated">
            <Select value={form.signatoryId} onChange={set('signatoryId')} disabled={locked} title="Signatory"
              options={[{ value: '', label: 'Select later' }, ...signatories.filter((s) => s.verificationStatus !== 'revoked').map((s) => ({ value: s.id, label: `${s.fullName} (${humanize(s.effectiveStatus)})` }))]} />
          </Field>
          <Field label="Payment terms" hint="As stated on the PO. This is not a credit facility from PLE"><Input value={form.paymentTerms} onChangeText={set('paymentTerms')} placeholder="NET 30" /></Field>
          <Field label="Purchase scope / restrictions"><Input value={form.scopeNotes} onChangeText={set('scopeNotes')} multiline numberOfLines={2} textAlignVertical="top" className="min-h-[56px]" /></Field>
          {locked ? <Text className="text-xs text-gray-500">Line items cannot be changed on a live PO.</Text> : <PoItemsEditor items={form.items} onChange={set('items')} />}
          {!isEdit ? (
            <View className="gap-2 border border-amber-200 bg-amber-50 rounded-lg p-3">
              <Pressable onPress={() => set('allowDuplicate')(!form.allowDuplicate)} className="flex-row items-center gap-2">
                <Checkbox checked={form.allowDuplicate} onChange={() => set('allowDuplicate')(!form.allowDuplicate)} color="#D71920" />
                <Text className="text-xs font-semibold text-amber-900 flex-1">This PO number is already registered and must be registered again (exception)</Text>
              </Pressable>
              {form.allowDuplicate ? <Input value={form.duplicateReason} onChangeText={set('duplicateReason')} maxLength={300} placeholder="Reason (at least 10 characters). It is kept in the audit history." /> : null}
            </View>
          ) : null}
          <Field label="Who can use this PO"><Select value={form.allocMode} onChange={set('allocMode')} options={[{ value: 'company', label: 'Whole company' }, { value: 'departments', label: 'Selected departments' }, { value: 'users', label: 'Named employees' }]} title="Who can use this PO" /></Field>
          {form.allocMode === 'departments' ? <Field label="Departments" hint="Comma separated"><Input value={form.allocDepartments} onChangeText={set('allocDepartments')} /></Field> : null}
          {form.allocMode === 'users' ? (
            <Field label="Employees">
              <View className="border border-gray-200 rounded-lg p-2 gap-1">
                {employees.map((u) => {
                  const id = String(u._id || u.id);
                  const on = form.allocUserIds.includes(id);
                  const toggle = () => setForm((f) => ({ ...f, allocUserIds: on ? f.allocUserIds.filter((x) => x !== id) : [...f.allocUserIds, id] }));
                  return <Pressable key={id} onPress={toggle} className="flex-row items-center gap-2 py-1"><Checkbox checked={on} onChange={toggle} color="#D71920" /><Text className="text-sm text-gray-700">{u.name || u.email}</Text></Pressable>;
                })}
                {!employees.length ? <Text className="text-xs text-gray-500">No employees yet.</Text> : null}
              </View>
            </Field>
          ) : null}
        </View>
      </BottomSheet>

      <BottomSheet open={!!detail} onClose={() => setDetail(null)} title={detail?.poNumber || ''} subtitle={detail ? `${detail.title} · ${detail.plePoId}` : ''} fullScreen>
        {detail ? (
          <View className="gap-5">
            <View className="flex-row flex-wrap gap-2 items-center">
              <Text className="text-xs text-gray-500">Lifecycle</Text><StatusPill value={detail.lifecycleStatus} tone={LIFE_TONE[detail.lifecycleStatus]} />
              <Text className="text-xs text-gray-500">Usage</Text><StatusPill value={detail.usageStatus} tone={USAGE_TONE[detail.usageStatus]} />
            </View>
            <BalanceBar po={detail} />
            <View className="flex-row flex-wrap">
              <Dd k="Type" v={humanize(detail.poType)} /><Dd k="Usage policy" v={humanize(detail.usagePolicy)} />
              <Dd k="Department" v={detail.department || '—'} /><Dd k="Signatory" v={detail.signatoryId?.fullName || 'Not set'} />
              <Dd k="Issued" v={fmtDate(detail.issueDate)} /><Dd k="Expires" v={detail.expiryDate ? fmtDate(detail.expiryDate) : 'No expiry'} />
              <Dd k="Available to" v={`${humanize(detail.allocation?.mode)}${detail.allocation?.departments?.length ? `: ${detail.allocation.departments.join(', ')}` : ''}`} />
              <Dd k="Payment terms" v={detail.paymentTerms || '—'} />
            </View>
            <PoLineUsage rows={detail.lineUsage} />
            <View>
              <Text className="text-sm font-bold mb-2 text-gray-900">Linked orders</Text>
              {detail.linkedOrders?.length ? detail.linkedOrders.map((o) => (
                <View key={o.id} className="border border-gray-100 rounded-lg p-2 mb-1.5">
                  <View className="flex-row justify-between gap-2"><Text className="text-xs font-semibold flex-1" numberOfLines={1}>{o.orderId}</Text><Text className="text-xs font-semibold">{money(o.total)}</Text></View>
                  <Text className="text-xs text-gray-500">{o.buyerName || 'Buyer'} · {fmtDate(o.createdAt)} · Order: {humanize(o.status)}</Text>
                  <Text className="text-xs text-gray-500">Reserved {money(o.reservedAmount)} · Used {money(o.consumedAmount)}</Text>
                </View>
              )) : <Text className="text-xs text-gray-500">No order has used this PO yet.</Text>}
            </View>
            <View>
              <View className="flex-row items-center justify-between mb-2">
                <Text className="text-sm font-bold text-gray-900">Documents</Text>
                {!['revoked', 'closed'].includes(detail.storedLifecycleStatus) ? <Pressable onPress={uploadDoc} className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200"><Upload size={12} color="#374151" /><Text className="text-xs text-gray-700">Upload {detail.documents?.length ? 'new version' : 'PO document'}</Text></Pressable> : null}
              </View>
              {detail.documents?.length ? [...detail.documents].reverse().map((d) => (
                <View key={d.version} className="flex-row items-center justify-between py-1">
                  <Pressable onPress={() => openPrivateDocument(() => getCompanyPODocumentLink(detail.id, d.version))} className="flex-1"><Text className="text-xs text-[#D71920] underline" numberOfLines={1}>v{d.version} · {d.fileName || 'document'}</Text></Pressable>
                  <Text className="text-xs text-gray-400 ml-2">{fmtDate(d.uploadedAt)}</Text>
                </View>
              )) : <Text className="text-xs text-gray-500">No document uploaded yet. Required before activation.</Text>}
            </View>
            <View className="flex-row flex-wrap gap-2">
              {!['revoked', 'closed'].includes(detail.storedLifecycleStatus) ? <Pressable onPress={() => openEdit(detail)} className="px-4 py-2 rounded-lg border border-gray-200"><Text className="text-sm text-gray-700">Edit</Text></Pressable> : null}
              {['draft', 'pending_company_approval', 'awaiting_signature'].includes(detail.storedLifecycleStatus) ? (
                detail.submittedByEmployee ? (
                  <View className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-200 self-center"><Text className="text-xs text-amber-700">{detail.storedLifecycleStatus === 'draft' ? 'Employee draft: not submitted yet. It can be approved only after the employee submits it.' : 'Employee request: approve or reject it under PO Requests (Approvals tab).'}</Text></View>
                ) : (
                  <Pressable onPress={() => act(() => activateCompanyPO(detail.id), 'PO is now active')} className="px-4 py-2 rounded-lg bg-green-600"><Text className="text-sm text-white font-semibold">Activate</Text></Pressable>
                )
              ) : null}
              {detail.storedLifecycleStatus === 'active' ? (
                <Pressable onPress={() => Alert.alert('Close PO', 'Close this PO? It will no longer be selectable.', [{ text: 'Cancel', style: 'cancel' }, { text: 'Close PO', onPress: () => act(() => closeCompanyPO(detail.id, {}), 'PO closed') }])} className="px-4 py-2 rounded-lg border border-gray-200"><Text className="text-sm text-gray-700">Close</Text></Pressable>
              ) : null}
              {!['revoked', 'closed'].includes(detail.storedLifecycleStatus) ? <Pressable onPress={() => setRevokeOpen(true)} className="px-4 py-2 rounded-lg border border-red-200"><Text className="text-sm text-red-600">Revoke</Text></Pressable> : null}
            </View>
            <View>
              <Text className="text-sm font-bold mb-2 text-gray-900">History</Text>
              <View className="border-l border-gray-200 pl-3 gap-1.5">
                {[...(detail.history || [])].reverse().map((h, i) => (
                  <View key={i}><Text className="text-xs"><Text className="text-xs font-semibold">{humanize(h.action)}</Text><Text className="text-xs text-gray-400"> · {fmtDate(h.at, true)}</Text></Text>{h.note ? <Text className="text-xs text-gray-500">{h.note}</Text> : null}</View>
                ))}
              </View>
            </View>
          </View>
        ) : null}
      </BottomSheet>
      <ReasonSheet open={revokeOpen} title="Revoke PO" message="Revoke this PO? Enter a reason:" submitLabel="Revoke" danger onCancel={() => setRevokeOpen(false)}
        onSubmit={(reason) => { setRevokeOpen(false); if (reason) act(() => revokeCompanyPO(detail.id, { reason }), 'PO revoked'); }} />
    </B2BShell>
  );
}

export default CompanyPOs;
