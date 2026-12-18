import ApiError from '../utils/ApiError.js';
import { uploadKycFile } from './kycFiles.service.js';
import Category from '../models/Category.model.js';

/**
 * What a vendor must submit at registration (PLE Vendor Registration & KYC specification).
 * The web form and the Vendor app mirror these rules in their own `vendorKycRules.js`;
 * this file is the one that is enforced.
 */

export const KYC_VERSION = 2;

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const TAN = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE = /^[1-9]\d{5}$/;

export const PREMISES_TYPES = ['rented', 'company_owned', 'leased_commercial', 'owned_by_other'];
export const OTHER_ADDRESS_TYPES = { operating: 'Operating', warehouse: 'Warehouse', dispatch: 'Dispatch' };
export const DESIGNATIONS = ['Director', 'Partner', 'Proprietor', 'Owner', 'Employee', 'Authorised Representative'];
// The identity proof is chosen from these; the Aadhaar card is asked for separately (see aadhaarLast4)
export const ID_PROOF_TYPES = ['Voter ID', 'Passport', 'Driving Licence'];
export const MAX_REPRESENTATIVES = 5;

/** Company documents per business constitution: multipart field -> label. All are required. */
const entityDocuments = (businessType) => {
    switch (businessType) {
        case 'Private Limited':
        case 'Public Limited':
            return { registrationProof: 'Certificate of Incorporation', moa: 'Memorandum of Association (MOA)', aoa: 'Articles of Association (AOA)' };
        case 'LLP':
            return { registrationProof: 'LLP Certificate of Incorporation', llpAgreement: 'LLP Agreement' };
        case 'Partnership': // the Firm Registration Certificate is only given if the firm is registered
            return { partnershipAgreement: 'Partnership Deed' };
        case 'Other':
            return { registrationProof: 'Business Registration Certificate', businessLetter: 'signed Letter of Intent / Business Declaration' };
        default:
            return { registrationProof: 'Business Registration Proof' };
    }
};

// A director, partner, proprietor or owner may sign by virtue of the role; anyone else needs proof of authority
const needsAuthorityProof = (designation) => ['Employee', 'Authorised Representative'].includes(designation);
// A proprietor is the business, so there is no separate relationship to prove
const needsAssociationProof = (designation) => designation !== 'Proprietor';

const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const phone = (v) => text(v).replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
const isTrue = (v) => v === true || v === 'true';
const fail = (message) => { throw new ApiError(400, message); };

const parseList = (raw, what) => {
    if (raw === undefined || raw === '') return [];
    try {
        const list = JSON.parse(raw);
        if (Array.isArray(list) && list.every((x) => x && typeof x === 'object')) return list;
    } catch { /* handled below */ }
    return fail(`The ${what} could not be read. Please fill them in again.`);
};

/**
 * Validates a registration's KYC fields and files. Throws a 400 describing the first problem.
 * Run it before anything is uploaded, so a rejected form leaves no files behind in storage.
 */
