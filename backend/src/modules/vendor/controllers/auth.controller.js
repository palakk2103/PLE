import { isDevOtpAllowed } from '../../../utils/devOtp.js';
import { applyLegacyUpdate, maskAccountNumber } from '../../../services/vendorBankAccounts.service.js';
import { clearVendorDraft } from './registrationDraft.controller.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import ManagedVendorUser from '../../../models/ManagedVendorUser.model.js';
import Admin from '../../../models/Admin.model.js';
import { generateTokens } from '../../../utils/generateToken.js';
import { signPreAuthToken, send2FAOtp } from '../../../services/twoFactor.service.js';
import { sendOTP } from '../../../services/otp.service.js';
import { createNotification } from '../../../services/notification.service.js';
import { sendEmail } from '../../../services/email.service.js';
import { initiateProfileUpdateOTP, verifyProfileUpdateOTP, resendProfileUpdateOTP } from '../../../services/profileOtp.service.js';
import { classifyTurnoverBand } from '../../../services/qmfPolicy.service.js';
import {
    clearRefreshSession,
    decodeRefreshTokenOrThrow,
    persistRefreshSession,
    rotateRefreshSession,
} from '../../../services/refreshToken.service.js';

import mongoose from 'mongoose';
import { vendorPasswordProblem } from '../../../utils/vendorPassword.js';
import { uploadKycFile } from '../../../services/kycFiles.service.js';
import { parseRegistrationKyc, parseSellingInfo, uploadRegistrationKyc } from '../../../services/vendorKyc.service.js';
import { newApplicationReference } from '../../../services/vendorDocumentReview.service.js';
import { cleanupLocalFiles } from '../../../services/upload.service.js';
import { checkLoginLockout, clearLoginLockout, handleFailedLogin, handleSuccessfulLogin } from '../../../services/loginAttempt.service.js';
import {
    sendVendorRegistrationReceivedEmail,
    sendVendorBankDetailsEmail,
} from '../../../services/vendorNotification.service.js';
import { getActiveAgreement } from '../../../services/vendorAgreement.service.js';
import { logVendorAudit } from '../../../services/vendorAudit.service.js';

