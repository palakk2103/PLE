import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';
import { formatPrice } from '../../../../shared/utils/helpers';
import { openPrivateDocument } from '../../../B2BAdmin/utils/openPrivateDocument';
import PoLineUsage from '../../../B2BAdmin/components/purchases/PoLineUsage';

const text = (v) => (v ? String(v).replace(/_/g, ' ') : '—');
const date = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const card = 'bg-white border border-gray-200 rounded-2xl p-4';
const select = 'border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white';

/* ── every company's PO records ── */
export const AllCompanyPOs = () => {
  const [query, setQuery] = useState({ q: '', status: '', pleReviewStatus: '', page: 1 });
  const [search, setSearch] = useState('');
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    let active = true;
    api.get('/admin/company-pos', { params: { ...query, q: query.q || undefined, status: query.status || undefined, pleReviewStatus: query.pleReviewStatus || undefined } })
      .then((r) => { if (active) setList(r.data); })
      .catch(() => { if (active) setList({ items: [], pages: 1, total: 0 }); });
    return () => { active = false; };
  }, [query]);

  const open = (id) => api.get(`/admin/company-pos/${id}`).then((r) => setDetail(r.data)).catch(() => {});
  const change = (patch) => { setDetail(null); setQuery((q) => ({ ...q, page: 1, ...patch })); };

  return (
    <div className="space-y-3">
      <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); change({ q: search.trim() }); }}>
        <input aria-label="Search purchase orders" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="PO number, PLE PO ID, title, company or order ID" className={`${select} flex-1 min-w-[260px]`} />
        <select aria-label="Lifecycle" className={select} value={query.status} onChange={(e) => change({ status: e.target.value })}>
          <option value="">All lifecycle</option>
          {['active', 'expired', 'revoked', 'closed'].map((s) => <option key={s} value={s}>{text(s)}</option>)}
        </select>
        <select aria-label="PLE review" className={select} value={query.pleReviewStatus} onChange={(e) => change({ pleReviewStatus: e.target.value })}>
          <option value="">All PLE review</option>
          {['not_submitted', 'pending_verification', 'accepted', 'correction_requested', 'rejected', 'on_hold'].map((s) => <option key={s} value={s}>{text(s)}</option>)}
        </select>
        <button type="submit" className="px-4 py-2 rounded-lg bg-gray-900 text-white text-sm font-bold">Search</button>
      </form>

      <div className="bg-white border border-gray-200 rounded-2xl overflow-x-auto">
        <table data-testid="all-company-pos" className="w-full text-sm text-left">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>{['PO', 'Company', 'Value', 'Available', 'Lifecycle', 'Usage', 'PLE review', 'Orders', ''].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {list?.items.map((po) => (
              <tr key={po.id} className="border-t border-gray-100">
                <td className="px-3 py-2">{po.poNumber}<span className="block text-xs text-gray-400">{po.plePoId}</span></td>
                <td className="px-3 py-2">{po.companyName || '—'}</td>
                <td className="px-3 py-2">{formatPrice(po.originalValue)}</td>
                <td className="px-3 py-2">{formatPrice(po.availableAmount)}</td>
                <td className="px-3 py-2 capitalize">{text(po.lifecycleStatus)}</td>
                <td className="px-3 py-2 capitalize">{text(po.usageStatus)}</td>
                <td className="px-3 py-2 capitalize">{text(po.pleReviewStatus)}</td>
                <td className="px-3 py-2">{po.orderCount}</td>
                <td className="px-3 py-2"><button type="button" onClick={() => open(po.id)} className="text-xs font-bold underline text-[#C07A3D]">View</button></td>
              </tr>
            ))}
            {!list?.items.length && <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">{list ? 'No purchase order found.' : 'Loading...'}</td></tr>}
          </tbody>
        </table>
      </div>
      {list?.pages > 1 && (
        <div className="flex items-center gap-3 text-xs font-semibold">
          <button type="button" disabled={query.page <= 1} onClick={() => setQuery((q) => ({ ...q, page: q.page - 1 }))} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Previous</button>
          <span>Page {query.page} of {list.pages} ({list.total} POs)</span>
          <button type="button" disabled={query.page >= list.pages} onClick={() => setQuery((q) => ({ ...q, page: q.page + 1 }))} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Next</button>
        </div>
      )}

      {detail && (
        <div data-testid="company-po-detail" className={`${card} space-y-3`}>
          <h3 className="font-bold text-gray-900">{detail.poNumber} · {detail.title} ({detail.companyName})</h3>
          <p className="text-xs text-gray-600">
            {detail.plePoId} · GSTIN {detail.gstNumber || '—'} · {text(detail.poType)} / {text(detail.usagePolicy)} · {date(detail.issueDate)} → {detail.expiryDate ? date(detail.expiryDate) : 'no expiry'}
          </p>
          <p className="text-sm">Value {formatPrice(detail.originalValue)} · Reserved {formatPrice(detail.reservedAmount)} · Consumed {formatPrice(detail.consumedAmount)} · Available {formatPrice(detail.availableAmount)}</p>
          <p className="text-xs">Signatory: {detail.signatory ? `${detail.signatory.fullName}, ${detail.signatory.designation} (${text(detail.signatory.status)})` : 'not set'}</p>
          {detail.documents.map((d) => (
            <button type="button" key={d.version} className="block text-xs underline text-[#C07A3D]" onClick={() => openPrivateDocument(() => api.get(`/admin/company-pos/${detail.id}/documents/${d.version}/link`))}>
              v{d.version} · {d.fileName || 'document'} · {date(d.uploadedAt)}
            </button>
          ))}
          <PoLineUsage rows={detail.lineUsage} />
          <button type="button" className="text-xs font-bold underline text-gray-700"
            onClick={() => api.get(`/admin/company-pos/${detail.id}/audit-check`)
              .then((r) => (r.data.intact ? toast.success(`Audit log is intact (${r.data.entries} entries).`) : toast.error(r.data.problems.join(' '))))
              .catch(() => {})}>
            Check audit log integrity
          </button>
          <div>
            <p className="text-xs font-bold">Linked orders</p>
            {detail.linkedOrders.length ? detail.linkedOrders.map((o) => (
              <p key={o.id} className="text-xs">{o.orderId} · {formatPrice(o.total)} · order {text(o.status)} · PLE {text(o.reviewStatus)} · {date(o.createdAt)}</p>
            )) : <p className="text-xs text-gray-400">None.</p>}
          </div>
          <div className="max-h-56 overflow-y-auto border-t pt-2">
            <p className="text-xs font-bold">Audit history</p>
            {[...detail.history].reverse().map((h, n) => <p key={n} className="text-xs text-gray-600">{new Date(h.at).toLocaleString('en-IN')} · {text(h.action).replace(/^po /i, '')}{h.note ? ` · ${h.note}` : ''}</p>)}
          </div>
        </div>
      )}
    </div>
  );
};

