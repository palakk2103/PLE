import crypto from 'crypto';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import Admin from '../../../models/Admin.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { cleanupLocalFile } from '../../../services/upload.service.js';
import { kycLinkFor } from '../../../services/kycFiles.service.js';
import { assertCurrentAgreement, getActiveAgreement } from '../../../services/vendorAgreement.service.js';
import { checkLoginLockout, handleFailedLogin, handleSuccessfulLogin } from '../../../services/loginAttempt.service.js';
import { sendVendorPhoneCode, verifyVendorPhoneCode } from '../../../services/vendorPhoneVerification.service.js';
import { AGREEMENT_KEY, applicantView, replaceDocument, REVIEW_SELECT } from '../../../services/vendorDocumentReview.service.js';

const viewFor = (req, vendor) => applicantView(vendor, (ref) => kycLinkFor(req, ref));

const notifyAdmins = (vendor, title, message, key) => {
    Admin.find({ isActive: true }).select('_id').then((admins) => Promise.all(admins.map((admin) =>
        createNotification({
            recipientId: admin._id,
            recipientType: 'admin',
            title,
            message,
            type: 'system',
            data: { vendorId: String(vendor._id), document: key },
        }).catch(() => {})
    ))).catch(() => {});
};

const agreementDetails = (agreement, rest) => ({
    agreementId: String(agreement._id),
    version: agreement.version,
    sha256: agreement.sha256,
    agreementFileRef: agreement.fileRef,
    signedAt: new Date(),
    ...rest,
});

const loadApplicant = async (req) => {
    const vendor = await Vendor.findById(req.applicantId).select(REVIEW_SELECT).lean();
    if (!vendor || vendor.isDeleted) throw new ApiError(404, 'Application not found.');
    return vendor;
};

/**
 * A vendor whose application is not approved yet cannot sign in. Email + password opens only this:
 * the review of their own documents, and a short-lived token that can replace the ones sent back.
 * The token is not a session and is not accepted anywhere else.
 */

const TOKEN_SECONDS = 30 * 60;
const sign = (payload) =>
    crypto.createHmac('sha256', `vendor-application|${process.env.JWT_SECRET}`).update(payload).digest('base64url');

const issueToken = (vendorId) => {
    const payload = Buffer.from(JSON.stringify({
        id: String(vendorId),
        exp: Math.floor(Date.now() / 1000) + TOKEN_SECONDS,
    })).toString('base64url');
    return `${payload}.${sign(payload)}`;
};

const readToken = (token) => {
    const [payload, provided] = String(token || '').split('.');
    if (!payload || !provided) return null;
    const expected = sign(payload);
    if (provided.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        return data.exp > Date.now() / 1000 ? data : null;
    } catch {
        return null;
    }
};

// POST /api/vendor/auth/application/status   { email, password }
export const getStatus = asyncHandler(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) throw new ApiError(400, 'Enter your email and password.');

    checkLoginLockout('vendor', email);
    const vendor = await Vendor.findOne({ email }).select(`+password +loginAttempts +lockUntil ${REVIEW_SELECT}`);
    if (vendor) checkLoginLockout('vendor', email, vendor);
    if (!vendor || !(await vendor.comparePassword(password))) {
        await handleFailedLogin({ scope: 'vendor', identifier: email, doc: vendor, defaultMessage: 'Invalid credentials.' });
    }
    await handleSuccessfulLogin({ scope: 'vendor', identifier: email, doc: vendor });

    if (vendor.isDeleted || !['pending', 'rejected', 'approved'].includes(vendor.status)) {
        throw new ApiError(403, 'There is no open application for this account. Please contact support.');
    }

    const view = await viewFor(req, vendor.toObject());
    res.status(200).json(new ApiResponse(200, {
        ...view,
        rejectionAppeal: vendor.rejectionAppeal || { status: 'NONE' },
        kycDocumentsDeletedAt: vendor.kycDocumentsDeletedAt || null,
        token: ['pending', 'rejected'].includes(vendor.status) ? issueToken(vendor._id) : null,
    }, 'Application status fetched.'));
});

