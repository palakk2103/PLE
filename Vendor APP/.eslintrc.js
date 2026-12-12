module.exports = {
  root: true,
  extends: '@react-native',
  // Provided by src/shims/web.js (and the JS engine), so the web services port as-is.
  globals: {
    globalThis: 'readonly',
    localStorage: 'readonly',
    sessionStorage: 'readonly',
    CustomEvent: 'readonly',
    Event: 'readonly',
    // Only used inside try/catch with a fallback (analytics device id).
    crypto: 'readonly',
  },
};
