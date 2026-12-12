import { useEffect, useMemo } from 'react';
import { NavigationContainer, createNavigationContainerRef, DefaultTheme } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ROUTES } from './routes';
import { SCREENS } from './screens';
import { setRootNavigation, resolveUrl } from './index';
import { setCurrentLocation } from '../shims/web';
import { MainTabs } from '../user/layout/MainTabs';
import { Placeholder } from '../user/layout/Placeholder';
import ProtectedRoute from '../shared/components/Auth/ProtectedRoute';
import B2BProtectedRoute from '../modules/B2BAdmin/components/B2BProtectedRoute';
import EmployeeAccessGuard from '../modules/B2BAdmin/components/EmployeeAccessGuard';
import { colors } from '../theme/colors';

const Stack = createNativeStackNavigator();
export const navigationRef = createNavigationContainerRef();

const theme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.white, card: colors.white, primary: colors.primaryMain },
};

/**
 * Links to the storefront (https://peoplesleagueofelectronics.com/product/…)
 * open the matching screen, through the same route table as everything else.
 */
const linking = {
  prefixes: ['ple://', 'https://peoplesleagueofelectronics.com', 'https://www.peoplesleagueofelectronics.com'],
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

/** A route's component behind the same guards the web wraps it in (PortalRoutes / B2BRoutes). */
function screenFor(route) {
  const load = SCREENS[route.name];
  return () => {
    const Comp = load ? load() : Placeholder;
    if (!route.auth && !route.b2b) return Comp;
    return function Guarded(props) {
      if (route.b2b) {
        return (
          <B2BProtectedRoute>
            <EmployeeAccessGuard adminOnly={route.adminOnly} permission={route.permission}>
              <Comp {...props} />
            </EmployeeAccessGuard>
          </B2BProtectedRoute>
        );
      }
      return <ProtectedRoute><Comp {...props} /></ProtectedRoute>;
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
 * The whole app: one native stack. "Main" holds the five bottom tabs
 * (MobileBottomNav); every other web page is a full-screen stack screen above
 * them, as on the web.
 */
export function AppNavigator({ initialRoute = 'PortalSelection', onReady }) {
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
        <Stack.Screen name="Main" component={MainTabs} options={{ animation: 'fade' }} />
        {screens}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default AppNavigator;
