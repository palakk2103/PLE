import Qmfo from '../models/Qmfo.model.js';
import { processEnachCollectionForQmfo } from './qmfo.service.js';

const ONE_HOUR_MS = 60 * 60 * 1000;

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

export const startQmfoCollectionScheduler = () => {
    if (process.env.NODE_ENV === 'test') return null;
    return setInterval(() => {
        runDueQmfoCollections().catch((err) =>
            console.error('[QmfoCollectionCron] Sweep error:', err.message)
        );
    }, ONE_HOUR_MS);
};
