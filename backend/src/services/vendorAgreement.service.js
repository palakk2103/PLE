import crypto from 'crypto';
import fs from 'fs';
import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import VendorAgreement from '../models/VendorAgreement.model.js';
import { uploadKycFile } from './kycFiles.service.js';
import { cleanupLocalFile } from './upload.service.js';

/**
 * The PLE Vendor Agreement: the Admin publishes it as a PDF; an applicant downloads it, signs it and uploads
 * the signed copy, and the Admin verifies it. While no version is published, nobody is asked to sign and
 * approval does not wait for it.
 */

export const getActiveAgreement = () => VendorAgreement.findOne({ active: true }).sort({ version: -1 }).lean();

const sha256File = (filePath) => crypto.createHash('sha256').update(fs.readFileSync(filePath)).digest('hex');

/** Publishes an uploaded PDF as the next version. The temp file is always removed. */
export const publishAgreement = async (file, title, adminId) => {
    try {
        const name = String(title || '').trim();
        if (!name) throw new ApiError(400, 'Enter a title for the agreement.');
        if (name.length > 200) throw new ApiError(400, 'The title can be at most 200 characters.');
        if (!file) throw new ApiError(400, 'Choose the agreement PDF.');
        if (fs.readFileSync(file.path).subarray(0, 1024).indexOf('%PDF-') === -1) throw new ApiError(400, 'This file is not a PDF.');

        const sha256 = sha256File(file.path);
        const last = await VendorAgreement.findOne().sort({ version: -1 }).select('version').lean();
        const version = (last?.version || 0) + 1;
        const uploaded = await uploadKycFile(file.path, '_agreement', `v${version}`);

        let created;
        try {
            created = await VendorAgreement.create({ version, title: name, fileRef: uploaded.url, fileName: file.originalname, sha256, publishedBy: adminId });
        } catch (err) {
            if (err?.code === 11000) throw new ApiError(409, 'Another version was published at the same moment. Refresh and try again.');
            throw err;
        }
        await VendorAgreement.updateMany({ _id: { $ne: created._id }, active: true }, { $set: { active: false } });
        created.active = true;
        await created.save();
        await askApplicantsToSignAgain(created);
        return created;
    } finally {
        await cleanupLocalFile(file?.path);
    }
};

/**
 * Applicants still waiting for approval who signed an older version are asked to sign the new one:
 * their agreement is sent back, so the page shows "sign again" and approval waits for the new signature.
 */
const askApplicantsToSignAgain = (agreement) => Vendor.updateMany(
    { status: 'pending', 'vendorAgreement.file.url': { $exists: true, $nin: [null, ''] }, 'vendorAgreement.version': { $ne: agreement.version } },
    { $set: {
        'kycReview.docs.vendorAgreement.status': 'resubmission_required',
        'kycReview.docs.vendorAgreement.reason': `A new version (version ${agreement.version}) of the Vendor Agreement was published. Please read it and sign it again.`,
        'kycReview.docs.vendorAgreement.reviewedAt': new Date(),
    } },
);

/** The version the applicant says they read must still be the one on offer. */
export const assertCurrentAgreement = (agreement, agreementId) => {
    if (!agreement) throw new ApiError(400, 'There is no Vendor Agreement to sign at the moment.');
    if (String(agreement._id) !== String(agreementId || '')) {
        throw new ApiError(409, 'The Vendor Agreement has been updated. Refresh the page and read the new version before signing.');
    }
};
