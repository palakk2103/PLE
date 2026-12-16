import { useCallback, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import toast from 'react-hot-toast';
import { ArrowLeft, Mail, Phone, Briefcase, CreditCard, ShoppingBag, RotateCcw, Package, DollarSign, Activity, FileText, Layers, MessageSquare, Shield, AlertTriangle } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Checkbox, imageUri } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { TextField, Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import {
  getEmployeePurchaseOverview, getEmployeeOrders, getEmployeeOrderDetail, getEmployeeReturns, getEmployeeWalletTransactions,
  getEmployeeActivity, getEmployeeRFQs, getEmployeeSourceNow, getEmployeeShopChats, getEmployeeShopChatMessages, getEmployeeShopChatTransaction, updateEmployee as updateEmployeeApi,
} from '../../modules/B2BAdmin/services/b2bAdminService';
import { EMPLOYEE_PERMISSIONS, normalizePermissions } from '../../modules/B2BAdmin/constants/permissions';
import { B2BShell } from './B2BShell';
import DealTransactionBox from '../../shared/components/TransactionBox';
import SourceNowTransactionBox from '../../shared/components/sourceNow/TransactionBox';
import { money, fmtDate, humanize, StatCard, StatGrid, StatusPill, Pager, Card, Empty } from './purchaseUi';

const ORDER_STATUSES = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];
const RETURN_STATUSES = ['pending', 'approved', 'processing', 'return_initiated', 'in_transit', 'qc_center', 'refund_processed', 'completed', 'rejected', 'claim_rejected'];
const TX_CATEGORIES = ['b2b_allotment', 'order_payment', 'refund'];
const TABS = [
  ['activity', 'Activity History', Activity], ['orders', 'Orders', ShoppingBag], ['returns', 'Returns & Refunds', RotateCcw],
  ['wallet', 'Wallet History', CreditCard], ['rfqs', 'RFQs & Quotations', FileText], ['sourceNow', 'Source Now', Layers], ['shopChats', 'Shop Chats', MessageSquare],
];
const ACTIVITY_CARDS = [
  ['return', 'Returns', 'returns'], ['wallet', 'Wallet transactions', 'wallet'], ['rfq', 'RFQs', 'rfqs'], ['direct_rfq', 'Direct RFQs', 'rfqs'],
  ['source_now', 'Source Now', 'sourceNow'], ['shop_chat', 'Shop chats', 'shopChats'], ['wallet_request', 'Wallet requests', 'activity', 'wallet_request'], ['purchase_order', 'Purchase orders', 'activity', 'purchase_order'],
];
const opts = (list, all, label = humanize) => [{ value: '', label: all }, ...list.map((v) => ({ value: v, label: label(v) }))];
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));

function usePagedList(fetcher, id, filters) {
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ items: [], total: 0, pages: 0, loading: true });
  const key = JSON.stringify(filters);
  useEffect(() => { setPage(1); }, [key]);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true }));
    fetcher(id, clean({ ...filters, page, limit: 15 }))
      .then((res) => { if (alive) setState({ ...res.data, loading: false }); })
      .catch((err) => { if (alive) setState((s) => ({ ...s, loading: false })); toast.error(err.response?.data?.message || 'Failed to load data'); });
    return () => { alive = false; };
  }, [fetcher, id, key, page]); // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, page, setPage };
}

const Filters = ({ children }) => <View className="p-4 gap-2 border-b border-gray-100">{children}</View>;
const DateRange = ({ value, onChange }) => (
  <View className="flex-row gap-2">
    <View className="flex-1"><Text className="text-xs text-gray-500 mb-1">From</Text><DateInput value={value.from} onChange={(v) => onChange({ ...value, from: v })} clearable /></View>
    <View className="flex-1"><Text className="text-xs text-gray-500 mb-1">To</Text><DateInput value={value.to} onChange={(v) => onChange({ ...value, to: v })} clearable /></View>
  </View>
);
const ListState = ({ list, empty }) => (list.loading && !list.items.length ? <Empty>Loading…</Empty> : !list.loading && !list.items.length ? <Empty>{empty}</Empty> : null);
const Item = ({ onPress, children, first }) => {
  const C = onPress ? Pressable : View;
  return <C onPress={onPress} className={`px-4 py-3 gap-1.5 ${first ? '' : 'border-t border-gray-100'}`}>{children}</C>;
};
const Line = ({ k, children }) => <View className="flex-row justify-between gap-4 py-1.5"><Text className="text-sm text-gray-500">{k}</Text><View className="flex-1 items-end">{typeof children === 'string' ? <Text className="text-sm text-gray-900 text-right">{children}</Text> : children}</View></View>;

