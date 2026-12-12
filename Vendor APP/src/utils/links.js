import { Linking } from 'react-native';

/** The web's `window.location.href = 'tel:…'` — hands the number to the dialer. */
export const callNumber = (phone) => {
  if (!phone) return;
  Linking.openURL(`tel:${String(phone).replace(/\s+/g, '')}`).catch(() => {});
};

/** The web's `<a target="_blank">` — opens maps, websites, WhatsApp. */
export const openUrl = (url) => {
  if (!url) return;
  Linking.openURL(url).catch(() => {});
};
