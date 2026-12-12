import { useEffect, useMemo } from 'react';
import { NavigationContainer, createNavigationContainerRef, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from './routes';
import { SCREENS } from './screens';
import { setRootNavigation, resolveUrl } from './index';
import { setCurrentLocation } from '../shims/web';
import { VendorTabs } from '../vendor/layout/VendorTabs';
import { Placeholder } from '../vendor/layout/Placeholder';
import VendorProtectedRoute from '../vendor/layout/VendorProtectedRoute';
import { colors } from '../theme/colors';

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.white, card: colors.white, primary: colors.primaryMain },
};

/**
 * Links to the vendor panel (https://peoplesleagueofelectronics.com/vendor/…)
 * open the matching screen, through the same route table as everything else.
 */
const linking = {
  prefixes: ['plevendor://', 'https://peoplesleagueofelectronics.com', 'https://www.peoplesleagueofelectronics.com'],
  getStateFromPath(path) {
    const target = resolveUrl(path.startsWith('/') ? path : `/${path}`);
    if (!target) return undefined;
    if (target.kind === 'tab') return { routes: [{ name: 'Main', state: { routes: [{ name: target.name }] } }] };
    return {
      routes: [{
        name: target.name,
        params: { path: target.pathname, params: target.params, search: target.search, state: null },
      }],
    };
  },
};

/** A route's component, behind the vendor login where the web wraps it in VendorProtectedRoute. */
function screenFor(route) {
  const load = SCREENS[route.name];
  return () => {
    const Comp = load ? load() : Placeholder;
    if (!route.vendor) return Comp;
    return function Guarded(props) {
      return <VendorProtectedRoute><Comp {...props} /></VendorProtectedRoute>;
    };
  };
}

/** The focused screen's URL, wherever it is nested (tabs inside "Main"). */
function focusedUrl(state) {
  let s = state;
  let route = null;
  while (s?.routes) {
    route = s.routes[s.index ?? 0];
    s = route?.state;
  }
  return { pathname: route?.params?.path || '/', search: route?.params?.search || '' };
}

/**
 * The whole app: one native stack. "Main" holds the bottom tabs
 * (VendorBottomNav); every other vendor page is a full-screen stack screen
 * above them.
 */
export function AppNavigator({ initialRoute = 'VendorLogin', onReady }) {
  useEffect(() => () => setRootNavigation(null), []);

  // Built once; `getComponent` loads each screen's code the first time it opens.
  const screens = useMemo(() => ROUTES.map((r) => (
    <Stack.Screen
      key={r.name}
      name={r.name}
      getComponent={screenFor(r)}
      initialParams={{ path: r.path, params: {}, search: '', state: null }}
    />
  )), []);

  return (
    <NavigationContainer
      ref={navigationRef}
      theme={theme}
      linking={linking}
      onReady={() => {
        setRootNavigation(navigationRef);
        const { pathname, search } = focusedUrl(navigationRef.getRootState());
        setCurrentLocation(pathname, search);
        onReady?.();
      }}
      onStateChange={(state) => {
        const { pathname, search } = focusedUrl(state);
        setCurrentLocation(pathname, search);
      }}
    >
      <Stack.Navigator
        initialRouteName={initialRoute}
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: colors.white },
          gestureEnabled: true,
        }}
      >
        <Stack.Screen name="Main" component={VendorTabs} options={{ animation: 'fade' }} />
        {screens}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default AppNavigator;
