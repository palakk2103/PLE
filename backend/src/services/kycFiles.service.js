import crypto from 'crypto';
import path from 'path';
import { Readable } from 'stream';
import cloudinary from '../config/cloudinary.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/User.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import { deleteFromCloudinary, uploadPrivateDocumentAndCleanup } from './upload.service.js';

/**
 * KYC files: vendor documents, delivery partners' Aadhaar card and driving licence, B2B companies'
 * registration documents and customers' GST certificates.
 *
 * They are stored as Cloudinary 'authenticated' assets, which have no public address. The database
 * holds a reference ("kyc-private:<resource type>:<format>:<public id>") in the same field that used
 * to hold the public URL. kycLinks() swaps each reference for a short-lived link as an admin or the
 * file's owner receives it, so screens keep treating the field as a normal URL.
 *
 * Files uploaded before this change still hold their old public URL and pass through untouched.
 */

const REF_PREFIX = 'kyc-private:';
const FOLDER_ROOT = 'vendors/kyc';
const DELIVERY_ROOT = 'delivery/kyc';
const USER_ROOT = 'users/kyc';
const COMPANY_ROOT = 'b2b/kyc';
const ADMIN_ROOT = 'admin/kyc'; // admin-only documents, e.g. internal-purchase attachments
const RFQ_ROOT = 'rfq/kyc'; // RFQ attachments and vendor quote attachments
const ROOTS = [FOLDER_ROOT, DELIVERY_ROOT, USER_ROOT, COMPANY_ROOT, ADMIN_ROOT, RFQ_ROOT];
const LINK_SECONDS = 60 * 60;
const LINK_PATH = '/api/kyc-files/';

const sign = (payload) =>
    crypto.createHmac('sha256', `kyc-files|${process.env.JWT_SECRET}`).update(payload).digest('base64url');

const parseRef = (value) => {
    if (typeof value !== 'string' || !value.startsWith(REF_PREFIX)) return null;
    const [resourceType, format, ...rest] = value.slice(REF_PREFIX.length).split(':');
    const publicId = rest.join(':');
    if (!resourceType || !ROOTS.some((root) => publicId.startsWith(`${root}/`))) return null;
    return { resourceType, format, publicId };
};

const isOwnedBy = (ref, vendorId) => ref.publicId.startsWith(`${FOLDER_ROOT}/${vendorId}/`);

/** { resourceType, format, publicId } if the value is a reference to one of our private files, else null. */
export const privateKycFile = parseRef;

/** { resourceType, format, publicId } if the value is a private file in this vendor's own folder, else null. */
export const ownedKycFile = (value, vendorId) => {
    const ref = parseRef(value);
    return ref && isOwnedBy(ref, vendorId) ? ref : null;
};

/** `url` in the result is the reference to store in the database. */
const uploadPrivate = async (localFilePath, folder) => {
    const uploaded = await uploadPrivateDocumentAndCleanup(localFilePath, folder);
    const format = uploaded.resourceType === 'raw' ? '' : (uploaded.format || '');
    return {
        url: `${REF_PREFIX}${uploaded.resourceType}:${format}:${uploaded.publicId}`,
        publicId: uploaded.publicId,
    };
};

export const uploadKycFile = (localFilePath, vendorId, folder) =>
    uploadPrivate(localFilePath, `${FOLDER_ROOT}/${vendorId}/${folder}`);
export const uploadDeliveryKycFile = (localFilePath, deliveryBoyId, folder) =>
    uploadPrivate(localFilePath, `${DELIVERY_ROOT}/${deliveryBoyId}/${folder}`);
export const uploadUserKycFile = (localFilePath, userId, folder) =>
    uploadPrivate(localFilePath, `${USER_ROOT}/${userId}/${folder}`);
// No owner in the path: registration documents are uploaded before the company exists.
// Who owns one is decided by which company record points at it.
export const uploadAdminKycFile = (localFilePath, folder) =>
    uploadPrivate(localFilePath, `${ADMIN_ROOT}/${folder}`);
