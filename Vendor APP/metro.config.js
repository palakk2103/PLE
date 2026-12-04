const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');
const { withNativeWind } = require('nativewind/metro');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaults = getDefaultConfig(__dirname);

/*
 * react-native-svg still imports the asset registry from its pre-0.87 home
 * (`@react-native/assets-registry/registry`); RN 0.87 ships it as
 * `react-native/asset-registry`. Point the old name at the new one.
 */
const ALIASES = {
  '@react-native/assets-registry/registry': 'react-native/asset-registry',
  // The ported web code's toasts go to the app's own toast host.
  'react-hot-toast': require('path').join(__dirname, 'src/shims/toast.js'),
};

const config = mergeConfig(defaults, {
  resolver: {
    resolveRequest: (context, moduleName, platform) =>
      context.resolveRequest(context, ALIASES[moduleName] || moduleName, platform),
  },
});

module.exports = withNativeWind(config, { input: './global.css' });
