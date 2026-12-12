import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AlertCircle, CreditCard } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { requestVendorWithdrawal } from '../../modules/Vendor/services/vendorService';
import { money } from './ui';

/** Port of Vendor/components/finance/RequestWithdrawalModal, as a bottom sheet. */
export function WithdrawalSheet({ open, onClose, walletData, onSuccess, onOpenBank }) {
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const available = walletData?.wallet?.available ?? 0;
  const minAmount = walletData?.settings?.minWithdrawalAmount ?? 500;
  const bank = walletData?.bankDetailsMasked ?? {};
  const hasBank = walletData?.bankDetailsConfigured;

  const submit = async () => {
    const n = parseFloat(amount);
    if (!hasBank) {
      toast.error('Please add your bank details or UPI ID first.');
      onOpenBank?.();
      return;
    }
    if (available < minAmount) return toast.error(`A minimum available balance of ${money(minAmount)} is required to withdraw. Current available: ${money(available)}.`);
    if (Number.isNaN(n) || n <= 0) return toast.error('Please enter a valid withdrawal amount.');
    if (n < minAmount) return toast.error(`Minimum withdrawal amount is ${money(minAmount)}.`);
    if (n > available) return toast.error(`Entered amount (${money(n)}) exceeds your available balance (${money(available)}).`);
    setSaving(true);
    try {
      await requestVendorWithdrawal({ amount: n, notes });
      toast.success('Withdrawal request submitted successfully!');
      setAmount('');
      setNotes('');
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit withdrawal request.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Request Withdrawal"
      subtitle="Withdraw available seller earnings to bank account"
      footer={(
        <Pressable onPress={submit} disabled={saving} className={`h-12 rounded-xl bg-purple-600 flex-row items-center justify-center gap-2 ${saving ? 'opacity-50' : ''}`}>
          {saving ? <Spinner size={16} /> : null}
          <Text className="text-white font-bold">{saving ? 'Submitting...' : 'Submit Withdrawal Request'}</Text>
        </Pressable>
      )}
    >
      <View className="gap-4 pb-2">
        {!hasBank ? (
          <View className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-xl gap-2">
            <View className="flex-row gap-2">
              <AlertCircle size={18} color="#D97706" />
              <View className="flex-1">
                <Text className="font-bold text-xs text-amber-900 dark:text-amber-200">Bank Details Missing</Text>
                <Text className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">You can't withdraw yet because no Bank Account or UPI ID has been saved for payouts.</Text>
              </View>
            </View>
            <Pressable onPress={onOpenBank} className="self-start px-3 py-1.5 bg-amber-600 rounded-lg">
              <Text className="text-white font-bold text-xs">Add Bank Now</Text>
            </Pressable>
          </View>
        ) : null}

        <View className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 flex-row items-center justify-between">
          <View>
            <Text className="text-xs text-emerald-800 dark:text-emerald-300">Available For Withdrawal</Text>
            <Text className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-0.5">{money(available)}</Text>
          </View>
          <View className="items-end">
            <Text className="text-[11px] text-gray-500">Min. Payout</Text>
            <Text className="text-sm font-bold text-gray-800 dark:text-gray-100">{money(minAmount)}</Text>
          </View>
        </View>
        {available < minAmount ? (
          <Text className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">Minimum available balance required to withdraw is {money(minAmount)}.</Text>
        ) : null}

        <View className="p-3.5 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-2">
              <CreditCard size={14} color="#7E22CE" />
              <Text className="text-xs font-bold text-gray-700 dark:text-gray-200">Payout Destination</Text>
            </View>
            <Pressable onPress={onOpenBank} hitSlop={8}>
              <Text className="text-xs font-bold text-purple-600">{hasBank ? 'Edit Bank Details' : '+ Add Bank Details'}</Text>
            </Pressable>
          </View>
          {hasBank ? (
            <>
              {bank.bankName ? <Text className="text-xs text-gray-600 dark:text-gray-300">Bank: <Text className="font-bold">{bank.bankName}</Text></Text> : null}
              {bank.maskedAccountNumber ? <Text className="text-xs text-gray-600 dark:text-gray-300">Account: {bank.maskedAccountNumber} ({bank.ifscCode})</Text> : null}
              {bank.upiId ? <Text className="text-xs text-gray-600 dark:text-gray-300">UPI ID: {bank.upiId}</Text> : null}
              {bank.accountName ? <Text className="text-xs text-gray-600 dark:text-gray-300">Holder: {bank.accountName}</Text> : null}
            </>
          ) : (
            <Text className="text-xs text-amber-600">No bank account or UPI configured yet.</Text>
          )}
        </View>

        <View>
          <Text className="text-xs font-bold text-gray-700 dark:text-gray-200 uppercase mb-2">Withdrawal Amount (₹)</Text>
          <View className="flex-row items-center border border-gray-300 dark:border-white/10 rounded-xl px-3 h-12 bg-white dark:bg-black/20">
            <Text className="text-gray-500 font-bold mr-1">₹</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder={`e.g. ${minAmount}`}
              placeholderTextColor="#9CA3AF"
              className="flex-1 text-base font-semibold text-gray-900 dark:text-white"
            />
            <Pressable onPress={() => setAmount(String(available))} className="px-2.5 py-1 rounded-lg bg-purple-100 dark:bg-purple-900/40">
              <Text className="text-[11px] font-bold text-purple-700 dark:text-purple-300">MAX</Text>
            </Pressable>
          </View>
          <Text className="text-[11px] text-gray-500 dark:text-gray-400 mt-1.5">Must be at least {money(minAmount)} and no more than {money(available)}.</Text>
        </View>

        <View>
          <Text className="text-xs font-medium text-gray-700 dark:text-gray-300 mb-1.5">Note for Admin (Optional)</Text>
          <TextField multiline value={notes} onChangeText={setNotes} placeholder="Any special reference or instructions..." />
        </View>
      </View>
    </BottomSheet>
  );
}

export default WithdrawalSheet;
