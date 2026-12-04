import { Linking } from 'react-native';
import toast from 'react-hot-toast';

/**
 * Opens a private document using a short-lived link from the server. The web
 * opens a new tab; the app hands the link to the phone's browser / PDF viewer.
 */
export const openPrivateDocument = async (fetchLink) => {
  try {
    const res = await fetchLink();
    const url = res?.data?.url;
    if (!url) throw new Error('No link returned');
    await Linking.openURL(url);
  } catch {
    toast.error('Could not open the document. Please try again.');
  }
};
