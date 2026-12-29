import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import { User } from '../../../models/User.model.js';
import { AccountDeletionRequest } from '../../../models/AccountDeletionRequest.model.js';
import Notification from '../../../models/Notification.model.js';
import Admin from '../../../models/Admin.model.js';
import { sendEmail } from '../../../services/email.service.js';
import { GRACE_DAYS, buyerLockFor, formatDate, getBlockers, scheduledDateFrom } from '../../../services/accountDeletion.service.js';

// GET /api/user/account-deletion-request/status
export const getCustomerDeletionStatus = asyncHandler(async (req, res) => {
    const userId = req.user._id || req.user.id;

    // Find the most recent deletion request for this user
    const latestRequest = await AccountDeletionRequest.findOne({
        requesterId: userId,
        requesterModel: 'User'
    }).sort({ createdAt: -1 });

    const user = await User.findById(userId).select('deletionStatus isDeleted');

    res.status(200).json(
        new ApiResponse(
            200,
            {
                deletionStatus: user?.deletionStatus || 'NONE',
                companyLocked: (await buyerLockFor(userId)) === 'company',
                graceDays: GRACE_DAYS,
                request: latestRequest || null
            },
            'Deletion status retrieved successfully'
        )
    );
});

// POST /api/user/account-deletion-request
export const submitCustomerDeletionRequest = asyncHandler(async (req, res) => {
    const userId = req.user._id || req.user.id;
    const { password, reason, additionalFeedback } = req.body;

    if (!reason || !reason.trim()) {
        throw new ApiError(400, 'Please select or provide a reason for account deletion.');
    }

    if (!password || !password.trim()) {
        throw new ApiError(400, 'Please enter your password to confirm deletion request.');
    }

    // Verify user password
    const user = await User.findById(userId).select('+password');
    if (!user) {
        throw new ApiError(404, 'User not found.');
    }

    const isMatch = await user.comparePassword(password);
    if (!isMatch) {
        throw new ApiError(400, 'Incorrect password. Verification failed.');
    }

    // Check if there's already an active pending request
    const existingPending = await AccountDeletionRequest.findOne({
        requesterId: userId,
        requesterModel: 'User',
        status: 'PENDING'
    });

    if (existingPending) {
        throw new ApiError(400, 'You already have a pending account deletion request.');
    }

    // Retail accounts delete themselves after the restore period; business accounts wait for the Admin.
    const isRetail = user.role === 'customer';
    if (isRetail) {
        const blockers = await getBlockers({ requesterModel: 'User', requesterId: user._id });
        if (blockers.length) {
            throw new ApiError(409, `You cannot delete your account yet. Please clear this first: ${blockers.join('; ')}.`);
        }
    }
    const scheduledFor = isRetail ? scheduledDateFrom() : null;

    const newRequest = await AccountDeletionRequest.create({
        requesterId: user._id,
        requesterModel: 'User',
        role: 'customer',
        requesterInfo: {
            name: user.name,
            email: user.email,
            phone: user.phone || ''
        },
        reason: reason.trim(),
        additionalFeedback: additionalFeedback ? additionalFeedback.trim() : '',
        status: 'PENDING',
        scheduledFor
    });

    user.deletionStatus = 'PENDING';
    if (user.role === 'customer') {
        // The customer is signed out on every device; signing in again shows the request's status.
        user.refreshTokenHash = undefined;
        user.refreshTokenExpiresAt = undefined;
    }
    await user.save();

    // Notify user
    await Notification.create({
        recipientId: user._id,
        recipientType: 'user',
        title: 'Account Deletion Request Submitted',
        message: isRetail
            ? `Your account will be deleted on ${formatDate(scheduledFor)}. You can restore it any time before then.`
            : 'Your account deletion request has been submitted. New purchases are paused while the Company completes its checks.',
        type: 'system',
        data: {
            requestId: String(newRequest._id),
            status: 'PENDING'
        }
    }).catch(() => {});

    // Confirmation email; the decision email is sent when the request is approved or rejected.
    const emailLines = isRetail
        ? [`We received your request to delete your account. It will be deleted on ${formatDate(scheduledFor)}.`,
           `You have been signed out. Changed your mind? Sign in within ${GRACE_DAYS} days and choose "Restore my account". After that date it cannot be restored.`]
        : ['We received your request to delete your business account. The Company will complete its checks and email you the decision.',
           'Until then new purchases are paused. You can still finish existing orders, and you can withdraw the request from your profile.'];
    sendEmail({
        to: user.email,
        subject: 'We received your account deletion request',
        text: `Hello ${user.name},\n\n${emailLines.join('\n\n')}\n\nRegards,\nTeam PLE`,
        html: `<p>Hello <strong>${user.name}</strong>,</p>${emailLines.map((l) => `<p>${l}</p>`).join('')}<p>Regards,<br/><strong>Team PLE</strong></p>`,
    }).catch((err) => console.warn(`[Account Deletion] Confirmation email failed: ${err.message}`));

    // Notify admins
    const admins = await Admin.find({ isActive: true }).select('_id').lean();
    if (admins && admins.length > 0) {
        await Promise.allSettled(
            admins.map((adm) =>
                Notification.create({
                    recipientId: adm._id,
                    recipientType: 'admin',
                    title: 'New Account Deletion Request',
                    message: `Customer ${user.name} (${user.email}) requested account deletion.`,
                    type: 'system',
                    data: {
                        requestId: String(newRequest._id),
                        requesterRole: 'customer',
                        requesterId: String(user._id)
                    }
                })
            )
        ).catch(() => {});
    }

    res.status(201).json(
        new ApiResponse(
            201,
            { request: newRequest },
            isRetail
                ? `Your account will be deleted on ${formatDate(scheduledFor)}. Sign in before then to restore it.`
                : 'Your account deletion request has been sent to the Company for approval.'
        )
    );
});

