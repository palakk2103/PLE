import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Select, pickDocument, filePart } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import api from '../../shared/utils/api';
import { openPrivateDocument } from '../../modules/B2BAdmin/utils/openPrivateDocument';
import { B2BShell } from './B2BShell';
import { money, fmtDate, humanize, StatusPill, PageTitle, Input } from './purchaseUi';
import { PoItemsEditor, cleanPoItems } from './poParts';

const E = '/b2b-user/employee';
const PO_TYPES = ['standard', 'blanket', 'contract', 'planned', 'service', 'emergency'];
const USAGE = [['single_use', 'Single use (one order)'], ['multi_use', 'Multi use'], ['blanket', 'Blanket / limit based']];
const ROLES = [['', 'No extra permission'], ['procurement_admin', 'Procurement Admin (approve company PO requests)'], ['department_admin', 'Department Admin (view own department POs)']];
const TONE = { active: 'green', draft: 'gray', expired: 'red', revoked: 'red', closed: 'gray', awaiting_signature: 'amber', pending_company_approval: 'amber' };
const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({ poNumber: '', title: '', poType: 'standard', usagePolicy: 'multi_use', department: '', issueDate: today(), expiryDate: '', originalValue: '', paymentTerms: '', scopeNotes: '', items: [] });
const formOf = (po) => ({ ...emptyForm(), ...po, items: po.items || [], issueDate: po.issueDate?.slice(0, 10) || '', expiryDate: po.expiryDate?.slice(0, 10) || '', scopeNotes: po.scopeNotes || '', paymentTerms: po.paymentTerms || '', originalValue: String(po.originalValue ?? '') });

const Card = ({ children }) => <View className="bg-white dark:bg-[#121212] border border-gray-200 dark:border-white/10 rounded-xl p-4 gap-2">{children}</View>;
const TONES = { dark: ['bg-gray-900', 'text-white'], green: ['bg-emerald-600', 'text-white'], red: ['bg-red-600', 'text-white'], plain: ['border border-gray-200 bg-white', 'text-gray-700'] };
const Button = ({ tone = 'dark', onPress, disabled, children }) => (
  <Pressable onPress={onPress} disabled={disabled} className={`px-3 py-2 rounded-lg ${TONES[tone][0]} ${disabled ? 'opacity-50' : ''}`}><Text className={`text-xs font-bold ${TONES[tone][1]}`}>{children}</Text></Pressable>
);
const Field = ({ label, children }) => <View><Text className="text-xs font-semibold text-gray-600 mb-1">{label}</Text>{children}</View>;
const Muted = ({ children }) => <Text className="text-sm text-gray-500">{children}</Text>;

function Summary({ po, children }) {
  return (
    <Card>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <Text className="font-bold text-gray-900 dark:text-white flex-1">{po.poNumber} · {po.title}</Text>
        <StatusPill value={po.lifecycleStatus} tone={TONE[po.lifecycleStatus]} />
      </View>
      <Text className="text-xs text-gray-500">
        {po.plePoId} · {humanize(po.poType)} · {humanize(po.usagePolicy)} · {money(po.originalValue)} · Issued {fmtDate(po.issueDate)} · {po.expiryDate ? `Expires ${fmtDate(po.expiryDate)}` : 'No expiry'}
        {po.department ? ` · ${po.department}` : ''}{po.submittedBy ? ` · Submitted by ${po.submittedBy}` : ''}
      </Text>
      {po.paymentTerms || po.scopeNotes ? <Text className="text-xs text-gray-500">{[po.paymentTerms && `Terms: ${po.paymentTerms}`, po.scopeNotes && `Scope: ${po.scopeNotes}`].filter(Boolean).join(' · ')}</Text> : null}
      {children}
    </Card>
  );
}

