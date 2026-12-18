import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { AccountDeletionRequest } from '../../../models/AccountDeletionRequest.model.js';
import { User } from '../../../models/User.model.js';
import { Vendor } from '../../../models/Vendor.model.js';
import { Product } from '../../../models/Product.model.js';
import { Order } from '../../../models/Order.model.js';
import Notification from '../../../models/Notification.model.js';
import { sendEmail } from '../../../services/email.service.js';
import { eraseAccount, formatDate, getBlockers } from '../../../services/accountDeletion.service.js';

// GET /api/admin/account-deletion-requests
export const getAllDeletionRequests = asyncHandler(async (req, res) => {
    const { role, status, search, page = 1, limit = 20 } = req.query;
    const numericPage = Math.max(parseInt(page, 10) || 1, 1);
    const numericLimit = Math.max(parseInt(limit, 10) || 20, 1);
    const skip = (numericPage - 1) * numericLimit;

    const filter = {};

    if (role && role !== 'all') {
        filter.role = role.toLowerCase();
    }

    if (status && status !== 'all') {
        filter.status = status.toUpperCase();
    }

    if (search && search.trim()) {
        const regex = new RegExp(search.trim(), 'i');
        filter.$or = [
            { 'requesterInfo.name': regex },
            { 'requesterInfo.email': regex },
            { 'requesterInfo.phone': regex },
            { 'requesterInfo.storeName': regex },
            { reason: regex }
        ];
    }

    const [requests, total, pendingCount, approvedCount, rejectedCount, allCount] = await Promise.all([
        AccountDeletionRequest.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(numericLimit)
            .populate('reviewedBy', 'name email')
            .lean(),
        AccountDeletionRequest.countDocuments(filter),
        AccountDeletionRequest.countDocuments({ status: 'PENDING' }),
        AccountDeletionRequest.countDocuments({ status: 'APPROVED' }),
        AccountDeletionRequest.countDocuments({ status: 'REJECTED' }),
        AccountDeletionRequest.countDocuments({})
    ]);

    // Enhance requests with helpful operational metrics (active orders / products)
    const enhancedRequests = await Promise.all(
        requests.map(async (reqItem) => {
            let activeOrdersCount = 0;
            let totalProductsCount = 0;

            try {
                if (reqItem.role === 'customer') {
                    activeOrdersCount = await Order.countDocuments({
                        userId: reqItem.requesterId,
                        status: { $in: ['pending', 'processing', 'shipped', 'out_for_delivery'] }
                    });
                } else if (reqItem.role === 'vendor') {
                    [activeOrdersCount, totalProductsCount] = await Promise.all([
                        Order.countDocuments({
                            'items.vendorId': reqItem.requesterId,
                            status: { $in: ['pending', 'processing', 'shipped', 'out_for_delivery'] }
                        }),
                        Product.countDocuments({ vendorId: reqItem.requesterId })
                    ]);
                }
            } catch (err) {
                // Non-blocking fallback
            }

            // Due-diligence checklist, only for requests that are still open.
            const blockers = reqItem.status === 'PENDING'
                ? await getBlockers(reqItem).catch(() => [])
                : [];

            // A company owner and an employee file under role "customer"; the Admin must see which it is.
            let accountType = reqItem.role === 'vendor' ? 'Vendor / Seller' : 'Customer';
            if (reqItem.requesterModel === 'User') {
                const owner = await User.findById(reqItem.requesterId).select('role').lean().catch(() => null);
                if (owner?.role === 'b2bAdmin') accountType = 'B2B company';
                else if (owner?.role === 'b2bEmployee') accountType = 'B2B employee';
            }

            return {
                ...reqItem,
                accountType,
                blockers,
                metrics: {
                    activeOrdersCount,
                    totalProductsCount
                }
            };
        })
    );

    res.status(200).json(
        new ApiResponse(
            200,
            {
                requests: enhancedRequests,
                counts: {
                    total: allCount, // every request ever made, whatever the filter shows
                    pending: pendingCount,
                    approved: approvedCount,
                    rejected: rejectedCount
                },
                pagination: {
                    total,
                    page: numericPage,
                    limit: numericLimit,
                    totalPages: Math.ceil(total / numericLimit)
                }
            },
            'Deletion requests retrieved successfully'
        )
    );
});

