import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import { getOrCreateActivePolicy } from '../services/qmfPolicy.service.js';

/**
 * Enforces Section 5: A vendor must have an ACTIVE e-NACH mandate before
 * publishing/activating listings, accepting orders, or commencing sales.
 * Controlled by QmfPolicyConfig.enforceEnachSellingGate so existing legacy
 * test suites are unaffected unless the gate is enabled.
 */
export const requireActiveEnachMandate = async (req, res, next) => {
    try {
        const config = await getOrCreateActivePolicy();
        if (!config.enforceEnachSellingGate) {
            return next();
        }

        const vendorId = req.user?.vendorId || req.user?.id;
        if (!vendorId) {
            return next(new ApiError(401, 'Vendor authentication required.'));
        }

        const vendor = await Vendor.findById(vendorId)
            .select('enachMandateStatus sellingRestricted sellingRestrictionReason')
            .lean();
        if (!vendor) {
            return next(new ApiError(404, 'Vendor not found.'));
        }

        if (vendor.sellingRestricted) {
            return next(
                new ApiError(
                    403,
                    vendor.sellingRestrictionReason ||
                        'Selling access is temporarily restricted due to overdue QMF/instalment/mandate action.'
                )
            );
        }

        if (vendor.enachMandateStatus !== 'ACTIVE') {
            return next(
                new ApiError(
                    403,
                    `Selling access is disabled until your e-NACH mandate is ACTIVE (current status: ${vendor.enachMandateStatus || 'NOT_STARTED'}). Please complete e-NACH mandate setup first.`
                )
            );
        }

        return next();
    } catch (err) {
        return next(err);
    }
};