export const register = asyncHandler(async (req, res) => {
    const { name, email, password, phone, storeName, storeDescription, address } = req.body;

    const tempFiles = Object.values(req.files || {}).flat().map((f) => f.path);
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const normalizedPhone = String(phone || '').trim().replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
    const existing = await Vendor.findOne({
        isDeleted: { $ne: true },
        $or: [
            { email: normalizedEmail },
            ...(normalizedPhone ? [{ phone: normalizedPhone }, { phone: `+91${normalizedPhone}` }, { phone: String(phone || '').trim() }] : []),
        ],
    }).select('email phone');
    if (existing) {
        await cleanupLocalFiles(tempFiles);
        const msg = existing.email === normalizedEmail
            ? 'Email already registered.'
            : 'Mobile number already registered.';
        throw new ApiError(409, msg);
    }

    let parsedAddress = address;
    if (typeof address === 'string') {
        try {
            parsedAddress = JSON.parse(address);
        } catch {
            parsedAddress = {};
        }
    }

    // Everything is checked before the first file is uploaded to storage
    let parsedKyc;
    try {
        parsedKyc = parseRegistrationKyc(req.body, req.files);
        parsedKyc.selling = await parseSellingInfo(req.body);
        // Only GST-registered sellers can register as vendors.
        if (!req.files?.gstCertificate?.[0]) throw new ApiError(400, 'Please upload your GST Certificate.');
        if (!req.files?.bankProof?.[0]) throw new ApiError(400, 'Please upload a bank statement or cancelled cheque.');
    } catch (err) {
        await cleanupLocalFiles(tempFiles);
        throw err;
    }

    // Upload files to Cloudinary
    let gstCertificate = '';
    let msmeCertificate = '';
    let identityProof = '';
    let registrationProofUrl = '';
    let registrationProofName = '';
    let registrationProofUploadedAt = null;
    let registrationProofCreatedBy = '';
    let businessLetterUrl = '';
    let businessLetterName = '';
    let businessLetterUploadedAt = null;
    let partnershipAgreementUrl = '';
    let partnershipAgreementName = '';
    let partnershipAgreementUploadedAt = null;
    let bankProofUrl = '';
    let bankProofName = '';
    let bankProofUploadedAt = null;

    // Known before the files are uploaded: each vendor's KYC files live in a folder under their id
    const vendorId = new mongoose.Types.ObjectId();

    if (req.files) {
        if (req.files.gstCertificate?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.gstCertificate[0].path,
                vendorId, 'gst'
            );
            gstCertificate = uploaded.url;
        }
        if (req.files.msmeCertificate?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.msmeCertificate[0].path,
                vendorId, 'msme'
            );
            msmeCertificate = uploaded.url;
        }
        if (req.files.identityProof?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.identityProof[0].path,
                vendorId, 'identity'
            );
            identityProof = uploaded.url;
        }
        if (req.files.registrationProof?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.registrationProof[0].path,
                vendorId, 'registration_proof'
            );
            registrationProofUrl = uploaded.url;
            registrationProofName = req.files.registrationProof[0].originalname;
            registrationProofUploadedAt = new Date();
            registrationProofCreatedBy = 'Vendor';
        }
        if (req.files.businessLetter?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.businessLetter[0].path,
                vendorId, 'business_letters'
            );
            businessLetterUrl = uploaded.url;
            businessLetterName = req.files.businessLetter[0].originalname;
            businessLetterUploadedAt = new Date();
        }
        if (req.files.partnershipAgreement?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.partnershipAgreement[0].path,
                vendorId, 'partnership_agreements'
            );
            partnershipAgreementUrl = uploaded.url;
            partnershipAgreementName = req.files.partnershipAgreement[0].originalname;
            partnershipAgreementUploadedAt = new Date();
        }
        if (req.files.bankProof?.[0]) {
            const uploaded = await uploadKycFile(
                req.files.bankProof[0].path,
                vendorId, 'bank_proof'
            );
            bankProofUrl = uploaded.url;
            bankProofName = req.files.bankProof[0].originalname;
            bankProofUploadedAt = new Date();
        }
    }

    let kyc;
    try {
        kyc = await uploadRegistrationKyc(parsedKyc, req.files, vendorId, req.body.businessType);
    } finally {
        await cleanupLocalFiles(tempFiles); // also removes files that did not apply to this business type
    }

    const activeAgreement = await getActiveAgreement().catch(() => null);
    const vendorAgreement = activeAgreement ? {
        agreementId: String(activeAgreement._id),
        version: activeAgreement.version,
        sha256: activeAgreement.sha256,
        agreementFileRef: activeAgreement.fileRef,
        method: 'electronic_acceptance',
        signer: String(name || '').trim(),
        signedAt: new Date(),
        ip: req.ip,
    } : undefined;

    const turnoverClassification = req.body.declaredMonthlyTurnoverBand
        ? {
            ...classifyTurnoverBand(req.body.declaredMonthlyTurnoverBand),
            declaredAt: new Date(),
            verificationStatus: 'UNVERIFIED',
        }
        : undefined;

    const vendor = await Vendor.create({
        _id: vendorId,
        kyc,
        ...(vendorAgreement ? { vendorAgreement } : {}),
        ...(turnoverClassification ? { turnoverClassification } : {}),
        applicationRef: newApplicationReference(),
        name: String(name || '').trim(),
        email: normalizedEmail,
        password,
        phone: String(phone || '').trim(),
        storeName: String(storeName || '').trim(),
        storeDescription: String(storeDescription || '').trim(),
        address: parsedAddress,
        businessType: req.body.businessType || 'Other',
        gstRegistered: true,
        businessName: req.body.businessName || '',
        tradeName: req.body.tradeName || '',
        gstNumber: req.body.gstNumber || '',
        panNumber: req.body.panNumber || '',
        ownerName: req.body.ownerName || '',
        businessAddress: req.body.businessAddress || '',
        city: req.body.city || '',
        state: req.body.state || '',
        pincode: req.body.pincode || '',
        gstCertificate,
        msmeCertificate,
        identityProof,
        registrationProofUrl,
        registrationProofName,
        registrationProofUploadedAt,
        registrationProofCreatedBy,
        businessLetterUrl,
        businessLetterName,
        businessLetterUploadedAt,
        partnershipAgreementUrl,
        partnershipAgreementName,
        partnershipAgreementUploadedAt,
        bankDetails: {
            accountName: String(req.body.bankAccountName || '').trim(),
            accountNumber: String(req.body.bankAccountNumber || '').trim(),
            bankName: String(req.body.bankName || '').trim(),
            ifscCode: String(req.body.bankIfscCode || '').trim().toUpperCase(),
            upiId: String(req.body.bankUpiId || '').trim(),
            branchName: String(req.body.bankBranchName || '').trim(),
            accountType: req.body.bankAccountType || '',
            bankProofType: req.body.bankProofType || '',
            bankProofUrl,
            bankProofName,
            bankProofUploadedAt,
        },
        verificationStatus: 'Pending',
        status: 'pending',
        applicationStatus: 'Email Verification Pending',
    });
    logVendorAudit({
        action: 'VENDOR_REGISTRATION_SUBMITTED',
        vendorId: vendor._id,
        actorUserId: vendor._id,
        actorName: vendor.name,
        actorRole: 'vendor',
        actorUserType: 'vendor',
        description: `Vendor registration submitted (${vendor.businessType}, ref: ${vendor.applicationRef})`,
        metadata: { businessType: vendor.businessType, applicationRef: vendor.applicationRef },
        req,
    });
    // Send OTP and notifications asynchronously in the background so registration returns instantly
    sendOTP(vendor, 'vendor_verification').catch((err) => {
        console.error(`Background OTP sending failed for ${vendor.email}:`, err.message);
    });

    // Vendor Notification Item 62: Vendor Registration Received
    sendVendorRegistrationReceivedEmail({ vendor }).catch((err) => {
        console.error('[VendorNotification] Reg email error:', err.message);
    });

    // Notify all active admins about a new vendor registration request.
    Admin.find({ isActive: true }).select('_id').then((admins) => {
        Promise.all(
            admins.map((admin) =>
                createNotification({
                    recipientId: admin._id,
                    recipientType: 'admin',
                    title: 'New Vendor Registration',
                    message: `${vendor.storeName || vendor.name} has registered and is awaiting review.`,
                    type: 'system',
                    data: {
                        vendorId: String(vendor._id),
                        vendorEmail: vendor.email,
                        status: vendor.status,
                    },
                }).catch(() => {})
            )
        );
    }).catch(() => {});

    await clearVendorDraft(vendor.email);

    res.status(201).json(new ApiResponse(201, { email: vendor.email, referenceNumber: vendor.applicationRef }, 'Registration submitted. Please verify your email and await admin approval.'));
});