/* ── analytics ── */
export const PoAnalytics = () => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { api.get('/admin/company-po-analytics').then((r) => setData(r.data)).catch(() => setFailed(true)); }, []);
  if (failed) return <p className="text-sm text-gray-500">Analytics are available to admins only.</p>;
  if (!data) return <p className="text-sm text-gray-500">Loading...</p>;
  const stats = [
    ['PO records', data.purchaseOrders], ['Active POs', data.activePurchaseOrders], ['Active value', formatPrice(data.activeValue)],
    ['Reserved', formatPrice(data.reservedValue)], ['Consumed', formatPrice(data.consumedValue)],
    ['Acceptance rate', data.acceptanceRate == null ? '—' : `${data.acceptanceRate}%`],
    ['Average verification time', data.averageVerificationHours == null ? '—' : `${data.averageVerificationHours} hours`],
    ['Waiting under 1 day', data.pendingAgeing.underOneDay], ['Waiting 1 to 3 days', data.pendingAgeing.oneToThreeDays], ['Waiting over 3 days', data.pendingAgeing.overThreeDays],
  ];
  return (
    <div data-testid="po-analytics" className="space-y-3">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map(([label, value]) => <div key={label} className={card}><p className="text-xs text-gray-500">{label}</p><p className="text-lg font-bold text-gray-900">{value}</p></div>)}
      </div>
      <div className={card}>
        <p className="text-sm font-bold">PO orders by review status</p>
        <p className="text-sm text-gray-700 capitalize">{Object.entries(data.ordersByReviewStatus).map(([k, v]) => `${text(k)}: ${v}`).join(' · ') || 'No PO orders yet.'}</p>
      </div>
      <div className={card}>
        <p className="text-sm font-bold">Recent holds, corrections and rejections</p>
        {data.recentExceptions.length
          ? data.recentExceptions.map((x, n) => <p key={n} className="text-xs text-gray-600">{date(x.at)} · {x.poNumber} · {text(x.action).replace(/^po /i, '')} · {x.note}</p>)
          : <p className="text-xs text-gray-400">None.</p>}
      </div>
    </div>
  );
};

/* ── who may review ── */
export const PoReviewers = () => {
  const [list, setList] = useState(null);
  const load = useCallback(() => api.get('/admin/company-po-reviewers').then((r) => setList(r.data || [])).catch(() => setList([])), []);
  useEffect(() => { load(); }, [load]);

  const toggle = async (person) => {
    try {
      await api.put(`/admin/company-po-reviewers/${person.id}`, { poReviewer: !person.canReview });
      toast.success('Permission saved.');
    } catch {
      // The API client shows the server's reason.
    }
    load();
  };

  if (!list) return <p className="text-sm text-gray-500">Loading...</p>;
  return (
    <div data-testid="po-reviewers" className={`${card} space-y-2`}>
      <p className="text-xs text-gray-500">Admins can always review. A super admin can give account team members the PO Reviewer permission.</p>
      {list.map((p) => (
        <label key={p.id} className="flex items-center justify-between gap-3 text-sm border-b border-gray-100 last:border-0 pb-2">
          <span>{p.name} <span className="text-xs text-gray-400">{p.email} · {text(p.role)}</span></span>
          {p.role === 'account_team'
            ? <input type="checkbox" aria-label={`PO Reviewer: ${p.name}`} checked={p.canReview} onChange={() => toggle(p)} />
            : <span className="text-xs font-semibold text-emerald-700">Can review</span>}
        </label>
      ))}
    </div>
  );
};
