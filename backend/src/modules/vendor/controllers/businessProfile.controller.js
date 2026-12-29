import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import ManagedVendorUser from '../../../models/ManagedVendorUser.model.js';
import { cleanupLocalFiles } from '../../../services/upload.service.js';
import { createNotification } from '../../../services/notification.service.js';
import { REVIEW_SELECT, submitDocument, vendorDocumentsView } from '../../../services/vendorDocumentReview.service.js';

const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

// GET /api/vendor/business-profile
export const getBusinessProfile = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        const managedUser = await ManagedVendorUser.findById(req.user.id).populate('shopId').lean();
        if (!managedUser) throw new ApiError(404, 'Vendor not found.');
        const profile = {
            businessType: 'Managed Shop',
            gstRegistered: !!(managedUser.gstNumber || managedUser.shopId?.gst),
            businessName: managedUser.shopId?.name || managedUser.companyName || managedUser.name,
            tradeName: managedUser.shopId?.name || '',
            gstNumber: managedUser.gstNumber || managedUser.shopId?.gst || '',
            panNumber: '',
            ownerName: managedUser.name,
            businessAddress: managedUser.address || managedUser.shopId?.address || '',
            city: '',
            state: '',
            pincode: '',
            verificationStatus: 'Approved',
            verifiedAt: managedUser.createdAt,
        };
        return res.status(200).json(new ApiResponse(200, profile, 'Business profile fetched.'));
    }

    const vendor = await Vendor.findById(req.user.id).select(
        'businessType gstRegistered businessName tradeName gstNumber panNumber gstCertificate msmeCertificate ownerName businessAddress city state pincode identityProof verificationStatus verifiedBy verifiedAt verificationRemark registrationProofUrl registrationProofName registrationProofUploadedAt businessLetterUrl businessLetterName businessLetterUploadedAt partnershipAgreementUrl partnershipAgreementName partnershipAgreementUploadedAt documents b2bSellingGstCertificate b2bSellingDeclaration'
    );
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, vendor, 'Business profile fetched.'));
});

// POST /api/vendor/business-profile & PUT /api/vendor/business-profile
export const updateBusinessProfile = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') {
        throw new ApiError(403, 'Managed vendor business profile is managed by Administrator and cannot be updated directly.');
    }
    const {
        businessType,
        gstRegistered,
        businessName,
        tradeName,
        gstNumber,
        panNumber,
        ownerName,
        businessAddress,
        city,
        state,
        pincode
    } = req.body;

    const vendor = await Vendor.findById(req.user.id);
    if (!vendor) throw new ApiError(404, 'Vendor not found.');

    const isGst = gstRegistered === true || gstRegistered === 'true';

    // Validate fields based on GST registration status
    if (isGst) {
        if (!businessName) throw new ApiError(400, 'Business Legal Name is required.');
        if (!gstNumber) throw new ApiError(400, 'GST Number is required.');
        if (!panNumber) throw new ApiError(400, 'PAN Number is required.');
        
        // Validate GST format
        const trimmedGst = String(gstNumber).trim().toUpperCase();
        if (!GST_REGEX.test(trimmedGst)) {
            throw new ApiError(400, 'Invalid GST Number format.');
        }

        // Prevent duplicate GST Number
        const duplicate = await Vendor.findOne({ gstNumber: trimmedGst, _id: { $ne: req.user.id } });
        if (duplicate) throw new ApiError(409, 'GST Number is already registered by another seller.');

        vendor.businessName = String(businessName).trim();
        vendor.tradeName = tradeName ? String(tradeName).trim() : '';
        vendor.gstNumber = trimmedGst;
        vendor.panNumber = String(panNumber).trim().toUpperCase();
    } else {
        if (!businessName) throw new ApiError(400, 'Business Name is required.');
        if (!ownerName) throw new ApiError(400, 'Owner Name is required.');
        
        vendor.businessName = String(businessName).trim();
        vendor.ownerName = String(ownerName).trim();
        vendor.tradeName = undefined;
        vendor.gstNumber = undefined;
        vendor.panNumber = undefined;
        // Uploaded documents are never wiped from here
    }

    // Common fields
    if (businessType) {
        // Home Business, Small Business, MSME and Startup are no longer offered, but a vendor who already has one keeps it
        const allowedTypes = ['Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Public Limited', 'Other'];
        if (!allowedTypes.includes(businessType) && businessType !== vendor.businessType) {
            throw new ApiError(400, 'Invalid Business Type.');
        }
        vendor.businessType = businessType;
    }

    vendor.gstRegistered = isGst;
    vendor.businessAddress = businessAddress ? String(businessAddress).trim() : '';
    vendor.city = city ? String(city).trim() : '';
    vendor.state = state ? String(state).trim() : '';
    vendor.pincode = pincode ? String(pincode).trim() : '';

    // If verification was rejected or unsubmitted, submission moves status back to Pending
    if (vendor.verificationStatus === 'Rejected' || !vendor.verificationStatus) {
        vendor.verificationStatus = 'Pending';
    }

    await vendor.save();

    res.status(200).json(new ApiResponse(200, vendor, 'Business profile updated successfully.'));
});

