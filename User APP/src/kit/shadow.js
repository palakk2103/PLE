/**
 * Tailwind's `shadow-sm` (0 1px 2px rgba(0,0,0,0.05)) — set as a style,
 * because Android draws card shadows from `elevation`, not CSS box-shadow.
 */
export const cardShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.05,
  shadowRadius: 2,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
};

/** `shadow-lg shadow-<colour>/25` under primary buttons. */
export const buttonShadow = (color) => ({
  shadowColor: color,
  shadowOpacity: 0.25,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 6 },
  elevation: 4,
});

/** `shadow-xl` under the toast pill. */
export const floatShadow = {
  shadowColor: '#000',
  shadowOpacity: 0.2,
  shadowRadius: 16,
  shadowOffset: { width: 0, height: 8 },
  elevation: 8,
};