export const uploadRfqKycFile = (localFilePath) =>
    uploadPrivate(localFilePath, `${RFQ_ROOT}/attachments`);
export const uploadCompanyKycFile = (localFilePath, folder) =>
    uploadPrivate(localFilePath, `${COMPANY_ROOT}/${folder}`);

export const isKycPublicId = (publicId) => String(publicId || '').startsWith(`${FOLDER_ROOT}/`);

/** Removes a private file, given its stored reference. Anything else is left alone. */
export const discardKycFile = async (value) => {
    const ref = parseRef(value);
    if (ref) await deleteFromCloudinary(ref.publicId, ref.resourceType).catch(() => null);
};

const buildLink = (req, value) => {
    const ref = parseRef(value);
    const payload = Buffer.from(JSON.stringify({
        ref: value,
        exp: Math.floor(Date.now() / 1000) + LINK_SECONDS,
    })).toString('base64url');
    // The name only exists so the link ends in .pdf / .jpg, which the screens use to pick a preview
    let name = path.posix.basename(ref.publicId);
    if (ref.format && !name.toLowerCase().endsWith(`.${ref.format}`)) name += `.${ref.format}`;
    const base = (process.env.PUBLIC_API_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
    return `${base}${LINK_PATH}${payload}.${sign(payload)}/${encodeURIComponent(name)}`;
};

/** A short-lived link to one stored file, for a response that has already decided the caller may see it. */
export const kycLinkFor = (req, value) => (parseRef(value) ? buildLink(req, value) : (value || ''));

const readToken = (token) => {
    const [payload, provided] = String(token || '').split('.');
    if (!payload || !provided) return null;
    const expected = sign(payload);
    if (provided.length !== expected.length) return null;
    if (!crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(expected))) return null;
    try {
        return JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
        return null;
    }
};

const ADMIN_ROLES = new Set(['admin', 'superadmin', 'account_team']);
const USER_ROLES = new Set(['customer', 'b2bAdmin', 'b2bEmployee']);
const RFQ_ROLES = new Set(['customer', 'b2bAdmin', 'b2bEmployee', 'vendor', 'managed_vendor']);

/** `companyRefs`: the references held by the caller's own company record, when they are its admin. */
const mayOpen = (user, value, companyRefs) => {
    const ref = parseRef(value);
    if (!user || !ref) return false;
    if (ADMIN_ROLES.has(user.role)) return true;
    // RFQ attachments are only ever inside RFQ responses the caller was already allowed to receive
    if (ref.publicId.startsWith(`${RFQ_ROOT}/`)) return RFQ_ROLES.has(user.role);
    const ownFolder = (root) => ref.publicId.startsWith(`${root}/${user.id}/`);
    if (['vendor', 'managed_vendor'].includes(user.role)) return ownFolder(FOLDER_ROOT);
    if (user.role === 'delivery') return ownFolder(DELIVERY_ROOT);
    if (USER_ROLES.has(user.role) && ownFolder(USER_ROOT)) return true;
    return Boolean(companyRefs?.has(value));
};

/** Every field of a B2BCompany that holds a document. */
export const COMPANY_DOCUMENT_FIELDS = [
    'acceptanceExecutionDocument', 'gstCertificate', 'companyRegistrationProof', 'cancelledCheque',
    'addressProof', 'bankStatement',
    'authorisedSignatory.identityDocument', 'authorisedSignatory.authorisationDocument',
];

const companyRefsFor = async (userId) => {
    const user = await User.findById(userId).select('role companyId').lean();
    if (user?.role !== 'b2bAdmin' || !user.companyId) return null;
    const company = await B2BCompany.findById(user.companyId).select(COMPANY_DOCUMENT_FIELDS.join(' ')).lean();
    const refs = new Set();
    for (const field of COMPANY_DOCUMENT_FIELDS) {
        const url = field.split('.').reduce((value, key) => value?.[key], company)?.url;
        if (url) refs.add(url);
    }
    return refs;
};

