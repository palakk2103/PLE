import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import mongoose from 'mongoose';
import cloudinary from '../config/cloudinary.js';
import {
    COMPANY_DOCUMENT_FIELDS, privateKycFile,
    uploadCompanyKycFile, uploadDeliveryKycFile, uploadKycFile, uploadRfqKycFile, uploadUserKycFile,
} from './kycFiles.service.js';
import { deleteFromCloudinary } from './upload.service.js';

/**
 * Makes the KYC files that were uploaded before private storage private too: vendors' documents,
 * delivery partners' Aadhaar cards and licences, B2B companies' documents, customers' GST certificates.
 * Run through scripts/make-kyc-files-private.mjs. Nothing here deletes an original file:
 *
 *   inspect  read-only report
 *   move     copy each file into private storage, verify the copy, then point the database at it
 *   undo     point the database back at the public originals, remove the copies
 *   lock     switch the public originals, and unreferenced files in the old KYC folders, to private
 *   unlock   switch them back to public
 *
 * What was done is kept in the `kycfilemigrations` collection, so every step can be re-run after
 * an interruption and reversed afterwards.
 */

const LEDGER = 'kycfilemigrations';
/** Collections where a file's address is only history; a mention there does not mean it is in use. */
const HISTORY_COLLECTIONS = new Set([LEDGER, 'auditlogs', 'emaillogs', 'notifications']);
const HOUR = 60 * 60 * 1000;

const TMP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../uploads/tmp');

const collection = (name) => mongoose.connection.db.collection(name);
const ledger = () => collection(LEDGER);
const sha256 = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
const sourceKey = (s) => `${s.resourceType}|${s.publicId}`;

/** { resourceType, publicId, format } for a public file in our own Cloudinary account, else null. */
export const parsePublicUrl = (value) => {
    if (typeof value !== 'string') return null;
    let url;
    try { url = new URL(value); } catch { return null; }
    if (url.hostname !== 'res.cloudinary.com') return null;
    const [cloud, resourceType, type, ...rest] = url.pathname.split('/').filter(Boolean);
    if (cloud !== cloudinary.config().cloud_name) return null;
    if (!['image', 'raw', 'video'].includes(resourceType) || type !== 'upload' || !rest.length) return null;
    // Anything before the version is a delivery transformation (fl_attachment and the like)
    const version = rest.findIndex((part) => /^v\d+$/.test(part));
    let id;
    try { id = decodeURIComponent((version >= 0 ? rest.slice(version + 1) : rest).join('/')); } catch { return null; }
    if (!id) return null;
    if (resourceType === 'raw') return { resourceType, publicId: id, format: '' };
    const ext = path.posix.extname(id);
    return { resourceType, publicId: ext ? id.slice(0, -ext.length) : id, format: ext.slice(1).toLowerCase() };
};

const valuesAt = (doc, pattern) => {
    const out = [];
    const walk = (value, parts, trail) => {
        if (!parts.length) {
            if (typeof value === 'string' && value) out.push({ path: trail.join('.'), value });
            return;
        }
        if (!value || typeof value !== 'object') return;
        const [head, ...rest] = parts;
        const keys = head === '*' ? Object.keys(value) : [head];
        for (const key of keys) walk(value[key], rest, [...trail, key]);
    };
    walk(doc, pattern.split('.'), []);
    return out;
};

const kycBlockUrls = (value, trail = ['kyc'], out = []) => {
    if (typeof value === 'string') {
        if (trail[trail.length - 1] === 'url' && value) out.push({ path: trail.join('.'), value });
    } else if (value && typeof value === 'object' && !(value instanceof Date) && !value._bsontype) {
        for (const [key, child] of Object.entries(value)) kycBlockUrls(child, [...trail, key], out);
    }
    return out;
};

// The fields of a vendor record that hold KYC files. Logos, banners and product images are not here.
const VENDOR_FIELDS = [
    'gstCertificate', 'msmeCertificate', 'identityProof', 'registrationProofUrl', 'businessLetterUrl',
    'partnershipAgreementUrl', 'b2bSellingGstCertificate',
    'documents.gst', 'documents.pan', 'documents.aadhar', 'documents.businessLicense',
    'bankDetails.bankProofUrl', 'bankAccounts.*.proofUrl',
    'kycReview.docs.*.history.*.url', 'vendorAgreement.file.url',
];