// POST /api/admin/account-deletion-requests/:id/approve
// For business accounts and vendors (and retail requests the 30-day job handed over). If anything is
// still open the Admin is told what, and must send `overrideChecks` to close the account anyway.
export const approveDeletionRequest = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { adminRemarks, overrideChecks } = req.body;
    const adminId = req.user?._id || req.user?.id;

    const existing = await AccountDeletionRequest.findById(id);
    if (!existing) {
        throw new ApiError(404, 'Account deletion request not found.');
    }

    if (existing.status !== 'PENDING') {
        throw new ApiError(400, `Cannot approve request with status "${existing.status}". Only PENDING requests can be approved.`);
    }

    if (existing.scheduledFor) {
        throw new ApiError(400, `This customer account deletes itself on ${formatDate(existing.scheduledFor)}. No approval is needed.`);
    }

    const blockers = await getBlockers(existing);
    if (blockers.length && overrideChecks !== true) {
        throw new ApiError(409, `Due diligence is not complete: ${blockers.join('; ')}.`);
    }

    // Conditional update: the account holder may be withdrawing the request at the same moment.
    const request = await AccountDeletionRequest.findOneAndUpdate(
        { _id: id, status: 'PENDING' },
        { $set: { status: 'APPROVED', adminRemarks: adminRemarks?.trim() || 'Approved by Admin', reviewedBy: adminId, reviewedAt: new Date() } },
        { new: true }
    );
    if (!request) {
        throw new ApiError(409, 'This request was just withdrawn or decided by someone else. Refresh the page.');
    }

    // Read the address before it is erased.
    const { email, name, storeName } = request.requesterInfo || {};
    try {
        await eraseAccount(request);
    } catch (err) {
        await AccountDeletionRequest.updateOne({ _id: id }, { $set: { status: 'PENDING', reviewedBy: null, reviewedAt: null } });
        throw err;
    }

    if (email) {
        sendEmail({
            to: email,
            subject: request.role === 'vendor' ? 'Your PLE Vendor Account Has Been Closed' : 'Your PLE Account Has Been Deleted',
            text: `Hello ${storeName || name || ''},\n\nYour account deletion request has been approved. Your account is now closed and your personal details have been removed. We keep order, invoice and payment records, as the law requires.\n\nRegards,\nTeam PLE`,
        }).catch((mailErr) => console.warn(`[Account Deletion] Email failed: ${mailErr.message}`));
    }

    res.status(200).json(
        new ApiResponse(200, { request }, 'Account deletion request approved and account closed successfully.')
    );
});

// POST /api/admin/account-deletion-requests/:id/reject
export const rejectDeletionRequest = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { adminRemarks } = req.body;
    const adminId = req.user?._id || req.user?.id;

    if (!adminRemarks || !adminRemarks.trim()) {
        throw new ApiError(400, 'Please provide a reason for rejecting the deletion request.');
    }

    const request = await AccountDeletionRequest.findById(id);
    if (!request) {
        throw new ApiError(404, 'Account deletion request not found.');
    }

    if (request.status !== 'PENDING') {
        throw new ApiError(400, `Cannot reject request with status "${request.status}". Only PENDING requests can be rejected.`);
    }

    if (request.scheduledFor) {
        throw new ApiError(400, `This customer account deletes itself on ${formatDate(request.scheduledFor)}. Only the customer can cancel it.`);
    }

    request.status = 'REJECTED';
    request.adminRemarks = adminRemarks.trim();
    request.reviewedBy = adminId;
    request.reviewedAt = new Date();
    await request.save();

    if (request.role === 'customer') {
        const user = await User.findById(request.requesterId);
        if (user) {
            user.deletionStatus = 'REJECTED';
            await user.save();

            await Notification.create({
                recipientId: user._id,
                recipientType: 'user',
                title: 'Account Deletion Request Rejected',
                message: `Your account deletion request was rejected by the Company. Reason: ${adminRemarks.trim()}`,
                type: 'system',
                data: {
                    requestId: String(request._id),
                    status: 'REJECTED',
                    adminRemarks: adminRemarks.trim()
                }
            }).catch(() => {});

            try {
                await sendEmail({
                    to: user.email,
                    subject: 'Update on Your Account Deletion Request',
                    text: `Hello ${user.name},\n\nYour account deletion request could not be processed at this time.\n\nReason: ${adminRemarks.trim()}\n\nYour account remains active. Please contact support if you have questions.\n\nRegards,\nTeam PLE`,
                    html: `<p>Hello <strong>${user.name}</strong>,</p><p>Your account deletion request could not be processed at this time.</p><p><strong>Reason:</strong> ${adminRemarks.trim()}</p><p>Your account remains active. If you have any questions, please reach out to our support team.</p><p>Regards,<br/><strong>Team PLE</strong></p>`
                });
            } catch (mailErr) {
                console.warn(`[Account Deletion] Email to customer failed: ${mailErr.message}`);
            }
        }
    } else if (request.role === 'vendor') {
        const vendor = await Vendor.findById(request.requesterId);
        if (vendor) {
            vendor.deletionStatus = 'REJECTED';
            await vendor.save();

            await Notification.create({
                recipientId: vendor._id,
                recipientType: 'vendor',
                title: 'Vendor Account Deletion Request Rejected',
                message: `Your vendor account deletion request was rejected by Admin. Reason: ${adminRemarks.trim()}`,
                type: 'system',
                data: {
                    requestId: String(request._id),
                    status: 'REJECTED',
                    adminRemarks: adminRemarks.trim()
                }
            }).catch(() => {});

            try {
                await sendEmail({
                    to: vendor.email,
                    subject: 'Update on Your Vendor Account Deletion Request',
                    text: `Hello ${vendor.storeName || vendor.name},\n\nYour vendor account deletion request could not be approved at this time.\n\nReason: ${adminRemarks.trim()}\n\nYour store and seller account remain active. Please contact the seller support team if needed.\n\nRegards,\nTeam PLE`,
                    html: `<p>Hello <strong>${vendor.storeName || vendor.name}</strong>,</p><p>Your vendor account deletion request could not be approved at this time.</p><p><strong>Reason:</strong> ${adminRemarks.trim()}</p><p>Your store and seller account remain active. Please contact our seller support team if you have any questions.</p><p>Regards,<br/><strong>Team PLE</strong></p>`
                });
            } catch (mailErr) {
                console.warn(`[Account Deletion] Email to vendor failed: ${mailErr.message}`);
            }
        }
    }

    res.status(200).json(
        new ApiResponse(200, { request }, 'Account deletion request rejected successfully.')
    );
});