/** Router middleware: replaces stored references in a JSON response with short-lived links. */
export const kycLinks = (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => {
        const text = JSON.stringify(body, req.app.get('json replacer'));
        if (!text || !text.includes(REF_PREFIX)) return json(body);
        const send = (companyRefs) => json(JSON.parse(text.replace(/"(kyc-private:[^"\\]+)"/g, (match, value) =>
            JSON.stringify(mayOpen(req.user, value, companyRefs) ? buildLink(req, value) : ''))));
        // A company's files are its admin's to open, but only the ones its own record points at:
        // a reference typed into some other field of theirs must not turn into a link.
        if (req.user?.role === 'b2bAdmin' && text.includes(`:${COMPANY_ROOT}/`)) {
            companyRefsFor(req.user.id).catch(() => null).then(send);
            return res;
        }
        return send(null);
    };
    next();
};

const isCompanyRef = (value) => Boolean(parseRef(value)?.publicId.startsWith(`${COMPANY_ROOT}/`));

const isAttachedToACompany = (value) =>
    B2BCompany.exists({ $or: COMPANY_DOCUMENT_FIELDS.map((field) => ({ [`${field}.url`]: value })) });

/** The reference inside one of our links. The signature must be ours; the link may have expired. */
const refFromLink = (text) => readToken(text.split(LINK_PATH)[1]?.split('/')[0])?.ref || null;

/**
 * Registration documents are uploaded before there is a company: the applicant gets a link back and
 * posts it with the registration. This swaps those links for the stored references, in place.
 * Only a link we signed is accepted, and only for a file no company holds yet.
 */
const isMediaHostUrl = (value) => {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' && u.hostname === 'res.cloudinary.com';
    } catch {
        return false;
    }
};

export const claimCompanyDocuments = async (docs) => {
    for (const doc of docs) {
        if (!doc || typeof doc !== 'object' || !doc.url) continue;
        const invalid = new ApiError(400, 'One of the documents could not be verified. Please upload it again.');
        if (typeof doc.url !== 'string' || doc.url.startsWith(REF_PREFIX)) throw invalid;
        if (!doc.url.includes(LINK_PATH)) {
            // Uploaded before private storage: only a file on our own media host is accepted, never an outside link.
            if (!isMediaHostUrl(doc.url)) throw invalid;
            continue;
        }
        const ref = refFromLink(doc.url);
        if (!isCompanyRef(ref) || await isAttachedToACompany(ref)) throw invalid;
        doc.url = ref;
    }
};

/**
 * Middleware for the B2B registration-draft endpoints. A draft is resumed days after its files were
 * uploaded, so the links in it are signed again, for as long as no company has claimed the file.
 */
export const draftKycLinks = (req, res, next) => {
    const json = res.json.bind(res);
    res.json = (body) => {
        const docs = body?.data?.data?.docs;
        if (!docs || typeof docs !== 'object') return json(body);
        const clean = JSON.parse(JSON.stringify(body));
        Promise.all(Object.values(clean.data.data.docs).map(async (doc) => {
            const url = doc?.url;
            if (typeof url !== 'string') return;
            const ref = url.startsWith(REF_PREFIX) ? url : (url.includes(LINK_PATH) ? refFromLink(url) : null);
            if (!isCompanyRef(ref) || await isAttachedToACompany(ref)) return;
            doc.url = buildLink(req, ref);
        })).catch(() => null).then(() => json(clean));
        return res;
    };
    next();
};

/**
 * A document value sent back by the vendor's client (e.g. the file it just uploaded, when it submits
 * the B2B application). Our own links become the stored reference again, and only for their own files.
 */
export const kycValueFromClient = (value, vendorId) => {
    const text = String(value || '');
    let candidate = null;
    if (text.startsWith(REF_PREFIX)) candidate = text;
    else if (text.includes(LINK_PATH)) {
        candidate = readToken(text.split(LINK_PATH)[1].split('/')[0])?.ref || '';
    } else return value;

    const ref = parseRef(candidate);
    if (!ref || !isOwnedBy(ref, vendorId)) throw new ApiError(400, 'Invalid document. Please upload the file again.');
    return candidate;
};

