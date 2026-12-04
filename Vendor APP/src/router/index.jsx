import { useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable } from 'react-native';
import {
  CommonActions, StackActions, useNavigation, useRoute,
} from '@react-navigation/native';
import { ROUTES, TAB_ROUTES, TAB_ALIASES } from './routes';

/**
 * react-router's surface on top of React Navigation.
 *
 * The web storefront is driven by URLs (`/orders/:orderId`,
 * `navigate('/checkout', { state })`, pushes carrying `link`), so every
 * screen keeps calling `useNavigate`, `useParams`, `useSearchParams` and
 * `useLocation` exactly as it does on the web. Underneath, each URL resolves to
 * a native-stack screen (or a bottom tab), so Back keeps the previous screen
 * alive with its scroll position and data, and transitions are the platform's.
 *
 * Every native screen receives `{ path, params, search, state }` as its route
 * params; the hooks below read them back.
 */

/* ── URL matching ─────────────────────────────────────────── */

const clean = (p) => p.replace(/\/+$/, '') || '/';

export function parseTo(to) {
  const s = String(to || '/');
  const q = s.indexOf('?');
  const pathname = clean((q === -1 ? s : s.slice(0, q)) || '/');
  const search = q === -1 ? '' : s.slice(q);
  return { pathname, search: search === '?' ? '' : search };
}

/** Match `/app/adopt/:id` against a pathname; returns params or null. */
export function matchPath(pattern, pathname) {
  const a = clean(pattern).split('/');
  const b = clean(pathname).split('/');
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}

/**
 * Which screen a URL opens. Static routes win over parameterised ones (as in
 * react-router), so `/app/adopt/list` is never read as `/app/adopt/:id`.
 */
export function resolveUrl(to) {
  const { pathname, search } = parseTo(to);
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  const tab = TAB_ROUTES.find((t) => t.path === clean)
    || (TAB_ALIASES[clean] || clean.startsWith('/vendor/my-offers/')
      ? TAB_ROUTES.find((t) => t.name === (TAB_ALIASES[clean] || 'VendorDashboard')) : null);
  if (tab) return { kind: 'tab', name: tab.name, pathname, search, params: {} };
  const ordered = [...ROUTES].sort((x, y) => dynamicCount(x.path) - dynamicCount(y.path));
  for (const r of ordered) {
    for (const p of [r.path, ...(r.aliases || [])]) {
      const params = matchPath(p, pathname);
      if (params) return { kind: 'stack', name: r.name, pathname, search, params };
    }
  }
  return null;
}
const dynamicCount = (p) => p.split('/').filter((s) => s.startsWith(':')).length;

/* ── the root navigator ref, for navigation outside screens (push taps) ── */

let rootNav = null;
export function setRootNavigation(ref) {
  rootNav = ref;
}

/** Back one screen from anywhere (window.history.back). */
export function goBack() {
  if (rootNav?.isReady?.() && rootNav.canGoBack()) rootNav.goBack();
}

/** Open a URL from anywhere (notification tap, deep link). Unknown URLs are ignored. */
export function openUrl(to, opts = {}) {
  if (!rootNav?.isReady?.()) return false;
  const action = actionFor(to, opts);
  if (!action) return false;
  rootNav.dispatch(action);
  return true;
}

/* ── actions ─────────────────────────────────────────────── */

function routeParams(target, state) {
  return { path: target.pathname, params: target.params, search: target.search, state: state ?? null };
}

function actionFor(to, { replace = false, reset = false, state } = {}) {
  const target = resolveUrl(to);
  if (!target) {
    // eslint-disable-next-line no-console
    console.warn(`No screen for ${to}`);
    return null;
  }
  if (target.kind === 'tab') {
    const tabState = { name: target.name, params: routeParams(target, state) };
    if (reset) {
      return CommonActions.reset({ index: 0, routes: [{ name: 'Main', state: { routes: [tabState], index: 0 } }] });
    }
    // Back to the tabs (closing any stack screens above), then the tab.
    return CommonActions.navigate('Main', { screen: target.name, params: tabState.params }, { merge: true });
  }
  const params = routeParams(target, state);
  if (reset) return CommonActions.reset({ index: 0, routes: [{ name: target.name, params }] });
  if (replace) return StackActions.replace(target.name, params);
  // push, not navigate: product → related product must stack, not reuse.
  return StackActions.push(target.name, params);
}

/* ── hooks ───────────────────────────────────────────────── */

function useRouteData() {
  const route = useRoute();
  const p = route?.params || {};
  return {
    pathname: p.path || '/',
    search: p.search || '',
    params: p.params || {},
    state: p.state ?? null,
    key: route?.key,
  };
}

/** `navigate('/app/shop')`, `navigate(-1)`, `navigate(path, { replace, state })`. */
export function useNavigate() {
  const navigation = useNavigation();
  return useCallback((to, opts = {}) => {
    if (typeof to === 'number') {
      if (to < 0 && navigation.canGoBack()) navigation.pop(Math.min(-to, navigation.getState()?.index || 1));
      return;
    }
    // A screen further down the stack (still mounted under native-stack, unlike
    // the web) must not replace the one the user is looking at: e.g. a booking
    // step redirecting itself after its store was cleared on the success page.
    if (opts.replace && !navigation.isFocused()) return;
    if (opts.drop?.length) {
      // Finishing a flow: leave its step screens out of the back history.
      const target = resolveUrl(to);
      const st = navigation.getState();
      if (target?.kind === 'stack' && st?.type === 'stack') {
        const kept = st.routes.slice(0, st.index + (opts.replace ? 0 : 1)).filter((r) => !opts.drop.includes(r.name));
        const routes = [...kept, { name: target.name, params: routeParams(target, opts.state) }];
        navigation.dispatch(CommonActions.reset({ ...st, routes, index: routes.length - 1 }));
        return;
      }
    }
    const action = actionFor(to, opts);
    if (!action) return;
    // Resets and tab switches act on the root stack; a tab screen's own
    // `navigation` is the tab navigator's, which knows no stack screens either.
    const toRoot = opts.reset || resolveUrl(to)?.kind === 'tab' || navigation.getState()?.type === 'tab';
    (toRoot && rootNav ? rootNav : navigation).dispatch(action);
  }, [navigation]);
}

export function useLocation() {
  const { pathname, search, state, key } = useRouteData();
  return useMemo(() => ({ pathname, search, state, key, hash: '' }), [pathname, search, state, key]);
}

export function useParams() {
  return useRouteData().params;
}

/** `[params, setParams]`, like react-router's — setParams takes a URLSearchParams or object. */
export function useSearchParams() {
  const navigation = useNavigation();
  const { search } = useRouteData();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const setParams = useCallback((next) => {
    const sp = typeof next === 'function' ? next(new URLSearchParams(search)) : next;
    const qs = (sp instanceof URLSearchParams ? sp : new URLSearchParams(sp)).toString();
    navigation.setParams({ search: qs ? `?${qs}` : '' });
  }, [navigation, search]);
  return [params, setParams];
}

/** `<Navigate to=… replace />` — redirect on mount. */
export function Navigate({ to, replace = false, reset = false, state }) {
  const navigate = useNavigate();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    navigate(to, { replace, reset, state });
  }, [navigate, to, replace, reset, state]);
  return null;
}

/** `<Link to>` — a Pressable that navigates. Children are rendered as given. */
export function Link({ to, replace, state, children, ...rest }) {
  const navigate = useNavigate();
  return (
    <Pressable accessibilityRole="link" onPress={() => navigate(to, { replace, state })} {...rest}>
      {children}
    </Pressable>
  );
}
