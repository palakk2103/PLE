import { useEffect, useMemo, useRef } from 'react';
import { Animated, Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X, User, ShoppingBag, Heart, MapPin, MessageSquare, RefreshCw, FileText, Bell, Tag, HelpCircle, Wrench, Gift, Settings, LogOut,
} from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { imageUri } from '../../kit/web';
import { useCampaignStore } from '../../shared/store/campaignStore';
import { performUserLogout } from '../../shared/utils/userLogout';

const LINKS = [
  ['/profile', User, 'Profile'],
  ['/orders', ShoppingBag, 'Orders'],
  ['/wishlist', Heart, 'Wishlist'],
  ['/addresses', MapPin, 'Addresses'],
  ['/support-tickets', MessageSquare, 'Support Tickets'],
  ['/returns', RefreshCw, 'My Returns'],
  ['/product-requests', FileText, 'Source Now'],
  ['/notifications', Bell, 'Notifications'],
  ['/offers', Tag, 'My Offers'],
  ['/help-support', HelpCircle, 'Help & Support'],
  ['/refurbished-categories', Wrench, 'Refurbished'],
];

/** Port of shared/components/Sidebar.jsx: the hamburger menu sliding in from the left. */
export function Sidebar({ isOpen, onClose, user, onLogout }) {
  const navigate = useNavigate();
  const insets = useSafeAreaInsets();
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  const x = useRef(new Animated.Value(-280)).current;
  const { campaigns, initialize } = useCampaignStore();

  useEffect(() => { initialize(); }, [initialize]);
  useEffect(() => {
    if (isOpen) Animated.timing(x, { toValue: 0, duration: 300, useNativeDriver: true }).start();
    else x.setValue(-280);
  }, [isOpen, x]);

  const festival = useMemo(() => campaigns.find((c) => {
    if (c.type !== 'festival' || !c.isActive) return false;
    const now = new Date();
    return new Date(c.startDate) <= now && new Date(c.endDate) >= now;
  }), [campaigns]);

  const go = (path) => { onClose(); navigate(path); };
  const iconColor = dark ? '#E5E7EB' : '#374151';

  return (
    <Modal visible={isOpen} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable onPress={onClose} className="flex-1 bg-black/40 flex-row">
        <Animated.View style={{ transform: [{ translateX: x }], paddingTop: insets.top + 40, paddingBottom: insets.bottom + 16 }}
          className="w-64 h-full bg-white dark:bg-[#1A1A1A] px-4">
          <Pressable onPress={(e) => e.stopPropagation()} className="flex-1">
            <Pressable onPress={onClose} className="absolute -top-8 right-0 p-1.5 rounded-lg" accessibilityLabel="Close sidebar">
              <X size={24} color={dark ? '#D1D5DB' : '#4B5563'} />
            </Pressable>
            <ScrollView>
              {user ? (
                <View className="flex-row items-center gap-2 mb-6 mt-2">
                  {user.avatar
                    ? <Image source={{ uri: imageUri(user.avatar) }} className="w-10 h-10 rounded-full" />
                    : <View className="w-10 h-10 rounded-full bg-gray-300 dark:bg-gray-600" />}
                  <Text numberOfLines={1} className="font-medium text-gray-800 dark:text-white flex-1">{user.name || 'User'}</Text>
                </View>
              ) : null}
              <View className="gap-1">
                {LINKS.map(([path, Icon, label]) => (
                  <Pressable key={path} onPress={() => go(path)} className="flex-row items-center gap-3 px-3 py-2.5 rounded-lg active:bg-gray-100">
                    <Icon size={17} color={iconColor} />
                    <Text className="text-gray-700 dark:text-gray-200">{label}</Text>
                  </Pressable>
                ))}
                {festival ? (
                  <Pressable onPress={() => go('/festival-campaign')} className="flex-row items-center gap-3 px-3 py-2.5 rounded-lg active:bg-red-50">
                    <Gift size={17} color="#DC2626" />
                    <Text className="text-red-600 font-bold">{festival.name}</Text>
                  </Pressable>
                ) : null}
                <Pressable onPress={() => go('/settings')} className="flex-row items-center gap-3 px-3 py-2.5 rounded-lg active:bg-gray-100">
                  <Settings size={17} color={iconColor} />
                  <Text className="text-gray-700 dark:text-gray-200">Settings</Text>
                </Pressable>
                <Pressable
                  onPress={() => { onClose(); if (typeof onLogout === 'function') onLogout(); else performUserLogout('/'); }}
                  className="flex-row items-center gap-3 px-3 py-2.5 rounded-lg active:bg-red-50"
                >
                  <LogOut size={17} color="#DC2626" />
                  <Text className="text-red-600">Logout</Text>
                </Pressable>
              </View>
            </ScrollView>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

export default Sidebar;
