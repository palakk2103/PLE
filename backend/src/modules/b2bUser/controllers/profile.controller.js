import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import B2BCompany from '../../../models/B2BCompany.model.js';
import User from '../../../models/User.model.js';
import {
    uploadLocalFileToCloudinaryAndCleanup,
    deleteFromCloudinary,
    cleanupLocalFiles,
} from '../../../services/upload.service.js';
import { uploadCompanyKycFile } from '../../../services/kycFiles.service.js';
import { getActiveB2BTemplate, templateStamp } from '../../../services/b2bAgreementTemplate.service.js';
import { initiateProfileUpdateOTP, verifyProfileUpdateOTP, resendProfileUpdateOTP } from '../../../services/profileOtp.service.js';
import PendingProfileUpdate from '../../../models/PendingProfileUpdate.model.js';
import { logActivity } from '../../../services/auditLog.service.js';
import { sendPasswordChangedNotification } from '../../../services/customerNotification.service.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { companyViewFor } from '../../../utils/companyView.js';
import { isIndianPincode } from '../../../utils/pincode.js';

// Fields a company admin may change from Company Profile. Everything else (status, verification,
// documents, owner secret key, logo, admin data, ...) has its own guarded workflow.
// The legal company name, business email and GSTIN are changed by PLE Super Admin only.
const EDITABLE_COMPANY_FIELDS = ['businessPhone', 'companyAddress', 'website', 'companyType'];
const EDITABLE_BANK_FIELDS = ['accountHolderName', 'bankName', 'accountNumber', 'ifscCode', 'accountType', 'branchName', 'upiId'];
const MAX_SETTINGS_BYTES = 20 * 1024;

/** Company document plus the company admin's own (separate) identity, for display only. */
const buildCompanyResponse = async (company) => {
    const companyObj = company.toObject ? company.toObject() : { ...company };
    delete companyObj.ownerSecretKey;
    const companyAdmin = await User.findOne({ companyId: company._id, role: 'b2bAdmin' }).select('name email phone').lean();
    if (companyAdmin) {
        companyObj.admin = {
            name: companyAdmin.name || company.adminInfo?.name,
            email: companyAdmin.email,
            phone: companyAdmin.phone || company.adminInfo?.phone
        };
    }
    return companyObj;
};

/**
 * @desc    Get company profile
 * @route   GET /api/b2b-user/admin/company
 * @access  Private (B2B Admin)
 */
export const getCompanyProfile = asyncHandler(async (req, res) => {
    const userId = req.user.id;

    const user = await User.findById(userId);
    if (!user) {
        throw new ApiError(404, 'User not found.');
    }

    const company = await B2BCompany.findById(user.companyId);

    if (!company) {
        throw new ApiError(404, 'Company not found.');
    }

    res.status(200).json(new ApiResponse(200, companyViewFor(user.role, await buildCompanyResponse(company)), 'Company profile fetched successfully.'));
});

/**
 * @desc    Update company profile
 * @route   PUT /api/b2b-user/admin/company
 * @access  Private (B2B Admin)
 */
