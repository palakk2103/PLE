import Share from 'react-native-share';
import api from '../shared/utils/api';

/**
 * Files the API returns as downloads (GST invoices, PDFs). The web saves them
 * through a blob link; the app fetches the bytes with the session's token and
 * hands the PDF to Android's share sheet, from which it can be saved to Files,
 * opened in a PDF viewer, printed or sent.
 */

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return globalThis.btoa(binary);
}

/** GET `path` as a file and offer it. Throws when the server has no file. */
export async function downloadAndShare(path, filename, type = 'application/pdf', params) {
  const res = await api.get(path, { params, responseType: 'arraybuffer', skipErrorToast: true });
  const buffer = res?.data instanceof ArrayBuffer ? res.data : res instanceof ArrayBuffer ? res : res?.data;
  if (!buffer || !(buffer.byteLength > 0)) throw new Error('Empty file');
  try {
    await Share.open({
      url: `data:${type};base64,${toBase64(buffer)}`,
      filename: filename.replace(/\.pdf$/i, ''),
      type,
      failOnCancel: false,
      saveToFiles: true,
    });
  } catch (err) {
    if (!/cancel/i.test(String(err?.message || ''))) throw err;
  }
}

/** Offer text the app built itself (a CSV statement) through the same share sheet. */
export async function shareTextFile(text, filename, type = 'text/csv') {
  const buffer = new TextEncoder().encode(String(text)).buffer;
  try {
    await Share.open({
      url: `data:${type};base64,${toBase64(buffer)}`,
      filename: filename.replace(/\.[a-z0-9]+$/i, ''),
      type,
      failOnCancel: false,
      saveToFiles: true,
    });
  } catch (err) {
    if (!/cancel/i.test(String(err?.message || ''))) throw err;
  }
}

export default downloadAndShare;
