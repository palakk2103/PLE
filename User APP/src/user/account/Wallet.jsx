import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { TrendingUp, TrendingDown, PlusCircle, Download, Filter, XCircle, Info, ArrowLeft, Activity, Briefcase, Send, Clock, CheckCircle, Slash } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { Select } from '../../kit/form';
import { useWalletStore } from '../../shared/store/walletStore';
import { useAuthStore } from '../../shared/store/authStore';
import api from '../../shared/utils/api';
import { openRazorpayCheckout } from '../../services/payments';
import { shareTextFile } from '../../services/files';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const fmt = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const CATEGORIES = [
  { value: 'all', label: 'All Transactions' }, { value: 'recharge', label: 'Recharges' }, { value: 'order_payment', label: 'Order Payments' },
  { value: 'refund', label: 'Refunds' }, { value: 'cashback', label: 'Cashback' },
  { value: 'admin_credit', label: 'Admin Adjustment Credits' }, { value: 'admin_debit', label: 'Admin Adjustment Debits' },
];
const REQ_STATUS = {
  pending: { label: 'Pending', box: 'bg-amber-50 border-amber-200', text: 'text-amber-700', color: '#B45309', Icon: Clock },
  approved: { label: 'Approved', box: 'bg-green-50 border-green-200', text: 'text-green-700', color: '#15803D', Icon: CheckCircle },
  rejected: { label: 'Rejected', box: 'bg-red-50 border-red-200', text: 'text-red-700', color: '#B91C1C', Icon: XCircle },
  cancelled: { label: 'Cancelled', box: 'bg-gray-50 border-gray-200', text: 'text-gray-600', color: '#4B5563', Icon: Slash },
};

