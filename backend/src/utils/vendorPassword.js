/**
 * What a vendor's NEW password must look like (registration, reset, change). Signing in with an
 * older, shorter password keeps working. The web app and the Vendor app mirror this in their own
 * `vendorPasswordRules.js`; this file is the one that is enforced.
 */
export const vendorPasswordProblem = (value) => {
    const password = String(value ?? '');
    if (password.length < 8) return 'Password must be at least 8 characters.';
    if (!/\p{L}/u.test(password)) return 'Password must include at least one letter.';
    if (!/\d/.test(password)) return 'Password must include at least one number.';
    // bcrypt ignores everything after 72 bytes
    if (Buffer.byteLength(password, 'utf8') > 72) return 'Password can be at most 72 characters.';
    return null;
};
