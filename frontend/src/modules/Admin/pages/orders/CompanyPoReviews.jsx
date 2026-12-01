import React, { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';
import { formatPrice } from '../../../../shared/utils/helpers';
import { openPrivateDocument } from '../../../B2BAdmin/utils/openPrivateDocument';

const FILTERS = [
  ['pending_verification', 'Pending'], ['on_hold', 'On hold'], ['correction_requested', 'Correction'],
  ['accepted', 'Accepted'], ['rejected', 'Rejected'], ['', 'All'],
];
const DECISIONS = [
  ['accept', 'Accept', 'bg-emerald-600'],
  ['request_correction', 'Request correction', 'bg-amber-600'],
  ['hold', 'Hold', 'bg-gray-600'],
  ['reject', 'Reject', 'bg-red-600'],
];
const OPEN = ['pending_verification', 'correction_requested', 'on_hold'];

const text = (v) => (v ? String(v).replace(/_/g, ' ') : '—');
const date = (v) => (v ? new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

const Row = ({ label, children }) => (
  <div>
    <dt className="text-[11px] text-gray-500">{label}</dt>
    <dd className="text-sm font-semibold text-gray-800 break-words">{children}</dd>
  </div>
);

const Section = ({ title, children }) => (
  <section className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
    <h3 className="text-sm font-bold text-gray-900">{title}</h3>
    {children}
  </section>
);

const CompanyPoReviews = () => {
  const [filter, setFilter] = useState('pending_verification');
  const [page, setPage] = useState(1);
  const [list, setList] = useState(null);
  const [detail, setDetail] = useState(null);
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const loadList = useCallback(async () => {
    try {
      const res = await api.get('/admin/company-po-orders', { params: { status: filter || undefined, page } });
      setList(res.data);
    } catch {
      setList({ items: [], pages: 1 });
    }
  }, [filter, page]);

  useEffect(() => { loadList(); }, [loadList]);

  const open = async (id) => {
    try {
      const res = await api.get(`/admin/company-po-orders/${id}`);
      setDetail(res.data);
      setReason('');
    } catch {
      // The API client shows the server's reason.
    }
  };

  const decide = async (decision) => {
    if (decision !== 'accept' && reason.trim().length < 3) {
      toast.error('Enter a reason for this decision.');
      return;
    }
    try {
      setSaving(true);
      const res = await api.post(`/admin/company-po-orders/${detail.order.id}/decision`, { decision, reason });
      toast.success(res.message || 'Decision saved.');
      await Promise.all([open(detail.order.id), loadList()]);
    } catch {
      // The API client shows the server's reason.
    } finally {
      setSaving(false);
    }
  };

  const o = detail?.order;
  const canDecide = o && o.status !== 'cancelled' && OPEN.includes(o.companyPo.reviewStatus);

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Company PO Reviews</h1>
        <p className="text-sm text-gray-500">Orders placed with a company PO stay on hold until you accept the PO.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map(([key, label]) => (
          <button key={label} onClick={() => { setFilter(key); setPage(1); setDetail(null); }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${filter === key ? 'bg-gray-900 text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200'}`}>
            {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-gray-200 rounded-2xl overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="bg-gray-50 text-xs text-gray-500">
            <tr>{['Order', 'Company / Buyer', 'PO number', 'Value', 'Order status', 'PLE review', 'Placed', ''].map((h) => <th key={h} className="px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {list?.items.map((row) => (
              <tr key={row._id} className="border-t border-gray-100">
                <td className="px-4 py-3 font-mono text-xs">{row.orderId}</td>
                <td className="px-4 py-3">{row.companyName || '—'}<span className="block text-xs text-gray-400">{row.buyerName}</span></td>
                <td className="px-4 py-3">{row.companyPo.poNumber}</td>
                <td className="px-4 py-3 font-semibold">{formatPrice(row.total)}</td>
                <td className="px-4 py-3 capitalize">{text(row.status)}</td>
                <td className="px-4 py-3 capitalize">{text(row.companyPo.reviewStatus)}</td>
                <td className="px-4 py-3 text-xs">{date(row.createdAt)}</td>
                <td className="px-4 py-3"><button onClick={() => open(row._id)} className="text-xs font-bold text-[#C07A3D] underline">Review</button></td>
              </tr>
            ))}
            {!list?.items.length && (
              <tr><td colSpan={8} className="px-4 py-8 text-center text-gray-400">{list ? 'No orders here.' : 'Loading...'}</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {list?.pages > 1 && (
        <div className="flex items-center gap-3 text-xs font-semibold">
          <button disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Previous</button>
          <span>Page {page} of {list.pages}</span>
          <button disabled={page >= list.pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border rounded-lg disabled:opacity-40">Next</button>
        </div>
      )}

      {detail && (
        <div data-testid="po-review-detail" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Section title={`PO ${detail.po.poNumber} (${detail.po.plePoId})`}>
            <dl className="grid grid-cols-2 gap-3">
              <Row label="Company">{detail.company?.companyName}</Row>
              <Row label="GSTIN">{detail.company?.gstNumber || '—'}</Row>
              <Row label="Type / usage"><span className="capitalize">{text(detail.po.poType)} / {text(detail.po.usagePolicy)}</span></Row>
              <Row label="Lifecycle"><span className="capitalize">{text(detail.po.lifecycleStatus)}</span></Row>
              <Row label="Validity">{date(detail.po.issueDate)} → {detail.po.expiryDate ? date(detail.po.expiryDate) : 'No expiry'}</Row>
              <Row label="Department">{detail.po.department || '—'}</Row>
              <Row label="Original value">{formatPrice(detail.po.originalValue)}</Row>
              <Row label="Available">{formatPrice(detail.po.availableAmount)}</Row>
              <Row label="Reserved">{formatPrice(detail.po.reservedAmount)}</Row>
              <Row label="Consumed">{formatPrice(detail.po.consumedAmount)}</Row>
              <Row label="Payment terms on PO">{detail.po.paymentTerms || '—'}</Row>
              <Row label="Scope">{detail.po.scopeNotes || '—'}</Row>
            </dl>
            <div className="text-xs space-y-1">
              <p className="font-bold">PO document versions</p>
              {detail.po.documents.map((d) => (
                <button key={d.version} onClick={() => openPrivateDocument(() => api.get(`/admin/company-po-orders/${o.id}/documents/${d.version}/link`))} className="block underline text-[#C07A3D]">
                  v{d.version} · {d.fileName || 'document'} · {date(d.uploadedAt)}
                </button>
              ))}
              {!detail.po.documents.length && <p className="text-gray-400">No document.</p>}
            </div>
          </Section>

          <Section title="Authorized signatory">
            {detail.signatory ? (
              <>
                <dl className="grid grid-cols-2 gap-3">
                  <Row label="Name">{detail.signatory.fullName}</Row>
                  <Row label="Designation">{detail.signatory.designation}</Row>
                  <Row label="Authority basis"><span className="capitalize">{text(detail.signatory.authorityBasis)}</span></Row>
                  <Row label="Approval limit">{detail.signatory.approvalLimit == null ? 'No limit recorded' : formatPrice(detail.signatory.approvalLimit)}</Row>
                  <Row label="Effective">{date(detail.signatory.effectiveFrom)} → {detail.signatory.effectiveTo ? date(detail.signatory.effectiveTo) : 'open'}</Row>
                  <Row label="Status (set by the company)"><span className="capitalize">{text(detail.signatory.status)}</span></Row>
                </dl>
                {detail.signatory.signatureMethod === 'wet_ink_scan' && <p className="text-xs text-gray-500">Scanned signature: this is a document review, not a verified digital signature.</p>}
                {detail.signatory.evidenceFileName && (
                  <button onClick={() => openPrivateDocument(() => api.get(`/admin/company-po-orders/${o.id}/evidence/link`))} className="text-xs underline text-[#C07A3D]">
                    Open authority evidence: {detail.signatory.evidenceFileName}
                  </button>
                )}
              </>
            ) : <p className="text-sm text-gray-400">No signatory linked.</p>}
          </Section>

          <Section title={`Order ${o.orderId}`}>
            <p className="text-xs text-gray-500">{detail.buyer?.name} ({detail.buyer?.email}) · {text(o.paymentMethod)} · payment {text(o.paymentStatus)}</p>
            <table className="w-full text-xs">
              <thead><tr className="text-gray-500 text-left"><th>Item</th><th>Qty</th><th>Price</th><th>GST</th></tr></thead>
              <tbody>
                {o.items.map((i, n) => <tr key={n} className="border-t"><td className="py-1">{i.name}</td><td>{i.quantity}</td><td>{formatPrice(i.price)}</td><td>{formatPrice(i.gstAmount || 0)}</td></tr>)}
              </tbody>
            </table>
            <dl className="grid grid-cols-3 gap-3">
              <Row label="Shipping">{formatPrice(o.shipping || 0)}</Row>
              <Row label="Discount">{formatPrice(o.discount || 0)}</Row>
              <Row label="Order total">{formatPrice(o.total)}</Row>
            </dl>
          </Section>

          <Section title="PLE decision">
            <p className="text-sm">Current: <b className="capitalize">{text(o.companyPo.reviewStatus)}</b> · order <b className="capitalize">{text(o.status)}</b></p>
            {canDecide ? (
              <>
                <textarea rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)}
                  placeholder="Reason (required for correction, hold and reject)" className="w-full border border-gray-200 rounded-xl p-3 text-sm" />
                <div className="flex flex-wrap gap-2">
                  {DECISIONS.map(([key, label, color]) => (
                    <button key={key} disabled={saving} onClick={() => decide(key)} className={`${color} text-white px-3 py-2 rounded-lg text-xs font-bold disabled:opacity-50`}>{label}</button>
                  ))}
                </div>
              </>
            ) : <p className="text-xs text-gray-500">No further decision is possible for this order.</p>}
            <ul className="text-xs text-gray-600 space-y-1 border-t pt-2">
              {detail.po.history.map((h, n) => <li key={n}><b>{text(h.action).replace(/^po /i, '')}</b>{h.amount ? ` ${formatPrice(h.amount)}` : ''} · {new Date(h.at).toLocaleString('en-IN')} · {h.note}</li>)}
            </ul>
          </Section>
        </div>
      )}
    </div>
  );
};

export default CompanyPoReviews;
