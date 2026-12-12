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

export default pickImageDataUrl;
