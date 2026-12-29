import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';

/**
 * Per-employee access rights inside a B2B company.
 * Company admins always have every permission; the checks below apply to b2bEmployee only.
 */
export const B2B_PERMISSIONS = [
    { key: 'purchasing', label: 'Purchasing', description: 'Place orders and check out with the company wallet' },
    { key: 'rfq', label: 'RFQs & Quotations', description: 'Create RFQs, review quotations and use RFQ discussions' },
    { key: 'sourceNow', label: 'Source Now', description: 'Raise Source Now product requests' },
    { key: 'shopChats', label: 'Shop Chats', description: 'Chat with vendors' },
    { key: 'walletRequests', label: 'Wallet Requests', description: 'Ask the company admin for wallet top-ups' },
    { key: 'supportDesk', label: 'Support Desk', description: 'Open and reply to support tickets' },
];

export const B2B_PERMISSION_KEYS = B2B_PERMISSIONS.map((p) => p.key);

/** Missing keys mean "allowed", so employees created before permissions existed keep their access. */
export const normalizePermissions = (perms = {}) => {
    const out = {};
    for (const key of B2B_PERMISSION_KEYS) out[key] = perms?.[key] !== false;
    return out;
};

/** Accept only known keys with real booleans; anything else is rejected rather than guessed. */
export const parsePermissionsInput = (input) => {
    if (input === undefined) return undefined;
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new ApiError(400, 'Permissions must be an object of on/off values.');
    }
    const out = {};
    for (const [key, value] of Object.entries(input)) {
        if (!B2B_PERMISSION_KEYS.includes(key)) throw new ApiError(400, `Unknown permission: ${key}.`);
        if (typeof value !== 'boolean') throw new ApiError(400, `Permission "${key}" must be true or false.`);
        out[key] = value;
    }
    return out;
};

/**
 * Route guard: blocks a B2B employee whose company admin switched this permission off.
 * Every other role passes straight through, so it is safe on routes shared with customers.
 */
export const requireEmployeePermission = (key) => async (req, res, next) => {
    try {
        if (req.user?.role !== 'b2bEmployee') return next();
        const employee = await User.findById(req.user.id).select('b2bPermissions').lean();
        if (!employee) return next(new ApiError(401, 'Account not found.'));
        if (!normalizePermissions(employee.b2bPermissions)[key]) {
            const label = B2B_PERMISSIONS.find((p) => p.key === key)?.label || key;
            return next(new ApiError(403, `Your company admin has not given you access to ${label}.`));
        }
        return next();
    } catch (err) {
        return next(err);
    }
};
