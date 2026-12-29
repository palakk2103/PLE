import crypto from 'crypto';
import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import { uploadKycFile } from './kycFiles.service.js';
import { deleteFromCloudinary } from './upload.service.js';
import { KYC_VERSION } from './vendorKyc.service.js';
import { getActiveAgreement } from './vendorAgreement.service.js';
import { mobileView } from './vendorPhoneVerification.service.js';

export const AGREEMENT_KEY = 'vendorAgreement';

/**
 * Per-document verification of a vendor application (KYC specification, section 11).
 *
 * The files stay in the fields registration put them in. `kycReview.docs.<key>` holds only the
 * review of each one: { status, reason, version, reviewedAt, reviewedBy, history }. `version` goes
 * up each time the vendor replaces the file, so a decision always applies to the file that was seen.
 */

export const STATUSES = ['pending', 'verified', 'rejected', 'resubmission_required'];
export const NEEDS_UPLOAD = ['rejected', 'resubmission_required'];

/** Load a vendor with everything the functions below read. */
export const REVIEW_SELECT = '+kyc +kycReview +vendorAgreement';

const COMPANY_LABELS = {
    Proprietorship: { proprietorshipDeclaration: 'Proprietorship Declaration' },
    'Private Limited': { registrationProof: 'Certificate of Incorporation', moa: 'Memorandum of Association (MOA)', aoa: 'Articles of Association (AOA)' },
    'Public Limited': { registrationProof: 'Certificate of Incorporation', moa: 'Memorandum of Association (MOA)', aoa: 'Articles of Association (AOA)' },
    'One Person Company (OPC)': { registrationProof: 'Certificate of Incorporation', moa: 'Memorandum of Association (MOA)', aoa: 'Articles of Association (AOA)' },
    'Hindu Undivided Family (HUF)': { hufDeclaration: 'HUF Declaration / Deed' },
    LLP: { registrationProof: 'LLP Certificate of Incorporation', llpAgreement: 'LLP Agreement' },
    Partnership: { partnershipAgreement: 'Partnership Deed' },
    Other: { registrationProof: 'Business Registration Certificate', businessLetter: 'Letter of Intent / Business Declaration' },
};
const companyLabels = (type) => COMPANY_LABELS[type] || { registrationProof: 'Business Registration Proof' };

const ADDRESS_LABELS = { operating: 'Operating', warehouse: 'Warehouse', dispatch: 'Dispatch' };

const nested = (path, value) => ({ url: value?.url || '', name: value?.name || '', urlPath: `${path}.url`, namePath: `${path}.name` });

