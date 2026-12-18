import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import { buyerLockFor } from '../services/accountDeletion.service.js';
import { COMPANY_DELETION_MESSAGE } from './blockPendingDeletion.js';

// New business an account may not start while its deletion request is open. Everything that finishes
// existing business (order status, returns, invoices, payouts, chat replies, support) stays allowed.
const BUYER_RULES = [
    ['POST', /^\/api\/user\/(rfq|consumer-rfq|product-requests|enquiries)\/?$/],
    ['POST', /^\/api\/user\/chat\/vendor\/(initiate|enquire)\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/(rfq|multi-rfq|employees|company-pos|po-signatories)\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/rfq\/[^/]+\/(submit|request-renegotiation)\/?$/],
    ['PUT', /^\/api\/b2b-user\/admin\/rfq\/[^/]+\/?$/],
    ['(POST|PUT)', /^\/api\/b2b-user\/admin\/rfq-cart\/items(\/[^/]+)?\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/multi-rfq\/[^/]+\/quotations\/[^/]+\/requote\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/company-pos\/[^/]+\/activate\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/employees\/[^/]+\/allot-wallet\/?$/],
    ['POST', /^\/api\/b2b-user\/admin\/wallet-requests\/[^/]+\/approve\/?$/],
    ['POST', /^\/api\/b2b-user\/employee\/(po-requests|direct-rfq|wallet-requests)\/?$/],
    ['POST', /^\/api\/b2b-user\/employee\/po-requests\/[^/]+\/submit\/?$/],
    ['POST', /^\/api\/b2b-user\/employee\/po-approvals\/[^/]+\/decision\/?$/],
    ['POST', /^\/api\/wallet\/(recharge|add|topup|top-up)/],
];

const VENDOR_RULES = [
    ['POST', /^\/api\/vendor\/products(\/bulk)?\/?$/],
    ['PUT', /^\/api\/vendor\/products\/[^/]+\/?$/],
    ['PATCH', /^\/api\/vendor\/stock\//],
    ['POST', /^\/api\/vendor\/orders\/bulk\/?$/],
    ['POST', /^\/api\/vendor\/b2b-application\/?$/],
    ['POST', /^\/api\/vendor\/(rfq|consumer-rfq)\/[^/]+\/(quote|accept-offer)\/?$/],
    ['POST', /^\/api\/vendor\/multi-rfq\/[^/]+\/quotations\/?$/],
    ['POST', /^\/api\/vendor\/chat\/threads\/[^/]+\/proposal\/?$/],
    ['POST', /^\/api\/vendor\/product-requests\/[^/]+\/(accept-window|submit-quotation|proposals|request-extension)\/?$/],
    ['PUT', /^\/api\/vendor\/product-requests\/[^/]+\/respond\/?$/],
    ['POST', /^\/api\/vendor\/products\/[^/]+\/negotiation\/(counter-offer|accept)\/?$/],
];

const matches = (rules, method, path) => rules.some(([m, re]) => new RegExp(`^${m}$`).test(method) && re.test(path));

const BUYER_ROLES = new Set(['customer', 'b2badmin', 'b2bemployee']);

/** Called by `authenticate` once the token is verified. Costs a query only on the routes listed above. */
export const assertNotLockedForDeletion = async (req) => {
    if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const role = String(req.user?.role || '').toLowerCase();
    const path = String(req.originalUrl || '').split('?')[0];
    if (BUYER_ROLES.has(role) && matches(BUYER_RULES, req.method, path)) {
        const lock = await buyerLockFor(req.user.id);
        if (lock) {
            throw new ApiError(409, lock === 'company'
                ? COMPANY_DELETION_MESSAGE
                : 'You have requested to delete your account, so you cannot start anything new. Cancel the request in your profile to continue.');
        }
    } else if (role === 'vendor' && matches(VENDOR_RULES, req.method, path)) {
        if (await Vendor.exists({ _id: req.user.id, deletionStatus: 'PENDING' })) {
            throw new ApiError(409, 'You have requested to delete your store, so you can only finish your existing orders and payouts. Withdraw the request to start new business.');
        }
    }
};
