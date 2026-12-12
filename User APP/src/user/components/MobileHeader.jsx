import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShoppingBag, Sun, Moon, ChevronDown, User, Search, Menu, MapPin } from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { useCartStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useThemeStore } from '../../shared/store/themeStore';
import { useCampaignStore } from '../../shared/store/campaignStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { categories as fallbackCategories } from '../../data/categories';
import { performUserLogout } from '../../shared/utils/userLogout';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import LucideIcon from '../../shared/components/LucideIcon';
import { Sidebar } from './Sidebar';
import { AddressBottomSheet } from './AddressBottomSheet';

const logoForLight = require('../../assets/web/ple-logo-white.png');
const logoForDark = require('../../assets/web/ple-logo-black.png');

const norm = (v) => String(v ?? '').trim();

/** Port of UserApp/components/Mobile/MobileCategoryQuickNav.jsx: the icon strip under the header. */
export function MobileCategoryQuickNav() {
  const navigate = useNavigate();
  const { search, pathname } = useLocation();
  const { categories, initialize, getRootCategories } = useCategoryStore();
  useEffect(() => { initialize(); }, [initialize]);

  const display = useMemo(() => {
    const roots = getRootCategories().filter((c) => c.isActive !== false).map((cat) => ({
      ...(fallbackCategories.find((fc) => norm(fc.id) === norm(cat.id) || fc.name?.toLowerCase() === cat.name?.toLowerCase()) || {}),
      ...cat,
    }));
    return roots.length ? roots : fallbackCategories;
  }, [categories, getRootCategories]);

  const activeId = new URLSearchParams(search).get('category');
  const allActive = (pathname === '/' || pathname === '/home') && !activeId;

  const Item = ({ active, icon, label, onPress }) => (
    <Pressable onPress={onPress} className="items-center gap-1 min-w-[48px] pb-1.5">
      <LucideIcon name={icon} size={18} color={active ? '#FFFFFF' : 'rgba(255,255,255,0.7)'} />
      <Text className={`text-[10px] font-bold ${active ? 'text-white' : 'text-white/70'}`}>{label}</Text>
      {active ? <View className="absolute bottom-0 left-1.5 right-1.5 h-[2.5px] bg-white dark:bg-red-500" /> : null}
    </Pressable>
  );

  return (
    <View className="bg-[#7B0A0A] dark:bg-[#0D0D0D] py-1">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 16, alignItems: 'center' }}>
        <Item active={allActive} icon="ShoppingBag" label="All" onPress={() => navigate('/home')} />
        {display.map((c) => (
          <Item key={c.id} active={activeId === String(c.id)} icon={c.icon} label={c.name} onPress={() => navigate(`/home?category=${c.id}`)} />
        ))}
      </ScrollView>
    </View>
  );
}

/**
 * Port of UserApp/components/Layout/MobileHeader.jsx: the maroon Home header
 * with the menu, delivery location, theme, account and cart; the PLE /
 * Categories / Offer (and festival) tabs; the search bar; the category strip.
 * Business buyers get the compact one-row version, as on the web.
 */
