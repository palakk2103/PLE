import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, Upload, CheckCircle, Slash, UserCheck } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Checkbox } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { ReasonSheet } from '../../kit/VendorDialogs';
import { Select, pickDocument, filePart } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import {
  getPOSignatories, createPOSignatory, updatePOSignatory, setPOSignatoryVerification, revokePOSignatory, uploadPOSignatoryEvidence, getPOSignatoryEvidenceLink,
} from '../../modules/B2BAdmin/services/b2bAdminService';
import { openPrivateDocument } from '../../modules/B2BAdmin/utils/openPrivateDocument';
import { B2BShell } from './B2BShell';
import { money, fmtDate, humanize, StatusPill, Card, Empty, PageTitle, Input } from './purchaseUi';

const errMsg = (e, f) => e?.response?.data?.message || e?.message || f;
const PO_TYPES = ['standard', 'blanket', 'contract', 'planned', 'service', 'emergency'];
const BASES = [['board_resolution', 'Board resolution'], ['delegation_of_authority', 'Delegation of authority'], ['power_of_attorney', 'Power of attorney'], ['other', 'Other company record']];
const METHODS = [['wet_ink_scan', 'Wet-ink signed scan'], ['e_signature', 'Provider e-signature'], ['digital_certificate', 'Certificate-backed digital signature']];
const STATUS_TONE = { verified: 'green', pending_verification: 'amber', unverified: 'gray', suspended: 'amber', revoked: 'red', expired: 'red' };
const csv = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const emptyForm = () => ({ fullName: '', designation: '', department: '', employeeRef: '', authorityBasis: 'board_resolution', approvalLimit: '', signatureMethod: 'wet_ink_scan', effectiveFrom: new Date().toISOString().slice(0, 10), effectiveTo: '', scopeDepartments: '', scopePoTypes: [] });
const Field = ({ label, hint, children }) => (
  <View><Text className="text-xs font-semibold text-gray-600 mb-1">{label}</Text>{children}{hint ? <Text className="text-[11px] text-gray-400 mt-1">{hint}</Text> : null}</View>
);
const Btn = ({ onPress, icon: Icon, label, tone = 'gray' }) => {
  const c = { gray: ['border-gray-200', 'text-gray-700', '#374151'], green: ['border-green-200', 'text-green-700', '#15803D'], amber: ['border-amber-200', 'text-amber-700', '#B45309'], red: ['border-red-200', 'text-red-700', '#B91C1C'] }[tone];
  return <Pressable onPress={onPress} className={`flex-row items-center gap-1 px-2 py-1 rounded-md border ${c[0]}`}>{Icon ? <Icon size={12} color={c[2]} /> : null}<Text className={`text-xs ${c[1]}`}>{label}</Text></Pressable>;
};

