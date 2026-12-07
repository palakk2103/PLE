import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { IndianRupee, CreditCard, ArrowUpRight, FileText, CheckCircle, Clock, Lock, RefreshCw, Download } from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { BankDetailsSheet } from '../components/BankDetailsSheet';
import { WithdrawalSheet } from '../components/WithdrawalSheet';
import { Pill, Empty, money, fmtDate, fmtDateTime, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorEarnings, getVendorWallet, getVendorTransactions, getVendorWithdrawals } from '../../modules/Vendor/services/vendorService';

const TABS = [
  { key: 'overview', label: 'Overview', icon: IndianRupee },
  { key: 'wallet', label: 'Wallet', icon: CreditCard },
  { key: 'withdrawals', label: 'Withdrawals', icon: ArrowUpRight },
  { key: 'transactions', label: 'Transactions', icon: FileText },
  { key: 'settlements', label: 'Settlements', icon: CheckCircle },
];

/** Which tab a URL opens (/vendor/earnings/<section>), as the web's getActiveTabFromUrl. */
function tabFromPath(path) {
  if (path.includes('/wallet')) return 'wallet';
  if (path.includes('/withdrawals')) return 'withdrawals';
  if (path.includes('/transactions')) return 'transactions';
  if (path.includes('/settlements') || path.includes('/settlement-history')) return 'settlements';
  if (path.includes('/commission-history')) return 'commission';
  return 'overview';
}

