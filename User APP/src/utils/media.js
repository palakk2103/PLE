import { PermissionsAndroid, Platform } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';

/**
 * Photos for upload — the app's `<input type="file" accept="image/*">`.
 *
 * Returns "file" objects `{ uri, name, type, size }`, which React Native's
 * FormData accepts as an upload part exactly as the browser accepts a File, so
 * the ported upload services (`form.append('files', f)`) need no change.
 * `uri` also works as an Image source for the preview.
 *
 * The gallery opens Android's system photo picker (no storage permission);
 * the camera asks for camera permission the first time.
 */

const toFile = (a, i = 0) => ({
  uri: a.uri,
  name: a.fileName || `photo-${Date.now()}-${i}.jpg`,
  type: a.type || 'image/jpeg',
  size: a.fileSize || 0,
});

const OPTIONS = {
  mediaType: 'photo',
  quality: 0.85,
  // Uploads go to the server's local disk: keep them phone-sized, not 12 MP.
  maxWidth: 2048,
  maxHeight: 2048,
  includeBase64: false,
};

/** Pick up to `limit` photos from the gallery. Resolves [] when cancelled. */
export async function pickImages({ limit = 1 } = {}) {
  const res = await launchImageLibrary({ ...OPTIONS, selectionLimit: Math.max(0, limit) });
  if (res.didCancel || res.errorCode) return [];
  return (res.assets || []).map(toFile);
}

async function ensureCamera() {
  if (Platform.OS !== 'android') return true;
  const granted = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA);
  return granted === PermissionsAndroid.RESULTS.GRANTED;
}

/** Take one photo with the camera. Resolves null when cancelled or refused. */
export async function takePhoto({ front = false } = {}) {
  if (!(await ensureCamera())) throw new Error('Camera permission is needed to take a photo.');
  const res = await launchCamera({ ...OPTIONS, cameraType: front ? 'front' : 'back', saveToPhotos: false });
  if (res.didCancel || res.errorCode) return null;
  const a = res.assets?.[0];
  return a ? toFile(a) : null;
}

/** Image MIME check, the web's `f.type.startsWith('image')`. */
export const isImage = (f) => String(f?.type || '').startsWith('image');

/**
 * PDFs (and images) from the phone's files — the web's
 * `accept="image/*,application/pdf"` beyond the gallery. Resolves [] when
 * cancelled. Content URIs are copied to the app cache so they upload reliably.
 */
export async function pickDocuments({ limit = 1, pdfOnly = false, office = false } = {}) {
  // eslint-disable-next-line global-require
  const { pick, types, keepLocalCopy } = require('@react-native-documents/picker');
  let docs;
  try {
    const allowed = pdfOnly ? [types.pdf] : [types.pdf, types.images, ...(office ? [types.doc, types.docx, types.plainText] : [])];
    docs = await pick({ type: allowed, allowMultiSelection: limit > 1 });
  } catch (e) {
    if (/cancel/i.test(e?.code || e?.message || '')) return [];
    throw e;
  }
  const chosen = docs.slice(0, limit);
  const copies = await keepLocalCopy({
    files: chosen.map((d, i) => ({ uri: d.uri, fileName: d.name || `document-${i}.pdf` })),
    destination: 'cachesDirectory',
  }).catch(() => []);
  return chosen.map((d, i) => ({
    uri: copies[i]?.status === 'success' ? copies[i].localUri : d.uri,
    name: d.name || `document-${i}.pdf`,
    type: d.type || 'application/pdf',
    size: d.size || 0,
  }));
}
