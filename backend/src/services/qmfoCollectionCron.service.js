import Qmfo from '../models/Qmfo.model.js';
import Vendor from '../models/Vendor.model.js';
import VendorEnachMandate from '../models/VendorEnachMandate.model.js';
import { processEnachCollectionForQmfo } from './qmfo.service.js';
import { runMonthlyTurnoverClassificationReview } from './qmfPolicy.service.js';
import { sendEmail } from './email.service.js';

const ONE_HOUR_MS = 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

const notifySellingRestriction = async ({ vendorId, subject, html }) => {
    try {
        const v = await Vendor.findById(vendorId).select('email name storeName').lean();
        if (!v?.email) return;
        await sendEmail({ to: v.email, subject, html });
    } catch (err) {
        console.error('[QmfoCollectionCron] Restriction email failed:', err.message);
    }
};

/**
 * Enforces:
 * - 15-day mandate notice expiry -> pause selling access
 * - 4-day instalment non-acceptance -> stop selling access & continue daily collection
 * - 2-day missed-instalment resolution -> stop selling access, flag account to Admin & continue daily collection
 * - 3-attempt failed debit retry schedule (+1 day, +1 day)
 */
export const enforceOverdueRestrictionsAndRetries = async () => {
    const now = new Date();
    let restrictedCount = 0;

    // 1. 15-day failed/expired mandate notice check
    const expiredNoticeMandates = await VendorEnachMandate.find({
        status: { $in: ['REJECTED', 'EXPIRED', 'REVOKED', 'INACTIVE'] },
        mandateNoticeExpiresAt: { $lte: now },
    }).lean();

    for (const m of expiredNoticeMandates) {
        const res = await Vendor.updateOne(
            { _id: m.vendorId, sellingRestricted: { $ne: true } },
            {
                $set: {
                    sellingRestricted: true,
                    sellingRestrictedAt: now,
                    sellingRestrictionReason: `e-NACH mandate ${m.status} not restored within 15-day notice period.`,
                    flaggedForAdminReview: true,
                },
                $push: {
                    sellingRestrictionHistory: {
                        restricted: true,
                        reason: '15-day mandate notice expired',
                        source: 'MANDATE_15_DAY_NOTICE',
                        changedAt: now,
                    },
                },
            }
        );
        if (res.modifiedCount > 0) restrictedCount += 1;
    }

    // 2. 4-day non-acceptance of instalment terms
    const overdueAcceptanceQmfos = await Qmfo.find({
        billingType: 'QMF_QUARTERLY',
        status: 'AWAITING_COLLECTION',
        'instalmentPlan.optedIn': false,
        instalmentAcceptanceDeadline: { $lte: now },
    }).lean();

    for (const q of overdueAcceptanceQmfos) {
        const res = await Vendor.updateOne(
            { _id: q.vendorId, sellingRestricted: { $ne: true } },
            {
                $set: {
                    sellingRestricted: true,
                    sellingRestrictedAt: now,
                    sellingRestrictionReason: `QMFO ${q.qmfoNumber} instalment terms not accepted within 4-day waiting period.`,
                },
                $push: {
                    sellingRestrictionHistory: {
                        restricted: true,
                        reason: `4-day non-acceptance on ${q.qmfoNumber}`,
                        source: 'INSTALMENT_4_DAY_NON_ACCEPTANCE',
                        changedAt: now,
                    },
                },
            }
        );
        if (res.modifiedCount > 0) {
            restrictedCount += 1;
            await notifySellingRestriction({
                vendorId: q.vendorId,
                subject: `PLE eStore: Selling Access Paused — Action Required for ${q.qmfoNumber}`,
                html: `<p>Your selling access has been paused because the instalment terms for <strong>${q.qmfoNumber}</strong> were not accepted within the 4-day waiting period.</p><p>Please log in to the Vendor QMF Portal to accept the instalment schedule or settle the outstanding amount of ₹${Number(q.totalAmount).toFixed(2)}. Daily collection attempts will continue via your active e-NACH mandate.</p>`,
            });
        }

        // Continue attempting applicable outstanding collection daily (subject to active mandate)
        const attempts = q.collectionAttempts || [];
        const lastAttempt = attempts[attempts.length - 1];
        const dueForDailyAttempt = !lastAttempt || now.getTime() - new Date(lastAttempt.attemptedAt).getTime() >= ONE_DAY_MS;
        if (dueForDailyAttempt) {
            try {
                await processEnachCollectionForQmfo({ qmfoId: q._id, bypassNoticeWindowForTest: true });
            } catch (err) {
                console.error(`[QmfoCollectionCron] 4-day daily collection attempt failed for ${q._id}:`, err.message);
            }
        }
    }

    // 3. 2-day missed-instalment resolution window
    const missedInstalmentQmfos = await Qmfo.find({
        'instalmentPlan.optedIn': true,
        'instalmentPlan.schedule': {
            $elemMatch: { status: 'FAILED', resolutionDeadline: { $lte: now } },
        },
    }).lean();

    for (const q of missedInstalmentQmfos) {
        const res = await Vendor.updateOne(
            { _id: q.vendorId, sellingRestricted: { $ne: true } },
            {
                $set: {
                    sellingRestricted: true,
                    sellingRestrictedAt: now,
                    sellingRestrictionReason: `Missed instalment on ${q.qmfoNumber} unpaid past 2-day resolution period.`,
                    flaggedForAdminReview: true,
                },
                $push: {
                    sellingRestrictionHistory: {
                        restricted: true,
                        reason: `2-day missed instalment on ${q.qmfoNumber}`,
                        source: 'INSTALMENT_2_DAY_MISSED',
                        changedAt: now,
                    },
                },
            }
        );
        if (res.modifiedCount > 0) {
            restrictedCount += 1;
            await notifySellingRestriction({
                vendorId: q.vendorId,
                subject: `PLE eStore: Selling Access Paused — Missed Instalment on ${q.qmfoNumber}`,
                html: `<p>Your selling access has been paused and your account has been flagged for Admin review because a missed instalment on <strong>${q.qmfoNumber}</strong> remained unpaid past the 2-day resolution window.</p><p>Daily collection attempts will continue. Selling access will be restored once the outstanding payment and account conditions are resolved.</p>`,
            });
        }
    }

    // 4. Failed debit retries:
    //    - Standard non-instalment debits: up to 3 attempts (+1 day, +1 day)
    //    - Missed instalments: continue attempting collection daily until resolved
    const retryQmfos = await Qmfo.find({
        status: 'FAILED',
        collectionStatus: 'FAILED',
    }).lean();

    for (const q of retryQmfos) {
        const attempts = q.collectionAttempts || [];
        const isInstalment = Boolean(q.instalmentPlan?.optedIn);
        if (!isInstalment && attempts.length >= 3) continue; // Max 3 attempts for standard debits
        const lastAttempt = attempts[attempts.length - 1];
        if (!lastAttempt || now.getTime() - new Date(lastAttempt.attemptedAt).getTime() >= ONE_DAY_MS) {
            try {
                const failedSlot = isInstalment
                    ? (q.instalmentPlan.schedule || []).find((s) => s.status === 'FAILED')
                    : null;
                await processEnachCollectionForQmfo({
                    qmfoId: q._id,
                    instalmentNumber: failedSlot?.instalmentNumber || null,
                    bypassNoticeWindowForTest: true,
                });
            } catch (err) {
                console.error(`[QmfoCollectionCron] Retry failed for ${q._id}:`, err.message);
            }
        }
    }

    return restrictedCount;
};

