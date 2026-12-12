import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Settings as SettingsIcon, Sun, Moon, Bell, Shield, Sliders, Check, Save, RefreshCw, Briefcase, User, CreditCard, FileText, Truck, Mail, MessageSquare, ArrowRight, Lock, Volume2, ExternalLink } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { useThemeStore } from '../../shared/store/themeStore';
import TwoFactorToggle from '../../shared/components/TwoFactorToggle';
import { B2BShell } from './B2BShell';

const STORAGE_KEY = 'b2b-dashboard-settings';
const DEFAULT_SETTINGS = {
  language: 'en', timezone: 'Asia/Kolkata', currency: 'INR', compactView: false,
  defaultRfqValidityDays: 15, defaultDeliveryUrgency: 'Standard (7-10 Days)', preferredPaymentTerms: 'Net 30 Days',
  autoNotifyMatchingVendors: true, allowAlternativeQuotes: true, requireGstInvoice: true,
  emailRfqQuotes: true, emailOrderUpdates: true, smsUrgentAlerts: true, inAppChatAlerts: true, soundAlerts: true, weeklyDigest: false,
};
const TABS = [['general', 'General & Appearance', Sliders], ['procurement', 'RFQ & Procurement', Briefcase], ['notifications', 'Notification Alerts', Bell], ['security', 'Security & Access', Shield]];
const Box = ({ children }) => <View className="bg-white dark:bg-[#121212] rounded-2xl border border-gray-100 dark:border-white/10 p-5 gap-4">{children}</View>;
const H = ({ icon: Icon, color, title, sub }) => (
  <View><View className="flex-row items-center gap-2"><Icon size={16} color={color} /><Text className="text-base font-bold text-gray-800 dark:text-white">{title}</Text></View>{sub ? <Text className="text-xs text-gray-500 mt-1">{sub}</Text> : null}</View>
);
const Label = ({ children }) => <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
function Toggle({ icon: Icon, title, sub, value, onToggle }) {
  return (
    <View className="flex-row items-center justify-between gap-3 py-2">
      <View className="flex-row items-center gap-3 flex-1">
        {Icon ? <Icon size={18} color="#6B7280" /> : null}
        <View className="flex-1"><Text className="text-sm font-semibold text-gray-800 dark:text-white">{title}</Text><Text className="text-[11px] text-gray-500">{sub}</Text></View>
      </View>
      <Switch value={!!value} onValueChange={onToggle} trackColor={{ true: '#D71920', false: '#D1D5DB' }} thumbColor="#FFFFFF" />
    </View>
  );
}

