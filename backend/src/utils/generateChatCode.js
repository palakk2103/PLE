import crypto from 'crypto';

/**
 * Generates a short, human-readable unique Chat ID (e.g. CHT-482910).
 * Used on VendorChatThread and AdminManagedVendorThread so every conversation
 * has a trackable reference ID across User, Vendor, and Admin panels.
 */
export const generateChatCode = (prefix = 'CHT') => {
    const num = crypto.randomInt(100000, 999999);
    return `${prefix}-${num}`;
};

/**
 * Deterministic fallback display code for legacy threads that have not yet been backfilled.
 */
export const getDisplayChatCode = (thread, prefix = 'CHT') => {
    if (!thread) return '';
    if (thread.chatCode) return thread.chatCode;
    const idStr = String(thread._id || thread.id || '');
    if (idStr.length >= 6) {
        return `${prefix}-${idStr.slice(-6).toUpperCase()}`;
    }
    return '';
};
