/**
 * @format
 */

// URL / URLSearchParams with the full web behaviour (axios and the router use them).
import 'react-native-url-polyfill/auto';
// localStorage, sessionStorage, window events, window.location and document
// for the ported web stores and services.
import './src/shims/web';
import { useEffect, useState } from 'react';
import Geolocation from '@react-native-community/geolocation';
import { AppRegistry, LogBox, View } from 'react-native';
import { name as appName } from './app.json';
import { hydrateStorage } from './src/services/storage';
import { handleBackgroundMessage } from './src/services/pushRouting';
import { registerNotifeeBackgroundHandler } from './src/services/orderAlerts';

// `navigator.geolocation`, as the web's location store expects.
Geolocation.setRNConfiguration({ skipPermissionRequests: false, authorizationLevel: 'whenInUse', locationProvider: 'auto' });
globalThis.navigator = globalThis.navigator || {};
globalThis.navigator.geolocation = Geolocation;

/*
 * Pushes that arrive while the app is in the background or closed carry a
 * `notification` block, which Android shows by itself; the handler only has
 * to exist. Present when the app was built with google-services.json.
 */
try {
  const { getApp } = require('@react-native-firebase/app');
  const m = require('@react-native-firebase/messaging');
  m.setBackgroundMessageHandler(m.getMessaging(getApp()), handleBackgroundMessage);
} catch {
  /* Firebase not configured in this build: push is off. */
}
// Taps on the ringing order alert while the app is in the background (App.jsx routes them).
registerNotifeeBackgroundHandler();

// Dev builds: warnings go to the log only. Errors still show the red screen.
if (__DEV__) LogBox.ignoreAllLogs(true);

/**
 * The ported web stores (zustand `persist`) read localStorage the moment their
 * module loads. Storage is on disk here, so it is read into memory first and
 * only then is the app (and with it every store) loaded.
 */
function Root() {
  const [App, setApp] = useState(null);
  useEffect(() => {
    hydrateStorage().then(() => setApp(() => require('./App').default));
  }, []);
  return App ? <App /> : <View style={{ flex: 1, backgroundColor: '#FFFFFF' }} />;
}

AppRegistry.registerComponent(appName, () => Root);