function OrdersTab({ id, onOpenOrder }) {
  const [f, setF] = useState({ status: '', paymentMethod: '', search: '', from: '', to: '' });
  const list = usePagedList(getEmployeeOrders, id, f);
  return (
    <>
      <Filters>
        <TextField value={f.search} onChangeText={(v) => setF({ ...f, search: v })} placeholder="Order ID…" />
        <View className="flex-row gap-2">
          <View className="flex-1"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={opts(ORDER_STATUSES, 'All statuses')} title="Order status" /></View>
          <View className="flex-1"><Select value={f.paymentMethod} onChange={(v) => setF({ ...f, paymentMethod: v })} options={opts(['wallet', 'card', 'upi', 'bank', 'cod', 'mixed'], 'All payment methods')} title="Payment method" /></View>
        </View>
        <DateRange value={f} onChange={setF} />
      </Filters>
      <ListState list={list} empty="No orders found." />
      {list.items.map((o, i) => (
        <Item key={o._id} first={!i} onPress={() => onOpenOrder(o.orderId)}>
          <View className="flex-row justify-between"><Text className="font-semibold text-[#D71920]">{o.orderId}</Text><Text className="font-semibold text-gray-900">{money(o.total)}</Text></View>
          <Text className="text-xs text-gray-500">{fmtDate(o.createdAt, true)}</Text>
          {(o.items || []).slice(0, 3).map((it, j) => <Text key={j} className="text-sm text-gray-800">{it.name} <Text className="text-sm text-gray-500">× {it.quantity} @ {money(it.price)}</Text></Text>)}
          {o.items?.length > 3 ? <Text className="text-xs text-gray-500">+{o.items.length - 3} more</Text> : null}
          <View className="flex-row items-center gap-2 flex-wrap"><StatusPill value={o.status} /><Text className="text-sm text-gray-800">{humanize(o.paymentMethod)}</Text><StatusPill value={o.paymentStatus} /></View>
          {o.walletAmountUsed > 0 && o.paymentMethod !== 'wallet' ? <Text className="text-xs text-gray-500">{money(o.walletAmountUsed)} from wallet</Text> : null}
        </Item>
      ))}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function ReturnsTab({ id, onOpenOrder }) {
  const [f, setF] = useState({ status: '', refundStatus: '', from: '', to: '' });
  const list = usePagedList(getEmployeeReturns, id, f);
  return (
    <>
      <Filters>
        <View className="flex-row gap-2">
          <View className="flex-1"><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={opts(RETURN_STATUSES, 'All return statuses')} title="Return status" /></View>
          <View className="flex-1"><Select value={f.refundStatus} onChange={(v) => setF({ ...f, refundStatus: v })} options={opts(['pending', 'processed', 'failed'], 'All refund statuses')} title="Refund status" /></View>
        </View>
        <DateRange value={f} onChange={setF} />
      </Filters>
      <ListState list={list} empty="No returns found." />
      {list.items.map((r, i) => {
        const orderNo = r.orderId?.orderId || r.orderNumber;
        return (
          <Item key={r._id} first={!i}>
            <View className="flex-row justify-between"><Text className="font-semibold text-gray-900">{r.returnId || r._id.slice(-8)}</Text><Text className="font-semibold text-gray-900">{money(r.refundAmount)}</Text></View>
            {orderNo ? <Pressable onPress={() => onOpenOrder(orderNo)}><Text className="text-xs text-[#D71920]">{orderNo}</Text></Pressable> : null}
            <Text className="text-xs text-gray-500">{fmtDate(r.createdAt)}</Text>
            {(r.items || []).map((it, j) => <Text key={j} className="text-sm text-gray-800">{it.name} <Text className="text-sm text-gray-500">× {it.quantity}</Text></Text>)}
            <Text className="text-xs text-gray-500">“{r.reason}”</Text>
            <View className="flex-row gap-2 flex-wrap items-center"><StatusPill value={r.status} />{r.refundStatus ? <StatusPill value={r.refundStatus} /> : null}</View>
            {r.rejectionReason ? <Text className="text-xs text-red-600">{r.rejectionReason}</Text> : null}
            <Text className="text-xs text-gray-500">To: {r.refundDetails?.destination || r.refundDestination || '—'}{r.refundDetails?.processedAt ? ` · ${fmtDate(r.refundDetails.processedAt)}` : ''}</Text>
          </Item>
        );
      })}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function WalletTab({ id, onOpenOrder }) {
  const [f, setF] = useState({ type: '', category: '', from: '', to: '' });
  const list = usePagedList(getEmployeeWalletTransactions, id, f);
  return (
    <>
      <Filters>
        <View className="flex-row gap-2">
          <View className="flex-1"><Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: '', label: 'Credits & debits' }, { value: 'credit', label: 'Credits only' }, { value: 'debit', label: 'Debits only' }]} title="Type" /></View>
          <View className="flex-1"><Select value={f.category} onChange={(v) => setF({ ...f, category: v })} options={opts(TX_CATEGORIES, 'All categories', (c) => (c === 'b2b_allotment' ? 'Allotment' : humanize(c)))} title="Category" /></View>
        </View>
        <DateRange value={f} onChange={setF} />
      </Filters>
      <ListState list={list} empty="No wallet transactions found." />
      {list.items.map((t, i) => (
        <Item key={t._id} first={!i}>
          <View className="flex-row justify-between gap-2"><Text className="text-sm text-gray-800 flex-1">{t.description}</Text><Text className={`font-semibold ${t.type === 'credit' ? 'text-green-700' : 'text-red-600'}`}>{t.type === 'credit' ? '+' : '−'}{money(t.amount)}</Text></View>
          <Text className="text-xs text-gray-500">{t.transactionCategory === 'b2b_allotment' ? 'Allotment' : humanize(t.transactionCategory)}{t.performedBy?.name ? ` · by ${t.performedBy.name}` : ''}</Text>
          {t.orderId?.orderId ? <Pressable onPress={() => onOpenOrder(t.orderId.orderId)}><Text className="text-xs text-[#D71920]">{t.orderId.orderId}</Text></Pressable> : null}
          <View className="flex-row justify-between items-center"><View className="flex-row items-center gap-2"><StatusPill value={t.type} /><Text className="text-xs text-gray-500">{fmtDate(t.createdAt, true)}</Text></View><Text className="text-xs text-gray-700">Bal {money(t.balanceAfterTransaction)}</Text></View>
        </Item>
      ))}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function ActivityTab({ id, onOpenOrder, onOpenChat, initialType = '' }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ type: initialType, status: '', from: '', to: '' });
  useEffect(() => { setF((x) => ({ ...x, type: initialType })); }, [initialType]);
  const list = usePagedList(getEmployeeActivity, id, f);
  const linkFor = (r) => {
    const l = r.link;
    if (!l) return null;
    if (l.kind === 'order') return () => onOpenOrder(l.id);
    if (l.kind === 'rfq') return () => navigate(`/b2b-dashboard/rfqs/${l.id}`);
    if (l.kind === 'direct_rfq') return () => navigate(`/b2b-dashboard/direct-rfqs/${l.id}`);
    if (l.kind === 'shop_chat') return () => onOpenChat(l.id);
    return null;
  };
  return (
    <>
      <Filters>
        <Select value={f.type} onChange={(v) => setF({ ...f, type: v })} options={[{ value: '', label: 'All activity' }, ...(list.types || []).map((t) => ({ value: t.key, label: t.label }))]} title="Activity type" />
        <TextField value={f.status} onChangeText={(v) => setF({ ...f, status: v.trim() })} placeholder="Status (e.g. delivered)" />
        <DateRange value={f} onChange={setF} />
      </Filters>
      <ListState list={list} empty="No activity found for these filters." />
      {list.items.map((r, i) => {
        const open = linkFor(r);
        return (
          <Item key={`${r.type}-${r.id}`} first={!i} onPress={open || undefined}>
            <View className="flex-row justify-between gap-2"><Text className="text-xs font-semibold text-gray-700">{r.typeLabel}</Text><Text className="text-xs text-gray-500">{fmtDate(r.at, true)}</Text></View>
            <Text className={`font-medium ${open ? 'text-[#D71920]' : 'text-gray-900'}`}>{r.title}</Text>
            {r.detail ? <Text className="text-xs text-gray-500">{r.detail}</Text> : null}
            <View className="flex-row justify-between items-center">{r.status ? <StatusPill value={r.status} /> : <Text className="text-gray-400">—</Text>}<Text className={`font-semibold ${r.amount < 0 ? 'text-red-600' : 'text-gray-900'}`}>{r.amount != null ? money(r.amount) : '—'}</Text></View>
          </Item>
        );
      })}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function RFQsTab({ id }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeRFQs, id, f);
  return (
    <>
      <Filters><TextField value={f.status} onChangeText={(v) => setF({ ...f, status: v.trim() })} placeholder="Status" /><DateRange value={f} onChange={setF} /></Filters>
      <ListState list={list} empty="No RFQs raised by this employee." />
      {list.items.map((r, i) => (
        <Item key={r._id} first={!i} onPress={() => navigate(`/b2b-dashboard/rfqs/${r._id}`)}>
          <View className="flex-row justify-between"><Text className="font-semibold text-[#D71920]">{r.rfqId}</Text><Text className="text-sm text-gray-800">{r.targetPrice != null ? money(r.targetPrice) : '—'}</Text></View>
          <Text className="text-sm text-gray-800">{r.title || '—'} <Text className="text-sm text-gray-500">· Qty {r.quantity}</Text></Text>
          <Text className="text-xs text-gray-500">{fmtDate(r.createdAt, true)}</Text>
          {!(r.quotations || []).length ? <Text className="text-sm text-gray-400">None yet</Text> : null}
          {(r.quotations || []).slice(0, 3).map((q, j) => <Text key={j} className="text-sm text-gray-800">{q.vendorName}: {money(q.totalPrice)} <Text className="text-xs text-gray-500">({humanize(q.status)})</Text></Text>)}
          {r.quotations?.length > 3 ? <Text className="text-xs text-gray-500">+{r.quotations.length - 3} more</Text> : null}
          <StatusPill value={r.status} />
        </Item>
      ))}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
      {list.directRfqs?.length ? (
        <View className="border-t border-gray-100">
          <Text className="px-4 pt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">Direct RFQs to vendors</Text>
          {list.directRfqs.map((d, i) => (
            <Item key={d._id} first={!i} onPress={() => navigate(`/b2b-dashboard/direct-rfqs/${d._id}`)}>
              <View className="flex-row justify-between"><Text className="font-semibold text-[#D71920]">{d.directRfqId}</Text><Text className="text-sm text-gray-800">{money(d.targetPrice)}</Text></View>
              <Text className="text-sm text-gray-800">{d.customProductName || '—'} <Text className="text-sm text-gray-500">· Qty {d.quantity}</Text></Text>
              <View className="flex-row items-center gap-2"><Text className="text-xs text-gray-500">{d.vendorId?.storeName || '—'} · {fmtDate(d.createdAt)}</Text><StatusPill value={d.status} /></View>
            </Item>
          ))}
        </View>
      ) : null}
    </>
  );
}

function SourceNowTab({ id }) {
  const [f, setF] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeSourceNow, id, f);
  return (
    <>
      <Filters><TextField value={f.status} onChangeText={(v) => setF({ ...f, status: v.trim() })} placeholder="Status" /><DateRange value={f} onChange={setF} /></Filters>
      <ListState list={list} empty="No Source Now requests." />
      {list.items.map((p, i) => (
        <Item key={p._id} first={!i}>
          <View className="flex-row justify-between"><Text className="font-semibold text-gray-900">{p.requestId}</Text><Text className="text-sm text-gray-800">{p.expectedBudget != null ? money(p.expectedBudget) : '—'}</Text></View>
          <Text className="text-xs text-gray-500">{fmtDate(p.createdAt, true)}</Text>
          <Text className="text-sm text-gray-800">{p.productName} <Text className="text-sm text-gray-500">· Qty {p.quantity ?? '—'}</Text></Text>
          {p.category ? <Text className="text-xs text-gray-500">{p.category}</Text> : null}
          <Text className="text-sm text-gray-700">{p.acceptedVendorId?.storeName || '—'}{p.associatedOrderId?.orderId ? ` · Order ${p.associatedOrderId.orderId}` : ''}</Text>
          <View className="flex-row items-center gap-2"><StatusPill value={p.status} />{p.windowStatus ? <Text className="text-xs text-gray-500">Window: {humanize(p.windowStatus)}</Text> : null}</View>
        </Item>
      ))}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function ShopChatsTab({ id, onOpenChat }) {
  const [f, setF] = useState({ status: '', from: '', to: '' });
  const list = usePagedList(getEmployeeShopChats, id, f);
  return (
    <>
      <Filters><Select value={f.status} onChange={(v) => setF({ ...f, status: v })} options={opts(['active', 'resolved', 'closed'], 'All chats')} title="Chat status" /><DateRange value={f} onChange={setF} /></Filters>
      <ListState list={list} empty="No shop chats." />
      {list.items.map((t, i) => (
        <Item key={t._id} first={!i} onPress={() => onOpenChat(t._id)}>
          <View className="flex-row items-start gap-3">
            <MessageSquare size={15} color="#9CA3AF" />
            <View className="flex-1">
              <Text className="font-medium text-gray-900">{t.vendorId?.storeName || 'Vendor'}{t.productName ? <Text className="text-gray-500 font-normal"> · {t.productName}</Text> : null}</Text>
              <Text className="text-xs text-gray-500" numberOfLines={1}>{t.lastMessage || 'No messages yet'}</Text>
            </View>
            <View className="items-end"><StatusPill value={t.status} /><Text className="text-xs text-gray-500 mt-1">{fmtDate(t.lastActivity, true)}</Text></View>
          </View>
        </Item>
      ))}
      <Pager page={list.page} pages={list.pages} total={list.total} onChange={list.setPage} />
    </>
  );
}

function ChatTransactionPanel({ employeeId, threadId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    getEmployeeShopChatTransaction(employeeId, threadId)
      .then((res) => setData(res.data))
      .catch((err) => setError(err.response?.data?.message || 'Failed to load the Transaction Box'));
  }, [employeeId, threadId]);

  if (error) return <Text className="text-sm text-red-600">{error}</Text>;
  if (!data) return <Text className="text-sm text-gray-500">Loading Transaction Box…</Text>;
  if (data.kind === 'deal') return <DealTransactionBox proposal={data.proposal} readOnly />;
  if (!data.transaction) return <Text className="text-sm text-gray-500">This Source Now request is no longer handled in this chat.</Text>;
  return <SourceNowTransactionBox role="customer" requestId={data.transaction.ticket.requestId} readOnlyTx={data.transaction} />;
}

function ChatSheet({ employeeId, threadId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [view, setView] = useState('chat');
  useEffect(() => { setView('chat'); }, [threadId]);
  useEffect(() => {
    setData(null); setError(null);
    if (!threadId) return;
    getEmployeeShopChatMessages(employeeId, threadId).then((res) => setData(res.data)).catch((err) => setError(err.response?.data?.message || 'Failed to load chat'));
  }, [employeeId, threadId]);
  return (
    <BottomSheet open={!!threadId} onClose={onClose} title={data?.thread?.vendorId?.storeName || 'Shop chat'} subtitle="Read-only view. Opening this does not mark anything as read.">
      <View className="flex-row gap-2 mb-3">
        {[['chat', 'Chat'], ['transaction', 'Transaction Box']].map(([key, label]) => (
          <Pressable key={key} onPress={() => setView(key)} className={`flex-1 py-2 rounded-xl items-center ${view === key ? 'bg-[#14161F]' : 'bg-gray-100'}`}>
            <Text className={`text-xs font-bold ${view === key ? 'text-white' : 'text-gray-600'}`}>{label}</Text>
          </Pressable>
        ))}
      </View>
      {view === 'transaction' && threadId ? <ChatTransactionPanel key={threadId} employeeId={employeeId} threadId={threadId} /> : null}
      <View className={view === 'chat' ? 'gap-3' : 'hidden'}>
        {error ? <Text className="text-sm text-red-600">{error}</Text> : null}
        {!data && !error ? <Text className="text-sm text-gray-500">Loading…</Text> : null}
        {data?.messages?.length === 0 ? <Text className="text-sm text-gray-500">No messages.</Text> : null}
        {(data?.messages || []).map((m) => {
          const mine = m.senderType === 'customer';
          return (
            <View key={m._id} className={`max-w-[85%] ${mine ? 'self-end items-end' : 'self-start'}`}>
              <Text className="text-[11px] text-gray-500">{m.senderLabel} · {fmtDate(m.createdAt, true)}</Text>
              <View className={`mt-0.5 px-3 py-2 rounded-xl ${mine ? 'bg-[#D71920]' : m.senderType === 'vendor' ? 'bg-white border border-gray-200' : 'bg-gray-200'}`}>
                <Text className={`text-sm ${mine ? 'text-white' : m.senderType === 'vendor' ? 'text-gray-800' : 'text-gray-700'}`}>{m.message}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}

function OrderSheet({ employeeId, orderId, onClose }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let alive = true;
    setData(null);
    if (!orderId) return undefined;
    getEmployeeOrderDetail(employeeId, orderId).then((res) => alive && setData(res.data)).catch((err) => { toast.error(err.response?.data?.message || 'Failed to load order'); onClose(); });
    return () => { alive = false; };
  }, [employeeId, orderId, onClose]);
  const o = data?.order;
  const p = data?.payment;
  const H = ({ icon: Icon, children }) => <View className="flex-row items-center gap-2 mb-2">{Icon ? <Icon size={14} color="#111827" /> : null}<Text className="text-sm font-semibold text-gray-900">{children}</Text></View>;
  return (
    <BottomSheet open={!!orderId} onClose={onClose} title={`Order ${orderId || ''}`} fullScreen>
      {!data ? <Text className="text-sm text-gray-500">Loading…</Text> : (
        <View className="gap-6">
          <View className="flex-row flex-wrap items-center gap-2"><StatusPill value={o.status} /><Text className="text-sm text-gray-500">Placed {fmtDate(o.createdAt, true)} by <Text className="text-sm font-bold text-gray-800">{data.employee.name}</Text></Text></View>
          <View>
            <H icon={Package}>Products</H>
            <View className="border border-gray-100 rounded-lg">
              {o.items.map((it, i) => (
                <View key={i} className={`flex-row items-center gap-3 p-3 ${i ? 'border-t border-gray-100' : ''}`}>
                  {it.image ? <Image source={{ uri: imageUri(it.image) }} style={{ width: 48, height: 48, borderRadius: 4 }} /> : <View className="w-12 h-12 rounded bg-gray-100 items-center justify-center"><Package size={16} color="#9CA3AF" /></View>}
                  <View className="flex-1"><Text className="font-medium text-gray-900" numberOfLines={1}>{it.name}</Text><Text className="text-xs text-gray-500">{it.quantity} × {money(it.price)}{it.gstRate ? ` + ${it.gstRate}% GST` : ''}</Text></View>
                  <Text className="font-semibold text-gray-900">{money((it.price || 0) * (it.quantity || 0))}</Text>
                </View>
              ))}
            </View>
            <View className="mt-3 px-1">
              <Line k="Subtotal">{money(o.subtotal)}</Line>
              <Line k="Shipping">{o.shipping ? money(o.shipping) : 'Free'}</Line>
              <Line k="Tax">{money(o.tax)}</Line>
              {o.discount > 0 ? <Line k="Discount">{`−${money(o.discount)}`}</Line> : null}
              <View className="border-t border-gray-100 mt-1 pt-1"><Line k="Total"><Text className="text-sm font-bold text-gray-900">{money(o.total)}</Text></Line></View>
            </View>
          </View>
          <View>
            <H icon={DollarSign}>Payment</H>
            <View className="border border-gray-100 rounded-lg p-3">
              <Line k="Method">{humanize(p.method)}</Line>
              <Line k="Status"><StatusPill value={p.status} /></Line>
              <Line k="Paid from wallet">{money(p.walletAmountUsed)}</Line>
              {p.onlineAmount > 0 ? <Line k={p.method === 'cod' ? 'Cash on delivery' : 'Paid online'}>{money(p.onlineAmount)}</Line> : null}
              {p.gateway?.razorpayPaymentId ? <Line k="Transaction ID"><Text className="font-mono text-xs text-gray-900" selectable>{p.gateway.razorpayPaymentId}</Text></Line> : null}
              {p.gateway?.cardNetwork || p.gateway?.cardLast4 ? <Line k="Card">{[p.gateway.cardNetwork, p.gateway.cardLast4 && `•••• ${p.gateway.cardLast4}`].filter(Boolean).join(' ')}</Line> : null}
              {p.gateway?.bankName ? <Line k="Bank">{p.gateway.bankName}</Line> : null}
              {p.gateway?.transactionTime ? <Line k="Paid at">{fmtDate(p.gateway.transactionTime, true)}</Line> : null}
              {p.refund?.totalRefunded > 0 ? <Line k="Refunded">{`${money(p.refund.totalRefunded)}${p.refund.reason ? ` (${p.refund.reason})` : ''}`}</Line> : null}
            </View>
          </View>
          {data.walletTransactions.length ? (
            <View>
              <H icon={CreditCard}>Wallet movements</H>
              <View className="border border-gray-100 rounded-lg">
                {data.walletTransactions.map((t, i) => (
                  <View key={t._id} className={`flex-row items-center justify-between gap-3 p-3 ${i ? 'border-t border-gray-100' : ''}`}>
                    <View className="flex-1"><Text className="text-sm text-gray-800" numberOfLines={1}>{t.description}</Text><Text className="text-xs text-gray-500">{fmtDate(t.createdAt, true)} · balance after {money(t.balanceAfterTransaction)}</Text></View>
                    <Text className={`font-semibold ${t.type === 'credit' ? 'text-green-700' : 'text-red-600'}`}>{t.type === 'credit' ? '+' : '−'}{money(t.amount)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
          <View>
            <H icon={RotateCcw}>Returns</H>
            {!data.returns.length ? <Text className="text-sm text-gray-500">No returns on this order.</Text> : data.returns.map((r) => (
              <View key={r._id} className="border border-gray-100 rounded-lg p-3 mb-2">
                <View className="flex-row items-center justify-between gap-2"><Text className="font-semibold text-gray-900">{r.returnId || r._id.slice(-8)}</Text><StatusPill value={r.status} /></View>
                {r.items.map((it, j) => <Text key={j} className="text-sm text-gray-700 mt-1">{it.name} × {it.quantity}</Text>)}
                <Line k="Refund"><View className="flex-row items-center gap-2"><Text className="text-sm text-gray-900">{money(r.refundAmount)}</Text>{r.refundStatus ? <StatusPill value={r.refundStatus} /> : null}</View></Line>
                <Line k="Refund to">{r.refundDetails?.destination || r.refundDestination || '—'}</Line>
              </View>
            ))}
          </View>
          {o.shippingAddress ? (
            <View>
              <H>Delivery address</H>
              <Text className="text-sm text-gray-700">{o.shippingAddress.name}{'\n'}{o.shippingAddress.address}{'\n'}{[o.shippingAddress.city, o.shippingAddress.state, o.shippingAddress.zipCode].filter(Boolean).join(', ')}</Text>
            </View>
          ) : null}
        </View>
      )}
    </BottomSheet>
  );
}

function AccessPanel({ employee, permissions, onSaved }) {
  const [draft, setDraft] = useState(normalizePermissions(permissions));
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(normalizePermissions(permissions)); }, [permissions]);
  const base = normalizePermissions(permissions);
  const dirty = EMPLOYEE_PERMISSIONS.some((p) => draft[p.key] !== base[p.key]);
  const save = async () => {
    setSaving(true);
    try { const res = await updateEmployeeApi(employee._id, { b2bPermissions: draft }); toast.success('Permissions updated'); onSaved(res.data?.b2bPermissions || draft); }
    catch (err) { toast.error(err.response?.data?.message || 'Failed to update permissions'); } finally { setSaving(false); }
  };
  return (
    <Card className="p-5 gap-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2"><Shield size={16} color="#D71920" /><Text className="text-base font-semibold text-gray-900 dark:text-white">Access &amp; Permissions</Text></View>
          <Text className="text-xs text-gray-500">What {employee.name} may do. Changes apply immediately and are enforced on the server.</Text>
        </View>
        <Pressable onPress={save} disabled={!dirty || saving} className={`px-4 py-2 bg-[#D71920] rounded-lg ${!dirty || saving ? 'opacity-50' : ''}`}><Text className="text-white text-sm font-medium">{saving ? 'Saving…' : 'Save'}</Text></Pressable>
      </View>
      <View className="flex-row flex-wrap gap-y-3">
        {[['Department', employee.department || '—'], ['Designation', employee.designation || '—'], ['Role', employee.b2bRole || 'Staff']].map(([k, v]) => (
          <View key={k} style={{ width: '50%' }}><Text className="text-xs text-gray-500">{k}</Text><Text className="text-sm font-medium text-gray-800 dark:text-gray-200">{v}</Text></View>
        ))}
        <View style={{ width: '50%' }}><Text className="text-xs text-gray-500">Account status</Text><StatusPill value={employee.isActive === false ? 'inactive' : 'active'} /></View>
      </View>
      <View className="gap-2">
        {EMPLOYEE_PERMISSIONS.map((perm) => {
          const toggle = () => setDraft((d) => ({ ...d, [perm.key]: !d[perm.key] }));
          return (
            <Pressable key={perm.key} onPress={toggle} className="flex-row items-start gap-2 p-3 rounded-lg border border-gray-200">
              <View className="mt-0.5"><Checkbox checked={!!draft[perm.key]} onChange={toggle} color="#D71920" accessibilityLabel={perm.label} /></View>
              <View className="flex-1"><Text className="text-sm font-medium text-gray-800 dark:text-gray-200">{perm.label}</Text><Text className="text-[11px] text-gray-500">{perm.description}</Text></View>
            </Pressable>
          );
        })}
      </View>
      <Text className="text-[11px] text-gray-500">Spending limits and wallet allotments are set from the Employees list (Edit / Allot funds).</Text>
    </Card>
  );
}

const Figure = ({ label, value, hint, accent = 'text-gray-900' }) => (
  <View style={{ width: '50%' }} className="pr-3 mb-3">
    <Text className="text-[11px] font-medium text-gray-500 uppercase tracking-wide">{label}</Text>
    <Text className={`text-lg font-bold ${accent} dark:text-white`} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
    {hint ? <Text className="text-[11px] text-gray-500">{hint}</Text> : null}
  </View>
);

/** Port of B2BAdmin/pages/EmployeeProfile.jsx (the web's side drawers are sheets here). */
export function EmployeeProfile() {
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
    setOverview(null); setError(null);
    getEmployeePurchaseOverview(id).then((res) => setOverview(res.data)).catch((err) => setError(err.response?.data?.message || 'Failed to load employee'));
  }, [id]);

  const Back = <Pressable onPress={() => navigate(-1)} className="flex-row items-center gap-2 self-start"><ArrowLeft size={15} color="#4B5563" /><Text className="text-sm text-gray-600">Back</Text></Pressable>;
  if (error) return <B2BShell>{Back}<Card className="p-6"><Text className="text-red-600">{error}</Text></Card></B2BShell>;
  if (!overview) return <B2BShell><Text className="text-sm text-gray-500">Loading…</Text></B2BShell>;

  const { employee: e, stats: s, wallet: w } = overview;
  const ws = overview.walletSummary || {};
  const sp = overview.spending || {};
  const counts = overview.activityCounts || {};
  const hasLimit = sp.monthlyLimit > 0;
  const pct = hasLimit ? Math.min(100, Math.round((sp.spentThisMonth / sp.monthlyLimit) * 100)) : 0;

  return (
    <B2BShell>
      {Back}
      <Card className="p-5 flex-row items-center gap-4">
        <View className="w-14 h-14 rounded-full bg-red-50 items-center justify-center"><Text className="text-[#D71920] font-bold text-lg">{(e.name || '?').split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase()}</Text></View>
        <View className="flex-1 gap-1">
          <View className="flex-row items-center gap-2 flex-wrap"><Text className="text-xl font-bold text-gray-900 dark:text-white">{e.name}</Text><StatusPill value={e.isActive === false ? 'inactive' : 'active'} /></View>
          <View className="flex-row items-center gap-1"><Mail size={12} color="#4B5563" /><Text className="text-sm text-gray-600 flex-1" numberOfLines={1}>{e.email}</Text></View>
          {e.phone ? <View className="flex-row items-center gap-1"><Phone size={12} color="#4B5563" /><Text className="text-sm text-gray-600">{e.phone}</Text></View> : null}
          {e.department || e.designation ? <View className="flex-row items-center gap-1"><Briefcase size={12} color="#4B5563" /><Text className="text-sm text-gray-600">{[e.designation, e.department].filter(Boolean).join(' · ')}</Text></View> : null}
          <Text className="text-xs text-gray-500">Member since {fmtDate(e.createdAt)} · Role: {e.b2bRole || 'Staff'}</Text>
        </View>
      </Card>

      <Card className="p-5">
        <View className="flex-row items-center justify-between gap-3 mb-4 flex-wrap">
          <View className="flex-row items-center gap-2"><CreditCard size={16} color="#D71920" /><Text className="text-base font-semibold text-gray-900 dark:text-white">Financial Overview</Text></View>
          {ws.reconciled === false
            ? <View className="flex-row items-center gap-1"><AlertTriangle size={12} color="#B45309" /><Text className="text-xs text-amber-700">Balance differs from wallet history by {money(ws.difference)}</Text></View>
            : <View className="bg-emerald-50 border border-emerald-200 rounded-md px-2 py-0.5"><Text className="text-xs text-emerald-700">Balance matches wallet history</Text></View>}
        </View>
        {ws.reconciled === false ? <Text className="text-[11px] text-gray-500 mb-3">Nothing has been changed automatically. Please contact PLE support to review this wallet.</Text> : null}
        <View className="flex-row flex-wrap">
          <Figure label="Available balance" value={money(ws.available ?? w.currentBalance)} hint="What the employee can spend now" accent="text-emerald-700" />
          <Figure label="Total allotted" value={money(ws.allotted ?? w.totalAllotted)} hint="Funds given by the company" />
          <Figure label="Wallet used" value={money(ws.used ?? w.totalDebited)} hint="Paid from the wallet" />
          <Figure label="Refunded to wallet" value={money(ws.refunded ?? w.totalRefundedToWallet)} hint={ws.otherCredits ? `+ ${money(ws.otherCredits)} other credits` : undefined} />
          <Figure label="Total spent (net)" value={money(s.netSpent)} hint={`${money(s.grossSpent)} gross − ${money(s.refundedAmount)} refunded`} />
          <Figure label="Monthly spending limit" value={hasLimit ? money(sp.monthlyLimit) : 'Unlimited'} />
          <Figure label="Spent this month" value={money(sp.spentThisMonth)} hint={`${sp.ordersThisMonth || 0} order(s)`} />
          <Figure label="Remaining this month" value={hasLimit ? money(sp.remainingThisMonth) : 'No limit'} accent={hasLimit && sp.remainingThisMonth <= 0 ? 'text-red-600' : 'text-gray-900'} />
          <Figure label="Per-order limit" value={sp.perOrderLimit > 0 ? money(sp.perOrderLimit) : 'Unlimited'} />
        </View>
        {hasLimit ? (
          <View className="mt-2">
            <View className="h-1.5 rounded-full bg-gray-100 overflow-hidden"><View className={`h-full ${pct >= 90 ? 'bg-red-500' : pct >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} /></View>
            <Text className="text-[11px] text-gray-500 mt-1">{pct}% of this month&apos;s limit used</Text>
          </View>
        ) : null}
      </Card>

      <View className="gap-2">
        <Text className="text-base font-semibold text-gray-900 dark:text-white">Activity Overview</Text>
        <StatGrid>
          <StatCard label="Orders placed" icon={ShoppingBag} value={s.placedOrders} hint={`${s.deliveredOrders} delivered · ${s.cancelledOrders} cancelled`} />
          {ACTIVITY_CARDS.map(([key, label, t, type]) => (
            <Pressable key={key} style={{ width: '48%' }} onPress={() => { setTab(t); setActivityType(type || ''); }}>
              <View className="bg-white dark:bg-[#121212] rounded-xl border border-gray-100 p-4">
                <Text className="text-xs font-medium text-gray-500 uppercase tracking-wide" numberOfLines={1}>{label}</Text>
                <Text className="mt-2 text-xl font-bold text-gray-900 dark:text-white">{counts[key] ?? 0}</Text>
                <Text className="mt-0.5 text-xs text-[#D71920]">View</Text>
              </View>
            </Pressable>
          ))}
        </StatGrid>
      </View>

      <AccessPanel employee={e} permissions={overview.permissions || e.b2bPermissions} onSaved={(perms) => setOverview((o) => ({ ...o, permissions: perms }))} />

      <Card>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="border-b border-gray-100">
          {TABS.map(([key, label, Icon]) => (
            <Pressable key={key} onPress={() => { setTab(key); if (key === 'activity') setActivityType(''); }} className={`flex-row items-center gap-2 px-4 py-3 border-b-2 ${tab === key ? 'border-[#D71920]' : 'border-transparent'}`}>
              <Icon size={14} color={tab === key ? '#D71920' : '#6B7280'} /><Text className={`text-sm font-medium ${tab === key ? 'text-[#D71920]' : 'text-gray-500'}`}>{label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        {tab === 'activity' ? <ActivityTab id={id} onOpenOrder={setOpenOrder} onOpenChat={setOpenChat} initialType={activityType} /> : null}
        {tab === 'orders' ? <OrdersTab id={id} onOpenOrder={setOpenOrder} /> : null}
        {tab === 'returns' ? <ReturnsTab id={id} onOpenOrder={setOpenOrder} /> : null}
        {tab === 'wallet' ? <WalletTab id={id} onOpenOrder={setOpenOrder} /> : null}
        {tab === 'rfqs' ? <RFQsTab id={id} /> : null}
        {tab === 'sourceNow' ? <SourceNowTab id={id} /> : null}
        {tab === 'shopChats' ? <ShopChatsTab id={id} onOpenChat={setOpenChat} /> : null}
      </Card>

      <OrderSheet employeeId={id} orderId={openOrder} onClose={closeOrder} />
      <ChatSheet employeeId={id} threadId={openChat} onClose={closeChat} />
    </B2BShell>
  );
}

export default EmployeeProfile;
