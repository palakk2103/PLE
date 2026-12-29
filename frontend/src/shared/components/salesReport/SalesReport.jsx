import { useCallback, useEffect, useState } from 'react';
import { FiChevronDown, FiChevronUp, FiInfo, FiRefreshCw } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../utils/api';

/**
 * Seller sales report (Procurement Requirements §14). One implementation, two panels:
 *   role "seller" -> /vendor/sales-report  (own sales only)
 *   role "admin"  -> /admin/sales-report   (every seller, PLE in-house, internal purchases apart)
 * The backend computes every figure from the order records with one recognition policy; these screens
 * only present it.
 */
const API = { seller: '/vendor/sales-report', admin: '/admin/sales-report' };
const CATS = [
  { key: 'REGULAR', label: 'Regular eStore' },
  { key: 'SINGLE_RFQ', label: 'Single-item RFQ' },
  { key: 'MULTI_RFQ', label: 'Multi-item RFQ' },
  { key: 'SOURCENOW', label: 'SourceNow' },
];
const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.key, c.label]));
const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];
const STATE = {
  sale: { label: 'Sale', cls: 'bg-green-100 text-green-800' },
  pending: { label: 'Payment pending', cls: 'bg-amber-100 text-amber-800' },
  failed: { label: 'Payment failed', cls: 'bg-red-100 text-red-800' },
  cancelled: { label: 'Cancelled', cls: 'bg-gray-200 text-gray-700' },
  returned: { label: 'Returned', cls: 'bg-gray-200 text-gray-700' },
  refunded: { label: 'Refunded', cls: 'bg-gray-200 text-gray-700' },
};

const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : '-');
const card = 'bg-white rounded-2xl border border-gray-200 shadow-sm';
const input = 'border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#AE020B]';
const btnGhost = 'inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-gray-300 bg-white text-gray-700 text-sm font-bold hover:bg-gray-50 disabled:opacity-50';

const Row = ({ label, value, strong, hint }) => (
  <div className="flex items-baseline justify-between gap-3 py-1.5 text-sm border-b border-gray-50 last:border-0">
    <span className="text-gray-600">{label}{hint && <span className="block text-xs text-gray-400">{hint}</span>}</span>
    <span className={strong ? 'font-black text-gray-900' : 'font-bold text-gray-800'}>{value}</span>
  </div>
);
const Panel = ({ title, children, testid }) => (
  <section className={`${card} p-4`} data-testid={testid}>
    <h3 className="font-black text-gray-900 mb-2 text-sm">{title}</h3>
    {children}
  </section>
);

const CategoryTiles = ({ data, totalLabel }) => (
  <div className="grid grid-cols-2 lg:grid-cols-5 gap-3" data-testid="sales-tiles">
    {CATS.map((c) => {
      const v = data.categories[c.key];
      return (
        <div key={c.key} className={`${card} p-4`} data-testid={`tile-${c.key}`}>
          <div className="text-xs font-bold text-gray-500 uppercase tracking-wide">{c.label}</div>
          <div className="text-xl font-black text-gray-900 mt-1">{inr(v.gross)}</div>
          <div className="text-xs text-gray-500 mt-1">{v.count} sale{v.count === 1 ? '' : 's'} · GST {inr(v.gst)}</div>
        </div>
      );
    })}
    <div className="col-span-2 lg:col-span-1 rounded-2xl p-4 bg-[#7B0A0A] text-white shadow-sm" data-testid="tile-total">
      <div className="text-xs font-bold uppercase tracking-wide text-white/80">{totalLabel}</div>
      <div className="text-2xl font-black mt-1">{inr(data.totalSales.gross)}</div>
      <div className="text-xs text-white/80 mt-1">{data.totalSales.count} sales · taxable {inr(data.totalSales.taxable)}</div>
    </div>
  </div>
);