export const parseRegistrationKyc = (body, files = {}) => {
    const has = (field) => Boolean(files[field]?.[0]);

    if (Number(body.kycVersion) !== KYC_VERSION) {
        fail('Vendor registration now asks for more details and documents. Please update the app, or register on our website.');
    }

    const businessType = body.businessType;
    if (!businessType) fail('Select your business constitution.');
    if (!PAN.test(text(body.panNumber).toUpperCase())) fail('Enter a valid PAN, for example ABCDE1234F.');

    const alternatePhone = phone(body.alternatePhone);
    if (alternatePhone && !/^\d{10}$/.test(alternatePhone)) fail('Alternate contact number must be 10 digits, or leave it empty.');

    if (!has('panCard')) fail('Please upload the business PAN card.');
    for (const [field, label] of Object.entries(entityDocuments(businessType))) {
        if (!has(field)) fail(`Please upload the ${label}.`);
    }

    const tanApplicable = isTrue(body.tanApplicable);
    const tanNumber = text(body.tanNumber).toUpperCase();
    if (tanApplicable) {
        if (!TAN.test(tanNumber)) fail('Enter a valid TAN, for example ABCD12345E.');
        if (!has('tanCertificate')) fail('Please upload the TAN certificate.');
    }

    if (!text(body.businessAddress) || !text(body.city) || !text(body.state)) fail('Enter the business address, city and state.');
    if (!PINCODE.test(text(body.pincode))) fail('Enter a valid 6-digit PIN code for the business address.');
    if (!PREMISES_TYPES.includes(body.premisesType)) fail('Select the type of business premises.');
    if (!has('addressProof')) fail('Please upload the business address proof.');

    const seenTypes = new Set();
    const otherAddresses = parseList(body.otherAddresses, 'additional addresses').map((a) => {
        const label = OTHER_ADDRESS_TYPES[a.type];
        if (!label || seenTypes.has(a.type)) fail('The additional addresses could not be read. Please fill them in again.');
        seenTypes.add(a.type);
        const out = { type: a.type, street: text(a.street, 300), city: text(a.city), state: text(a.state), pincode: text(a.pincode) };
        if (!out.street || !out.city || !out.state) fail(`Enter the ${label.toLowerCase()} address, city and state.`);
        if (!PINCODE.test(out.pincode)) fail(`Enter a valid 6-digit PIN code for the ${label.toLowerCase()} address.`);
        if (!has(`addressProof_${a.type}`)) fail(`Please upload the proof for the ${label.toLowerCase()} address.`);
        return out;
    });

    const rawReps = parseList(body.representatives, 'representative details');
    if (!rawReps.length) fail('Add at least one authorised representative.');
    if (rawReps.length > MAX_REPRESENTATIVES) fail(`You can add up to ${MAX_REPRESENTATIVES} representatives.`);
    const representatives = rawReps.map((r, i) => {
        const who = `Representative ${i + 1}`;
        const out = {
            name: text(r.name, 100),
            designation: text(r.designation),
            email: text(r.email).toLowerCase(),
            phone: phone(r.phone),
            panNumber: text(r.panNumber).toUpperCase(),
            idProofType: text(r.idProofType),
            // Only the last four digits are kept; the full number is never stored
            aadhaarLast4: text(r.aadhaarLast4, 20),
        };
        if (out.name.length < 2) fail(`${who}: enter the full legal name.`);
        if (!DESIGNATIONS.includes(out.designation)) fail(`${who}: select the designation.`);
        if (!EMAIL.test(out.email)) fail(`${who}: enter a valid email address.`);
        if (!/^\d{10}$/.test(out.phone)) fail(`${who}: enter a 10-digit mobile number.`);
        if (!PAN.test(out.panNumber)) fail(`${who}: enter a valid personal PAN.`);
        if (!ID_PROOF_TYPES.includes(out.idProofType)) fail(`${who}: select the type of identity proof.`);
        if (!/^\d{4}$/.test(out.aadhaarLast4)) fail(`${who}: enter the last 4 digits of the Aadhaar number.`);
        if (!has(`rep${i}_aadhaar`)) fail(`${who}: please upload the Aadhaar card.`);
        if (!has(`rep${i}_pan`)) fail(`${who}: please upload the personal PAN card.`);
        if (!has(`rep${i}_id`)) fail(`${who}: please upload the identity proof.`);
        if (needsAssociationProof(out.designation) && !has(`rep${i}_association`)) fail(`${who}: please upload proof of association with the business.`);
        if (needsAuthorityProof(out.designation) && !has(`rep${i}_authority`)) fail(`${who}: please upload proof of authority to act for the business.`);
        return out;
    });

    if (!isTrue(body.declareAccurate)) fail('Please confirm that the submitted information is accurate.');
    if (!isTrue(body.declareAuthentic)) fail('Please accept the product authenticity declaration.');
    if (!isTrue(body.acceptPolicies)) fail('Please accept the PLE vendor policies.');

    return {
        alternatePhone,
        tan: tanApplicable ? { number: tanNumber } : undefined,
        premisesType: body.premisesType,
        otherAddresses,
        representatives,
    };
};

const splitList = (raw) => {
    const seen = new Map();
    for (const item of String(raw ?? '').split(/[\n,]/)) {
        const value = item.trim().replace(/\s+/g, ' ');
        if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
    }
    return [...seen.values()];
};

/**
 * Product categories (names, one per line, from the store's own main categories) and the brands the
 * vendor sells (free text, comma separated, optional).
 */
