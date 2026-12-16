import './global.css';
import { Component, useEffect, useState } from 'react';
import { Pressable, StatusBar, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import BootSplash from 'react-native-bootsplash';
import { PortalProvider, PortalHost } from './src/kit/Portal';
import { VendorToastProvider, VendorToastHost } from './src/kit/VendorToast';
import { useToast } from './src/kit/toastContext';
import { registerToastHost } from './src/shims/toast';
import { onPushOpened } from './src/services/push';
import { openPushLink } from './src/services/pushRouting';
import { AppNavigator } from './src/router/AppNavigator';
import AppBootstrap from './src/shared/components/AppBootstrap';
import DeletionPendingGate from './src/shared/components/DeletionPendingGate';
import { PLESplash } from './src/user/intro/PLESplash';
import { useAuthStore } from './src/shared/store/authStore';
import { useB2BAdminStore } from './src/modules/B2BAdmin/store/b2bAdminStore';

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
          This screen ran into a problem. Your cart and orders are safe.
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

/** A tapped notification opens its page (both from the background and from a cold start). */
function PushTaps() {
  useEffect(() => onPushOpened((data) => openPushLink(data)), []);
  return null;
}

const hasSession = () => {
  const auth = useAuthStore.getState();
  const b2b = useB2BAdminStore.getState();
  return Boolean((auth.isAuthenticated && localStorage.getItem('token'))
    || (b2b.isAuthenticated && localStorage.getItem('b2bAdminToken')));
};

export default function App() {
  // Signed in → straight to Home, no splash (web: PortalSelection redirects to
  // /home and skips its splash). Signed out → the mascot splash, then the
  // Retail / Business choice.
  const [signedIn] = useState(hasSession);
  const [navReady, setNavReady] = useState(false);
  const [introDone, setIntroDone] = useState(signedIn);

  useEffect(() => {
    if (navReady) BootSplash.hide({ fade: true }).catch(() => {});
  }, [navReady]);

  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <PortalProvider>
          <VendorToastProvider>
            <ToastBridge />
            <StatusBar barStyle="dark-content" backgroundColor="transparent" translucent />
            <View style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
              <ErrorBoundary>
                <AppNavigator
                  initialRoute={signedIn ? 'Main' : 'PortalSelection'}
                  onReady={() => setNavReady(true)}
                />
              </ErrorBoundary>
              <AppBootstrap />
              {navReady ? <DeletionPendingGate /> : null}
              {navReady ? <PushTaps /> : null}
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
