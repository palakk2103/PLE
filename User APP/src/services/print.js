import { NativeModules } from 'react-native';

/** Print (or save as PDF) an HTML document through Android's print service (PrintModule.kt). */
export async function printHtml(html, jobName = 'PLE document') {
  const mod = NativeModules.Print;
  if (!mod?.html) throw new Error('Printing is not available on this device.');
  return mod.html(html, jobName);
}

export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export default printHtml;
