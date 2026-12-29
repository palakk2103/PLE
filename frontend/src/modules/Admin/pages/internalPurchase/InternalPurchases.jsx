import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  FiArrowLeft, FiCheckCircle, FiFileText, FiPlus, FiPrinter, FiRefreshCw, FiSearch, FiSend,
  FiShield, FiTrash2, FiUpload, FiXCircle, FiLock, FiArchive,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';

/**
 * Internal Purchase Requests → Internal POs (Procurement Requirements §13). Admin panel only.
 * Flow: request → admin review → authorised signatory approves the final details and generates the PO
 * → PO issued to the supplier → closed. The backend enforces every rule (no self-approval, reviewer ≠
 * signatory, signing limits, who can see what); these screens show what it allows.
 */
const API = '/admin/internal-purchases';
const BASE = '/ple-ops-desk/internal-purchases';
const GST_RATES = [0, 5, 12, 18, 28];
const STATUS_STYLE = {
  'Pending Admin Review': 'bg-yellow-100 text-yellow-800',
  'Pending Signatory': 'bg-orange-100 text-orange-800',
  'PO Generated': 'bg-blue-100 text-blue-800',
  'Issued to Supplier': 'bg-indigo-100 text-indigo-800',
  Closed: 'bg-green-100 text-green-800',
  Rejected: 'bg-red-100 text-red-800',
  Cancelled: 'bg-gray-200 text-gray-700',
};
const STATUSES = Object.keys(STATUS_STYLE);
const ACTION_LABEL = {
  SUBMITTED: 'Submitted', ADMIN_APPROVED: 'Approved by admin', ADMIN_REJECTED: 'Rejected by admin',
  PO_GENERATED: 'Approved by signatory, PO generated', SIGNATORY_REJECTED: 'Rejected by signatory',
  ISSUED_TO_SUPPLIER: 'Issued to supplier', CLOSED: 'Closed', CANCELLED: 'Cancelled', PO_CANCELLED: 'PO cancelled before issue',
};

