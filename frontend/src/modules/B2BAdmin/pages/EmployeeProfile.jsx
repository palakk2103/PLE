import React, { useEffect, useState, useCallback } from 'react';
import DealTransactionBox from '../../../shared/components/TransactionBox';
import SourceNowTransactionBox from '../../../shared/components/sourceNow/TransactionBox';
import { createPortal } from 'react-dom';
import { useParams, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  FiArrowLeft, FiMail, FiPhone, FiBriefcase, FiCreditCard, FiShoppingBag, FiRotateCcw,
  FiTrendingUp, FiX, FiPackage, FiDollarSign, FiActivity, FiFileText, FiLayers, FiMessageSquare,
  FiShield, FiAlertTriangle,
} from 'react-icons/fi';
import {
  getEmployeePurchaseOverview, getEmployeeOrders, getEmployeeOrderDetail,
  getEmployeeReturns, getEmployeeWalletTransactions, getEmployeeActivity, getEmployeeRFQs,
  getEmployeeSourceNow, getEmployeeShopChats, getEmployeeShopChatMessages, getEmployeeShopChatTransaction,
  updateEmployee as updateEmployeeApi,
} from '../services/b2bAdminService';
import { EMPLOYEE_PERMISSIONS, normalizePermissions } from '../constants/permissions';
import { money, fmtDate, humanize, StatCard, StatusPill, Pager, EmptyRow, inputCls } from '../components/purchases/purchaseUi';

const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];
const RETURN_STATUSES = ['pending', 'approved', 'processing', 'return_initiated', 'in_transit', 'qc_center', 'refund_processed', 'completed', 'rejected', 'claim_rejected'];
const TX_CATEGORIES = ['b2b_allotment', 'order_payment', 'refund'];

const TABS = [
  { key: 'activity', label: 'Activity History', icon: FiActivity },
  { key: 'orders', label: 'Orders', icon: FiShoppingBag },
  { key: 'returns', label: 'Returns & Refunds', icon: FiRotateCcw },
  { key: 'wallet', label: 'Wallet History', icon: FiCreditCard },
  { key: 'rfqs', label: 'RFQs & Quotations', icon: FiFileText },
  { key: 'sourceNow', label: 'Source Now', icon: FiLayers },
  { key: 'shopChats', label: 'Shop Chats', icon: FiMessageSquare },
];

const cleanParams = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));

/** Generic paginated loader for one tab */
const usePagedList = (fetcher, id, filters) => {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], total: 0, pages: 0, loading: true });
  const key = JSON.stringify(filters);

  useEffect(() => { setPage(1); }, [key]);

  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetcher(id, cleanParams({ ...filters, page, limit: 15 }))
      .then((res) => { if (alive) setState({ ...res.data, loading: false }); })
      .catch((err) => {
        if (alive) setState((s) => ({ ...s, loading: false }));
        toast.error(err.response?.data?.message || 'Failed to load data');
      });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetcher, id, key, page]);

  return { ...state, page, setPage };
};

const DateRange = ({ value, onChange }) => (
  <>
    <label className="flex items-center gap-1 text-xs text-gray-500">From
      <input type="date" value={value.from} onChange={(e) => onChange({ ...value, from: e.target.value })} className={inputCls} />
    </label>
    <label className="flex items-center gap-1 text-xs text-gray-500">To
      <input type="date" value={value.to} onChange={(e) => onChange({ ...value, to: e.target.value })} className={inputCls} />
    </label>
  </>
);