const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** GET /api/kyc-files/:token/:name */
export const serveKycFile = async (req, res) => {
    // Lets the migration script tell that this server can show every kind of private file
    res.set('X-Kyc-Files', '2');
    const data = readToken(req.params.token);
    const ref = parseRef(data?.ref);
    if (!ref || !(data.exp > Date.now() / 1000)) {
        return res.status(403).json({ success: false, message: 'This link has expired. Refresh the page and open the document again.' });
    }
    try {
        const source = cloudinary.utils.private_download_url(ref.publicId, ref.format, {
            resource_type: ref.resourceType,
            type: 'authenticated',
            expires_at: Math.floor(Date.now() / 1000) + 120,
        });
        const upstream = await fetch(source);
        if (!upstream.ok || !upstream.body) throw new Error(`Cloudinary answered ${upstream.status}`);

        const ext = (ref.format || path.extname(ref.publicId).slice(1)).toLowerCase();
        // Only PDFs and images are shown in the browser; anything else is always a download
        const inline = Boolean(MIME[ext]) && !req.query.download;
        const name = path.posix.basename(String(req.params.name)).replace(/[^\w.-]/g, '_');
        res.set({
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${name}"`,
            'Cache-Control': 'private, no-store',
            'Cross-Origin-Resource-Policy': 'cross-origin',
        });
        res.removeHeader('Content-Security-Policy');
        const stream = Readable.fromWeb(upstream.body);
        stream.on('error', () => res.destroy());
        return stream.pipe(res);
    } catch (err) {
        console.error('[KYC file] could not be read:', err.message);
        return res.status(502).json({ success: false, message: 'The document could not be opened. Please try again.' });
    }
};

/**
 * An admin-only document value sent back by the admin panel (e.g. the file it just uploaded, when it
 * submits an internal purchase request). Our own link, or the reference itself, becomes the stored
 * reference again, and only for admin-only files. Anything else (an older public URL) is left alone.
 */
export const adminKycValueFromClient = (value) => {
    const text = String(value || '');
    let candidate;
    if (text.startsWith(REF_PREFIX)) candidate = text;
    else if (text.includes(LINK_PATH)) candidate = readToken(text.split(LINK_PATH)[1].split('/')[0])?.ref || '';
    else return value;
    const ref = parseRef(candidate);
    if (!ref || !ref.publicId.startsWith(`${ADMIN_ROOT}/`)) throw new ApiError(400, 'Invalid attachment. Please upload the file again.');
    return candidate;
};

/**
 * An RFQ attachment value sent back by a client (the file it just uploaded, when it creates the RFQ or
 * sends its quote). Our own link, or the reference itself, becomes the stored reference again, and only
 * for RFQ files. Anything else (an older public URL) is left alone.
 */
export const rfqKycValueFromClient = (value) => {
    if (typeof value !== 'string') return value;
    let candidate;
    if (value.startsWith(REF_PREFIX)) candidate = value;
    else if (value.includes(LINK_PATH)) candidate = readToken(value.split(LINK_PATH)[1].split('/')[0])?.ref || '';
    else return value;
    const ref = parseRef(candidate);
    if (!ref || !ref.publicId.startsWith(`${RFQ_ROOT}/`)) throw new ApiError(400, 'Invalid attachment. Please upload the file again.');
    return candidate;
};
export const rfqKycValuesFromClient = (list) => (Array.isArray(list) ? list.map(rfqKycValueFromClient) : list);

/** Private upload for RFQ routes, only when the client asks for it with ?private=1 (HEIC photos stay public: private files cannot be converted for display). */
export const wantsPrivateRfqUpload = (req) =>
    ['1', 'true'].includes(String(req.query?.private || '').toLowerCase())
    && !['heic', 'heif'].includes(path.extname(req.file?.originalname || '').slice(1).toLowerCase());
