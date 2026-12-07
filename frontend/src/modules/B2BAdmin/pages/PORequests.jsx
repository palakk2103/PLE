import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';
import { openPrivateDocument } from '../utils/openPrivateDocument';
import PoItemsEditor, { cleanPoItems } from '../components/purchases/PoItemsEditor';
import { money, fmtDate, humanize, StatusPill, inputCls } from '../components/purchases/purchaseUi';

const E = '/b2b-user/employee';
const PO_TYPES = ['standard', 'blanket', 'contract', 'planned', 'service', 'emergency'];
const USAGE = [['single_use', 'Single use (one order)'], ['multi_use', 'Multi use'], ['blanket', 'Blanket / limit based']];
const ROLES = [['', 'No extra permission'], ['procurement_admin', 'Procurement Admin (approve company PO requests)'], ['department_admin', 'Department Admin (view own department POs)']];
const TONE = { active: 'green', draft: 'gray', expired: 'red', revoked: 'red', closed: 'gray', awaiting_signature: 'amber', pending_company_approval: 'amber' };

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({ poNumber: '', title: '', poType: 'standard', usagePolicy: 'multi_use', department: '', issueDate: today(), expiryDate: '', originalValue: '', paymentTerms: '', scopeNotes: '', items: [] });
const formOf = (po) => ({ ...emptyForm(), ...po, items: po.items || [], issueDate: po.issueDate?.slice(0, 10) || '', expiryDate: po.expiryDate?.slice(0, 10) || '', scopeNotes: po.scopeNotes || '', paymentTerms: po.paymentTerms || '' });

const Card = ({ children, ...props }) => <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3" {...props}>{children}</div>;
const Button = ({ tone = 'dark', ...props }) => {
  const tones = { dark: 'bg-gray-900 text-white', green: 'bg-emerald-600 text-white', red: 'bg-red-600 text-white', plain: 'border border-gray-200 text-gray-700 bg-white' };
  return <button type="button" {...props} className={`px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50 ${tones[tone]}`} />;
};
const Field = ({ label, children }) => (
  <label className="block"><span className="block text-xs font-semibold text-gray-600 mb-1">{label}</span>{children}</label>
);

const Summary = ({ po, children }) => (
  <Card data-testid="po-request-card">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-bold text-gray-900">{po.poNumber} · {po.title}</p>
      <StatusPill value={po.lifecycleStatus} tone={TONE[po.lifecycleStatus]} />
    </div>
    <p className="text-xs text-gray-500">
      {po.plePoId} · {humanize(po.poType)} · {humanize(po.usagePolicy)} · {money(po.originalValue)} · Issued {fmtDate(po.issueDate)} · {po.expiryDate ? `Expires ${fmtDate(po.expiryDate)}` : 'No expiry'}
      {po.department ? ` · ${po.department}` : ''}{po.submittedBy ? ` · Submitted by ${po.submittedBy}` : ''}
    </p>
    {(po.paymentTerms || po.scopeNotes) && <p className="text-xs text-gray-500">{[po.paymentTerms && `Terms: ${po.paymentTerms}`, po.scopeNotes && `Scope: ${po.scopeNotes}`].filter(Boolean).join(' · ')}</p>}
    {children}
  </Card>
);

