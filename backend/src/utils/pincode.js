// Six digits starting with a postal region India actually uses (10, 29, 35, 54, 55, 65, 66 and
// 86-89 are unassigned). It cannot tell whether one exact PIN exists: only the courier knows that.
export const INDIAN_PINCODE = /^(?!10|29|35|54|55|65|66|8[6-9])[1-9]\d{5}$/;

export const isIndianPincode = (value) => INDIAN_PINCODE.test(String(value || '').trim());
