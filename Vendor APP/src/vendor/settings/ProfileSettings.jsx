import { PasswordChecklist } from '../auth/PasswordChecklist';
import { passwordProblem } from '../auth/vendorPasswordRules';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Save, Shield, Trash2, AlertTriangle, Clock, X } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Chips, fmtDate } from '../components/ui';
import { OtpSheet } from '../components/OtpSheet';
import TwoFactorToggle from '../../shared/components/TwoFactorToggle';
import api from '../../shared/utils/api';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { requestChangePasswordOTP, verifyChangePasswordOTP } from '../../modules/Vendor/services/vendorService';

const REASONS = ['Closing business / Changing platform', 'Low sales / High fees', 'Operational difficulties', 'Switching to physical retail only', 'Other reason'];

const formatAddress = (a) => {
  if (!a) return '';
  if (typeof a === 'string') return a;
  return [a.street, a.city, a.state, a.zipCode, a.country].filter(Boolean).join(', ');
};

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

/** Port of Vendor/pages/settings/ProfileSettings: profile, password (emailed code), 2FA and account deletion. */
export function VendorProfile() {
  const { vendor, updateProfile, verifyProfileOTP, resendProfileOTP } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [section, setSection] = useState('profile');
  const [form, setForm] = useState({ name: '', phone: '', email: '', companyName: '', gstNumber: '', address: '', currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pendingId, setPendingId] = useState(null);
  const [pwOtpEmail, setPwOtpEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletion, setDeletion] = useState({ deletionStatus: 'NONE', request: null });
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState(REASONS[0]);
  const [feedback, setFeedback] = useState('');
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  const [withdrawing, setWithdrawing] = useState(false);
  const [hideRejection, setHideRejection] = useState(false);

  useEffect(() => {
    if (!vendor) return;
    setForm((f) => ({
      ...f, name: vendor.name || '', phone: vendor.phone || '', email: vendor.email || vendor.username || '',
      companyName: vendor.companyName || '', gstNumber: vendor.gstNumber || '', address: formatAddress(vendor.address),
    }));
  }, [vendor]);

  const loadDeletion = useCallback(async () => {
    try {
      const res = await api.get('/vendor/account-deletion-request/status');
      if (res?.data) setDeletion(res.data);
    } catch { /* not blocking */ }
  }, []);
  useEffect(() => { if (vendor) loadDeletion(); }, [vendor, loadDeletion]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const saveProfile = async () => {
    setBusy(true);
    try {
      const payload = { name: form.name, phone: form.phone };
      if (managed) Object.assign(payload, { companyName: form.companyName, gstNumber: form.gstNumber, address: form.address });
      const res = await updateProfile(payload);
      if (res?.success && res.pendingUpdateId) setPendingId(res.pendingUpdateId);
      else toast.success('Profile updated successfully');
    } catch (err) {
      toast.error(err?.message || 'Failed to update profile');
    } finally {
      setBusy(false);
    }
  };

  const changePassword = async () => {
    if (!form.currentPassword) return toast.error('Please enter your current password');
    const weakPassword = passwordProblem(form.newPassword);
    if (weakPassword) return toast.error(weakPassword);
    if (form.newPassword !== form.confirmPassword) return toast.error('New passwords do not match');
    setBusy(true);
    try {
      const res = await requestChangePasswordOTP(form.currentPassword, form.newPassword);
      const email = res?.data?.email || vendor?.email || vendor?.username;
      setPwOtpEmail(email);
      toast.success(res?.message || `Verification OTP sent to ${email}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to request password change OTP');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const submitDeletion = async () => {
    if (!deletePassword.trim()) return toast.error('Please enter your vendor account password to confirm.');
    setBusy(true);
    try {
      const res = await api.post('/vendor/account-deletion-request', { password: deletePassword, reason: deleteReason, additionalFeedback: feedback.trim() });
      toast.success(res?.message || 'Vendor deletion request submitted to Admin for review!');
      setDeleteOpen(false);
      setDeletePassword('');
      setFeedback('');
      loadDeletion();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to submit vendor deletion request');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const withdrawDeletion = async () => {
    if (!withdrawReason.trim()) return toast.error('Please tell us why you are withdrawing the request.');
    setWithdrawing(true);
    try {
      await api.post('/vendor/account-deletion-request/cancel', { reason: withdrawReason.trim() });
      toast.success('Deletion request withdrawn. Your store is active again.');
      setWithdrawOpen(false);
      setWithdrawReason('');
      loadDeletion();
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to withdraw the deletion request');
    } finally {
      setWithdrawing(false);
    }
    return null;
  };

  if (!vendor) return <VendorShell title="Profile" back><Text className="text-center text-gray-500 py-10">Loading vendor information...</Text></VendorShell>;

  const pending = deletion?.deletionStatus === 'PENDING' || deletion?.request?.status === 'PENDING';

  return (
    <VendorShell title="Profile Settings" back>
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Profile Settings</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage your profile and account security</Text>
      </View>
      <Chips options={[{ value: 'profile', label: 'Profile Info' }, { value: 'password', label: 'Change Password' }, { value: 'security', label: 'Security' }]} value={section} onChange={setSection} />
      {managed ? (
        <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2"><Shield size={15} color="#2563EB" /><View className="flex-1"><Text className="text-xs font-bold text-blue-900">Managed Account Notice</Text><Text className="text-xs text-blue-800">Your profile and account credentials are managed by the Shop Administrator. Direct profile edits and password changes are disabled. Please contact your Administrator for updates.</Text></View></View>
      ) : null}

      {section === 'profile' ? (
        <View className="gap-3.5">
          <View><L>Full Name *</L><TextField value={form.name} onChangeText={set('name')} editable={!managed} autoCapitalize="words" /></View>
          <View><L>Email / Username *</L><TextField value={form.email} editable={false} /></View>
          <View><L>Phone Number *</L><TextField value={form.phone} onChangeText={set('phone')} editable={!managed} keyboardType="phone-pad" /></View>
          {managed ? (
            <>
              <View><L>Company Name</L><TextField value={form.companyName} editable={false} /></View>
              <View><L>GST Number</L><TextField value={form.gstNumber} editable={false} /></View>
              <View><L>Address</L><TextField multiline value={form.address} editable={false} /></View>
            </>
          ) : (
            <Pressable onPress={saveProfile} disabled={busy} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
              {busy ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">Save Profile</Text>
            </Pressable>
          )}

          {pending ? (
            <View className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 gap-1.5">
              <View className="flex-row items-center gap-1.5"><Clock size={14} color="#D97706" /><Text className="text-sm font-bold text-amber-900">Store Account Deletion Request Under Admin Review</Text></View>
              <Text className="text-xs text-amber-800">Submitted on: {deletion?.request?.createdAt ? fmtDate(deletion.request.createdAt) : 'Recently'}</Text>
              <Text className="text-xs text-amber-800"><Text className="font-bold">Reason:</Text> {deletion?.request?.reason || 'Not specified'}</Text>
              {deletion?.request?.additionalFeedback ? <Text className="text-xs text-amber-800"><Text className="font-bold">Notes:</Text> {deletion.request.additionalFeedback}</Text> : null}
              <Text className="text-xs text-amber-800">You can finish existing orders and withdraw your earnings, but you cannot add products or take new orders until the admin decides.</Text>
              <Pressable onPress={() => setWithdrawOpen(true)} className="self-start mt-1 px-3 h-9 rounded-lg border border-amber-400 justify-center"><Text className="text-xs font-bold text-amber-800">Withdraw request</Text></Pressable>
            </View>
          ) : null}
          {deletion?.request?.status === 'REJECTED' && !hideRejection ? (
            <View className="p-3.5 rounded-xl bg-red-50 border border-red-200 gap-1">
              <View className="flex-row justify-between"><Text className="text-sm font-bold text-red-900">Deletion request declined</Text><Pressable onPress={() => setHideRejection(true)} hitSlop={8}><X size={14} color="#991B1B" /></Pressable></View>
              <Text className="text-xs text-red-800"><Text className="font-bold">Admin Remarks:</Text> {deletion.request.adminRemarks || 'Declined by Admin.'}</Text>
              <Text className="text-xs text-red-700">Your vendor account is active. Once the requirements are met, you can submit a new request.</Text>
            </View>
          ) : null}

          {!pending ? (
            <View className="p-4 rounded-xl border border-red-200 bg-red-50/50 dark:bg-red-950/20 gap-2">
              <View className="flex-row items-center gap-1.5"><AlertTriangle size={15} color="#DC2626" /><Text className="text-sm font-bold text-red-700">Danger Zone</Text></View>
              <Text className="text-sm font-semibold text-gray-900 dark:text-white">Delete Vendor Account</Text>
              <Text className="text-xs text-gray-600 dark:text-gray-300">Request to close your store. New business is paused until the admin has checked your orders, returns and payouts. You can withdraw the request before it is approved.</Text>
              <Pressable onPress={() => setDeleteOpen(true)} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl bg-red-600"><Trash2 size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Delete Account</Text></Pressable>
            </View>
          ) : null}
        </View>
      ) : null}

      {section === 'password' ? (
        <View className="gap-3.5">
          <View><L>Current Password *</L><TextField secure value={form.currentPassword} onChangeText={set('currentPassword')} editable={!managed} autoCapitalize="none" /></View>
          <View><L>New Password *</L><TextField secure value={form.newPassword} onChangeText={set('newPassword')} editable={!managed} autoCapitalize="none" /><PasswordChecklist value={form.newPassword} /></View>
          <View><L>Confirm New Password *</L><TextField secure value={form.confirmPassword} onChangeText={set('confirmPassword')} editable={!managed} autoCapitalize="none" /></View>
          {!managed ? (
            <Pressable onPress={changePassword} disabled={busy} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
              {busy ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">{busy ? 'Sending OTP...' : 'Change Password'}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {section === 'security' ? (
        <View className="gap-4">
          <TwoFactorToggle apiPrefix="/vendor/auth" />
          <View className="p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-1.5">
            <Text className="text-sm font-bold text-gray-900 dark:text-white">Account Status</Text>
            <Text className="text-xs text-gray-600 dark:text-gray-300">Status: <Text className="font-bold capitalize">{vendor.status || 'pending'}</Text></Text>
            <Text className="text-xs text-gray-600 dark:text-gray-300">Verified: <Text className="font-bold">{vendor.isVerified ? 'Yes' : 'No'}</Text></Text>
            <Text className="text-xs text-gray-600 dark:text-gray-300">Joined: <Text className="font-bold">{fmtDate(vendor.joinDate || vendor.createdAt)}</Text></Text>
          </View>
          <View className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 gap-1">
            <Text className="text-sm font-bold text-blue-900 dark:text-blue-100">Security Recommendations</Text>
            <Text className="text-xs text-blue-800 dark:text-blue-200">• Use a strong, unique password{'\n'}• Turn on two-factor authentication{'\n'}• Never share your login or OTP codes</Text>
          </View>
        </View>
      ) : null}

      <OtpSheet
        open={!!pendingId}
        onClose={() => setPendingId(null)}
        email={vendor?.email}
        onVerify={async (otp) => { await verifyProfileOTP(pendingId, otp); toast.success('Profile updated successfully'); }}
        onResend={async () => { await resendProfileOTP(pendingId); toast.success('OTP resent successfully'); }}
      />
      <OtpSheet
        open={!!pwOtpEmail}
        onClose={() => setPwOtpEmail('')}
        email={pwOtpEmail}
        onVerify={async (otp) => {
          await verifyChangePasswordOTP(otp);
          toast.success('Password changed successfully');
          setForm((f) => ({ ...f, currentPassword: '', newPassword: '', confirmPassword: '' }));
        }}
        onResend={async () => { const res = await requestChangePasswordOTP(form.currentPassword, form.newPassword); toast.success(res?.message || 'OTP resent successfully'); }}
      />
      <BottomSheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title="Request Store Deletion" subtitle="Admin will review your pending orders, inventory, and settlements before approving deletion." footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setDeleteOpen(false)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
          <Pressable onPress={submitDeletion} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-red-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">Submit Deletion Request</Text></Pressable>
        </View>
      )}>
        <View className="gap-3 pb-2">
          <View><L>Reason for deleting store *</L><Select value={deleteReason} onChange={setDeleteReason} options={REASONS} title="Reason" /></View>
          <View><L>Additional Feedback (Optional)</L><TextField multiline value={feedback} onChangeText={setFeedback} placeholder="Provide additional details or feedback for admin..." /></View>
          <View><L>Enter your password to confirm *</L><TextField secure value={deletePassword} onChangeText={setDeletePassword} placeholder="Account password" autoCapitalize="none" /></View>
        </View>
      </BottomSheet>
      <BottomSheet open={withdrawOpen} onClose={() => setWithdrawOpen(false)} title="Withdraw deletion request" subtitle="Your store will work normally again, with all its data." footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => setWithdrawOpen(false)} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Keep request</Text></Pressable>
          <Pressable onPress={withdrawDeletion} disabled={withdrawing} className={`flex-[2] h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${withdrawing ? 'opacity-60' : ''}`}>{withdrawing ? <Spinner size={15} /> : null}<Text className="font-bold text-white">Withdraw request</Text></Pressable>
        </View>
      )}>
        <View className="pb-2"><L>Why are you withdrawing it? *</L><TextField multiline maxLength={500} value={withdrawReason} onChangeText={setWithdrawReason} placeholder="e.g. We have decided to keep selling on PLE" /></View>
      </BottomSheet>
    </VendorShell>
  );
}

export default VendorProfile;