/** Every document slot of this vendor's application, with or without a file in it. */
const documentSlots = (vendor, agreement) => {
    const slots = [];
    const add = (key, group, label, file, { optional = false } = {}) => {
        if (optional === 'if-present' && !file.url) return;
        slots.push({ key, group, label, required: !optional, ...file });
    };
    const flat = (urlPath, namePath, url, name) => ({ url: url || '', name: name || '', urlPath, namePath });

    const kyc = vendor.kyc;
    const isV2 = kyc?.version >= KYC_VERSION;
    const company = isV2 ? companyLabels(vendor.businessType) : { registrationProof: 'Business Registration Proof' };

    add('gstCertificate', 'Business', 'GST Registration Certificate',
        flat('gstCertificate', null, vendor.gstCertificate || vendor.documents?.gst || vendor.b2bSellingGstCertificate));

    const registration = flat('registrationProofUrl', 'registrationProofName',
        vendor.registrationProofUrl || vendor.documents?.businessLicense, vendor.registrationProofName);
    if (company.registrationProof) add('registrationProof', 'Business', company.registrationProof, registration);
    else add('registrationProof', 'Business', 'Firm Registration Certificate', registration, { optional: true });

    add('partnershipAgreement', 'Business', company.partnershipAgreement || 'PLE Vendor Contract',
        flat('partnershipAgreementUrl', 'partnershipAgreementName', vendor.partnershipAgreementUrl, vendor.partnershipAgreementName),
        { optional: company.partnershipAgreement ? false : 'if-present' });
    add('businessLetter', 'Business', company.businessLetter || 'Business Letter',
        flat('businessLetterUrl', 'businessLetterName', vendor.businessLetterUrl, vendor.businessLetterName),
        { optional: company.businessLetter ? false : 'if-present' });
    add('msmeCertificate', 'Business', 'MSME Certificate', flat('msmeCertificate', null, vendor.msmeCertificate), { optional: 'if-present' });
    add('identityProof', 'Business', 'Identity Proof', flat('identityProof', null, vendor.identityProof), { optional: 'if-present' });

    if (isV2) {
        add('panCard', 'Business', 'Business PAN card', nested('kyc.panCard', kyc.panCard));
        if (company.proprietorshipDeclaration) {
            add('proprietorshipDeclaration', 'Business', company.proprietorshipDeclaration, nested('kyc.proprietorshipDeclaration', kyc.proprietorshipDeclaration));
        }
        if (company.hufDeclaration) {
            add('hufDeclaration', 'Business', company.hufDeclaration, nested('kyc.hufDeclaration', kyc.hufDeclaration));
        }
        if (kyc.kartaAffidavit?.url) {
            add('kartaAffidavit', 'Business', 'Karta Affidavit / Supporting Statement', nested('kyc.kartaAffidavit', kyc.kartaAffidavit), { optional: true });
        }
        if (company.moa) add('moa', 'Business', company.moa, nested('kyc.moa', kyc.moa));
        if (company.aoa) add('aoa', 'Business', company.aoa, nested('kyc.aoa', kyc.aoa));
        if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(vendor.businessType)) {
            add('boardResolution', 'Business', 'Board Resolution / Company Authorisation', nested('kyc.boardResolution', kyc.boardResolution), { optional: true });
        }
        if (company.llpAgreement) add('llpAgreement', 'Business', company.llpAgreement, nested('kyc.llpAgreement', kyc.llpAgreement));
        if (kyc.vendorContract?.url) add('vendorContract', 'Business', 'PLE Vendor Contract', nested('kyc.vendorContract', kyc.vendorContract), { optional: true });
        if (kyc.tan) add('tanCertificate', 'Business', 'TAN certificate', nested('kyc.tan.certificate', kyc.tan.certificate));
    }

    const bankAccount = (vendor.bankAccounts || []).find((a) => a.proofUrl);
    add('bankProof', 'Bank', 'Bank statement or cancelled cheque',
        flat('bankDetails.bankProofUrl', 'bankDetails.bankProofName',
            vendor.bankDetails?.bankProofUrl || bankAccount?.proofUrl, vendor.bankDetails?.bankProofName || bankAccount?.proofName));

    if (isV2) {
        add('addressProof', 'Addresses', 'Business address proof', nested('kyc.premises.addressProof', kyc.premises?.addressProof));
        if (kyc.premises?.type === 'owned_by_other') {
            add('premisesRightToUse', 'Addresses', 'Proof that the business may use the premises', nested('kyc.premises.rightToUse', kyc.premises.rightToUse), { optional: true });
        }
        (kyc.otherAddresses || []).forEach((a, i) => {
            add(`addressProof_${a.type}`, 'Addresses', `${ADDRESS_LABELS[a.type] || a.type} address proof`, nested(`kyc.otherAddresses.${i}.proof`, a.proof));
        });
        (kyc.partners || []).forEach((p, i) => {
            const roleLabel = vendor.businessType === 'LLP' ? 'Designated Partner' : 'Partner';
            const group = `${roleLabel}: ${p.name}`;
            add(`partner${i}_pan`, group, 'Personal PAN card', nested(`kyc.partners.${i}.panCard`, p.panCard));
            if (p.idProofType !== 'PAN Card') {
                add(`partner${i}_id`, group, `Identity proof (${p.idProofType})`, nested(`kyc.partners.${i}.idProof`, p.idProof));
            }
            if (p.consentDoc?.url) {
                add(`partner${i}_consent`, group, 'Consent to Act', nested(`kyc.partners.${i}.consentDoc`, p.consentDoc), { optional: true });
            }
        });
        if (kyc.soleMember) {
            const group = `Sole Member: ${kyc.soleMember.name}`;
            add('soleMember_pan', group, 'Personal PAN card', nested('kyc.soleMember.panCard', kyc.soleMember.panCard));
            if (kyc.soleMember.idProofType !== 'PAN Card') {
                add('soleMember_id', group, `Identity proof (${kyc.soleMember.idProofType})`, nested('kyc.soleMember.idProof', kyc.soleMember.idProof));
            }
        }
        if (kyc.nominee) {
            const group = `Nominee: ${kyc.nominee.name}`;
            add('nominee_pan', group, 'Personal PAN card', nested('kyc.nominee.panCard', kyc.nominee.panCard));
            if (kyc.nominee.idProofType !== 'PAN Card') {
                add('nominee_id', group, `Identity proof (${kyc.nominee.idProofType})`, nested('kyc.nominee.idProof', kyc.nominee.idProof));
            }
            add('nominee_consent', group, 'Nominee Prior Written Consent', nested('kyc.nominee.consentDoc', kyc.nominee.consentDoc));
        }
        if (kyc.karta) {
            const group = `Karta: ${kyc.karta.name}`;
            add('karta_pan', group, 'Personal PAN card', nested('kyc.karta.panCard', kyc.karta.panCard));
            if (kyc.karta.idProofType !== 'PAN Card') {
                add('karta_id', group, `Identity proof (${kyc.karta.idProofType})`, nested('kyc.karta.idProof', kyc.karta.idProof));
            }
        }
        (kyc.directors || []).forEach((d, i) => {
            if (d.sameAsSoleMember) return;
            const group = `Director: ${d.name}`;
            add(`director${i}_pan`, group, 'Personal PAN card', nested(`kyc.directors.${i}.panCard`, d.panCard));
            if (d.idProofType !== 'PAN Card') {
                add(`director${i}_id`, group, `Identity proof (${d.idProofType})`, nested(`kyc.directors.${i}.idProof`, d.idProof));
            }
        });
        (kyc.representatives || []).forEach((r, i) => {
            const group = `Representative: ${r.name}`;
            const isLinked = Boolean(r.isExistingPartner || r.isExistingDirector || r.isExistingSoleMember || r.isExistingKarta);
            if (!isLinked) {
                add(`rep${i}_pan`, group, 'Personal PAN card', nested(`kyc.representatives.${i}.panCard`, r.panCard));
                if (r.idProofType !== 'PAN Card') {
                    add(`rep${i}_id`, group, `Identity proof (${r.idProofType})`, nested(`kyc.representatives.${i}.idProof`, r.idProof));
                }
            }
            const isProprietor = (r.relationship || r.designation) === 'Proprietor';
            const needsAuth = !isLinked && (
                ['Employee', 'Authorised Representative'].includes(r.designation)
                || ['Employee', 'Authorised Representative', 'Other'].includes(r.relationship)
            );
            add(`rep${i}_association`, group, 'Proof of association', nested(`kyc.representatives.${i}.associationProof`, r.associationProof),
                { optional: isProprietor || isLinked });
            if (r.poaaProof?.url) {
                add(`rep${i}_poaa`, group, 'Proof of Authority to Act (POAA)', nested(`kyc.representatives.${i}.poaaProof`, r.poaaProof), { optional: true });
            }
            add(`rep${i}_authority`, group, 'Proof of authority', nested(`kyc.representatives.${i}.authorityProof`, r.authorityProof),
                { optional: !needsAuth });
        });
    }

    // Listed once there is something to sign, or something already signed
    if (agreement || vendor.vendorAgreement?.file?.url) {
        add(AGREEMENT_KEY, 'Agreement', 'Signed PLE Vendor Agreement', nested('vendorAgreement.file', vendor.vendorAgreement?.file));
    }

    return slots.map((slot) => {
        const review = vendor.kycReview?.docs?.[slot.key] || {};
        return {
            ...slot,
            status: review.status || 'pending',
            reason: review.reason || '',
            version: review.version || 0,
            reviewedAt: review.reviewedAt || null,
            history: review.history || [],
        };
    });
};