/**
 * Finds QMFOs whose 7-day notice window has expired and that have no active
 * dispute/hold, and processes due e-NACH collections (single or due instalment).
 */
export const runDueQmfoCollections = async () => {
    const now = new Date();
    const eligible = await Qmfo.find({
        status: { $in: ['AWAITING_COLLECTION', 'RESOLVED_ACCEPTED', 'RESOLVED_PARTIALLY_ACCEPTED', 'RESOLVED_REJECTED', 'PROCESSING'] },
        collectionStatus: { $in: ['PENDING', 'PROCESSING'] },
        totalAmount: { $gt: 0 },
        $or: [
            { noticeWindowEndsAt: { $lte: now } },
            { status: { $in: ['RESOLVED_ACCEPTED', 'RESOLVED_PARTIALLY_ACCEPTED', 'RESOLVED_REJECTED', 'PROCESSING'] } },
        ],
    })
        .select('_id instalmentPlan')
        .limit(50)
        .lean();

    let processed = 0;
    for (const q of eligible) {
        try {
            if (q.instalmentPlan?.optedIn) {
                const dueSlot = (q.instalmentPlan.schedule || []).find(
                    (s) => s.status === 'PENDING' && s.dueDate && new Date(s.dueDate).getTime() <= now.getTime()
                );
                if (!dueSlot) continue;
                await processEnachCollectionForQmfo({ qmfoId: q._id, instalmentNumber: dueSlot.instalmentNumber });
            } else {
                await processEnachCollectionForQmfo({ qmfoId: q._id });
            }
            processed += 1;
        } catch (err) {
            console.error(`[QmfoCollectionCron] Failed for QMFO ${q._id}:`, err.message);
        }
    }
    return processed;
};

let lastMonthlyReviewMonth = null;

export const startQmfoCollectionScheduler = () => {
    if (process.env.NODE_ENV === 'test') return null;
    return setInterval(async () => {
        try {
            await runDueQmfoCollections();
            await enforceOverdueRestrictionsAndRetries();

            // Automatic monthly turnover classification review (once per month)
            const currentMonth = new Date().toISOString().slice(0, 7);
            if (lastMonthlyReviewMonth !== currentMonth) {
                await runMonthlyTurnoverClassificationReview();
                lastMonthlyReviewMonth = currentMonth;
            }
        } catch (err) {
            console.error('[QmfoCollectionCron] Sweep error:', err.message);
        }
    }, ONE_HOUR_MS);
};