// POST /api/vendor/auth/verify-otp
export const verifyOTP = asyncHandler(async (req, res) => {
    const { email, otp } = req.body;

    const vendor = await Vendor.findOne({ email }).select('+otp +otpExpiry');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    
    // Demo OTPs are a development convenience only — see utils/devOtp.js.
    const isDemoOtp = isDevOtpAllowed() && (
        /^(.)\1{5}$/.test(otp) || // e.g. "111111", "222222", etc.
        otp === '123456' ||
        (Number(otp) >= 1 && Number(otp) <= 10)
    );
    if (!isDemoOtp) {
        if (vendor.otp !== otp) throw new ApiError(400, 'Invalid OTP.');
        if (vendor.otpExpiry < Date.now()) throw new ApiError(400, 'OTP has expired.');
    }

    vendor.isVerified = true;
    vendor.otp = undefined;
    vendor.otpExpiry = undefined;
    if (vendor.status === 'pending' && vendor.applicationStatus === 'Email Verification Pending') {
        vendor.applicationStatus = 'Submitted';
    }
    await vendor.save();
    logVendorAudit({
        action: 'VENDOR_EMAIL_VERIFIED',
        vendorId: vendor._id,
        actorUserId: vendor._id,
        actorName: vendor.name,
        actorRole: 'vendor',
        actorUserType: 'vendor',
        description: 'Vendor email address verified via OTP',
        req,
    });

    res.status(200).json(new ApiResponse(200, null, 'Email verified. Awaiting admin approval.'));
});

// POST /api/vendor/auth/resend-otp
export const resendOTP = asyncHandler(async (req, res) => {
    const { email } = req.body;
    if (!email) throw new ApiError(400, 'Email is required.');

    const vendor = await Vendor.findOne({ email });
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (vendor.isVerified) throw new ApiError(400, 'Email is already verified.');

    await sendOTP(vendor, 'vendor_verification');
    res.status(200).json(new ApiResponse(200, null, 'OTP resent successfully. Please check your email.'));
});