/* ── my requests ── */
const MyRequests = ({ department }) => {
  const [list, setList] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.get(`${E}/po-requests`).then((r) => setList(r.data || [])).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);

  const run = async (action, message) => {
    try {
      setBusy(true);
      await action();
      if (message) toast.success(message);
      await load();
      return true;
    } catch {
      return false; // The API client shows the server's reason.
    } finally {
      setBusy(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const body = { ...form, originalValue: Number(form.originalValue), expiryDate: form.expiryDate || undefined, items: cleanPoItems(form.items) };
    const ok = await run(() => (form.id ? api.put(`${E}/po-requests/${form.id}`, body) : api.post(`${E}/po-requests`, body)),
      'Saved. Upload the signed PO, then submit it for approval.');
    if (ok) setForm(null);
  };

  const upload = (id, file) => {
    const data = new FormData();
    data.append('file', file);
    return run(() => api.post(`${E}/po-requests/${id}/document`, data, { headers: { 'Content-Type': 'multipart/form-data' } }), 'Document uploaded.');
  };

  const input = (key, props = {}) => <input className={`${inputCls} w-full`} value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...props} />;

  return (
    <div className="space-y-3">
      {!form && <Button onClick={() => setForm(emptyForm())}>+ Submit a new PO</Button>}
      {form && (
        <Card>
          <form onSubmit={save} data-testid="po-request-form" className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="PO number *">{input('poNumber', { required: true, maxLength: 80, 'aria-label': 'PO number' })}</Field>
            <Field label="PO title *">{input('title', { required: true, maxLength: 200, 'aria-label': 'PO title' })}</Field>
            <Field label="PO type">
              <select className={`${inputCls} w-full`} value={form.poType} onChange={(e) => setForm({ ...form, poType: e.target.value })}>
                {PO_TYPES.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
              </select>
            </Field>
            <Field label="Usage">
              <select className={`${inputCls} w-full`} value={form.usagePolicy} onChange={(e) => setForm({ ...form, usagePolicy: e.target.value })}>
                {USAGE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="Issue date *">{input('issueDate', { type: 'date', required: true, max: today() })}</Field>
            <Field label="Expiry date">{input('expiryDate', { type: 'date' })}</Field>
            <Field label="PO value (₹) *">{input('originalValue', { type: 'number', required: true, min: '0.01', step: '0.01', 'aria-label': 'PO value' })}</Field>
            <Field label="Department">{department ? <input className={`${inputCls} w-full bg-gray-50`} value={department} readOnly /> : input('department', { maxLength: 120 })}</Field>
            <Field label="Payment terms on the PO">{input('paymentTerms', { maxLength: 300 })}</Field>
            <Field label="What the PO covers">{input('scopeNotes', { maxLength: 1000 })}</Field>
            <div className="sm:col-span-2"><PoItemsEditor items={form.items} onChange={(items) => setForm({ ...form, items })} /></div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" disabled={busy} className="px-3 py-2 rounded-lg text-xs font-bold bg-gray-900 text-white disabled:opacity-50">Save</button>
              <Button tone="plain" onClick={() => setForm(null)}>Cancel</Button>
            </div>
          </form>
        </Card>
      )}

      {list?.length === 0 && !form && <p className="text-sm text-gray-500">You have not submitted any PO yet.</p>}
      {list?.map((po) => (
        <Summary key={po.id} po={po}>
          {po.rejectionReason && <p className="text-xs text-red-700 bg-red-50 rounded-lg p-2">Sent back: {po.rejectionReason}</p>}
          <p className="text-xs text-gray-500">
            {po.documents.length ? `Document: ${po.documents.at(-1).fileName} (v${po.documents.length})` : 'No signed document yet (PDF, JPG or PNG).'}
          </p>
          {po.lifecycleStatus === 'draft' && (
            <div className="flex flex-wrap gap-2 items-center">
              <label className="px-3 py-2 rounded-lg text-xs font-bold border border-gray-200 cursor-pointer">
                Upload signed PO
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={busy}
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) upload(po.id, f); }} />
              </label>
              <Button tone="plain" onClick={() => setForm(formOf(po))}>Edit</Button>
              <Button tone="green" disabled={busy || !po.documents.length} onClick={() => run(() => api.post(`${E}/po-requests/${po.id}/submit`), 'Submitted for approval.')}>Submit for approval</Button>
            </div>
          )}
          {po.lifecycleStatus === 'active' && <p className="text-xs text-emerald-700">Approved. Balance {money(po.availableAmount)}. You can choose it at checkout.</p>}
        </Summary>
      ))}
    </div>
  );
};

/* ── approvals ── */
const ApprovalCard = ({ po, signatories, onDone }) => {
  const [signatoryId, setSignatoryId] = useState('');
  const [allocationMode, setAllocationMode] = useState('users');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const decide = async (decision) => {
    if (decision === 'reject' && reason.trim().length < 3) {
      toast.error('Enter the reason for rejecting.');
      return;
    }
    try {
      setBusy(true);
      const res = await api.post(`${E}/po-approvals/${po.id}/decision`, { decision, reason, signatoryId: signatoryId || undefined, allocationMode });
      toast.success(res.message || 'Saved.');
    } catch {
      // The API client shows the server's reason.
    } finally {
      setBusy(false);
      onDone();
    }
  };

  return (
    <Summary po={po}>
      <div className="text-xs space-y-1">
        {po.documents.map((d) => (
          <button type="button" key={d.version} className="block underline text-[#D71920]" onClick={() => openPrivateDocument(() => api.get(`${E}/po-approvals/${po.id}/documents/${d.version}/link`))}>
            Open signed PO v{d.version}: {d.fileName}
          </button>
        ))}
      </div>
      {po.isMine ? <p className="text-xs text-amber-700">You submitted this PO, so another approver has to decide it.</p> : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="Authorized signatory who signed it">
              <select aria-label="Signatory" className={`${inputCls} w-full`} value={signatoryId} onChange={(e) => setSignatoryId(e.target.value)}>
                <option value="">Not selected (waits for signature)</option>
                {signatories.map((s) => <option key={s.id} value={s.id}>{s.fullName}, {s.designation}{s.approvalLimit == null ? '' : ` (up to ${money(s.approvalLimit)})`}</option>)}
              </select>
            </Field>
            <Field label="Who can use it">
              <select aria-label="Who can use it" className={`${inputCls} w-full`} value={allocationMode} onChange={(e) => setAllocationMode(e.target.value)}>
                <option value="users">Only the submitter</option>
                {po.department && <option value="departments">Everyone in {po.department}</option>}
                <option value="company">Whole company</option>
              </select>
            </Field>
          </div>
          <Field label="Reason (needed to reject)"><input aria-label="Reason" className={`${inputCls} w-full`} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex gap-2">
            <Button tone="green" disabled={busy} onClick={() => decide('approve')}>Approve</Button>
            <Button tone="red" disabled={busy} onClick={() => decide('reject')}>Reject</Button>
          </div>
        </>
      )}
    </Summary>
  );
};