export const parseSellingInfo = async (body) => {
    const available = await Category.find({
        isActive: true,
        parentId: null,
        $or: [{ status: 'approved' }, { status: { $exists: false } }],
    }).select('name').lean();
    const byName = new Map(available.map((c) => [String(c.name).trim().toLowerCase(), c.name]));

    const categories = [...new Set(String(body.sellingCategories ?? '').split('\n').map((n) => n.trim()).filter(Boolean)
        .map((n) => byName.get(n.toLowerCase()) || fail(`"${n.slice(0, 80)}" is not one of our product categories. Refresh the page and select again.`)))];
    if (available.length && !categories.length) fail('Select at least one product category that you sell.');

    const brands = splitList(body.sellingBrands);
    if (brands.length > 50) fail('You can list up to 50 brands.');
    if (brands.some((b) => b.length > 80)) fail('Keep each brand name under 80 characters.');
    return { categories, brands };
};

/** Uploads the KYC files privately and returns the `kyc` block to store on the vendor. */
export const uploadRegistrationKyc = async (parsed, files, vendorId, businessType) => {
    const store = async (field, folder) => {
        const file = files[field]?.[0];
        if (!file) return undefined;
        const uploaded = await uploadKycFile(file.path, vendorId, folder);
        return { url: uploaded.url, name: file.originalname };
    };
    const docs = entityDocuments(businessType);
    const storeIfApplies = (field, folder) => (docs[field] ? store(field, folder) : undefined);

    const [panCard, addressProof, premisesRightToUse, moa, aoa, llpAgreement, tanCertificate, otherAddresses, representatives] = await Promise.all([
        store('panCard', 'pan'),
        store('addressProof', 'address'),
        store('premisesRightToUse', 'address'),
        storeIfApplies('moa', 'company'),
        storeIfApplies('aoa', 'company'),
        storeIfApplies('llpAgreement', 'company'),
        parsed.tan ? store('tanCertificate', 'tan') : undefined,
        Promise.all(parsed.otherAddresses.map(async (a) => ({ ...a, proof: await store(`addressProof_${a.type}`, 'address') }))),
        Promise.all(parsed.representatives.map(async (r, i) => {
            const [panCardFile, idProof, aadhaarCard, associationProof, authorityProof] = await Promise.all([
                store(`rep${i}_pan`, 'representatives'),
                store(`rep${i}_id`, 'representatives'),
                store(`rep${i}_aadhaar`, 'representatives'),
                store(`rep${i}_association`, 'representatives'),
                store(`rep${i}_authority`, 'representatives'),
            ]);
            return { ...r, panCard: panCardFile, idProof, aadhaarCard, associationProof, authorityProof };
        })),
    ]);

    return {
        version: KYC_VERSION,
        alternatePhone: parsed.alternatePhone,
        panCard,
        tan: parsed.tan ? { ...parsed.tan, certificate: tanCertificate } : undefined,
        moa,
        aoa,
        llpAgreement,
        premises: { type: parsed.premisesType, addressProof, rightToUse: premisesRightToUse },
        otherAddresses,
        representatives,
        selling: parsed.selling,
        declarations: { accurate: true, productAuthenticity: true, vendorPolicies: true, acceptedAt: new Date() },
    };
};

/** Labels of the registration documents this vendor still lacks. Needs the vendor loaded with `+kyc`. */
export const missingRegistrationDocuments = (vendor) => {
    const missing = [];
    if (!(vendor.gstCertificate || vendor.b2bSellingGstCertificate || vendor.documents?.gst)) missing.push('GST certificate');
    if (!(vendor.bankDetails?.bankProofUrl || (vendor.bankAccounts || []).some((a) => a.proofUrl))) missing.push('bank proof (cancelled cheque or bank statement)');

    const kyc = vendor.kyc;
    if (!(kyc?.version >= KYC_VERSION)) {
        // Registered on the older, shorter form
        if (!(vendor.registrationProofUrl || vendor.documents?.businessLicense)) missing.push('business registration proof');
        return missing;
    }

    const stored = {
        registrationProof: vendor.registrationProofUrl,
        partnershipAgreement: vendor.partnershipAgreementUrl,
        businessLetter: vendor.businessLetterUrl,
        moa: kyc.moa?.url,
        aoa: kyc.aoa?.url,
        llpAgreement: kyc.llpAgreement?.url,
    };
    if (!kyc.panCard?.url) missing.push('business PAN card');
    for (const [field, label] of Object.entries(entityDocuments(vendor.businessType))) {
        if (!stored[field]) missing.push(label);
    }
    if (!kyc.premises?.addressProof?.url) missing.push('business address proof');
    if (!kyc.representatives?.length) missing.push('authorised representative details');
    (kyc.representatives || []).forEach((r) => {
        if (!r.aadhaarCard?.url) missing.push(`Aadhaar card of ${r.name}`);
    });
    return missing;
};
