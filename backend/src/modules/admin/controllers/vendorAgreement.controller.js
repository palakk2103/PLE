import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import VendorAgreement from '../../../models/VendorAgreement.model.js';
import { publishAgreement } from '../../../services/vendorAgreement.service.js';

// `file` is a stored reference; the admin router turns it into a short-lived link on the way out
const listView = async () => (await VendorAgreement.find().sort({ version: -1 }).lean()).map((a) => ({
    id: String(a._id),
    version: a.version,
    title: a.title,
    fileName: a.fileName,
    file: a.fileRef,
    active: a.active,
    publishedAt: a.createdAt,
}));

// GET /api/admin/vendor-agreement
export const list = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await listView(), 'Vendor agreement versions fetched.'));
});

// POST /api/admin/vendor-agreement   multipart: title, file (PDF)
export const publish = asyncHandler(async (req, res) => {
    await publishAgreement(req.file, req.body?.title, req.user.id);
    res.status(201).json(new ApiResponse(201, await listView(), 'Vendor Agreement published.'));
});

// DELETE /api/admin/vendor-agreement/active   stop asking applicants to sign
export const unpublish = asyncHandler(async (req, res) => {
    await VendorAgreement.updateMany({ active: true }, { $set: { active: false } });
    res.status(200).json(new ApiResponse(200, await listView(), 'Vendors are no longer asked to sign the agreement.'));
});
