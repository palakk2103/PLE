/**
 * The web storefront's colours as plain values, for the places a className
 * cannot reach: icon colours, placeholder text, native pickers, the status
 * bar. Kept equal to tailwind.config.js (frontend/tailwind.config.js).
 *
 * The key names are the UI kit's (src/kit), which came from another app; the
 * values are PLE's: maroon/red brand, the web's text-dark / text-muted greys.
 */
export const colors = {
  bgPrimary: '#F8FAFC', // background
  bgSecondary: '#F1F5F9',
  white: '#FFFFFF',
  primaryMain: '#AE020B', // primary-500
  primaryLight: '#FDE4E4', // primary-100
  primaryDark: '#7B0A0A', // brand / primary-700
  brand: '#7B0A0A',
  brandRed: '#D71920',
  accentTeal: '#AE020B',
  tealDeep: '#7B0A0A',
  tealTab: '#AE020B',
  accentGreen: '#10B981',
  secondaryOrange: '#F97316',
  textPrimary: '#212121', // text-dark
  textSecondary: '#878787', // text-muted
  textDisabled: '#C4C4C4',
  borderLight: '#E5E7EB',
  success: '#059669',
  error: '#DC2626',
  warning: '#F59E0B',
  discount: '#FF6161',
  star: '#FFC101',
  slate500: '#64748B',
  gray200: '#E5E7EB',
};

export default colors;
