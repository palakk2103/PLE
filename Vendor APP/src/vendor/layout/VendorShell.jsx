import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColorScheme } from 'nativewind';
import {
  Menu, Bell, ArrowLeft, X, ChevronDown, ChevronRight, LogOut, Moon, Sun,
  Home, Package, ShoppingBag, Inbox, File, MessageSquare, RefreshCw, Star, TrendingDown,
  CreditCard, MessageCircle, Tag, Truck, Users, BarChart2, TrendingUp, FileText,
  IndianRupee, Settings, User,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorNotificationStore } from '../../modules/Vendor/store/vendorNotificationStore';
import { useThemeStore } from '../../shared/store/themeStore';
import vendorMenu from '../../modules/Vendor/config/vendorMenu.json';
import api from '../../shared/utils/api';

/**
 * The web's VendorLayout on a phone: a header (menu, page title, theme,
 * notifications) over the page, and the VendorSidebar menu as a drawer.
 * The bottom tabs are the navigator's (VendorTabs).
 */

const ICONS = {
  Dashboard: Home, Products: Package, Orders: ShoppingBag, 'B2B Enquiries': Inbox, 'Business RFQs': File,
  'Customer RFQs': File, 'Multi-item RFQs': File, 'Product Enquiries': MessageSquare, 'Source Now': Inbox, 'Return Requests': RefreshCw,
  'Product Reviews': Star, 'Stock Management': TrendingDown, 'Wallet History': CreditCard, Chat: MessageCircle,
  'Brand & Category Applications': Package, 'B2C Returns & ZIP Evidence': RefreshCw,
  'Admin Support Chat': MessageSquare, 'Festival Campaigns': Tag, 'Shipping Management': Truck, Customers: Users,
  'Support Escalations': MessageSquare, 'Inventory Reports': BarChart2, 'Performance Metrics': TrendingUp,
  Documents: File, 'Legal Documents': FileText, 'QMF & e-NACH': CreditCard, Analytics: BarChart2, 'Sales Report': BarChart2, Earnings: IndianRupee, Settings, Profile: User,
};

const CHILD_ROUTES = {
  '/vendor/products': {
    'Manage Products': '/vendor/products/manage-products',
    'Add Product': '/vendor/products/add-product',
    'Bulk Upload Products': '/vendor/products/bulk-upload',
    'Add Refurbished Product': '/vendor/products/add-product?condition=refurbished',
  },
  '/vendor/orders': {
    'All Orders': '/vendor/orders/all-orders',
    'Bulk Orders': '/vendor/orders/bulk-orders',
    'Order Tracking': '/vendor/orders/order-tracking',
  },
  '/vendor/b2b-enquiries': {
    'B2B Seller Application': '/vendor/b2b-application',
    'All Enquiries': '/vendor/b2b-enquiries/all',
    'B2B Orders': '/vendor/b2b-enquiries/orders',
    'B2B Analytics': '/vendor/b2b-enquiries/analytics',
    'B2B Settings': '/vendor/b2b-enquiries/settings',
  },
  '/vendor/earnings': {
    'Earnings Overview': '/vendor/earnings/overview',
    Wallet: '/vendor/earnings/wallet',
    Withdrawals: '/vendor/earnings/withdrawals',
    Transactions: '/vendor/earnings/transactions',
    Settlements: '/vendor/earnings/settlements',
  },
  '/vendor/settings': {
    'Store Settings': '/vendor/settings/store',
    'GST Settings': '/vendor/settings/gst',
    'Payment Settings': '/vendor/settings/payment',
    'Shipping Settings': '/vendor/settings/shipping',
  },
};

/** Managed (PLE-run) shops see only these, as on the web. */
const MANAGED_TITLES = ['Dashboard', 'Products', 'Orders', 'Return Requests', 'Admin Support Chat', 'Profile'];