/** UserApp/components/B2B/EmployeeWalletRequests: an employee asks the company admin for funds. */
function EmployeeWalletRequests({ onBalance }) {
  const [data, setData] = useState(null);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try {
      const res = await api.get('/b2b-user/employee/wallet-requests');
      const d = res?.data ?? res;
      setData(d);
      if (typeof d?.walletBalance === 'number') onBalance?.(d.walletBalance);
    } catch { setData({ requests: [] }); }
  }, [onBalance]);
  useEffect(() => { load(); }, [load]);

  const submit = async () => {
    if (busy) return;
    const n = Number(amount);
    if (!(n > 0)) { toast.error('Enter an amount.'); return; }
    if (reason.trim().length < 5) { toast.error('Tell your admin what the money is for (at least 5 characters).'); return; }
    setBusy(true);
    try {
      await api.post('/b2b-user/employee/wallet-requests', { amount: n, reason: reason.trim() });
      toast.success('Request sent to your company admin.');
      setAmount(''); setReason(''); load();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not send the request.');
    } finally { setBusy(false); }
  };
  const cancel = async (id) => {
    try { await api.post(`/b2b-user/employee/wallet-requests/${id}/cancel`); toast.success('Request cancelled.'); }
    catch (err) { toast.error(err?.response?.data?.message || 'Could not cancel.'); }
    load();
  };
  const requests = data?.requests || [];
  const atLimit = (data?.pendingCount || 0) >= (data?.maxPending || 3);

  return (
    <View className="bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 rounded-2xl p-5 gap-4">
      <View>
        <Text className="font-semibold text-slate-800 dark:text-white">Request funds</Text>
        <Text className="text-xs text-slate-500">Your company admin will approve or reject this. You&apos;ll get a notification either way.</Text>
      </View>
      <View className="gap-3">
        <View className="flex-row items-center border border-slate-200 rounded-xl px-3">
          <Text className="text-slate-400 text-sm">₹</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Amount" placeholderTextColor="#94A3B8" className="flex-1 py-2.5 pl-2 text-sm text-slate-800 dark:text-white" />
        </View>
        <TextInput value={reason} onChangeText={setReason} maxLength={500} placeholder="What is it for? e.g. Printer toner for the Pune office" placeholderTextColor="#94A3B8" className="px-3 py-2.5 border border-slate-200 rounded-xl text-sm text-slate-800 dark:text-white" />
        <Pressable onPress={submit} disabled={busy || atLimit} className={`flex-row items-center justify-center gap-2 bg-[#7B0A0A] py-2.5 rounded-xl ${busy || atLimit ? 'opacity-50' : ''}`}>
          <Send size={14} color="#FFFFFF" />
          <Text className="text-white font-semibold text-sm">{busy ? 'Sending…' : atLimit ? `You have ${data?.pendingCount} pending requests` : 'Send request'}</Text>
        </Pressable>
      </View>
      {requests.length ? (
        <View className="border-t border-slate-100">
          {requests.slice(0, 10).map((r) => {
            const s = REQ_STATUS[r.status] || REQ_STATUS.pending;
            return (
              <View key={r.id} className="py-3 flex-row items-start justify-between gap-3 border-b border-slate-100">
                <View className="flex-1">
                  <Text className="text-sm font-semibold text-slate-800 dark:text-white">
                    {inr(r.amount)}
                    {r.status === 'approved' && r.approvedAmount !== r.amount ? <Text className="text-xs font-medium text-green-700"> · {inr(r.approvedAmount)} approved</Text> : null}
                  </Text>
                  <Text className="text-xs text-slate-500">{r.reason}</Text>
                  {r.decisionNote ? <Text className="text-xs text-slate-600 mt-0.5">Admin: {r.decisionNote}</Text> : null}
                  <Text className="text-[11px] text-slate-400 mt-0.5">{r.requestNumber} · {fmt(r.createdAt)}</Text>
                </View>
                <View className="items-end gap-1">
                  <View className={`flex-row items-center gap-1 px-2 py-0.5 rounded-md border ${s.box}`}><s.Icon size={11} color={s.color} /><Text className={`text-xs font-semibold ${s.text}`}>{s.label}</Text></View>
                  {r.status === 'pending' ? <Pressable onPress={() => cancel(r.id)}><Text className="text-xs text-slate-500 underline">Cancel</Text></Pressable> : null}
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

/** Port of UserApp/pages/Wallet.jsx (business wallet). The CSV statement opens the share sheet. */
export function Wallet() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { balance, totalCredit, totalDebit, isFrozen, transactions, settings, pagination, isLoading, fetchWallet, fetchTransactions, fetchWalletSettings, rechargeWallet, verifyRechargePayment } = useWalletStore();
  const [rechargeAmount, setRechargeAmount] = useState('');
  const [category, setCategory] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [showRecharge, setShowRecharge] = useState(false);
  const [processing, setProcessing] = useState(false);
  const isEmployee = user?.role === 'b2bEmployee';
  const [liveEmployeeBalance, setLiveEmployeeBalance] = useState(null);

  useEffect(() => { fetchWallet(); fetchWalletSettings(); fetchTransactions(1, 10, 'all'); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const changeCategory = (cat) => { setCategory(cat); setCurrentPage(1); fetchTransactions(1, 10, cat); };
  const changePage = (p) => { setCurrentPage(p); fetchTransactions(p, 10, category); };

  const handleRecharge = async () => {
    const amount = parseFloat(rechargeAmount);
    if (Number.isNaN(amount) || amount <= 0) { toast.error('Please enter a valid positive amount'); return; }
    if (amount < settings.minRecharge) { toast.error(`Minimum recharge amount is ₹${settings.minRecharge}`); return; }
    if (amount > settings.maxRecharge) { toast.error(`Maximum recharge amount is ₹${settings.maxRecharge}`); return; }
    setProcessing(true);
    const res = await rechargeWallet(amount);
    if (!res.success) { toast.error(res.error?.message || 'Failed to create recharge order.'); setProcessing(false); return; }
    const { id: orderId, amount: rzpAmount, key } = res.data;
    let payment;
    try {
      payment = await openRazorpayCheckout({
        key, amount: rzpAmount, currency: 'INR', order_id: orderId,
        name: 'Peoples League Of Electronics', description: 'B2B Wallet Recharge',
        prefill: { name: user?.name || '', email: user?.email || '', contact: user?.phone || '' },
      });
    } catch (err) {
      toast.error(err?.cancelled ? 'Recharge payment cancelled.' : err?.message || 'Payment failed');
      setProcessing(false);
      return;
    }
    const tid = toast.loading('Verifying transaction...');
    const verifyRes = await verifyRechargePayment({
      razorpay_payment_id: payment.razorpay_payment_id,
      razorpay_order_id: payment.razorpay_order_id,
      razorpay_signature: payment.razorpay_signature,
      amount,
    });
    toast.dismiss(tid);
    if (verifyRes.success) {
      toast.success('Wallet recharged successfully!');
      setShowRecharge(false); setRechargeAmount('');
      fetchTransactions(1, 10, category);
    } else {
      toast.error(verifyRes.error || 'Payment verification failed.');
    }
    setProcessing(false);
  };

  const downloadStatement = async () => {
    if (!transactions?.length) { toast.error('No transactions to export.'); return; }
    let csv = 'Transaction ID,Date,Type,Category,Amount,Balance After,Description\n';
    transactions.forEach((tx) => {
      csv += `"${tx._id}","${new Date(tx.createdAt).toLocaleDateString()}","${tx.type}","${tx.transactionCategory}",${tx.amount},${tx.balanceAfterTransaction},"${tx.description}"\n`;
    });
    try { await shareTextFile(csv, `wallet_statement_${Date.now()}.csv`); toast.success('Statement ready'); }
    catch { toast.error('Could not export the statement.'); }
  };

  const shownBalance = isEmployee ? (liveEmployeeBalance ?? user?.b2bWalletBalance ?? 0) : balance;

  return (
    <Screen className="bg-slate-50 dark:bg-black">
      <View className="bg-white dark:bg-zinc-950 border-b border-slate-100 dark:border-zinc-800 px-4 py-4 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#334155" /></Pressable>
        <Text className="font-semibold text-lg text-slate-800 dark:text-white">Business Wallet</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 48 }}>
        <LinearGradient colors={['#4A0404', '#7B0A0A']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 24, overflow: 'hidden' }}>
          <View className="absolute -top-10 -right-10 w-32 h-32 bg-white/10 rounded-full" />
          <View className="flex-row justify-between items-start">
            <View className="flex-1">
              <Text className="text-xs text-red-100 font-medium tracking-wider uppercase mb-1">{isEmployee ? 'Employee Allotted Balance' : 'Company Wallet Balance'}</Text>
              <Text className="text-4xl font-extrabold text-white">₹{Number(shownBalance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
            </View>
            <View className="bg-white/20 p-2.5 rounded-2xl"><Briefcase size={24} color="#FFFFFF" /></View>
          </View>
          {isFrozen ? (
            <View className="mt-4 flex-row items-center gap-2 bg-red-500/30 border border-red-500/20 px-3 py-2 rounded-xl">
              <Info size={16} color="#FEE2E2" /><Text className="text-red-100 text-xs flex-1">Wallet is frozen. Recharge and deductions are disabled.</Text>
            </View>
          ) : null}
          {user?.role === 'b2bAdmin' && !isFrozen ? (
            <Pressable onPress={() => setShowRecharge(true)} className="mt-6 flex-row items-center justify-center gap-2 bg-white py-3.5 px-4 rounded-2xl">
              <PlusCircle size={20} color="#7B0A0A" /><Text className="text-[#7B0A0A] font-semibold">Add Money</Text>
            </Pressable>
          ) : null}
          {isEmployee ? (
            <View className="mt-4 border-t border-white/10 pt-3 flex-row justify-between gap-2">
              <Text className="text-red-100/90 text-xs">Monthly Limit: {Number(user?.b2bSpendingLimit) > 0 ? `₹${Number(user.b2bSpendingLimit).toLocaleString('en-IN')}` : 'Unlimited'}</Text>
              <Text className="text-red-100/90 text-xs">Need more? Request funds below.</Text>
            </View>
          ) : null}
        </LinearGradient>

        {isEmployee ? <EmployeeWalletRequests onBalance={setLiveEmployeeBalance} /> : null}

        <View className="flex-row gap-4">
          {[[TrendingUp, 'bg-emerald-50', '#059669', 'Total Received', totalCredit], [TrendingDown, 'bg-rose-50', '#E11D48', 'Total Spent', totalDebit]].map(([Icon, bg, color, label, v]) => (
            <View key={label} className="flex-1 bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 rounded-2xl p-4 flex-row items-center gap-3">
              <View className={`${bg} p-2.5 rounded-xl`}><Icon size={20} color={color} /></View>
              <View className="flex-1">
                <Text className="text-slate-400 text-xs font-medium">{label}</Text>
                <Text className="font-semibold text-slate-800 dark:text-white text-sm">₹{Number(v || 0).toLocaleString('en-IN')}</Text>
              </View>
            </View>
          ))}
        </View>

        <View className="gap-4">
          <View className="flex-row justify-between items-center">
            <View className="flex-row items-center gap-2"><Activity size={16} color="#94A3B8" /><Text className="font-bold text-slate-800 dark:text-white text-base">Transactions</Text></View>
            <Pressable onPress={downloadStatement} className="flex-row items-center gap-1.5 bg-red-50/50 px-3 py-2 rounded-xl"><Download size={14} color="#7B0A0A" /><Text className="text-xs font-semibold text-[#7B0A0A]">Statement</Text></Pressable>
          </View>
          <View className="flex-row items-center gap-2">
            <Filter size={16} color="#94A3B8" />
            <View className="flex-1"><Select value={category} onChange={changeCategory} options={CATEGORIES} title="Filter transactions" /></View>
          </View>

          {isLoading ? (
            <View className="gap-3">
              {[1, 2, 3].map((n) => (
                <View key={n} className="bg-white dark:bg-zinc-900 border border-slate-100 rounded-2xl p-4 flex-row justify-between">
                  <View className="flex-row gap-3"><View className="w-10 h-10 bg-slate-200 rounded-xl" /><View className="gap-2"><View className="h-4 bg-slate-200 rounded w-28" /><View className="h-3 bg-slate-200 rounded w-16" /></View></View>
                  <View className="h-5 bg-slate-200 rounded w-12 self-center" />
                </View>
              ))}
            </View>
          ) : !transactions?.length ? (
            <View className="bg-white dark:bg-zinc-900 border border-slate-100 rounded-2xl p-8 items-center"><Text className="text-slate-400 text-sm">No transaction records found.</Text></View>
          ) : (
            <View className="gap-3">
              {transactions.map((tx) => {
                const credit = tx.type === 'credit';
                return (
                  <View key={tx._id} className="bg-white dark:bg-zinc-900 border border-slate-100 dark:border-zinc-800 rounded-2xl p-4 flex-row justify-between items-center gap-3">
                    <View className="flex-row gap-3 items-center flex-1">
                      <View className={`p-2.5 rounded-xl ${credit ? 'bg-emerald-50' : 'bg-slate-50'}`}>{credit ? <TrendingUp size={20} color="#059669" /> : <TrendingDown size={20} color="#475569" />}</View>
                      <View className="flex-1">
                        <Text className="font-semibold text-slate-800 dark:text-white text-sm">{tx.description || 'Wallet Transaction'}</Text>
                        <Text className="text-slate-400 text-xs">{new Date(tx.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                      </View>
                    </View>
                    <View className="items-end">
                      <Text className={`font-bold text-sm ${credit ? 'text-emerald-600' : 'text-slate-800 dark:text-white'}`}>{credit ? '+' : '-'} ₹{Number(tx.amount || 0).toFixed(2)}</Text>
                      <Text className="text-slate-400 text-[10px]">Bal: ₹{Number(tx.balanceAfterTransaction || 0).toFixed(2)}</Text>
                    </View>
                  </View>
                );
              })}
              {pagination?.pages > 1 ? (
                <View className="flex-row justify-between items-center pt-2">
                  <Pressable disabled={currentPage === 1} onPress={() => changePage(currentPage - 1)} className={`px-4 py-2 bg-white border border-slate-100 rounded-xl ${currentPage === 1 ? 'opacity-50' : ''}`}><Text className="text-xs font-semibold text-slate-600">Previous</Text></Pressable>
                  <Text className="text-xs text-slate-400">Page {currentPage} of {pagination.pages}</Text>
                  <Pressable disabled={currentPage === pagination.pages} onPress={() => changePage(currentPage + 1)} className={`px-4 py-2 bg-white border border-slate-100 rounded-xl ${currentPage === pagination.pages ? 'opacity-50' : ''}`}><Text className="text-xs font-semibold text-slate-600">Next</Text></Pressable>
                </View>
              ) : null}
            </View>
          )}
        </View>
      </ScrollView>

      <BottomSheet open={showRecharge} onClose={() => !processing && setShowRecharge(false)} title="Add Money to Wallet">
        <View className="gap-4">
          <View className="gap-2">
            <Text className="text-xs font-semibold text-slate-500 uppercase">Amount (₹)</Text>
            <TextInput
              value={rechargeAmount} onChangeText={setRechargeAmount} editable={!processing} keyboardType="decimal-pad"
              placeholder={`Enter amount (Min ₹${settings?.minRecharge ?? ''})`} placeholderTextColor="#94A3B8"
              className="bg-slate-50 border border-slate-100 rounded-2xl px-4 py-3.5 text-slate-800 font-bold"
            />
            {settings?.maxRecharge > 0 && settings?.maxBalance > 0 ? (
              <Text className="text-[11px] text-slate-500">Up to ₹{Number(settings.maxRecharge).toLocaleString('en-IN')} per recharge. Maximum wallet balance: ₹{Number(settings.maxBalance).toLocaleString('en-IN')}.</Text>
            ) : null}
          </View>
          <View className="flex-row flex-wrap gap-2">
            {[500, 1000, 5000, 10000, 25000, 50000].map((v) => (
              <Pressable key={v} onPress={() => setRechargeAmount(String(v))} disabled={processing} style={{ width: '31.5%' }} className="border border-slate-100 bg-white py-2 rounded-xl items-center">
                <Text className="text-slate-600 font-semibold text-xs">+ ₹{v.toLocaleString()}</Text>
              </Pressable>
            ))}
          </View>
          {settings?.cashbackPercent > 0 ? (
            <View className="flex-row items-center gap-2 bg-emerald-50 px-3 py-2.5 rounded-xl"><Info size={16} color="#047857" /><Text className="text-emerald-700 text-xs font-medium flex-1">Enjoy {settings.cashbackPercent}% instant cashback credited on all recharges!</Text></View>
          ) : null}
          <Pressable onPress={handleRecharge} disabled={processing} className={`flex-row items-center justify-center gap-2 bg-[#7B0A0A] py-3.5 rounded-2xl ${processing ? 'opacity-50' : ''}`}>
            <Text className="text-white font-bold">{processing ? 'Processing...' : 'Proceed to Payment'}</Text>
          </Pressable>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default Wallet;
