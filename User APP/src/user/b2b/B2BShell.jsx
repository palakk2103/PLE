import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  Menu, Bell, ArrowLeft, ShoppingBag, Sun, Moon, Home, Users, Briefcase, User, Settings, LogOut, X, FileText,
  TrendingUp, MessageCircle, DollarSign, MessageSquare, CreditCard, HelpCircle, AlertTriangle, Layers,
} from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { getMyB2BPermissions } from '../../modules/B2BAdmin/services/b2bAdminService';
import { useB2bStore } from '../../shared/store/b2bStore';
import { useThemeStore } from '../../shared/store/themeStore';
import { performUserLogout } from '../../shared/utils/userLogout';

const NAV = [
  ['Enterprise Dashboard', '/b2b-dashboard/overview', Home],
  ['Employees', '/b2b-dashboard/employees', Users],
  ['Employee Purchases', '/b2b-dashboard/employee-purchases', ShoppingBag],
  ['Wallet Requests', '/b2b-dashboard/wallet-requests', DollarSign],
  ['RFQs', '/b2b-dashboard/rfqs', FileText],
  ['Multi-item RFQs', '/b2b-dashboard/multi-rfqs', Layers],
  ['Quotations', '/b2b-dashboard/quotations', TrendingUp],
  ['Source Now', '/b2b-dashboard/product-requests', Briefcase],
  ['RFQ Discussions', '/b2b-dashboard/discussions', MessageCircle],
  ['Shop Chats', '/b2b-dashboard/shop-chats', MessageSquare],
  ['Order Confirmations', '/b2b-dashboard/purchase-orders', DollarSign],
  ['Company POs', '/b2b-dashboard/company-pos', FileText],
  ['PO Requests', '/b2b-dashboard/po-requests', FileText],
  ['PO Signatories', '/b2b-dashboard/po-signatories', User],
  ['Business Wallet', '/wallet', CreditCard],
  ['Company Profile', '/b2b-dashboard/company-profile', Briefcase],
  ['Legal Documents', '/b2b-dashboard/legal-documents', FileText],
  ['Admin Profile', '/b2b-dashboard/admin-profile', User],
  ['Support Desk', '/b2b-dashboard/support', HelpCircle],
  ['Notifications', '/b2b-dashboard/notifications', Bell],
  ['Settings', '/b2b-dashboard/settings', Settings],
];
// Which employee permission unlocks each menu item (admins see everything).
const EMPLOYEE_MENU_PERMISSION = { RFQs: 'rfq', 'Multi-item RFQs': 'rfq', Quotations: 'rfq', 'RFQ Discussions': 'rfq', 'Source Now': 'sourceNow', 'Shop Chats': 'shopChats', 'Support Desk': 'supportDesk' };
const EMPLOYEE_ALWAYS_VISIBLE = ['Order Confirmations', 'PO Requests'];

