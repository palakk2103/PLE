import { readFileSync } from 'fs';

// Six digits starting with a postal region India actually uses (10, 29, 35, 54, 55, 65, 66 and
// 86-89 are unassigned).
const PINCODE_FORMAT = /^(?!10|29|35|54|55|65|66|8[6-9])[1-9]\d{5}$/;

// Every PIN in the India Post directory, so a made-up one is refused even when the courier cannot be
// reached. If India Post issues a new PIN, add it to the file.
const KNOWN_PINCODES = new Set(
    readFileSync(new URL('../data/indiaPincodes.txt', import.meta.url), 'utf8').split(/\s+/).filter(Boolean)
);

export const isIndianPincode = (value) => {
    const pin = String(value || '').trim();
    return PINCODE_FORMAT.test(pin) && KNOWN_PINCODES.has(pin);
};