// Adds a registration document: only into an empty slot, or one that PLE sent back for a new upload
const DOCUMENT_RESPONSE = 'verificationStatus gstCertificate msmeCertificate identityProof registrationProofUrl registrationProofName partnershipAgreementUrl partnershipAgreementName businessLetterUrl businessLetterName';

const handleDocumentUpload = async (req, res, key, message) => {
    try {
        if (req.user.role === 'managed_vendor') {
            throw new ApiError(403, 'Managed vendor accounts cannot upload business verification documents directly. Please contact Administrator.');
        }
        if (!req.file?.path) throw new ApiError(400, 'Document file is required.');

        const vendor = await Vendor.findById(req.user.id).select(REVIEW_SELECT).lean();
        if (!vendor) throw new ApiError(404, 'Vendor not found.');

        const slot = await submitDocument(vendor, key, req.file);

        // A rejected profile goes back to review once a document arrives
        await Vendor.updateOne({ _id: vendor._id, verificationStatus: 'Rejected' }, { $set: { verificationStatus: 'Pending' } });

        createNotification({
            recipientType: 'admin',
            title: 'Vendor uploaded a document',
            message: `${vendor.storeName || vendor.name} uploaded "${slot.label}". It is waiting for review.`,
            type: 'system',
            data: { vendorId: String(vendor._id), document: key },
        }).catch(() => null);

        const fresh = await Vendor.findById(vendor._id).select(DOCUMENT_RESPONSE).lean();
        res.status(200).json(new ApiResponse(200, fresh, message));
    } finally {
        await cleanupLocalFiles([req.file?.path]);
    }
};

// POST /api/vendor/business-profile/upload-gst
export const uploadGSTCertificate = asyncHandler((req, res) => handleDocumentUpload(req, res, 'gstCertificate', 'GST Certificate uploaded successfully.'));

// POST /api/vendor/business-profile/upload-msme
export const uploadMSMECertificate = asyncHandler((req, res) => handleDocumentUpload(req, res, 'msmeCertificate', 'MSME Certificate uploaded successfully.'));

// POST /api/vendor/business-profile/upload-identity
export const uploadIdentityProof = asyncHandler((req, res) => handleDocumentUpload(req, res, 'identityProof', 'Identity Proof uploaded successfully.'));

// POST /api/vendor/business-profile/upload-registration
export const uploadRegistrationProof = asyncHandler((req, res) => handleDocumentUpload(req, res, 'registrationProof', 'Registration Proof uploaded successfully.'));

// POST /api/vendor/business-profile/upload-partnership
export const uploadPartnershipAgreement = asyncHandler((req, res) => handleDocumentUpload(req, res, 'partnershipAgreement', 'Partnership Agreement uploaded successfully.'));

// POST /api/vendor/business-profile/upload-business-letter
export const uploadBusinessLetter = asyncHandler((req, res) => handleDocumentUpload(req, res, 'businessLetter', 'Business Letter uploaded successfully.'));

// GET /api/vendor/registration-documents: everything submitted at registration, view only
export const getRegistrationDocuments = asyncHandler(async (req, res) => {
    if (req.user.role === 'managed_vendor') return res.status(200).json(new ApiResponse(200, [], 'Registration documents fetched.'));
    const vendor = await Vendor.findById(req.user.id).select(REVIEW_SELECT).lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    res.status(200).json(new ApiResponse(200, await vendorDocumentsView(vendor), 'Registration documents fetched.'));
});

// POST /api/vendor/registration-documents/:key (multipart: file): fills an empty slot or one PLE sent back
export const uploadRegistrationDocument = asyncHandler(async (req, res) => {
    try {
        if (req.user.role === 'managed_vendor') throw new ApiError(403, 'Managed vendor accounts cannot upload business verification documents directly. Please contact Administrator.');
        if (!req.file?.path) throw new ApiError(400, 'Document file is required.');
        const vendor = await Vendor.findById(req.user.id).select(REVIEW_SELECT).lean();
        if (!vendor) throw new ApiError(404, 'Vendor not found.');
        const key = String(req.params.key);
        // An Aadhaar card comes with the last four digits of the number (the full number is never stored)
        const aadhaar = key.match(/^rep(\d)_aadhaar$/);
        const extra = {};
        if (aadhaar) {
            const last4 = String(req.body?.aadhaarLast4 || '').trim();
            if (!/^\d{4}$/.test(last4)) throw new ApiError(400, 'Enter the last 4 digits of the Aadhaar number.');
            extra[`kyc.representatives.${aadhaar[1]}.aadhaarLast4`] = last4;
        }
        const slot = await submitDocument(vendor, key, req.file, extra);
        await Vendor.updateOne({ _id: vendor._id, verificationStatus: 'Rejected' }, { $set: { verificationStatus: 'Pending' } });
        createNotification({
            recipientType: 'admin',
            title: 'Vendor uploaded a document',
            message: `${vendor.storeName || vendor.name} uploaded "${slot.label}". It is waiting for review.`,
            type: 'system',
            data: { vendorId: String(vendor._id), document: slot.key },
        }).catch(() => null);
        const fresh = await Vendor.findById(vendor._id).select(REVIEW_SELECT).lean();
        res.status(200).json(new ApiResponse(200, await vendorDocumentsView(fresh), 'Document uploaded. We will review it.'));
    } finally {
        await cleanupLocalFiles([req.file?.path]);
    }
});