export const updateCompanyProfile = asyncHandler(async (req, res) => {
    const adminId = req.user.id;
    
    const admin = await User.findById(adminId);
    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    const companyId = admin.companyId;
    const body = req.body || {};
    const updates = {};

    // Only known, editable fields. Business email, GSTIN, verification status, documents,
    // the owner secret key and the logo are never changed through this endpoint.
    for (const field of EDITABLE_COMPANY_FIELDS) {
        if (body[field] === undefined) continue;
        if (body[field] !== null && typeof body[field] !== 'string') {
            throw new ApiError(400, `${field} must be text.`);
        }
        updates[field] = body[field] === null ? '' : body[field].trim();
    }
    // Older companies can have no type yet; an unselected dropdown must not block the rest of the save.
    if (updates.companyType === '') delete updates.companyType;

    // Where RFQ orders are delivered. Set field by field, so the rest of the address is kept.
    if (body.addressDetails !== undefined) {
        const address = body.addressDetails;
        if (!address || typeof address !== 'object' || Array.isArray(address)) {
            throw new ApiError(400, 'Address details must be an object.');
        }
        for (const field of ['city', 'state', 'pincode']) {
            if (address[field] === undefined) continue;
            const value = address[field] === null ? '' : String(address[field]).trim();
            if (field === 'pincode' && value && !isIndianPincode(value)) {
                throw new ApiError(400, 'That PIN code does not exist. Please check the 6 digits and try again.');
            }
            updates[`addressDetails.${field}`] = value;
        }
    }

    if (body.bankDetails !== undefined) {
        if (!body.bankDetails || typeof body.bankDetails !== 'object' || Array.isArray(body.bankDetails)) {
            throw new ApiError(400, 'Bank details must be an object.');
        }
        const existing = await B2BCompany.findById(companyId).select('bankDetails').lean();
        const bank = {};
        for (const field of EDITABLE_BANK_FIELDS) {
            const value = body.bankDetails[field];
            bank[field] = value === undefined || value === null ? '' : String(value).trim();
        }
        bank.ifscCode = bank.ifscCode.toUpperCase();
        if (!bank.accountType) bank.accountType = 'Current';
        // A verified account stays verified only while the account itself is unchanged.
        const sameAccount = existing?.bankDetails
            && existing.bankDetails.accountNumber === bank.accountNumber
            && existing.bankDetails.ifscCode === bank.ifscCode;
        bank.isVerified = Boolean(sameAccount && existing.bankDetails.isVerified);
        updates.bankDetails = bank;
    }

    if (body.settings !== undefined) {
        if (!body.settings || typeof body.settings !== 'object' || Array.isArray(body.settings)) {
            throw new ApiError(400, 'Settings must be an object.');
        }
        if (Buffer.byteLength(JSON.stringify(body.settings)) > MAX_SETTINGS_BYTES) {
            throw new ApiError(400, 'Settings are too large.');
        }
        updates.settings = body.settings;
    }

    if (Object.keys(updates).length === 0) {
        throw new ApiError(400, 'Nothing to update.');
    }

    const company = await B2BCompany.findByIdAndUpdate(
        companyId,
        { $set: updates },
        { new: true, runValidators: true }
    );

    if (!company) {
        throw new ApiError(404, 'Company not found.');
    }

    res.status(200).json(new ApiResponse(200, await buildCompanyResponse(company), 'Company profile updated successfully.'));
});

const LOGO_MAX_BYTES = 2 * 1024 * 1024;
const LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * @desc    Upload or replace the company logo (PNG, JPG or WEBP, max 2 MB)
 * @route   PUT /api/b2b-user/admin/company/logo
 * @access  Private (B2B Admin)
 */
export const uploadCompanyLogo = asyncHandler(async (req, res) => {
    if (!req.file?.path) {
        throw new ApiError(400, 'Choose a logo image to upload.');
    }
    const file = req.file;
    if (!LOGO_MIME_TYPES.includes(file.mimetype)) {
        await cleanupLocalFiles([file.path]);
        throw new ApiError(400, 'Logo must be a PNG, JPG or WEBP image.');
    }
    if (file.size > LOGO_MAX_BYTES) {
        await cleanupLocalFiles([file.path]);
        throw new ApiError(400, 'Logo must be 2 MB or smaller.');
    }

    const admin = await User.findById(req.user.id).select('companyId');
    const company = admin && await B2BCompany.findById(admin.companyId);
    if (!company) {
        await cleanupLocalFiles([file.path]);
        throw new ApiError(404, 'Company not found.');
    }

    const uploaded = await uploadLocalFileToCloudinaryAndCleanup(file.path, `b2b/logos/${company._id}`);
    const previousPublicId = company.companyLogo?.publicId;

    // Update only the logo, so an older company record with other gaps can still set one.
    const updated = await B2BCompany.findByIdAndUpdate(company._id, {
        $set: {
            companyLogo: {
                url: uploaded.url,
                publicId: uploaded.publicId,
                fileName: file.originalname,
                mimeType: file.mimetype,
                size: file.size,
                uploadedAt: new Date()
            }
        }
    }, { new: true });

    if (previousPublicId && previousPublicId !== uploaded.publicId) {
        deleteFromCloudinary(previousPublicId, 'image').catch((err) =>
            console.warn(`[CompanyLogo] Could not delete old logo ${previousPublicId}: ${err.message}`));
    }

    res.status(200).json(new ApiResponse(200, await buildCompanyResponse(updated), 'Company logo updated.'));
});