/**
 * One entry per kind of owner.
 *   places    where the database keeps the addresses of its files
 *   folders   Cloudinary folders that only ever held these files
 *   graceMs   how old a file nothing points at must be before it is locked: it may belong to
 *             a form that is still being filled in
 *   upload    stores a private copy for the given owner
 */
export const SCOPES = {
    delivery: {
        label: "Delivery partners' Aadhaar cards and licences",
        folders: ['delivery/driving_license/', 'delivery/aadhar_card/'],
        graceMs: HOUR,
        places: [{ coll: 'deliveryboys', fields: ['documents.aadharCard', 'documents.drivingLicense'] }],
        upload: (file, owner) => uploadDeliveryKycFile(file, owner, 'migrated'),
    },
    b2b: {
        label: "B2B companies' documents",
        folders: ['b2b/agreements/', 'b2b/registration_proofs/', 'b2b/registration_docs/', 'b2b/documents/'],
        // uploaded while registering, before anything is saved: people can take days over that form
        graceMs: 7 * 24 * HOUR,
        places: [
            { coll: 'b2bcompanies', fields: COMPANY_DOCUMENT_FIELDS.map((field) => `${field}.url`) },
            { coll: 'b2bregistrationdrafts', fields: ['data.docs.*.url'] },
        ],
        upload: (file) => uploadCompanyKycFile(file, 'migrated'),
    },
    customers: {
        label: "Customers' GST certificates",
        folders: ['users/gst_certificates/'],
        graceMs: HOUR,
        places: [{ coll: 'users', fields: ['gstCertificate'] }],
        upload: (file, owner) => uploadUserKycFile(file, owner, 'migrated'),
    },
    vendors: {
        label: "Vendors' documents",
        folders: ['vendors/verification/', 'vendors/documents/', 'vendors/b2b-gst-certificates/'],
        graceMs: HOUR,
        places: [
            { coll: 'vendors', fields: VENDOR_FIELDS, extra: (doc) => kycBlockUrls(doc.kyc) },
            { coll: 'vendordocuments', fields: ['fileUrl'], ownerField: 'vendorId' },
        ],
        upload: (file, owner) => uploadKycFile(file, owner, 'migrated'),
    },
};
// RFQ documents (buyer specs and vendor quote documents) uploaded before they were stored privately.
// Opt-in: it only runs with --only=rfq, never as part of a run for "everything".
// No folders: rfq/attachments/ also holds files that must stay public (Source Now product images),
// so only the files an RFQ record actually points at are moved, and the old public copies of those are locked.
SCOPES.rfq = {
    label: 'RFQ documents (buyer specs, quote documents, chat files)',
    optIn: true,
    folders: [],
    graceMs: HOUR,
    places: [
        { coll: 'rfqs', fields: ['attachment', 'quotations.*.attachments.*', 'negotiationMessages.*.attachments.*'] },
        { coll: 'multiitemrfqs', fields: ['attachments.*'] },
        { coll: 'directrfqs', fields: ['attachment', 'attachments.*', 'messages.*.attachments.*'] },
    ],
    upload: (file) => uploadRfqKycFile(file),
};
export const OLD_KYC_FOLDERS = SCOPES.vendors.folders;

/** The scopes a run works on. One vendor's id means that vendor's files and nothing else. */
const scopesFor = ({ only, vendorId }) => {
    if (vendorId) return ['vendors'];
    if (!only) return Object.keys(SCOPES).filter((name) => !SCOPES[name].optIn);
    if (!SCOPES[only]) throw new Error(`Unknown kind of file: ${only}`);
    return [only];
};
const ledgerFilter = ({ only, vendorId }) => ({
    scope: { $in: scopesFor({ only, vendorId }) },
    ...(vendorId ? { ownerId: String(vendorId) } : {}),
});

/** Every KYC file address in the database that is still public, grouped by owner and file. */
const findPublicFiles = async (options = {}) => {
    const groups = new Map();
    for (const scope of scopesFor(options)) {
        for (const spec of SCOPES[scope].places) {
            const query = options.vendorId ? { [spec.ownerField || '_id']: options.vendorId } : {};
            for await (const doc of collection(spec.coll).find(query)) {
                const owner = spec.ownerField ? doc[spec.ownerField] : doc._id;
                if (!owner) continue;
                const found = [...spec.fields.flatMap((p) => valuesAt(doc, p)), ...(spec.extra?.(doc) || [])];
                for (const f of found) {
                    const source = parsePublicUrl(f.value);
                    if (!source) continue;
                    const key = `${owner}|${sourceKey(source)}`;
                    if (!groups.has(key)) groups.set(key, { key, scope, ownerId: String(owner), source, places: [] });
                    groups.get(key).places.push({ coll: spec.coll, id: doc._id, path: f.path, value: f.value });
                }
            }
        }
    }
    return [...groups.values()];
};

