import { Pressable, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Home, Package, ShoppingBag, IndianRupee } from 'lucide-react-native';
import { TAB_ROUTES } from '../../router/routes';
import { SCREENS } from '../../router/screens';
import { Placeholder } from './Placeholder';
import { Text } from '../../kit/Text';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import VendorProtectedRoute from './VendorProtectedRoute';

const Tab = createBottomTabNavigator();

const ICONS = { VendorDashboard: Home, VendorProducts: Package, VendorOrders: ShoppingBag, VendorEarnings: IndianRupee };
const LABELS = { VendorDashboard: 'Home', VendorProducts: 'Products', VendorOrders: 'Orders', VendorEarnings: 'Earnings' };

const ACTIVE = '#7B0A0A';
const INACTIVE = '#878787';

/** Every tab needs a vendor session, as the whole /vendor layout does on the web. */
function tabComponent(name) {
  return () => {
    const Comp = SCREENS[name] ? SCREENS[name]() : Placeholder;
    return function GuardedTab(props) {
      return <VendorProtectedRoute><Comp {...props} /></VendorProtectedRoute>;
    };
  };
}

/** The web's VendorBottomNav: Home, Products, Orders and (not for managed vendors) Earnings. */
function BottomNav({ state, navigation }) {
  const insets = useSafeAreaInsets();
  const isManagedVendor = useVendorAuthStore((s) => s.vendor?.role === 'managed_vendor');

  return (
    <View
      style={{ paddingBottom: insets.bottom, elevation: 12, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10, shadowOffset: { width: 0, height: -2 } }}
      className="bg-white dark:bg-zinc-950 border-t border-gray-100 dark:border-zinc-800"
    >
      <View className="flex-row items-center justify-around h-16 px-1">
        {state.routes.map((route, index) => {
          if (route.name === 'VendorEarnings' && isManagedVendor) return null;
          const active = state.index === index;
          const Icon = ICONS[route.name];
          const onPress = () => {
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
              <View className={`px-4 h-8 rounded-full items-center justify-center ${active ? 'bg-primary-50' : ''}`}>
                <Icon size={22} color={active ? ACTIVE : INACTIVE} strokeWidth={2} />
              </View>
              <Text className={`text-[11px] mt-0.5 ${active ? 'font-bold text-[#7B0A0A]' : 'text-gray-500'}`}>{LABELS[route.name]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function VendorTabs() {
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

export default VendorTabs;