/**
 * @desc    Remove the company logo
 * @route   DELETE /api/b2b-user/admin/company/logo
 * @access  Private (B2B Admin)
 */
export const removeCompanyLogo = asyncHandler(async (req, res) => {
    const admin = await User.findById(req.user.id).select('companyId');
    const company = admin && await B2BCompany.findById(admin.companyId);
    if (!company) throw new ApiError(404, 'Company not found.');

    const publicId = company.companyLogo?.publicId;
    const updated = await B2BCompany.findByIdAndUpdate(company._id, { $unset: { companyLogo: 1 } }, { new: true });

    if (publicId) {
        deleteFromCloudinary(publicId, 'image').catch((err) =>
            console.warn(`[CompanyLogo] Could not delete logo ${publicId}: ${err.message}`));
    }

    res.status(200).json(new ApiResponse(200, await buildCompanyResponse(updated), 'Company logo removed.'));
});

const adminProfileResponse = (admin) => {
    const adminResponse = admin.toObject ? admin.toObject() : { ...admin };
    delete adminResponse.password;
    delete adminResponse.refreshTokenHash;
    delete adminResponse.refreshTokenExpiresAt;
    adminResponse.adminName = admin.name;
    adminResponse.adminEmail = admin.email;
    adminResponse.adminPhone = admin.phone;
    return adminResponse;
};

/** Load the signed-in company admin and check the Company Owner Secret Key on the server. */
const verifyOwnerSecretKey = async (adminId, secretKey, { withPassword = false } = {}) => {
    if (!secretKey || typeof secretKey !== 'string') {
        throw new ApiError(400, 'Company Owner Secret Key is required.');
    }
    const query = User.findById(adminId);
    if (withPassword) query.select('+password');
    const admin = await query;
    if (!admin || admin.role !== 'b2bAdmin') {
        throw new ApiError(404, 'User not found.');
    }
    const company = await B2BCompany.findById(admin.companyId).select('+ownerSecretKey');
    if (!company) {
        throw new ApiError(404, 'B2B Company not found.');
    }
    if (!(await company.compareSecretKey(secretKey))) {
        return { admin, company, secretKeyOk: false };
    }
    return { admin, company, secretKeyOk: true };
};

/** A pending OTP request must belong to the caller and be of the expected kind. */
const assertPendingOwnership = async (pendingUpdateId, userId, kind) => {
    if (!mongoose.isValidObjectId(pendingUpdateId)) {
        throw new ApiError(400, 'Invalid verification request.');
    }
    const pending = await PendingProfileUpdate.findById(pendingUpdateId).select('userId pendingData').lean();
    if (!pending || String(pending.userId) !== String(userId) || (pending.pendingData?.kind || 'profile') !== kind) {
        throw new ApiError(404, 'Verification request not found or expired.');
    }
};

const b2bAuditActor = (admin) => ({
    _id: admin._id,
    name: admin.name,
    role: 'b2bAdmin',
    userType: 'b2b_admin',
    identityId: admin.email,
});

// Same rule as B2B admin registration.
const ADMIN_PASSWORD_RULE = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

/**
 * @desc    Get admin profile
 * @route   GET /api/b2b-user/admin/profile
 * @access  Private (B2B Admin)
 */