const download = async (file, type) => {
    const link = cloudinary.utils.private_download_url(file.publicId, file.resourceType === 'raw' ? '' : file.format, {
        resource_type: file.resourceType,
        type,
        expires_at: Math.floor(Date.now() / 1000) + 300,
    });
    const res = await fetch(link, { signal: AbortSignal.timeout(120000) });
    if (!res.ok) {
        const err = new Error(res.status === 404 ? 'the file is not in Cloudinary any more' : `Cloudinary answered ${res.status}`);
        err.status = res.status;
        throw err;
    }
    return Buffer.from(await res.arrayBuffer());
};

const extensionFor = (source, bytes) => {
    const named = (source.format || path.posix.extname(source.publicId).slice(1)).toLowerCase();
    if (/^[a-z0-9]{2,5}$/.test(named)) return named;
    if (bytes.subarray(0, 5).toString() === '%PDF-') return 'pdf';
    if (bytes[0] === 0xff && bytes[1] === 0xd8) return 'jpg';
    if (bytes.subarray(1, 4).toString() === 'PNG') return 'png';
    return 'bin';
};

/** Uploads a private copy and reads it back. Throws, leaving nothing behind, unless it is identical. */
const makeVerifiedCopy = async (bytes, group) => {
    await fs.mkdir(TMP_DIR, { recursive: true });
    const tmp = path.join(TMP_DIR, `kyc-migration-${crypto.randomBytes(8).toString('hex')}.${extensionFor(group.source, bytes)}`);
    await fs.writeFile(tmp, bytes);
    let uploaded;
    try {
        uploaded = await SCOPES[group.scope].upload(tmp, group.ownerId);
    } finally {
        await fs.unlink(tmp).catch(() => {});
    }
    try {
        const copy = await download(privateKycFile(uploaded.url), 'authenticated');
        if (sha256(copy) !== sha256(bytes)) throw new Error('the private copy is not identical to the original');
    } catch (err) {
        await deleteFromCloudinary(uploaded.publicId).catch(() => {});
        throw err;
    }
    return uploaded;
};

const updateFor = (place, value, publicId) => ({
    $set: { [place.path]: value, ...(place.coll === 'vendordocuments' ? { filePublicId: publicId } : {}) },
});

const listFolder = async (prefix) => {
    const out = [];
    for (const resourceType of ['image', 'raw', 'video']) {
        let cursor;
        do {
            const page = await cloudinary.api.resources({ type: 'upload', resource_type: resourceType, prefix, max_results: 500, next_cursor: cursor });
            for (const r of page.resources || []) {
                out.push({ resourceType, publicId: r.public_id, format: resourceType === 'raw' ? '' : (r.format || ''), createdAt: r.created_at });
            }
            cursor = page.next_cursor;
        } while (cursor);
    }
    return out;
};

