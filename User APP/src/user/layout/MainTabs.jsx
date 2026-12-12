import { Pressable, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, LayoutGrid, Search, Heart, User } from 'lucide-react-native';
import { TAB_ROUTES } from '../../router/routes';
import { SCREENS } from '../../router/screens';
import { openUrl } from '../../router';
import { Placeholder } from './Placeholder';
import { Text } from '../../kit/Text';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useAuthStore } from '../../shared/store/authStore';
import ProtectedRoute from '../../shared/components/Auth/ProtectedRoute';

const Tab = createBottomTabNavigator();

const ICONS = { Home, Categories: LayoutGrid, Search, Wishlist: Heart, Profile: User };
const LABELS = { Home: 'Home', Categories: 'Categories', Search: 'Search', Wishlist: 'Wishlist', Profile: 'Account' };

const ACTIVE = '#7B0A0A';
const INACTIVE = '#878787';

/** Each tab's screen; the wishlist needs a session, as on the web. */
function tabComponent(name) {
  return () => {
    const Comp = SCREENS[name] ? SCREENS[name]() : Placeholder;
    if (name !== 'Wishlist') return Comp;
    return function GuardedWishlist(props) {
      return <ProtectedRoute><Comp {...props} /></ProtectedRoute>;
    };
  };
}

/** The web's MobileBottomNav: five icons, the active one on a soft maroon pill. */
function BottomNav({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const wishlistCount = useWishlistStore((s) => s.getItemCount());
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return (
    <View
      style={{ paddingBottom: insets.bottom, elevation: 12, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: -2 } }}
      className="bg-white border-t border-gray-100"
    >
      <View className="flex-row items-center justify-around h-16 px-1">
        {state.routes.map((route, index) => {
          const active = state.index === index;
          const Icon = ICONS[route.name];
          const badge = route.name === 'Wishlist' && wishlistCount > 0 ? wishlistCount : null;
          const onPress = () => {
            // Account opens Login when signed out (web: path isAuthenticated ? /profile : /login).
            if (route.name === 'Profile' && !isAuthenticated) {
              openUrl('/login');
              return;
            }
            const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!active && !event.defaultPrevented) navigation.navigate(route.name, route.params);
          };
          return (
            <Pressable
              key={route.key}
              onPress={onPress}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={LABELS[route.name]}
              className="flex-1 h-full items-center justify-center"
            >
              <View className={`w-12 h-12 rounded-full items-center justify-center ${active ? 'bg-primary-50' : ''}`}>
                <Icon size={24} color={active ? ACTIVE : INACTIVE} strokeWidth={2} />
                {badge ? (
                  <View
                    style={{ backgroundColor: '#ffc101' }}
                    className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full border-2 border-white items-center justify-center"
                  >
                    <Text className="text-[8px] font-bold text-white">{badge > 9 ? '9+' : badge}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function MainTabs() {
  return (
    <Tab.Navigator
      tabBar={(props) => <BottomNav {...props} />}
      screenOptions={{ headerShown: false, lazy: true }}
    >
      {TAB_ROUTES.map((t) => (
        <Tab.Screen
          key={t.name}
          name={t.name}
          getComponent={tabComponent(t.name)}
          initialParams={{ path: t.path, params: {}, search: '', state: null }}
        />
      ))}
    </Tab.Navigator>
  );
}

export default MainTabs;
