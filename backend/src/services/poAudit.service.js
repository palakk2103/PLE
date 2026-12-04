import crypto from 'crypto';
import mongoose from 'mongoose';
import POAuditLog from '../models/POAuditLog.model.js';

const detailsOf = (h) => (h.before === undefined && h.after === undefined ? '' : JSON.stringify({ before: h.before ?? null, after: h.after ?? null }));

const entryOf = (po, h, seq) => ({
    companyId: po.companyId,
    poId: po._id,
    seq,
    action: h.action,
    actorId: h.actorId ? String(h.actorId) : '',
    actorRole: h.actorRole || '',
    at: h.at,
    note: h.note || '',
    details: detailsOf(h),
});

const hashOf = (e, prevHash) => crypto.createHash('sha256')
    .update(JSON.stringify([prevHash, String(e.companyId), String(e.poId), e.seq, e.action, e.actorId || '', e.actorRole || '', new Date(e.at).toISOString(), e.note || '', e.details || '']))
    .digest('hex');

const copyNewEntries = async (poId, session) => {
    // The model is looked up by name to avoid a circular import with the CompanyPO model.
    const po = await mongoose.model('CompanyPO').findById(poId).select('companyId history').session(session).lean();
    if (!po?.history?.length) return;
    const last = await POAuditLog.findOne({ poId }).sort({ seq: -1 }).select('seq hash').session(session).lean();
    let seq = last ? last.seq + 1 : 0;
    let prevHash = last?.hash || '';
    const docs = [];
    for (; seq < po.history.length; seq += 1) {
        const entry = entryOf(po, po.history[seq], seq);
        const hash = hashOf(entry, prevHash);
        docs.push({ ...entry, prevHash, hash });
        prevHash = hash;
    }
    if (docs.length) await POAuditLog.insertMany(docs, { session });
};

/** Copies history entries not yet in the audit log. Joins the caller's transaction if there is one. */
export const mirrorPoHistory = async (poId, session = null) => {
    if (!poId) return;
    if (session?.inTransaction()) {
        await copyNewEntries(poId, session);
        return;
    }
    // Outside a transaction two writers can race for the same sequence number; the loser copies the rest.
    for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
            await copyNewEntries(poId, null);
            return;
        } catch (err) {
            if (err?.code !== 11000 && !err?.writeErrors?.every((w) => w.code === 11000)) throw err;
        }
    }
};

/** Checks the chain and that the PO's own history still agrees with it. */
export const verifyPoAudit = async (poId) => {
    const [po, log] = await Promise.all([
        mongoose.model('CompanyPO').findById(poId).select('companyId history').lean(),
        POAuditLog.find({ poId }).sort({ seq: 1 }).lean(),
    ]);
    const problems = [];
    let prevHash = '';
    log.forEach((entry, index) => {
        if (entry.seq !== index) problems.push(`Entry ${index} is missing from the audit log.`);
        if (entry.prevHash !== prevHash || hashOf(entry, entry.prevHash) !== entry.hash) problems.push(`Audit log entry ${entry.seq} has been altered.`);
        const h = po?.history?.[entry.seq];
        if (!h || hashOf(entryOf(po, h, entry.seq), entry.prevHash) !== entry.hash) problems.push(`PO history entry ${entry.seq} does not match the audit log.`);
        prevHash = entry.hash;
    });
    if ((po?.history?.length || 0) > log.length) problems.push('Some PO history entries are not in the audit log yet.');
    return { intact: problems.length === 0, entries: log.length, problems: problems.slice(0, 20) };
};
