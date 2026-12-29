// Same rule as the server (backend/src/utils/pincode.js).
const INDIAN_PINCODE = /^(?!10|29|35|54|55|65|66|8[6-9])[1-9]\d{5}$/;

export const isIndianPincode = (value) => INDIAN_PINCODE.test(String(value || '').trim());

/** react-hook-form validator for the ZIP field; other countries keep their own formats. */
export const validateZip = (value, form) => {
  const country = String(form?.country || 'India').trim().toLowerCase();
  if (country !== 'india' && country !== 'in') return true;
  return isIndianPincode(value) || 'Enter a valid 6-digit PIN code';
};
