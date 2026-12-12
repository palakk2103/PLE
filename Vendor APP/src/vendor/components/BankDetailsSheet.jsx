import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Lock, Check } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { getVendorFinanceBankDetails, updateVendorFinanceBankDetails } from '../../modules/Vendor/services/vendorService';

const EMPTY = { accountName: '', accountNumber: '', confirmAccountNumber: '', bankName: '', ifscCode: '', upiId: '' };

/** Label above a field; defined at module level so inputs keep focus while typing. */
function Labelled({ label, children }) {
  return (
    <View>
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">{label}</Text>
      {children}
    </View>
  );
}

/** Port of Vendor/components/finance/BankDetailsModal, as a bottom sheet. */
export function BankDetailsSheet({ open, onClose, onUpdated }) {
  const [form, setForm] = useState(EMPTY);
  const [masked, setMasked] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!open) return;
    (async () => {
      setLoading(true);
      try {
        const res = await getVendorFinanceBankDetails();
        const data = res?.data ?? res;
        setForm({ ...EMPTY, accountName: data?.accountName || '', bankName: data?.bankName || '', ifscCode: data?.ifscCode || '', upiId: data?.upiId || '' });
        setMasked(data?.maskedAccountNumber || '');
      } catch {
        toast.error('Failed to load existing bank details.');
      } finally {
        setLoading(false);
      }
    })();
  }, [open]);

  const submit = async () => {
    const hasNewAccount = Boolean(form.accountNumber.trim());
    const hasIfsc = Boolean(form.ifscCode.trim());
    const hasUpi = Boolean(form.upiId.trim());
    if (!form.accountName.trim()) return toast.error('Please enter the account holder name.');
    if (!hasNewAccount && !masked && !hasUpi) return toast.error('Please enter either Bank Account Details or a UPI ID.');
    if (hasNewAccount && form.accountNumber !== form.confirmAccountNumber) return toast.error('Account numbers do not match.');
    if (hasNewAccount && !hasIfsc) return toast.error('Please enter the 11-character IFSC Code for your bank account.');
    if (form.ifscCode && !/^[A-Z]{4}0[A-Z0-9]{6}$/i.test(form.ifscCode.trim())) {
      return toast.error('Please enter a valid 11-character Indian IFSC code (e.g., SBIN0001234).');
    }
    setSaving(true);
    try {
      const payload = {
        accountName: form.accountName.trim(),
        bankName: form.bankName.trim(),
        ifscCode: form.ifscCode.trim().toUpperCase(),
        upiId: form.upiId.trim(),
      };
      if (hasNewAccount) payload.accountNumber = form.accountNumber.trim();
      await updateVendorFinanceBankDetails(payload);
      toast.success('Bank details updated successfully!');
      onUpdated?.();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update bank details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Bank & Payout Details"
      subtitle="Used by administrators to process manual payouts"
      footer={(
        <View className="flex-row gap-3">
          <Pressable onPress={onClose} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center">
            <Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text>
          </Pressable>
          <Pressable
            onPress={submit}
            disabled={saving || loading}
            className={`flex-[2] h-12 rounded-xl bg-purple-600 flex-row items-center justify-center gap-2 ${saving || loading ? 'opacity-50' : ''}`}
          >
            {saving ? <Spinner size={16} /> : <Check size={16} color="#FFFFFF" />}
            <Text className="font-bold text-white">{saving ? 'Saving...' : 'Save Bank Details'}</Text>
          </Pressable>
        </View>
      )}
    >
      {loading ? (
        <Text className="py-8 text-center text-xs text-gray-500">Loading current bank info...</Text>
      ) : (
        <View className="gap-3.5 pb-2">
          {masked ? (
            <View className="p-3 bg-purple-50 dark:bg-purple-900/20 rounded-xl border border-purple-200 dark:border-purple-800/40 flex-row items-center justify-between">
              <Text className="text-xs text-gray-600 dark:text-gray-300">Current Saved Account:</Text>
              <Text className="text-xs font-bold text-purple-700 dark:text-purple-300" style={{ fontFamily: 'monospace' }}>{masked}</Text>
            </View>
          ) : null}
          <Labelled label="Beneficiary / Account Holder Name">
            <TextField value={form.accountName} onChangeText={set('accountName')} placeholder="Full name as in bank account" autoCapitalize="words" />
          </Labelled>
          <Labelled label="Bank Name">
            <TextField value={form.bankName} onChangeText={set('bankName')} placeholder="e.g. HDFC Bank" autoCapitalize="words" />
          </Labelled>
          <Labelled label="IFSC Code">
            <TextField value={form.ifscCode} onChangeText={(v) => set('ifscCode')(v.toUpperCase())} placeholder="e.g. HDFC0001234" autoCapitalize="characters" autoCorrect={false} maxLength={11} />
          </Labelled>
          <Labelled label="Bank Account Number">
            <TextField secure value={form.accountNumber} onChangeText={set('accountNumber')} placeholder={masked ? 'Leave blank to keep existing' : 'Account number'} keyboardType="number-pad" />
          </Labelled>
          <Labelled label="Confirm Account Number">
            <TextField secure value={form.confirmAccountNumber} onChangeText={set('confirmAccountNumber')} placeholder="Re-enter account number" keyboardType="number-pad" />
          </Labelled>
          <Labelled label="UPI ID (VPA) (Optional Alternate)">
            <TextField value={form.upiId} onChangeText={set('upiId')} placeholder="e.g. seller@okaxis" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" />
          </Labelled>
          <View className="flex-row items-center gap-2 p-3 bg-gray-50 dark:bg-white/5 rounded-xl">
            <Lock size={14} color="#9CA3AF" />
            <Text className="flex-1 text-[11px] text-gray-500">Bank details are encrypted server-side and never exposed publicly.</Text>
          </View>
        </View>
      )}
    </BottomSheet>
  );
}

export default BankDetailsSheet;