const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '-');
const card = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#AE020B]';
const label = 'block text-xs font-bold text-gray-600 mb-1';
const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7B0A0A] text-white text-sm font-bold hover:bg-[#AE020B] disabled:opacity-50 disabled:cursor-not-allowed';
const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-bold hover:bg-gray-50 disabled:opacity-50';
const btnDanger = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-red-300 bg-white text-red-700 text-sm font-bold hover:bg-red-50 disabled:opacity-50';

const Status = ({ status }) => (
  <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${STATUS_STYLE[status] || 'bg-gray-100 text-gray-700'}`}>{status}</span>
);

const lineTotals = (it) => {
  const q = Number(it.quantity) || 0;
  const p = Number(it.unitPrice) || 0;
  const g = Number(it.gstRate) || 0;
  const subtotal = q * p;
  const tax = (subtotal * g) / 100;
  return { subtotal, tax, total: subtotal + tax };
};
const sumTotals = (items) => items.reduce((a, it) => {
  const t = lineTotals(it);
  return { subtotal: a.subtotal + t.subtotal, tax: a.tax + t.tax, total: a.total + t.total };
}, { subtotal: 0, tax: 0, total: 0 });

const useMe = () => {
  const [me, setMe] = useState(null);
  useEffect(() => {
    api.get(`${API}/me`).then((r) => setMe(r.data)).catch(() => setMe({}));
  }, []);
  return me;
};

/* ───────────────────────────── LIST ───────────────────────────── */

export const InternalPurchases = () => {
  const navigate = useNavigate();
  const me = useMe();
  const [tab, setTab] = useState('mine');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);

  const tabs = useMemo(() => {
    const t = [{ key: 'mine', label: 'My requests' }];
    if (me?.isAdmin) t.push({ key: 'review', label: 'Admin review' });
    if (me?.signatory?.enabled) t.push({ key: 'sign', label: 'To sign' });
    if (me?.isAdmin || me?.signatory?.enabled) t.push({ key: 'all', label: 'All requests' });
    if (me?.isSuperAdmin) t.push({ key: 'signatories', label: 'Signatories' });
    return t;
  }, [me]);

  const load = useCallback(async () => {
    if (tab === 'signatories') return;
    setLoading(true);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (tab !== 'all') params.set('view', tab);
      if (status) params.set('status', status);
      if (search) params.set('q', search);
      const res = await api.get(`${API}?${params}`);
      setState(res.data || { items: [] });
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [tab, status, search, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-5" data-testid="internal-purchases">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Internal Purchases</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-2xl">
            Purchases made by PLE itself. A request is reviewed by an admin, then an authorised signatory approves the final details and generates the official PO, which is issued to the supplier.
          </p>
          {me?.signatory?.enabled && (
            <p className="text-xs font-bold text-green-700 mt-2 inline-flex items-center gap-1" data-testid="my-signatory-badge">
              <FiShield /> You are an authorised signatory{me.signatory.approvalLimit != null ? ` up to ${inr(me.signatory.approvalLimit)}` : ' (no limit)'}
            </p>
          )}
        </div>
        <button className={btnPrimary} onClick={() => navigate(`${BASE}/new`)} data-testid="new-ipr"><FiPlus /> New purchase request</button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-gray-200">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => { setTab(t.key); setPage(1); }}
            data-testid={`tab-${t.key}`}
            className={`px-4 py-2 text-sm font-bold border-b-2 -mb-px ${tab === t.key ? 'border-[#7B0A0A] text-[#7B0A0A]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'signatories' ? <SignatoryManager /> : (
        <>
          <div className="flex flex-wrap gap-2">
            <form className="relative flex-1 min-w-[220px]" onSubmit={(e) => { e.preventDefault(); setPage(1); setSearch(q.trim()); }}>
              <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input className={`${input} pl-9`} placeholder="Search request no., PO no., supplier, requester, item" value={q} onChange={(e) => setQ(e.target.value)} />
            </form>
            <select className={`${input} w-auto`} value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label="Status">
              <option value="">All statuses</option>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button className={btnGhost} onClick={load} aria-label="Refresh"><FiRefreshCw /></button>
          </div>

          <div className={`${card} overflow-x-auto`}>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-left text-xs font-bold text-gray-500 uppercase">
                <tr>
                  <th className="px-4 py-3">Request</th>
                  <th className="px-4 py-3">Requested by</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3">PO</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {loading && <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">Loading…</td></tr>}
                {!loading && !state.items?.length && (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-gray-400">
                    {tab === 'review' ? 'Nothing waiting for admin review.' : tab === 'sign' ? 'Nothing waiting for your signature.' : 'No purchase requests yet.'}
                  </td></tr>
                )}
                {!loading && state.items?.map((r) => (
                  <tr key={r._id} className="border-t border-gray-100 hover:bg-gray-50 cursor-pointer" onClick={() => navigate(`${BASE}/${r._id}`)} data-testid="ipr-row">
                    <td className="px-4 py-3">
                      <div className="font-bold text-gray-900">{r.requestNumber}</div>
                      <div className="text-xs text-gray-500">{day(r.createdAt)} · {r.origin === 'ADMIN' ? 'Admin request' : 'Employee request'}</div>
                    </td>
                    <td className="px-4 py-3">{r.requester?.name}<div className="text-xs text-gray-500">{r.requester?.department || ''}</div></td>
                    <td className="px-4 py-3">{r.supplier?.name}</td>
                    <td className="px-4 py-3 text-right font-bold">{inr(r.po?.total ?? r.estimate?.total)}</td>
                    <td className="px-4 py-3 font-mono text-xs">{r.po?.poNumber || '-'}</td>
                    <td className="px-4 py-3"><Status status={r.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {state.pages > 1 && (
            <div className="flex justify-end gap-2">
              <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
              <span className="self-center text-sm text-gray-500">Page {page} of {state.pages}</span>
              <button className={btnGhost} disabled={page >= state.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ─────────────────────────── SIGNATORIES ─────────────────────────── */

const SignatoryManager = () => {
  const [rows, setRows] = useState(null);
  const [edit, setEdit] = useState({});
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    try {
      const r = await api.get(`${API}/signatories`);
      setRows(r.data || []);
      setEdit(Object.fromEntries((r.data || []).map((a) => [a._id, { enabled: !!a.internalPoSignatory?.enabled, limit: a.internalPoSignatory?.approvalLimit ?? '' }])));
    } catch (e) {
      toast.error(errMsg(e));
      setRows([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);
  const save = async (id) => {
    setBusy(id);
    try {
      const e = edit[id];
      await api.put(`${API}/signatories/${id}`, { enabled: e.enabled, approvalLimit: e.limit === '' ? null : Number(e.limit) });
      toast.success(e.enabled ? 'Signatory authority saved' : 'Signatory authority revoked');
      load();
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy('');
    }
  };
  if (!rows) return <div className="text-gray-400 py-10 text-center">Loading…</div>;
  return (
    <div className={`${card} overflow-x-auto`} data-testid="signatory-manager">
      <div className="px-4 py-3 text-sm text-gray-600 border-b border-gray-100">
        Only an authorised signatory can approve the final details of an Internal PO and generate it. Leave the limit blank for no limit. A signatory never signs their own request or one they reviewed as admin.
      </div>
      <table className="w-full text-sm">
        <thead className="bg-gray-50 text-left text-xs font-bold text-gray-500 uppercase">
          <tr><th className="px-4 py-3">Person</th><th className="px-4 py-3">Role</th><th className="px-4 py-3">Signatory</th><th className="px-4 py-3">Approval limit (₹)</th><th className="px-4 py-3" /></tr>
        </thead>
        <tbody>
          {rows.map((a) => {
            const e = edit[a._id] || {};
            const changed = e.enabled !== !!a.internalPoSignatory?.enabled || String(e.limit ?? '') !== String(a.internalPoSignatory?.approvalLimit ?? '');
            return (
              <tr key={a._id} className="border-t border-gray-100" data-testid="signatory-row">
                <td className="px-4 py-3"><div className="font-bold">{a.name}</div><div className="text-xs text-gray-500">{a.designation || ''}{a.identityId ? ` · ${a.identityId}` : ''}</div></td>
                <td className="px-4 py-3 capitalize">{String(a.role).replace('_', ' ')}</td>
                <td className="px-4 py-3">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={!!e.enabled} onChange={(ev) => setEdit((s) => ({ ...s, [a._id]: { ...e, enabled: ev.target.checked } }))} aria-label={`Signatory: ${a.name}`} />
                    {e.enabled ? 'Authorised' : 'No'}
                  </label>
                </td>
                <td className="px-4 py-3">
                  <input className={`${input} w-40`} type="number" min="1" placeholder="No limit" disabled={!e.enabled} value={e.limit ?? ''} onChange={(ev) => setEdit((s) => ({ ...s, [a._id]: { ...e, limit: ev.target.value } }))} aria-label={`Limit: ${a.name}`} />
                </td>
                <td className="px-4 py-3 text-right">
                  <button className={btnPrimary} disabled={!changed || busy === a._id} onClick={() => save(a._id)}>Save</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};

/* ───────────────────────────── CREATE ───────────────────────────── */

const emptyItem = () => ({ description: '', quantity: 1, unit: 'units', unitPrice: '', gstRate: 18 });

const ItemsEditor = ({ items, setItems, testid = 'item' }) => {
  const set = (i, patch) => setItems((arr) => arr.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const totals = sumTotals(items);
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs font-bold text-gray-500">
            <tr><th className="py-2 pr-2">Product / service</th><th className="py-2 pr-2 w-24">Qty</th><th className="py-2 pr-2 w-24">Unit</th><th className="py-2 pr-2 w-32">Unit price (₹)</th><th className="py-2 pr-2 w-24">GST</th><th className="py-2 pr-2 w-32 text-right">Total</th><th className="w-8" /></tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} data-testid={`${testid}-row`}>
                <td className="py-1 pr-2"><input className={input} value={it.description} onChange={(e) => set(i, { description: e.target.value })} placeholder="e.g. Laptop, i5, 16 GB" aria-label={`Item ${i + 1} description`} /></td>
                <td className="py-1 pr-2"><input className={input} type="number" min="0" step="any" value={it.quantity} onChange={(e) => set(i, { quantity: e.target.value })} aria-label={`Item ${i + 1} quantity`} /></td>
                <td className="py-1 pr-2"><input className={input} value={it.unit} onChange={(e) => set(i, { unit: e.target.value })} aria-label={`Item ${i + 1} unit`} /></td>
                <td className="py-1 pr-2"><input className={input} type="number" min="0" step="any" value={it.unitPrice} onChange={(e) => set(i, { unitPrice: e.target.value })} aria-label={`Item ${i + 1} unit price`} /></td>
                <td className="py-1 pr-2">
                  <select className={input} value={it.gstRate} onChange={(e) => set(i, { gstRate: Number(e.target.value) })} aria-label={`Item ${i + 1} GST`}>
                    {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                  </select>
                </td>
                <td className="py-1 pr-2 text-right font-bold">{inr(lineTotals(it).total)}</td>
                <td className="py-1">
                  {items.length > 1 && <button type="button" className="p-2 text-gray-400 hover:text-red-600" onClick={() => setItems((arr) => arr.filter((_, j) => j !== i))} aria-label={`Remove item ${i + 1}`}><FiTrash2 /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={btnGhost} onClick={() => setItems((arr) => [...arr, emptyItem()])}><FiPlus /> Add item</button>
        <div className="text-sm text-right">
          <span className="text-gray-500">Subtotal {inr(totals.subtotal)} · GST {inr(totals.tax)} · </span>
          <span className="font-black text-gray-900" data-testid={`${testid}-total`}>Total {inr(totals.total)}</span>
        </div>
      </div>
    </div>
  );
};

export const InternalPurchaseNew = () => {
  const navigate = useNavigate();
  const [submissionKey] = useState(() => `ipr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const [items, setItems] = useState([emptyItem()]);
  const [supplierMode, setSupplierMode] = useState('external');
  const [vendorQ, setVendorQ] = useState('');
  const [vendors, setVendors] = useState([]);
  const [vendor, setVendor] = useState(null);
  const [supplier, setSupplier] = useState({ name: '', contactPerson: '', email: '', phone: '', address: '', gstin: '' });
  const [f, setF] = useState({ justification: '', department: '', costCentre: '', requiredBy: '', paymentTerms: '', deliveryTerms: '' });
  const [attachments, setAttachments] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (supplierMode !== 'vendor') return undefined;
    const t = setTimeout(() => {
      api.get(`${API}/suppliers?q=${encodeURIComponent(vendorQ)}`).then((r) => setVendors(r.data || [])).catch(() => setVendors([]));
    }, 250);
    return () => clearTimeout(t);
  }, [vendorQ, supplierMode]);

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.post(`${API}/attachments`, fd, { headers: { 'Content-Type': 'multipart/form-data' } });
      setAttachments((a) => [...a, r.data]);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        ...f,
        requiredBy: f.requiredBy || undefined,
        items: items.map((it) => ({ ...it, quantity: Number(it.quantity), unitPrice: Number(it.unitPrice) })),
        supplier: supplierMode === 'vendor' ? { vendorId: vendor?._id } : supplier,
        attachments,
        submissionKey,
      };
      if (supplierMode === 'vendor' && !vendor) throw new Error('Choose the PLE vendor to buy from.');
      const r = await api.post(API, body);
      toast.success(`Request ${r.data.requestNumber} submitted for admin review`);
      navigate(`${BASE}/${r.data._id}`, { replace: true });
    } catch (err) {
      toast.error(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const setS = (k) => (e) => setSupplier((s) => ({ ...s, [k]: e.target.value }));
  const setFF = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.value }));

  return (
    <form className="space-y-5 max-w-5xl" onSubmit={submit} data-testid="ipr-form">
      <div className="flex items-center gap-3">
        <Link to={BASE} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Back"><FiArrowLeft /></Link>
        <div>
          <h1 className="text-2xl font-black text-gray-900">New purchase request</h1>
          <p className="text-sm text-gray-500">An admin reviews it, then an authorised signatory approves the final details and generates the PO.</p>
        </div>
      </div>

      <section className={`${card} p-5 space-y-3`}>
        <h2 className="font-black text-gray-900">Products or services</h2>
        <ItemsEditor items={items} setItems={setItems} />
      </section>

      <section className={`${card} p-5 space-y-3`}>
        <h2 className="font-black text-gray-900">Supplier</h2>
        <div className="flex gap-4 text-sm">
          <label className="inline-flex items-center gap-2"><input type="radio" checked={supplierMode === 'external'} onChange={() => setSupplierMode('external')} /> External supplier</label>
          <label className="inline-flex items-center gap-2"><input type="radio" checked={supplierMode === 'vendor'} onChange={() => setSupplierMode('vendor')} /> PLE vendor</label>
        </div>
        {supplierMode === 'vendor' ? (
          <div className="space-y-2">
            <input className={input} placeholder="Search approved vendors" value={vendorQ} onChange={(e) => setVendorQ(e.target.value)} aria-label="Search vendors" />
            <div className="flex flex-wrap gap-2">
              {vendors.map((v) => (
                <button type="button" key={v._id} onClick={() => setVendor(v)} className={`px-3 py-2 rounded-xl border text-sm text-left ${vendor?._id === v._id ? 'border-[#7B0A0A] bg-red-50' : 'border-gray-200'}`}>
                  <div className="font-bold">{v.storeName}</div><div className="text-xs text-gray-500">{v.email}</div>
                </button>
              ))}
              {!vendors.length && <span className="text-sm text-gray-400">No approved vendors match.</span>}
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 gap-3">
            <div><label className={label}>Supplier name *</label><input className={input} value={supplier.name} onChange={setS('name')} aria-label="Supplier name" /></div>
            <div><label className={label}>Contact person</label><input className={input} value={supplier.contactPerson} onChange={setS('contactPerson')} /></div>
            <div><label className={label}>Email (the PO is sent here)</label><input className={input} type="email" value={supplier.email} onChange={setS('email')} aria-label="Supplier email" /></div>
            <div><label className={label}>Phone</label><input className={input} value={supplier.phone} onChange={setS('phone')} /></div>
            <div><label className={label}>GSTIN</label><input className={input} value={supplier.gstin} onChange={setS('gstin')} /></div>
            <div><label className={label}>Address</label><input className={input} value={supplier.address} onChange={setS('address')} /></div>
          </div>
        )}
      </section>

      <section className={`${card} p-5 space-y-3`}>
        <h2 className="font-black text-gray-900">Details</h2>
        <div><label className={label}>Business justification *</label><textarea className={input} rows={3} value={f.justification} onChange={setFF('justification')} placeholder="Why is this purchase needed?" aria-label="Business justification" /></div>
        <div className="grid sm:grid-cols-3 gap-3">
          <div><label className={label}>Department</label><input className={input} value={f.department} onChange={setFF('department')} placeholder="Defaults to yours" /></div>
          <div><label className={label}>Cost centre</label><input className={input} value={f.costCentre} onChange={setFF('costCentre')} /></div>
          <div><label className={label}>Required by</label><input className={input} type="date" value={f.requiredBy} onChange={setFF('requiredBy')} aria-label="Required by" /></div>
          <div className="sm:col-span-3 grid sm:grid-cols-2 gap-3">
            <div><label className={label}>Proposed payment terms</label><input className={input} value={f.paymentTerms} onChange={setFF('paymentTerms')} placeholder="e.g. 30 days after delivery" /></div>
            <div><label className={label}>Proposed delivery terms</label><input className={input} value={f.deliveryTerms} onChange={setFF('deliveryTerms')} /></div>
          </div>
        </div>
        <div>
          <label className={label}>Supporting documents (quotation, specification)</label>
          <div className="flex flex-wrap items-center gap-2">
            {attachments.map((a, i) => (
              <span key={a.url} className="inline-flex items-center gap-2 px-3 py-1.5 bg-gray-100 rounded-lg text-xs">
                <FiFileText /> {a.name || `Document ${i + 1}`}
                <button type="button" onClick={() => setAttachments((x) => x.filter((_, j) => j !== i))} aria-label="Remove document"><FiXCircle /></button>
              </span>
            ))}
            <label className={`${btnGhost} cursor-pointer`}>
              <FiUpload /> {uploading ? 'Uploading…' : 'Attach'}
              <input type="file" className="hidden" accept=".pdf,image/*" disabled={uploading} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </div>
      </section>

      <div className="flex justify-end gap-2">
        <Link to={BASE} className={btnGhost}>Cancel</Link>
        <button className={btnPrimary} disabled={busy || uploading} data-testid="submit-ipr"><FiSend /> Submit for review</button>
      </div>
    </form>
  );
};

/* ───────────────────────────── DETAIL ───────────────────────────── */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const printPo = (r) => {
  const po = r.po;
  const rows = po.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.description)}</td><td class="r">${esc(i.quantity)} ${esc(i.unit)}</td><td class="r">${esc(inr(i.unitPrice))}</td><td class="r">${esc(inr(i.subtotal))}</td><td class="r">${esc(i.gstRate)}%</td><td class="r">${esc(inr(i.tax))}</td><td class="r">${esc(inr(i.total))}</td></tr>`).join('');
  const s = r.supplier;
  const sig = po.signatory || {};
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(po.poNumber)}</title><style>
body{font-family:Arial,sans-serif;color:#111;margin:32px;font-size:13px}h1{margin:0;font-size:22px;color:#7B0A0A}
.top{display:flex;justify-content:space-between;border-bottom:2px solid #7B0A0A;padding-bottom:12px;margin-bottom:16px}
.grid{display:flex;gap:24px;margin-bottom:16px}.grid>div{flex:1;border:1px solid #ddd;border-radius:6px;padding:10px}
h3{margin:0 0 6px;font-size:12px;text-transform:uppercase;color:#666}table{width:100%;border-collapse:collapse;margin-bottom:12px}
th,td{border:1px solid #ccc;padding:6px;text-align:left}th{background:#f4f4f4}.r{text-align:right}.tot td{font-weight:bold}
.sign{margin-top:40px;display:flex;justify-content:flex-end}.sign div{text-align:center;border-top:1px solid #333;padding-top:6px;min-width:240px}
.muted{color:#666;font-size:11px}</style></head><body>
<div class="top"><div><h1>PURCHASE ORDER</h1><div class="muted">Internal PO · PLE</div></div>
<div style="text-align:right"><div><b>PO No:</b> ${esc(po.poNumber)}</div><div><b>Date:</b> ${esc(day(po.issueDate))}</div><div><b>Request:</b> ${esc(r.requestNumber)}</div></div></div>
<div class="grid"><div><h3>Supplier</h3>${[`<b>${esc(s.name)}</b>`, s.contactPerson && esc(s.contactPerson), s.address && esc(s.address), [s.email, s.phone].filter(Boolean).map(esc).join(' · '), s.gstin && `GSTIN: ${esc(s.gstin)}`].filter(Boolean).join('<br>')}</div>
<div><h3>Requested by</h3>${esc(r.requester?.name)}${r.requester?.employeeId ? ` (${esc(r.requester.employeeId)})` : ''}<br>${esc(r.department || r.requester?.department || '')}${r.costCentre ? `<br>Cost centre: ${esc(r.costCentre)}` : ''}${po.deliveryAddress ? `<br><b>Deliver to:</b> ${esc(po.deliveryAddress)}` : ''}</div></div>
<table><thead><tr><th>#</th><th>Item</th><th class="r">Qty</th><th class="r">Unit price</th><th class="r">Amount</th><th class="r">GST</th><th class="r">Tax</th><th class="r">Total</th></tr></thead>
<tbody>${rows}<tr class="tot"><td colspan="4" class="r">Total</td><td class="r">${esc(inr(po.subtotal))}</td><td></td><td class="r">${esc(inr(po.tax))}</td><td class="r">${esc(inr(po.total))}</td></tr></tbody></table>
<p><b>Payment terms:</b> ${esc(po.paymentTerms)}<br><b>Delivery terms:</b> ${esc(po.deliveryTerms)}</p>
<div class="sign"><div><b>${esc(sig.name)}</b><br>${esc(sig.designation || 'Authorised Signatory')}<br><span class="muted">Authorised signatory · approved ${esc(dt(r.approvals?.find((a) => a.stage === 'SIGNATORY' && a.decision === 'APPROVED')?.at))}</span></div></div>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) { toast.error('Allow pop-ups to print the PO.'); return; }
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
};

const DecisionBox = ({ title, onSubmit, requireNoteFor = 'REJECTED', approveLabel = 'Approve', children, testid }) => {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (decision) => {
    if (decision === requireNoteFor && !note.trim()) { toast.error('Give a reason for rejecting.'); return; }
    setBusy(true);
    try { await onSubmit(decision, note.trim()); setNote(''); } finally { setBusy(false); }
  };
  return (
    <section className={`${card} p-5 space-y-3 border-[#7B0A0A]/30`} data-testid={testid}>
      <h2 className="font-black text-gray-900">{title}</h2>
      {children}
      <textarea className={input} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (required to reject)" aria-label="Decision note" />
      <div className="flex gap-2 justify-end">
        <button className={btnDanger} disabled={busy} onClick={() => go('REJECTED')} data-testid={`${testid}-reject`}><FiXCircle /> Reject</button>
        <button className={btnPrimary} disabled={busy} onClick={() => go('APPROVED')} data-testid={`${testid}-approve`}><FiCheckCircle /> {approveLabel}</button>
      </div>
    </section>
  );
};

export const InternalPurchaseDetail = () => {
  const { id } = useParams();
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [signItems, setSignItems] = useState([]);
  const [terms, setTerms] = useState({ paymentTerms: '', deliveryTerms: '', deliveryAddress: '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (data) => {
    setR(data);
    setSignItems((data.items || []).map((i) => ({ ...i })));
    setTerms({ paymentTerms: data.paymentTerms || '', deliveryTerms: data.deliveryTerms || '', deliveryAddress: '' });
  };
  const load = useCallback(async () => {
    try {
      const res = await api.get(`${API}/${id}`);
      apply(res.data);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [id]);
  useEffect(() => { load(); }, [load]);

  const act = async (path, body, okMsg) => {
    setBusy(true);
    try {
      const res = await api.post(`${API}/${id}/${path}`, body);
      apply(res.data);
      toast.success(okMsg);
    } catch (e) {
      toast.error(errMsg(e));
      if (e?.response?.status === 409) load();
    } finally {
      setBusy(false);
    }
  };

  if (error) return <div className={`${card} p-10 text-center text-gray-500`}>{error} <Link to={BASE} className="text-[#7B0A0A] font-bold ml-2">Back</Link></div>;
  if (!r) return <div className="py-10 text-center text-gray-400">Loading…</div>;
  const p = r.permissions || {};
  const shownItems = r.po?.items?.length ? r.po.items : r.items;
  const t = r.po?.total != null ? r.po : r.estimate;

  return (
    <div className="space-y-5 max-w-5xl" data-testid="ipr-detail">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link to={BASE} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Back"><FiArrowLeft /></Link>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-black text-gray-900">{r.requestNumber}</h1>
              <Status status={r.status} />
            </div>
            <p className="text-sm text-gray-500">{r.origin === 'ADMIN' ? 'Admin request' : 'Employee request'} by {r.requester?.name}{r.requester?.employeeId ? ` (${r.requester.employeeId})` : ''} · {dt(r.createdAt)}</p>
          </div>
        </div>
        {r.po?.poNumber && (
          <div className="text-right">
            <div className="text-xs text-gray-500">Internal PO</div>
            <div className="font-mono font-black text-lg" data-testid="ipo-number">{r.po.poNumber}</div>
            <button className={`${btnGhost} mt-1`} onClick={() => printPo(r)} data-testid="print-po"><FiPrinter /> Print / PDF</button>
          </div>
        )}
      </div>

      {p.reviewBlockedReason && <div className="flex items-center gap-2 text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3"><FiLock /> {p.reviewBlockedReason} Another admin will review it.</div>}
      {r.status === 'Pending Signatory' && !p.sign && p.signBlockedReasons?.length > 0 && (
        <div className="text-sm bg-amber-50 border border-amber-200 text-amber-800 rounded-xl px-4 py-3" data-testid="sign-blocked">
          {p.signBlockedReasons.map((x) => <div key={x} className="flex items-center gap-2"><FiLock /> {x}</div>)}
        </div>
      )}

      <div className="grid md:grid-cols-3 gap-4">
        <section className={`${card} p-5 md:col-span-2 space-y-3`}>
          <h2 className="font-black text-gray-900">{r.po?.items?.length ? 'PO items (final)' : 'Items (estimate)'}</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs font-bold text-gray-500"><tr><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Unit price</th><th className="py-2 text-right">GST</th><th className="py-2 text-right">Total</th></tr></thead>
              <tbody>
                {shownItems.map((i, n) => (
                  <tr key={n} className="border-t border-gray-100"><td className="py-2">{i.description}</td><td className="py-2 text-right">{i.quantity} {i.unit}</td><td className="py-2 text-right">{inr(i.unitPrice)}</td><td className="py-2 text-right">{i.gstRate}%</td><td className="py-2 text-right font-bold">{inr(i.total)}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="text-right text-sm">
            <span className="text-gray-500">Subtotal {inr(t.subtotal)} · GST {inr(t.tax)} · </span>
            <span className="font-black" data-testid="ipr-total">Total {inr(t.total)}</span>
            {r.po?.total != null && r.po.total !== r.estimate.total && <div className="text-xs text-gray-500">Original estimate {inr(r.estimate.total)}</div>}
          </div>
        </section>
        <section className={`${card} p-5 space-y-2 text-sm`}>
          <h2 className="font-black text-gray-900">Supplier</h2>
          <div className="font-bold">{r.supplier.name}{r.supplier.vendorId && <span className="ml-2 text-xs text-green-700">PLE vendor</span>}</div>
          {r.supplier.contactPerson && <div>{r.supplier.contactPerson}</div>}
          {r.supplier.email && <div className="text-gray-600">{r.supplier.email}</div>}
          {r.supplier.phone && <div className="text-gray-600">{r.supplier.phone}</div>}
          {r.supplier.gstin && <div className="text-gray-600">GSTIN {r.supplier.gstin}</div>}
          {r.supplier.address && <div className="text-gray-600">{r.supplier.address}</div>}
          {r.po?.issuedToSupplierAt && (
            <div className="pt-2 border-t border-gray-100 text-xs" data-testid="issue-status">
              Issued {dt(r.po.issuedToSupplierAt)} by {r.po.issuedBy?.name}.{' '}
              {r.po.supplierEmailStatus === 'sent' ? 'Emailed to the supplier.' : r.po.supplierEmailStatus === 'failed' ? <span className="text-red-700 font-bold">Email failed: send the printed PO manually.</span> : <span className="text-amber-700 font-bold">No supplier email: send the printed PO manually.</span>}
            </div>
          )}
        </section>
      </div>

      <section className={`${card} p-5 grid sm:grid-cols-2 gap-3 text-sm`}>
        <div className="sm:col-span-2"><div className={label}>Business justification</div><div className="whitespace-pre-wrap">{r.justification}</div></div>
        <div><div className={label}>Department / cost centre</div>{r.department || '-'}{r.costCentre ? ` · ${r.costCentre}` : ''}</div>
        <div><div className={label}>Required by</div>{day(r.requiredBy)}</div>
        <div><div className={label}>Payment terms</div>{r.po?.paymentTerms || r.paymentTerms || '-'}</div>
        <div><div className={label}>Delivery terms</div>{r.po?.deliveryTerms || r.deliveryTerms || '-'}{r.po?.deliveryAddress ? ` · ${r.po.deliveryAddress}` : ''}</div>
        {r.attachments?.length > 0 && (
          <div className="sm:col-span-2"><div className={label}>Supporting documents</div>
            <div className="flex flex-wrap gap-2">{r.attachments.map((a, i) => <a key={a.url} href={a.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#7B0A0A] font-bold"><FiFileText /> {a.name || `Document ${i + 1}`}</a>)}</div>
          </div>
        )}
      </section>

      {p.review && (
        <DecisionBox title="Admin review" testid="review-box" onSubmit={(decision, note) => act('review', { decision, note }, decision === 'APPROVED' ? 'Approved: sent to the authorised signatory' : 'Request rejected')}>
          <p className="text-sm text-gray-600">Approving sends it to an authorised signatory, who approves the final details and generates the PO.</p>
        </DecisionBox>
      )}

      {p.sign && (
        <DecisionBox title="Authorised signatory: approve final details and generate the PO" testid="sign-box" approveLabel="Approve and generate PO"
          onSubmit={(decision, note) => act('sign', decision === 'APPROVED'
            ? { decision, note, items: signItems.map((i) => ({ ...i, quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) })), ...terms }
            : { decision, note }, decision === 'APPROVED' ? 'PO generated' : 'Request rejected')}>
          <p className="text-sm text-gray-600">Confirm or correct the final pricing and terms. The PO uses exactly these values.</p>
          <ItemsEditor items={signItems} setItems={setSignItems} testid="sign-item" />
          <div className="grid sm:grid-cols-3 gap-3">
            <div><label className={label}>Payment terms</label><input className={input} value={terms.paymentTerms} onChange={(e) => setTerms((s) => ({ ...s, paymentTerms: e.target.value }))} /></div>
            <div><label className={label}>Delivery terms</label><input className={input} value={terms.deliveryTerms} onChange={(e) => setTerms((s) => ({ ...s, deliveryTerms: e.target.value }))} /></div>
            <div><label className={label}>Delivery address</label><input className={input} value={terms.deliveryAddress} onChange={(e) => setTerms((s) => ({ ...s, deliveryAddress: e.target.value }))} /></div>
          </div>
        </DecisionBox>
      )}

      {(p.issue || p.close || p.cancel) && (
        <section className={`${card} p-5 space-y-3`}>
          <h2 className="font-black text-gray-900">Actions</h2>
          <div className="flex flex-wrap gap-2">
            {p.issue && <button className={btnPrimary} disabled={busy} onClick={() => act('issue', {}, 'PO issued to the supplier')} data-testid="issue-po"><FiSend /> Issue PO to supplier</button>}
            {p.close && <button className={btnPrimary} disabled={busy} onClick={() => act('close', {}, 'PO closed')} data-testid="close-po"><FiArchive /> Close PO (delivered and settled)</button>}
          </div>
          {p.cancel && (
            <div className="flex flex-wrap gap-2 items-center">
              <input className={`${input} flex-1 min-w-[220px]`} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason for cancelling" aria-label="Cancel reason" />
              <button className={btnDanger} disabled={busy || !reason.trim()} onClick={() => act('cancel', { reason }, 'Request cancelled')} data-testid="cancel-ipr"><FiXCircle /> Cancel request</button>
            </div>
          )}
        </section>
      )}

      <section className={`${card} p-5`}>
        <h2 className="font-black text-gray-900 mb-3">History</h2>
        <ol className="space-y-3" data-testid="ipr-history">
          {[...(r.auditLog || [])].reverse().map((a, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <div className="w-2 h-2 rounded-full bg-[#7B0A0A] mt-1.5 shrink-0" />
              <div>
                <div className="font-bold">{ACTION_LABEL[a.action] || a.action}</div>
                <div className="text-xs text-gray-500">{a.by?.name}{a.by?.designation ? `, ${a.by.designation}` : ''} · {dt(a.at)}</div>
                {a.note && <div className="text-gray-700 mt-0.5">{a.note}</div>}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
};
