import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { launchImageLibrary } from 'react-native-image-picker';
import { useForm } from 'react-hook-form';
import {
  ArrowLeft, User, Mail, Phone, Lock, Camera, Save, LogOut, Trash2, ChevronRight, TrendingUp, Briefcase, Shield, Settings,
  MessageSquare, Package, FileText, MapPin, Bell, Heart, Award, Tag, HelpCircle, Users, Clock, AlertTriangle, Star,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { FormInput, TextField, Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import { useAuthStore } from '../../shared/store/authStore';
import { useLoyaltyStore } from '../../shared/store/loyaltyStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { isValidEmail, isValidPhone } from '../../shared/utils/helpers';
import PhoneVerifyStatus from '../../shared/components/PhoneVerifyStatus';
import { performUserLogout } from '../../shared/utils/userLogout';
import {
  OTPVerificationModal, PasswordStrengthMeter, B2BBusinessBadge, B2BBusinessDashboard, MyProductEnquiries,
} from './ProfileParts';
import { MyCoupons } from './MyCoupons';

const RED = '#7B0A0A';
const DELETE_REASONS = [
  'Privacy concerns / Remove my personal data', 'No longer shopping or using this account', 'Created a duplicate account',
  'Issues with orders or customer experience', 'Too many promotional notifications', 'Other reason',
];
const LEGAL = [
  ['execution-acceptance', 'Execution & Acceptance Policy', FileText, '/execution-acceptance-policy'],
  ['privacy', 'Privacy Policy', FileText, '/privacy-policy'],
  ['terms', 'Terms & Conditions', FileText, '/terms-and-conditions'],
  ['agreement', 'User Agreement', FileText, '/user-agreement'],
  ['return', 'Return Policy', FileText, '/return-policy'],
  ['business-onboarding', 'Business Onboarding Policy', FileText, '/business-onboarding-policy'],
  ['shipping-delivery', 'Shipping and Delivery Policy', FileText, '/shipping-and-delivery-policy'],
  ['warranty', 'Warranty Policy', FileText, '/warranty-policy'],
  ['about', 'About Us', Users, '/about-us'],
];
const TITLES = {
  summary: 'Business Summary', personal: 'Personal Information', password: 'Change Password', offers: 'My Offers',
  loyalty: 'My Loyalty Points', feedback: 'Give Feedback', 'product-enquiries': 'My Enquiries',
};

function MenuRow({ icon: Icon, label, badge, onPress, tint = RED, bg = 'bg-[#7B0A0A]/10', first }) {
  return (
    <Pressable onPress={onPress} className={`flex-row items-center justify-between p-4 bg-white dark:bg-zinc-900 active:bg-gray-50 ${first ? '' : 'border-t border-gray-50 dark:border-zinc-800'}`}>
      <View className="flex-row items-center gap-4 flex-1">
        <View className={`w-10 h-10 rounded-xl items-center justify-center ${bg}`}><Icon size={18} color={tint} /></View>
        <Text className="font-bold text-gray-700 dark:text-zinc-200 text-sm flex-1">{label}</Text>
      </View>
      <View className="flex-row items-center gap-2">
        {badge ? <View className="min-w-[20px] h-5 px-2 rounded-full bg-red-500 items-center justify-center"><Text className="text-white text-[10px] font-bold">{badge}</Text></View> : null}
        <ChevronRight size={16} color="#9CA3AF" />
      </View>
    </Pressable>
  );
}

function Avatar({ user, size = 80 }) {
  return (
    <LinearGradient colors={['#7B0A0A', '#AE020B']} style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {user?.avatar
        ? <Image source={{ uri: imageUri(user.avatar) }} style={{ width: size, height: size }} />
        : <Text className="text-white text-3xl font-bold">{user?.name?.charAt(0).toUpperCase() || 'U'}</Text>}
    </LinearGradient>
  );
}

/**
 * Port of UserApp/pages/Profile.jsx (the Account tab): the account menu and
 * its sections (personal info with avatar and email-change OTP, password,
 * offers, loyalty points, feedback, product enquiries, business summary) and
 * account deletion through the admin-approval request. `?tab=` opens a
 * section directly, as on the web.
 */
export function Profile() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { isBusiness } = useBusinessBuyer();
  const { user, updateProfile, verifyProfileOTP, resendProfileOTP, uploadProfileAvatar, changePassword, requestPasswordOtp, isLoading } = useAuthStore();
  const [showOtp, setShowOtp] = useState(false);
  const [pendingUpdateId, setPendingUpdateId] = useState(null);
  const activeTab = searchParams.get('tab') || 'menu';
  const setActiveTab = (tab) => setSearchParams(tab === 'menu' ? {} : { tab });

  const unread = useUserNotificationStore((s) => s.unreadCount);
  const ensureNotifications = useUserNotificationStore((s) => s.ensureHydrated);
  const wishlistCount = useWishlistStore((s) => s.getItemCount());
  const { companyProfile, fetchCompanyProfile } = useB2BAdminStore();
  const isB2BAdmin = user?.role === 'b2bAdmin';
  const isB2BUser = isB2BAdmin || user?.role === 'b2bEmployee';
  const company = isB2BUser ? companyProfile : null;
  const loyalty = useLoyaltyStore();
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackText, setFeedbackText] = useState('');
  const [deletion, setDeletion] = useState({ deletionStatus: 'NONE', request: null });
  const [showDelete, setShowDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteReason, setDeleteReason] = useState(DELETE_REASONS[0]);
  const [deleteNotes, setDeleteNotes] = useState('');
  const [submittingDelete, setSubmittingDelete] = useState(false);
  const [cancellingDelete, setCancellingDelete] = useState(false);
  const [dismissRejection, setDismissRejection] = useState(false);
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState('');
  // Retail accounts delete themselves after 30 days; business accounts wait for the Company's checks.
  const isRetailAccount = user?.role === 'customer';
  const deletionDate = deletion?.request?.scheduledFor
    ? new Date(deletion.request.scheduledFor).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : null;

  useEffect(() => {
    if (user && (user.role === 'customer' || isB2BUser)) {
      loyalty.fetchBalance();
      loyalty.fetchConfig(user.role);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, isB2BUser]);
  useEffect(() => { if (isB2BUser) fetchCompanyProfile(); }, [isB2BUser, fetchCompanyProfile]);
  useEffect(() => { if (activeTab === 'loyalty') loyalty.fetchHistory(1, 20); /* eslint-disable-next-line */ }, [activeTab]);
  useEffect(() => { ensureNotifications(); }, [ensureNotifications]);

  const personalDefaults = { name: user?.name || '', email: user?.email || '', phone: user?.phone || '', gender: user?.gender || '', dob: user?.dob || '' };
  const personal = useForm({ defaultValues: personalDefaults });
  const password = useForm({ defaultValues: { currentPassword: '', newPassword: '', confirmPassword: '' } });
  const newPassword = password.watch('newPassword');
  useEffect(() => { personal.reset(personalDefaults); /* eslint-disable-next-line */ }, [user]);

  const [editing, setEditing] = useState(false);
  const [passwordOtp, setPasswordOtp] = useState(null); // { current, next, pendingUpdateId }

  const onPersonalSubmit = async (data) => {
    try {
      const res = await updateProfile({
        name: data?.name, phone: data?.phone, gender: data?.gender, dob: data?.dob,
        ...(!isB2BUser && data?.email ? { email: data.email.trim() } : {}),
      });
      setEditing(false);
      if (res?.pendingUpdateId) {
        setPendingUpdateId(res.pendingUpdateId);
        setShowOtp(true);
        toast.success('OTP sent to your current email to confirm the new email.');
      } else if (res?.success) {
        toast.success('Profile updated successfully!');
      }
    } catch (error) {
      toast.error(error.message || 'Failed to update profile');
    }
  };

  const onPasswordSubmit = async (data) => {
    try {
      const pendingUpdateId = await requestPasswordOtp(data.currentPassword, data.newPassword);
      setPasswordOtp({ current: data.currentPassword, next: data.newPassword, pendingUpdateId });
      toast.success('We emailed you a verification code.');
    } catch (error) {
      toast.error(error.message || 'Failed to change password');
    }
  };

  const fetchDeletion = async () => {
    try {
      const res = await api.get('/user/account-deletion-request/status');
      if (res?.data) setDeletion(res.data);
    } catch { /* ignore */ }
  };
  useEffect(() => { if (user) fetchDeletion(); }, [user]);

  const submitDelete = async () => {
    if (!deletePassword.trim()) { toast.error('Please enter your account password to confirm.'); return; }
    setSubmittingDelete(true);
    try {
      const res = await api.post('/user/account-deletion-request', { password: deletePassword, reason: deleteReason, additionalFeedback: deleteNotes.trim() });
      toast.success(res?.message || 'Account deletion request sent to the Company for review!');
      setShowDelete(false);
      setDeletePassword('');
      setDeleteNotes('');
      if (user?.role === 'customer') {
        toast.success('You have been signed out. Changed your mind? Sign in within 30 days to restore your account.');
        performUserLogout('/login');
        return;
      }
      await fetchDeletion();
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to submit deletion request');
    } finally {
      setSubmittingDelete(false);
    }
  };

  const sendCancel = async (body) => {
    setCancellingDelete(true);
    try {
      await api.post('/user/account-deletion-request/cancel', body);
      toast.success(isRetailAccount ? 'Your account has been restored.' : 'Deletion request withdrawn. Your account is active again.');
      setShowWithdraw(false);
      setWithdrawReason('');
      await fetchDeletion();
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to cancel deletion request');
    } finally {
      setCancellingDelete(false);
    }
  };

  const cancelDelete = () => {
    if (!isRetailAccount) { setShowWithdraw(true); return; }
    Alert.alert('Restore account', 'Restore your account and cancel the deletion?', [
      { text: 'No', style: 'cancel' },
      { text: 'Yes, restore it', onPress: () => sendCancel({}) },
    ]);
  };

  const pickAvatar = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.85, maxWidth: 1200, maxHeight: 1200 });
    const asset = res?.assets?.[0];
    if (!asset) return;
    const type = asset.type || 'image/jpeg';
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(type)) { toast.error('Only JPEG, PNG, WEBP and GIF images are allowed.'); return; }
    if (asset.fileSize > 5 * 1024 * 1024) { toast.error('Image size must be 5MB or less.'); return; }
    try {
      await uploadProfileAvatar({ uri: asset.uri, name: asset.fileName || 'avatar.jpg', type });
      toast.success('Profile picture updated successfully!');
    } catch (error) {
      toast.error(error?.message || 'Failed to upload profile picture');
    }
  };

  const menu = isBusiness ? [
    ['b2b-dashboard', 'Enterprise Dashboard', TrendingUp, '/b2b-dashboard'],
    ['summary', 'Business Summary', Briefcase],
    ['personal', 'Personal Information', User],
    ['legal-documents', 'Legal & Policies', Shield, isB2BAdmin ? '/b2b-dashboard/legal-documents' : '/terms-and-conditions'],
    ['settings', 'Settings', Settings, '/settings', '#4B5563', 'bg-gray-100'],
  ] : [
    ['personal', 'Personal Information', User],
    ['product-enquiries', 'My Enquiries', MessageSquare],
    ['orders', 'My Orders', Package, '/orders'],
    ['returns', 'My Returns', Package, '/returns'],
    ['product-requests', 'My Source Now Requests', FileText, '/product-requests'],
    ['consumer-rfqs', 'My Quotation Requests', FileText, '/consumer-rfqs'],
    ['addresses', 'My Addresses', MapPin, '/addresses'],
    ['notifications', 'Notifications', Bell, '/notifications', null, null, unread > 0 ? unread : null],
    ['wishlist', 'My Wishlist', Heart, '/wishlist', '#EF4444', 'bg-red-50', wishlistCount > 0 ? wishlistCount : null],
    ['loyalty', 'My Loyalty Points', Award, null, null, null, `${loyalty.availablePoints} Pts`],
    ['offers', 'My Offers', Tag],
    ['password', 'Change Password', Lock],
    ['support-tickets', 'My Support Tickets', MessageSquare, '/support-tickets'],
    ['my-chats', 'My Store Chats', MessageSquare, '/chats'],
    ['help', 'Help & Support', HelpCircle, '/help-support'],
    ['feedback', 'Give Feedback', MessageSquare],
    ['settings', 'Settings', Settings, '/settings', '#4B5563', 'bg-gray-100'],
  ];

  const header = activeTab !== 'menu' ? (
    <View className="flex-row items-center gap-3 px-4 py-3 bg-white dark:bg-zinc-950 border-b border-gray-100 dark:border-zinc-800">
      <Pressable onPress={() => setActiveTab('menu')} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
      <Text className="text-lg font-bold text-gray-800 dark:text-white">{TITLES[activeTab] || 'Account'}</Text>
    </View>
  ) : null;

  const pendingDeletion = deletion?.deletionStatus === 'PENDING' || deletion?.request?.status === 'PENDING';

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      {header}
      <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: activeTab === 'menu' ? 16 : 0, paddingBottom: 40, gap: 24 }}>
        {activeTab === 'menu' ? (
          <>
            <View className="bg-white dark:bg-zinc-900 rounded-2xl p-6 items-center border border-gray-100 dark:border-zinc-800">
              <View className="mb-4"><Avatar user={user} /></View>
              <Text className="text-xl font-extrabold text-gray-800 dark:text-white mb-1 text-center">{user?.name || 'Guest Account'}</Text>
              <Text className="text-gray-500 text-sm mb-2 font-medium text-center">{user ? user?.email : 'Log in to view your orders, quotes, and settings'}</Text>
              {user ? <B2BBusinessBadge className="mb-4" /> : null}
              <View className="flex-row gap-2 w-full mt-2">
                {user ? (
                  <>
                    <Pressable onPress={() => setActiveTab('personal')} className="flex-1 py-3 rounded-xl bg-red-50 border border-red-200 items-center"><Text className="text-[#7B0A0A] font-bold text-sm">View Profile</Text></Pressable>
                    {isBusiness ? (
                      <Pressable onPress={() => navigate('/b2b-dashboard')} className="flex-1 rounded-xl overflow-hidden">
                        <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                          <TrendingUp size={15} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Enterprise Dashboard</Text>
                        </LinearGradient>
                      </Pressable>
                    ) : null}
                  </>
                ) : (
                  <Pressable onPress={() => navigate('/login')} className="flex-1 rounded-xl overflow-hidden">
                    <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 14, alignItems: 'center' }}>
                      <Text className="text-white font-bold text-sm">Sign In / Register</Text>
                    </LinearGradient>
                  </Pressable>
                )}
              </View>
            </View>

            <B2BBusinessDashboard />

            <View className="gap-3">
              <Text className="px-2 text-xs font-bold text-gray-400 uppercase tracking-wider">Account Settings</Text>
              <View className="rounded-2xl overflow-hidden border border-gray-100 dark:border-zinc-800">
                {menu.map(([id, label, Icon, link, tint, bg, badge], i) => (
                  <MenuRow key={id} first={i === 0} icon={Icon} label={label} badge={badge} tint={tint || RED} bg={bg || 'bg-[#7B0A0A]/10'} onPress={() => (link ? navigate(link) : setActiveTab(id))} />
                ))}
              </View>
            </View>

            <View className="gap-3">
              <Text className="px-2 text-xs font-bold text-gray-400 uppercase tracking-wider">Legal & Policies</Text>
              <View className="rounded-2xl overflow-hidden border border-gray-100 dark:border-zinc-800">
                {LEGAL.map(([id, label, Icon, link], i) => <MenuRow key={id} first={i === 0} icon={Icon} label={label} bg="bg-red-50" onPress={() => navigate(link)} />)}
              </View>
            </View>

            <View className="gap-2 pt-2">
              <Pressable onPress={() => performUserLogout('/')} className="flex-row items-center justify-center gap-3 p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800">
                <LogOut size={18} color="#6B7280" /><Text className="text-gray-700 dark:text-zinc-200 font-bold text-sm">Sign Out</Text>
              </Pressable>
              <Pressable onPress={() => setShowDelete(true)} className="flex-row items-center justify-center gap-3 p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-red-100">
                <Trash2 size={18} color="#DC2626" /><Text className="text-red-600 font-bold text-sm">Delete Account</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {isBusiness && activeTab === 'summary' ? <View className="p-4"><B2BBusinessDashboard /></View> : null}

        {activeTab === 'personal' ? (
          <View className="bg-white dark:bg-zinc-900 p-4 gap-4">
            <View className="flex-row items-center gap-4 mb-2">
              <View>
                <Avatar user={user} />
                <Pressable onPress={pickAvatar} disabled={isLoading} className="absolute bottom-0 right-0 w-8 h-8 bg-white border-2 border-[#7B0A0A] rounded-full items-center justify-center" accessibilityLabel="Change profile picture">
                  <Camera size={14} color={RED} />
                </Pressable>
              </View>
              <View>
                <Text className="text-gray-600 text-sm mb-1">Profile Picture</Text>
                <Text className="text-xs text-gray-500">JPG, PNG or GIF. Max size 5MB</Text>
              </View>
            </View>

            <View pointerEvents={editing ? 'auto' : 'none'} className={`gap-4 ${editing ? '' : 'opacity-70'}`}>
            <FormInput control={personal.control} name="name" label="Full Name" icon={User} placeholder="Your full name" error={personal.formState.errors.name}
              rules={{ required: 'Name is required', minLength: { value: 2, message: 'Name must be at least 2 characters' } }} />
            <View>
              <FormInput control={personal.control} name="email" label={isB2BAdmin ? 'Admin Email (sign-in)' : isB2BUser ? 'Work Email (sign-in)' : 'Email Address'}
                icon={Mail} placeholder="your.email@example.com" keyboardType="email-address" autoCapitalize="none" editable={!isB2BUser}
                error={personal.formState.errors.email} rules={{ required: 'Email is required', validate: (v) => isValidEmail(v) || 'Please enter a valid email' }} />
              <Text className="mt-1 text-xs text-gray-500">
                {isB2BAdmin ? "Your personal sign-in email, separate from the company's Business Email. Change it in Enterprise Dashboard > Admin Profile."
                  : isB2BUser ? 'Your sign-in email. Ask your company admin to change it.' : 'Changing your email requires OTP verification.'}
              </Text>
            </View>
            <FormInput control={personal.control} name="phone" label="Phone Number" icon={Phone} placeholder="1234567890" keyboardType="phone-pad" editable={isB2BUser || !user?.phone}
              error={personal.formState.errors.phone} rules={{ validate: (v) => !v || isValidPhone(v) || 'Please enter a valid phone number' }} />
            <View className="flex-row gap-4">
              <View className="flex-1">
                <Text className="text-xs font-semibold text-gray-700 mb-1.5">Gender</Text>
                <Select value={personal.watch('gender')} onChange={(v) => personal.setValue('gender', v)} placeholder="Select Gender" title="Gender"
                  options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Other' }, { value: 'prefer_not_to_say', label: 'Prefer not to say' }]} />
              </View>
              <View className="flex-1">
                <Text className="text-xs font-semibold text-gray-700 mb-1.5">Date of Birth</Text>
                <DateInput value={personal.watch('dob') ? String(personal.watch('dob')).slice(0, 10) : ''} onChange={(v) => personal.setValue('dob', v)} max={new Date().toISOString().slice(0, 10)}
                  className="border-2 border-gray-200 rounded-xl px-3 py-3" />
              </View>
            </View>
            {!isB2BUser && user?.phone ? <Text className="text-xs text-gray-500">Your phone number cannot be changed. Contact Help & Support if you have lost it.</Text> : null}
            {!isB2BUser ? <PhoneVerifyStatus /> : null}
            </View>
            {editing ? (
            <Pressable onPress={personal.handleSubmit(onPersonalSubmit)} disabled={isLoading} className={`rounded-xl overflow-hidden ${isLoading ? 'opacity-50' : ''}`}>
              <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Save size={16} color="#FFFFFF" /><Text className="text-white font-semibold">{isLoading ? 'Saving...' : 'Save Changes'}</Text>
              </LinearGradient>
            </Pressable>
            ) : null}
            <Pressable onPress={() => { if (editing) personal.reset(personalDefaults); setEditing(!editing); }} className={`rounded-xl py-3 items-center ${editing ? 'bg-gray-100' : 'bg-[#7B0A0A]'}`}>
              <Text className={`font-semibold ${editing ? 'text-gray-700' : 'text-white'}`}>{editing ? 'Cancel' : 'Edit Profile'}</Text>
            </Pressable>

            {isBusiness || user?.companyName ? (
              <View className="mt-4 pt-6 border-t border-gray-200 gap-3">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-2 flex-1"><Briefcase size={18} color="#AE020B" /><Text className="font-extrabold text-gray-800 text-base">Business Profile Details</Text></View>
                  <View className="px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200"><Text className="text-xs font-bold uppercase text-amber-700">{company?.verificationStatus || user?.verificationStatus || 'Pending Verification'}</Text></View>
                </View>
                <View className="bg-gray-50 rounded-2xl p-4 border border-gray-100 gap-3">
                  {[['Company Name', company?.companyName || user?.companyName || 'Not Set'], ['Company Type', company?.businessType || company?.companyType || user?.businessType || 'Not Set'],
                    ['GST Number', company?.gstNumber || user?.gstNumber || 'Not Set'], ['Business Address', company?.businessAddress || company?.companyAddress || user?.businessAddress || 'Not Set']].map(([l, v]) => (
                    <View key={l}><Text className="text-gray-400 font-medium text-xs">{l}</Text><Text className="font-bold text-gray-800 text-sm">{v}</Text></View>
                  ))}
                </View>
              </View>
            ) : null}

            <View className="mt-4 pt-6 border-t border-red-100 gap-3">
              <Text className="text-red-600 font-extrabold text-base">Account Lifecycle & Security</Text>
              {deletion?.companyLocked ? (
                <View className="border border-amber-300 bg-amber-50 rounded-2xl p-4">
                  <Text className="text-xs text-amber-900">Your company has requested to delete its account, so new purchases and requests are paused. You can still see and finish existing orders. Please contact your company admin.</Text>
                </View>
              ) : null}
              {pendingDeletion ? (
                <View className="border-2 border-amber-300 bg-amber-50/70 rounded-2xl p-5 gap-3">
                  <View className="flex-row items-center gap-2.5">
                    <View className="p-2 rounded-xl bg-amber-200/70"><Clock size={18} color="#92400E" /></View>
                    <View className="flex-1">
                      <Text className="font-extrabold text-amber-900 text-sm">{deletionDate ? `Your account will be deleted on ${deletionDate}` : 'Account Deletion Request Under Company Review'}</Text>
                      <Text className="text-xs text-amber-700">Submitted on: {deletion?.request?.createdAt ? new Date(deletion.request.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</Text>
                    </View>
                  </View>
                  <View className="bg-white/80 rounded-xl p-3 border border-amber-200/60 gap-1">
                    <Text className="text-xs text-gray-700"><Text className="font-bold text-gray-900 text-xs">Reason:</Text> {deletion?.request?.reason || 'Not specified'}</Text>
                    {deletion?.request?.additionalFeedback ? <Text className="text-xs text-gray-600"><Text className="font-bold text-gray-900 text-xs">Additional Notes:</Text> {deletion.request.additionalFeedback}</Text> : null}
                  </View>
                  <Text className="text-xs text-amber-800 leading-relaxed">{deletionDate
                    ? 'You can restore your account any time before this date. After that it cannot be restored. Your order and invoice records are kept.'
                    : isRetailAccount
                      ? 'Your account deletion request has been sent to the Company for verification. You cannot place new orders while it is under review.'
                      : 'The Company is completing its checks. New orders, RFQs and purchases are paused. You can still finish existing orders, payments and invoices.'}</Text>
                  <Pressable onPress={cancelDelete} disabled={cancellingDelete} className={`self-start px-4 py-2 bg-white border border-amber-300 rounded-xl ${cancellingDelete ? 'opacity-50' : ''}`}>
                    <Text className="text-amber-900 font-bold text-xs">{cancellingDelete ? 'Please wait...' : isRetailAccount ? 'Restore my account' : 'Withdraw request'}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  {deletion?.request?.status === 'REJECTED' && !dismissRejection ? (
                    <View className="border border-rose-300 bg-rose-50/80 rounded-2xl p-4 gap-2">
                      <View className="flex-row items-start justify-between gap-2">
                        <View className="flex-row items-center gap-2 flex-1"><AlertTriangle size={15} color="#E11D48" /><Text className="text-rose-800 font-bold text-sm flex-1">Previous Deletion Request Declined by the Company</Text></View>
                        <Text onPress={() => setDismissRejection(true)} className="text-rose-500 text-xs font-bold">✕ Dismiss</Text>
                      </View>
                      <Text className="text-xs text-rose-700"><Text className="font-bold text-xs text-rose-700">Company Remarks:</Text> {deletion.request.adminRemarks || 'Request could not be approved at this time.'}</Text>
                      <Text className="text-[11px] text-gray-500">Your account is active. If the issues are resolved or you&apos;d like to try again, you can submit a new request.</Text>
                    </View>
                  ) : null}
                  <View className="border border-red-200 bg-red-50/20 rounded-2xl p-5 gap-4">
                    <View>
                      <Text className="font-bold text-gray-800 text-sm">Delete Account</Text>
                      <Text className="text-xs text-gray-500 mt-1">{isRetailAccount
                        ? 'Your account is deleted 30 days after you ask. You can restore it any time within those 30 days.'
                        : 'Business account deletion requires Company verification. Purchases are paused until the checks are complete, and you can withdraw the request before then.'}</Text>
                    </View>
                    <Pressable onPress={() => setShowDelete(true)} className="self-start py-2.5 px-4 bg-red-600 rounded-xl"><Text className="text-white font-bold text-xs">Request Account Deletion</Text></Pressable>
                  </View>
                </>
              )}
            </View>
          </View>
        ) : null}

        {activeTab === 'product-enquiries' ? <View className="p-4"><MyProductEnquiries /></View> : null}

        {activeTab === 'password' && isB2BAdmin ? (
          <View className="bg-white p-6 m-4 rounded-2xl gap-3">
            <Text className="text-lg font-bold text-gray-800">Change Password</Text>
            <Text className="text-sm text-gray-600">Company admins change their password in Account Settings, with the current password, the new password twice and the Company Owner Secret Key.</Text>
            <Pressable onPress={() => navigate('/settings?section=password')} className="self-start px-4 py-2.5 rounded-xl bg-[#7B0A0A]"><Text className="text-white font-bold text-sm">Open Account Settings</Text></Pressable>
          </View>
        ) : null}
        {activeTab === 'password' && !isB2BAdmin ? (
          <View className="bg-white dark:bg-zinc-900 p-4 gap-4">
            <FormInput control={password.control} name="currentPassword" label="Current Password" icon={Lock} secure placeholder="Current Password"
              error={password.formState.errors.currentPassword} rules={{ required: 'Current password is required' }} />
            <View>
              <FormInput control={password.control} name="newPassword" label="New Password" icon={Lock} secure placeholder="New Password"
                error={password.formState.errors.newPassword} rules={{ required: 'New password is required', minLength: { value: 6, message: 'Password must be at least 6 characters' } }} />
              <PasswordStrengthMeter password={newPassword} />
            </View>
            <FormInput control={password.control} name="confirmPassword" label="Confirm New Password" icon={Lock} secure placeholder="Confirm Password"
              error={password.formState.errors.confirmPassword} rules={{ required: 'Please confirm your password', validate: (v) => v === newPassword || 'Passwords do not match' }} />
            <Pressable onPress={password.handleSubmit(onPasswordSubmit)} disabled={isLoading} className={`rounded-xl overflow-hidden ${isLoading ? 'opacity-50' : ''}`}>
              <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Save size={16} color="#FFFFFF" /><Text className="text-white font-semibold">{isLoading ? 'Changing Password...' : 'Change Password'}</Text>
              </LinearGradient>
            </Pressable>
          </View>
        ) : null}

        {activeTab === 'offers' ? (
          <View className="p-4 gap-4">
            <Text className="text-lg font-bold text-gray-800 dark:text-white">My Offers & Coupons</Text>
            <MyCoupons />
          </View>
        ) : null}

        {activeTab === 'feedback' ? (
          <View className="bg-white dark:bg-zinc-900 p-4 gap-5">
            <View>
              <Text className="text-lg font-bold text-gray-800 dark:text-white">Give Feedback</Text>
              <Text className="text-sm text-gray-500 mt-1">We value your feedback. Please share your rating and comments.</Text>
            </View>
            <View>
              <Text className="text-sm font-semibold text-gray-700 mb-2">How would you rate your experience?</Text>
              <View className="flex-row gap-2">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Pressable key={s} onPress={() => setFeedbackRating(s)} hitSlop={4}>
                    <Star size={32} color={s <= feedbackRating ? '#FBBF24' : '#D1D5DB'} fill={s <= feedbackRating ? '#FBBF24' : 'transparent'} />
                  </Pressable>
                ))}
              </View>
            </View>
            <View>
              <Text className="text-sm font-semibold text-gray-700 mb-2">Write your comments (optional)</Text>
              <TextField multiline value={feedbackText} onChangeText={setFeedbackText} placeholder="Tell us what we can improve, or what you liked..." inputClassName="min-h-[120px]" />
            </View>
            <Pressable onPress={() => { toast.success('Thank you for your valuable feedback!'); setFeedbackText(''); setFeedbackRating(5); setActiveTab('personal'); }} className="rounded-xl overflow-hidden">
              <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                <Save size={16} color="#FFFFFF" /><Text className="text-white font-semibold">Submit Feedback</Text>
              </LinearGradient>
            </Pressable>
          </View>
        ) : null}

        {activeTab === 'loyalty' ? (
          <View className="p-4 gap-4">
            <LinearGradient colors={['#7B0A0A', '#AE020B']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 16, padding: 20 }}>
              <View className="flex-row items-center gap-3">
                <View className="w-12 h-12 rounded-full bg-white/20 items-center justify-center"><Award size={24} color="#FFFFFF" /></View>
                <View>
                  <Text className="text-white/80 text-xs font-semibold">Available Points</Text>
                  <Text className="text-white text-3xl font-black">{loyalty.availablePoints}</Text>
                </View>
              </View>
              <Text className="text-white/80 text-xs mt-3">1 Rupee = {loyalty.conversionRatio} Points</Text>
            </LinearGradient>
            <View className="flex-row flex-wrap" style={{ gap: 10 }}>
              {[['Total Earned', loyalty.lifetimeEarned, 'Lifetime Rewards'], ['Total Redeemed', loyalty.lifetimeRedeemed, 'Saved Money'],
                ['B2C Earned', loyalty.b2cLifetimeEarned, 'B2C Shopping'], ['B2B Earned', loyalty.b2bLifetimeEarned, 'B2B Shopping']].map(([l, v, s]) => (
                <View key={l} style={{ width: '48%' }} className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800">
                  <Text className="text-xs text-gray-500 font-semibold">{l}</Text>
                  <Text className="text-2xl font-black text-gray-900 dark:text-white">{v}</Text>
                  <Text className="text-[11px] text-gray-400">{s}</Text>
                </View>
              ))}
            </View>
            <View className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800">
              <View className="flex-row items-center justify-between mb-3">
                <View><Text className="text-base font-bold text-gray-800 dark:text-white">Points Transaction History</Text><Text className="text-xs text-gray-500">Track your points lifecycle updates</Text></View>
                <Text onPress={() => navigate('/loyalty-history')} className="text-xs font-bold text-[#7B0A0A]">View Full History →</Text>
              </View>
              {(loyalty.history || []).length === 0 ? <Text className="text-center text-sm text-gray-500 py-6">No point transactions recorded.</Text> : loyalty.history.map((item, i) => (
                // eslint-disable-next-line react/no-array-index-key
                <View key={i} className="flex-row items-center justify-between py-2.5 border-b border-gray-50">
                  <View className="flex-1">
                    <Text className="text-xs font-bold text-gray-800 dark:text-white">{item.orderRef}</Text>
                    <Text className="text-[11px] text-gray-400">{new Date(item.date).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
                  </View>
                  <View className="items-end">
                    {item.earnedPoints > 0 ? <Text className="text-xs font-bold text-emerald-600">+{item.earnedPoints}</Text> : null}
                    {item.redeemedPoints > 0 ? <Text className="text-xs font-bold text-red-600">-{item.redeemedPoints}</Text> : null}
                    <Text className="text-[11px] text-gray-500">Bal {item.balance}</Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      {showWithdraw ? (
        <View className="absolute inset-0 bg-black/50 justify-center p-4">
          <View className="bg-white rounded-3xl p-6 gap-4">
            <View>
              <Text className="text-lg font-extrabold text-gray-900">Withdraw deletion request</Text>
              <Text className="text-xs text-gray-500 mt-1">Your account will work normally again, with all its data.</Text>
            </View>
            <View>
              <Text className="text-xs font-bold text-gray-700 mb-1.5">Why are you withdrawing it? <Text className="text-red-500">*</Text></Text>
              <TextField multiline maxLength={500} value={withdrawReason} onChangeText={setWithdrawReason} placeholder="e.g. We have decided to continue our business on PLE" />
            </View>
            <Pressable onPress={() => sendCancel({ reason: withdrawReason.trim() })} disabled={!withdrawReason.trim() || cancellingDelete} className={`py-3 rounded-xl bg-[#7B0A0A] items-center ${!withdrawReason.trim() || cancellingDelete ? 'opacity-50' : ''}`}>
              <Text className="text-white font-bold text-sm">{cancellingDelete ? 'Withdrawing...' : 'Withdraw request'}</Text>
            </Pressable>
            <Pressable onPress={() => { setShowWithdraw(false); setWithdrawReason(''); }} disabled={cancellingDelete} className="py-3 rounded-xl bg-gray-100 items-center">
              <Text className="text-gray-700 font-bold text-sm">Keep request</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* Delete Account Request */}
      {showDelete ? (
        <View className="absolute inset-0 bg-black/50 justify-center p-4">
          <View className="bg-white rounded-3xl p-6 gap-4">
            <View className="items-center gap-2">
              <View className="w-14 h-14 rounded-full bg-red-50 items-center justify-center"><Trash2 size={26} color="#DC2626" /></View>
              <Text className="text-lg font-extrabold text-gray-900">Request Account Deletion</Text>
              {isRetailAccount ? (
                <Text className="text-xs text-gray-600 text-center">Your account will be <Text className="font-bold text-xs">deleted after 30 days</Text>. Until then you can sign in and restore it.</Text>
              ) : (
                <Text className="text-xs text-gray-600 text-center">Your account will <Text className="font-bold text-xs">not be deleted immediately</Text>. It is closed only after the Company has checked your open orders, payments and dues.</Text>
              )}
            </View>
            <View className="flex-row items-center gap-2 bg-amber-50 p-3 rounded-xl"><Clock size={14} color="#B45309" /><Text className="text-[11px] text-amber-800 flex-1">{isRetailAccount
              ? 'Your name, email, phone and addresses will be erased. Order and invoice records are kept, as the law requires. Finish any open orders or refunds first.'
              : `New orders, RFQs and purchases are paused${user?.role === 'b2bAdmin' ? ' for your whole company' : ''} while the request is open. Invoices and transaction records are kept.`}</Text></View>
            <View>
              <Text className="text-xs font-bold text-gray-700 mb-1.5">Reason for leaving <Text className="text-red-500">*</Text></Text>
              <Select value={deleteReason} onChange={setDeleteReason} options={DELETE_REASONS} title="Reason for leaving" />
            </View>
            <View>
              <Text className="text-xs font-bold text-gray-700 mb-1.5">Additional Comments / Feedback (Optional)</Text>
              <TextField multiline value={deleteNotes} onChangeText={setDeleteNotes} placeholder="Please let us know how we could improve..." />
            </View>
            <View>
              <Text className="text-xs font-bold text-gray-700 mb-1.5">Confirm by typing your account password <Text className="text-red-500">*</Text></Text>
              <TextField secure value={deletePassword} onChangeText={setDeletePassword} placeholder="Enter account password" />
            </View>
            <Pressable onPress={submitDelete} disabled={!deletePassword.trim() || submittingDelete} className={`flex-row items-center justify-center gap-2 py-3 rounded-xl bg-red-600 ${!deletePassword.trim() || submittingDelete ? 'opacity-50' : ''}`}>
              <Trash2 size={15} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{submittingDelete ? 'Submitting Request...' : 'Submit Deletion Request'}</Text>
            </Pressable>
            <Pressable onPress={() => { setShowDelete(false); setDeletePassword(''); setDeleteNotes(''); }} disabled={submittingDelete} className="py-3 rounded-xl bg-gray-100 items-center">
              <Text className="text-gray-700 font-bold text-sm">Cancel</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <OTPVerificationModal
        isOpen={Boolean(passwordOtp)}
        email={user?.email}
        onClose={() => setPasswordOtp(null)}
        onVerify={async (otp) => {
          await changePassword(passwordOtp.current, passwordOtp.next, { pendingUpdateId: passwordOtp.pendingUpdateId, otp });
          toast.success('Password changed successfully!');
          password.reset();
          setPasswordOtp(null);
        }}
        onResend={async () => {
          const pendingUpdateId = await requestPasswordOtp(passwordOtp.current, passwordOtp.next);
          setPasswordOtp((v) => ({ ...v, pendingUpdateId }));
          toast.success('OTP resent successfully');
        }}
      />
      <OTPVerificationModal
        isOpen={showOtp}
        onClose={() => { setShowOtp(false); setPendingUpdateId(null); }}
        email={user?.email}
        onVerify={async (otp) => { await verifyProfileOTP(pendingUpdateId, otp); toast.success('Email updated successfully!'); setShowOtp(false); setPendingUpdateId(null); }}
        onResend={async () => { await resendProfileOTP(pendingUpdateId); toast.success('OTP resent successfully'); }}
      />
    </Screen>
  );
}

export default Profile;