/** B2BAdmin/components/CompanyLogo: the company's logo, or a briefcase on the brand gradient. */
export function CompanyLogo({ size = 40, rounded = 12 }) {
  const companyProfile = useB2BAdminStore((s) => s.companyProfile);
  const loadCompanyBranding = useB2BAdminStore((s) => s.loadCompanyBranding);
  const [broken, setBroken] = useState(false);
  const url = companyProfile?.companyLogo?.url;
  useEffect(() => { if (!companyProfile) loadCompanyBranding(); }, [companyProfile, loadCompanyBranding]);
  useEffect(() => { setBroken(false); }, [url]);
  if (url && !broken) {
    return <Image source={{ uri: imageUri(url) }} onError={() => setBroken(true)} resizeMode="contain" style={{ width: size, height: size, borderRadius: rounded, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#F3F4F6' }} />;
  }
  return (
    <LinearGradient colors={['#D71920', '#B51218']} style={{ width: size, height: size, borderRadius: rounded, alignItems: 'center', justifyContent: 'center' }}>
      <Briefcase size={Math.round(size * 0.45)} color="#FFFFFF" />
    </LinearGradient>
  );
}

function useMenuItems() {
  const adminProfile = useB2BAdminStore((s) => s.adminProfile);
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';
  const [permissions, setPermissions] = useState(adminProfile?.b2bPermissions || null);
  // Always ask the server: the admin may have changed this employee's access since sign-in.
  useEffect(() => {
    if (!isEmployee) return undefined;
    let alive = true;
    getMyB2BPermissions().then((res) => { if (alive) setPermissions(res.data?.permissions || null); }).catch(() => {});
    return () => { alive = false; };
  }, [isEmployee]);
  return {
    isEmployee,
    items: NAV.filter(([name]) => {
      if (!isEmployee) return true;
      if (EMPLOYEE_ALWAYS_VISIBLE.includes(name)) return true;
      const key = EMPLOYEE_MENU_PERMISSION[name];
      return Boolean(key) && permissions?.[key] !== false;
    }),
  };
}

/** B2BSidebar as a slide-in panel. */
function B2BSidebar({ open, onClose }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const insets = useSafeAreaInsets();
  const companyName = useB2BAdminStore((s) => s.companyProfile?.companyName);
  const { items, isEmployee } = useMenuItems();
  const go = (path) => { onClose(); navigate(path); };
  const backToStore = () => { try { useB2bStore.getState().setUserRole('business_buyer'); } catch { /* ignore */ } go('/profile'); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 flex-row">
        <View className="w-72 bg-black" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
          <View className="h-16 flex-row items-center justify-between px-4 border-b border-white/10">
            <View className="flex-row items-center gap-3 flex-1">
              <CompanyLogo size={40} />
              <View className="flex-1">
                <Text className="font-semibold text-white text-sm" numberOfLines={1}>{isEmployee ? 'Enterprise Employee' : 'Enterprise Admin'}</Text>
                {companyName ? <Text className="text-[11px] text-gray-400" numberOfLines={1}>{companyName}</Text> : null}
              </View>
            </View>
            <Pressable onPress={onClose} className="p-2 rounded-lg" accessibilityLabel="Close menu"><X size={20} color="#9CA3AF" /></Pressable>
          </View>
          <View className="px-3 pt-3 pb-1">
            <Pressable onPress={backToStore} className="flex-row items-center justify-between px-3.5 py-2.5 bg-white/5 rounded-xl border border-white/10">
              <View className="flex-row items-center gap-2.5">
                <View className="w-6 h-6 rounded-lg bg-white/5 items-center justify-center"><ArrowLeft size={12} color="#9CA3AF" /></View>
                <Text className="text-gray-300 text-sm font-semibold">Back to B2B Store</Text>
              </View>
              <ShoppingBag size={14} color="#6B7280" />
            </Pressable>
          </View>
          <ScrollView className="flex-1" contentContainerStyle={{ padding: 12 }}>
            {items.map(([name, path, Icon]) => {
              const active = pathname.startsWith(path);
              return (
                <Pressable key={name} onPress={() => go(path)} className={`flex-row items-center px-4 py-3 mb-1 rounded-xl ${active ? 'bg-[#D71920]' : ''}`}>
                  <Icon size={19} color={active ? '#FFFFFF' : '#6B7280'} />
                  <Text className={`ml-3 text-sm font-medium ${active ? 'text-white' : 'text-gray-400'}`}>{name}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <View className="p-3 border-t border-white/10">
            <Pressable onPress={() => { onClose(); performUserLogout('/profile'); }} className="flex-row items-center px-4 py-3 rounded-xl">
              <LogOut size={19} color="#F43F5E" /><Text className="ml-3 text-sm font-medium text-[#f43f5e]">Logout</Text>
            </Pressable>
          </View>
        </View>
        <Pressable onPress={onClose} className="flex-1 bg-black/50" accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

/**
 * Port of B2BAdmin/components/Layout/B2BDashboardLayout (+ B2BHeader, B2BSidebar):
 * every /b2b-dashboard screen renders inside this. `scroll` wraps the page in a
 * ScrollView with the web's p-4 padding; pages with their own lists pass false.
 */
export function B2BShell({ children, scroll = true, refreshControl }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const { adminProfile, fetchAdminProfile, unreadNotificationsCount, fetchNotifications, companyProfile, fetchCompanyProfile } = useB2BAdminStore();
  const { theme, toggleTheme } = useThemeStore();
  const isEmployee = adminProfile?.isEmployee || adminProfile?.role === 'b2bEmployee';

  useEffect(() => { if (!companyProfile) fetchCompanyProfile(); }, [companyProfile, fetchCompanyProfile]);
  useEffect(() => { if (!adminProfile) fetchAdminProfile(); fetchNotifications(1); }, [adminProfile, fetchAdminProfile, fetchNotifications]);

  const backToStore = () => { try { useB2bStore.getState().setUserRole('business_buyer'); } catch { /* ignore */ } navigate('/profile'); };
  const showResubmit = companyProfile?.verificationStatus === 'Resubmission Required' && pathname !== '/b2b-dashboard/legal-documents';

  return (
    <Screen className="bg-gray-50 dark:bg-[#0A0A0A]">
      <View className="h-14 bg-white dark:bg-[#121212] border-b border-gray-200 dark:border-white/10 flex-row items-center justify-between px-3">
        <View className="flex-row items-center gap-2">
          <Pressable onPress={() => setOpen(true)} className="p-2" accessibilityLabel="Open menu"><Menu size={22} color="#6B7280" /></Pressable>
          <CompanyLogo size={30} rounded={8} />
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable onPress={backToStore} className="flex-row items-center gap-1.5 px-3 py-1.5 bg-gray-100 dark:bg-white/5 rounded-lg border border-gray-200 dark:border-white/10">
            <ArrowLeft size={13} color="#374151" /><Text className="text-xs font-bold text-gray-700 dark:text-gray-200">Store</Text>
          </Pressable>
          <Pressable onPress={toggleTheme} className="p-1.5 rounded-lg border border-gray-200 dark:border-white/10" accessibilityLabel="Toggle theme">
            {theme === 'dark' ? <Sun size={16} color="#FBBF24" /> : <Moon size={16} color="#374151" />}
          </Pressable>
          <Pressable onPress={() => navigate('/b2b-dashboard/notifications')} className="p-1.5" accessibilityLabel="Notifications">
            <Bell size={20} color="#6B7280" />
            {unreadNotificationsCount > 0 ? (
              <View className="absolute top-0 right-0 h-4 min-w-[16px] px-0.5 items-center justify-center rounded-full bg-red-500"><Text className="text-[10px] font-bold text-white">{unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}</Text></View>
            ) : null}
          </Pressable>
          <View className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900/60 items-center justify-center" accessibilityLabel={isEmployee ? 'Enterprise Employee' : 'Enterprise Admin'}>
            <Text className="text-blue-700 dark:text-blue-300 font-bold text-xs">{adminProfile?.adminName?.charAt(0) || 'A'}</Text>
          </View>
        </View>
      </View>
      {showResubmit ? (
        <View className="bg-amber-400 px-4 py-2.5 flex-row items-center justify-between gap-2">
          <View className="flex-row items-center gap-2 flex-1"><AlertTriangle size={16} color="#451A03" /><Text className="text-amber-950 font-bold text-xs flex-1">Action Required: Administrator requested document re-upload. Verification is currently pending your submission.</Text></View>
          <Pressable onPress={() => navigate('/b2b-dashboard/legal-documents')}><Text className="text-amber-950 font-extrabold text-xs underline">Legal Documents →</Text></Pressable>
        </View>
      ) : null}
      {scroll ? (
        <ScrollView keyboardShouldPersistTaps="handled" refreshControl={refreshControl} contentContainerStyle={{ padding: 16, paddingBottom: 48, gap: 16 }}>{children}</ScrollView>
      ) : <View className="flex-1">{children}</View>}
      <B2BSidebar open={open} onClose={() => setOpen(false)} />
    </Screen>
  );
}

export default B2BShell;
