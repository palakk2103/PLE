/**
 * What a vendor's new password must look like. The same file is used by the web app and the Vendor
 * app; keep the two copies identical. The backend enforces it (backend/src/utils/vendorPassword.js).
 */
export const passwordChecks = (value) => {
  const password = String(value || '');
  return [
    { label: 'At least 8 characters', ok: password.length >= 8 },
    { label: 'At least one letter', ok: /\p{L}/u.test(password) },
    { label: 'At least one number', ok: /\d/.test(password) },
  ];
};

export const passwordProblem = (value) => {
  const password = String(value || '');
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!/\p{L}/u.test(password)) return 'Password must include at least one letter.';
  if (!/\d/.test(password)) return 'Password must include at least one number.';
  if (password.length > 72) return 'Password can be at most 72 characters.';
  return null;
};