/** Which of the given files are still used by anything in the database: sourceKey -> "collection/id". */
const findUses = async (files) => {
    const byKey = new Set(files.map(sourceKey));
    const byId = new Map(files.map((f) => [f.publicId, sourceKey(f)]));
    const uses = new Map();
    const collections = await mongoose.connection.db.listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
    for (const { name } of collections) {
        if (HISTORY_COLLECTIONS.has(name) || name.startsWith('system.')) continue;
        for await (const doc of collection(name).find({})) {
            const note = (key) => { if (key && !uses.has(key)) uses.set(key, `${name}/${doc._id}`); };
            const text = JSON.stringify(doc);
            for (const match of text.match(/https?:\/\/res\.cloudinary\.com\/[^"\\\s<>')]+/g) || []) {
                const parsed = parsePublicUrl(match.replace(/^http:/, 'https:'));
                if (parsed && byKey.has(sourceKey(parsed))) note(sourceKey(parsed));
            }
            // some records keep the bare public id next to (or instead of) the address
            for (const match of text.match(/"(?:filePublicId|publicId|public_id)":"[^"\\]+"/g) || []) {
                note(byId.get(match.slice(match.indexOf('":"') + 3, -1)));
            }
        }
    }
    return uses;
};

const planLock = async (options) => {
    const { now } = options;
    const files = new Map();
    for (const entry of await ledger().find({ kind: 'moved', status: 'moved', ...ledgerFilter(options) }).toArray()) {
        files.set(sourceKey(entry.source), { ...entry.source, scope: entry.scope, referencedBefore: true });
    }
    let tooNew = 0;
    if (!options.vendorId) {
        for (const scope of scopesFor(options)) {
            for (const prefix of SCOPES[scope].folders) {
                for (const file of await listFolder(prefix)) {
                    if (files.has(sourceKey(file))) continue;
                    if (file.createdAt && now - new Date(file.createdAt).getTime() < SCOPES[scope].graceMs) { tooNew += 1; continue; }
                    const { createdAt: _c, ...rest } = file;
                    files.set(sourceKey(file), { ...rest, scope, referencedBefore: false });
                }
            }
        }
    }
    const all = [...files.values()];
    const uses = all.length ? await findUses(all) : new Map();
    return {
        ready: all.filter((f) => !uses.has(sourceKey(f))),
        inUse: all.filter((f) => uses.has(sourceKey(f))).map((f) => ({ ...f, usedBy: uses.get(sourceKey(f)) })),
        tooNew,
    };
};

export const inspect = async (options = {}) => {
    const opts = { now: Date.now(), ...options };
    const groups = await findPublicFiles(opts);
    const plan = await planLock(opts);
    // Files the database still points at are reported under toMove, not as unreferenced
    const stillReferenced = new Set(groups.map((g) => sourceKey(g.source)));
    const unreferenced = plan.ready.filter((f) => !f.referencedBefore && !stillReferenced.has(sourceKey(f)));
    const filter = ledgerFilter(opts);
    const byScope = [];
    for (const scope of scopesFor(opts)) {
        byScope.push({
            scope,
            label: SCOPES[scope].label,
            toMove: groups.filter((g) => g.scope === scope).length,
            unreferenced: unreferenced.filter((f) => f.scope === scope).length,
            movedNotLocked: await ledger().countDocuments({ ...filter, scope, kind: 'moved', status: 'moved' }),
            locked: await ledger().countDocuments({ ...filter, scope, kind: 'original', status: 'locked' }),
        });
    }
    return {
        byScope,
        toMove: groups,
        vendorsAffected: new Set(groups.filter((g) => g.scope === 'vendors').map((g) => g.ownerId)).size,
        movedNotLocked: await ledger().countDocuments({ kind: 'moved', status: 'moved', ...filter }),
        locked: await ledger().countDocuments({ status: 'locked', ...filter }),
        unreferenced,
    };
};

export const move = async ({ log = () => {}, ...options } = {}) => {
    const summary = { moved: 0, changedMeanwhile: 0, failed: [] };
    const groups = await findPublicFiles(options);
    for (const [index, group] of groups.entries()) {
        const id = group.key;
        try {
            let entry = await ledger().findOne({ _id: id, status: 'moved' });
            if (!entry) {
                const bytes = await download(group.source, 'upload');
                const copy = await makeVerifiedCopy(bytes, group);
                entry = { kind: 'moved', status: 'moved', scope: group.scope, ownerId: group.ownerId, source: group.source, newRef: copy.url, newPublicId: copy.publicId, sha256: sha256(bytes), places: [] };
                // written down before the database is touched, so an interrupted run can be undone
                await ledger().replaceOne({ _id: id }, { ...entry, movedAt: new Date() }, { upsert: true });
            }
            for (const place of group.places) {
                let oldPublicId;
                if (place.coll === 'vendordocuments') oldPublicId = (await collection(place.coll).findOne({ _id: place.id }))?.filePublicId;
                await ledger().updateOne({ _id: id }, { $addToSet: { places: { ...place, ...(oldPublicId !== undefined ? { oldPublicId } : {}) } } });
                // only if the field still holds the address we copied: the vendor may have replaced the file since
                const result = await collection(place.coll).updateOne({ _id: place.id, [place.path]: place.value }, updateFor(place, entry.newRef, entry.newPublicId));
                if (result.modifiedCount) summary.moved += 1; else summary.changedMeanwhile += 1;
            }
            log(`  [${index + 1}/${groups.length}] ok      ${group.source.publicId}`);
        } catch (err) {
            summary.failed.push({ file: group.source.publicId, ownerId: group.ownerId, reason: err.message || err.error?.message || String(err) });
            log(`  [${index + 1}/${groups.length}] FAILED  ${group.source.publicId}  (${err.message})`);
        }
    }
    return summary;
};

export const undo = async ({ log = () => {}, ...options } = {}) => {
    const filter = ledgerFilter(options);
    const locked = await ledger().countDocuments({ kind: 'moved', status: 'locked', ...filter });
    if (locked) throw new Error(`${locked} of these files are locked. Run "unlock" first, then "undo".`);

    const summary = { restored: 0, leftAlone: 0 };
    for (const entry of await ledger().find({ kind: 'moved', status: 'moved', ...filter }).toArray()) {
        for (const place of entry.places) {
            const result = await collection(place.coll).updateOne({ _id: place.id, [place.path]: entry.newRef }, updateFor(place, place.value, place.oldPublicId));
            if (result.modifiedCount) summary.restored += 1; else summary.leftAlone += 1;
        }
        let stillUsed = false;
        for (const place of entry.places) {
            const doc = await collection(place.coll).findOne({ _id: place.id });
            if (doc && JSON.stringify(doc).includes(entry.newRef)) stillUsed = true;
        }
        if (!stillUsed) await deleteFromCloudinary(entry.newPublicId).catch(() => {});
        await ledger().deleteOne({ _id: entry._id });
        log(`  restored  ${entry.source.publicId}`);
    }
    return summary;
};

const switchType = (file, from, to) => cloudinary.uploader.rename(file.publicId, file.publicId, {
    resource_type: file.resourceType, type: from, to_type: to, invalidate: true,
});

export const lock = async ({ now = Date.now(), log = () => {}, ...options } = {}) => {
    if (!options.vendorId) {
        const waiting = (await findPublicFiles(options)).length;
        if (waiting) throw new Error(`${waiting} file(s) in the database have not been moved yet. Run "move" first and resolve anything it could not move.`);
    }
    const plan = await planLock({ ...options, now });
    const summary = { locked: 0, inUse: plan.inUse, tooNew: plan.tooNew, failed: [] };
    for (const file of plan.ready) {
        const { referencedBefore, scope, ...source } = file;
        try {
            const entries = await ledger().find({ kind: 'moved', status: 'moved', 'source.publicId': source.publicId, 'source.resourceType': source.resourceType }).toArray();
            for (const entry of entries) {
                // never take the public copy away unless the private one can still be read
                const copy = await download(privateKycFile(entry.newRef), 'authenticated')
                    .catch((err) => { if (err.status === 404) return null; throw err; });
                if (copy && sha256(copy) !== entry.sha256) throw new Error('its private copy has changed');
            }
            const id = `locked|${sourceKey(source)}`;
            await ledger().replaceOne({ _id: id }, { kind: 'original', status: 'locking', source, scope, ownerId: entries[0]?.ownerId || null }, { upsert: true });
            await switchType(source, 'upload', 'authenticated');
            await ledger().updateOne({ _id: id }, { $set: { status: 'locked', lockedAt: new Date() } });
            if (entries.length) await ledger().updateMany({ _id: { $in: entries.map((e) => e._id) } }, { $set: { status: 'locked' } });
            summary.locked += 1;
            log(`  locked  ${source.publicId}${referencedBefore ? '' : '   (was not used by anything)'}`);
        } catch (err) {
            const reason = err.message || err.error?.message || String(err);
            summary.failed.push({ file: source.publicId, reason });
            log(`  FAILED  ${source.publicId}  (${reason})`);
        }
    }
    return summary;
};

export const unlock = async ({ log = () => {}, ...options } = {}) => {
    const summary = { unlocked: 0, failed: [] };
    for (const entry of await ledger().find({ kind: 'original', status: { $in: ['locked', 'locking'] }, ...ledgerFilter(options) }).toArray()) {
        try {
            try {
                await switchType(entry.source, 'authenticated', 'upload');
            } catch (err) {
                // a lock that was interrupted before the switch: the file is still public
                if (entry.status !== 'locking') throw err;
            }
            await ledger().updateMany({ kind: 'moved', status: 'locked', 'source.publicId': entry.source.publicId, 'source.resourceType': entry.source.resourceType }, { $set: { status: 'moved' } });
            await ledger().deleteOne({ _id: entry._id });
            summary.unlocked += 1;
            log(`  public again  ${entry.source.publicId}`);
        } catch (err) {
            const reason = err.message || err.error?.message || String(err);
            summary.failed.push({ file: entry.source.publicId, reason });
            log(`  FAILED  ${entry.source.publicId}  (${reason})`);
        }
    }
    return summary;
};