export const getAdminProfile = asyncHandler(async (req, res) => {
    const adminId = req.user.id || req.user._id;

    const admin = await User.findById(adminId);

    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    res.status(200).json(new ApiResponse(200, adminProfileResponse(admin), 'Profile fetched successfully.'));
});

/**
 * @desc    Update the administrator's own name, email and phone (not the password:
 *          that has one workflow, POST /account/change-password)
 * @route   PUT /api/b2b-user/admin/profile
 * @access  Private (B2B Admin)
 */
export const updateAdminProfile = asyncHandler(async (req, res) => {
    const adminId = req.user.id || req.user._id;
    const { adminName, adminEmail, adminPhone, name, phone, newPassword, secretKey } = req.body || {};

    if (newPassword) {
        throw new ApiError(400, 'Passwords are changed under Account Settings > Change Password.');
    }

    const { admin, secretKeyOk } = await verifyOwnerSecretKey(adminId, secretKey);
    if (!secretKeyOk) {
        logActivity({ actor: b2bAuditActor(admin), action: 'B2B_ADMIN_PROFILE_UPDATE', module: 'b2b_account', entityType: 'User', entityId: admin._id, description: 'Admin profile update rejected: wrong owner secret key', req, status: 'FAILURE' });
        throw new ApiError(403, 'Invalid Company Owner Secret Key.');
    }

    const updates = { kind: 'profile' };
    const newName = (adminName || name || '').trim();
    const newPhone = (adminPhone || phone || '').trim();
    if (newName && newName !== admin.name) updates.name = newName;
    if (newPhone && newPhone !== admin.phone) updates.phone = newPhone;

    const emailToUpdate = String(adminEmail || req.body.email || '').trim().toLowerCase();
    if (emailToUpdate && emailToUpdate !== admin.email.toLowerCase()) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailToUpdate)) {
            throw new ApiError(400, 'Enter a valid admin email address.');
        }
        const existingUser = await User.findOne({ email: emailToUpdate });
        if (existingUser) {
            throw new ApiError(400, 'A user with this email already exists.');
        }
        updates.email = emailToUpdate;
    }

    if (!updates.name && !updates.phone && !updates.email) {
        throw new ApiError(400, 'No changes to save.');
    }

    const pendingUpdateId = await initiateProfileUpdateOTP({
        userId: admin._id,
        userModel: 'User',
        role: admin.role || 'b2bAdmin',
        email: admin.email,
        pendingData: updates
    });

    res.status(200).json(new ApiResponse(200, { pendingUpdateId }, 'OTP sent to your registered email to verify changes.'));
});

/**
 * @desc    Verify admin profile OTP
 * @route   POST /api/b2b-user/admin/profile/verify-otp
 * @access  Private (B2B Admin)
 */
export const verifyAdminProfileOTP = asyncHandler(async (req, res) => {
    const { pendingUpdateId, otp } = req.body;
    if (!pendingUpdateId || !otp) {
        throw new ApiError(400, 'pendingUpdateId and OTP are required.');
    }

    const adminId = req.user.id || req.user._id;
    await assertPendingOwnership(pendingUpdateId, adminId, 'profile');
    const pendingData = await verifyProfileUpdateOTP(pendingUpdateId, otp);

    const admin = await User.findById(adminId);
    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    // Profile fields only. Passwords never travel through this flow.
    const changed = [];
    if (pendingData.name) { admin.name = pendingData.name; changed.push('name'); }
    if (pendingData.phone) { admin.phone = pendingData.phone; changed.push('phone'); }
    if (pendingData.email) { admin.email = pendingData.email; changed.push('email'); }

    await admin.save();

    logActivity({ actor: b2bAuditActor(admin), action: 'B2B_ADMIN_PROFILE_UPDATE', module: 'b2b_account', entityType: 'User', entityId: admin._id, description: `Admin profile updated (${changed.join(', ') || 'no fields'})`, req, metadata: { changed } });

    res.status(200).json(new ApiResponse(200, adminProfileResponse(admin), 'Profile updated successfully.'));
});

