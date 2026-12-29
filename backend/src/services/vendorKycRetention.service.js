import ApiError from '../utils/ApiError.js';
import Settings from '../models/Settings.model.js';
import Vendor from '../models/Vendor.model.js';
import { ownedKycFile } from './kycFiles.service.js';
import { deleteFromCloudinary } from './upload.service.js';

/**
 * How long the KYC files of a rejected vendor application are kept (KYC specification:
 * "define retention periods"). Off until a Super Admin switches it on.
 *
 * Only applications with `applicationRejectedAt` are ever touched. That date is set when a PENDING
 * application is rejected, and cleared if the vendor is approved later, so approved vendors,
 * suspended vendors and everyone rejected before this existed are out of reach.
 */

const KEY = 'vendorKycRetention';
const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_DAYS = 180;
export const MIN_DAYS = 30;
export const MAX_DAYS = 3650;

export const getRetentionPolicy = async () => {
    const saved = (await Settings.findOne({ key: KEY }).lean())?.value || {};
    const days = Number(saved.days);
    return {
        enabled: saved.enabled === true,
        days: Number.isInteger(days) && days >= MIN_DAYS && days <= MAX_DAYS ? days : DEFAULT_DAYS,
    };
};

export const parseDays = (value) => {
    const days = Number(value);
    if (!Number.isInteger(days) || days < MIN_DAYS || days > MAX_DAYS) {
        throw new ApiError(400, `Enter a whole number of days, from ${MIN_DAYS} to ${MAX_DAYS}.`);
    }
    return days;
};

export const saveRetentionPolicy = async ({ enabled, days }) => {
    if (typeof enabled !== 'boolean') throw new ApiError(400, 'Say whether automatic deletion is on or off.');
    const value = { enabled, days: parseDays(days) };
    await Settings.findOneAndUpdate({ key: KEY }, { $set: { value } }, { upsert: true });
    return value;
};

const dueFilter = (days, now) => ({
    status: 'rejected',
    applicationRejectedAt: { $ne: null, $lte: new Date(now.getTime() - days * DAY_MS) },
    kycDocumentsDeletedAt: null,
});

export const countDue = (days, now = new Date()) => Vendor.countDocuments(dueFilter(days, now));

/** Every place in the vendor document that holds one of this vendor's own private KYC files. */
const findOwnFiles = (value, vendorId, path = '', found = []) => {
    if (typeof value === 'string') {
        if (path && ownedKycFile(value, vendorId)) found.push({ path, ref: value });
    } else if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
        for (const [key, child] of Object.entries(value)) {
            if (key === 'kycFilesToDelete') continue;
            findOwnFiles(child, vendorId, path ? `${path}.${key}` : key, found);
        }
    }
    return found;
};

const removeQueuedFiles = async (vendorId, refs) => {
    let removed = 0;
    for (const ref of refs) {
        const file = ownedKycFile(ref, vendorId);
        try {
            if (file) {
                const result = await deleteFromCloudinary(file.publicId, file.resourceType);
                if (!['ok', 'not found'].includes(result?.result)) throw new Error(`Cloudinary answered ${result?.result}`);
                removed += 1;
            }
            await Vendor.updateOne({ _id: vendorId }, { $pull: { kycFilesToDelete: ref } });
        } catch (err) {
            // stays on the list and is tried again on the next run
            console.error(`[KYC retention] could not delete a file of vendor ${vendorId}: ${err.message}`);
        }
    }
    return removed;
};

/** One pass. Does nothing new while the policy is off, unless forceManual=true. */
export const runKycRetention = async (now = new Date(), { forceManual = false, overrideDays = null } = {}) => {
    const summary = { applications: 0, files: 0 };

    const unfinished = await Vendor.find({ 'kycFilesToDelete.0': { $exists: true } }).select('+kycFilesToDelete').lean();
    for (const vendor of unfinished) summary.files += await removeQueuedFiles(vendor._id, vendor.kycFilesToDelete);

    const policy = await getRetentionPolicy();
    if (!policy.enabled && !forceManual) return summary;
    const daysToUse = overrideDays !== null && overrideDays !== undefined ? parseDays(overrideDays) : policy.days;

    const due = await Vendor.find(dueFilter(daysToUse, now)).select('+kyc +kycReview +vendorAgreement').lean();
    for (const vendor of due) {
        const found = findOwnFiles(vendor, vendor._id);
        const refs = [...new Set(found.map((f) => f.ref))];
        // References go first, in one write that only succeeds if the application is still rejected
        const claimed = await Vendor.updateOne(
            { _id: vendor._id, ...dueFilter(daysToUse, now), updatedAt: vendor.updatedAt ?? null },
            { $set: {
                ...Object.fromEntries(found.map((f) => [f.path, ''])),
                kycDocumentsDeletedAt: now,
                kycFilesToDelete: refs,
            } },
        );
        if (!claimed.modifiedCount) continue;
        summary.applications += 1;
        summary.files += await removeQueuedFiles(vendor._id, refs);
    }
    return summary;
};

export const startVendorKycRetentionService = () => {
    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            const { applications, files } = await runKycRetention();
            if (applications || files) console.log(`[KYC retention] applications: ${applications}, files deleted: ${files}`);
        } catch (err) {
            console.error('[KYC retention] run failed:', err.message);
        } finally {
            running = false;
        }
    };
    setTimeout(run, 60 * 1000).unref();
    setInterval(run, 6 * 60 * 60 * 1000).unref();
};
