const fs = require('fs');
const path = require('path');

/*
 * Firebase is linked only when its config file is present.
 *
 * Without `android/app/google-services.json` the Firebase SDK has no default
 * app, and its messaging init provider would fail at launch. Leaving the
 * native modules out keeps the app booting; `src/services/push.js` then finds
 * no module and push quietly stays off. Drop the file in and rebuild to turn
 * push on — no code change needed.
 */
const hasFirebaseConfig = fs.existsSync(path.join(__dirname, 'android', 'app', 'google-services.json'));

const unlinked = { platforms: { android: null, ios: null } };

module.exports = {
  dependencies: hasFirebaseConfig
    ? {}
    : {
        '@react-native-firebase/app': unlinked,
        '@react-native-firebase/messaging': unlinked,
      },
};