/** Runs before the upload is read, so nobody without a valid token can put a file on disk. */
export const requireApplicant = (req, res, next) => {
    const data = readToken(req.get('x-application-token'));
    if (!data) return next(new ApiError(401, 'Your session has expired. Enter your email and password again.'));
    req.applicantId = data.id;
    return next();
};

// POST /api/vendor/auth/application/upload   multipart: document=<key>, file=<file>
export const uploadReplacement = asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Choose the file to upload.');
    try {
        const vendor = await loadApplicant(req);
        const key = String(req.body.document || '');
        let details = {};
        if (key === AGREEMENT_KEY) {
            const agreement = await getActiveAgreement();
            assertCurrentAgreement(agreement, req.body.agreementId);
            details = agreementDetails(agreement, { method: 'upload', signer: null, ip: req.ip });
        }

        const slot = await replaceDocument(vendor, key, req.file, details);
        notifyAdmins(vendor, 'Vendor uploaded a new document',
            `${vendor.storeName || vendor.name} uploaded "${slot.label}". It is waiting for review.`, slot.key);

        const fresh = await Vendor.findById(req.applicantId).select(REVIEW_SELECT).lean();
        res.status(200).json(new ApiResponse(200, await viewFor(req, fresh), 'Document uploaded. We will review it.'));
    } finally {
        await cleanupLocalFile(req.file.path);
    }
});

// POST /api/vendor/auth/application/phone/code   { phone? }
export const requestPhoneCode = asyncHandler(async (req, res) => {
    const phone = await sendVendorPhoneCode(req.applicantId, req.body?.phone);
    res.status(200).json(new ApiResponse(200, { phone }, 'We have sent you a 6-digit code by SMS.'));
});

// POST /api/vendor/auth/application/phone/verify   { otp }
export const verifyPhoneCode = asyncHandler(async (req, res) => {
    await verifyVendorPhoneCode(req.applicantId, req.body?.otp);
    res.status(200).json(new ApiResponse(200, await viewFor(req, await loadApplicant(req)), 'Mobile number verified.'));
});

// POST /api/vendor/auth/application/appeal   { reason }
export const submitRejectionAppeal = asyncHandler(async (req, res) => {
    const reason = String(req.body?.reason || '').trim();
    if (!reason) throw new ApiError(400, 'Please provide a reason for your appeal.');

    const vendor = await Vendor.findById(req.applicantId);
    if (!vendor || vendor.isDeleted) throw new ApiError(404, 'Application not found.');
    if (vendor.status !== 'rejected') {
        throw new ApiError(400, 'Appeals can only be submitted for rejected applications.');
    }
    if (vendor.kycDocumentsDeletedAt) {
        throw new ApiError(400, 'Documents for this rejected application have already been deleted after the retention period.');
    }
    if (vendor.rejectionAppeal?.status === 'PENDING') {
        throw new ApiError(400, 'An appeal is already pending review.');
    }

    vendor.rejectionAppeal = {
        status: 'PENDING',
        reason,
        requestedAt: new Date(),
        reviewedAt: null,
        reviewedBy: null,
        adminRemarks: null,
    };
    await vendor.save();

    notifyAdmins(
        vendor,
        'Rejected Vendor Submitted Appeal',
        `${vendor.storeName || vendor.name} submitted an appeal to unreject their application: ${reason}`,
        'rejectionAppeal'
    );

    const view = await viewFor(req, vendor.toObject());
    res.status(200).json(
        new ApiResponse(
            200,
            {
                ...view,
                rejectionAppeal: vendor.rejectionAppeal,
                kycDocumentsDeletedAt: vendor.kycDocumentsDeletedAt || null,
            },
            'Appeal submitted successfully. Our team will review it shortly.'
        )
    );
});
