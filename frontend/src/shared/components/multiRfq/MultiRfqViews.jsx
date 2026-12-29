import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  FiAlertCircle, FiArrowLeft, FiAward, FiCheckCircle, FiClock, FiFileText, FiLayers, FiLock,
  FiPackage, FiRefreshCw, FiSearch, FiSend, FiXCircle,
} from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../utils/api';
import { formatPrice } from '../../utils/helpers';
import CompanyPoSelector from '../../../modules/UserApp/components/Checkout/CompanyPoSelector';

/**
 * Multi-item RFQ screens (Procurement Requirements §3). One implementation, three panels:
 *   role "company" -> /b2b-user/admin/multi-rfq  (compare quotations, award per line, close)
 *   role "seller"  -> /vendor/multi-rfq          (own lines only, or the package when authorised)
 *   role "admin"   -> /admin/multi-rfq           (monitor everything; quote the PLE-owned lines)
 * The backend decides what each role may see and do; these screens only present it.
 */
const API = { company: '/b2b-user/admin/multi-rfq', seller: '/vendor/multi-rfq', admin: '/admin/multi-rfq' };

const STATUS_STYLE = {
  Submitted: 'bg-yellow-100 text-yellow-800',
  'Quotations Received': 'bg-blue-100 text-blue-800',
  'Partially Awarded': 'bg-indigo-100 text-indigo-800',
  Awarded: 'bg-green-100 text-green-800',
  Closed: 'bg-gray-200 text-gray-700',
  Cancelled: 'bg-red-100 text-red-800',
  Open: 'bg-yellow-100 text-yellow-800',
  Quoted: 'bg-blue-100 text-blue-800',
  'Not Awarded': 'bg-gray-200 text-gray-700',
  active: 'bg-blue-100 text-blue-800',
  superseded: 'bg-gray-100 text-gray-500',
  withdrawn: 'bg-gray-100 text-gray-500',
  partially_awarded: 'bg-indigo-100 text-indigo-800',
  awarded: 'bg-green-100 text-green-800',
  not_awarded: 'bg-gray-200 text-gray-700',
};
const STATUSES = ['Submitted', 'Quotations Received', 'Partially Awarded', 'Awarded', 'Closed', 'Cancelled'];
const OPEN_QUOTE = ['active', 'partially_awarded'];
const CLOSED_LINE = ['Awarded', 'Not Awarded', 'Cancelled'];
const GST_RATES = [0, 5, 12, 18, 28];

export const MultiRfqStatus = ({ status }) => (
  <span className={`inline-block px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap ${STATUS_STYLE[status] || 'bg-gray-100 text-gray-700'}`}>
    {String(status || '').replace('_', ' ')}
  </span>
);