/** What stops this application from being approved, as far as document review goes. */
export const documentReviewProblems = async (vendor) => {
    const agreement = await getActiveAgreement();
    const slots = documentSlots(vendor, agreement);
    const waiting = slots.filter((s) => NEEDS_UPLOAD.includes(s.status)).map((s) => s.label);
    const unchecked = slots.filter((s) => s.url && s.status === 'pending').map((s) => s.label);
    const problems = [];
    if (mobileView(vendor)?.verified === false) problems.push('the vendor has not verified their mobile number yet');
    if (agreement && slots.some((s) => s.key === AGREEMENT_KEY && !s.url && !NEEDS_UPLOAD.includes(s.status))) {
        problems.push('the vendor has not signed the PLE Vendor Agreement yet');
    }
    if (waiting.length) problems.push(`waiting for the vendor to upload again: ${waiting.join(', ')}`);
    if (unchecked.length) problems.push(`these documents have not been verified yet: ${unchecked.join(', ')}`);
    return problems;
};

const newReference = () => `PLE-VR-${new Date().getFullYear()}-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
export { newReference as newApplicationReference };

/** The application's reference number. Vendors who registered before there was one get it on first use. */
export const ensureApplicationReference = async (vendor) => {
    if (vendor.applicationRef) return vendor.applicationRef;
    await Vendor.updateOne({ _id: vendor._id, applicationRef: { $in: [null, ''] } }, { $set: { applicationRef: newReference() } });
    const fresh = await Vendor.findById(vendor._id).select('applicationRef').lean();
    vendor.applicationRef = fresh?.applicationRef;
    return vendor.applicationRef;
};

/** Admin view: includes the files (stored references become short-lived links on the way out). */
export const adminReviewView = async (vendor) => {
    const agreement = await getActiveAgreement();
    const signed = vendor.vendorAgreement?.file?.url ? vendor.vendorAgreement : null;
    return {
    agreement: signed ? {
        method: signed.method,
        signer: signed.signer || null,
        signedAt: signed.signedAt,
        version: signed.version,
        currentVersion: agreement?.version || null,
        // the exact agreement file that was on offer when they signed
        file: signed.agreementFileRef || '',
    } : null,
    referenceNumber: await ensureApplicationReference(vendor),
    applicationStatus: vendor.status,
    emailVerified: Boolean(vendor.isVerified),
    mobile: mobileView(vendor),
    documentsDeletedAt: vendor.kycDocumentsDeletedAt || null,
    canReview: ['pending', 'rejected', 'approved'].includes(vendor.status),
    documents: documentSlots(vendor, agreement).map(({ urlPath: _u, namePath: _n, url, name, history, ...doc }) => ({
        ...doc,
        file: url ? { url, name } : null,
        history: history.map((h) => ({ url: h.url, name: h.name, status: h.status, reason: h.reason, replacedAt: h.replacedAt })),
    })),
    };
};

/** Applicant view: statuses and reasons only, never the files themselves. */
export const applicantView = async (vendor, linkFor = () => '') => {
    const pending = vendor.status === 'pending';
    const agreement = pending ? await getActiveAgreement() : null;
    const slots = pending ? documentSlots(vendor, agreement) : [];
    const signing = agreement && slots.find((s) => s.key === AGREEMENT_KEY);
    return {
        agreement: signing ? {
            id: String(agreement._id),
            title: agreement.title,
            version: agreement.version,
            url: linkFor(agreement.fileRef),
            status: signing.url || NEEDS_UPLOAD.includes(signing.status) ? signing.status : 'not_signed',
            reason: NEEDS_UPLOAD.includes(signing.status) ? signing.reason : '',
            canSign: !signing.url || NEEDS_UPLOAD.includes(signing.status),
        } : null,
        referenceNumber: await ensureApplicationReference(vendor),
        applicationStatus: vendor.status,
        emailVerified: Boolean(vendor.isVerified),
        mobile: pending ? mobileView(vendor) : null,
        storeName: vendor.storeName,
        remark: vendor.status === 'rejected' ? (vendor.verificationRemark || vendor.suspensionReason || '') : '',
        documents: pending
            ? slots
                // the agreement has its own place on the page
                .filter((s) => s.key !== AGREEMENT_KEY && (s.url || NEEDS_UPLOAD.includes(s.status)))
                .map((s) => ({
                    key: s.key,
                    group: s.group,
                    label: s.label,
                    status: s.status,
                    reason: NEEDS_UPLOAD.includes(s.status) ? s.reason : '',
                    canUpload: NEEDS_UPLOAD.includes(s.status),
                }))
            : [],
    };
};

const versionFilter = (key, version) => ({ [`kycReview.docs.${key}.version`]: version ? version : { $in: [null, 0] } });

/** An admin's decision on one document. Returns the slot as it was decided on. */
export const decideDocument = async (vendor, key, { status, reason, version }, adminId) => {
    if (!STATUSES.includes(status)) throw new ApiError(400, `Status must be one of: ${STATUSES.join(', ')}`);
    const slot = documentSlots(vendor, await getActiveAgreement()).find((s) => s.key === key);
    if (!slot) throw new ApiError(404, 'This application has no such document.');
    if (!['pending', 'rejected', 'approved'].includes(vendor.status)) throw new ApiError(400, 'Documents can only be reviewed while the application is pending, rejected or approved.');

    const note = String(reason || '').trim();
    if (NEEDS_UPLOAD.includes(status)) {
        if (!note) throw new ApiError(400, 'Write the reason. The vendor will see it.');
        if (note.length > 500) throw new ApiError(400, 'Keep the reason under 500 characters.');
    }
    if (!slot.url && ['verified', 'rejected'].includes(status)) throw new ApiError(400, 'No file has been uploaded for this document.');

    const seen = Number(version);
    const stale = () => new ApiError(409, 'The vendor has replaced this document since you opened it. Check the new file first.');
    if (!Number.isInteger(seen) || seen !== slot.version) throw stale();

    const base = `kycReview.docs.${key}`;
    const result = await Vendor.updateOne(
        { _id: vendor._id, status: vendor.status, ...versionFilter(key, seen) },
        { $set: {
            [`${base}.status`]: status,
            [`${base}.reason`]: NEEDS_UPLOAD.includes(status) ? note : '',
            [`${base}.version`]: seen,
            [`${base}.reviewedAt`]: new Date(),
            [`${base}.reviewedBy`]: adminId,
        } },
    );
    if (!result.matchedCount) throw stale();
    return { ...slot, status, reason: note };
};

/**
 * Puts the vendor's file in place: a replacement for a document the admin sent back, or the signed
 * agreement (which is also open while nothing has been signed yet). `details` is stored with the agreement.
 */
export const replaceDocument = async (vendor, key, file, details = {}) => {
    const agreement = key === AGREEMENT_KEY ? await getActiveAgreement() : null;
    const slot = documentSlots(vendor, agreement).find((s) => s.key === key);
    if (!slot) throw new ApiError(404, 'This application has no such document.');
    const closed = () => new ApiError(409, 'This document is not waiting for a new upload. Refresh the page to see its status.');
    const firstSignature = key === AGREEMENT_KEY && !slot.url && !NEEDS_UPLOAD.includes(slot.status);
    if (vendor.status !== 'pending' || !(firstSignature || NEEDS_UPLOAD.includes(slot.status))) throw closed();

    const uploaded = await uploadKycFile(file.path, vendor._id, 'resubmitted');
    const base = `kycReview.docs.${key}`;
    const set = {
        [slot.urlPath]: uploaded.url,
        [`${base}.status`]: 'pending',
        [`${base}.reason`]: '',
        [`${base}.version`]: slot.version + 1,
    };
    if (slot.namePath) set[slot.namePath] = file.originalname;
    if (key === AGREEMENT_KEY) {
        for (const [field, value] of Object.entries(details)) set[`vendorAgreement.${field}`] = value;
    }
    if (key === 'registrationProof') set.registrationProofUploadedAt = new Date();
    if (key === 'businessLetter') set.businessLetterUploadedAt = new Date();
    if (key === 'partnershipAgreement') set.partnershipAgreementUploadedAt = new Date();

    const options = {};
    if (key === 'bankProof') {
        set['bankDetails.bankProofUploadedAt'] = new Date();
        // bankDetails mirrors the payout account that holds this proof; keep the two the same
        if (slot.url && (vendor.bankAccounts || []).some((a) => a.proofUrl === slot.url)) {
            Object.assign(set, {
                'bankAccounts.$[acc].proofUrl': uploaded.url,
                'bankAccounts.$[acc].proofName': file.originalname,
                'bankAccounts.$[acc].proofUploadedAt': new Date(),
            });
            options.arrayFilters = [{ 'acc.proofUrl': slot.url }];
        }
    }

    let result;
    try {
        result = await Vendor.updateOne(
            {
                _id: vendor._id,
                status: 'pending',
                ...(firstSignature ? { [slot.urlPath]: { $in: [null, ''] } } : { [`${base}.status`]: { $in: NEEDS_UPLOAD } }),
                ...versionFilter(key, slot.version),
            },
            {
                $set: set,
                // The earlier file is kept, so the admin can see what was sent back and why
                ...(firstSignature ? {} : { $push: { [`${base}.history`]: { url: slot.url, name: slot.name, status: slot.status, reason: slot.reason, replacedAt: new Date() } } }),
            },
            options,
        );
    } finally {
        if (!result?.matchedCount) await deleteFromCloudinary(uploaded.publicId).catch(() => {});
    }
    if (!result.matchedCount) throw closed();
    return slot;
};


/** The single-file registration documents a vendor can add from the account pages. */
const FLAT_DOCUMENTS = {
    gstCertificate: { label: 'GST Registration Certificate', urlPath: 'gstCertificate' },
    msmeCertificate: { label: 'MSME Certificate', urlPath: 'msmeCertificate' },
    identityProof: { label: 'Identity Proof', urlPath: 'identityProof' },
    registrationProof: { label: 'Business Registration Proof', urlPath: 'registrationProofUrl', namePath: 'registrationProofName', atPath: 'registrationProofUploadedAt' },
    partnershipAgreement: { label: 'PLE Vendor Contract / Partnership Deed', urlPath: 'partnershipAgreementUrl', namePath: 'partnershipAgreementName', atPath: 'partnershipAgreementUploadedAt' },
    businessLetter: { label: 'Business Letter', urlPath: 'businessLetterUrl', namePath: 'businessLetterName', atPath: 'businessLetterUploadedAt' },
};
export const SUBMITTABLE_DOCUMENTS = Object.keys(FLAT_DOCUMENTS);

/**
 * Registration documents are final. A vendor can put a file in an empty slot, or replace one that PLE
 * sent back; anything else is refused. Never deletes: the earlier file stays in the document's history.
 * Load the vendor with REVIEW_SELECT.
 */
export const submitDocument = async (vendor, key, file, extra = {}) => {
    if (key === AGREEMENT_KEY || key === 'bankProof') throw new ApiError(400, 'This document cannot be uploaded here.');
    if (!['pending', 'approved'].includes(vendor.status)) throw new ApiError(403, 'Documents cannot be uploaded for this account.');

    const flat = FLAT_DOCUMENTS[key];
    const review = vendor.kycReview?.docs?.[key] || {};
    const slot = documentSlots(vendor, null).find((s) => s.key === key) || (flat && {
        key, label: flat.label, url: '', name: '', urlPath: flat.urlPath, namePath: flat.namePath || null,
        status: review.status || 'pending', reason: '', version: review.version || 0,
    });
    if (!slot) throw new ApiError(404, 'This account has no such document.');
    const cfg = { urlPath: slot.urlPath, namePath: slot.namePath, atPath: flat?.atPath };
    const firstUpload = !slot.url;
    if (!firstUpload && !NEEDS_UPLOAD.includes(slot.status)) {
        throw new ApiError(409, `The ${slot.label} was submitted at registration and cannot be changed or deleted. If it is wrong, contact PLE support and they will ask you to upload it again.`);
    }

    const uploaded = await uploadKycFile(file.path, vendor._id, firstUpload ? 'registration' : 'resubmitted');
    const base = `kycReview.docs.${key}`;
    const set = {
        [cfg.urlPath]: uploaded.url,
        [`${base}.status`]: 'pending',
        [`${base}.reason`]: '',
        [`${base}.version`]: slot.version + 1,
    };
    if (cfg.namePath) set[cfg.namePath] = file.originalname;
    if (cfg.atPath) set[cfg.atPath] = new Date();
    Object.assign(set, extra);

    let result;
    try {
        result = await Vendor.updateOne(
            {
                _id: vendor._id,
                status: { $in: ['pending', 'approved'] },
                ...(firstUpload ? { [cfg.urlPath]: { $in: [null, ''] } } : { [`${base}.status`]: { $in: NEEDS_UPLOAD } }),
                ...versionFilter(key, slot.version),
            },
            {
                $set: set,
                ...(firstUpload ? {} : { $push: { [`${base}.history`]: { url: slot.url, name: slot.name, status: slot.status, reason: slot.reason, replacedAt: new Date() } } }),
            },
        );
    } finally {
        if (!result?.matchedCount) await deleteFromCloudinary(uploaded.publicId).catch(() => {});
    }
    if (!result.matchedCount) throw new ApiError(409, 'This document is not waiting for a new upload. Refresh the page to see its status.');
    return slot;
};


/** Every registration document the vendor has on file or still has to give, for the account's Documents page. */
export const vendorDocumentsView = async (vendor) => {
    const agreement = vendor.status === 'pending' ? await getActiveAgreement() : null;
    return documentSlots(vendor, agreement)
        .filter((s) => s.key !== AGREEMENT_KEY && s.key !== 'bankProof')
        .map((s) => ({
            key: s.key,
            group: s.group,
            label: s.label,
            required: s.required,
            file: s.url ? { url: s.url, name: s.name } : null,
            status: s.url ? s.status : 'missing',
            reason: NEEDS_UPLOAD.includes(s.status) ? s.reason : '',
            // Only an empty slot or one PLE sent back can take a file; everything else is final
            canUpload: !s.url || NEEDS_UPLOAD.includes(s.status),
        }));
};


/** The fields kycGateProblems reads. */
export const KYC_GATE_SELECT = 'businessType kyc kycReview gstCertificate msmeCertificate identityProof registrationProofUrl registrationProofName partnershipAgreementUrl partnershipAgreementName businessLetterUrl businessLetterName documents b2bSellingGstCertificate';

/**
 * Registration documents an approved vendor still has to upload (or upload again after PLE sent them back).
 * Until this is empty the vendor can only reach their Documents page.
 */
export const kycGateProblems = (vendor) => documentSlots(vendor, null)
    .filter((s) => s.key !== AGREEMENT_KEY && s.key !== 'bankProof'
        && ((s.required && !s.url) || NEEDS_UPLOAD.includes(s.status)))
    .map((s) => ({ key: s.key, label: s.label, reason: NEEDS_UPLOAD.includes(s.status) ? s.reason : '' }));