// POST /api/vendor/auth/forgot-password
export const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const vendor = await Vendor.findOne({ email: normalizedEmail }).select('+resetOtp +resetOtpExpiry +resetOtpVerified');

    // Keep response generic to avoid account enumeration.
    if (!vendor) {
        return res.status(200).json(
            new ApiResponse(200, null, 'If the email exists, a reset OTP has been sent.')
        );
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    vendor.resetOtp = otp;
    vendor.resetOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    vendor.resetOtpVerified = false;
    await vendor.save({ validateBeforeSave: false });

    try {
        await sendEmail({
            to: vendor.email,
            subject: 'Vendor password reset OTP',
            text: `Your password reset OTP is ${otp}. It expires in 10 minutes.`,
            html: `<p>Your password reset OTP is <strong>${otp}</strong>. It expires in 10 minutes.</p>`,
            retryable: false,
        });
    } catch (err) {
        console.warn(`[Vendor Forgot Password] Email send failed for ${vendor.email}: ${err.message}`);
        if (process.env.NODE_ENV !== 'production') {
            console.log(`[Vendor Forgot Password] Reset OTP generated for ${vendor.email}`);
        }
    }

    return res.status(200).json(
        new ApiResponse(200, null, 'If the email exists, a reset OTP has been sent.')
    );
});

// POST /api/vendor/auth/verify-reset-otp
export const verifyResetOTP = asyncHandler(async (req, res) => {
    const { email, otp } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const vendor = await Vendor.findOne({ email: normalizedEmail }).select('+resetOtp +resetOtpExpiry +resetOtpVerified');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (!vendor.resetOtp || !vendor.resetOtpExpiry) throw new ApiError(400, 'No reset OTP requested.');
    if (vendor.resetOtpExpiry < new Date()) throw new ApiError(400, 'Reset OTP has expired.');
    if (vendor.resetOtp !== String(otp)) throw new ApiError(400, 'Invalid reset OTP.');

    vendor.resetOtpVerified = true;
    await vendor.save({ validateBeforeSave: false });

    return res.status(200).json(new ApiResponse(200, null, 'Reset OTP verified.'));
});

// POST /api/vendor/auth/reset-password
export const resetPassword = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedEmail = String(email || '').trim().toLowerCase();

    const vendor = await Vendor.findOne({ email: normalizedEmail }).select('+password +resetOtp +resetOtpExpiry +resetOtpVerified');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    if (!vendor.resetOtpVerified) throw new ApiError(400, 'Please verify reset OTP first.');
    if (!vendor.resetOtp || !vendor.resetOtpExpiry) throw new ApiError(400, 'No reset OTP requested.');
    if (vendor.resetOtpExpiry < new Date()) throw new ApiError(400, 'Reset OTP has expired.');

    vendor.password = password;
    vendor.resetOtp = undefined;
    vendor.resetOtpExpiry = undefined;
    vendor.resetOtpVerified = false;
    vendor.refreshTokenHash = undefined;
    vendor.refreshTokenExpiresAt = undefined;
    clearLoginLockout('vendor', normalizedEmail, vendor);
    await vendor.save();

    return res.status(200).json(new ApiResponse(200, null, 'Password reset successful. Please login.'));
});

