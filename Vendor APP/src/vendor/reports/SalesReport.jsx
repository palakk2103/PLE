import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronUp, Info, Layers, Inbox, ShoppingBag, FileText } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { DateInput } from '../../kit/DateInput';
import { ChipTabs } from '../../kit/ChipTabs';
import { StatGrid } from '../../kit/StatTile';
import { VendorShell } from '../layout/VendorShell';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';

/**
 * Port of Vendor/pages/salesReport/VendorSalesReport.jsx (shared/components/salesReport/SalesReport.jsx,
 * role "seller"): the seller's sales by category (§14) and the consolidated total, from GET /vendor/sales-report.
 * Every figure is computed by the backend; this screen only presents it.
 */
const API = '/vendor/sales-report';
const CATS = [
  { key: 'REGULAR', label: 'Regular eStore', icon: ShoppingBag },
  { key: 'SINGLE_RFQ', label: 'Single-item RFQ', icon: FileText },
  { key: 'MULTI_RFQ', label: 'Multi-item RFQ', icon: Layers },
  { key: 'SOURCENOW', label: 'SourceNow', icon: Inbox },
];
const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.key, c.label]));
const STATUSES = ['pending', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled', 'returned'];
const STATE = {
  sale: ['Sale', 'bg-green-100', 'text-green-800'],
  pending: ['Payment pending', 'bg-amber-100', 'text-amber-800'],
  failed: ['Payment failed', 'bg-red-100', 'text-red-800'],
  cancelled: ['Cancelled', 'bg-gray-200', 'text-gray-700'],
  returned: ['Returned', 'bg-gray-200', 'text-gray-700'],
  refunded: ['Refunded', 'bg-gray-200', 'text-gray-700'],
};
const errMsg = (e) => e?.response?.data?.message || e?.message || 'Something went wrong';
const money = (n) => formatPrice(Math.round(Number(n || 0) * 100) / 100);
const day = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-');
const label = (s) => String(s || '').replace(/_/g, ' ');

const Card = ({ title, children, testID }) => (
  <View testID={testID} className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-1">
    {title ? <Text className="font-black text-gray-900 dark:text-white mb-1">{title}</Text> : null}
    {children}
  </View>
);
const Row = ({ k, v, strong, hint }) => (
  <View className="flex-row justify-between items-start gap-3 py-1">
    <View className="flex-1">
      <Text className="text-sm text-gray-600 dark:text-gray-300">{k}</Text>
      {hint ? <Text className="text-[11px] text-gray-400">{hint}</Text> : null}
    </View>
    <Text className={`text-sm ${strong ? 'font-black text-gray-900 dark:text-white' : 'font-bold text-gray-800 dark:text-gray-100'}`}>{String(v)}</Text>
  </View>
);
const Chips = ({ items, value, onChange }) => (
  <ChipTabs items={items} activeKey={value} onSelect={onChange} />
);

export function VendorSalesReport() {
  const [filters, setFilters] = useState({ from: '', to: '', category: '', status: '' });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [showPolicy, setShowPolicy] = useState(false);
  const [state, setState] = useState('');
  const [tx, setTx] = useState({ items: [], page: 1, pages: 1, total: 0 });
  const [txLoading, setTxLoading] = useState(false);

  const query = useCallback((extra = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...extra })) if (v) p.set(k, String(v));
    return p.toString();
  }, [filters]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get(`${API}?${query()}`);
      setData(r.data);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, [query]);

  const loadTx = useCallback(async (page = 1) => {
    setTxLoading(true);
    try {
      const r = await api.get(`${API}/transactions?${query({ state, page, limit: 15 })}`);
      setTx((prev) => ({ ...r.data, items: page === 1 ? r.data.items : [...prev.items, ...r.data.items] }));
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setTxLoading(false);
    }
  }, [query, state]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadTx(1); }, [loadTx]);

  const set = (k) => (v) => setFilters((f) => ({ ...f, [k]: v }));

  return (
    <VendorShell title="Sales Report">
      <View className="gap-4" testID="sales-report">
        <Text className="text-sm text-gray-500">All your sales through PLE: regular orders, single-item and multi-item RFQs, and SourceNow. Each category is shown separately and included in your total.</Text>

        <Card testID="sales-filters">
          <View className="flex-row gap-2">
            <View className="flex-1"><Text className="text-xs font-bold text-gray-500 mb-1">From</Text><DateInput value={filters.from} onChange={set('from')} clearable /></View>
            <View className="flex-1"><Text className="text-xs font-bold text-gray-500 mb-1">To</Text><DateInput value={filters.to} onChange={set('to')} clearable /></View>
          </View>
          <Text className="text-xs font-bold text-gray-500 mt-2">Category</Text>
          <Chips value={filters.category || 'ALL'} onChange={(k) => set('category')(k === 'ALL' ? '' : k)} items={[{ key: 'ALL', label: 'All' }, ...CATS.map((c) => ({ key: c.key, label: c.label }))]} />
          <Text className="text-xs font-bold text-gray-500 mt-2">Order status</Text>
          <Chips value={filters.status || 'ALL'} onChange={(k) => set('status')(k === 'ALL' ? '' : k)} items={[{ key: 'ALL', label: 'All' }, ...STATUSES.map((s) => ({ key: s, label: label(s) }))]} />
        </Card>

        {!data ? <Spinner color="#7B0A0A" size={20} /> : (
          <>
            <View testID="tile-total" className="rounded-2xl p-4 bg-[#7B0A0A]">
              <Text className="text-xs font-bold text-white/80 uppercase">Total seller sales</Text>
              <Text className="text-2xl font-black text-white mt-1">{money(data.totalSales.gross)}</Text>
              <Text className="text-xs text-white/80 mt-1">{data.totalSales.count} sales · taxable {money(data.totalSales.taxable)} · GST {money(data.totalSales.gst)}</Text>
              {loading ? <Text className="text-xs text-white/70 mt-1">Updating…</Text> : null}
            </View>
            <StatGrid tiles={CATS.map((c) => ({
              key: c.key, label: c.label, icon: c.icon, value: money(data.categories[c.key].gross),
              hint: `${data.categories[c.key].count} sale${data.categories[c.key].count === 1 ? '' : 's'}`,
            }))} />

            <Card title="Orders and payments" testID="panel-payments">
              <Row k="Orders (all states)" v={data.counts.orders} />
              <Row k="Sales (payment confirmed)" v={data.counts.sales} />
              <Row k="Completed (delivered)" v={data.counts.completed} />
              <Row k="Successful payments" v={money(data.payments.successful)} strong />
              <Row k="Pending payments" v={money(data.payments.pending)} hint="Not counted in sales until paid" />
              <Row k="Received against pending" v={money(data.payments.pendingReceived)} hint="e.g. a SourceNow advance" />
              <Row k="Failed payments" v={data.payments.failedCount} hint="Never counted" />
            </Card>
            <Card title="Refunds and cancellations" testID="panel-refunds">
              <Row k="Refunded" v={money(data.refundsAndCancellations.refunded)} strong />
              <Row k="Cancelled" v={`${data.counts.cancelled} · ${money(data.refundsAndCancellations.cancelledValue)}`} />
              <Row k="Returned" v={`${data.counts.returned} · ${money(data.refundsAndCancellations.returnedValue)}`} />
            </Card>
            <Card title="Charges and settlement" testID="panel-settlement">
              <Row k="Platform fee (commission)" v={money(data.charges.platformFee)} />
              <Row k="Payment gateway charges" v={money(data.charges.gatewayFee)} hint={`incl. GST ${money(data.charges.gatewayTax)}; not deducted from your payouts`} />
              <Row k="Your net settlement" v={money(data.settlement.sellerNet)} strong />
              <Row k="· awaiting delivery" v={money(data.settlement.awaitingDelivery)} />
              <Row k="· on hold (return window)" v={money(data.settlement.onHold)} />
              <Row k="· cleared for payout" v={money(data.settlement.cleared)} />
              <Row k="· settled" v={money(data.settlement.settled)} />
              {data.wallet ? <Row k="Wallet: available / withdrawn" v={`${money(data.wallet.available)} / ${money(data.wallet.withdrawn)}`} /> : null}
              {data.charges.salesWithoutCommissionRecord > 0 ? (
                <Text className="text-xs text-amber-700 mt-1">{data.charges.salesWithoutCommissionRecord} older sale(s) have no commission record, so their fee and net are not included above.</Text>
              ) : null}
            </Card>

            <Pressable onPress={() => setShowPolicy((s) => !s)} className="flex-row items-center gap-2" testID="policy-toggle">
              <Info size={15} color="#7B0A0A" />
              <Text className="text-sm font-bold text-[#7B0A0A]">How sales are counted</Text>
              {showPolicy ? <ChevronUp size={15} color="#7B0A0A" /> : <ChevronDown size={15} color="#7B0A0A" />}
            </Pressable>
            {showPolicy ? (
              <Card>
                {(data.policy || []).map((p) => <Text key={p} className="text-sm text-gray-700 dark:text-gray-300">• {p}</Text>)}
              </Card>
            ) : null}

            <Card title={`Transactions (${tx.total})`} testID="sales-transactions">
              <Chips value={state || 'ALL'} onChange={(k) => setState(k === 'ALL' ? '' : k)} items={[{ key: 'ALL', label: 'All' }, ...Object.entries(STATE).map(([k, v]) => ({ key: k, label: v[0] }))]} />
              {!tx.items.length && !txLoading ? <Text className="text-sm text-gray-400 py-4 text-center">No transactions for these filters.</Text> : null}
              {tx.items.map((r) => {
                const [sl, bg, fg] = STATE[r.state] || STATE.pending;
                return (
                  <View key={`${r.orderMongoId}-${r.sellerId}`} className="border-t border-gray-100 dark:border-zinc-800 pt-3 mt-2 gap-1">
                    <View className="flex-row justify-between items-center">
                      <Text className="font-bold text-gray-900 dark:text-white">{r.orderId}</Text>
                      <Text className="font-black text-gray-900 dark:text-white">{money(r.gross)}</Text>
                    </View>
                    <Text className="text-xs text-gray-500">{day(r.createdAt)} · {CAT_LABEL[r.category]} · {label(r.orderStatus)}</Text>
                    <View className="flex-row items-center gap-2 flex-wrap">
                      <View className={`px-2 py-0.5 rounded-full ${bg}`}><Text className={`text-[10px] font-bold ${fg}`}>{sl}</Text></View>
                      <Text className="text-xs text-gray-500">GST {money(r.gst)}</Text>
                      {r.platformFee != null ? <Text className="text-xs text-gray-500">fee {money(r.platformFee)} · net {money(r.sellerNet)}</Text> : null}
                      {r.state === 'pending' && r.received > 0 ? <Text className="text-xs text-gray-500">received {money(r.received)}</Text> : null}
                    </View>
                  </View>
                );
              })}
              {txLoading ? <Spinner color="#7B0A0A" size={20} /> : null}
              {!txLoading && tx.page < tx.pages ? (
                <Pressable onPress={() => loadTx(tx.page + 1)} className="items-center py-3 mt-2 border border-gray-300 rounded-xl">
                  <Text className="text-sm font-bold text-gray-700 dark:text-gray-200">Load more</Text>
                </Pressable>
              ) : null}
            </Card>
          </>
        )}
      </View>
    </VendorShell>
  );
}

export default VendorSalesReport;
