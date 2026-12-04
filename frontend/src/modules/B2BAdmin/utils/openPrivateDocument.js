import toast from 'react-hot-toast';

/**
 * Opens a private document in a new tab using a short-lived link from the server.
 * The tab is opened before the request so the browser does not block it as a popup.
 */
export const openPrivateDocument = async (fetchLink) => {
  const tab = window.open('', '_blank');
  if (tab) tab.opener = null;
  try {
    const res = await fetchLink();
    const url = res?.data?.url;
    if (!url) throw new Error('No link returned');
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch {
    if (tab) tab.close();
    toast.error('Could not open the document. Please try again.');
  }
};
