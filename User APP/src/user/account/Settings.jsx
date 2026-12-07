import { useEffect, useState } from 'react';
import { BackHandler, Image, Pressable, ScrollView, Switch, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useForm } from 'react-hook-form';
import { ArrowLeft, User, Mail, Phone, Save, Bell, Globe, Moon, Sun, MapPin, ChevronRight, Shield, HelpCircle, LogOut, Lock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { FormInput, TextField, Select } from '../../kit/form';
import { useAuthStore } from '../../shared/store/authStore';
import { useThemeStore } from '../../shared/store/themeStore';
import TwoFactorToggle from '../../shared/components/TwoFactorToggle';
import { isValidPhone } from '../../shared/utils/helpers';
import { performUserLogout } from '../../shared/utils/userLogout';
import { requestAdminPasswordChange, verifyAdminPasswordChange, resendAdminPasswordChangeOTP } from '../../modules/B2BAdmin/services/b2bAdminService';
import { OTPVerificationModal } from './ProfileParts';

const SECTIONS = ['general', 'profile', 'password', 'notifications', '2fa'];
const TITLES = { general: 'Settings', profile: 'Edit Profile', password: 'Change Password', notifications: 'Notification Preferences', '2fa': 'Two-Factor Authentication' };
// Company admins use the same rule as B2B registration.
const B2B_ADMIN_PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const DEFAULT_PREFS = { orderUpdates: true, promotions: false, newsletter: true, smsAlerts: false };
const PREF_ROWS = [
  ['orderUpdates', 'Order Updates', 'Emails for order placements and status changes'],
  ['promotions', 'Promotions & Discounts', 'Alerts on newly released discount coupons and sales'],
  ['newsletter', 'Newsletters', 'Weekly updates and curated product collections'],
  ['smsAlerts', 'SMS Alerts', 'Immediate SMS updates for dispatch notifications'],
];

function IconBox({ icon: Icon }) {
  return <View className="w-10 h-10 rounded-xl bg-red-50 dark:bg-red-950/30 items-center justify-center"><Icon size={18} color="#7B0A0A" /></View>;
}
function Row({ icon, title, subtitle, onPress, right, chevron = true }) {
  const body = (
    <View className="flex-row items-center justify-between p-4 gap-3">
      <View className="flex-row items-center gap-3 flex-1">
        <IconBox icon={icon} />
        <View className="flex-1">
          <Text className="font-bold text-gray-700 dark:text-gray-200 text-sm">{title}</Text>
          <Text className="text-gray-400 dark:text-gray-500 text-xs">{subtitle}</Text>
        </View>
      </View>
      {right || (chevron && onPress ? <ChevronRight size={18} color="#9CA3AF" /> : null)}
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}
const Group = ({ title, children }) => (
  <View className="gap-3">
    <Text className="text-xs font-bold text-gray-400 dark:text-gray-500 uppercase tracking-wider px-1">{title}</Text>
    <View className="bg-white dark:bg-[#1A1A1A] rounded-2xl overflow-hidden border border-gray-100 dark:border-white/5">
      {children.filter(Boolean).map((c, i) => <View key={i} className={i ? 'border-t border-gray-50 dark:border-white/5' : ''}>{c}</View>)}
    </View>
  </View>
);

/** Port of UserApp/pages/Settings.jsx */
export function Settings() {
  const navigate = useNavigate();
  const { user, updateProfile, changePassword, isLoading } = useAuthStore();
  const { theme, toggleTheme } = useThemeStore();
  const [searchParams] = useSearchParams();
  const requested = searchParams.get('section');
  const [section, setSection] = useState(SECTIONS.includes(requested) ? requested : 'general');
  const isCompanyAdmin = user?.role === 'b2bAdmin';
  const [passwordOtp, setPasswordOtp] = useState({ open: false, pendingUpdateId: null });
  const [submittingPassword, setSubmittingPassword] = useState(false);

  const [prefs, setPrefs] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('user-notification-prefs') || 'null');
      if (saved && typeof saved === 'object') return { ...DEFAULT_PREFS, ...saved };
    } catch { /* default below */ }
    return DEFAULT_PREFS;
  });
  const [language, setLanguage] = useState(() => localStorage.getItem('user-language') || 'en');
  useEffect(() => { localStorage.setItem('user-notification-prefs', JSON.stringify(prefs)); }, [prefs]);
  useEffect(() => { localStorage.setItem('user-language', language); }, [language]);

  const profileForm = useForm({ defaultValues: { name: user?.name || '', phone: user?.phone || '' } });
  const passwordForm = useForm({ defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '', secretKey: '' } });
  const newPassword = passwordForm.watch('newPassword');
  useEffect(() => { if (user) profileForm.reset({ name: user.name || '', phone: user.phone || '' }); }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Android back steps out of a sub-section first, as the web header's back arrow does.
  useEffect(() => {
    if (section === 'general') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { setSection('general'); return true; });
    return () => sub.remove();
  }, [section]);

  const onProfileSubmit = async (data) => {
    try {
      await updateProfile({ name: data.name, phone: data.phone });
      toast.success('Profile settings updated successfully!');
      setSection('general');
    } catch (error) { toast.error(error?.message || 'Failed to update profile settings'); }
  };

  const onPasswordSubmit = async (data) => {
    // Company admins: Owner Secret Key checked on the server, then an OTP to the admin email.
    if (isCompanyAdmin) {
      setSubmittingPassword(true);
      try {
        const res = await requestAdminPasswordChange({ currentPassword: data.currentPassword, newPassword: data.newPassword, confirmPassword: data.confirmPassword, secretKey: data.secretKey });
        setPasswordOtp({ open: true, pendingUpdateId: res?.data?.pendingUpdateId });
        toast.success('OTP sent to your admin email to confirm the change.');
      } catch (error) {
        toast.error(error?.response?.data?.message || error?.message || 'Failed to change password');
      } finally { setSubmittingPassword(false); }
      return;
    }
    try {
      await changePassword(data.currentPassword, data.newPassword);
      toast.success('Password changed successfully!');
      passwordForm.reset();
      setSection('general');
    } catch (error) { toast.error(error?.message || 'Failed to change password'); }
  };

  const togglePref = (key) => { setPrefs((p) => ({ ...p, [key]: !p[key] })); toast.success('Notification preferences updated'); };
  const back = () => (section !== 'general' ? setSection('general') : navigate(-1));
  const pe = profileForm.formState.errors;
  const we = passwordForm.formState.errors;

  const FormButtons = ({ onSubmit, disabled, label }) => (
    <View className="flex-row gap-3 pt-2">
      <Pressable onPress={() => setSection('general')} className="flex-1 py-3 rounded-xl bg-gray-100 dark:bg-white/10 items-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
      <Pressable onPress={onSubmit} disabled={disabled} className={`flex-1 py-3 rounded-xl bg-[#7B0A0A] flex-row items-center justify-center gap-2 ${disabled ? 'opacity-60' : ''}`}><Save size={16} color="#FFFFFF" /><Text className="font-semibold text-white">{label}</Text></Pressable>
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-[#121212]">
      <View className="px-4 py-4 bg-white dark:bg-[#1A1A1A] border-b border-gray-200 dark:border-white/10 flex-row items-center gap-3">
        <Pressable onPress={back} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <Text className="text-xl font-bold text-gray-800 dark:text-white">{TITLES[section]}</Text>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
        {section === 'general' ? (
          <View className="gap-6">
            <View className="bg-white dark:bg-[#1A1A1A] p-5 rounded-2xl border border-gray-100 dark:border-white/5 flex-row items-center gap-4">
              <LinearGradient colors={['#AE020B', '#F87171']} start={{ x: 0, y: 1 }} end={{ x: 1, y: 0 }} style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                {user?.avatar ? <Image source={{ uri: imageUri(user.avatar) }} style={{ width: 56, height: 56 }} /> : <Text className="text-white text-xl font-extrabold">{user?.name?.charAt(0).toUpperCase() || 'U'}</Text>}
              </LinearGradient>
              <View className="flex-1">
                <Text className="font-extrabold text-gray-800 dark:text-white text-lg" numberOfLines={1}>{user?.name || 'User'}</Text>
                <Text className="text-gray-500 dark:text-gray-400 text-sm" numberOfLines={1}>{user?.email || 'No email provided'}</Text>
              </View>
              <Pressable onPress={() => setSection('profile')} className="px-4 py-1.5 bg-red-50 dark:bg-red-950/30 rounded-lg border border-red-100"><Text className="text-[#7B0A0A] dark:text-red-400 text-xs font-bold">Edit Profile</Text></Pressable>
            </View>

            <Group title="App Settings">
              {[
                <Row key="t" icon={theme === 'dark' ? Moon : Sun} title="Dark Theme" subtitle="Switch between light and dark modes" right={<Switch value={theme === 'dark'} onValueChange={toggleTheme} trackColor={{ true: '#DC2626', false: '#E5E7EB' }} thumbColor="#FFFFFF" />} />,
                <Row key="l" icon={Globe} title="Language" subtitle="Select your preferred language" right={(
                  <View style={{ width: 120 }}>
                    <Select value={language} onChange={(v) => { setLanguage(v); toast.success(`Language set to ${v === 'en' ? 'English' : 'Hindi'}`); }} options={[{ value: 'en', label: 'English' }, { value: 'hi', label: 'हिन्दी (Hindi)' }]} title="Language" />
                  </View>
                )} />,
                <Row key="n" icon={Bell} title="Notification Settings" subtitle="Manage push & email notifications" onPress={() => setSection('notifications')} />,
              ]}
            </Group>

            <Group title="Account & Security">
              {[
                <Row key="p" icon={Lock} title="Change Password" subtitle="Update your security credentials" onPress={() => setSection('password')} chevron={false} />,
                <Row key="2" icon={Shield} title="Two-Factor Authentication" subtitle="Manage your 2FA settings" onPress={() => setSection('2fa')} />,
                <Row key="a" icon={MapPin} title="Saved Addresses" subtitle="Manage your shipping destinations" onPress={() => navigate('/addresses')} />,
                <Row key="h" icon={HelpCircle} title="Help & Support" subtitle="Find FAQs or contact support agent" onPress={() => navigate('/help-support')} />,
              ]}
            </Group>

            <Pressable onPress={() => performUserLogout('/')} className="flex-row items-center justify-center gap-2 py-3.5 rounded-2xl bg-white dark:bg-[#1A1A1A] border border-red-100 dark:border-red-900/30">
              <LogOut size={18} color="#DC2626" /><Text className="text-red-600 font-bold">Sign Out</Text>
            </Pressable>
          </View>
        ) : null}

        {section === 'profile' ? (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-2xl p-5 border border-gray-100 dark:border-white/5 gap-4">
            <FormInput control={profileForm.control} name="name" label="Full Name" icon={User} placeholder="Your name" error={pe.name}
              rules={{ required: 'Name is required', minLength: { value: 2, message: 'Name must be at least 2 characters' } }} />
            <FormInput control={profileForm.control} name="phone" label="Phone Number" icon={Phone} placeholder="Your phone number" keyboardType="phone-pad" error={pe.phone}
              rules={{ validate: (v) => !v || isValidPhone(v) || 'Please enter a valid phone number' }} />
            <View>
              <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">Email Address (Read Only)</Text>
              <TextField icon={Mail} value={user?.email || ''} editable={false} inputClassName="text-gray-500" />
            </View>
            <FormButtons onSubmit={profileForm.handleSubmit(onProfileSubmit)} disabled={isLoading} label="Save Changes" />
          </View>
        ) : null}

        {section === 'password' ? (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-2xl p-5 border border-gray-100 dark:border-white/5 gap-4">
            <FormInput control={passwordForm.control} name="currentPassword" label="Current Password" secure placeholder="Current password" error={we.currentPassword}
              rules={{ required: 'Current password is required' }} />
            <FormInput control={passwordForm.control} name="newPassword" label="New Password" secure placeholder="New password" error={we.newPassword}
              rules={{
                required: 'New password is required',
                minLength: { value: 6, message: 'Password must be at least 6 characters' },
                validate: (v) => !isCompanyAdmin || B2B_ADMIN_PASSWORD_RULE.test(v) || 'Min 8 characters with upper-case, lower-case and a number',
              }} />
            <FormInput control={passwordForm.control} name="confirmPassword" label="Confirm New Password" secure placeholder="Confirm new password" error={we.confirmPassword}
              rules={{ required: 'Please confirm your new password', validate: (v) => v === newPassword || 'Passwords do not match' }} />
            {isCompanyAdmin ? (
              <View>
                <FormInput control={passwordForm.control} name="secretKey" label="Company Owner Secret Key" secure autoComplete="off" placeholder="Secret key created at company registration" error={we.secretKey}
                  rules={{ required: 'Owner Secret Key is required' }} />
                <Text className="text-xs text-gray-500 mt-2">After this, we email a one-time code to your admin email to confirm the change.</Text>
              </View>
            ) : null}
            <FormButtons onSubmit={passwordForm.handleSubmit(onPasswordSubmit)} disabled={isLoading || submittingPassword} label="Update Password" />
          </View>
        ) : null}

        {section === 'notifications' ? (
          <View className="gap-4">
            <View className="bg-white dark:bg-[#1A1A1A] rounded-2xl border border-gray-100 dark:border-white/5 overflow-hidden">
              {PREF_ROWS.map(([key, title, sub], i) => (
                <View key={key} className={`flex-row items-center justify-between p-4 gap-3 ${i ? 'border-t border-gray-50 dark:border-white/5' : ''}`}>
                  <View className="flex-1">
                    <Text className="font-bold text-gray-700 dark:text-gray-200 text-sm">{title}</Text>
                    <Text className="text-gray-400 dark:text-gray-500 text-xs">{sub}</Text>
                  </View>
                  <Switch value={!!prefs[key]} onValueChange={() => togglePref(key)} trackColor={{ true: '#7B0A0A', false: '#E5E7EB' }} thumbColor="#FFFFFF" />
                </View>
              ))}
            </View>
            <Pressable onPress={() => setSection('general')} className="py-3 rounded-xl bg-gray-100 dark:bg-white/10 items-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Back to Settings</Text></Pressable>
          </View>
        ) : null}

        {section === '2fa' ? (
          <View className="gap-4">
            <TwoFactorToggle apiPrefix="/user/auth" />
            <Pressable onPress={() => setSection('general')} className="py-3 rounded-xl bg-gray-100 dark:bg-white/10 items-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Back to Settings</Text></Pressable>
          </View>
        ) : null}
      </ScrollView>

      <OTPVerificationModal
        isOpen={passwordOtp.open}
        email={user?.email}
        onClose={() => setPasswordOtp({ open: false, pendingUpdateId: null })}
        onVerify={async (otp) => {
          await verifyAdminPasswordChange({ pendingUpdateId: passwordOtp.pendingUpdateId, otp });
          toast.success('Password changed successfully. Other devices have been signed out.');
          passwordForm.reset();
          setSection('general');
        }}
        onResend={async () => {
          await resendAdminPasswordChangeOTP({ pendingUpdateId: passwordOtp.pendingUpdateId });
          toast.success('OTP resent.');
        }}
      />
    </Screen>
  );
}

export default Settings;
