import { launchImageLibrary } from 'react-native-image-picker';
import toast from 'react-hot-toast';

/**
 * The web reads a chosen image with FileReader.readAsDataURL and posts the
 * data URL. This does the same from the gallery: resolves to a data URL, or
 * null when the person cancels or the image is over `maxBytes`.
 */
export async function pickImageDataUrl({ maxBytes = 2 * 1024 * 1024, tooBig = 'Image size should be less than 2MB' } = {}) {
  const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, includeBase64: true, quality: 0.7, maxWidth: 1600, maxHeight: 1600 });
  const a = res?.assets?.[0];
  if (res?.didCancel || !a?.base64) return null;
  if (maxBytes && (a.fileSize || 0) > maxBytes) { toast.error(tooBig); return null; }
  return `data:${a.type || 'image/jpeg'};base64,${a.base64}`;
}

/**
 * The web's `<input type="file" accept="image/*" [multiple]>` for uploads
 * sent as multipart: resolves to `[{ uri, name, type, size }]` (FormData
 * parts), skipping any image over `maxBytes`, or [] when cancelled.
 */
export async function pickImageFiles({ multiple = false, maxBytes = 5 * 1024 * 1024, tooBig = (name) => `${name} size should be less than 5MB` } = {}) {
  const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: multiple ? 0 : 1, quality: 0.85, maxWidth: 2000, maxHeight: 2000 });
  if (res?.didCancel || !res?.assets?.length) return [];
  return res.assets
    .filter((a) => {
      if (maxBytes && (a.fileSize || 0) > maxBytes) { toast.error(tooBig(a.fileName || 'Image')); return false; }
      return Boolean(a.uri);
    })
    .map((a) => ({ uri: a.uri, name: a.fileName || `image-${Date.now()}.jpg`, type: a.type || 'image/jpeg', size: a.fileSize || 0 }));
}

export default pickImageDataUrl;