const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const dt = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '-');
const card = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const input = 'w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#AE020B]';
const btnPrimary = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7B0A0A] text-white text-sm font-bold hover:bg-[#AE020B] disabled:opacity-50 disabled:cursor-not-allowed';
const btnGhost = 'inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-bold hover:bg-gray-50 disabled:opacity-50';

/* ───────────────────────────── LIST ───────────────────────────── */

export const MultiRfqList = ({ role, detailBase, title, subtitle, headerActions, adminPleFilter = false }) => {
  const navigate = useNavigate();
  const [state, setState] = useState({ items: [], total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [search, setSearch] = useState('');
  const [pleOnly, setPleOnly] = useState(false);
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({ page, limit: 15 });
      if (status !== 'all') params.set('status', status);
      if (search.trim()) params.set('search', search.trim());
      if (pleOnly) params.set('pleLines', 'true');
      const res = await api.get(`${API[role]}?${params}`);
      setState(res.data || { items: [] });
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [role, status, search, page, pleOnly]);

  useEffect(() => { const t = setTimeout(load, search ? 300 : 0); return () => clearTimeout(t); }, [load, search]);

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto" data-testid="multi-rfq-list">
      <div className="mb-5 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-xl md:text-2xl font-extrabold text-gray-900">{title}</h1>
          {subtitle && <p className="text-sm text-gray-500 mt-1">{subtitle}</p>}
        </div>
        {headerActions}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <FiSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Search by RFQ reference or title..."
            className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-xl text-sm focus:outline-none focus:border-[#AE020B]"
          />
        </div>
        <select
          value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm bg-white focus:outline-none focus:border-[#AE020B]"
        >
          <option value="all">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {adminPleFilter && (
          <label className="inline-flex items-center gap-2 text-sm font-semibold text-gray-700 px-3">
            <input type="checkbox" checked={pleOnly} onChange={(e) => { setPleOnly(e.target.checked); setPage(1); }} />
            Has PLE lines to quote
          </label>
        )}
        <button onClick={load} className={btnGhost} title="Refresh"><FiRefreshCw /></button>
      </div>

      {error && <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex gap-2"><FiAlertCircle className="mt-0.5" />{error}</div>}

      <div className={`${card} overflow-hidden`}>
        {loading ? (
          <div className="p-10 text-center text-gray-500 text-sm">Loading…</div>
        ) : !state.items?.length ? (
          <div className="p-10 text-center text-gray-500">
            <FiLayers className="mx-auto text-3xl mb-2 text-gray-300" />
            <p className="text-sm">No multi-item RFQs yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600 text-xs uppercase">
                <tr>
                  <th className="text-left px-4 py-3">Reference</th>
                  <th className="text-left px-4 py-3">Title</th>
                  {role !== 'company' && <th className="text-left px-4 py-3">Company</th>}
                  <th className="text-left px-4 py-3">{role === 'seller' ? 'Your lines' : 'Lines'}</th>
                  <th className="text-left px-4 py-3">Quotations</th>
                  <th className="text-left px-4 py-3">Awards</th>
                  <th className="text-left px-4 py-3">Status</th>
                  <th className="text-left px-4 py-3">Submitted</th>
                </tr>
              </thead>
              <tbody>
                {state.items.map((r) => (
                  <tr
                    key={r._id} data-testid="multi-rfq-row"
                    onClick={() => navigate(`${detailBase}/${r._id}`)}
                    className="border-t border-gray-100 hover:bg-red-50/40 cursor-pointer"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[#7B0A0A]">{r.masterRfqId}</td>
                    <td className="px-4 py-3 font-semibold text-gray-900">
                      {r.title}
                      {r.packageAuthorised && <span className="ml-2 text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">Package</span>}
                    </td>
                    {role !== 'company' && <td className="px-4 py-3 text-gray-700">{r.companyName || '-'}</td>}
                    <td className="px-4 py-3">{r.lineCount}{r.sellerCount ? <span className="text-gray-400"> · {r.sellerCount} seller(s)</span> : null}</td>
                    <td className="px-4 py-3">{r.quotationCount}</td>
                    <td className="px-4 py-3">{r.awardCount}</td>
                    <td className="px-4 py-3"><MultiRfqStatus status={r.status} /></td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">{day(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {state.pages > 1 && (
        <div className="flex justify-center gap-2 mt-4">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className={btnGhost}>Previous</button>
          <span className="px-3 py-2.5 text-sm text-gray-600">Page {page} of {state.pages}</span>
          <button disabled={page >= state.pages} onClick={() => setPage(page + 1)} className={btnGhost}>Next</button>
        </div>
      )}
    </div>
  );
};

/* ───────────────────────────── DETAIL ───────────────────────────── */

const Info = ({ label, children }) => (
  <div>
    <div className="text-[11px] uppercase font-bold text-gray-400">{label}</div>
    <div className="text-sm text-gray-800 break-words">{children || '-'}</div>
  </div>
);

const LinesTable = ({ rfq, showSeller }) => (
  <div className="overflow-x-auto">
    <table className="w-full text-sm" data-testid="multi-rfq-lines">
      <thead className="bg-gray-50 text-gray-600 text-xs uppercase">
        <tr>
          <th className="text-left px-3 py-2">Line</th>
          <th className="text-left px-3 py-2">Product</th>
          {showSeller && <th className="text-left px-3 py-2">Seller</th>}
          <th className="text-left px-3 py-2">Qty</th>
          <th className="text-left px-3 py-2">Requirements</th>
          <th className="text-left px-3 py-2">Status</th>
        </tr>
      </thead>
      <tbody>
        {rfq.lines.map((l) => (
          <tr key={l.lineId} className="border-t border-gray-100 align-top">
            <td className="px-3 py-2 font-mono text-[11px] text-gray-500 whitespace-nowrap">{l.lineId.split('-').pop()}</td>
            <td className="px-3 py-2">
              <div className="flex items-center gap-2">
                {l.productImage ? <img src={l.productImage} alt="" className="w-9 h-9 rounded object-cover border" /> : <FiPackage className="text-gray-300 text-xl" />}
                <div>
                  <div className="font-semibold text-gray-900">{l.productName}</div>
                  {l.categoryName && <div className="text-xs text-gray-400">{l.categoryName}</div>}
                </div>
              </div>
            </td>
            {showSeller && <td className="px-3 py-2 text-gray-700">{l.sellerName}{l.sellerType === 'admin' && <span className="ml-1 text-[10px] font-bold bg-gray-100 px-1 rounded">PLE</span>}</td>}
            <td className="px-3 py-2 whitespace-nowrap">{l.quantity} {l.unit}{l.awardedQty > 0 && <div className="text-xs text-green-700">{l.awardedQty} awarded</div>}</td>
            <td className="px-3 py-2 text-xs text-gray-600 max-w-xs">
              {l.configuration && <div><b>Config:</b> {l.configuration}</div>}
              {l.specifications && <div><b>Specs:</b> {l.specifications}</div>}
              {l.instructions && <div><b>Notes:</b> {l.instructions}</div>}
              {!l.configuration && !l.specifications && !l.instructions && '-'}
            </td>
            <td className="px-3 py-2"><MultiRfqStatus status={l.status} />{l.otherSeller && <div className="text-[10px] text-gray-400 mt-1">Another seller's line</div>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

/** Company: ask one seller for a better quotation. Target prices are optional. */
const RequoteForm = ({ q, rfq, onSend, onCancel, busy }) => {
  const [message, setMessage] = useState('');
  const [targets, setTargets] = useState({});
  const openLines = q.lines.filter((ql) => !CLOSED_LINE.includes(rfq.lines.find((l) => l.lineId === ql.lineId)?.status));
  return (
    <div className="mt-2 p-3 rounded-lg bg-gray-50 border border-gray-200 space-y-2" data-testid="requote-form">
      <label className="block text-xs font-bold text-gray-600">What should {q.sellerName} change? *
        <textarea rows={2} maxLength={1000} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="e.g. Please reduce the unit price for this quantity" className={input} />
      </label>
      {openLines.map((ql) => {
        const name = rfq.lines.find((l) => l.lineId === ql.lineId)?.productName || ql.lineId;
        return (
          <label key={ql.lineId} className="flex items-center justify-between gap-2 text-xs text-gray-600">
            <span>{name} (quoted {formatPrice(ql.unitPrice)})</span>
            <input type="number" min={0} step="0.01" value={targets[ql.lineId] || ''} onChange={(e) => setTargets({ ...targets, [ql.lineId]: e.target.value })} placeholder="Target ₹" aria-label={`Target price for ${name}`} className={`${input} w-28`} />
          </label>
        );
      })}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className={btnGhost}>Cancel</button>
        <button
          type="button" disabled={busy || !message.trim()} className={btnPrimary} data-testid="send-requote"
          onClick={() => onSend({ message: message.trim(), targets: openLines.filter((ql) => Number(targets[ql.lineId]) > 0).map((ql) => ({ lineId: ql.lineId, targetPrice: Number(targets[ql.lineId]) })) })}
        >
          <FiSend /> Send request
        </button>
      </div>
    </div>
  );
};

/** The re-quote request on a quotation and how the seller answered it. */
const RequoteNote = ({ q, rfq, seller }) => {
  const r = q.requote;
  if (!r) return null;
  const open = OPEN_QUOTE.includes(q.status);
  return (
    <div className="mt-2 p-2 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900" data-testid="requote-note">
      <div><b>Re-quote asked</b>{r.requestedByName ? ` by ${r.requestedByName}` : ''} on {day(r.requestedAt)}: {r.message}</div>
      {r.targets?.length > 0 && <div>Target: {r.targets.map((t) => `${rfq.lines.find((l) => l.lineId === t.lineId)?.productName || t.lineId} ${formatPrice(t.targetPrice)}`).join(' · ')}</div>}
      {r.status === 'pending' && open && <div className="font-bold mt-0.5">{seller ? 'Revise your quotation, or keep your price.' : 'Waiting for the seller. The current price can still be awarded.'}</div>}
      {r.status === 'answered' && <div className="font-bold mt-0.5">A new quotation was sent.</div>}
      {r.status === 'declined' && <div className="font-bold mt-0.5">{seller ? 'You kept your price.' : 'The seller kept the price.'}{r.reply ? ` “${r.reply}”` : ''}</div>}
    </div>
  );
};

const QuotationCard = ({ q, rfq, onWithdraw, onRequote, onDecline, seller, busy }) => {
  const [asking, setAsking] = useState(false);
  const open = OPEN_QUOTE.includes(q.status);
  const pending = q.requote?.status === 'pending';
  return (
  <div className="border border-gray-200 rounded-xl p-3" data-testid="multi-rfq-quotation">
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
      <div className="font-bold text-gray-900">
        {q.sellerName} <span className="text-xs text-gray-500">v{q.version}</span>
        {q.kind === 'PACKAGE' && <span className="ml-2 text-[10px] font-bold uppercase bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded">Package</span>}
      </div>
      <div className="flex items-center gap-2">
        <MultiRfqStatus status={q.status} />
        {onWithdraw && q.status === 'active' && (
          <button disabled={busy} onClick={() => onWithdraw(q)} className="text-xs font-bold text-red-700 hover:underline">Withdraw</button>
        )}
      </div>
    </div>
    <table className="w-full text-xs">
      <tbody>
        {q.lines.map((ql) => {
          const line = rfq.lines.find((l) => l.lineId === ql.lineId);
          return (
            <tr key={ql.lineId} className="border-t border-gray-100">
              <td className="py-1 pr-2">{line?.productName || ql.lineId}</td>
              <td className="py-1 pr-2 whitespace-nowrap">{ql.quotedQty} × {formatPrice(ql.unitPrice)}</td>
              <td className="py-1 pr-2">GST {ql.gstRate}%</td>
              <td className="py-1 text-right font-semibold">{formatPrice(ql.lineTotal)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
    <div className="mt-2 text-xs text-gray-600 flex flex-wrap gap-x-4 gap-y-1">
      {q.deliveryCharge > 0 && <span>Delivery {formatPrice(q.deliveryCharge)}</span>}
      {q.deliveryTime && <span>Lead time: {q.deliveryTime}</span>}
      {q.warranty && <span>Warranty: {q.warranty}</span>}
      {q.paymentTerms && <span>Payment: {q.paymentTerms}</span>}
      {q.validUntil && <span>Valid until {day(q.validUntil)}</span>}
      <span className="ml-auto font-bold text-gray-900">Total {formatPrice(q.total)}</span>
    </div>
    {q.remarks && <p className="mt-1 text-xs text-gray-500 italic">{q.remarks}</p>}
    <RequoteNote q={q} rfq={rfq} seller={seller} />
    {onRequote && open && !pending && !asking && (
      <button type="button" disabled={busy} onClick={() => setAsking(true)} className={`${btnGhost} mt-2 text-xs py-1.5`} data-testid="request-requote">
        <FiRefreshCw /> Request re-quote
      </button>
    )}
    {onRequote && open && !pending && asking && (
      <RequoteForm q={q} rfq={rfq} busy={busy} onCancel={() => setAsking(false)} onSend={(body) => onRequote(q, body).then((ok) => ok && setAsking(false))} />
    )}
    {onDecline && open && pending && (
      <button
        type="button" disabled={busy} className={`${btnGhost} mt-2 text-xs py-1.5`} data-testid="decline-requote"
        onClick={() => { const reply = window.prompt('Keep your current price? Message to the buyer (optional):'); if (reply !== null) onDecline(q, reply); }}
      >
        Keep my price
      </button>
    )}
  </div>
  );
};

/** Seller (vendor or PLE Admin) quotation form: any subset of the quotable lines, partial quantities allowed. */
const QuoteForm = ({ rfq, quotable, onSubmit, busy, previous }) => {
  const [rows, setRows] = useState({});
  const [common, setCommon] = useState({ deliveryCharge: '', deliveryTime: '', warranty: '', paymentTerms: '', validUntil: '', remarks: '' });

  // Reset the form only when the lines or the seller's own saved quotation change, not on every reload:
  // a refused send reloads the RFQ, and the seller must not lose the prices they typed.
  const formKey = `${quotable.map((l) => `${l.lineId}:${l.awardedQty || 0}`).join(',')}|${previous?.quotationId || ''}:${previous?.version || ''}`;
  useEffect(() => {
    // Revisions start from the seller's current quotation.
    const init = {};
    for (const l of quotable) {
      const prev = previous?.lines.find((x) => x.lineId === l.lineId);
      const remaining = l.quantity - (l.awardedQty || 0);
      init[l.lineId] = prev
        ? { on: true, qty: Math.min(prev.quotedQty, remaining), price: prev.unitPrice, gst: prev.gstRate, remarks: prev.remarks || '' }
        : { on: !l.otherSeller, qty: remaining, price: '', gst: 18, remarks: '' };
    }
    setRows(init);
    if (previous) {
      setCommon({
        // Delivery of a part-awarded quotation is already on that order.
        deliveryCharge: previous.status === 'partially_awarded' ? '' : previous.deliveryCharge || '', deliveryTime: previous.deliveryTime || '', warranty: previous.warranty || '',
        paymentTerms: previous.paymentTerms || '', validUntil: previous.validUntil ? previous.validUntil.slice(0, 10) : '', remarks: previous.remarks || '',
      });
    }
  }, [formKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (id, patch) => setRows((r) => ({ ...r, [id]: { ...r[id], ...patch } }));
  const chosen = quotable.filter((l) => rows[l.lineId]?.on);
  const total = chosen.reduce((s, l) => {
    const r = rows[l.lineId];
    const sub = Number(r.qty || 0) * Number(r.price || 0);
    return s + sub + (sub * Number(r.gst || 0)) / 100;
  }, 0) + Number(common.deliveryCharge || 0);

  const submit = () => {
    if (!chosen.length) return toast.error('Select at least one line to quote.');
    if (chosen.some((l) => !(Number(rows[l.lineId].price) > 0))) return toast.error('Enter a unit price for every selected line.');
    onSubmit({
      lines: chosen.map((l) => ({ lineId: l.lineId, quotedQty: Number(rows[l.lineId].qty), unitPrice: Number(rows[l.lineId].price), gstRate: Number(rows[l.lineId].gst), remarks: rows[l.lineId].remarks || undefined })),
      deliveryCharge: Number(common.deliveryCharge || 0),
      deliveryTime: common.deliveryTime || undefined,
      warranty: common.warranty || undefined,
      paymentTerms: common.paymentTerms || undefined,
      validUntil: common.validUntil || undefined,
      remarks: common.remarks || undefined,
    });
  };

  return (
    <div data-testid="multi-rfq-quote-form">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-gray-600 text-xs uppercase">
            <tr>
              <th className="px-2 py-2 text-left">Quote</th>
              <th className="px-2 py-2 text-left">Product</th>
              <th className="px-2 py-2 text-left">Qty (of requested)</th>
              <th className="px-2 py-2 text-left">Unit price (₹, excl. GST)</th>
              <th className="px-2 py-2 text-left">GST</th>
              <th className="px-2 py-2 text-left">Remarks</th>
            </tr>
          </thead>
          <tbody>
            {quotable.map((l) => {
              const r = rows[l.lineId] || {};
              const remaining = l.quantity - (l.awardedQty || 0);
              return (
                <tr key={l.lineId} className="border-t border-gray-100">
                  <td className="px-2 py-2"><input type="checkbox" aria-label={`Quote ${l.productName}`} checked={!!r.on} onChange={(e) => set(l.lineId, { on: e.target.checked })} /></td>
                  <td className="px-2 py-2">
                    <div className="font-semibold">{l.productName}</div>
                    {l.otherSeller && <div className="text-[10px] text-amber-700 font-bold">Package line (another seller's product)</div>}
                    {previous?.requote?.status === 'pending' && previous.requote.targets?.filter((t) => t.lineId === l.lineId).map((t) => (
                      <div key={t.lineId} className="text-[11px] text-amber-700 font-bold">Buyer's target: {formatPrice(t.targetPrice)}</div>
                    ))}
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <input type="number" min={1} max={remaining} value={r.qty ?? ''} disabled={!r.on} aria-label={`Quantity for ${l.productName}`}
                      onChange={(e) => set(l.lineId, { qty: e.target.value })} className={`${input} w-24 inline-block`} />
                    <span className="text-xs text-gray-500 ml-1">/ {remaining}</span>
                  </td>
                  <td className="px-2 py-2">
                    <input type="number" min={0} step="0.01" value={r.price ?? ''} disabled={!r.on} aria-label={`Unit price for ${l.productName}`}
                      onChange={(e) => set(l.lineId, { price: e.target.value })} className={`${input} w-32`} />
                  </td>
                  <td className="px-2 py-2">
                    <select value={r.gst ?? 18} disabled={!r.on} onChange={(e) => set(l.lineId, { gst: e.target.value })} className={`${input} w-20`} aria-label={`GST for ${l.productName}`}>
                      {GST_RATES.map((g) => <option key={g} value={g}>{g}%</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-2"><input value={r.remarks || ''} disabled={!r.on} onChange={(e) => set(l.lineId, { remarks: e.target.value })} className={input} maxLength={500} /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
        <label className="text-xs font-bold text-gray-600">Delivery charge (₹)
          <input type="number" min={0} value={common.deliveryCharge} onChange={(e) => setCommon({ ...common, deliveryCharge: e.target.value })} className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Delivery time
          <input value={common.deliveryTime} onChange={(e) => setCommon({ ...common, deliveryTime: e.target.value })} placeholder="e.g. 7 working days" className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Quotation valid until
          <input type="date" value={common.validUntil} min={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} onChange={(e) => setCommon({ ...common, validUntil: e.target.value })} className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Warranty
          <input value={common.warranty} onChange={(e) => setCommon({ ...common, warranty: e.target.value })} className={input} />
        </label>
        <label className="text-xs font-bold text-gray-600">Remarks
          <input value={common.remarks} onChange={(e) => setCommon({ ...common, remarks: e.target.value })} className={input} />
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
        <div className="text-sm text-gray-700">Quotation total (incl. GST & delivery): <b data-testid="quote-total">{formatPrice(Math.round(total * 100) / 100)}</b></div>
        <button disabled={busy} onClick={submit} className={btnPrimary} data-testid="submit-quotation">
          <FiSend /> {previous ? 'Submit revised quotation' : 'Submit quotation'}
        </button>
      </div>
    </div>
  );
};

/** Company comparison matrix: one row per line, one column per open quotation; pick a quotation and quantity per line. */
const AwardMatrix = ({ rfq, canAward, onAward, busy }) => {
  const open = rfq.quotations.filter((q) => OPEN_QUOTE.includes(q.status));
  const [pick, setPick] = useState({});
  const [note, setNote] = useState('');
  const [companyPoId, setCompanyPoId] = useState('');

  const awardedFrom = (qid, lineId) => rfq.awards.filter((a) => a.quotationId === qid).reduce((s, a) => s + a.lines.filter((l) => l.lineId === lineId).reduce((x, l) => x + l.quantity, 0), 0);
  const cell = (q, lineId) => q.lines.find((x) => x.lineId === lineId);
  const lowest = (lineId) => Math.min(...open.map((q) => cell(q, lineId)?.unitPrice).filter((p) => p > 0));

  if (!open.length) {
    return <p className="text-sm text-gray-500 p-4">No open quotations to compare yet. Sellers are notified and their quotations will appear here.</p>;
  }

  const choose = (line, q) => {
    const ql = cell(q, line.lineId);
    const left = Math.min(ql.quotedQty - awardedFrom(q.quotationId, line.lineId), line.quantity - (line.awardedQty || 0));
    setPick((p) => ({ ...p, [line.lineId]: p[line.lineId]?.quotationId === q.quotationId ? undefined : { quotationId: q.quotationId, quantity: left, max: left } }));
  };
  const selected = Object.entries(pick).filter(([, v]) => v);
  const total = selected.reduce((s, [lineId, v]) => {
    const ql = cell(open.find((q) => q.quotationId === v.quotationId), lineId);
    const sub = Number(v.quantity || 0) * ql.unitPrice;
    return s + sub + (sub * ql.gstRate) / 100;
  }, 0);

  return (
    <div data-testid="award-matrix">
      <div className="overflow-x-auto">
        <table className="w-full text-sm border-separate border-spacing-0">
          <thead>
            <tr className="bg-gray-50 text-xs text-gray-600">
              <th className="text-left px-3 py-2 sticky left-0 bg-gray-50 min-w-[180px]">Line</th>
              {open.map((q) => (
                <th key={q.quotationId} className="text-left px-3 py-2 min-w-[170px] align-top">
                  <div className="font-bold text-gray-900 normal-case">{q.sellerName}</div>
                  <div className="font-normal">v{q.version}{q.kind === 'PACKAGE' ? ' · package' : ''} · {formatPrice(q.total)}</div>
                  <div className="font-normal text-gray-400">{q.deliveryTime || ''}{q.validUntil ? ` · valid ${day(q.validUntil)}` : ''}</div>
                  {q.requote?.status === 'pending' && <div className="font-bold text-amber-700">Re-quote requested</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rfq.lines.map((line) => {
              const closed = CLOSED_LINE.includes(line.status);
              const best = lowest(line.lineId);
              return (
                <tr key={line.lineId} className="border-t border-gray-100">
                  <td className="px-3 py-2 sticky left-0 bg-white border-t border-gray-100">
                    <div className="font-semibold text-gray-900">{line.productName}</div>
                    <div className="text-xs text-gray-500">{line.quantity} requested{line.awardedQty ? ` · ${line.awardedQty} awarded` : ''}</div>
                    <MultiRfqStatus status={line.status} />
                  </td>
                  {open.map((q) => {
                    const ql = cell(q, line.lineId);
                    if (!ql) return <td key={q.quotationId} className="px-3 py-2 border-t border-gray-100 text-xs text-gray-300">Not quoted</td>;
                    const left = ql.quotedQty - awardedFrom(q.quotationId, line.lineId);
                    const sel = pick[line.lineId]?.quotationId === q.quotationId;
                    const disabled = closed || left <= 0 || !canAward;
                    return (
                      <td key={q.quotationId} className={`px-3 py-2 border-t border-gray-100 align-top ${sel ? 'bg-red-50' : ''}`}>
                        <button
                          type="button" disabled={disabled} onClick={() => choose(line, q)}
                          data-testid={`pick-${line.lineId.split('-').pop()}-${q.quotationId.split('-').pop()}`}
                          className={`w-full text-left rounded-lg p-2 border ${sel ? 'border-[#7B0A0A]' : 'border-transparent hover:border-gray-300'} disabled:cursor-default`}
                        >
                          <div className={`font-bold ${ql.unitPrice === best && open.filter((oq) => cell(oq, line.lineId)).length > 1 ? 'text-green-700' : 'text-gray-900'}`}>
                            {formatPrice(ql.unitPrice)}<span className="text-xs font-normal text-gray-500"> /unit</span>
                            {ql.unitPrice === best && open.filter((oq) => cell(oq, line.lineId)).length > 1 && <span className="ml-1 text-[10px] uppercase">lowest</span>}
                          </div>
                          <div className="text-xs text-gray-500">{ql.quotedQty} qty · GST {ql.gstRate}% · {formatPrice(ql.lineTotal)}</div>
                          {left < ql.quotedQty && <div className="text-[11px] text-indigo-700">{Math.max(left, 0)} left to award</div>}
                        </button>
                        {sel && (
                          <label className="block mt-1 text-[11px] text-gray-600">Award qty
                            <input
                              type="number" min={1} max={pick[line.lineId].max} value={pick[line.lineId].quantity}
                              aria-label={`Award quantity for ${line.productName}`}
                              onChange={(e) => setPick((p) => ({ ...p, [line.lineId]: { ...p[line.lineId], quantity: e.target.value } }))}
                              className={`${input} py-1`}
                            />
                          </label>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {canAward && selected.length > 0 && (
        <div className="mt-4">
          <CompanyPoSelector amount={Math.round(total * 100) / 100} productIds={[]} value={companyPoId} onChange={setCompanyPoId} />
        </div>
      )}
      {canAward ? (
        <div className="mt-4 flex flex-col md:flex-row md:items-end gap-3">
          <label className="flex-1 text-xs font-bold text-gray-600">Note for the award (optional)
            <input value={note} onChange={(e) => setNote(e.target.value)} className={input} maxLength={1000} />
          </label>
          <div className="text-sm text-gray-700">Selected: <b>{selected.length}</b> line(s) · <b>{formatPrice(Math.round(total * 100) / 100)}</b> + delivery</div>
          <button
            disabled={busy || !selected.length} className={btnPrimary} data-testid="award-selected"
            onClick={() => onAward({ awards: selected.map(([lineId, v]) => ({ lineId, quotationId: v.quotationId, quantity: Number(v.quantity) })), note: note || undefined, companyPoId: companyPoId || undefined }, () => { setPick({}); setCompanyPoId(''); })}
          >
            <FiAward /> Award &amp; create purchase orders
          </button>
        </div>
      ) : (
        <div className="mt-4 flex items-center gap-2 text-sm text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
          <FiLock /> Only your company admin can award lines and create purchase orders.
        </div>
      )}
    </div>
  );
};

export const MultiRfqDetail = ({ role, id, backPath, canAward = false, poLink, onAwarded }) => {
  const [rfq, setRfq] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showQuote, setShowQuote] = useState(false);
  const base = `${API[role]}/${id}`;

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await api.get(base);
      setRfq(res.data);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [base]);
  useEffect(() => { load(); }, [load]);

  const act = async (fn, ok) => {
    setBusy(true);
    try {
      const res = await fn();
      toast.success(res?.message || ok);
      await load();
      return true;
    } catch (e) {
      toast.error(errMsg(e));
      await load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  const quotable = useMemo(() => {
    if (!rfq) return [];
    const open = rfq.lines.filter((l) => !CLOSED_LINE.includes(l.status));
    if (role === 'admin') return open.filter((l) => l.sellerType === 'admin');
    if (role === 'seller') return open;
    return [];
  }, [rfq, role]);

  const myQuotes = useMemo(() => {
    if (!rfq) return [];
    if (role === 'seller') return rfq.quotations;
    if (role === 'admin') return rfq.quotations.filter((q) => q.sellerType === 'admin');
    return [];
  }, [rfq, role]);
  // The quotation a revision starts from: the open one, or a part-awarded one the buyer asked to revise.
  const currentQuote = myQuotes.find((q) => q.status === 'active') || myQuotes.find((q) => q.status === 'partially_awarded' && q.requote);
  const acceptsQuotes = rfq && ['Submitted', 'Quotations Received', 'Partially Awarded'].includes(rfq.status);

  if (error) return <div className="p-6 max-w-5xl mx-auto"><div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-700">{error}</div></div>;
  if (!rfq) return <div className="p-10 text-center text-gray-500">Loading…</div>;

  const canRequote = role === 'company' && canAward && ['Quotations Received', 'Partially Awarded'].includes(rfq.status);
  const onRequote = canRequote ? (q, body) => act(() => api.post(`${base}/quotations/${q.quotationId}/requote`, body), 'Re-quote requested') : undefined;
  const onDecline = (q, reply) => act(() => api.post(`${base}/quotations/${q.quotationId}/requote/decline`, { reply }), 'Buyer told that your price stands');
  const asked = myQuotes.some((q) => q.requote?.status === 'pending' && OPEN_QUOTE.includes(q.status));

  const others = role !== 'seller' ? rfq.quotations.filter((q) => !OPEN_QUOTE.includes(q.status)) : [];

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5" data-testid="multi-rfq-detail">
      <div className="flex items-center gap-3">
        <Link to={backPath} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Back"><FiArrowLeft /></Link>
        <div className="flex-1 min-w-0">
          <div className="text-xs font-mono font-bold text-[#7B0A0A]" data-testid="master-rfq-id">{rfq.masterRfqId}</div>
          <h1 className="text-xl md:text-2xl font-extrabold text-gray-900 truncate">{rfq.title}</h1>
        </div>
        <MultiRfqStatus status={rfq.status} />
      </div>

      {role === 'seller' && (
        <div className={`p-3 rounded-xl text-sm border ${rfq.packageAuthorised ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-blue-50 border-blue-200 text-blue-900'}`}>
          {rfq.packageAuthorised
            ? 'The buyer authorised you to quote the complete package. Lines of other sellers are shown without their identity; you may quote any of them.'
            : 'You see only the line items for your own products. Other sellers in this RFQ and their prices are never shown to you.'}
        </div>
      )}

      <div className={`${card} p-4 grid grid-cols-2 md:grid-cols-4 gap-4`}>
        <Info label="Company">{rfq.companyName}</Info>
        <Info label="Contact">{[rfq.contact?.name, rfq.contact?.phone, rfq.contact?.email].filter(Boolean).join(' · ')}</Info>
        <Info label="Deliver to">{[rfq.delivery?.address, rfq.delivery?.city, rfq.delivery?.state, rfq.delivery?.zipCode].filter(Boolean).join(', ')}</Info>
        <Info label="Required by">{day(rfq.delivery?.requiredBy)}</Info>
        <Info label="Submitted">{dt(rfq.createdAt)}{rfq.createdBy?.name ? ` by ${rfq.createdBy.name}` : ''}</Info>
        <div className="col-span-2"><Info label="Instructions">{rfq.commonInstructions}</Info></div>
        {rfq.attachments?.length > 0 && (
          <div className="col-span-2 md:col-span-4">
            <div className="text-[11px] uppercase font-bold text-gray-400">Documents</div>
            <div className="flex flex-wrap gap-2 mt-1">
              {rfq.attachments.map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" className="text-xs font-bold text-[#7B0A0A] underline inline-flex items-center gap-1"><FiFileText /> Document {i + 1}</a>)}
            </div>
          </div>
        )}
      </div>

      <section className={card}>
        <h2 className="px-4 pt-4 pb-2 font-bold text-gray-900">Line items ({rfq.lines.length})</h2>
        <LinesTable rfq={rfq} showSeller={role !== 'seller'} />
      </section>

      {role === 'company' && (
        <section className={`${card} p-4`}>
          <h2 className="font-bold text-gray-900 mb-1">Compare quotations &amp; award</h2>
          <p className="text-xs text-gray-500 mb-3">Pick a quotation per line (lowest unit price in green). Lines can go to different sellers, and a line can be split by quantity. Each seller awarded gets its own purchase order.</p>
          <AwardMatrix
            rfq={rfq} busy={busy} canAward={canAward && ['Quotations Received', 'Partially Awarded'].includes(rfq.status)}
            onAward={(body, reset) => act(() => api.post(`${base}/award`, body), 'Awarded').then((ok) => { if (ok) { reset(); onAwarded?.(); } })}
          />
        </section>
      )}

      {(role === 'seller' || role === 'admin') && (
        <section className={`${card} p-4`}>
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-bold text-gray-900">{role === 'admin' ? 'PLE quotation (PLE-owned lines)' : 'Your quotation'}</h2>
            {acceptsQuotes && quotable.length > 0 && !showQuote && (
              <button className={btnPrimary} onClick={() => setShowQuote(true)} data-testid="open-quote-form">
                <FiSend /> {currentQuote ? 'Revise quotation' : 'Submit quotation'}
              </button>
            )}
          </div>
          {asked && acceptsQuotes && <p className="mb-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-sm text-amber-900" data-testid="requote-banner">The buyer asked for a re-quote. Revise your quotation below, or choose “Keep my price”.</p>}
          {role === 'admin' && !rfq.lines.some((l) => l.sellerType === 'admin') && <p className="text-sm text-gray-500">This RFQ has no PLE-owned lines. Vendors quote their own lines; you are monitoring only.</p>}
          {!acceptsQuotes && <p className="text-sm text-gray-500">This RFQ is {rfq.status.toLowerCase()} and no longer accepts quotations.</p>}
          {acceptsQuotes && quotable.length === 0 && (role === 'seller' || rfq.lines.some((l) => l.sellerType === 'admin')) && <p className="text-sm text-gray-500">All your lines are already decided.</p>}
          {showQuote && (
            <QuoteForm
              rfq={rfq} quotable={quotable} previous={currentQuote} busy={busy}
              onSubmit={(body) => act(() => api.post(`${base}/quotations`, body), 'Quotation submitted').then((ok) => ok && setShowQuote(false))}
            />
          )}
          {myQuotes.length > 0 && (
            <div className="space-y-2 mt-4">
              <h3 className="text-xs uppercase font-bold text-gray-400">Quotation history</h3>
              {[...myQuotes].reverse().map((q) => (
                <QuotationCard key={q.quotationId} q={q} rfq={rfq} busy={busy} seller onDecline={onDecline}
                  onWithdraw={(qq) => window.confirm('Withdraw this quotation?') && act(() => api.post(`${base}/quotations/${qq.quotationId}/withdraw`), 'Quotation withdrawn')} />
              ))}
            </div>
          )}
        </section>
      )}

      {role !== 'seller' && rfq.quotations.length > 0 && (
        <section className={`${card} p-4`}>
          <h2 className="font-bold text-gray-900 mb-3">All quotations</h2>
          <div className="grid md:grid-cols-2 gap-3">
            {rfq.quotations.filter((q) => OPEN_QUOTE.includes(q.status) || q.status === 'awarded').map((q) => <QuotationCard key={q.quotationId} q={q} rfq={rfq} busy={busy} onRequote={onRequote} />)}
          </div>
          {others.length > 0 && (
            <details className="mt-3">
              <summary className="text-xs font-bold text-gray-500 cursor-pointer">Earlier versions and withdrawn quotations ({others.filter((q) => q.status !== 'awarded').length})</summary>
              <div className="grid md:grid-cols-2 gap-3 mt-2">{others.filter((q) => q.status !== 'awarded').map((q) => <QuotationCard key={q.quotationId} q={q} rfq={rfq} />)}</div>
            </details>
          )}
        </section>
      )}

      {rfq.awards?.length > 0 && (
        <section className={`${card} p-4`} data-testid="multi-rfq-awards">
          <h2 className="font-bold text-gray-900 mb-3">{role === 'seller' ? 'Your awards' : 'Awards & purchase orders'}</h2>
          <div className="space-y-2">
            {rfq.awards.map((a) => (
              <div key={a.awardId} className="border border-green-200 bg-green-50/40 rounded-xl p-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <div className="font-bold text-gray-900"><FiCheckCircle className="inline text-green-600 mr-1" />{a.sellerName}</div>
                  <div className="text-sm font-bold">{formatPrice(a.total)}</div>
                </div>
                <div className="text-xs text-gray-600 mt-1">{a.lines.map((l) => `${l.productName} × ${l.quantity}`).join(' · ')}</div>
                <div className="text-xs mt-1 flex flex-wrap gap-x-4">
                  <span>PO <b data-testid="award-po">{poLink ? <Link to={poLink(a)} className="text-[#7B0A0A] underline">{a.poNumber}</Link> : a.poNumber}</b></span>
                  <span>Order <b>{a.orderNumber}</b></span>
                  <span className="text-gray-500">{dt(a.decidedAt)}{a.decidedByName ? ` by ${a.decidedByName}` : ''}</span>
                </div>
                {a.note && <p className="text-xs italic text-gray-500 mt-1">{a.note}</p>}
              </div>
            ))}
          </div>
        </section>
      )}

      {role === 'company' && canAward && ['Submitted', 'Quotations Received', 'Partially Awarded'].includes(rfq.status) && (
        <div className="flex justify-end">
          <button
            className={btnGhost} disabled={busy} data-testid="close-rfq"
            onClick={() => {
              const reason = window.prompt(rfq.awards.length ? 'Close this RFQ? Lines not awarded will be marked Not Awarded. Reason (optional):' : 'Cancel this RFQ? No line has been awarded. Reason (optional):');
              if (reason !== null) act(() => api.post(`${base}/close`, { reason }), 'RFQ closed');
            }}
          >
            <FiXCircle /> {rfq.awards.length ? 'Close RFQ' : 'Cancel RFQ'}
          </button>
        </div>
      )}

      {rfq.auditLog?.length > 0 && role !== 'seller' && (
        <section className={`${card} p-4`}>
          <h2 className="font-bold text-gray-900 mb-2 flex items-center gap-2"><FiClock /> History</h2>
          <ol className="space-y-1.5 text-xs">
            {[...rfq.auditLog].reverse().map((e, i) => (
              <li key={i} className="flex gap-2">
                <span className="text-gray-400 whitespace-nowrap">{dt(e.at)}</span>
                <span className="font-bold text-gray-700">{e.action.replace(/_/g, ' ')}</span>
                <span className="text-gray-600">{e.byName ? `${e.byName} — ` : ''}{e.note}</span>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
};