// POST /api/vendor/auth/login
export const login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const normalizedIdentifier = String(email || '').trim().toLowerCase();

    // Check if account / identifier is locked out
    checkLoginLockout('vendor', normalizedIdentifier);

    const isEmail = String(email).includes('@');
    let vendor = null;
    let isManaged = false;

    if (isEmail) {
        vendor = await Vendor.findOne({ email: normalizedIdentifier }).select('+password +loginAttempts +lockUntil');
    }

    if (!vendor) {
        vendor = await ManagedVendorUser.findOne({ username: normalizedIdentifier }).select('+password +loginAttempts +lockUntil').populate('shopId');
        if (vendor) {
            isManaged = true;
        }
    }

    if (vendor) {
        checkLoginLockout('vendor', normalizedIdentifier, vendor);
    }

    if (!vendor) {
        await handleFailedLogin({
            scope: 'vendor',
            identifier: normalizedIdentifier,
            doc: null,
            defaultMessage: 'Invalid credentials.'
        });
    }

    if (isManaged) {
        if (vendor.status !== 'active') {
            throw new ApiError(403, 'Your account is deactivated. Contact admin.');
        }
        if (!vendor.shopId || vendor.shopId.status !== 'active') {
            throw new ApiError(403, 'Your shop is disabled or does not exist.');
        }
    } else {
        if (!vendor.isVerified) throw new ApiError(403, 'Please verify your email first.');
        if (vendor.status === 'deleted' || vendor.isDeleted) throw new ApiError(403, 'Your vendor account has been closed/deleted.');
        if (vendor.status === 'pending') throw new ApiError(403, 'Your account is pending admin approval.');
        if (vendor.status === 'suspended') throw new ApiError(403, `Your account has been suspended. Reason: ${vendor.suspensionReason || 'Contact support.'}`);
        if (vendor.status === 'rejected') throw new ApiError(403, 'Your vendor application was rejected.');
    }

    const isMatch = await vendor.comparePassword(password);
    if (!isMatch) {
        await handleFailedLogin({
            scope: 'vendor',
            identifier: normalizedIdentifier,
            doc: vendor,
            defaultMessage: 'Invalid credentials.'
        });
    }

    // Login successful — reset failed login attempts
    await handleSuccessfulLogin({
        scope: 'vendor',
        identifier: normalizedIdentifier,
        doc: vendor
    });

    if (vendor.twoFactorEnabled) {
        const tokenPayload = isManaged
            ? { id: vendor._id, role: 'managed_vendor', email: vendor.username, shopId: vendor.shopId._id }
            : { id: vendor._id, role: 'vendor', email: vendor.email };
        const tempToken = signPreAuthToken(tokenPayload);
        await send2FAOtp(vendor, isManaged ? 'managed_vendor' : 'vendor');
        return res.status(200).json(new ApiResponse(200, {
            status: '2FA_PENDING',
            tempToken,
            email: vendor.email || vendor.username
        }, 'Two-factor authentication required.'));
    }

    const tokenPayload = isManaged
        ? { id: vendor._id, role: 'managed_vendor', email: vendor.username, shopId: vendor.shopId._id }
        : { id: vendor._id, role: 'vendor', email: vendor.email };

    const { accessToken, refreshToken } = generateTokens(tokenPayload);
    await persistRefreshSession(vendor, refreshToken);

    const resUser = isManaged
        ? { id: vendor._id, name: vendor.name, username: vendor.username, role: 'managed_vendor', shopId: vendor.shopId._id, storeName: vendor.shopId.name, storeLogo: vendor.shopId.logo, b2bSellingStatus: 'approved', isFlagged: false, unflagAppeal: null }
        : { id: vendor._id, name: vendor.name, storeName: vendor.storeName, email: vendor.email, storeLogo: vendor.storeLogo, role: 'vendor', b2bSellingStatus: vendor.b2bSellingStatus || 'not_applied', isFlagged: Boolean(vendor.isFlagged), flagReason: vendor.flagReason || null, strikeCount: vendor.strikeCount || 0, unflagAppeal: vendor.unflagAppeal || null };

    res.status(200).json(new ApiResponse(200, { accessToken, refreshToken, vendor: resUser }, 'Login successful.'));
});

// POST /api/vendor/auth/refresh
export const refresh = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    const decoded = decodeRefreshTokenOrThrow(refreshToken);
    
    let vendor = null;
    let isManaged = false;

    if (decoded.role === 'managed_vendor') {
        vendor = await ManagedVendorUser.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt status').populate('shopId');
        isManaged = true;
    } else {
        vendor = await Vendor.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt status isVerified suspensionReason');
    }

    if (!vendor) throw new ApiError(401, 'Invalid refresh token.');

    if (isManaged) {
        if (vendor.status !== 'active') throw new ApiError(403, 'Your account is inactive.');
        if (!vendor.shopId || vendor.shopId.status !== 'active') throw new ApiError(403, 'Your shop is disabled.');
    } else {
        if (!vendor.isVerified) throw new ApiError(403, 'Please verify your email first.');
        if (vendor.status === 'pending') throw new ApiError(403, 'Your account is pending admin approval.');
        if (vendor.status === 'suspended') throw new ApiError(403, `Your account has been suspended. Reason: ${vendor.suspensionReason || 'Contact support.'}`);
        if (vendor.status === 'rejected') throw new ApiError(403, 'Your vendor application was rejected.');
    }

    const tokenPayload = isManaged
        ? { id: vendor._id, role: 'managed_vendor', email: vendor.username, shopId: vendor.shopId._id }
        : { id: vendor._id, role: 'vendor', email: vendor.email };

    const tokens = await rotateRefreshSession(
        vendor,
        tokenPayload,
        refreshToken
    );

    return res.status(200).json(new ApiResponse(200, tokens, 'Session refreshed successfully.'));
});

