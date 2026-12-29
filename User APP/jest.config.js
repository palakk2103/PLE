module.exports = {
  preset: '@react-native/jest-preset',
  // The preset transforms .js and .ts only; the app's screens are .jsx.
  transform: { '^.+\\.jsx$': 'babel-jest' },
  transformIgnorePatterns: ['node_modules/(?!((jest-)?react-native|@react-native(-community)?|nativewind|react-native-css-interop)/)'],
  // Same alias as metro.config.js: the app's toasts go to its own toast host.
  moduleNameMapper: { '^react-hot-toast$': '<rootDir>/src/shims/toast.js' },
};