const Approvals = () => {
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get(`${E}/po-approvals`).then((r) => setData(r.data)).catch(() => setData({ items: [], signatories: [] })), []);
  useEffect(() => { load(); }, [load]);
  if (!data) return <p className="text-sm text-gray-500">Loading...</p>;
  if (!data.items.length) return <p className="text-sm text-gray-500">No PO is waiting for approval.</p>;
  return <div className="space-y-3">{data.items.map((po) => <ApprovalCard key={po.id} po={po} signatories={data.signatories} onDone={load} />)}</div>;
};

/* ── department view ── */
const DepartmentPOs = () => {
  const [list, setList] = useState(null);
  useEffect(() => { api.get(`${E}/department-pos`).then((r) => setList(r.data || [])).catch(() => setList([])); }, []);
  if (!list) return <p className="text-sm text-gray-500">Loading...</p>;
  if (!list.length) return <p className="text-sm text-gray-500">No PO in your department yet.</p>;
  return (
    <div className="space-y-3">
      {list.map((po) => (
        <Summary key={po.id} po={po}>
          <p className="text-xs text-gray-700">Used {money(po.consumedAmount)} · Reserved {money(po.reservedAmount)} · Available {money(po.availableAmount)}</p>
        </Summary>
      ))}
    </div>
  );
};

/* ── permissions (company admin) ── */
const Permissions = () => {
  const [employees, setEmployees] = useState(null);
  const load = useCallback(() => api.get('/b2b-user/admin/employees')
    .then((r) => setEmployees(Array.isArray(r.data) ? r.data : (r.data?.employees || [])))
    .catch(() => setEmployees([])), []);
  useEffect(() => { load(); }, [load]);

  const change = async (id, procurementRole) => {
    try {
      await api.put(`/b2b-user/admin/employees/${id}/procurement-role`, { procurementRole });
      toast.success('Permission saved.');
    } catch {
      // The API client shows the server's reason.
    }
    load();
  };

  if (!employees) return <p className="text-sm text-gray-500">Loading...</p>;
  if (!employees.length) return <p className="text-sm text-gray-500">Add employees first.</p>;
  return (
    <Card>
      {employees.map((u) => (
        <div key={u._id || u.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 last:border-0 pb-2 last:pb-0">
          <div>
            <p className="text-sm font-semibold text-gray-800">{u.name}</p>
            <p className="text-xs text-gray-500">{u.email} · {u.department || 'No department'}</p>
          </div>
          <select aria-label={`Permission for ${u.name}`} className={inputCls} value={u.procurementRole || ''} onChange={(e) => change(u._id || u.id, e.target.value)}>
            {ROLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
      ))}
    </Card>
  );
};

const PORequests = () => {
  const [access, setAccess] = useState(null);
  const [tab, setTab] = useState('mine');
  useEffect(() => { api.get(`${E}/po-access`).then((r) => setAccess(r.data)).catch(() => setAccess({})); }, []);
  if (!access) return <p className="text-sm text-gray-500 p-6">Loading...</p>;

  const tabs = [
    ['mine', 'My PO requests'],
    access.canApprove && ['approvals', 'Approvals'],
    access.canViewDepartment && ['department', `${access.department} POs`],
    access.isCompanyAdmin && ['permissions', 'Permissions'],
  ].filter(Boolean);

  return (
    <div className="space-y-4 max-w-[1000px] mx-auto pb-12">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">PO Requests</h1>
        <p className="text-sm text-gray-500">Submit a signed company PO for approval. It can be used at checkout once it is active.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {tabs.map(([key, label]) => (
          <button key={key} type="button" onClick={() => setTab(key)}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${tab === key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200'}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'mine' && <MyRequests department={access.department} />}
      {tab === 'approvals' && access.canApprove && <Approvals />}
      {tab === 'department' && access.canViewDepartment && <DepartmentPOs />}
      {tab === 'permissions' && access.isCompanyAdmin && <Permissions />}
    </div>
  );
};

export default PORequests;
