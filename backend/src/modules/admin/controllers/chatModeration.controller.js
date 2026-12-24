import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import ChatViolation from '../../../models/ChatViolation.model.js';
import ChatReport from '../../../models/ChatReport.model.js';
import User from '../../../models/User.model.js';
import Vendor from '../../../models/Vendor.model.js';
import Settings from '../../../models/Settings.model.js';
import { decryptMessage } from '../../../utils/chatEncryption.util.js';
import { getDisplayChatCode } from '../../../utils/generateChatCode.js';
import {
    MODERATION_ROUTING_SETTINGS_KEY,
    DEFAULT_ROUTING_CATEGORIES,
    getModerationEmailRouting,
} from '../../../services/chatModerationAlert.service.js';


const VALID_ACTIONS = ['WARN', 'MUTE', 'DISMISS', 'RESOLVE'];

/**
 * GET /api/admin/chat-moderation/violations
 * Returns paginated list of chat violations for admin review.
 */
export const getChatViolations = asyncHandler(async (req, res) => {
    const page     = Math.max(1, parseInt(req.query.page  || '1', 10));
    const limit    = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const skip     = (page - 1) * limit;

    // Optional filters
    const filter = {};
    if (req.query.category)   filter.category   = req.query.category;
    if (req.query.action)     filter.action      = req.query.action;
    if (req.query.senderType) filter.senderType  = req.query.senderType;
    if (req.query.direction)  filter.direction   = req.query.direction;
    if (req.query.vendorId)   filter.vendorId    = req.query.vendorId;
    if (req.query.status)     filter.status      = req.query.status;

    // Date range filter
    if (req.query.from || req.query.to) {
        filter.createdAt = {};
        if (req.query.from) filter.createdAt.$gte = new Date(req.query.from);
        if (req.query.to)   filter.createdAt.$lte = new Date(req.query.to);
    }

    const [violations, total] = await Promise.all([
        ChatViolation.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .populate('vendorId', 'storeName name')
            .populate('threadId', 'chatCode customerName productName')
            .populate('reviewedBy', 'name email')
            .lean(),
        ChatViolation.countDocuments(filter),
    ]);

    violations.forEach((v) => {
        if (v.threadId) {
            v.chatCode = getDisplayChatCode(v.threadId);
        }
    });

    res.status(200).json(new ApiResponse(200, {
        violations,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }, 'Chat violations fetched.'));
});

/**
 * POST /api/admin/chat-moderation/violations/:id/action
 * Admin resolves, warns, mutes sender, or dismisses violation.
 */
export const takeViolationAction = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const action = String(req.body.action || req.body.actionType || '').toUpperCase();
    const muteDurationHours = req.body.muteDurationHours ?? req.body.durationHours;
    const notes = req.body.notes ?? req.body.resolutionNotes;
    if (!VALID_ACTIONS.includes(action)) throw new ApiError(400, `Action must be one of: ${VALID_ACTIONS.join(', ')}.`);

    const violation = await ChatViolation.findById(id);
    if (!violation) throw new ApiError(404, 'Violation record not found.');

    if (action === 'MUTE') {
        const hours = Number(muteDurationHours) || 24;
        const muteUntil = new Date(Date.now() + hours * 3600 * 1000);

        if (violation.senderType === 'vendor') {
            await Vendor.findByIdAndUpdate(violation.senderId, {
                chatMutedUntil: muteUntil,
                chatRestrictionReason: notes || 'Chat communication violation',
            });
        } else {
            await User.findByIdAndUpdate(violation.senderId, {
                chatMutedUntil: muteUntil,
                chatRestrictionReason: notes || 'Chat communication violation',
            });
        }
        violation.actionTaken = 'MUTED';
        violation.status = 'RESOLVED';
    } else if (action === 'WARN') {
        violation.actionTaken = 'WARNED';
        violation.status = 'RESOLVED';
    } else if (action === 'DISMISS') {
        violation.actionTaken = 'DISMISSED';
        violation.status = 'DISMISSED';
    } else {
        violation.actionTaken = 'RESOLVED';
        violation.status = 'RESOLVED';
    }

    violation.adminNotes = notes || '';
    violation.reviewedBy = req.user.id;
    violation.reviewedAt = new Date();
    await violation.save();

    res.status(200).json(new ApiResponse(200, violation, 'Action recorded successfully.'));
});

/**
 * GET /api/admin/chat-moderation/reports
 * Returns paginated user-submitted abuse reports.
 */