function VendorDrawer({ open, onClose }) {
  const insets = useSafeAreaInsets();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { vendor, logout } = useVendorAuthStore();
  const [expanded, setExpanded] = useState(null);
  const managed = vendor?.role === 'managed_vendor';
  // Direct RFQs can no longer be created; the menu stays only for vendors who still have old ones.
  const [hasDirectRfqs, setHasDirectRfqs] = useState(false);
  useEffect(() => {
    if (!open || managed) return;
    api.get('/vendor/direct-rfq', { skipErrorToast: true })
      .then((res) => setHasDirectRfqs(Array.isArray(res?.data) && res.data.length > 0))
      .catch(() => {});
  }, [open, managed]);
  const items = (managed ? vendorMenu.filter((i) => MANAGED_TITLES.includes(i.title)) : vendorMenu)
    .filter((i) => i.route !== '/vendor/direct-rfqs' || hasDirectRfqs);

  const go = (route) => { onClose(); navigate(route); };
  const isActive = (route) => (route === '/vendor/dashboard' ? pathname === route : pathname.startsWith(route));

  const signOut = () => {
    onClose();
    logout();
    toast.success('Logged out successfully');
    navigate('/vendor/login', { reset: true });
  };

  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 flex-row">
        <View style={{ paddingTop: insets.top, paddingBottom: insets.bottom, width: '80%', maxWidth: 320 }} className="bg-[#1C1412] h-full">
          <View className="flex-row items-center justify-between px-4 py-4 border-b border-white/10">
            <View className="flex-1 min-w-0">
              <Text className="text-white font-extrabold text-[16px]" numberOfLines={1}>{vendor?.storeName || vendor?.name || 'Vendor Store'}</Text>
              <Text className="text-[#C8B3A3] text-xs mt-0.5" numberOfLines={1}>{managed ? 'PLE managed shop' : vendor?.email || 'Vendor panel'}</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close menu" className="p-1.5">
              <X size={20} color="#C8B3A3" />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 10, paddingBottom: 24 }}>
            {items.map((item) => {
              const Icon = ICONS[item.title] || File;
              const children = (item.children || []).filter((c) => CHILD_ROUTES[item.route]?.[c]);
              const active = isActive(item.route);
              const isOpen = expanded === item.title || (expanded === null && active && children.length > 0);
              return (
                <View key={item.title}>
                  <Pressable
                    onPress={() => (children.length ? setExpanded(isOpen ? '' : item.title) : go(item.route))}
                    className={`flex-row items-center gap-3 px-3 py-3 rounded-xl ${active ? 'bg-white/10' : ''}`}
                  >
                    <Icon size={18} color={active ? '#FFFFFF' : '#C8B3A3'} />
                    <Text className={`flex-1 text-[14px] ${active ? 'text-white font-bold' : 'text-[#E8DCD3]'}`}>{item.title}</Text>
                    {children.length ? (isOpen ? <ChevronDown size={16} color="#C8B3A3" /> : <ChevronRight size={16} color="#C8B3A3" />) : null}
                  </Pressable>
                  {isOpen ? (
                    <View className="ml-9 mb-1">
                      <Pressable onPress={() => go(item.route)} className="py-2.5 px-2">
                        <Text className={`text-[13px] ${pathname === item.route ? 'text-white font-bold' : 'text-[#C8B3A3]'}`}>{item.title} home</Text>
                      </Pressable>
                      {children.map((c) => {
                        const route = CHILD_ROUTES[item.route][c];
                        return (
                          <Pressable key={c} onPress={() => go(route)} className="py-2.5 px-2">
                            <Text className={`text-[13px] ${pathname === route.split('?')[0] ? 'text-white font-bold' : 'text-[#C8B3A3]'}`}>{c}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : null}
                </View>
              );
            })}
            <Pressable onPress={signOut} className="flex-row items-center gap-3 px-3 py-3 rounded-xl mt-3 border-t border-white/10">
              <LogOut size={18} color="#F87171" />
              <Text className="text-[14px] text-red-400 font-bold">Logout</Text>
            </Pressable>
          </ScrollView>
        </View>
        <Pressable onPress={onClose} className="flex-1 bg-black/50" accessibilityLabel="Close menu" />
      </View>
    </Modal>
  );
}

/**
 * Page frame for every signed-in vendor screen.
 *  - `title`: header title. `back`: show a back arrow instead of the menu
 *    (stack screens); tabs keep the menu.
 *  - `scroll` (default true): wrap children in a ScrollView; pass false for
 *    screens that bring their own FlatList.
 *  - `refreshControl`: pull-to-refresh for the ScrollView.
 *  - `right`: extra header actions.
 */
export function VendorShell({ title, back = false, scroll = true, refreshControl, right, children, contentClassName }) {
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  const { theme, toggleTheme } = useThemeStore();
  const unreadCount = useVendorNotificationStore((s) => s.unreadCount);
  const fetchNotifications = useVendorNotificationStore((s) => s.fetchNotifications);

  // The web header polls notifications every minute.
  useEffect(() => {
    fetchNotifications?.();
    const id = setInterval(() => fetchNotifications?.(), 60000);
    return () => clearInterval(id);
  }, [fetchNotifications]);

  const iconColor = dark ? '#E4E4E7' : '#374151';

  return (
    <Screen className="bg-gray-50 dark:bg-[#0F0F0F]">
      <View className="flex-row items-center gap-2 px-3 h-14 bg-white dark:bg-[#121212] border-b border-gray-200 dark:border-white/10">
        {back ? (
          <Pressable onPress={() => navigate(-1)} hitSlop={10} accessibilityLabel="Back" className="p-2 rounded-full">
            <ArrowLeft size={20} color={iconColor} />
          </Pressable>
        ) : (
          <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} accessibilityLabel="Open menu" className="p-2 rounded-full">
            <Menu size={22} color={iconColor} />
          </Pressable>
        )}
        <Text className="flex-1 text-[17px] font-bold text-gray-800 dark:text-white" numberOfLines={1}>{title}</Text>
        {right}
        <Pressable onPress={toggleTheme} hitSlop={8} accessibilityLabel="Toggle theme" className="p-2 rounded-full">
          {theme === 'dark' ? <Sun size={19} color={iconColor} /> : <Moon size={19} color={iconColor} />}
        </Pressable>
        <Pressable onPress={() => navigate('/vendor/notifications')} hitSlop={8} accessibilityLabel="Notifications" className="p-2 rounded-full">
          <Bell size={20} color={iconColor} />
          {unreadCount > 0 ? (
            <View className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-500 items-center justify-center">
              <Text className="text-[9px] font-bold text-white">{unreadCount > 9 ? '9+' : unreadCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {scroll ? (
        <ScrollView
          className="flex-1"
          contentContainerClassName={contentClassName || 'p-4 gap-4 pb-8'}
          refreshControl={refreshControl}
          keyboardShouldPersistTaps="handled"
        >
          {children}
        </ScrollView>
      ) : (
        <View className="flex-1">{children}</View>
      )}

      <VendorDrawer open={menuOpen} onClose={() => setMenuOpen(false)} />
    </Screen>
  );
}

export default VendorShell;