/** Port of B2BAdmin/pages/POSignatories.jsx: who may sign Purchase Orders for the company. */
export function POSignatories() {
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [busy, setBusy] = useState(false);
  const [prompt, setPrompt] = useState(null);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    setLoading(true);
    try { const res = await getPOSignatories(); setList(res?.data ?? []); } catch (e) { toast.error(errMsg(e, 'Failed to load signatories')); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const openEdit = (s) => {
    setForm({
      fullName: s.fullName, designation: s.designation, department: s.department || '', employeeRef: s.employeeRef || '', authorityBasis: s.authorityBasis,
      approvalLimit: s.approvalLimit ?? '', signatureMethod: s.signatureMethod, effectiveFrom: s.effectiveFrom?.slice(0, 10) || '', effectiveTo: s.effectiveTo?.slice(0, 10) || '',
      scopeDepartments: (s.scope?.departments || []).join(', '), scopePoTypes: s.scope?.poTypes || [],
    });
    setModal({ id: s.id });
  };
  const save = async () => {
    if (!form.fullName.trim() || !form.designation.trim() || !form.effectiveFrom) { toast.error('Name, designation and effective date are required.'); return; }
    setBusy(true);
    const payload = {
      fullName: form.fullName, designation: form.designation, department: form.department, employeeRef: form.employeeRef, authorityBasis: form.authorityBasis,
      signatureMethod: form.signatureMethod, approvalLimit: form.approvalLimit === '' ? null : Number(form.approvalLimit), effectiveFrom: form.effectiveFrom,
      effectiveTo: form.effectiveTo || null, scope: { departments: csv(form.scopeDepartments), poTypes: form.scopePoTypes },
    };
    try {
      if (modal.id) await updatePOSignatory(modal.id, payload); else await createPOSignatory(payload);
      toast.success(modal.id ? 'Signatory updated' : 'Signatory added');
      setModal(null); load();
    } catch (err) { toast.error(errMsg(err, 'Could not save signatory')); } finally { setBusy(false); }
  };
  const run = async (fn, ok) => { try { await fn(); toast.success(ok); load(); } catch (err) { toast.error(errMsg(err, 'Action failed')); } };
  const uploadEvidence = async (id) => {
    let file;
    try { file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']); } catch { toast.error('Could not open the file.'); return; }
    if (file) run(() => uploadPOSignatoryEvidence(id, filePart(file)), 'Evidence uploaded');
  };

  return (
    <B2BShell>
      <View className="gap-3">
        <PageTitle title="Authorized Signatories" sub="People who may sign Purchase Orders for your company, with their limit and scope. They do not need a login." />
        <Pressable onPress={() => { setForm(emptyForm()); setModal({}); }} className="self-start flex-row items-center gap-2 px-4 py-2 bg-[#D71920] rounded-lg"><Plus size={15} color="#FFFFFF" /><Text className="text-white text-sm font-semibold">Add signatory</Text></Pressable>
      </View>
      <Card>
        {loading ? <Empty>Loading…</Empty> : !list.length ? <Empty>No signatories yet. Add one before activating a PO.</Empty> : list.map((s, i) => (
          <View key={s.id} className={`p-4 gap-2 ${i ? 'border-t border-gray-100' : ''}`}>
            <View className="flex-row justify-between gap-2">
              <View className="flex-1"><Text className="font-semibold text-gray-900 dark:text-white">{s.fullName}</Text><Text className="text-xs text-gray-500">{s.designation}{s.department ? ` · ${s.department}` : ''}</Text></View>
              <StatusPill value={s.effectiveStatus} tone={STATUS_TONE[s.effectiveStatus]} />
            </View>
            <Text className="text-xs text-gray-600">{humanize(s.authorityBasis)} · <Text className="text-xs text-gray-400">{humanize(s.signatureMethod)}</Text></Text>
            <Text className="text-xs text-gray-700">Limit: {s.approvalLimit == null ? 'No limit set' : money(s.approvalLimit)} · Valid {fmtDate(s.effectiveFrom)} → {s.effectiveTo ? fmtDate(s.effectiveTo) : 'open'}</Text>
            <View className="flex-row items-center gap-1">
              <Text className="text-xs text-gray-500">Evidence:</Text>
              {s.evidenceDocument?.hasFile ? <Pressable onPress={() => openPrivateDocument(() => getPOSignatoryEvidenceLink(s.id))}><Text className="text-xs text-[#D71920] underline">{s.evidenceDocument.fileName || 'View'}</Text></Pressable> : <Text className="text-xs text-gray-400">None</Text>}
            </View>
            {s.verificationStatus !== 'revoked' ? (
              <View className="flex-row flex-wrap gap-1.5">
                <Btn onPress={() => openEdit(s)} label="Edit" />
                <Btn onPress={() => uploadEvidence(s.id)} icon={Upload} label="Evidence" />
                {s.verificationStatus !== 'verified' ? <Btn onPress={() => setPrompt({ type: 'verify', s })} icon={CheckCircle} label="Verify" tone="green" /> : null}
                {s.verificationStatus === 'verified' ? <Btn onPress={() => run(() => setPOSignatoryVerification(s.id, { status: 'suspended' }), 'Signatory suspended')} icon={UserCheck} label="Suspend" tone="amber" /> : null}
                <Btn onPress={() => setPrompt({ type: 'revoke', s })} icon={Slash} label="Revoke" tone="red" />
              </View>
            ) : null}
          </View>
        ))}
      </Card>

      <BottomSheet open={!!modal} onClose={() => setModal(null)} title={modal?.id ? 'Edit signatory' : 'Add signatory'}
        footer={(
          <View className="flex-row justify-end gap-2">
            <Pressable onPress={() => setModal(null)} className="px-4 py-2.5 rounded-lg border border-gray-200"><Text className="text-sm text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={save} disabled={busy} className={`px-4 py-2.5 rounded-lg bg-[#D71920] ${busy ? 'opacity-60' : ''}`}><Text className="text-sm text-white font-semibold">{busy ? 'Saving…' : 'Save'}</Text></Pressable>
          </View>
        )}
      >
        <View className="gap-4">
          <Field label="Full legal name *"><Input value={form.fullName} onChangeText={set('fullName')} /></Field>
          <Field label="Designation *"><Input value={form.designation} onChangeText={set('designation')} /></Field>
          <Field label="Department"><Input value={form.department} onChangeText={set('department')} /></Field>
          <Field label="Employee reference" hint="Internal ID only"><Input value={form.employeeRef} onChangeText={set('employeeRef')} /></Field>
          <Field label="Authority basis *"><Select value={form.authorityBasis} onChange={set('authorityBasis')} options={BASES.map(([value, label]) => ({ value, label }))} title="Authority basis" /></Field>
          <Field label="Signature method"><Select value={form.signatureMethod} onChange={set('signatureMethod')} options={METHODS.map(([value, label]) => ({ value, label }))} title="Signature method" /></Field>
          <Field label="Approval limit (₹)" hint="Leave empty for no limit"><Input value={String(form.approvalLimit)} onChangeText={set('approvalLimit')} keyboardType="number-pad" /></Field>
          <Field label="Scope: departments" hint="Comma separated. Empty = all"><Input value={form.scopeDepartments} onChangeText={set('scopeDepartments')} /></Field>
          <Field label="Effective from *"><DateInput value={form.effectiveFrom} onChange={set('effectiveFrom')} /></Field>
          <Field label="Effective to" hint="Empty = no end date"><DateInput value={form.effectiveTo} onChange={set('effectiveTo')} clearable /></Field>
          <Field label="Scope: PO types" hint="None selected = all types">
            <View className="flex-row flex-wrap gap-3">
              {PO_TYPES.map((t) => {
                const on = form.scopePoTypes.includes(t);
                const toggle = () => setForm((f) => ({ ...f, scopePoTypes: on ? f.scopePoTypes.filter((x) => x !== t) : [...f.scopePoTypes, t] }));
                return <Pressable key={t} onPress={toggle} className="flex-row items-center gap-1.5"><Checkbox checked={on} onChange={toggle} color="#D71920" /><Text className="text-sm text-gray-700">{humanize(t)}</Text></Pressable>;
              })}
            </View>
          </Field>
          <Text className="text-xs text-gray-500">Changing authority details on a verified signatory sends it back for re-verification. Upload the authority evidence, then tap Verify.</Text>
        </View>
      </BottomSheet>

      <ReasonSheet
        key={prompt ? `${prompt.type}-${prompt.s.id}` : 'none'}
        open={!!prompt}
        title={prompt?.type === 'verify' ? 'Mark as verified' : 'Revoke authority'}
        message={prompt?.type === 'verify'
          ? (prompt.s.signatureMethod === 'wet_ink_scan' ? 'Mark as verified? This records a document review (not cryptographic verification). Optional note:' : 'Mark as verified? Optional note:')
          : prompt ? `Revoke ${prompt.s.fullName}'s authority? Enter a reason:` : ''}
        submitLabel={prompt?.type === 'verify' ? 'Verify' : 'Revoke'}
        danger={prompt?.type === 'revoke'}
        onCancel={() => setPrompt(null)}
        onSubmit={(text) => {
          const p = prompt; setPrompt(null);
          if (p.type === 'verify') run(() => setPOSignatoryVerification(p.s.id, { status: 'verified', note: text || '' }), 'Marked as verified');
          else run(() => revokePOSignatory(p.s.id, { reason: text || '' }), 'Signatory revoked');
        }}
      />
    </B2BShell>
  );
}

export default POSignatories;
