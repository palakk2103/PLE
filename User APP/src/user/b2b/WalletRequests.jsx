import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Check, X, Clock, CreditCard, Inbox } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { BottomSheet } from '../../kit/BottomSheet';
import { getWalletRequests, approveWalletRequest, rejectWalletRequest } from '../../modules/B2BAdmin/services/b2bAdminService';
import { B2BShell } from './B2BShell';
import { money, fmtDate, StatCard, StatGrid, StatusPill, Tabs, Card, Empty, PageTitle, Input } from './purchaseUi';

const TABS = [{ value: 'pending', label: 'Pending' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' }, { value: 'cancelled', label: 'Cancelled' }, { value: '', label: 'All' }];
const errMsg = (e, f) => e?.response?.data?.message || e?.message || f;

/** Port of B2BAdmin/pages/WalletRequests.jsx: approve (full or partial) or reject employees' wallet requests. */
export function WalletRequests() {
  const [status, setStatus] = useState('pending');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dialog, setDialog] = useState(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { const res = await getWalletRequests(status ? { status } : {}); setData(res?.data ?? res); }
    catch (e) { toast.error(errMsg(e, 'Failed to load wallet requests')); } finally { setLoading(false); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const open = (mode, request) => { setDialog({ mode, request }); setAmount(mode === 'approve' ? String(request.amount) : ''); setNote(''); };
  const submit = async () => {
    if (!dialog || busy) return;
    const { mode, request } = dialog;
    if (mode === 'reject' && note.trim().length < 3) { toast.error('Please give a reason for rejecting.'); return; }
    setBusy(true);
    try {
      if (mode === 'approve') {
        const res = await approveWalletRequest(request.id, { amount: Number(amount), note: note.trim() });
        const d = res?.data ?? res;
        toast.success(`Approved. ${money(d?.request?.approvedAmount)} sent to ${request.employeeId?.name || 'employee'}.`);
      } else {
        await rejectWalletRequest(request.id, { note: note.trim() });
        toast.success('Request rejected. The employee has been notified.');
      }
      setDialog(null); load();
    } catch (e) {
      toast.error(errMsg(e, 'Action failed'));
      if (e?.response?.status === 409) { setDialog(null); load(); }
    } finally { setBusy(false); }
  };

  const summary = data?.summary || {};
  const requests = data?.requests || [];
  const balance = data?.companyWalletBalance ?? 0;
  const approveAmount = Number(amount);
  const tooMuch = dialog?.mode === 'approve' && approveAmount > balance;
  const disabled = busy || (dialog?.mode === 'approve' && (!(approveAmount > 0) || approveAmount > dialog.request.amount || tooMuch));

  return (
    <B2BShell>
      <PageTitle title="Wallet Requests" sub="Employees ask for wallet funds here. Approving moves money from the company wallet to the employee." />
      <StatGrid>
        <StatCard label="Pending" icon={Clock} value={summary.pending || 0} hint={`${money(summary.pendingAmount)} requested`} accent="text-amber-600" />
        <StatCard label="Company wallet" icon={CreditCard} value={money(balance)} hint="Available to approve" />
        <StatCard label="Approved" icon={Check} value={summary.approved || 0} />
        <StatCard label="Rejected" icon={X} value={summary.rejected || 0} />
      </StatGrid>
      <Card>
        <Tabs tabs={TABS.map((t) => ({ ...t, label: t.value === 'pending' && summary.pending ? `${t.label} (${summary.pending})` : t.label }))} value={status} onChange={setStatus} />
        {loading ? <Empty>Loading…</Empty> : !requests.length ? (
          <Empty><View className="flex-row items-center gap-2"><Inbox size={14} color="#6B7280" /><Text className="text-sm text-gray-500">No {status || ''} requests</Text></View></Empty>
        ) : requests.map((r, i) => (
          <View key={r.id} className={`p-4 gap-2 ${i ? 'border-t border-gray-100' : ''}`}>
            <View className="flex-row justify-between gap-2">
              <View><Text className="font-mono text-xs font-semibold text-gray-800 dark:text-white">{r.requestNumber}</Text><Text className="text-xs text-gray-500">{fmtDate(r.createdAt, true)}</Text></View>
              <View className="items-end"><Text className="font-bold text-gray-900 dark:text-white">{money(r.amount)}</Text>{r.status === 'approved' && r.approvedAmount !== r.amount ? <Text className="text-xs text-green-700">Approved {money(r.approvedAmount)}</Text> : null}</View>
            </View>
            <View>
              <Text className="font-semibold text-gray-800 dark:text-white">{r.employeeId?.name || '—'}</Text>
              <Text className="text-xs text-gray-500">{r.employeeId?.email}</Text>
              <Text className="text-xs text-gray-500">Balance: {money(r.employeeId?.b2bWalletBalance)}</Text>
            </View>
            <Text className="text-gray-700 dark:text-gray-300 text-sm">{r.reason}</Text>
            {r.decisionNote ? <Text className="text-xs text-gray-500">Note: {r.decisionNote}</Text> : null}
            <View className="flex-row items-center justify-between gap-2">
              <View>
                <StatusPill value={r.status} />
                {r.decidedAt && r.status !== 'pending' ? <Text className="text-xs text-gray-500 mt-1">{r.decidedBy?.name ? `${r.decidedBy.name} · ` : ''}{fmtDate(r.decidedAt)}</Text> : null}
              </View>
              {r.status === 'pending' ? (
                <View className="flex-row gap-2">
                  <Pressable onPress={() => open('approve', r)} className="px-3 py-1.5 rounded-lg bg-green-600"><Text className="text-white text-xs font-semibold">Approve</Text></Pressable>
                  <Pressable onPress={() => open('reject', r)} className="px-3 py-1.5 rounded-lg border border-red-200"><Text className="text-red-700 text-xs font-semibold">Reject</Text></Pressable>
                </View>
              ) : null}
            </View>
          </View>
        ))}
      </Card>

      <BottomSheet open={!!dialog} onClose={() => !busy && setDialog(null)} title={dialog ? `${dialog.mode === 'approve' ? 'Approve request' : 'Reject request'} · ${dialog.request.requestNumber}` : ''}
        footer={dialog ? (
          <View className="flex-row justify-end gap-2">
            <Pressable onPress={() => setDialog(null)} disabled={busy} className="px-4 py-2.5 rounded-lg border border-gray-200"><Text className="text-sm text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={submit} disabled={disabled} className={`px-4 py-2.5 rounded-lg ${dialog.mode === 'approve' ? 'bg-green-600' : 'bg-red-600'} ${disabled ? 'opacity-50' : ''}`}>
              <Text className="text-sm font-semibold text-white">{busy ? 'Working…' : dialog.mode === 'approve' ? `Send ${money(approveAmount)}` : 'Reject'}</Text>
            </Pressable>
          </View>
        ) : null}
      >
        {dialog ? (
          <View className="gap-4">
            <Text className="text-sm text-gray-600"><Text className="text-sm font-bold text-gray-800">{dialog.request.employeeId?.name}</Text> asked for <Text className="text-sm font-bold text-gray-800">{money(dialog.request.amount)}</Text>: “{dialog.request.reason}”</Text>
            {dialog.mode === 'approve' ? (
              <View>
                <Text className="text-sm font-medium text-gray-700 mb-1">Amount to send (₹)</Text>
                <Input value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
                <Text className={`text-xs mt-1 ${tooMuch ? 'text-red-600 font-semibold' : 'text-gray-500'}`}>Company wallet: {money(balance)}{tooMuch ? ' — not enough for this amount' : ''}. You can approve less than requested.</Text>
              </View>
            ) : null}
            <View>
              <Text className="text-sm font-medium text-gray-700 mb-1">{dialog.mode === 'approve' ? 'Note to employee (optional)' : 'Reason for rejecting'}</Text>
              <Input value={note} onChangeText={setNote} maxLength={500} multiline numberOfLines={3} textAlignVertical="top" className="min-h-[80px]" />
            </View>
          </View>
        ) : null}
      </BottomSheet>
    </B2BShell>
  );
}

export default WalletRequests;