/** Port of B2BAdmin/pages/Settings.jsx */
export function B2BSettings() {
  const navigate = useNavigate();
  const { adminProfile, companyProfile, fetchCompanyProfile, fetchAdminProfile, updateCompanyProfile } = useB2BAdminStore();
  const { theme, toggleTheme } = useThemeStore();
  const [tab, setTab] = useState('general');
  const [settings, setSettings] = useState(() => {
    try { const saved = localStorage.getItem(STORAGE_KEY); if (saved) return { ...DEFAULT_SETTINGS, ...JSON.parse(saved) }; } catch { /* defaults */ }
    return DEFAULT_SETTINGS;
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => { fetchCompanyProfile(); fetchAdminProfile(); }, [fetchCompanyProfile, fetchAdminProfile]);
  useEffect(() => { if (companyProfile?.settings && typeof companyProfile.settings === 'object') setSettings((p) => ({ ...p, ...companyProfile.settings })); }, [companyProfile]);

  const update = (field, value) => setSettings((prev) => {
    const next = { ...prev, [field]: typeof value === 'function' ? value(prev[field]) : value };
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  });
  const toggle = (f) => update(f, (v) => !v);
  const save = async () => {
    setSaving(true);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      if (await updateCompanyProfile({ settings })) toast.success('Enterprise Dashboard settings saved successfully!');
    } catch { toast.success('Settings saved on this device.'); } finally { setSaving(false); }
  };
  const reset = () => Alert.alert('Reset settings', 'Are you sure you want to reset all settings to defaults?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reset', style: 'destructive', onPress: async () => {
      setSettings(DEFAULT_SETTINGS);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_SETTINGS));
      try { await updateCompanyProfile({ settings: DEFAULT_SETTINGS }); } catch { /* local reset still applies */ }
      toast.success('Settings reset to defaults');
    } },
  ]);

  const companyName = companyProfile?.companyName || 'Registered Enterprise';
  const roleName = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee' ? 'Enterprise Employee' : 'Enterprise Admin / Owner';
  const ThemeCard = ({ mode, icon: Icon, iconBg, iconColor, title, sub }) => {
    const on = theme === mode;
    return (
      <Pressable onPress={() => { if (!on) toggleTheme(); }} className={`p-4 rounded-xl border-2 flex-row items-center justify-between ${on ? 'border-[#D71920] bg-red-50/20' : 'border-gray-200 dark:border-white/10'}`}>
        <View className="flex-row items-center gap-3"><View className={`w-10 h-10 rounded-xl items-center justify-center ${iconBg}`}><Icon size={19} color={iconColor} /></View><View><Text className="text-sm font-bold text-gray-800 dark:text-white">{title}</Text><Text className="text-xs text-gray-500">{sub}</Text></View></View>
        {on ? <View className="w-5 h-5 rounded-full bg-[#D71920] items-center justify-center"><Check size={12} color="#FFFFFF" /></View> : null}
      </Pressable>
    );
  };
  const Tile = ({ to, icon: Icon, bg, color, title, sub }) => (
    <Pressable onPress={() => navigate(to)} className="bg-white dark:bg-[#121212] p-4 rounded-2xl border border-gray-100 dark:border-white/10 gap-2">
      <View className="flex-row items-center justify-between"><View className={`p-2 rounded-lg ${bg}`}><Icon size={15} color={color} /></View><ExternalLink size={14} color="#9CA3AF" /></View>
      <Text className="text-sm font-bold text-gray-800 dark:text-white">{title}</Text><Text className="text-xs text-gray-500">{sub}</Text>
    </Pressable>
  );

  return (
    <B2BShell>
      <View className="bg-white dark:bg-[#121212] rounded-2xl border border-gray-100 dark:border-white/10 p-5 gap-3">
        <View className="flex-row items-center gap-2"><View className="p-2 bg-red-50 rounded-lg"><SettingsIcon size={18} color="#D71920" /></View><Text className="text-xl font-bold text-gray-900 dark:text-white flex-1">Enterprise Dashboard Settings</Text></View>
        <Text className="text-xs text-gray-500">Manage your enterprise procurement rules, alert preferences, and account display options.</Text>
        <View className="flex-row gap-2.5">
          <Pressable onPress={reset} className="flex-row items-center gap-1.5 px-3.5 py-2 border border-gray-200 rounded-xl"><RefreshCw size={13} color="#4B5563" /><Text className="text-xs font-semibold text-gray-600">Reset</Text></Pressable>
          <Pressable onPress={save} disabled={saving} className={`flex-row items-center gap-1.5 px-5 py-2 bg-[#D71920] rounded-xl ${saving ? 'opacity-60' : ''}`}><Save size={13} color="#FFFFFF" /><Text className="text-xs font-bold text-white">{saving ? 'Saving...' : 'Save Settings'}</Text></Pressable>
        </View>
      </View>

      <LinearGradient colors={['#FEF2F2', '#FFF7ED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 16, padding: 16, gap: 10, borderWidth: 1, borderColor: '#FEE2E2' }}>
        <View className="flex-row items-center gap-3">
          <LinearGradient colors={['#D71920', '#B51218']} style={{ width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}><Text className="text-white font-bold text-lg">{companyName.charAt(0).toUpperCase() || 'B'}</Text></LinearGradient>
          <View className="flex-1">
            <Text className="text-sm font-bold text-gray-900" numberOfLines={1}>{companyName}</Text>
            <Text className="text-xs text-gray-600">Operating as: <Text className="text-xs font-semibold text-[#D71920]">{roleName}</Text>{companyProfile?.gstNumber ? ` • GST: ${companyProfile.gstNumber}` : ''}</Text>
          </View>
        </View>
        <Pressable onPress={() => navigate('/b2b-dashboard/company-profile')} className="self-start flex-row items-center gap-1"><Text className="text-xs font-semibold text-[#D71920]">Company Profile</Text><ArrowRight size={12} color="#D71920" /></Pressable>
      </LinearGradient>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {TABS.map(([id, label, Icon]) => (
          <Pressable key={id} onPress={() => setTab(id)} className={`flex-row items-center gap-2 px-3.5 py-2.5 rounded-xl ${tab === id ? 'bg-[#D71920]' : ''}`}><Icon size={15} color={tab === id ? '#FFFFFF' : '#4B5563'} /><Text className={`text-xs font-semibold ${tab === id ? 'text-white' : 'text-gray-600'}`}>{label}</Text></Pressable>
        ))}
      </ScrollView>

      {tab === 'general' ? (
        <>
          <Box>
            <H icon={Sun} color="#F59E0B" title="Theme & Interface Appearance" sub="Choose how your Enterprise workspace looks across desktop and mobile devices." />
            <ThemeCard mode="light" icon={Sun} iconBg="bg-amber-100" iconColor="#D97706" title="Light Mode" sub="Crisp, high-contrast clean look" />
            <ThemeCard mode="dark" icon={Moon} iconBg="bg-gray-800" iconColor="#FFFFFF" title="Dark Mode" sub="Sleek dark theme, easy on eyes" />
            <View className="border-t border-gray-100 pt-4 gap-4">
              <View><Label>Portal Language</Label><Select value={settings.language} onChange={(v) => update('language', v)} options={[{ value: 'en', label: 'English (Default)' }, { value: 'hi', label: 'Hindi (हिंदी)' }]} title="Portal Language" /></View>
              <View><Label>Display Currency</Label><Select value={settings.currency} onChange={(v) => update('currency', v)} options={[{ value: 'INR', label: '₹ INR (Indian Rupee)' }]} title="Display Currency" /></View>
            </View>
          </Box>
          <Tile to="/b2b-dashboard/employees" icon={User} bg="bg-blue-100" color="#2563EB" title="Employees" sub="Manage team access & permissions" />
          <Tile to="/wallet" icon={CreditCard} bg="bg-emerald-100" color="#059669" title="Business Wallet" sub="View balance & transactions" />
          <Tile to="/b2b-dashboard/rfqs" icon={Briefcase} bg="bg-amber-100" color="#D97706" title="RFQs" sub="Track procurement quotes" />
        </>
      ) : null}

      {tab === 'procurement' ? (
        <Box>
          <H icon={Briefcase} color="#D71920" title="RFQ & Procurement Default Rules" sub="These defaults will pre-populate whenever you or your employees generate a new RFQ inquiry." />
          <View><Label>Default RFQ Validity Period</Label><Select value={settings.defaultRfqValidityDays} onChange={(v) => update('defaultRfqValidityDays', Number(v))} options={[[7, '7 Days'], [15, '15 Days (Recommended)'], [30, '30 Days'], [45, '45 Days']].map(([value, label]) => ({ value, label }))} title="RFQ Validity" /></View>
          <View><Label>Preferred Delivery Timeline</Label><Select value={settings.defaultDeliveryUrgency} onChange={(v) => update('defaultDeliveryUrgency', v)} options={['Urgent (1-3 Days)', 'Priority (3-5 Days)', 'Standard (7-10 Days)', 'Flexible (15+ Days)']} title="Delivery Timeline" /></View>
          <View><Label>Preferred Payment Terms</Label><Select value={settings.preferredPaymentTerms} onChange={(v) => update('preferredPaymentTerms', v)} options={[['100% Advance', '100% Advance Payment'], ['50% Advance, 50% on Dispatch', '50% Advance, 50% on Dispatch'], ['Net 15 Days', 'Net 15 Days Credit'], ['Net 30 Days', 'Net 30 Days Credit']].map(([value, label]) => ({ value, label }))} title="Payment Terms" /></View>
          <View className="border-t border-gray-100 pt-3">
            <Toggle title="Auto-notify Verified Suppliers" sub="Instantly broadcast newly published RFQs to matching top-tier manufacturers." value={settings.autoNotifyMatchingVendors} onToggle={() => toggle('autoNotifyMatchingVendors')} />
            <Toggle title="Accept Alternative Product Quotes" sub="Allow suppliers to suggest alternative specifications or bulk discounts." value={settings.allowAlternativeQuotes} onToggle={() => toggle('allowAlternativeQuotes')} />
            <Toggle title="Strict GST Invoice Enforcement" sub="Only engage with vendors capable of providing valid GST input tax credit invoices." value={settings.requireGstInvoice} onToggle={() => toggle('requireGstInvoice')} />
          </View>
        </Box>
      ) : null}

      {tab === 'notifications' ? (
        <Box>
          <H icon={Bell} color="#3B82F6" title="Notification & Alert Preferences" sub="Choose how and when your team receives operational updates." />
          <Pressable onPress={() => toast(settings.soundAlerts ? 'Sound alerts enabled' : 'Sound alerts are off')} className="self-start flex-row items-center gap-1.5 px-3 py-1.5 border border-gray-200 rounded-lg"><Volume2 size={13} color="#F59E0B" /><Text className="text-xs font-semibold text-gray-700">Test Alert Sound</Text></Pressable>
          <Toggle icon={Mail} title="RFQ Quotation Received (Email)" sub="Receive an email whenever a supplier submits a quotation for your RFQs." value={settings.emailRfqQuotes} onToggle={() => toggle('emailRfqQuotes')} />
          <Toggle icon={Truck} title="Purchase Order Dispatch Updates (Email & In-App)" sub="Real-time alerts when logistics tracking or shipping status is updated." value={settings.emailOrderUpdates} onToggle={() => toggle('emailOrderUpdates')} />
          <Toggle icon={MessageSquare} title="RFQ Discussion & Chat Alerts" sub="Sound and visual popup badge when a seller replies to your inquiry." value={settings.inAppChatAlerts} onToggle={() => toggle('inAppChatAlerts')} />
          <Toggle icon={Volume2} title="In-App Audio Chimes" sub="Play audio sound on new order dispatch or vendor quotes." value={settings.soundAlerts} onToggle={() => toggle('soundAlerts')} />
        </Box>
      ) : null}

      {tab === 'security' ? (
        <Box>
          <H icon={Lock} color="#10B981" title="Security & Two-Factor Authentication (2FA)" sub="Protect your company portal and bulk purchasing operations with two-factor email OTP authentication." />
          <TwoFactorToggle apiPrefix="/b2b-user/auth" />
          <View className="p-4 rounded-xl border border-gray-200 gap-3">
            <View className="flex-row items-center gap-2"><User size={15} color="#D71920" /><Text className="text-sm font-bold text-gray-800 dark:text-white">Admin Credentials & Password</Text></View>
            <Text className="text-xs text-gray-500">Passwords are changed in Account Settings (current password, new password, confirmation and Owner Secret Key). Your name, admin email and phone are in Admin Profile.</Text>
            <View className="flex-row flex-wrap gap-2">
              <Pressable onPress={() => navigate('/settings?section=password')} className="px-4 py-2 bg-[#D71920] rounded-lg"><Text className="text-white text-xs font-semibold">Change Password</Text></Pressable>
              <Pressable onPress={() => navigate('/b2b-dashboard/admin-profile')} className="px-4 py-2 bg-white border border-gray-200 rounded-lg"><Text className="text-gray-700 text-xs font-semibold">Manage Admin Profile</Text></Pressable>
            </View>
          </View>
          <View className="p-4 rounded-xl border border-gray-200 gap-3">
            <View className="flex-row items-center gap-2"><FileText size={15} color="#3B82F6" /><Text className="text-sm font-bold text-gray-800 dark:text-white">GST & Compliance Documents</Text></View>
            <Text className="text-xs text-gray-500">Review uploaded certificate of incorporation, GST certificate, and MSME docs.</Text>
            <Pressable onPress={() => navigate('/b2b-dashboard/legal-documents')} className="self-start px-4 py-2 bg-white border border-gray-200 rounded-lg"><Text className="text-gray-700 text-xs font-semibold">View Legal Documents</Text></Pressable>
          </View>
        </Box>
      ) : null}
    </B2BShell>
  );
}

export default B2BSettings;