/**
 * @desc    Resend admin profile OTP
 * @route   POST /api/b2b-user/admin/profile/resend-otp
 * @access  Private (B2B Admin)
 */
export const resendAdminProfileOTP = asyncHandler(async (req, res) => {
    const { pendingUpdateId } = req.body;
    if (!pendingUpdateId) {
        throw new ApiError(400, 'pendingUpdateId is required.');
    }

    const adminId = req.user.id || req.user._id;
    const admin = await User.findById(adminId);
    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    const pending = mongoose.isValidObjectId(pendingUpdateId)
        && await PendingProfileUpdate.findById(pendingUpdateId).select('userId').lean();
    if (!pending || String(pending.userId) !== String(admin._id)) {
        throw new ApiError(404, 'Verification request not found or expired.');
    }

    await resendProfileUpdateOTP(pendingUpdateId, admin.email);

    res.status(200).json(new ApiResponse(200, null, 'OTP resent successfully. Please check your email.'));
});

/**
 * @desc    Step 1 of the one password-change workflow for company admins:
 *          current password + new password + confirmation + Owner Secret Key, all checked here.
 *          Only a bcrypt hash of the new password is kept while the email OTP is pending.
 * @route   POST /api/b2b-user/admin/account/change-password
 * @access  Private (B2B Admin)
 */
export const requestAdminPasswordChange = asyncHandler(async (req, res) => {
    const adminId = req.user.id || req.user._id;
    const { currentPassword, newPassword, confirmPassword, secretKey } = req.body || {};

    if (!currentPassword || !newPassword || !confirmPassword || !secretKey) {
        throw new ApiError(400, 'Current password, new password, confirmation and Owner Secret Key are all required.');
    }
    if (typeof newPassword !== 'string' || typeof currentPassword !== 'string' || typeof confirmPassword !== 'string') {
        throw new ApiError(400, 'Passwords must be text.');
    }
    if (newPassword !== confirmPassword) {
        throw new ApiError(400, 'New password and confirmation do not match.');
    }
    if (!ADMIN_PASSWORD_RULE.test(newPassword)) {
        throw new ApiError(400, 'New password must be at least 8 characters with upper-case, lower-case and a number.');
    }

    const { admin, secretKeyOk } = await verifyOwnerSecretKey(adminId, secretKey, { withPassword: true });
    const audit = (description, status = 'FAILURE') => logActivity({ actor: b2bAuditActor(admin), action: 'B2B_ADMIN_PASSWORD_CHANGE', module: 'b2b_account', entityType: 'User', entityId: admin._id, description, req, status });

    if (!(await admin.comparePassword(currentPassword))) {
        audit('Password change rejected: wrong current password');
        throw new ApiError(400, 'Current password is incorrect.');
    }
    if (!secretKeyOk) {
        audit('Password change rejected: wrong owner secret key');
        throw new ApiError(403, 'Invalid Company Owner Secret Key.');
    }
    if (await admin.comparePassword(newPassword)) {
        throw new ApiError(400, 'New password must be different from the current password.');
    }

    const pendingUpdateId = await initiateProfileUpdateOTP({
        userId: admin._id,
        userModel: 'User',
        role: 'b2bAdmin',
        email: admin.email,
        pendingData: { kind: 'password', passwordHash: await bcrypt.hash(newPassword, 12) }
    });

    audit('Password change requested; OTP sent', 'SUCCESS');
    res.status(200).json(new ApiResponse(200, { pendingUpdateId }, 'OTP sent to your admin email to confirm the password change.'));
});

/**
 * @desc    Step 2: confirm the password change with the email OTP. Signs out other sessions.
 * @route   POST /api/b2b-user/admin/account/change-password/verify
 * @access  Private (B2B Admin)
 */
