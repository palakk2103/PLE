import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import {
    countDue,
    getRetentionPolicy,
    parseDays,
    saveRetentionPolicy,
} from '../../../services/vendorKycRetention.service.js';

// GET /api/admin/vendor-kyc-retention?days=   `dueNow` is counted for `days` if given, else for the saved period
export const get = asyncHandler(async (req, res) => {
    const policy = await getRetentionPolicy();
    const days = req.query.days === undefined ? policy.days : parseDays(req.query.days);
    res.status(200).json(new ApiResponse(200, { ...policy, dueNow: await countDue(days) }, 'Retention policy fetched.'));
});

// PUT /api/admin/vendor-kyc-retention   { enabled, days }
export const update = asyncHandler(async (req, res) => {
    const policy = await saveRetentionPolicy(req.body || {});
    res.status(200).json(new ApiResponse(200, { ...policy, dueNow: await countDue(policy.days) }, 'Retention policy saved.'));
});
