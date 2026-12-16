import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Bell, Check, Trash2, Inbox, RefreshCw, Lock, ChevronRight } from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { TextField } from '../../kit/form';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import TwoFactorToggle from '../../shared/components/TwoFactorToggle';
import { OTPVerificationModal } from '../account/ProfileParts';
import { B2BShell } from './B2BShell';

const Card = ({ children, className = '' }) => <View className={`bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-white/10 p-5 ${className}`}>{children}</View>;

/** Port of B2BAdmin/pages/ActivityLogs.jsx */
export function ActivityLogs() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ logs: [], pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api.get('/b2b-user/admin/activity-logs', { params: { page }, skipErrorToast: true })
      .then((res) => { if (alive) setData(res?.data || { logs: [], pages: 1 }); })
      .catch((e) => { if (alive) setError(e?.response?.data?.message || 'Could not load the activity logs.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [page, attempt]);

  return (
    <B2BShell>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <Text className="text-2xl font-bold text-gray-800 dark:text-white">Activity Logs</Text>
          <Text className="text-sm text-gray-500 mt-1">Orders, RFQs and wallet activity of your company and its employees.</Text>
        </View>
        <Pressable onPress={() => setAttempt((n) => n + 1)} disabled={loading} accessibilityLabel="Refresh" className={`w-10 h-10 rounded-lg border border-gray-200 bg-white items-center justify-center ${loading ? 'opacity-50' : ''}`}>
          <RefreshCw size={16} color="#374151" />
        </Pressable>
      </View>

      <Card className="mt-4">
        {error ? (
          <Text className="text-sm text-red-600">{error}</Text>
        ) : loading && !data.logs.length ? (
          <View className="items-center py-4"><Spinner size={20} /></View>
        ) : !data.logs.length ? (
          <Text className="text-sm text-gray-500">No activity yet.</Text>
        ) : (
          data.logs.map((log, i) => (
            <View key={`${log.at}-${i}`} className={`py-3 ${i ? 'border-t border-gray-100 dark:border-white/10' : ''}`}>
              <Text className="text-sm text-gray-800 dark:text-white">{log.message}</Text>
              <Text className="text-xs text-gray-500 mt-0.5">{log.actor} · {new Date(log.at).toLocaleString('en-IN')}</Text>
            </View>
          ))
        )}
      </Card>

      {data.pages > 1 ? (
        <View className="flex-row items-center justify-center gap-3 mt-4">
          <Pressable disabled={loading || page <= 1} onPress={() => setPage(page - 1)} className={`px-3 py-2 border border-gray-200 rounded-lg bg-white ${page <= 1 ? 'opacity-40' : ''}`}><Text className="text-sm">Previous</Text></Pressable>
          <Text className="text-sm text-gray-600">Page {page} of {data.pages}</Text>
          <Pressable disabled={loading || page >= data.pages} onPress={() => setPage(page + 1)} className={`px-3 py-2 border border-gray-200 rounded-lg bg-white ${page >= data.pages ? 'opacity-40' : ''}`}><Text className="text-sm">Next</Text></Pressable>
        </View>
      ) : null}
    </B2BShell>
  );
}

const relTime = (v) => {
  if (!v) return '-';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '-';
  const s = Math.floor((Date.now() - d) / 1000);
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return d.toLocaleString();
};

/** Port of B2BAdmin/pages/Notifications.jsx */
export function B2BNotifications() {
  const { notifications, unreadNotificationsCount, isLoading, notificationsPage, notificationsHasMore, fetchNotifications, markNotificationAsRead, markAllNotificationsAsRead, deleteNotification } = useB2BAdminStore();
  useEffect(() => { fetchNotifications(1); }, [fetchNotifications]);
  const list = notifications || [];
  return (
    <B2BShell>
      <View className="gap-3">
        <View>
          <Text className="text-2xl font-bold text-gray-800 dark:text-white">Notifications</Text>
          <Text className="text-gray-600 dark:text-gray-400 text-sm mt-1">{unreadNotificationsCount} unread notification{unreadNotificationsCount !== 1 ? 's' : ''}</Text>
        </View>
        <View className="flex-row gap-2">
          <Pressable onPress={() => fetchNotifications(1)} disabled={isLoading} className="flex-row items-center gap-1.5 px-4 py-2 border border-gray-200 rounded-lg"><RefreshCw size={14} color="#374151" /><Text className="text-sm font-medium text-gray-700 dark:text-gray-200">Refresh</Text></Pressable>
          <Pressable onPress={markAllNotificationsAsRead} disabled={!list.length || unreadNotificationsCount === 0} className={`flex-row items-center gap-1.5 px-4 py-2 bg-[#D71920] rounded-lg ${!list.length || unreadNotificationsCount === 0 ? 'opacity-50' : ''}`}><Check size={14} color="#FFFFFF" /><Text className="text-sm font-medium text-white">Mark All Read</Text></Pressable>
        </View>
      </View>
      <Card>
        {isLoading && !list.length ? <View className="items-center py-12"><Spinner size={30} color="#D71920" /></View> : !list.length ? (
          <View className="items-center py-16">
            <View className="w-16 h-16 bg-red-50 rounded-full items-center justify-center mb-4"><Inbox size={28} color="#D71920" /></View>
            <Text className="text-lg font-semibold text-gray-800 dark:text-white">All caught up!</Text>
            <Text className="text-gray-500 text-sm mt-1 text-center">You don&apos;t have any notifications right now. System updates, RFQ actions, and order milestones will appear here.</Text>
          </View>
        ) : list.map((n, i) => (
          <View key={n?._id || `${i}-${n?.createdAt}`} className={`py-4 flex-row gap-3 items-start ${i ? 'border-t border-gray-100 dark:border-white/10' : ''} ${n?.isRead ? '' : 'bg-red-50/50 px-3 rounded-lg'}`}>
            <View className={`w-8 h-8 rounded-full items-center justify-center mt-1 ${n?.isRead ? 'bg-gray-100' : 'bg-red-100'}`}><Bell size={14} color={n?.isRead ? '#6B7280' : '#D71920'} /></View>
            <View className="flex-1">
              <View className="flex-row items-center gap-2">
                <Text className={`text-sm flex-shrink ${n?.isRead ? 'text-gray-700 dark:text-gray-300 font-medium' : 'text-gray-900 dark:text-white font-semibold'}`} numberOfLines={1}>{n?.title || 'System Notification'}</Text>
                {!n?.isRead ? <View className="w-1.5 h-1.5 rounded-full bg-[#D71920]" /> : null}
              </View>
              <Text className="text-sm text-gray-600 dark:text-gray-300 mt-1">{n?.message}</Text>
              <Text className="text-xs text-gray-400 mt-1">{relTime(n?.createdAt)}</Text>
            </View>
            <View className="flex-row items-center gap-1.5">
              {!n?.isRead ? <Pressable onPress={() => markNotificationAsRead(n?._id)} className="p-1.5" accessibilityLabel="Mark as read"><Check size={18} color="#9CA3AF" /></Pressable> : null}
              <Pressable onPress={() => deleteNotification(n?._id)} className="p-1.5" accessibilityLabel="Delete notification"><Trash2 size={18} color="#9CA3AF" /></Pressable>
            </View>
          </View>
        ))}
        {notificationsHasMore && list.length ? (
          <View className="pt-4 border-t border-gray-100 items-center">
            <Pressable onPress={() => fetchNotifications(notificationsPage + 1)} disabled={isLoading} className="px-6 py-2 border border-gray-200 rounded-lg"><Text className="text-sm font-medium text-gray-700">{isLoading ? 'Loading...' : 'Load More'}</Text></Pressable>
          </View>
        ) : null}
      </Card>
    </B2BShell>
  );
}

const Label = ({ children }) => <Text className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{children}</Text>;

/** Port of B2BAdmin/pages/AdminProfile.jsx */
export function AdminProfile() {
  const navigate = useNavigate();
  const { adminProfile, fetchAdminProfile, updateAdminProfile, verifyAdminProfileOTP, resendAdminProfileOTP, isLoading } = useB2BAdminStore();
  const [otpOpen, setOtpOpen] = useState(false);
  const [pendingUpdateId, setPendingUpdateId] = useState(null);
  const [form, setForm] = useState({ adminName: '', adminEmail: '', adminPhone: '', secretKey: '' });
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  useEffect(() => { fetchAdminProfile(); }, [fetchAdminProfile]);
  useEffect(() => {
    if (adminProfile) setForm((p) => ({ ...p, adminName: adminProfile.adminName || '', adminEmail: adminProfile.adminEmail || '', adminPhone: adminProfile.adminPhone || '', secretKey: '' }));
  }, [adminProfile]);

  const submit = async () => {
    if (!form.secretKey) { toast.error('Company Owner Secret Key is required to save changes.'); return; }
    const res = await updateAdminProfile({ adminName: form.adminName, adminEmail: form.adminEmail, adminPhone: form.adminPhone, secretKey: form.secretKey });
    if (res?.success && res.pendingUpdateId) { setPendingUpdateId(res.pendingUpdateId); setOtpOpen(true); }
  };

  return (
    <B2BShell>
      {isLoading && !adminProfile ? <View className="items-center py-20"><Spinner size={30} color="#2563EB" /></View> : (
        <>
          <View>
            <Text className="text-2xl font-bold text-gray-800 dark:text-white">Admin Profile</Text>
            <Text className="text-gray-600 text-sm mt-1">Your own administrator identity. This is separate from the company&apos;s details (business email, GSTIN, logo), which live in <Text onPress={() => navigate('/b2b-dashboard/company-profile')} className="text-sm text-[#D71920] font-semibold underline">Company Profile</Text>.</Text>
          </View>
          <Card className="gap-5">
            <View><Label>Admin Name</Label><TextField value={form.adminName} onChangeText={set('adminName')} /></View>
            <View>
              <Label>Admin Email</Label>
              <TextField value={form.adminEmail} onChangeText={set('adminEmail')} keyboardType="email-address" autoCapitalize="none" />
              <Text className="text-xs text-gray-500 mt-1">Used to sign in and for OTP, 2FA and password recovery. Changing it does not change the company&apos;s business email.</Text>
            </View>
            <View><Label>Admin Phone</Label><TextField value={form.adminPhone} onChangeText={set('adminPhone')} keyboardType="phone-pad" /></View>
            <View className="pt-5 border-t border-gray-100 bg-red-50/50 p-4 rounded-xl border border-red-100">
              <Text className="text-lg font-medium text-red-800 mb-2">Company Owner Verification</Text>
              <Text className="text-xs text-red-600 mb-4">To update your name, admin email or phone, you must enter the original <Text className="text-xs font-bold text-red-600">Company Owner Secret Key</Text> created during registration.</Text>
              <Label>Owner Secret Key *</Label>
              <TextField value={form.secretKey} onChangeText={set('secretKey')} secure autoComplete="off" placeholder="Enter Owner Secret Key" />
            </View>
            <View className="items-end pt-4 border-t border-gray-100">
              <Pressable onPress={submit} disabled={isLoading} className={`px-6 py-2.5 bg-[#D71920] rounded-lg flex-row items-center gap-2 ${isLoading ? 'opacity-60' : ''}`}>
                {isLoading ? <Spinner size={14} /> : null}<Text className="text-white font-medium">Save Changes</Text>
              </Pressable>
            </View>
          </Card>
          <Card className="flex-row items-center gap-3 flex-wrap">
            <View className="w-10 h-10 rounded-xl bg-red-50 items-center justify-center"><Lock size={18} color="#D71920" /></View>
            <View className="flex-1 min-w-[180px]">
              <Text className="text-base font-semibold text-gray-800 dark:text-white">Password &amp; two-factor authentication</Text>
              <Text className="text-xs text-gray-500 mt-0.5">Passwords are changed in one place: Account Settings. You will need your current password, the new password twice and the Owner Secret Key.</Text>
            </View>
            <Pressable onPress={() => navigate('/settings?section=password')} className="flex-row items-center gap-1 px-4 py-2 bg-[#D71920] rounded-lg"><Text className="text-white text-sm font-medium">Change password</Text><ChevronRight size={14} color="#FFFFFF" /></Pressable>
          </Card>
          <TwoFactorToggle apiPrefix="/b2b-user/auth" />
        </>
      )}
      <OTPVerificationModal
        isOpen={otpOpen}
        onClose={() => { setOtpOpen(false); setPendingUpdateId(null); }}
        email={adminProfile?.adminEmail}
        onVerify={async (otp) => {
          const ok = await verifyAdminProfileOTP(pendingUpdateId, otp);
          if (!ok) throw new Error(useB2BAdminStore.getState().error || 'Verification failed. Please try again.');
          setForm((p) => ({ ...p, secretKey: '' }));
          fetchAdminProfile();
        }}
        onResend={async () => { await resendAdminProfileOTP(pendingUpdateId); }}
      />
    </B2BShell>
  );
}