// POST /api/vendor/auth/logout
export const logout = asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;
    if (refreshToken) {
        try {
            const decoded = decodeRefreshTokenOrThrow(refreshToken);
            let vendor = null;
            if (decoded.role === 'managed_vendor') {
                vendor = await ManagedVendorUser.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');
            } else {
                vendor = await Vendor.findById(decoded.id).select('+refreshTokenHash +refreshTokenExpiresAt');
            }
            if (vendor?.refreshTokenHash) {
                await clearRefreshSession(vendor);
            }
        } catch {
            // Keep logout idempotent.
        }
    }

    return res.status(200).json(new ApiResponse(200, null, 'Logged out successfully.'));
});

// GET /api/vendor/auth/profile
export const getProfile = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        const vendor = await ManagedVendorUser.findById(req.user.id).select('-password').populate('shopId');
        if (!vendor) throw new ApiError(404, 'Vendor not found.');
        return res.status(200).json(new ApiResponse(200, vendor, 'Profile fetched.'));
    }
    const vendor = await Vendor.findById(req.user.id).select('-password -otp -otpExpiry');
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    // Payout accounts are managed (and masked) under /vendor/bank-accounts, never returned in full here
    const out = vendor.toObject();
    out.bankAccounts = (out.bankAccounts || []).map((a) => ({ _id: a._id, label: a.label, bankName: a.bankName, isPreferred: a.isPreferred, maskedAccountNumber: maskAccountNumber(a.accountNumber) }));
    res.status(200).json(new ApiResponse(200, out, 'Profile fetched.'));
});

// Checks the profile fields before an OTP is sent, so a bad value never waits for the code.
const validateProfileUpdates = (u) => {
    const text = (v) => String(v ?? '').trim();
    const fail = (msg) => { throw new ApiError(400, msg); };
    if ('name' in u && (text(u.name).length < 2 || text(u.name).length > 50)) fail('Name must be 2 to 50 characters.');
    if ('storeName' in u && (text(u.storeName).length < 2 || text(u.storeName).length > 100)) fail('Store name must be 2 to 100 characters.');
    if ('storeDescription' in u && text(u.storeDescription).length > 500) fail('Store description can be at most 500 characters.');
    if ('phone' in u) {
        const digits = text(u.phone).replace(/[\s-]/g, '').replace(/^\+?91(?=\d{10}$)/, '');
        if (!/^\d{10}$/.test(digits)) fail('Enter a valid 10-digit phone number.');
        u.phone = digits;
    }
    for (const k of ['freeShippingThreshold', 'defaultShippingRate']) {
        if (k in u && !(Number.isFinite(Number(u[k])) && Number(u[k]) >= 0 && u[k] !== '' && u[k] !== null)) fail('Shipping amounts must be 0 or more.');
    }
    for (const k of ['handlingTime', 'processingTime']) {
        if (k in u && !(Number.isInteger(Number(u[k])) && Number(u[k]) >= 0 && Number(u[k]) <= 60 && u[k] !== '' && u[k] !== null)) fail('Handling and processing time must be whole days from 0 to 60.');
    }
    if ('address' in u && u.address && typeof u.address === 'object') {
        const a = u.address;
        const street = text(a.street);
        if (street.length < 10 || street.length > 80 || !/\d/.test(street)) fail('Address line 1 must be 10 to 80 characters and include a shop, house or road number.');
        if (text(a.street2).length > 80) fail('Address line 2 can be at most 80 characters.');
        if (!text(a.city)) fail('Enter the city.');
        if (!text(a.state)) fail('Select the state.');
        if (!/^[1-9]\d{5}$/.test(text(a.zipCode))) fail('Enter a 6-digit PIN code.');
    }
};

// PUT /api/vendor/auth/profile
export const updateProfile = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        throw new ApiError(403, 'Managed vendor accounts are managed by the Administrator and cannot edit profile details directly.');
    }
    let allowed, userModel, userDoc, email;
    allowed = [
        'name',
        'phone',
        'storeName',
        'storeDescription',
        'storeLogo',
        'address',
        'shippingEnabled',
        'freeShippingThreshold',
        'defaultShippingRate',
        'shippingMethods',
        'handlingTime',
        'processingTime',
    ];
    userModel = 'Vendor';
    userDoc = await Vendor.findById(req.user.id);
    if (!userDoc) throw new ApiError(404, 'Vendor not found.');
    email = userDoc.email;

    const updates = Object.fromEntries(Object.entries(req.body).filter(([k]) => allowed.includes(k)));
    if (updates.gstNumber) updates.gstNumber = updates.gstNumber.toUpperCase();
    validateProfileUpdates(updates);

    const pendingUpdateId = await initiateProfileUpdateOTP({
        userId: req.user.id,
        userModel,
        role: req.user.role,
        email,
        pendingData: updates
    });

    res.status(200).json(new ApiResponse(200, { pendingUpdateId }, 'OTP sent to your registered email to verify changes.'));
});