function MyRequests({ department }) {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api.get(`${E}/po-requests`).then((r) => setList(r.data || [])).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);
  const run = async (action, message) => {
    try { setBusy(true); await action(); if (message) toast.success(message); await load(); return true; } catch { return false; } finally { setBusy(false); }
  };
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const save = async () => {
    if (!form.poNumber.trim() || !form.title.trim() || !form.issueDate || !(Number(form.originalValue) > 0)) { toast.error('PO number, title, issue date and value are required.'); return; }
    const body = { ...form, originalValue: Number(form.originalValue), expiryDate: form.expiryDate || undefined, items: cleanPoItems(form.items) };
    const ok = await run(() => (form.id ? api.put(`${E}/po-requests/${form.id}`, body) : api.post(`${E}/po-requests`, body)), 'Saved. Upload the signed PO, then submit it for approval.');
    if (ok) setForm(null);
  };
  const upload = async (id) => {
    let file;
    try { file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']); } catch { toast.error('Could not open the file.'); return; }
    if (!file) return;
    const data = new FormData();
    data.append('file', filePart(file));
    run(() => api.post(`${E}/po-requests/${id}/document`, data), 'Document uploaded.');
  };

  return (
    <View className="gap-3">
      {!form ? <View className="self-start"><Button onPress={() => setForm(emptyForm())}>+ Submit a new PO</Button></View> : (
        <Card>
          <View className="gap-3">
            <Field label="PO number *"><Input value={form.poNumber} onChangeText={set('poNumber')} maxLength={80} /></Field>
            <Field label="PO title *"><Input value={form.title} onChangeText={set('title')} maxLength={200} /></Field>
            <Field label="PO type"><Select value={form.poType} onChange={set('poType')} options={PO_TYPES.map((t) => ({ value: t, label: humanize(t) }))} title="PO type" /></Field>
            <Field label="Usage"><Select value={form.usagePolicy} onChange={set('usagePolicy')} options={USAGE.map(([value, label]) => ({ value, label }))} title="Usage" /></Field>
            <Field label="Issue date *"><DateInput value={form.issueDate} onChange={set('issueDate')} max={today()} /></Field>
            <Field label="Expiry date"><DateInput value={form.expiryDate} onChange={set('expiryDate')} clearable /></Field>
            <Field label="PO value (₹) *"><Input value={form.originalValue} onChangeText={set('originalValue')} keyboardType="decimal-pad" /></Field>
            <Field label="Department">{department ? <Input value={department} editable={false} className="bg-gray-50" /> : <Input value={form.department} onChangeText={set('department')} maxLength={120} />}</Field>
            <Field label="Payment terms on the PO"><Input value={form.paymentTerms} onChangeText={set('paymentTerms')} maxLength={300} /></Field>
            <Field label="What the PO covers"><Input value={form.scopeNotes} onChangeText={set('scopeNotes')} maxLength={1000} /></Field>
            <PoItemsEditor items={form.items} onChange={set('items')} />
            <View className="flex-row gap-2"><Button onPress={save} disabled={busy}>Save</Button><Button tone="plain" onPress={() => setForm(null)}>Cancel</Button></View>
          </View>
        </Card>
      )}
      {list?.length === 0 && !form ? <Muted>You have not submitted any PO yet.</Muted> : null}
      {(list || []).map((po) => (
        <Summary key={po.id} po={po}>
          {po.rejectionReason ? <Text className="text-xs text-red-700 bg-red-50 rounded-lg px-2 py-1">Sent back: {po.rejectionReason}</Text> : null}
          <Text className="text-xs text-gray-500">{po.documents.length ? `Document: ${po.documents[po.documents.length - 1].fileName} (v${po.documents.length})` : 'No signed document yet (PDF, JPG or PNG).'}</Text>
          {po.lifecycleStatus === 'draft' ? (
            <View className="flex-row flex-wrap gap-2">
              <Button tone="plain" disabled={busy} onPress={() => upload(po.id)}>Upload signed PO</Button>
              <Button tone="plain" onPress={() => setForm(formOf(po))}>Edit</Button>
              <Button tone="green" disabled={busy || !po.documents.length} onPress={() => run(() => api.post(`${E}/po-requests/${po.id}/submit`), 'Submitted for approval.')}>Submit for approval</Button>
            </View>
          ) : null}
          {po.lifecycleStatus === 'active' ? <Text className="text-xs text-emerald-700">Approved. Balance {money(po.availableAmount)}. You can choose it at checkout.</Text> : null}
        </Summary>
      ))}
    </View>
  );
}

function ApprovalCard({ po, signatories, onDone }) {
  const [signatoryId, setSignatoryId] = useState('');
  const [allocationMode, setAllocationMode] = useState('users');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (decision) => {
    if (decision === 'reject' && reason.trim().length < 3) { toast.error('Enter the reason for rejecting.'); return; }
    try { setBusy(true); const res = await api.post(`${E}/po-approvals/${po.id}/decision`, { decision, reason, signatoryId: signatoryId || undefined, allocationMode }); toast.success(res.message || 'Saved.'); }
    catch { /* the API client shows the reason */ } finally { setBusy(false); onDone(); }
  };
  return (
    <Summary po={po}>
      {po.documents.map((d) => (
        <Pressable key={d.version} onPress={() => openPrivateDocument(() => api.get(`${E}/po-approvals/${po.id}/documents/${d.version}/link`))}><Text className="text-xs underline text-[#D71920]">Open signed PO v{d.version}: {d.fileName}</Text></Pressable>
      ))}
      {po.isMine ? <Text className="text-xs text-amber-700">You submitted this PO, so another approver has to decide it.</Text> : (
        <View className="gap-3">
          <Field label="Authorized signatory who signed it">
            <Select value={signatoryId} onChange={setSignatoryId} title="Signatory"
              options={[{ value: '', label: 'Not selected (waits for signature)' }, ...signatories.map((s) => ({ value: s.id, label: `${s.fullName}, ${s.designation}${s.approvalLimit == null ? '' : ` (up to ${money(s.approvalLimit)})`}` }))]} />
          </Field>
          <Field label="Who can use it">
            <Select value={allocationMode} onChange={setAllocationMode} title="Who can use it"
              options={[{ value: 'users', label: 'Only the submitter' }, ...(po.department ? [{ value: 'departments', label: `Everyone in ${po.department}` }] : []), { value: 'company', label: 'Whole company' }]} />
          </Field>
          <Field label="Reason (needed to reject)"><Input value={reason} onChangeText={setReason} maxLength={300} /></Field>
          <View className="flex-row gap-2"><Button tone="green" disabled={busy} onPress={() => decide('approve')}>Approve</Button><Button tone="red" disabled={busy} onPress={() => decide('reject')}>Reject</Button></View>
        </View>
      )}
    </Summary>
  );
}

