import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, Pencil, Trash2, Star, Shield, CreditCard, Smartphone } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import {
  getVendorBankAccounts, addVendorBankAccount, editVendorBankAccount, makeVendorBankAccountPreferred, removeVendorBankAccount,
} from '../../modules/Vendor/services/vendorService';

const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_NUMBER = /^\d{9,18}$/;
const UPI = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z]{2,64}$/;
const EMPTY = { label: '', accountName: '', accountNumber: '', ifscCode: '', bankName: '', branchName: '', accountType: '', upiId: '', isPreferred: false };
const errText = (e, fb) => e?.response?.data?.message || e?.message || fb;

function Row({ k, v }) {
  return <View className="flex-row justify-between"><Text className="text-xs text-gray-500">{k}</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-100">{v}</Text></View>;
}

/** Port of Vendor/components/settings/BankAccountsManager (the Payment Settings tab): several payout accounts, one preferred. */
export function PaymentSettings() {
  const { vendor } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [state, setState] = useState({ loading: true, accounts: [], max: 5, canAddMore: true });
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(null);

  const apply = (d) => setState({ loading: false, accounts: d?.accounts || [], max: d?.max || 5, canAddMore: d?.canAddMore !== false });
  const load = useCallback(async () => {
    try {
      const res = await getVendorBankAccounts();
      apply(res?.data ?? res);
    } catch (e) {
      setState((s) => ({ ...s, loading: false }));
      toast.error(errText(e, 'Could not load payout accounts'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const validate = (isEdit) => {
    const e = {};
    if (!form.accountName.trim() || form.accountName.trim().length < 2) e.accountName = 'Enter the account holder name.';
    const num = form.accountNumber.replace(/\s+/g, '');
    const ifsc = form.ifscCode.trim().toUpperCase();
    const touchedBank = !isEdit || num || ifsc !== (editing?.ifscCode || '');
    if (num && !ACCOUNT_NUMBER.test(num)) e.accountNumber = 'Account number must be 9 to 18 digits.';
    if (ifsc && !IFSC.test(ifsc)) e.ifscCode = 'IFSC looks wrong (for example HDFC0001234).';
    if (form.upiId && !UPI.test(form.upiId.trim())) e.upiId = 'UPI ID should look like name@bank.';
    if (!isEdit) {
      if (Boolean(num) !== Boolean(ifsc)) e[num ? 'ifscCode' : 'accountNumber'] = 'A bank account needs both the number and the IFSC.';
      if (num && !form.bankName.trim()) e.bankName = 'Enter the bank name.';
      if (!num && !form.upiId.trim()) e.accountNumber = 'Add a bank account or a UPI ID.';
    } else if (touchedBank && num && !ifsc) {
      e.ifscCode = 'Enter the IFSC code.';
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const save = async () => {
    const isEdit = Boolean(editing?.id);
    if (!validate(isEdit) || busy) return;
    const payload = {
      label: form.label.trim(), accountName: form.accountName.trim(), bankName: form.bankName.trim(), branchName: form.branchName.trim(),
      accountType: form.accountType, ifscCode: form.ifscCode.trim().toUpperCase(), upiId: form.upiId.trim(),
    };
    const num = form.accountNumber.replace(/\s+/g, '');
    if (num || !isEdit) payload.accountNumber = num;
    if (!isEdit && form.isPreferred) payload.isPreferred = true;
    setBusy(true);
    try {
      const res = isEdit ? await editVendorBankAccount(editing.id, payload) : await addVendorBankAccount(payload);
      apply(res?.data ?? res);
      setEditing(null);
      toast.success(isEdit ? 'Payout account updated.' : 'Payout account added.');
    } catch (e) {
      setErrors({ form: errText(e, 'Could not save the account') });
    } finally {
      setBusy(false);
    }
  };

  const makePreferred = async (a) => {
    try {
      const res = await makeVendorBankAccountPreferred(a.id);
      apply(res?.data ?? res);
      toast.success('Payouts will now go to this account.');
    } catch (e) { toast.error(errText(e, 'Could not change the preferred account')); }
  };

  const remove = async () => {
    const a = confirmRemove;
    setConfirmRemove(null);
    try {
      const res = await removeVendorBankAccount(a.id);
      apply(res?.data ?? res);
      toast.success('Payout account removed.');
    } catch (e) { toast.error(errText(e, 'Could not remove the account')); }
  };

  if (state.loading) return <Text className="text-sm text-gray-500">Loading payout accounts…</Text>;

  const fields = [
    ['label', 'Nickname (optional)', 'e.g. HDFC current account', 'default'],
    ['accountName', 'Account holder name *', '', 'default'],
    ['accountNumber', editing?.id && editing?.maskedAccountNumber ? `Account number (now ${editing.maskedAccountNumber}; leave blank to keep)` : 'Account number', '9 to 18 digits', 'number-pad'],
    ['ifscCode', 'IFSC code', 'HDFC0001234', 'default'],
    ['bankName', 'Bank name', '', 'default'],
    ['branchName', 'Branch (optional)', '', 'default'],
    ['upiId', 'UPI ID (optional)', 'name@bank', 'email-address'],
  ];

  return (
    <View className="gap-4">
      <View>
        <Text className="text-lg font-bold text-gray-900 dark:text-white">Payment Settings</Text>
        <Text className="text-xs text-gray-500">Where your payouts are sent</Text>
      </View>
      {managed ? (
        <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2"><Shield size={15} color="#2563EB" /><Text className="flex-1 text-xs text-blue-800">Your payout accounts are managed by the Shop Administrator. Editing is disabled for managed accounts.</Text></View>
      ) : null}
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-sm font-bold text-gray-900 dark:text-white">Payout accounts</Text>
          <Text className="text-xs text-gray-500">Payouts are sent to your preferred account. You can keep up to {state.max}.</Text>
        </View>
        {!managed ? (
          <Pressable
            onPress={() => { setErrors({}); setForm({ ...EMPTY, isPreferred: state.accounts.length === 0 }); setEditing({}); }}
            disabled={!state.canAddMore}
            className={`flex-row items-center gap-1 px-3 h-9 rounded-lg bg-purple-600 ${state.canAddMore ? '' : 'opacity-50'}`}
          >
            <Plus size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Add account</Text>
          </Pressable>
        ) : null}
      </View>
      {state.accounts.length === 0 ? (
        <View className="p-4 rounded-xl border border-dashed border-gray-300 dark:border-white/20"><Text className="text-xs text-gray-500 text-center">No payout account yet. Add a bank account or a UPI ID to receive payouts.</Text></View>
      ) : state.accounts.map((a) => (
        <View key={a.id} className={`p-3.5 rounded-xl border gap-1.5 ${a.isPreferred ? 'border-purple-300 bg-purple-50/40 dark:bg-purple-950/20' : 'border-gray-200 dark:border-white/10 bg-white dark:bg-[#1A1A1A]'}`}>
          <View className="flex-row items-center gap-2">
            {a.maskedAccountNumber ? <CreditCard size={15} color="#7E22CE" /> : <Smartphone size={15} color="#7E22CE" />}
            <Text className="flex-1 font-bold text-sm text-gray-900 dark:text-white">{a.label || a.bankName || 'UPI'}</Text>
            {a.isPreferred ? <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-purple-600"><Star size={10} color="#FFFFFF" /><Text className="text-[10px] font-bold text-white">Preferred</Text></View> : null}
          </View>
          <Row k="Holder" v={a.accountName} />
          {a.maskedAccountNumber ? <Row k="Account" v={a.maskedAccountNumber} /> : null}
          {a.bankName ? <Row k="Bank" v={`${a.bankName}${a.branchName ? ` · ${a.branchName}` : ''}`} /> : null}
          {a.ifscCode ? <Row k="IFSC" v={a.ifscCode} /> : null}
          {a.upiId ? <Row k="UPI" v={a.upiId} /> : null}
          {a.paymentsReceived > 0 ? <Text className="text-[11px] text-gray-500">{a.paymentsReceived} payout{a.paymentsReceived === 1 ? '' : 's'} received</Text> : null}
          {!managed ? (
            <View className="flex-row gap-2 justify-end mt-1">
              {!a.isPreferred ? <Pressable onPress={() => makePreferred(a)} className="px-3 h-8 rounded-lg border border-purple-300 justify-center"><Text className="text-xs font-semibold text-purple-700">Make preferred</Text></Pressable> : null}
              <Pressable onPress={() => { setErrors({}); setForm({ ...EMPTY, label: a.label || '', accountName: a.accountName || '', ifscCode: a.ifscCode || '', bankName: a.bankName || '', branchName: a.branchName || '', accountType: a.accountType || '', upiId: a.upiId || '' }); setEditing(a); }} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-300 dark:border-white/20"><Pencil size={12} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Edit</Text></Pressable>
              <Pressable onPress={() => setConfirmRemove(a)} className="flex-row items-center gap-1 px-3 h-8 rounded-lg border border-red-200"><Trash2 size={12} color="#DC2626" /><Text className="text-xs font-semibold text-red-600">Remove</Text></Pressable>
            </View>
          ) : null}
        </View>
      ))}
      <Text className="text-[11px] text-gray-500">For your security we email you whenever a payout account is added, changed, removed or made preferred. A withdrawal request is sent to the account that is preferred at that moment.</Text>

      <BottomSheet open={!!editing} onClose={() => !busy && setEditing(null)} title={editing?.id ? 'Edit payout account' : 'Add payout account'} footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setEditing(null)} disabled={busy} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={save} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-purple-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">{busy ? 'Saving…' : 'Save account'}</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          {errors.form ? <Text className="text-xs text-red-600 bg-red-50 p-2.5 rounded-lg">{errors.form}</Text> : null}
          {fields.map(([name, label, ph, kb]) => (
            <View key={name}>
              <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</Text>
              <TextField
                value={form[name]}
                onChangeText={(v) => set(name)(name === 'ifscCode' ? v.toUpperCase() : v)}
                placeholder={ph}
                keyboardType={kb}
                autoCapitalize={name === 'ifscCode' ? 'characters' : name === 'upiId' ? 'none' : 'words'}
                autoCorrect={false}
                error={errors[name]}
              />
              {errors[name] ? <Text className="text-[11px] text-red-600 mt-1">{errors[name]}</Text> : null}
            </View>
          ))}
          <View>
            <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">Account type (optional)</Text>
            <Select value={form.accountType} onChange={set('accountType')} options={[{ value: '', label: '—' }, { value: 'savings', label: 'Savings' }, { value: 'current', label: 'Current' }]} title="Account type" />
          </View>
          {!editing?.id && state.accounts.length > 0 ? (
            <Pressable onPress={() => set('isPreferred')(!form.isPreferred)} className="flex-row items-center gap-2.5">
              <Checkbox checked={form.isPreferred} onChange={set('isPreferred')} accessibilityLabel="Make this my preferred account" />
              <Text className="text-sm text-gray-700 dark:text-gray-300">Make this my preferred account</Text>
            </Pressable>
          ) : null}
        </View>
      </BottomSheet>

      <ConfirmSheet
        open={!!confirmRemove}
        danger
        title="Remove this account?"
        message={confirmRemove ? `${confirmRemove.label || confirmRemove.bankName || 'UPI'} ${confirmRemove.maskedAccountNumber ? `(${confirmRemove.maskedAccountNumber})` : ''}.${confirmRemove.isPreferred && state.accounts.length > 1 ? ' It is your preferred account: the most recently added other account will become preferred.' : ''}${confirmRemove.isPreferred && state.accounts.length === 1 ? ' It is your only account: you will not be able to withdraw until you add another.' : ''} Withdrawals you already requested are not affected.` : ''}
        confirmLabel="Remove"
        onConfirm={remove}
        onCancel={() => setConfirmRemove(null)}
      />
    </View>
  );
}

export default PaymentSettings;
