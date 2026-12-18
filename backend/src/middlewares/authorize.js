import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import ManagedVendorUser from '../models/ManagedVendorUser.model.js';
import DeliveryBoy from '../models/DeliveryBoy.model.js';
import Admin from '../models/Admin.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import { KYC_GATE_SELECT, kycGateProblems } from '../services/vendorDocumentReview.service.js';

// A vendor with documents still to upload can reach only these (their profile, to know who they are, and the Documents page)
const KYC_GATE_OPEN = [/^\/api\/vendor\/auth\/profile$/, /^\/api\/vendor\/registration-documents(\/[\w]+)?$/];

/**
 * Role-based authorization middleware
 * Usage: authorize('admin'), authorize('vendor'), authorize('customer', 'admin')
 */
export const authorize = (...roles) =>
    (req, res, next) => {
        if (!req.user) {
            return next(new ApiError(401, 'Authentication required.'));
        }
        const userRole = String(req.user.role || '').toLowerCase();
        const normalizedRoles = roles.map(r => String(r).toLowerCase());

        const hasAccess = 
            normalizedRoles.includes(userRole) ||
            (userRole === 'superadmin' && (normalizedRoles.includes('admin') || normalizedRoles.includes('account_team')));

        if (!hasAccess) {
            return next(new ApiError(403, `Access denied. Required role: ${roles.join(' or ')}`));
        }
        next();
    };

/**
 * Rejects a buyer whose account has been deleted, for routers that do not run the full
 * `enforceAccountStatus`. Without it an access token issued before the deletion keeps working.
 */
export const rejectDeletedAccount = async (req, res, next) => {
    try {
        const user = await User.findById(req.user?.id).select('isDeleted deletionStatus').lean();
        if (user && (user.isDeleted || user.deletionStatus === 'APPROVED')) {
            return next(new ApiError(403, 'Your account deletion request has been approved. This account is permanently closed.'));
        }
        return next();
    } catch (err) {
        return next(err);
    }
};

/**
 * Enforce latest account state on every protected request.
 * Prevents stale tokens from bypassing suspension/deactivation.
 */
export const enforceAccountStatus = async (req, res, next) => {
    try {
        if (!req.user?.id || !req.user?.role) {
            return next(new ApiError(401, 'Authentication required.'));
        }

        const role = String(req.user.role).toLowerCase();

        if (role === 'customer' || role === 'b2badmin' || role === 'b2bemployee') {
            const user = await User.findById(req.user.id).select('isActive isVerified isDeleted deletionStatus companyId').lean();
            if (!user) return next(new ApiError(401, 'Account not found.'));
            if (user.isDeleted || user.deletionStatus === 'APPROVED') {
                return next(new ApiError(403, 'Your account deletion request has been approved. This account is permanently closed.'));
            }
            if (!user.isActive) return next(new ApiError(403, 'Account is deactivated. Contact support.'));
            if (role !== 'customer' && user.companyId && await B2BCompany.exists({ _id: user.companyId, status: 'Inactive' })) {
                return next(new ApiError(403, 'Account is deactivated. Contact support. Your company account has been deactivated.'));
            }
            if (role === 'customer' && !user.isVerified) return next(new ApiError(403, 'Please verify your email first.'));
            return next();
        }

        if (role === 'vendor') {
            const vendor = await Vendor.findById(req.user.id).select(`status isVerified isDeleted deletionStatus +kyc +kycReview ${KYC_GATE_SELECT}`).lean();
            if (!vendor) return next(new ApiError(401, 'Account not found.'));
            if (vendor.isDeleted || vendor.status === 'deleted' || vendor.deletionStatus === 'APPROVED') {
                return next(new ApiError(403, 'Your store deletion request has been approved. This vendor account is permanently closed.'));
            }
            if (!vendor.isVerified) return next(new ApiError(403, 'Please verify your email first.'));
            if (vendor.status !== 'approved') {
                return next(new ApiError(403, `Vendor account is ${vendor.status}.`));
            }
            if (process.env.VENDOR_KYC_GATE !== 'off') {
                const path = String(req.originalUrl || '').split('?')[0].replace(/\/+$/, '');
                if (!KYC_GATE_OPEN.some((re) => re.test(path))) {
                    const missing = kycGateProblems(vendor);
                    if (missing.length) {
                        const err = new ApiError(403, 'Upload your registration documents to keep using your account.');
                        err.data = { code: 'KYC_REQUIRED', missing };
                        return next(err);
                    }
                }
            }
            return next();
        }

        if (role === 'managed_vendor') {
            const vendor = await ManagedVendorUser.findById(req.user.id).select('status shopId').populate('shopId').lean();
            if (!vendor) return next(new ApiError(401, 'Account not found.'));
            if (vendor.status !== 'active') {
                return next(new ApiError(403, 'Managed vendor account is inactive. Contact admin.'));
            }
            if (!vendor.shopId || vendor.shopId.status !== 'active') {
                return next(new ApiError(403, 'Managed shop is disabled or does not exist.'));
            }
            return next();
        }

        if (role === 'delivery') {
            const deliveryBoy = await DeliveryBoy.findById(req.user.id).select('applicationStatus isActive').lean();
            if (!deliveryBoy) return next(new ApiError(401, 'Account not found.'));
            if (deliveryBoy.applicationStatus !== 'approved') {
                return next(new ApiError(403, `Delivery account is ${deliveryBoy.applicationStatus}.`));
            }
            if (!deliveryBoy.isActive) {
                return next(new ApiError(403, 'Account is deactivated. Contact admin.'));
            }
            return next();
        }

        if (role === 'admin' || role === 'superadmin' || role === 'account_team') {
            const admin = await Admin.findById(req.user.id).select('isActive status').lean();
            if (!admin) return next(new ApiError(401, 'Account not found.'));
            if (!admin.isActive || admin.status === 'inactive') {
                return next(new ApiError(403, 'Account is deactivated. Contact Super Admin.'));
            }
            return next();
        }

        return next(new ApiError(403, 'Access denied.'));
    } catch (err) {
        return next(err);
    }
};
