import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import Vendor from '../../../models/Vendor.model.js';
import { createNotification } from '../../../services/notification.service.js';
import { sendVendorDocumentActionEmail } from '../../../services/vendorNotification.service.js';
import {
    adminReviewView,
    decideDocument,
    NEEDS_UPLOAD,
    REVIEW_SELECT,
} from '../../../services/vendorDocumentReview.service.js';
import { logVendorAudit } from '../../../services/vendorAudit.service.js';

const load = async (id) => {
    const vendor = await Vendor.findById(id).select(REVIEW_SELECT).lean();
    if (!vendor) throw new ApiError(404, 'Vendor not found.');
    return vendor;
};

// GET /api/admin/vendors/:id/kyc-review
export const getReview = asyncHandler(async (req, res) => {
    const vendor = await load(req.params.id);
    res.status(200).json(new ApiResponse(200, await adminReviewView(vendor), 'Document review fetched.'));
});

// PATCH /api/admin/vendors/:id/kyc-review/:key   { status, reason?, version }
export const decide = asyncHandler(async (req, res) => {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw new ApiError(400, 'Invalid vendor id.');
    const vendor = await load(req.params.id);
    const doc = await decideDocument(vendor, req.params.key, req.body || {}, req.user.id);

    if (vendor.status === 'pending') {
        const nextAppStatus = NEEDS_UPLOAD.includes(doc.status) ? 'Resubmission Required' : 'Under Review';
        await Vendor.updateOne({ _id: vendor._id, status: 'pending' }, { $set: { applicationStatus: nextAppStatus } });
    }
    logVendorAudit({
        action: 'VENDOR_KYC_DOCUMENT_DECIDED',
        vendorId: vendor._id,
        actorUserId: req.user?._id || req.user?.id,
        actorName: req.user?.name,
        actorRole: req.user?.role,
        actorUserType: 'admin',
        description: `Document "${doc.label}" marked as ${doc.status}`,
        metadata: { documentKey: doc.key, status: doc.status, reason: doc.reason || '' },
        req,
    });

    const view = await adminReviewView(await load(req.params.id));

    // Only an open application can act on a re-upload request
    if (NEEDS_UPLOAD.includes(doc.status) && vendor.status === 'pending') {
        createNotification({
            recipientId: vendor._id,
            recipientType: 'vendor',
            title: 'Document needs to be uploaded again',
            message: `${doc.label}: ${doc.reason}`,
            type: 'system',
            data: { document: doc.key, status: doc.status },
        }).catch(() => {});
        sendVendorDocumentActionEmail({
            vendor,
            documentName: doc.label,
            status: doc.status,
            reason: doc.reason,
            referenceNumber: view.referenceNumber,
        }).catch((err) => console.warn(`Vendor document action email failed: ${err.message}`));
    }

    res.status(200).json(new ApiResponse(200, view, 'Document status saved.'));
});