// POST /api/user/account-deletion-request/cancel
export const cancelCustomerDeletionRequest = asyncHandler(async (req, res) => {
    const userId = req.user._id || req.user.id;

    const pendingRequest = await AccountDeletionRequest.findOne({
        requesterId: userId,
        requesterModel: 'User',
        status: 'PENDING'
    });

    if (!pendingRequest) {
        throw new ApiError(404, 'No pending account deletion request found to cancel.');
    }

    if (pendingRequest.scheduledFor && pendingRequest.scheduledFor <= new Date()) {
        throw new ApiError(410, `The ${GRACE_DAYS}-day restore period is over, so this account can no longer be restored.`);
    }

    const withdrawReason = String(req.body?.reason || '').trim();
    if (pendingRequest.role === 'customer' && req.user.role === 'customer') {
        // Restoring a retail account needs no explanation.
    } else if (!withdrawReason) {
        throw new ApiError(400, 'Please tell us why you are withdrawing the deletion request.');
    } else if (withdrawReason.length > 500) {
        throw new ApiError(400, 'Please keep the reason under 500 characters.');
    }

    // Conditional update: the Admin or the 30-day job may be closing this request at the same moment.
    const cancelled = await AccountDeletionRequest.findOneAndUpdate(
        { _id: pendingRequest._id, status: 'PENDING' },
        { $set: { status: 'CANCELLED', withdrawReason, withdrawnAt: new Date() } },
        { new: true }
    );
    if (!cancelled) {
        throw new ApiError(409, 'This deletion request has already been processed.');
    }

    await User.updateOne({ _id: userId, deletionStatus: 'PENDING' }, { $set: { deletionStatus: 'NONE' } });

    await Notification.create({
        recipientId: userId,
        recipientType: 'user',
        title: 'Account Deletion Request Cancelled',
        message: 'Your account deletion request has been cancelled. Your account remains active.',
        type: 'system'
    }).catch(() => {});

    res.status(200).json(
        new ApiResponse(200, { request: cancelled }, 'Your account deletion request has been cancelled successfully.')
    );
});