export function MobileHeader() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const insets = useSafeAreaInsets();
  const { isBusiness } = useBusinessBuyer();
  const { theme, toggleTheme } = useThemeStore();
  const dark = theme === 'dark';
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [addressOpen, setAddressOpen] = useState(false);
  const itemCount = useCartStore((s) => s.getItemCount());
  const { user, isAuthenticated } = useAuthStore();
  const { addresses, fetchAddresses } = useAddressStore();
  const { campaigns, initialize } = useCampaignStore();

  useEffect(() => { if (isAuthenticated) fetchAddresses().catch(() => null); }, [isAuthenticated, fetchAddresses]);
  useEffect(() => { initialize(); }, [initialize]);

  const defaultAddress = useMemo(() => addresses.find((a) => a.isDefault) || addresses[0] || null, [addresses]);
  const festival = useMemo(() => campaigns.find((c) => {
    if (c.type !== 'festival' || !c.isActive) return false;
    const now = new Date();
    return new Date(c.startDate) <= now && new Date(c.endDate) >= now;
  }), [campaigns]);

  const gradient = dark ? ['#1A0A0A', '#140808', '#0D0D0D'] : ['#9B1C1C', '#7B0A0A', '#4C0505'];

  const location = (
    <Pressable onPress={() => setAddressOpen(true)} className="flex-row items-start gap-1.5 flex-1 pr-2">
      {defaultAddress ? <MapPin size={14} color="#FFFFFF" style={{ marginTop: 2 }} /> : null}
      <View className="flex-1">
        <Text numberOfLines={1} className="font-black text-white text-sm leading-tight">{defaultAddress ? 'Deliver to' : 'Select Location'}</Text>
        <View className="flex-row items-center gap-0.5 mt-0.5">
          <Text numberOfLines={1} className="text-[10px] font-semibold text-white/95 flex-shrink">
            {defaultAddress ? `${defaultAddress.address}, ${defaultAddress.city}` : 'Click to select'}
          </Text>
          <ChevronDown size={11} color="rgba(255,255,255,0.8)" />
        </View>
      </View>
    </Pressable>
  );

  const actions = (
    <View className="flex-row items-center gap-1.5">
      <Pressable onPress={toggleTheme} className="p-2 rounded-full" accessibilityLabel={dark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}>
        {dark ? <Sun size={20} color="#EAB308" /> : <Moon size={20} color="#FFFFFF" />}
      </Pressable>
      {!isAuthenticated ? (
        <Pressable onPress={() => navigate('/')} className="px-2 py-1 rounded-full border border-white/20" accessibilityLabel="Switch portal">
          <Text className="text-[11px] font-semibold text-white">Switch portal</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => navigate(isAuthenticated ? '/profile' : '/login')} className="p-2 rounded-full border border-white/20" accessibilityLabel="Profile">
        <User size={20} color="#FFFFFF" />
      </Pressable>
      <Pressable onPress={() => navigate('/cart')} className="p-2 rounded-full" accessibilityLabel="Cart">
        <ShoppingBag size={20} color="#FFFFFF" />
        {itemCount > 0 ? (
          <View style={{ backgroundColor: isBusiness ? '#AE020B' : '#ffc101' }} className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full items-center justify-center">
            <Text className="text-white text-[10px] font-bold">{itemCount > 9 ? '9+' : itemCount}</Text>
          </View>
        ) : null}
      </Pressable>
    </View>
  );

  const tabs = [
    { label: 'PLE', path: '/home', active: pathname === '/' || pathname === '/home', upper: true },
    { label: 'Categories', path: '/categories', active: pathname === '/categories' },
    { label: 'Offer', path: '/offers', active: pathname === '/offers', upper: true },
    ...(festival ? [{ label: festival.name, path: '/festival-campaign', active: pathname === '/festival-campaign', festival: true, upper: true }] : []),
  ];

  return (
    <>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top }}>
        <View className="px-2 pt-0.5 pb-1">
          <View className="flex-row items-center justify-between gap-1.5 mb-1.5">
            <View className="flex-row items-center gap-1 flex-1">
              <Pressable onPress={() => setSidebarOpen(true)} className="p-1.5 rounded-lg" accessibilityLabel="Menu">
                <Menu size={22} color="#FFFFFF" />
              </Pressable>
              {location}
            </View>
            {actions}
          </View>

          {!isBusiness ? (
            <>
              <View className="flex-row items-center gap-1.5 mt-1">
                {tabs.map((t) => (
                  <Pressable key={t.label} onPress={() => navigate(t.path)}
                    className={`flex-1 items-center py-1 px-1 rounded-full border ${t.festival
                      ? (t.active ? 'bg-red-600 border-red-700' : 'bg-red-50 border-red-200')
                      : t.active
                        ? (dark ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'bg-white border-[#AE020B]')
                        : (dark ? 'bg-[#1A1A1A] border-[#7B0A0A]' : 'bg-white border-gray-200')} ${t.active ? '' : 'opacity-80'}`}>
                    <Text numberOfLines={1} className={`text-[11px] ${t.upper ? 'uppercase tracking-wider' : ''} ${t.active ? 'font-black' : 'font-semibold'} ${t.festival
                      ? (t.active ? 'text-white' : 'text-red-600')
                      : t.active ? (dark ? 'text-white' : 'text-[#AE020B]') : (dark ? 'text-white' : 'text-gray-400')}`}>
                      {t.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Pressable onPress={() => navigate('/search')} className="flex-row items-center justify-between bg-white dark:bg-[#1A1A1A] rounded-full border border-gray-200 dark:border-white/5 pl-4 pr-3 py-1.5 mt-2">
                <View className="flex-row items-center gap-2 flex-1">
                  <Image source={dark ? logoForDark : logoForLight} style={{ height: 20, width: 20 }} resizeMode="contain" />
                  <Text numberOfLines={1} className="text-xs text-gray-400 font-semibold pl-2 border-l border-gray-200">Search for &quot;Earphones&quot;</Text>
                </View>
                <Search size={16} color={dark ? '#D1D5DB' : '#6B7280'} />
              </Pressable>
            </>
          ) : null}
        </View>
        {!isBusiness ? <MobileCategoryQuickNav /> : null}
      </LinearGradient>

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} onLogout={() => performUserLogout('/')} />
      <AddressBottomSheet isOpen={addressOpen} onClose={() => setAddressOpen(false)} />
    </>
  );
}

export default MobileHeader;