const WD_STATUS = [
  { value: 'all', label: 'All Statuses' }, { value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' },
  { value: 'paid', label: 'Paid' }, { value: 'rejected', label: 'Rejected' },
];
const TX_TYPES = [
  { value: 'all', label: 'All Types' }, { value: 'EARNING_ON_HOLD', label: 'Earning On Hold' }, { value: 'EARNING_CLEARED', label: 'Earning Cleared' },
  { value: 'WITHDRAWAL_REQUEST', label: 'Withdrawal Reserved' }, { value: 'WITHDRAWAL_PAID', label: 'Withdrawal Paid' },
  { value: 'WITHDRAWAL_REJECTED', label: 'Withdrawal Rejected' }, { value: 'RETURN_DEDUCTION', label: 'Return Deduction' },
];
const COMMISSION_STATUS = [
  { value: 'all', label: 'All Statuses' }, { value: 'pending', label: 'Pending' }, { value: 'paid', label: 'Paid' }, { value: 'cancelled', label: 'Cancelled' },
];

const BALANCES = [
  { key: 'available', label: 'Available Balance', note: () => 'Cleared & ready for withdrawal', icon: CheckCircle, box: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/40', text: 'text-emerald-700 dark:text-emerald-400', color: '#059669' },
  { key: 'onHold', label: 'On Hold (Clearance)', note: (s) => `${s.clearanceDays || 7}-day return window`, icon: Clock, box: 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/40', text: 'text-amber-700 dark:text-amber-400', color: '#D97706' },
  { key: 'reserved', label: 'Under Processing', note: () => 'Withdrawal requested', icon: ArrowUpRight, box: 'bg-blue-50 dark:bg-blue-950/30 border-blue-200 dark:border-blue-800/40', text: 'text-blue-700 dark:text-blue-400', color: '#2563EB' },
  { key: 'withdrawn', label: 'Total Paid Out', note: () => 'Settled to bank account', icon: IndianRupee, box: 'bg-purple-50 dark:bg-purple-950/30 border-purple-200 dark:border-purple-800/40', text: 'text-purple-700 dark:text-purple-400', color: '#7E22CE' },
];

function Row({ label, value, valueClass = 'text-gray-800 dark:text-gray-200' }) {
  return (
    <View className="flex-row justify-between gap-3 py-0.5">
      <Text className="text-xs text-gray-500">{label}</Text>
      <Text className={`text-xs font-semibold flex-shrink text-right ${valueClass}`}>{value}</Text>
    </View>
  );
}

function SectionHead({ title, sub, children }) {
  return (
    <View className="gap-2.5">
      <View>
        <Text className="text-base font-bold text-gray-900 dark:text-white">{title}</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">{sub}</Text>
      </View>
      {children ? <View className="flex-row items-center gap-2">{children}</View> : null}
    </View>
  );
}

function ExportBtn({ onPress }) {
  return (
    <Pressable onPress={onPress} className="h-11 px-3 rounded-xl border border-gray-300 dark:border-white/10 flex-row items-center gap-1.5 bg-white dark:bg-white/5">
      <Download size={14} color="#374151" />
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Export</Text>
    </Pressable>
  );
}

const orderLabel = (c) => c.orderDisplayId || (typeof c.orderId === 'object' ? c.orderId?.orderId || c.orderId?._id : c.orderId);

/** Port of Vendor/pages/Earnings (Finance & Earnings, all its tabs). Tables become cards. */
export function VendorEarnings() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const isTab = pathname === '/vendor/earnings';

  const [tab, setTab] = useState(() => tabFromPath(pathname));
  const [commissionStatus, setCommissionStatus] = useState('all');
  const [txType, setTxType] = useState('all');
  const [wdStatus, setWdStatus] = useState('all');
  const [commissions, setCommissions] = useState([]);
  const [settlements, setSettlements] = useState([]);
  const [walletData, setWalletData] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [withdrawals, setWithdrawals] = useState([]);
  const [loading, setLoading] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [bankAlert, setBankAlert] = useState(false);

  useEffect(() => { setTab(tabFromPath(pathname)); }, [pathname]);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const [e, w, t, wd] = await Promise.allSettled([getVendorEarnings(), getVendorWallet(), getVendorTransactions(), getVendorWithdrawals()]);
      if (e.status === 'fulfilled') {
        const d = e.value?.data ?? e.value;
        setCommissions(d?.commissions ?? []);
        setSettlements(d?.settlements ?? []);
      }
      if (w.status === 'fulfilled') setWalletData((w.value?.data ?? w.value) ?? null);
      if (t.status === 'fulfilled') setTransactions((t.value?.data ?? t.value)?.transactions ?? []);
      if (wd.status === 'fulfilled') setWithdrawals((wd.value?.data ?? wd.value)?.withdrawals ?? []);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const filteredCommissions = useMemo(() => (commissionStatus === 'all' ? commissions : commissions.filter((c) => (c.effectiveStatus || c.status) === commissionStatus)), [commissions, commissionStatus]);
  const filteredTx = useMemo(() => (txType === 'all' ? transactions : transactions.filter((t) => t.type === txType)), [transactions, txType]);
  const filteredWd = useMemo(() => (wdStatus === 'all' ? withdrawals : withdrawals.filter((w) => w.status === wdStatus)), [withdrawals, wdStatus]);

  const wallet = walletData?.wallet || {};
  const settings = walletData?.settings || {};
  const bank = walletData?.bankDetailsMasked || {};
  const hasBank = walletData?.bankDetailsConfigured;

  const openWithdraw = () => (hasBank ? setWithdrawOpen(true) : setBankAlert(true));

  return (
    <VendorShell title="Finance & Earnings" back={!isTab} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <Text className="text-xl font-extrabold text-gray-900 dark:text-white">Finance & Earnings</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Manage your wallet balances, track withdrawal requests, clearance periods, and ledger entries</Text>
      </View>

      <View className="flex-row gap-2">
        <Pressable onPress={load} disabled={loading} className="h-10 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 flex-row items-center gap-1.5">
          <RefreshCw size={14} color="#374151" />
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Sync</Text>
        </Pressable>
        <Pressable onPress={() => setBankOpen(true)} className="h-10 px-3 rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-white/5 flex-row items-center gap-1.5">
          <CreditCard size={14} color="#7E22CE" />
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Bank Details</Text>
        </Pressable>
        <Pressable onPress={openWithdraw} className="flex-1 h-10 px-3 rounded-xl bg-purple-600 flex-row items-center justify-center gap-1.5">
          <ArrowUpRight size={15} color="#FFFFFF" />
          <Text className="text-xs font-bold text-white">Withdraw</Text>
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {TABS.map((t) => {
          const active = tab === t.key || (t.key === 'overview' && tab === 'commission');
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} className={`flex-row items-center gap-1.5 px-3.5 h-9 rounded-full border ${active ? 'bg-purple-600 border-purple-600' : 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/10'}`}>
              <t.icon size={14} color={active ? '#FFFFFF' : '#6B7280'} />
              <Text className={`text-xs font-semibold ${active ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>{t.label}</Text>
              {t.key === 'withdrawals' && walletData?.pendingWithdrawalsCount > 0 ? (
                <View className="px-1.5 rounded-full bg-amber-500"><Text className="text-[10px] font-bold text-white">{walletData.pendingWithdrawalsCount}</Text></View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>

      {loading && !walletData ? (
        <Text className="text-center text-xs text-gray-500 py-10">Loading financial records...</Text>
      ) : (
        <>
          {tab === 'overview' || tab === 'wallet' ? (
            <View className="gap-3">
              <View className="flex-row flex-wrap justify-between gap-y-3">
                {BALANCES.map((b) => (
                  <View key={b.key} style={{ width: '48.5%' }} className={`rounded-2xl p-3.5 border ${b.box}`}>
                    <View className="flex-row items-center justify-between mb-1.5">
                      <Text className={`text-[11px] font-bold flex-1 ${b.text}`}>{b.label}</Text>
                      <b.icon size={14} color={b.color} />
                    </View>
                    <Text className={`text-lg font-black ${b.text}`} numberOfLines={1}>{money(wallet[b.key] ?? 0)}</Text>
                    <Text className={`text-[10px] mt-0.5 ${b.text}`}>{b.note(settings)}</Text>
                  </View>
                ))}
              </View>
              <View className="p-4 rounded-2xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-3">
                <View className="flex-row gap-3">
                  <View className="p-2.5 bg-purple-100 dark:bg-purple-900/40 rounded-xl self-start"><Lock size={18} color="#7E22CE" /></View>
                  <View className="flex-1">
                    <Text className="text-sm font-bold text-gray-900 dark:text-white">Payout Details & Clearance Policy</Text>
                    {hasBank ? (
                      <Text className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Configured for: <Text className="font-bold">{bank.bankName || 'Bank'}</Text> ({bank.maskedAccountNumber || bank.upiId})</Text>
                    ) : (
                      <Text className="text-xs text-amber-600 font-semibold mt-0.5">No bank account configured. Please add bank details to receive payouts.</Text>
                    )}
                    <Text className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Clearance period: <Text className="font-bold">{settings.clearanceDays || 7} days</Text> post-delivery • Min. withdrawal: <Text className="font-bold">{money(settings.minWithdrawalAmount || 500)}</Text></Text>
                  </View>
                </View>
                <View className="flex-row gap-2">
                  <Pressable onPress={() => setBankOpen(true)} className="flex-1 h-10 rounded-xl bg-purple-50 dark:bg-purple-900/30 items-center justify-center">
                    <Text className="text-xs font-bold text-purple-600 dark:text-purple-300">{hasBank ? 'Edit Bank Details' : 'Setup Bank Details'}</Text>
                  </Pressable>
                  <Pressable onPress={openWithdraw} className="flex-1 h-10 rounded-xl bg-purple-600 items-center justify-center">
                    <Text className="text-xs font-bold text-white">Withdraw Now</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ) : null}

          {tab === 'withdrawals' ? (
            <View className="gap-3">
              <SectionHead title="Withdrawal Requests" sub="History of requested payouts and bank transfer tracking">
                <View className="flex-1"><Select value={wdStatus} onChange={setWdStatus} options={WD_STATUS} title="Status" /></View>
                <Pressable onPress={openWithdraw} className="h-11 px-3 rounded-xl bg-purple-600 items-center justify-center"><Text className="text-xs font-bold text-white">+ New</Text></Pressable>
              </SectionHead>
              {filteredWd.length ? filteredWd.map((w) => (
                <View key={w._id} className="p-3.5 rounded-xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1">
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="font-mono font-bold text-purple-600 dark:text-purple-400 text-xs" style={{ fontFamily: 'monospace' }}>{w.withdrawalId}</Text>
                    <Pill label={w.status} tone={w.status === 'paid' ? 'green' : w.status === 'approved' ? 'blue' : w.status === 'rejected' ? 'red' : 'yellow'} />
                  </View>
                  <Row label="Requested" value={fmtDate(w.createdAt)} />
                  <Row label="Amount" value={money(w.requestedAmount)} valueClass="text-gray-900 dark:text-white font-bold" />
                  <Row label="Destination" value={`${w.bankDetailsSnapshot?.bankName || 'Bank'} ${w.bankDetailsSnapshot?.maskedAccountNumber || w.bankDetailsSnapshot?.upiId || ''}`} />
                  <Row label="Reference / UTR" value={w.utr || '—'} valueClass={w.utr ? 'text-emerald-600 font-bold' : 'text-gray-400'} />
                  {w.rejectionReason ? <Text className="text-xs text-red-500">Rejected: {w.rejectionReason}</Text> : (w.adminNotes || w.vendorNotes) ? <Text className="text-xs text-gray-500">{w.adminNotes || w.vendorNotes}</Text> : null}
                </View>
              )) : <Empty title="No withdrawal requests found" body="When you request a payout from your available balance, it will appear here." />}
            </View>
          ) : null}

          {tab === 'transactions' ? (
            <View className="gap-3">
              <SectionHead title="Financial Ledger & Transactions" sub="Immutable record of all earnings, clearances, reservations, and payouts">
                <View className="flex-1"><Select value={txType} onChange={setTxType} options={TX_TYPES} title="Type" /></View>
                <ExportBtn onPress={() => shareCsv(filteredTx, [
                  { label: 'Date', accessor: (r) => new Date(r.createdAt).toLocaleString() },
                  { label: 'Type', accessor: (r) => r.type },
                  { label: 'Amount', accessor: (r) => r.amount },
                  { label: 'Description', accessor: (r) => r.description },
                  { label: 'Reference', accessor: (r) => r.referenceNumber || r.referenceId },
                ], 'vendor-transactions')} />
              </SectionHead>
              {filteredTx.length ? filteredTx.map((tx) => {
                const credit = tx.type === 'EARNING_CLEARED' || tx.type === 'WITHDRAWAL_REJECTED';
                const hold = tx.type === 'EARNING_ON_HOLD';
                const tone = tx.type.includes('PAID') ? 'green' : tx.type.includes('CLEARED') ? 'blue' : tx.type.includes('REJECTED') || tx.type.includes('DEDUCTION') ? 'red' : 'yellow';
                return (
                  <View key={tx._id} className="p-3.5 rounded-xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1.5">
                    <View className="flex-row items-center justify-between">
                      <Pill label={tx.type} tone={tone} />
                      <Text className={`font-bold text-sm ${credit ? 'text-emerald-600' : hold ? 'text-amber-600' : 'text-gray-900 dark:text-white'}`}>{credit ? '+' : hold ? '•' : '-'}{money(tx.amount)}</Text>
                    </View>
                    {tx.description ? <Text className="text-xs text-gray-700 dark:text-gray-300">{tx.description}</Text> : null}
                    <View className="flex-row justify-between">
                      <Text className="text-[11px] text-gray-500">{fmtDateTime(tx.createdAt)}</Text>
                      <Text className="text-[11px] text-purple-600">{tx.referenceNumber || (tx.referenceId ? String(tx.referenceId).slice(-6) : '—')}</Text>
                    </View>
                    <Text className="text-[11px] text-gray-500">Avail: {money(tx.balanceSnapshot?.available || 0)} | Hold: {money(tx.balanceSnapshot?.onHold || 0)}</Text>
                  </View>
                );
              }) : <Empty title="No transactions recorded yet" body="All ledger events such as orders, clearances, and payouts will appear here." />}
            </View>
          ) : null}

          {tab === 'settlements' ? (
            <View className="gap-3">
              <SectionHead title="Settlement Records" sub="Record of completed bank payouts with bank UTR and references">
                <ExportBtn onPress={() => shareCsv(settlements, [
                  { label: 'Date', accessor: (r) => new Date(r.createdAt).toLocaleDateString() },
                  { label: 'Amount', accessor: (r) => r.amount },
                  { label: 'Method', accessor: (r) => r.paymentMethod },
                  { label: 'UTR', accessor: (r) => r.utr || r.transactionId },
                  { label: 'Status', accessor: (r) => r.status },
                ], 'vendor-settlements')} />
              </SectionHead>
              {settlements.length ? settlements.map((s) => (
                <View key={s._id || s.id} className="p-3.5 rounded-xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1">
                  <View className="flex-row items-center justify-between mb-1">
                    <Text className="font-bold text-emerald-600 text-base">{money(s.amount)}</Text>
                    <Pill label={s.status || 'completed'} tone={s.status === 'failed' ? 'red' : 'green'} />
                  </View>
                  <Row label="Date Paid" value={fmtDate(s.paidAt || s.createdAt)} />
                  <Row label="Method" value={String(s.paymentMethod || '').replace(/_/g, ' ').toUpperCase() || '—'} />
                  <Row label="UTR / Bank Ref" value={s.utr || s.transactionId || '—'} />
                  {s.notes ? <Text className="text-xs text-gray-500">{s.notes}</Text> : null}
                </View>
              )) : <Empty title="No settlement records yet" body="Settlements will be recorded once your withdrawal requests are transferred by admin." />}
            </View>
          ) : null}

          {tab === 'overview' || tab === 'commission' ? (
            <View className="gap-3">
              <SectionHead title="Order Commission History" sub="Itemized breakdown of earnings and platform commissions per order">
                <View className="flex-1"><Select value={commissionStatus} onChange={setCommissionStatus} options={COMMISSION_STATUS} title="Status" /></View>
                <ExportBtn onPress={() => shareCsv(filteredCommissions, [
                  { label: 'Order', accessor: orderLabel },
                  { label: 'Date', accessor: (r) => new Date(r.createdAt).toLocaleDateString() },
                  { label: 'Subtotal', accessor: (r) => money(r.subtotal) },
                  { label: 'Commission', accessor: (r) => money(r.commission) },
                  { label: 'Your Earnings', accessor: (r) => money(r.vendorEarnings) },
                  { label: 'Status', accessor: (r) => r.status },
                ], 'vendor-commissions')} />
              </SectionHead>
              {filteredCommissions.length ? filteredCommissions.map((c) => {
                const st = c.effectiveStatus || c.status;
                return (
                  <View key={c._id ?? c.id} className="p-3.5 rounded-xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1">
                    <View className="flex-row items-center gap-2 flex-wrap mb-1">
                      <Text className="font-bold text-gray-900 dark:text-white text-sm">{orderLabel(c)}</Text>
                      <Pill label={st} tone={st === 'paid' ? 'green' : st === 'pending' ? 'yellow' : 'red'} />
                      {c.clearanceStatus ? <Pill label={c.clearanceStatus} tone="purple" /> : null}
                    </View>
                    <Row label="Date" value={fmtDate(c.createdAt)} />
                    <Row label="Subtotal" value={money(c.subtotal)} />
                    <Row label={`Commission (${c.commissionRate}%)`} value={`-${money(c.commission)}`} valueClass="text-red-500" />
                    <Row label="Net Seller Earnings" value={money(c.vendorEarnings)} valueClass="text-emerald-600 font-bold" />
                    <Pressable onPress={() => navigate(`/vendor/orders/${c.orderRef || (typeof c.orderId === 'object' ? c.orderId?.orderId || c.orderId?._id : c.orderId)}`)} className="self-start mt-1.5 px-3 py-1.5 rounded-lg bg-purple-600">
                      <Text className="text-xs font-semibold text-white">View Order</Text>
                    </Pressable>
                  </View>
                );
              }) : <Empty title="No commission records found" body="Commissions will appear here once orders are placed for your products." />}
            </View>
          ) : null}
        </>
      )}

      <WithdrawalSheet
        open={withdrawOpen}
        onClose={() => setWithdrawOpen(false)}
        walletData={walletData}
        onSuccess={load}
        onOpenBank={() => { setWithdrawOpen(false); setBankOpen(true); }}
      />
      <BankDetailsSheet open={bankOpen} onClose={() => setBankOpen(false)} onUpdated={load} />
      <ConfirmSheet
        open={bankAlert}
        title="Bank Details Required"
        message="You can't send a withdrawal request yet! You haven't saved a Bank Account Number or UPI ID yet. The admin needs your bank details to transfer payouts."
        confirmLabel="Add Bank Details Now"
        onConfirm={() => { setBankAlert(false); setBankOpen(true); }}
        onCancel={() => setBankAlert(false)}
      />
    </VendorShell>
  );
}

export default VendorEarnings;