const Breakdown = ({ data, wallet }) => (
  <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
    <Panel title="Orders and transactions" testid="panel-counts">
      <Row label="Orders (all states)" value={data.counts.orders} />
      <Row label="Sales (payment confirmed)" value={data.counts.sales} />
      <Row label="Completed (delivered)" value={data.counts.completed} />
      <Row label="Awaiting payment" value={data.counts.pending} />
      <Row label="Payment failed" value={data.counts.failed} />
    </Panel>
    <Panel title="Payments" testid="panel-payments">
      <Row label="Successful" value={inr(data.payments.successful)} strong />
      <Row label="Pending" value={inr(data.payments.pending)} hint="Not counted in sales until paid" />
      <Row label="Received against pending" value={inr(data.payments.pendingReceived)} hint="e.g. a SourceNow advance" />
      <Row label="Failed payments" value={data.payments.failedCount} hint="Never counted" />
    </Panel>
    <Panel title="Refunds and cancellations" testid="panel-refunds">
      <Row label="Refunded" value={inr(data.refundsAndCancellations.refunded)} strong />
      <Row label="Cancelled orders" value={`${data.counts.cancelled} · ${inr(data.refundsAndCancellations.cancelledValue)}`} />
      <Row label="Returned orders" value={`${data.counts.returned} · ${inr(data.refundsAndCancellations.returnedValue)}`} />
    </Panel>
    <Panel title="Charges and settlement" testid="panel-settlement">
      <Row label="Platform fee (commission)" value={inr(data.charges.platformFee)} />
      <Row label="Payment gateway charges" value={inr(data.charges.gatewayFee)} hint={`incl. GST ${inr(data.charges.gatewayTax)}; not deducted from seller payouts`} />
      <Row label="Seller net settlement" value={inr(data.settlement.sellerNet)} strong />
      <Row label="· awaiting delivery" value={inr(data.settlement.awaitingDelivery)} />
      <Row label="· on hold (return window)" value={inr(data.settlement.onHold)} />
      <Row label="· cleared for payout" value={inr(data.settlement.cleared)} />
      <Row label="· settled" value={inr(data.settlement.settled)} />
      {wallet && <Row label="Wallet: available / withdrawn" value={`${inr(wallet.available)} / ${inr(wallet.withdrawn)}`} />}
      {data.charges.salesWithoutCommissionRecord > 0 && (
        <p className="text-xs text-amber-700 mt-2">{data.charges.salesWithoutCommissionRecord} older sale(s) have no commission record, so their platform fee and net are not included above.</p>
      )}
    </Panel>
  </div>
);

