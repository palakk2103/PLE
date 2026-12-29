/**
 * B2B-only products (salesChannel 'B2B') and all wholesale pricing are for business accounts.
 * Guests and B2C customers must not see them on any public catalogue endpoint.
 */
import jwt from 'jsonwebtoken';
import { isB2BRole } from './b2bPricing.js';

const STAFF_ROLES = new Set(['admin', 'superadmin', 'account_team']);
const B2B_PRICE_FIELDS = new Set(['b2bWholesalePrice', 'b2bBulkPricingSlabs', 'b2bMinOrderQty']);

const readToken = (req) => {
    const header = req.header('Authorization') || '';
    return (header.startsWith('Bearer ') ? header.slice(7).trim() : header.trim()) || req.cookies?.accessToken || null;
};

const viewerRole = (req) => {
    const token = readToken(req);
    if (!token) return null;
    try {
        // Only decides what a catalogue page shows, so an expired token still identifies the viewer:
        // otherwise a business buyer's products would vanish until some other call refreshed the token.
        // Anything that changes data (orders, payments) keeps the strict `authenticate` check.
        const decoded = jwt.verify(token, process.env.JWT_SECRET, { ignoreExpiration: true });
        return decoded?.type === '2fa_pending' ? null : decoded?.role || null;
    } catch {
        return null;
    }
};

const stripB2BPrices = (value) => {
    if (Array.isArray(value)) return value.map(stripB2BPrices);
    if (!value || typeof value !== 'object') return value;
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
        if (!B2B_PRICE_FIELDS.has(key)) out[key] = stripB2BPrices(inner);
    }
    return out;
};

/** Route middleware for every public endpoint that returns products. */
export const catalogViewer = (req, res, next) => {
    const role = viewerRole(req);
    req.canSeeB2B = isB2BRole(role) || STAFF_ROLES.has(role);
    res.vary('Authorization');
    if (!req.canSeeB2B) {
        const json = res.json.bind(res);
        res.json = (body) => json(stripB2BPrices(JSON.parse(JSON.stringify(body ?? null))));
    }
    next();
};

/** Adds the sales-channel condition for this viewer (and the optional ?channel=b2c|b2b) to a query. */
export const applyChannelFilter = (filter, req) => {
    const channel = req.query?.channel;
    if (!req.canSeeB2B) filter.salesChannel = channel === 'b2b' ? 'BOTH' : { $ne: 'B2B' };
    else if (channel === 'b2c') filter.salesChannel = { $in: ['B2C', 'BOTH'] };
    else if (channel === 'b2b') filter.salesChannel = { $in: ['B2B', 'BOTH'] };
    return filter;
};