export const verifyAdminPasswordChange = asyncHandler(async (req, res) => {
    const { pendingUpdateId, otp } = req.body || {};
    if (!pendingUpdateId || !otp) {
        throw new ApiError(400, 'pendingUpdateId and OTP are required.');
    }
    const adminId = req.user.id || req.user._id;
    await assertPendingOwnership(pendingUpdateId, adminId, 'password');
    const pendingData = await verifyProfileUpdateOTP(pendingUpdateId, otp);
    if (!pendingData?.passwordHash) {
        throw new ApiError(400, 'Verification request is invalid. Please start again.');
    }

    // Write the stored hash directly; going through save() would hash it a second time.
    const result = await User.updateOne(
        { _id: adminId, role: 'b2bAdmin' },
        { $set: { password: pendingData.passwordHash }, $unset: { refreshTokenHash: 1, refreshTokenExpiresAt: 1 } }
    );
    if (!result.matchedCount) {
        throw new ApiError(404, 'User not found.');
    }

    const admin = await User.findById(adminId).select('name email');
    logActivity({ actor: b2bAuditActor(admin), action: 'B2B_ADMIN_PASSWORD_CHANGE', module: 'b2b_account', entityType: 'User', entityId: admin._id, description: 'Password changed', req });
    sendPasswordChangedNotification({ user: admin }).catch((err) =>
        console.warn(`[B2B ChangePassword] Failed to send notification: ${err.message}`));

    res.status(200).json(new ApiResponse(200, null, 'Password changed successfully.'));
});

/**
 * @desc    Upload/replace B2B legal document (acceptanceExecutionDocument, gstCertificate, companyRegistrationProof)
 * @route   PUT /api/b2b-user/admin/company/legal-document
 * @access  Private (B2B Admin)
 */
export const uploadLegalDocument = asyncHandler(async (req, res) => {
    const adminId = req.user.id;
    const admin = await User.findById(adminId);
    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    if (!req.file?.path) {
        throw new ApiError(400, 'Document file is required.');
    }

    const company = await B2BCompany.findById(admin.companyId);
    if (!company) {
        await cleanupLocalFiles([req.file.path]);
        throw new ApiError(404, 'Company not found.');
    }

    const validDocTypes = ['acceptanceExecutionDocument', 'gstCertificate', 'companyRegistrationProof', 'cancelledCheque'];
    const docType = req.body?.docType || req.query?.docType || 'acceptanceExecutionDocument';
    const targetDocField = validDocTypes.includes(docType) ? docType : 'acceptanceExecutionDocument';

    let uploaded = null;
    try {
        uploaded = await uploadCompanyKycFile(req.file.path, `documents/${targetDocField}`);

        company[targetDocField] = {
            url: uploaded.url,
            fileName: req.file.originalname,
            mimeType: req.file.mimetype,
            size: req.file.size,
            uploadedAt: new Date(),
            ...(targetDocField === 'acceptanceExecutionDocument' ? templateStamp(await getActiveB2BTemplate()) : {})
        };

        await company.save();

        res.status(200).json(new ApiResponse(200, company, 'Legal document uploaded successfully.'));
    } catch (error) {
        if (!uploaded) {
            await cleanupLocalFiles([req.file?.path]);
        }
        throw error;
    }
});

/**
 * @desc    Submit re-uploaded documents for admin verification
 * @route   POST /api/b2b-user/admin/company/submit-resubmission
 * @access  Private (B2B Admin)
 */
export const submitDocumentResubmission = asyncHandler(async (req, res) => {
    const adminId = req.user.id || req.user._id;
    const admin = await User.findById(adminId);
    if (!admin) {
        throw new ApiError(404, 'User not found.');
    }

    const company = await B2BCompany.findById(admin.companyId);
    if (!company) {
        throw new ApiError(404, 'Company not found.');
    }

    company.verificationStatus = 'Pending Verification';
    company.resubmittedAt = new Date();
    await company.save();

    res.status(200).json(new ApiResponse(200, company, 'Documents re-submitted for admin verification successfully.'));
});