// ─── Orders tab ──────────────────────────────────────────────────────────────
const OrdersTab = ({ id, onOpenOrder }) => {
  const [filters, setFilters] = useState({ status: '', paymentMethod: '', search: '', from: '', to: '' });
  const list = usePagedList(getEmployeeOrders, id, filters);

  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <input value={filters.search} onChange={(e) => setFilters({ ...filters, search: e.target.value })} placeholder="Order ID…" className={`${inputCls} w-40`} />
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={inputCls} aria-label="Order status">
          <option value="">All statuses</option>
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select value={filters.paymentMethod} onChange={(e) => setFilters({ ...filters, paymentMethod: e.target.value })} className={inputCls} aria-label="Payment method">
          <option value="">All payment methods</option>
          {['wallet', 'card', 'upi', 'bank', 'cod', 'mixed'].map((m) => <option key={m} value={m}>{humanize(m)}</option>)}
        </select>
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">Order</th>
              <th className="px-4 py-3 font-semibold">Products</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">Payment</th>
              <th className="px-4 py-3 font-semibold text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={5}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={5}>No orders found.</EmptyRow>}
            {list.items.map((o) => (
              <tr key={o._id} onClick={() => onOpenOrder(o.orderId)} className="hover:bg-gray-50 cursor-pointer align-top">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#D71920] whitespace-nowrap">{o.orderId}</p>
                  <p className="text-xs text-gray-500">{fmtDate(o.createdAt, true)}</p>
                </td>
                <td className="px-4 py-3 min-w-[200px]">
                  {(o.items || []).slice(0, 3).map((it, i) => (
                    <p key={i} className="text-gray-800">{it.name} <span className="text-gray-500">× {it.quantity} @ {money(it.price)}</span></p>
                  ))}
                  {o.items?.length > 3 && <p className="text-xs text-gray-500">+{o.items.length - 3} more</p>}
                </td>
                <td className="px-4 py-3"><StatusPill value={o.status} /></td>
                <td className="px-4 py-3">
                  <p className="text-gray-800">{humanize(o.paymentMethod)}</p>
                  <StatusPill value={o.paymentStatus} />
                  {o.walletAmountUsed > 0 && o.paymentMethod !== 'wallet' && <p className="text-xs text-gray-500 mt-1">{money(o.walletAmountUsed)} from wallet</p>}
                </td>
                <td className="px-4 py-3 text-right font-semibold text-gray-900 whitespace-nowrap">{money(o.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

// ─── Returns tab ─────────────────────────────────────────────────────────────
const ReturnsTab = ({ id, onOpenOrder }) => {
  const [filters, setFilters] = useState({ status: '', refundStatus: '', from: '', to: '' });
  const list = usePagedList(getEmployeeReturns, id, filters);

  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={inputCls} aria-label="Return status">
          <option value="">All return statuses</option>
          {RETURN_STATUSES.map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <select value={filters.refundStatus} onChange={(e) => setFilters({ ...filters, refundStatus: e.target.value })} className={inputCls} aria-label="Refund status">
          <option value="">All refund statuses</option>
          {['pending', 'processed', 'failed'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">Return</th>
              <th className="px-4 py-3 font-semibold">Returned items</th>
              <th className="px-4 py-3 font-semibold">Return status</th>
              <th className="px-4 py-3 font-semibold">Refund</th>
              <th className="px-4 py-3 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={5}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={5}>No returns found.</EmptyRow>}
            {list.items.map((r) => {
              const orderNo = r.orderId?.orderId || r.orderNumber;
              return (
                <tr key={r._id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-gray-900 whitespace-nowrap">{r.returnId || r._id.slice(-8)}</p>
                    {orderNo && <button onClick={() => onOpenOrder(orderNo)} className="text-xs text-[#D71920] hover:underline">{orderNo}</button>}
                    <p className="text-xs text-gray-500">{fmtDate(r.createdAt)}</p>
                  </td>
                  <td className="px-4 py-3 min-w-[200px]">
                    {(r.items || []).map((it, i) => (
                      <p key={i} className="text-gray-800">{it.name} <span className="text-gray-500">× {it.quantity}</span></p>
                    ))}
                    <p className="text-xs text-gray-500 mt-1">“{r.reason}”</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill value={r.status} />
                    {r.rejectionReason && <p className="text-xs text-red-600 mt-1">{r.rejectionReason}</p>}
                  </td>
                  <td className="px-4 py-3">
                    {r.refundStatus ? <StatusPill value={r.refundStatus} /> : <span className="text-gray-400">—</span>}
                    <p className="text-xs text-gray-500 mt-1">To: {r.refundDetails?.destination || r.refundDestination || '—'}</p>
                    {r.refundDetails?.processedAt && <p className="text-xs text-gray-500">{fmtDate(r.refundDetails.processedAt)}</p>}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold text-gray-900 whitespace-nowrap">{money(r.refundAmount)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

// ─── Wallet tab ──────────────────────────────────────────────────────────────
const WalletTab = ({ id, onOpenOrder }) => {
  const [filters, setFilters] = useState({ type: '', category: '', from: '', to: '' });
  const list = usePagedList(getEmployeeWalletTransactions, id, filters);

  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} className={inputCls} aria-label="Type">
          <option value="">Credits & debits</option>
          <option value="credit">Credits only</option>
          <option value="debit">Debits only</option>
        </select>
        <select value={filters.category} onChange={(e) => setFilters({ ...filters, category: e.target.value })} className={inputCls} aria-label="Category">
          <option value="">All categories</option>
          {TX_CATEGORIES.map((c) => <option key={c} value={c}>{c === 'b2b_allotment' ? 'Allotment' : humanize(c)}</option>)}
        </select>
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">Date</th>
              <th className="px-4 py-3 font-semibold">Description</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold text-right">Amount</th>
              <th className="px-4 py-3 font-semibold text-right">Balance after</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={5}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={5}>No wallet transactions found.</EmptyRow>}
            {list.items.map((t) => (
              <tr key={t._id} className="align-top">
                <td className="px-4 py-3 text-gray-600 whitespace-nowrap">{fmtDate(t.createdAt, true)}</td>
                <td className="px-4 py-3 min-w-[200px]">
                  <p className="text-gray-800">{t.description}</p>
                  <p className="text-xs text-gray-500">
                    {t.transactionCategory === 'b2b_allotment' ? 'Allotment' : humanize(t.transactionCategory)}
                    {t.performedBy?.name && ` · by ${t.performedBy.name}`}
                  </p>
                  {t.orderId?.orderId && <button onClick={() => onOpenOrder(t.orderId.orderId)} className="text-xs text-[#D71920] hover:underline">{t.orderId.orderId}</button>}
                </td>
                <td className="px-4 py-3"><StatusPill value={t.type} /></td>
                <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${t.type === 'credit' ? 'text-green-700' : 'text-red-600'}`}>
                  {t.type === 'credit' ? '+' : '−'}{money(t.amount)}
                </td>
                <td className="px-4 py-3 text-right text-gray-700 whitespace-nowrap">{money(t.balanceAfterTransaction)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

// ─── Order detail drawer ─────────────────────────────────────────────────────
// ─── Activity history tab (all activity, newest first) ───────────────────────
const ACTIVITY_LINK = (row, navigate, onOpenOrder, onOpenChat) => {
  const l = row.link;
  if (!l) return null;
  if (l.kind === 'order') return () => onOpenOrder(l.id);
  if (l.kind === 'rfq') return () => navigate(`/b2b-dashboard/rfqs/${l.id}`);
  if (l.kind === 'direct_rfq') return () => navigate(`/b2b-dashboard/direct-rfqs/${l.id}`);
  if (l.kind === 'shop_chat') return () => onOpenChat(l.id);
  return null;
};

const ActivityTab = ({ id, onOpenOrder, onOpenChat, initialType = '' }) => {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ type: initialType, status: '', from: '', to: '' });
  useEffect(() => { setFilters((f) => ({ ...f, type: initialType })); }, [initialType]);
  const list = usePagedList(getEmployeeActivity, id, filters);
  const types = list.types || [];

  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <select value={filters.type} onChange={(e) => setFilters({ ...filters, type: e.target.value })} className={inputCls} aria-label="Activity type" data-testid="activity-type">
          <option value="">All activity</option>
          {types.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
        </select>
        <input value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value.trim() })} placeholder="Status (e.g. delivered)" className={`${inputCls} w-44`} aria-label="Status" />
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">When</th>
              <th className="px-4 py-3 font-semibold">Type</th>
              <th className="px-4 py-3 font-semibold">Activity</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={5}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={5}>No activity found for these filters.</EmptyRow>}
            {list.items.map((r) => {
              const open = ACTIVITY_LINK(r, navigate, onOpenOrder, onOpenChat);
              return (
                <tr key={`${r.type}-${r.id}`} className={`align-top ${open ? 'hover:bg-gray-50 cursor-pointer' : ''}`} onClick={open || undefined}>
                  <td className="px-4 py-3 text-xs text-gray-500 whitespace-nowrap">{fmtDate(r.at, true)}</td>
                  <td className="px-4 py-3 whitespace-nowrap"><span className="text-xs font-semibold text-gray-700">{r.typeLabel}</span></td>
                  <td className="px-4 py-3 min-w-[220px]">
                    <p className={`font-medium ${open ? 'text-[#D71920]' : 'text-gray-900'}`}>{r.title}</p>
                    {r.detail && <p className="text-xs text-gray-500">{r.detail}</p>}
                  </td>
                  <td className="px-4 py-3">{r.status ? <StatusPill value={r.status} /> : '—'}</td>
                  <td className={`px-4 py-3 text-right font-semibold whitespace-nowrap ${r.amount < 0 ? 'text-red-600' : 'text-gray-900'}`}>{r.amount != null ? money(r.amount) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

// ─── RFQs & quotations tab ───────────────────────────────────────────────────
const RFQsTab = ({ id }) => {
  const navigate = useNavigate();
  const [filters, setFilters] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeRFQs, id, filters);

  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <input value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value.trim() })} placeholder="Status" className={`${inputCls} w-40`} aria-label="RFQ status" />
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">RFQ</th>
              <th className="px-4 py-3 font-semibold">Quotations</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Target price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={4}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={4}>No RFQs raised by this employee.</EmptyRow>}
            {list.items.map((r) => (
              <tr key={r._id} onClick={() => navigate(`/b2b-dashboard/rfqs/${r._id}`)} className="hover:bg-gray-50 cursor-pointer align-top">
                <td className="px-4 py-3">
                  <p className="font-semibold text-[#D71920]">{r.rfqId}</p>
                  <p className="text-gray-800">{r.title || '—'} <span className="text-gray-500">· Qty {r.quantity}</span></p>
                  <p className="text-xs text-gray-500">{fmtDate(r.createdAt, true)}</p>
                </td>
                <td className="px-4 py-3 min-w-[220px]">
                  {(r.quotations || []).length === 0 && <span className="text-gray-400">None yet</span>}
                  {(r.quotations || []).slice(0, 3).map((q, i) => (
                    <p key={i} className="text-gray-800">{q.vendorName}: {money(q.totalPrice)} <span className="text-xs text-gray-500">({humanize(q.status)})</span></p>
                  ))}
                  {r.quotations?.length > 3 && <p className="text-xs text-gray-500">+{r.quotations.length - 3} more</p>}
                </td>
                <td className="px-4 py-3"><StatusPill value={r.status} /></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{r.targetPrice != null ? money(r.targetPrice) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
      {list.directRfqs?.length > 0 && (
        <div className="border-t border-gray-100">
          <p className="px-4 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">Direct RFQs to vendors</p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-gray-100">
                {list.directRfqs.map((d) => (
                  <tr key={d._id} onClick={() => navigate(`/b2b-dashboard/direct-rfqs/${d._id}`)} className="hover:bg-gray-50 cursor-pointer">
                    <td className="px-4 py-3"><p className="font-semibold text-[#D71920]">{d.directRfqId}</p><p className="text-xs text-gray-500">{fmtDate(d.createdAt)}</p></td>
                    <td className="px-4 py-3">{d.customProductName || '—'} <span className="text-gray-500">· Qty {d.quantity}</span></td>
                    <td className="px-4 py-3">{d.vendorId?.storeName || '—'}</td>
                    <td className="px-4 py-3"><StatusPill value={d.status} /></td>
                    <td className="px-4 py-3 text-right">{money(d.targetPrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
};

// ─── Source Now tab ──────────────────────────────────────────────────────────
const SourceNowTab = ({ id }) => {
  const [filters, setFilters] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeSourceNow, id, filters);
  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <input value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value.trim() })} placeholder="Status" className={`${inputCls} w-40`} aria-label="Source Now status" />
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-gray-500 bg-gray-50">
              <th className="px-4 py-3 font-semibold">Request</th>
              <th className="px-4 py-3 font-semibold">Product</th>
              <th className="px-4 py-3 font-semibold">Vendor / order</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold text-right">Budget</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {list.loading && !list.items.length && <EmptyRow colSpan={5}>Loading…</EmptyRow>}
            {!list.loading && !list.items.length && <EmptyRow colSpan={5}>No Source Now requests.</EmptyRow>}
            {list.items.map((p) => (
              <tr key={p._id} className="align-top">
                <td className="px-4 py-3"><p className="font-semibold text-gray-900">{p.requestId}</p><p className="text-xs text-gray-500">{fmtDate(p.createdAt, true)}</p></td>
                <td className="px-4 py-3">{p.productName} <span className="text-gray-500">· Qty {p.quantity ?? '—'}</span>{p.category && <p className="text-xs text-gray-500">{p.category}</p>}</td>
                <td className="px-4 py-3 text-gray-700">{p.acceptedVendorId?.storeName || '—'}{p.associatedOrderId?.orderId && <p className="text-xs text-gray-500">Order {p.associatedOrderId.orderId}</p>}</td>
                <td className="px-4 py-3"><StatusPill value={p.status} />{p.windowStatus && <p className="text-xs text-gray-500 mt-1">Window: {humanize(p.windowStatus)}</p>}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{p.expectedBudget != null ? money(p.expectedBudget) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

// ─── Shop chats tab (read-only view for the admin) ───────────────────────────
const ShopChatsTab = ({ id, onOpenChat }) => {
  const [filters, setFilters] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeShopChats, id, filters);
  return (
    <>
      <div className="p-4 flex flex-wrap gap-2 border-b border-gray-100">
        <select value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value })} className={inputCls} aria-label="Chat status">
          <option value="">All chats</option>
          {['active', 'resolved', 'closed'].map((s) => <option key={s} value={s}>{humanize(s)}</option>)}
        </select>
        <DateRange value={filters} onChange={setFilters} />
      </div>
      <div className="divide-y divide-gray-100">
        {list.loading && !list.items.length && <p className="px-4 py-6 text-sm text-gray-500">Loading…</p>}
        {!list.loading && !list.items.length && <p className="px-4 py-6 text-sm text-gray-500">No shop chats.</p>}
        {list.items.map((t) => (
          <button key={t._id} onClick={() => onOpenChat(t._id)} className="w-full text-left px-4 py-3 hover:bg-gray-50 flex items-start gap-3">
            <FiMessageSquare className="mt-1 text-gray-400 flex-shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="font-medium text-gray-900">{t.vendorId?.storeName || 'Vendor'} {t.productName && <span className="text-gray-500 font-normal">· {t.productName}</span>}</p>
              <p className="text-xs text-gray-500 truncate">{t.lastMessage || 'No messages yet'}</p>
            </div>
            <div className="text-right flex-shrink-0">
              <StatusPill value={t.status} />
              <p className="text-xs text-gray-500 mt-1">{fmtDate(t.lastActivity, true)}</p>
            </div>
          </button>
        ))}
      </div>
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
};

const ChatTransactionPanel = ({ employeeId, threadId }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getEmployeeShopChatTransaction(employeeId, threadId)
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load the Transaction Box'));
  }, [employeeId, threadId]);

  if (error) return <p className="p-5 text-sm text-red-600">{error}</p>;
  if (!data) return <p className="p-5 text-sm text-gray-500">Loading Transaction Box…</p>;
  if (data.kind === 'deal') return <DealTransactionBox proposal={data.proposal} readOnly className="h-full rounded-none border-0" />;
  if (!data.transaction) return <p className="p-5 text-sm text-gray-500">This Source Now request is no longer handled in this chat.</p>;
  return (
    <div className="h-full overflow-y-auto p-3">
      <SourceNowTransactionBox role="customer" requestId={data.transaction.ticket.requestId} readOnlyTx={data.transaction} />
    </div>
  );
};

const ChatDrawer = ({ employeeId, threadId, onClose }) => {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [showTransaction, setShowTransaction] = useState(() => window.innerWidth >= 1024);
  useEffect(() => {
    getEmployeeShopChatMessages(employeeId, threadId)
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load chat'));
  }, [employeeId, threadId]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-[10050] flex justify-end bg-black/40" onClick={onClose}>
      <div className={`w-full ${showTransaction ? 'max-w-5xl' : 'max-w-xl'} h-full bg-white shadow-xl flex flex-col`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Shop chat">
        <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
          <div>
            <p className="font-semibold text-gray-900">{data?.thread?.vendorId?.storeName || 'Shop chat'}</p>
            <p className="text-xs text-gray-500">Read-only view. Opening this does not mark anything as read.</p>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-3">
            <button type="button" onClick={() => setShowTransaction((v) => !v)} data-testid="employee-chat-transaction-toggle" className="flex items-center gap-1.5 px-3 py-2 bg-[#7B0A0A] text-white rounded-xl text-xs font-bold">
              <FiShield className="text-white" />
              <span className={showTransaction ? 'lg:inline hidden' : ''}>Transaction Box</span>
              {showTransaction && <span className="lg:hidden">Chat</span>}
            </button>
            <button onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100" aria-label="Close"><FiX /></button>
          </div>
        </div>
        <div className="flex-1 min-h-0 flex">
        <div className={`flex-1 min-w-0 overflow-y-auto p-5 space-y-3 bg-gray-50 ${showTransaction ? 'hidden lg:block' : ''}`}>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {!data && !error && <p className="text-sm text-gray-500">Loading…</p>}
          {data?.messages?.length === 0 && <p className="text-sm text-gray-500">No messages.</p>}
          {data?.messages?.map((m) => (
            <div key={m._id} className={`max-w-[85%] ${m.senderType === 'customer' ? 'ml-auto text-right' : ''}`}>
              <p className="text-[11px] text-gray-500">{m.senderLabel} · {fmtDate(m.createdAt, true)}</p>
              <p className={`inline-block mt-0.5 px-3 py-2 rounded-xl text-sm whitespace-pre-wrap text-left ${m.senderType === 'customer' ? 'bg-[#D71920] text-white' : m.senderType === 'vendor' ? 'bg-white border border-gray-200 text-gray-800' : 'bg-gray-200 text-gray-700'}`}>{m.message}</p>
            </div>
          ))}
        </div>
        {showTransaction && (
          <div className="w-full lg:w-96 lg:flex-shrink-0 min-h-0 lg:border-l border-gray-100 bg-white" data-testid="employee-chat-transaction-box">
            <ChatTransactionPanel employeeId={employeeId} threadId={threadId} />
          </div>
        )}
        </div>
      </div>
    </div>,
    document.body
  );
};

// ─── Access & permissions panel ──────────────────────────────────────────────
const AccessPanel = ({ employee, permissions, onSaved }) => {
  const [draft, setDraft] = useState(normalizePermissions(permissions));
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(normalizePermissions(permissions)); }, [permissions]);
  const dirty = EMPLOYEE_PERMISSIONS.some((p) => draft[p.key] !== normalizePermissions(permissions)[p.key]);

  const save = async () => {
    setSaving(true);
    try {
      const res = await updateEmployeeApi(employee._id, { b2bPermissions: draft });
      toast.success('Permissions updated');
      onSaved(res.data?.b2bPermissions || draft);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update permissions');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5" data-testid="employee-access">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><FiShield className="text-[#D71920]" /> Access &amp; Permissions</h2>
          <p className="text-xs text-gray-500">What {employee.name} may do. Changes apply immediately and are enforced on the server.</p>
        </div>
        <button onClick={save} disabled={!dirty || saving} className="px-4 py-2 bg-[#D71920] text-white rounded-lg text-sm font-medium hover:bg-[#B51218] disabled:opacity-40">{saving ? 'Saving…' : 'Save'}</button>
      </div>
      <dl className="grid grid-cols-2 md:grid-cols-4 gap-3 text-sm mb-4">
        <div><dt className="text-xs text-gray-500">Department</dt><dd className="font-medium text-gray-800">{employee.department || '—'}</dd></div>
        <div><dt className="text-xs text-gray-500">Designation</dt><dd className="font-medium text-gray-800">{employee.designation || '—'}</dd></div>
        <div><dt className="text-xs text-gray-500">Account status</dt><dd><StatusPill value={employee.isActive === false ? 'inactive' : 'active'} /></dd></div>
        <div><dt className="text-xs text-gray-500">Role</dt><dd className="font-medium text-gray-800">{employee.b2bRole || 'Staff'}</dd></div>
      </dl>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {EMPLOYEE_PERMISSIONS.map((perm) => (
          <label key={perm.key} className="flex items-start gap-2 p-3 rounded-lg border border-gray-200 hover:bg-gray-50 cursor-pointer">
            <input type="checkbox" className="mt-0.5 accent-[#D71920]" checked={draft[perm.key]} onChange={(e) => setDraft({ ...draft, [perm.key]: e.target.checked })} />
            <span>
              <span className="block text-sm font-medium text-gray-800">{perm.label}</span>
              <span className="block text-[11px] text-gray-500">{perm.description}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-[11px] text-gray-500 mt-3">Spending limits and wallet allotments are set from the Employees list (Edit / Allot funds).</p>
    </div>
  );
};

const ProductThumb = ({ src }) => {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <div className="w-12 h-12 rounded bg-gray-100 text-gray-400 flex items-center justify-center flex-shrink-0"><FiPackage /></div>;
  }
  return <img src={src} alt="" onError={() => setFailed(true)} className="w-12 h-12 rounded object-cover bg-gray-50 flex-shrink-0" />;
};

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-4 py-1.5 text-sm">
    <span className="text-gray-500">{label}</span>
    <span className="text-gray-900 text-right">{children}</span>
  </div>
);

const OrderDrawer = ({ employeeId, orderId, onClose }) => {
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    getEmployeeOrderDetail(employeeId, orderId)
      .then((res) => alive && setData(res.data))
      .catch((err) => { toast.error(err.response?.data?.message || 'Failed to load order'); onClose(); });
    return () => { alive = false; };
  }, [employeeId, orderId, onClose]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const o = data?.order;
  const p = data?.payment;

  // Portal to <body> so the drawer sits above the dashboard sidebar/header stacking contexts
  return createPortal(
    <div className="fixed inset-0 z-[20000] flex justify-end">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div role="dialog" aria-label={`Order ${orderId}`} className="relative w-full max-w-xl h-full bg-white shadow-2xl overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-100 px-5 py-4 flex items-center justify-between z-10">
          <div className="min-w-0">
            <p className="text-xs text-gray-500">Order</p>
            <h2 className="font-bold text-gray-900 truncate">{orderId}</h2>
          </div>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-100" aria-label="Close"><FiX /></button>
        </div>

        {!data ? <p className="p-6 text-sm text-gray-500">Loading…</p> : (
          <div className="p-5 space-y-6">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill value={o.status} />
              <span className="text-sm text-gray-500">Placed {fmtDate(o.createdAt, true)} by <strong className="text-gray-800">{data.employee.name}</strong></span>
            </div>

            <section>
              <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2"><FiPackage /> Products</h3>
              <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
                {o.items.map((it, i) => (
                  <div key={i} className="flex items-center gap-3 p-3">
                    <ProductThumb src={it.image} />
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-gray-900 truncate">{it.name}</p>
                      <p className="text-xs text-gray-500">{it.quantity} × {money(it.price)}{it.gstRate ? ` + ${it.gstRate}% GST` : ''}</p>
                    </div>
                    <p className="font-semibold text-gray-900 whitespace-nowrap">{money((it.price || 0) * (it.quantity || 0))}</p>
                  </div>
                ))}
              </div>
              <div className="mt-3 px-1">
                <Row label="Subtotal">{money(o.subtotal)}</Row>
                <Row label="Shipping">{o.shipping ? money(o.shipping) : 'Free'}</Row>
                <Row label="Tax">{money(o.tax)}</Row>
                {o.discount > 0 && <Row label="Discount">−{money(o.discount)}</Row>}
                <div className="border-t border-gray-100 mt-1 pt-1"><Row label={<strong className="text-gray-900">Total</strong>}><strong>{money(o.total)}</strong></Row></div>
              </div>
            </section>

            <section>
              <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2"><FiDollarSign /> Payment</h3>
              <div className="border border-gray-100 rounded-lg p-3">
                <Row label="Method">{humanize(p.method)}</Row>
                <Row label="Status"><StatusPill value={p.status} /></Row>
                <Row label="Paid from wallet">{money(p.walletAmountUsed)}</Row>
                {p.onlineAmount > 0 && <Row label={p.method === 'cod' ? 'Cash on delivery' : 'Paid online'}>{money(p.onlineAmount)}</Row>}
                {p.gateway?.razorpayPaymentId && <Row label="Transaction ID"><span className="font-mono text-xs">{p.gateway.razorpayPaymentId}</span></Row>}
                {(p.gateway?.cardNetwork || p.gateway?.cardLast4) && <Row label="Card">{[p.gateway.cardNetwork, p.gateway.cardLast4 && `•••• ${p.gateway.cardLast4}`].filter(Boolean).join(' ')}</Row>}
                {p.gateway?.bankName && <Row label="Bank">{p.gateway.bankName}</Row>}
                {p.gateway?.transactionTime && <Row label="Paid at">{fmtDate(p.gateway.transactionTime, true)}</Row>}
                {p.refund?.totalRefunded > 0 && (
                  <Row label="Refunded">{money(p.refund.totalRefunded)} {p.refund.reason ? <span className="text-gray-500">({p.refund.reason})</span> : null}</Row>
                )}
              </div>
            </section>

            {data.walletTransactions.length > 0 && (
              <section>
                <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2"><FiCreditCard /> Wallet movements</h3>
                <div className="border border-gray-100 rounded-lg divide-y divide-gray-100">
                  {data.walletTransactions.map((t) => (
                    <div key={t._id} className="flex items-center justify-between gap-3 p-3 text-sm">
                      <div className="min-w-0">
                        <p className="text-gray-800 truncate">{t.description}</p>
                        <p className="text-xs text-gray-500">{fmtDate(t.createdAt, true)} · balance after {money(t.balanceAfterTransaction)}</p>
                      </div>
                      <span className={`font-semibold whitespace-nowrap ${t.type === 'credit' ? 'text-green-700' : 'text-red-600'}`}>{t.type === 'credit' ? '+' : '−'}{money(t.amount)}</span>
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section>
              <h3 className="text-sm font-semibold text-gray-900 mb-2 flex items-center gap-2"><FiRotateCcw /> Returns</h3>
              {data.returns.length === 0 ? <p className="text-sm text-gray-500">No returns on this order.</p> : (
                <div className="space-y-2">
                  {data.returns.map((r) => (
                    <div key={r._id} className="border border-gray-100 rounded-lg p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-gray-900">{r.returnId || r._id.slice(-8)}</span>
                        <StatusPill value={r.status} />
                      </div>
                      {r.items.map((it, i) => <p key={i} className="text-gray-700 mt-1">{it.name} × {it.quantity}</p>)}
                      <Row label="Refund">{money(r.refundAmount)} {r.refundStatus && <StatusPill value={r.refundStatus} />}</Row>
                      <Row label="Refund to">{r.refundDetails?.destination || r.refundDestination || '—'}</Row>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {o.shippingAddress && (
              <section>
                <h3 className="text-sm font-semibold text-gray-900 mb-2">Delivery address</h3>
                <p className="text-sm text-gray-700">
                  {o.shippingAddress.name}<br />
                  {o.shippingAddress.address}<br />
                  {[o.shippingAddress.city, o.shippingAddress.state, o.shippingAddress.zipCode].filter(Boolean).join(', ')}
                </p>
              </section>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
};

// ─── Page ────────────────────────────────────────────────────────────────────
const Figure = ({ label, value, hint, accent = 'text-gray-900' }) => (
  <div className="min-w-0">
    <p className="text-[11px] font-medium text-gray-500 uppercase tracking-wide">{label}</p>
    <p className={`text-lg font-bold ${accent} truncate`}>{value}</p>
    {hint && <p className="text-[11px] text-gray-500">{hint}</p>}
  </div>
);

const ACTIVITY_CARDS = [
  { key: 'order', label: 'Orders', tab: 'orders' },
  { key: 'return', label: 'Returns', tab: 'returns' },
  { key: 'wallet', label: 'Wallet transactions', tab: 'wallet' },
  { key: 'rfq', label: 'RFQs', tab: 'rfqs' },
  { key: 'direct_rfq', label: 'Direct RFQs', tab: 'rfqs' },
  { key: 'source_now', label: 'Source Now', tab: 'sourceNow' },
  { key: 'shop_chat', label: 'Shop chats', tab: 'shopChats' },
  { key: 'wallet_request', label: 'Wallet requests', tab: 'activity', type: 'wallet_request' },
  { key: 'purchase_order', label: 'Purchase orders', tab: 'activity', type: 'purchase_order' },
];

const EmployeeProfile = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('activity');
  const [activityType, setActivityType] = useState('');
  const [openOrder, setOpenOrder] = useState(null);
  const [openChat, setOpenChat] = useState(null);
  const closeOrder = useCallback(() => setOpenOrder(null), []);
  const closeChat = useCallback(() => setOpenChat(null), []);

  useEffect(() => {
    setOverview(null);
    setError(null);
    getEmployeePurchaseOverview(id)
      .then((res) => setOverview(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load employee'));
  }, [id]);

  if (error) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('/b2b-dashboard/employees')} className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"><FiArrowLeft /> Back</button>
        <div className="bg-white rounded-xl border border-gray-100 p-6 text-gray-600">{error}</div>
      </div>
    );
  }
  if (!overview) return <p className="text-sm text-gray-500">Loading…</p>;

  const { employee: e, stats: s, wallet: w } = overview;
  const ws = overview.walletSummary || {};
  const sp = overview.spending || {};
  const counts = overview.activityCounts || {};
  const hasMonthlyLimit = sp.monthlyLimit > 0;
  const pct = hasMonthlyLimit ? Math.min(100, Math.round((sp.spentThisMonth / sp.monthlyLimit) * 100)) : 0;

  return (
    <div className="space-y-6">
      <button onClick={() => navigate(-1)} className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"><FiArrowLeft /> Back</button>

      {/* Employee identity */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5 flex items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-red-50 text-[#D71920] flex items-center justify-center text-lg font-bold flex-shrink-0">
          {(e.name || '?').split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-gray-900 truncate">{e.name}</h1>
            <StatusPill value={e.isActive === false ? 'inactive' : 'active'} />
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1 min-w-0"><FiMail className="flex-shrink-0" /><span className="truncate">{e.email}</span></span>
            {e.phone && <span className="inline-flex items-center gap-1"><FiPhone /> {e.phone}</span>}
            {(e.department || e.designation) && <span className="inline-flex items-center gap-1"><FiBriefcase /> {[e.designation, e.department].filter(Boolean).join(' · ')}</span>}
          </div>
          <p className="text-xs text-gray-500 mt-1">Member since {fmtDate(e.createdAt)} · Role: {e.b2bRole || 'Staff'}</p>
        </div>
      </div>

      {/* Financial overview: every figure labelled for what it is */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-5" data-testid="employee-spending">
        <div className="flex items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-semibold text-gray-900 flex items-center gap-2"><FiCreditCard className="text-[#D71920]" /> Financial Overview</h2>
          {ws.reconciled === false ? (
            <span className="inline-flex items-center gap-1 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2 py-1" title="Nothing has been changed automatically. Please contact PLE support to review this wallet.">
              <FiAlertTriangle /> Balance differs from wallet history by {money(ws.difference)}
            </span>
          ) : (
            <span className="text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-md px-2 py-1">Balance matches wallet history</span>
          )}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-5">
          <Figure label="Available balance" value={money(ws.available ?? w.currentBalance)} hint="What the employee can spend now" accent="text-emerald-700" />
          <Figure label="Total allotted" value={money(ws.allotted ?? w.totalAllotted)} hint="Funds given by the company" />
          <Figure label="Wallet used" value={money(ws.used ?? w.totalDebited)} hint="Paid from the wallet" />
          <Figure label="Refunded to wallet" value={money(ws.refunded ?? w.totalRefundedToWallet)} hint={ws.otherCredits ? `+ ${money(ws.otherCredits)} other credits` : undefined} />
          <Figure label="Total spent (net)" value={money(s.netSpent)} hint={`${money(s.grossSpent)} gross − ${money(s.refundedAmount)} refunded`} />
          <Figure label="Monthly spending limit" value={hasMonthlyLimit ? money(sp.monthlyLimit) : 'Unlimited'} />
          <Figure label="Spent this month" value={money(sp.spentThisMonth)} hint={`${sp.ordersThisMonth || 0} order(s)`} />
          <Figure label="Remaining this month" value={hasMonthlyLimit ? money(sp.remainingThisMonth) : 'No limit'} accent={hasMonthlyLimit && sp.remainingThisMonth <= 0 ? 'text-red-600' : 'text-gray-900'} />
          <Figure label="Per-order limit" value={sp.perOrderLimit > 0 ? money(sp.perOrderLimit) : 'Unlimited'} />
        </div>
        {hasMonthlyLimit && (
          <div className="mt-4">
            <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
              <div className={`h-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[11px] text-gray-500 mt-1">{pct}% of this month's limit used</p>
          </div>
        )}
      </div>

      {/* Activity overview */}
      <div>
        <h2 className="text-base font-semibold text-gray-900 mb-2">Activity Overview</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <StatCard label="Orders placed" icon={FiShoppingBag} value={s.placedOrders} hint={`${s.deliveredOrders} delivered · ${s.cancelledOrders} cancelled`} />
          {ACTIVITY_CARDS.filter((c) => c.key !== 'order').map((c) => (
            <button key={c.key} onClick={() => { setTab(c.tab); setActivityType(c.type || ''); }} className="text-left">
              <StatCard label={c.label} value={counts[c.key] ?? 0} hint="View" />
            </button>
          ))}
        </div>
      </div>

      <AccessPanel
        employee={e}
        permissions={overview.permissions || e.b2bPermissions}
        onSaved={(perms) => setOverview((o) => ({ ...o, permissions: perms }))}
      />

      {/* Activity history and detail tabs */}
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm">
        <div className="flex border-b border-gray-100 overflow-x-auto" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => { setTab(t.key); if (t.key === 'activity') setActivityType(''); }}
              className={`flex items-center gap-2 px-5 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${tab === t.key ? 'border-[#D71920] text-[#D71920]' : 'border-transparent text-gray-500 hover:text-gray-800'}`}
            >
              <t.icon /> {t.label}
            </button>
          ))}
        </div>
        {tab === 'activity' && <ActivityTab id={id} onOpenOrder={setOpenOrder} onOpenChat={setOpenChat} initialType={activityType} />}
        {tab === 'orders' && <OrdersTab id={id} onOpenOrder={setOpenOrder} />}
        {tab === 'returns' && <ReturnsTab id={id} onOpenOrder={setOpenOrder} />}
        {tab === 'wallet' && <WalletTab id={id} onOpenOrder={setOpenOrder} />}
        {tab === 'rfqs' && <RFQsTab id={id} />}
        {tab === 'sourceNow' && <SourceNowTab id={id} />}
        {tab === 'shopChats' && <ShopChatsTab id={id} onOpenChat={setOpenChat} />}
      </div>

      {openOrder && <OrderDrawer employeeId={id} orderId={openOrder} onClose={closeOrder} />}
      {openChat && <ChatDrawer employeeId={id} threadId={openChat} onClose={closeChat} />}
    </div>
  );
};

export default EmployeeProfile;