const Transactions = ({ role, filters, vendorId, sellerNames }) => {
  const [state, setState] = useState('');
  const [page, setPage] = useState(1);
  const [res, setRes] = useState(null);
  useEffect(() => { setPage(1); }, [filters, vendorId, state]);
  useEffect(() => {
    const p = new URLSearchParams({ ...filters, page: String(page), limit: '20' });
    if (state) p.set('state', state);
    if (vendorId) p.set('vendorId', vendorId);
    for (const [k, v] of [...p.entries()]) if (!v) p.delete(k);
    api.get(`${API[role]}/transactions?${p}`).then((r) => setRes(r.data)).catch((e) => toast.error(errMsg(e)));
  }, [role, filters, vendorId, state, page]);
  return (
    <section className={card} data-testid="sales-transactions">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-gray-100">
        <h3 className="font-black text-gray-900">Transactions{vendorId ? ` · ${vendorId === 'PLE' ? 'PLE in-house' : sellerNames[vendorId] || 'seller'}` : ''}</h3>
        <select className={input} value={state} onChange={(e) => setState(e.target.value)} aria-label="Sales state">
          <option value="">All states</option>
          {Object.entries(STATE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-bold text-gray-500 uppercase">
            <tr>
              <th className="px-4 py-2">Order</th>
              {role === 'admin' && <th className="px-4 py-2">Seller</th>}
              <th className="px-4 py-2">Category</th>
              <th className="px-4 py-2">State</th>
              <th className="px-4 py-2 text-right">Taxable</th>
              <th className="px-4 py-2 text-right">GST</th>
              <th className="px-4 py-2 text-right">Gross</th>
              <th className="px-4 py-2 text-right">Platform fee</th>
              <th className="px-4 py-2 text-right">Seller net</th>
            </tr>
          </thead>
          <tbody>
            {!res && <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">Loading…</td></tr>}
            {res && !res.items.length && <tr><td colSpan={9} className="px-4 py-8 text-center text-gray-400">No transactions for these filters.</td></tr>}
            {res?.items.map((r) => (
              <tr key={`${r.orderMongoId}-${r.sellerId}`} className="border-t border-gray-100" data-testid="sales-tx-row">
                <td className="px-4 py-2"><div className="font-bold">{r.orderId}</div><div className="text-xs text-gray-500">{day(r.createdAt)} · {String(r.orderStatus).replace(/_/g, ' ')}</div></td>
                {role === 'admin' && <td className="px-4 py-2">{r.sellerId ? (sellerNames[r.sellerId] || r.sellerName) : 'PLE in-house'}</td>}
                <td className="px-4 py-2">{CAT_LABEL[r.category]}</td>
                <td className="px-4 py-2">
                  <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-bold ${STATE[r.state]?.cls}`}>{STATE[r.state]?.label}</span>
                  {r.state === 'pending' && r.received > 0 && <div className="text-xs text-gray-500 mt-0.5">received {inr(r.received)}</div>}
                </td>
                <td className="px-4 py-2 text-right">{inr(r.taxable)}</td>
                <td className="px-4 py-2 text-right">{inr(r.gst)}</td>
                <td className="px-4 py-2 text-right font-bold">{inr(r.gross)}</td>
                <td className="px-4 py-2 text-right">{r.platformFee != null ? inr(r.platformFee) : '-'}</td>
                <td className="px-4 py-2 text-right">{r.sellerNet != null ? inr(r.sellerNet) : '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {res?.pages > 1 && (
        <div className="flex justify-end items-center gap-2 p-3">
          <button className={btnGhost} disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</button>
          <span className="text-sm text-gray-500">Page {page} of {res.pages}</span>
          <button className={btnGhost} disabled={page >= res.pages} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
    </section>
  );
};

export const SalesReport = ({ role, title, subtitle }) => {
  const [filters, setFilters] = useState({ from: '', to: '', category: '', status: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [vendorId, setVendorId] = useState('');
  const [showPolicy, setShowPolicy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(filters)) if (v) p.set(k, v);
      const r = await api.get(`${API[role]}?${p}`);
      setData(r.data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [role, filters]);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const summary = data ? (role === 'admin' ? data.sellerTotals : data) : null;
  const sellerNames = Object.fromEntries((data?.sellers || []).map((s) => [s.sellerId, s.sellerName]));

  return (
    <div className="space-y-5" data-testid="sales-report">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-gray-900">{title}</h1>
          <p className="text-sm text-gray-500 mt-1 max-w-3xl">{subtitle}</p>
        </div>
        <button className={btnGhost} onClick={() => setShowPolicy((s) => !s)} data-testid="policy-toggle">
          <FiInfo /> How sales are counted {showPolicy ? <FiChevronUp /> : <FiChevronDown />}
        </button>
      </div>
      {showPolicy && data?.policy && (
        <ul className="text-sm text-gray-700 bg-gray-50 border border-gray-200 rounded-xl p-4 list-disc pl-8 space-y-1" data-testid="policy">
          {data.policy.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2" data-testid="sales-filters">
        <label className="text-xs font-bold text-gray-600">From<input type="date" className={`${input} block`} value={filters.from} onChange={set('from')} aria-label="From date" /></label>
        <label className="text-xs font-bold text-gray-600">To<input type="date" className={`${input} block`} value={filters.to} onChange={set('to')} aria-label="To date" /></label>
        <label className="text-xs font-bold text-gray-600">Category
          <select className={`${input} block`} value={filters.category} onChange={set('category')} aria-label="Category">
            <option value="">All categories</option>
            {CATS.map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-gray-600">Order status
          <select className={`${input} block`} value={filters.status} onChange={set('status')} aria-label="Order status">
            <option value="">All statuses</option>
            {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
          </select>
        </label>
        <button className={btnGhost} onClick={() => setFilters({ from: '', to: '', category: '', status: '' })}>Clear</button>
        <button className={btnGhost} onClick={load} aria-label="Refresh"><FiRefreshCw className={loading ? 'animate-spin' : ''} /></button>
      </div>

      {!summary && <div className="py-10 text-center text-gray-400">Loading…</div>}
      {summary && (
        <>
          <CategoryTiles data={summary} totalLabel={role === 'admin' ? 'Total seller sales (all sellers)' : 'Total seller sales'} />
          <Breakdown data={summary} wallet={role === 'seller' ? data.wallet : null} />

          {role === 'admin' && (
            <>
              <div className="grid md:grid-cols-2 gap-3">
                <Panel title="PLE in-house sales (PLE's own products, not seller sales)" testid="panel-ple">
                  <Row label="Sales" value={inr(data.pleInHouse?.totalSales.gross)} strong />
                  <Row label="Pending payments" value={inr(data.pleInHouse?.payments.pending)} />
                  <button className="text-xs font-bold text-[#7B0A0A] mt-2" onClick={() => setVendorId('PLE')}>Show transactions</button>
                </Panel>
                <Panel title="Internal PLE purchases (PLE as buyer, never seller sales)" testid="panel-internal">
                  <Row label="Internal POs" value={data.internalPurchases.count} />
                  <Row label="Value (incl. GST)" value={inr(data.internalPurchases.total)} strong />
                  <Row label="Bought from PLE vendors" value={data.internalPurchases.toPleVendors} hint="Kept out of those vendors' sales" />
                </Panel>
              </div>

              <section className={`${card} overflow-x-auto`} data-testid="seller-table">
                <div className="p-4 border-b border-gray-100 font-black text-gray-900">By seller</div>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 text-left text-xs font-bold text-gray-500 uppercase">
                    <tr>
                      <th className="px-4 py-2">Seller</th>
                      {CATS.map((c) => <th key={c.key} className="px-4 py-2 text-right">{c.label}</th>)}
                      <th className="px-4 py-2 text-right">Total sales</th>
                      <th className="px-4 py-2 text-right">Pending</th>
                      <th className="px-4 py-2 text-right">Refunded</th>
                      <th className="px-4 py-2 text-right">Platform fee</th>
                      <th className="px-4 py-2 text-right">Seller net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!data.sellers.length && <tr><td colSpan={10} className="px-4 py-8 text-center text-gray-400">No seller activity for these filters.</td></tr>}
                    {data.sellers.map((s) => (
                      <tr key={s.sellerId} onClick={() => setVendorId(s.sellerId)} className={`border-t border-gray-100 cursor-pointer hover:bg-gray-50 ${vendorId === s.sellerId ? 'bg-red-50' : ''}`} data-testid="seller-row">
                        <td className="px-4 py-2 font-bold">{s.sellerName}</td>
                        {CATS.map((c) => <td key={c.key} className="px-4 py-2 text-right">{inr(s.categories[c.key].gross)}</td>)}
                        <td className="px-4 py-2 text-right font-black">{inr(s.totalSales.gross)}</td>
                        <td className="px-4 py-2 text-right">{inr(s.payments.pending)}</td>
                        <td className="px-4 py-2 text-right">{inr(s.refundsAndCancellations.refunded)}</td>
                        <td className="px-4 py-2 text-right">{inr(s.charges.platformFee)}</td>
                        <td className="px-4 py-2 text-right">{inr(s.settlement.sellerNet)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {vendorId && <div className="p-3 text-right"><button className={btnGhost} onClick={() => setVendorId('')}>Show all sellers' transactions</button></div>}
              </section>
            </>
          )}

          <Transactions role={role} filters={filters} vendorId={vendorId} sellerNames={sellerNames} />
        </>
      )}
    </div>
  );
};

export default SalesReport;