// POST /api/vendor/auth/profile/verify-otp
export const verifyProfileOTP = asyncHandler(async (req, res) => {
    const { pendingUpdateId, otp } = req.body;
    if (!pendingUpdateId || !otp) {
        throw new ApiError(400, 'pendingUpdateId and OTP are required.');
    }

    const pendingData = await verifyProfileUpdateOTP(pendingUpdateId, otp);

    if (req.user.role === 'managed_vendor') {
        const vendor = await ManagedVendorUser.findByIdAndUpdate(req.user.id, pendingData, { new: true, runValidators: true }).select('-password').populate('shopId');
        return res.status(200).json(new ApiResponse(200, vendor, 'Profile updated successfully.'));
    } else {
        const vendor = await Vendor.findByIdAndUpdate(req.user.id, pendingData, { new: true, runValidators: true }).select('-password -otp -otpExpiry');
        return res.status(200).json(new ApiResponse(200, vendor, 'Profile updated successfully.'));
    }
});

// POST /api/vendor/auth/profile/resend-otp
export const resendProfileOTP = asyncHandler(async (req, res) => {
    const { pendingUpdateId } = req.body;
    if (!pendingUpdateId) {
        throw new ApiError(400, 'pendingUpdateId is required.');
    }

    let email;
    if (req.user.role === 'managed_vendor') {
        const userDoc = await ManagedVendorUser.findById(req.user.id);
        if (!userDoc) throw new ApiError(404, 'Vendor not found.');
        email = userDoc.email;
    } else {
        const userDoc = await Vendor.findById(req.user.id);
        if (!userDoc) throw new ApiError(404, 'Vendor not found.');
        email = userDoc.email;
    }

    await resendProfileUpdateOTP(pendingUpdateId, email);

    res.status(200).json(new ApiResponse(200, null, 'OTP resent successfully. Please check your email.'));
});

// PUT /api/vendor/auth/bank-details
export const updateBankDetails = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        throw new ApiError(403, 'Managed vendor accounts cannot update bank details directly. Please contact Administrator.');
    }
    const { accountName, accountNumber, bankName, ifscCode, upiId } = req.body;
    if (!accountName && !accountNumber && !bankName && !ifscCode && !upiId) {
        throw new ApiError(400, 'At least one bank detail field is required.');
    }

    // The vendor may now keep several accounts; this older call edits the preferred one
    await applyLegacyUpdate(req.user.id, { accountName, accountNumber, bankName, ifscCode, upiId });
    const vendor = await Vendor.findById(req.user.id).select('-password -otp -otpExpiry');

    // Vendor Notification Items 70-72: Bank details updated
    if (vendor?.email) {
        sendVendorBankDetailsEmail({
            vendor,
            status: 'updated',
            bankName: vendor.bankDetails?.bankName,
            accountNumberLast4: vendor.bankDetails?.accountNumber ? String(vendor.bankDetails.accountNumber).slice(-4) : '',
        }).catch((err) => console.error('[VendorNotification] Bank details email error:', err.message));
    }

    res.status(200).json(new ApiResponse(200, vendor, 'Bank details updated.'));
});