export const getChatReports = asyncHandler(async (req, res) => {
    const page  = Math.max(1, parseInt(req.query.page || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
    const skip  = (page - 1) * limit;

    const filter = {};
    if (req.query.status) filter.status = req.query.status;
    if (req.query.reason) filter.reason = req.query.reason;

    const [reports, total] = await Promise.all([
        ChatReport.find(filter)
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .populate({
                path: 'threadId',
                select: 'chatCode customerName vendorId productName',
                populate: { path: 'vendorId', select: 'storeName name' },
            })
            .populate('reviewedBy', 'name email')
            .lean(),
        ChatReport.countDocuments(filter),
    ]);

    reports.forEach((r) => {
        if (r.messageSnippet) {
            r.messageSnippet = decryptMessage(r.messageSnippet);
        }
        if (r.threadId) {
            r.chatCode = getDisplayChatCode(r.threadId);
            r.storeName = r.threadId?.vendorId?.storeName || r.threadId?.vendorId?.name || '';
        }
    });

    res.status(200).json(new ApiResponse(200, {
        reports,
        pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    }, 'Chat reports fetched.'));

});

/**
 * POST /api/admin/chat-moderation/reports/:id/action
 * Admin resolves or dismisses a user-submitted chat report.
 */
export const takeReportAction = asyncHandler(async (req, res) => {
    const { id } = req.params;
    // The dashboard sends { status: 'ACTION_TAKEN' | 'DISMISSED', resolutionNotes }; API clients may send { action }.
    const statusToAction = { ACTION_TAKEN: 'WARN', DISMISSED: 'DISMISS', RESOLVED: 'RESOLVE' };
    const action = String(req.body.action || statusToAction[String(req.body.status || '').toUpperCase()] || '').toUpperCase();
    const muteDurationHours = req.body.muteDurationHours ?? req.body.durationHours;
    const notes = req.body.notes ?? req.body.resolutionNotes;
    if (!VALID_ACTIONS.includes(action)) throw new ApiError(400, `Action must be one of: ${VALID_ACTIONS.join(', ')}.`);

    const report = await ChatReport.findById(id);
    if (!report) throw new ApiError(404, 'Report not found.');

    if (action === 'MUTE') {
        const hours = Number(muteDurationHours) || 24;
        const muteUntil = new Date(Date.now() + hours * 3600 * 1000);

        if (report.reportedUserType === 'vendor') {
            await Vendor.findByIdAndUpdate(report.reportedUserId, {
                chatMutedUntil: muteUntil,
                chatRestrictionReason: notes || 'Chat abuse report confirmed',
            });
        } else {
            await User.findByIdAndUpdate(report.reportedUserId, {
                chatMutedUntil: muteUntil,
                chatRestrictionReason: notes || 'Chat abuse report confirmed',
            });
        }
        report.actionTaken = 'MUTED';
        report.status = 'RESOLVED';
    } else if (action === 'WARN') {
        report.actionTaken = 'WARNED';
        report.status = 'RESOLVED';
    } else if (action === 'DISMISS') {
        report.actionTaken = 'DISMISSED';
        report.status = 'DISMISSED';
    } else {
        report.actionTaken = 'RESOLVED';
        report.status = 'RESOLVED';
    }

    report.adminNotes = notes || '';
    report.reviewedBy = req.user.id;
    report.reviewedAt = new Date();
    await report.save();

    res.status(200).json(new ApiResponse(200, report, 'Report updated successfully.'));
});

/**
 * GET /api/admin/chat-moderation/stats
 * Returns aggregated violation stats for the admin dashboard.
 */
export const getChatViolationStats = asyncHandler(async (req, res) => {
    const [categoryBreakdown, actionBreakdown, recentCount, openReportsCount] = await Promise.all([
        ChatViolation.aggregate([
            { $group: { _id: '$category', count: { $sum: 1 } } },
            { $sort: { count: -1 } },
        ]),
        ChatViolation.aggregate([
            { $group: { _id: '$action', count: { $sum: 1 } } },
        ]),
        ChatViolation.countDocuments({
            createdAt: { $gte: new Date(Date.now() - 24 * 60 * 60 * 1000) },
        }),
        ChatReport.countDocuments({ status: 'OPEN' }),
    ]);

    const totalViolations = await ChatViolation.countDocuments();

    res.status(200).json(new ApiResponse(200, {
        totalViolations,
        last24Hours: recentCount,
        openReports: openReportsCount,
        byCategory: categoryBreakdown,
        byAction: actionBreakdown,
    }, 'Chat moderation stats fetched.'));
});

/**
 * GET /api/admin/chat-moderation/routing
 * Returns category-wise communication routing emails for moderation & reports.
 */
export const getModerationRouting = asyncHandler(async (req, res) => {
    const routing = await getModerationEmailRouting();
    res.status(200).json(new ApiResponse(200, {
        ...routing,
        categories: DEFAULT_ROUTING_CATEGORIES,
    }, 'Moderation email routing fetched.'));
});

/**
 * PUT /api/admin/chat-moderation/routing
 * Updates category-wise communication routing emails.
 */
export const updateModerationRouting = asyncHandler(async (req, res) => {
    const { defaultEmails = [], categoryEmails = {} } = req.body || {};

    const cleanList = (arr) =>
        (Array.isArray(arr) ? arr : String(arr || '').split(','))
            .map((e) => String(e).trim().toLowerCase())
            .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e));

    const cleanedCategoryEmails = {};
    if (categoryEmails && typeof categoryEmails === 'object') {
        for (const [k, v] of Object.entries(categoryEmails)) {
            const list = cleanList(v);
            if (list.length > 0) {
                cleanedCategoryEmails[String(k).toUpperCase()] = [...new Set(list)];
            }
        }
    }

    const value = {
        defaultEmails: [...new Set(cleanList(defaultEmails))],
        categoryEmails: cleanedCategoryEmails,
        updatedBy: req.user?.id || null,
        updatedAt: new Date(),
    };

    await Settings.findOneAndUpdate(
        { key: MODERATION_ROUTING_SETTINGS_KEY },
        { key: MODERATION_ROUTING_SETTINGS_KEY, value },
        { upsert: true, new: true }
    );

    res.status(200).json(new ApiResponse(200, value, 'Moderation email routing updated.'));
});
