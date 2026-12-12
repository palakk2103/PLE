import { Image, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Bell, ChevronLeft } from 'lucide-react-native';
import { cn } from '../utils/cn';
import { Text } from './Text';
import { colors } from '../theme/colors';
import { cardShadow } from './shadow';

/**
 * The app's top bar — a port of the web kit's `AppBar.jsx` with the vendor-only
 * pieces (business switcher, availability toggle) left out, as the sales shell
 * does on the web.
 *
 * Root (tab) screens: who you are on the left, the bell on the right.
 * Sub-screens: Back, a title, and an optional action.
 */
export function AppBar({
  variant = 'root',
  business,
  typeLabel,
  bell,
  onBellClick,
  title,
  onBack,
  action,
}) {
  const insets = useSafeAreaInsets();
  return (
    <View
      className="z-30 bg-white/95 border-b border-border-light"
      style={{ paddingTop: insets.top }}
    >
      {variant === 'sub' ? (
        <View className="h-14 flex-row items-center gap-1 px-2">
          <Pressable
            onPress={onBack}
            accessibilityLabel="Back"
            className="w-11 h-11 rounded-full items-center justify-center active:bg-bg-secondary"
          >
            <ChevronLeft size={24} color={colors.textPrimary} />
          </Pressable>
          <Text className="flex-1 min-w-0 text-lg font-bold text-text-primary" numberOfLines={1}>{title}</Text>
          {action ? (
            <Pressable
              onPress={action.onClick}
              disabled={action.disabled}
              className={cn('h-10 px-3.5 mr-1 rounded-full bg-primary-light/30 flex-row items-center gap-1.5', action.disabled && 'opacity-50')}
            >
              {action.icon ? <action.icon size={16} color={colors.primaryDark} /> : null}
              <Text className="text-primary-dark text-[13px] font-bold">{action.label}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View className="h-16 flex-row items-center gap-2 px-4">
          <View className="flex-1 min-w-0 flex-row items-center gap-2.5">
            <View
              className="w-10 h-10 rounded-full bg-white border border-border-light overflow-hidden items-center justify-center"
              style={cardShadow}
            >
              {business?.logo
                ? <Image source={{ uri: business.logo }} className="w-full h-full" resizeMode="cover" />
                : <Text className="text-[13px] font-black text-text-primary">{(business?.name || 'TC').slice(0, 2).toUpperCase()}</Text>}
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-[15px] font-bold text-text-primary" numberOfLines={1}>{business?.name || 'My Business'}</Text>
              <Text className="text-[11px] font-semibold text-text-secondary mt-0.5" numberOfLines={1}>{typeLabel}</Text>
            </View>
          </View>

          {bell ? (
            <Pressable
              onPress={onBellClick}
              disabled={bell.disabled}
              accessibilityLabel="Notifications"
              className={cn('relative w-10 h-10 rounded-full bg-white border border-border-light items-center justify-center', bell.disabled && 'opacity-50')}
              style={cardShadow}
            >
              <Bell size={19} color={colors.textPrimary} />
              {!bell.disabled && bell.showCount && bell.unreadCount > 0 ? (
                <View className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-primary-main border-2 border-white items-center justify-center">
                  <Text className="text-white text-[10px] font-black">{bell.unreadCount}</Text>
                </View>
              ) : !bell.disabled && (bell.showDot ?? bell.unreadCount > 0) ? (
                // An 8px dot with a 2px white ring (`ring-2 ring-white`) = 12px outside.
                <View className="absolute rounded-full bg-primary-main border-2 border-white" style={{ width: 12, height: 12, top: 6, right: 8 }} />
              ) : null}
            </Pressable>
          ) : null}
        </View>
      )}
    </View>
  );
}

export default AppBar;