// POST /api/vendor/auth/change-password/request-otp
export const requestChangePasswordOTP = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        throw new ApiError(403, 'Managed vendor accounts cannot change password directly. Please contact Administrator.');
    }
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword) {
        throw new ApiError(400, 'Current password and new password are required.');
    }
    const passwordProblem = vendorPasswordProblem(newPassword);
    if (passwordProblem) throw new ApiError(400, passwordProblem);

    let user;
    if (req.user.role === 'managed_vendor') {
        user = await ManagedVendorUser.findById(req.user.id).select('+password +changePasswordOtp +changePasswordOtpExpiry +pendingNewPassword');
    } else {
        user = await Vendor.findById(req.user.id).select('+password +changePasswordOtp +changePasswordOtpExpiry +pendingNewPassword');
    }

    if (!user) throw new ApiError(404, 'Vendor user not found.');

    const isMatch = await user.comparePassword(currentPassword);
    if (!isMatch) {
        throw new ApiError(400, 'Current password is incorrect.');
    }

    const otp = String(Math.floor(100000 + Math.random() * 900000));
    user.changePasswordOtp = otp;
    user.changePasswordOtpExpiry = new Date(Date.now() + 10 * 60 * 1000);
    user.pendingNewPassword = newPassword;
    await user.save({ validateBeforeSave: false });

    const recipientEmail = user.email || user.username;
    try {
        await sendEmail({
            to: recipientEmail,
            subject: 'Vendor Password Change Verification Code',
            text: `Your OTP for changing your password is ${otp}. It expires in 10 minutes.`,
            html: `<div style="font-family: Arial, sans-serif; padding: 20px;">
                <h2 style="color: #C07A3D;">Password Change Request</h2>
                <p>Hello <strong>${user.name || 'Vendor'}</strong>,</p>
                <p>Your verification code to confirm your new password is:</p>
                <div style="background: #f4f4f4; padding: 15px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 4px; color: #333;">${otp}</div>
                <p>This code expires in 10 minutes. If you did not request this change, please contact support immediately.</p>
            </div>`,
            retryable: false,
        });
    } catch (err) {
        console.warn(`[Change Password OTP] Email send failed for ${recipientEmail}: ${err.message}`);
        if (process.env.NODE_ENV !== 'production') {
            console.log(`[Change Password OTP] Code generated for ${recipientEmail}: ${otp}`);
        }
    }

    return res.status(200).json(
        new ApiResponse(200, { email: recipientEmail }, `Verification code (OTP) sent to ${recipientEmail}.`)
    );
});

// POST /api/vendor/auth/change-password/verify-otp
export const verifyChangePasswordOTP = asyncHandler(async (req, res) => {
    const { otp } = req.body;
    if (!otp) throw new ApiError(400, 'OTP is required.');

    let user;
    if (req.user.role === 'managed_vendor') {
        user = await ManagedVendorUser.findById(req.user.id).select('+password +changePasswordOtp +changePasswordOtpExpiry +pendingNewPassword');
    } else {
        user = await Vendor.findById(req.user.id).select('+password +changePasswordOtp +changePasswordOtpExpiry +pendingNewPassword');
    }

    if (!user) throw new ApiError(404, 'Vendor user not found.');
    if (!user.changePasswordOtp || !user.changePasswordOtpExpiry) {
        throw new ApiError(400, 'No password change request found or OTP expired.');
    }
    if (user.changePasswordOtpExpiry < new Date()) {
        throw new ApiError(400, 'OTP has expired. Please request a new OTP.');
    }
    if (user.changePasswordOtp !== String(otp).trim()) {
        throw new ApiError(400, 'Invalid OTP code. Please check and try again.');
    }
    if (!user.pendingNewPassword) {
        throw new ApiError(400, 'No pending new password found. Please try again.');
    }

    user.password = user.pendingNewPassword;
    user.changePasswordOtp = undefined;
    user.changePasswordOtpExpiry = undefined;
    user.pendingNewPassword = undefined;
    await user.save();

    return res.status(200).json(new ApiResponse(200, null, 'Password changed successfully.'));
});

// POST /api/vendor/appeal-unflag
export const appealUnflag = asyncHandler(async (req, res) => {
    const { reason } = req.body;
    if (!reason || !reason.trim()) {
        throw new ApiError(400, 'Please provide an explanation / reason for your appeal.');
    }

    const sellerId = req.user._id || req.user.id;
    const vendor = await Vendor.findById(sellerId);
    if (!vendor) {
        throw new ApiError(404, 'Vendor not found.');
    }

    if (!vendor.isFlagged) {
        throw new ApiError(400, 'Your vendor account is not currently flagged.');
    }

    if (vendor.unflagAppeal?.status === 'PENDING') {
        throw new ApiError(400, 'You already have an unflag appeal pending review by Administrator.');
    }

    const now = new Date();
    const appealReason = reason.trim();

    vendor.unflagAppeal = {
        status: 'PENDING',
        reason: appealReason,
        requestedAt: now,
        reviewedAt: null,
        reviewedBy: null,
        adminRemarks: null
    };

    await vendor.save();

    // Create system notification for Super Admin
    const { default: Notification } = await import('../../../models/Notification.model.js');
    await Notification.create({
        recipientType: 'admin',
        type: 'system',
        title: 'Vendor Unflag Appeal Received',
        message: `Vendor "${vendor.storeName || vendor.name}" has requested to unflag their account. Reason: "${appealReason}".`,
        data: {
            vendorId: vendor._id.toString(),
            action: 'unflag_appeal'
        }
    });

    res.status(200).json(
        new ApiResponse(200, vendor, 'Unflag appeal submitted successfully. Administrator has been notified and will review your request.')
    );
});

