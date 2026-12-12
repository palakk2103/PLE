import './global.css';
import { Component, useEffect, useState } from 'react';
import { Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import BootSplash from 'react-native-bootsplash';
import { useColorScheme } from 'nativewind';
// The saved light/dark choice (light by default, as on the web) applies from the first screen, login included.
import './src/shared/store/themeStore';
import { PortalProvider, PortalHost } from './src/kit/Portal';
import { VendorToastProvider, VendorToastHost } from './src/kit/VendorToast';
import { useToast } from './src/kit/toastContext';
import { registerToastHost } from './src/shims/toast';
import { onPushOpened } from './src/services/push';
import { openPushLink } from './src/services/pushRouting';
import { VendorLive } from './src/vendor/layout/VendorLive';
import { AppNavigator } from './src/router/AppNavigator';
import { PLESplash } from './src/vendor/intro/PLESplash';
import { hasVendorSession } from './src/vendor/layout/VendorProtectedRoute';
import { ONBOARDED_KEY } from './src/vendor/intro/VendorOnboarding';

/**
 * Last line of defence: a screen that throws while rendering shows this
 * instead of closing the whole app, and "Try again" re-mounts it.
 */
class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.warn('Screen crashed:', error?.message, info?.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, backgroundColor: '#FFFFFF' }}>
        <Text style={{ fontSize: 18, fontWeight: '800', color: '#212121', textAlign: 'center' }}>Something went wrong</Text>
        <Text style={{ fontSize: 13, color: '#878787', textAlign: 'center', marginTop: 8 }}>
          This screen ran into a problem. Your products and orders are safe.
        </Text>
        <Pressable
          onPress={() => this.setState({ failed: false })}
          style={{ marginTop: 20, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 12, backgroundColor: '#AE020B' }}
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Try again</Text>
        </Pressable>
      </View>
    );
  }
}

/** Hands the toast host to `react-hot-toast` calls in the ported web code. */
function ToastBridge() {
  const { addToast, removeToast } = useToast();
  useEffect(() => {
    registerToastHost({ addToast, removeToast });
    return () => registerToastHost(null);
  }, [addToast, removeToast]);
  return null;
}

/**
 * A tapped notification opens its page (both from the background and from a
 * cold start): Firebase's own notifications, and the app's ringing order alerts.
 */
function PushTaps() {
  useEffect(() => onPushOpened((data) => openPushLink(data)), []);
  useEffect(() => {
    let notifee;
    try { notifee = require('@notifee/react-native'); } catch { return undefined; }
    const { default: api, EventType } = notifee;
    api.getInitialNotification().then((n) => { if (n?.notification?.data) openPushLink(n.notification.data); }).catch(() => {});
    return api.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS && detail?.notification?.data) openPushLink(detail.notification.data);
    });
  }, []);
  return null;
}

/** Status-bar icons that stay readable: dark on the white splash and light screens, light on dark screens. */
function ThemedStatusBar({ overSplash, refresh }) {
  const { colorScheme } = useColorScheme();
  const style = colorScheme === 'dark' && !overSplash ? 'light-content' : 'dark-content';
  // Hiding the launch screen applies the Android theme, which resets the icons
  // to dark behind React's back; React only re-sends a style that changed, so
  // set it again whenever the launch screen or the splash goes away.
  useEffect(() => { StatusBar.setBarStyle(style, false); }, [style, refresh]);
  return <StatusBar barStyle={style} backgroundColor="transparent" translucent />;
}

/** Signed in → the dashboard; first launch → the onboarding slides; otherwise the login. */
const firstScreen = () => {
  if (hasVendorSession()) return 'Main';
  if (!localStorage.getItem(ONBOARDED_KEY)) return 'VendorOnboarding';
  return 'VendorLogin';
};

export default function App() {
  // Signed in → straight to the dashboard, no splash. Signed out → the mascot
  // splash, then the onboarding slides (first launch) or the login.
  const [initialRoute] = useState(firstScreen);
  const [navReady, setNavReady] = useState(false);
  const [introDone, setIntroDone] = useState(initialRoute === 'Main');

  const [barsRefresh, setBarsRefresh] = useState(0);
  useEffect(() => {
    if (navReady) BootSplash.hide({ fade: true }).catch(() => {}).finally(() => setBarsRefresh((n) => n + 1));
  }, [navReady]);

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <PortalProvider>
          <VendorToastProvider>
            <ToastBridge />
            <ThemedStatusBar overSplash={!introDone} refresh={barsRefresh} />
            <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
              <ErrorBoundary>
                <AppNavigator
                  initialRoute={initialRoute}
                  onReady={() => setNavReady(true)}
                />
              </ErrorBoundary>
              {navReady ? <PushTaps /> : null}
              {/* Signed-in seller: live new orders, chat and RFQ alerts, push registration. */}
              {navReady ? <VendorLive /> : null}
              {/* Sheets and dialogs render here, above every screen. */}
              <PortalHost name="root" />
              <VendorToastHost bottom={96} />
              {introDone ? null : <PLESplash appReady={navReady} onComplete={() => setIntroDone(true)} />}
            </View>
          </VendorToastProvider>
        </PortalProvider>
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