function Approvals() {
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get(`${E}/po-approvals`).then((r) => setData(r.data)).catch(() => setData({ items: [], signatories: [] })), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return <Muted>Loading...</Muted>;
  if (!data.items.length) return <Muted>No PO is waiting for approval.</Muted>;
  return <View className="gap-3">{data.items.map((po) => <ApprovalCard key={po.id} po={po} signatories={data.signatories} onDone={load} />)}</View>;
}

function DepartmentPOs() {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`${E}/department-pos`).then((r) => setList(r.data || [])).catch(() => setList([])); }, []);
  if (!list) return <Muted>Loading...</Muted>;
  if (!list.length) return <Muted>No PO in your department yet.</Muted>;
  return <View className="gap-3">{list.map((po) => <Summary key={po.id} po={po}><Text className="text-xs text-gray-700">Used {money(po.consumedAmount)} · Reserved {money(po.reservedAmount)} · Available {money(po.availableAmount)}</Text></Summary>)}</View>;
}

function Permissions() {
  const [employees, setEmployees] = useState(null);
  const load = useCallback(() => api.get('/b2b-user/admin/employees').then((r) => setEmployees(Array.isArray(r.data) ? r.data : (r.data?.employees || []))).catch(() => setEmployees([])), []);
  useEffect(() => { load(); }, [load]);
  const change = async (id, procurementRole) => {
    try { await api.put(`/b2b-user/admin/employees/${id}/procurement-role`, { procurementRole }); toast.success('Permission saved.'); } catch { /* shown by the API client */ }
    load();
  };
  if (!employees) return <Muted>Loading...</Muted>;
  if (!employees.length) return <Muted>Add employees first.</Muted>;
  return (
    <Card>
      {employees.map((u, i) => (
        <View key={u._id || u.id} className={`gap-2 py-2 ${i ? 'border-t border-gray-100' : ''}`}>
          <View><Text className="text-sm font-semibold text-gray-800 dark:text-white">{u.name}</Text><Text className="text-xs text-gray-500">{u.email} · {u.department || 'No department'}</Text></View>
          <Select value={u.procurementRole || ''} onChange={(v) => change(u._id || u.id, v)} options={ROLES.map(([value, label]) => ({ value, label }))} title={`Permission for ${u.name}`} />
        </View>
      ))}
    </Card>
  );
}

/** Port of B2BAdmin/pages/PORequests.jsx */
export function PORequests() {
  const [access, setAccess] = useState(null);
  const [tab, setTab] = useState('mine');
  useEffect(() => { api.get(`${E}/po-access`).then((r) => setAccess(r.data)).catch(() => setAccess({})); }, []);
  const tabs = access ? [
    ['mine', 'My PO requests'], access.canApprove && ['approvals', 'Approvals'],
    access.canViewDepartment && ['department', `${access.department} POs`], access.isCompanyAdmin && ['permissions', 'Permissions'],
  ].filter(Boolean) : [];
  return (
    <B2BShell>
      <PageTitle title="PO Requests" sub="Submit a signed company PO for approval. It can be used at checkout once it is active." />
      {!access ? <Muted>Loading...</Muted> : (
        <>
          <View className="flex-row flex-wrap gap-2">
            {tabs.map(([key, label]) => (
              <Pressable key={key} onPress={() => setTab(key)} className={`px-3 py-1.5 rounded-lg border ${tab === key ? 'bg-gray-900 border-gray-900' : 'bg-white border-gray-200'}`}><Text className={`text-xs font-bold ${tab === key ? 'text-white' : 'text-gray-600'}`}>{label}</Text></Pressable>
            ))}
          </View>
          {tab === 'mine' ? <MyRequests department={access.department} /> : null}
          {tab === 'approvals' && access.canApprove ? <Approvals /> : null}
          {tab === 'department' && access.canViewDepartment ? <DepartmentPOs /> : null}
          {tab === 'permissions' && access.isCompanyAdmin ? <Permissions /> : null}
        </>
      )}
    </B2BShell>
  );
}

export default PORequests;
