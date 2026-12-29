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

export const PREMISES_TYPES = [
    'owned',
    'rented_leased',
    'shared',
    'virtual_office',
    'other',
    // Legacy values kept for backwards compatibility
    'rented',
    'company_owned',
    'leased_commercial',
    'owned_by_other',
];
export const OTHER_ADDRESS_TYPES = { operating: 'Operating', warehouse: 'Warehouse', dispatch: 'Dispatch' };
export const DESIGNATIONS = ['Director', 'Partner', 'Proprietor', 'Owner', 'Employee', 'Authorised Representative'];
export const RELATIONSHIPS = ['Proprietor', 'Employee', 'Authorised Representative', 'Other'];
export const ID_PROOF_TYPES = ['PAN Card', 'Driving Licence', 'Voter ID Card', 'Passport', 'Voter ID'];
export const MAX_REPRESENTATIVES = 5;

/** Company documents per business constitution: multipart field -> label. All are required. */
const entityDocuments = (businessType) => {
    switch (businessType) {
        case 'Proprietorship':
            return { proprietorshipDeclaration: 'Proprietorship Declaration' };
        case 'Private Limited':
        case 'Public Limited':
        case 'One Person Company (OPC)':
            return { registrationProof: 'Certificate of Incorporation', moa: 'Memorandum of Association (MOA)', aoa: 'Articles of Association (AOA)' };
        case 'Hindu Undivided Family (HUF)':
            return { hufDeclaration: 'HUF Declaration / Deed' };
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
const needsAuthorityProof = (designation, relationship) =>
    ['Employee', 'Authorised Representative'].includes(designation)
    || ['Employee', 'Authorised Representative', 'Other'].includes(relationship);
// A proprietor is the business, so there is no separate relationship to prove
const needsAssociationProof = (designation, relationship) =>
    relationship ? relationship !== 'Proprietor' : designation !== 'Proprietor';

const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const phone = (v) => text(v).replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
const isTrue = (v) => v === true || v === 'true';
const fail = (message) => { throw new ApiError(400, message); };

const parseObject = (raw, what) => {
    if (raw === undefined || raw === '') return null;
    try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
    } catch { /* handled below */ }
    return fail(`The ${what} could not be read. Please fill them in again.`);
};

const isAdult = (dobStr) => {
    const d = new Date(dobStr);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    let age = now.getFullYear() - d.getFullYear();
    const m = now.getMonth() - d.getMonth();
    if (m < 0 || (m === 0 && now.getDate() < d.getDate())) age -= 1;
    return age >= 18;
};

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

    let llpin = '';
    let cin = '';
    let dateOfIncorporation = '';
    let listingStatus = '';
    let stockExchange = '';
    let scripCode = '';
    if (businessType === 'LLP') {
        llpin = text(body.llpin, 20).toUpperCase();
        if (!llpin || llpin.length < 6) fail('Enter a valid LLPIN.');
        dateOfIncorporation = text(body.dateOfIncorporation, 30);
        if (!dateOfIncorporation || Number.isNaN(Date.parse(dateOfIncorporation))) {
            fail('Enter a valid Date of Incorporation for the LLP.');
        }
    }
    if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType)) {
        cin = text(body.cin, 25).toUpperCase();
        if (!/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(cin)) {
            fail('Enter a valid 21-character CIN, for example U26209KA2025PTC212469.');
        }
        dateOfIncorporation = text(body.dateOfIncorporation, 30);
        if (!dateOfIncorporation || Number.isNaN(Date.parse(dateOfIncorporation))) {
            fail('Enter a valid Date of Incorporation.');
        }
        if (businessType === 'Public Limited') {
            listingStatus = text(body.listingStatus, 20);
            if (!['Listed', 'Unlisted'].includes(listingStatus)) {
                fail('Select the Listing Status (Listed or Unlisted).');
            }
            if (listingStatus === 'Listed') {
                stockExchange = text(body.stockExchange, 80);
                scripCode = text(body.scripCode, 40).toUpperCase();
                if (!stockExchange) fail('Enter the Stock Exchange for the listed company.');
                if (!scripCode) fail('Enter the Scrip Code for the listed company.');
            }
        }
    }

    let soleMember = undefined;
    let nominee = undefined;
    if (businessType === 'One Person Company (OPC)') {
        const rawMember = parseObject(body.soleMember, 'sole member details');
        if (!rawMember) fail('Enter the Sole Member details.');
        soleMember = {
            name: text(rawMember.name, 100),
            capacity: text(rawMember.capacity, 80) || 'Sole Member / Subscriber',
            email: text(rawMember.email).toLowerCase(),
            phone: phone(rawMember.phone),
            panNumber: text(rawMember.panNumber).toUpperCase(),
            idProofType: text(rawMember.idProofType),
            dateOfBirth: text(rawMember.dateOfBirth, 30),
            residentialAddress: text(rawMember.residentialAddress, 300),
            shareholding: text(rawMember.shareholding, 120),
            memberDeclaration: isTrue(rawMember.memberDeclaration),
        };
        if (soleMember.name.length < 2) fail('Sole Member: enter the full legal name.');
        if (!EMAIL.test(soleMember.email)) fail('Sole Member: enter a valid email address.');
        if (!/^\d{10}$/.test(soleMember.phone)) fail('Sole Member: enter a 10-digit mobile number.');
        if (!PAN.test(soleMember.panNumber)) fail('Sole Member: enter a valid personal PAN.');
        if (!ID_PROOF_TYPES.includes(soleMember.idProofType)) fail('Sole Member: select the type of identity proof.');
        if (!soleMember.dateOfBirth || Number.isNaN(Date.parse(soleMember.dateOfBirth))) fail('Sole Member: enter a valid Date of Birth.');
        if (!soleMember.residentialAddress) fail('Sole Member: enter the residential address.');
        if (!soleMember.shareholding) fail('Sole Member: enter shareholding / shares held.');
        if (!soleMember.memberDeclaration) fail('Sole Member: confirm the sole member eligibility declaration.');
        if (!has('soleMember_pan')) fail('Sole Member: please upload the personal PAN card.');
        if (soleMember.idProofType !== 'PAN Card' && !has('soleMember_id')) fail('Sole Member: please upload the identity proof.');

        const rawNominee = parseObject(body.nominee, 'nominee details');
        if (!rawNominee) fail('Enter the Nominee details.');
        nominee = {
            name: text(rawNominee.name, 100),
            indianCitizen: isTrue(rawNominee.indianCitizen),
            dateOfBirth: text(rawNominee.dateOfBirth, 30),
            email: text(rawNominee.email).toLowerCase(),
            phone: phone(rawNominee.phone),
            panNumber: text(rawNominee.panNumber).toUpperCase(),
            idProofType: text(rawNominee.idProofType),
            residentialAddress: text(rawNominee.residentialAddress, 300),
            nomineeDeclaration: isTrue(rawNominee.nomineeDeclaration),
        };
        if (nominee.name.length < 2) fail('Nominee: enter the full legal name.');
        if (!nominee.indianCitizen) fail('Nominee: confirm Indian citizenship eligibility.');
        if (!nominee.dateOfBirth || !isAdult(nominee.dateOfBirth)) fail('Nominee: must be at least 18 years old (not a minor).');
        if (!EMAIL.test(nominee.email)) fail('Nominee: enter a valid email address.');
        if (!/^\d{10}$/.test(nominee.phone)) fail('Nominee: enter a 10-digit mobile number.');
        if (!PAN.test(nominee.panNumber)) fail('Nominee: enter a valid personal PAN.');
        if (!ID_PROOF_TYPES.includes(nominee.idProofType)) fail('Nominee: select the type of identity proof.');
        if (!nominee.residentialAddress) fail('Nominee: enter the residential address.');
        if (!nominee.nomineeDeclaration) fail('Nominee: confirm nominee eligibility and consent declaration.');
        if (!has('nominee_pan')) fail('Nominee: please upload the personal PAN card.');
        if (nominee.idProofType !== 'PAN Card' && !has('nominee_id')) fail('Nominee: please upload the identity proof.');
        if (!has('nominee_consent')) fail('Nominee: please upload the prior written consent record.');
    }

    let directors = [];
    if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType)) {
        const rawDirectors = parseList(body.directors, 'director details');
        const minDirectors = businessType === 'Public Limited' ? 2 : 1;
        if (rawDirectors.length < minDirectors) {
            fail(businessType === 'Public Limited'
                ? 'A Public Limited Company must enter at least 2 directors for onboarding.'
                : `A ${businessType} must enter at least 1 director.`);
        }
        if (rawDirectors.length > 10) fail('You can add up to 10 directors.');
        directors = rawDirectors.map((d, i) => {
            const who = `Director ${i + 1}`;
            const sameAsSoleMember = businessType === 'One Person Company (OPC)' && isTrue(d.sameAsSoleMember) && soleMember;
            const out = sameAsSoleMember ? {
                sameAsSoleMember: true,
                name: soleMember.name,
                din: text(d.din, 20).toUpperCase(),
                designation: text(d.designation, 80) || 'Director',
                email: soleMember.email,
                phone: soleMember.phone,
                panNumber: soleMember.panNumber,
                idProofType: soleMember.idProofType,
                residentialAddress: soleMember.residentialAddress,
            } : {
                sameAsSoleMember: false,
                name: text(d.name, 100),
                din: text(d.din, 20).toUpperCase(),
                designation: text(d.designation, 80),
                email: text(d.email).toLowerCase(),
                phone: phone(d.phone),
                panNumber: text(d.panNumber).toUpperCase(),
                idProofType: text(d.idProofType),
                residentialAddress: text(d.residentialAddress, 300),
            };
            if (out.name.length < 2) fail(`${who}: enter the full legal name.`);
            if (!/^\d{8}$/.test(out.din)) fail(`${who}: enter a valid 8-digit DIN.`);
            if (!out.designation) fail(`${who}: enter the designation / board position.`);
            if (!EMAIL.test(out.email)) fail(`${who}: enter a valid email address.`);
            if (!/^\d{10}$/.test(out.phone)) fail(`${who}: enter a 10-digit mobile number.`);
            if (!PAN.test(out.panNumber)) fail(`${who}: enter a valid personal PAN.`);
            if (!ID_PROOF_TYPES.includes(out.idProofType)) fail(`${who}: select the type of identity proof.`);
            if (!out.residentialAddress) fail(`${who}: enter the residential address.`);
            if (!sameAsSoleMember) {
                if (!has(`director${i}_pan`)) fail(`${who}: please upload the personal PAN card.`);
                if (out.idProofType !== 'PAN Card' && !has(`director${i}_id`)) fail(`${who}: please upload the identity proof.`);
            }
            return out;
        });
    }

    let karta = undefined;
    let hufMembers = [];
    let hufFormationDate = '';
    if (businessType === 'Hindu Undivided Family (HUF)') {
        hufFormationDate = text(body.hufFormationDate, 30);
        const rawKarta = parseObject(body.karta, 'Karta details');
        if (!rawKarta) fail('Enter the Karta details.');
        karta = {
            name: text(rawKarta.name, 100),
            capacity: 'Karta',
            email: text(rawKarta.email).toLowerCase(),
            phone: phone(rawKarta.phone),
            panNumber: text(rawKarta.panNumber).toUpperCase(),
            idProofType: text(rawKarta.idProofType),
            dateOfBirth: text(rawKarta.dateOfBirth, 30),
            residentialAddress: text(rawKarta.residentialAddress, 300),
            kartaDeclaration: isTrue(rawKarta.kartaDeclaration),
        };
        if (karta.name.length < 2) fail('Karta: enter the full legal name.');
        if (!EMAIL.test(karta.email)) fail('Karta: enter a valid email address.');
        if (!/^\d{10}$/.test(karta.phone)) fail('Karta: enter a 10-digit mobile number.');
        if (!PAN.test(karta.panNumber)) fail('Karta: enter a valid personal PAN.');
        if (!ID_PROOF_TYPES.includes(karta.idProofType)) fail('Karta: select the type of identity proof.');
        if (!karta.dateOfBirth || Number.isNaN(Date.parse(karta.dateOfBirth))) fail('Karta: enter a valid Date of Birth.');
        if (!karta.residentialAddress) fail('Karta: enter the residential address.');
        if (!karta.kartaDeclaration) fail('Karta: confirm the Karta identity and capacity declaration.');
        if (!has('karta_pan')) fail('Karta: please upload the personal PAN card.');
        if (karta.idProofType !== 'PAN Card' && !has('karta_id')) fail('Karta: please upload the identity proof.');

        const rawMembers = parseList(body.hufMembers, 'HUF members / coparceners');
        if (!rawMembers.length) fail('Add at least one HUF member / coparcener.');
        if (rawMembers.length > 10) fail('You can add up to 10 HUF members.');
        hufMembers = rawMembers.map((m, i) => {
            const who = `HUF Member ${i + 1}`;
            const out = {
                name: text(m.name, 100),
                relationshipToKarta: text(m.relationshipToKarta, 80),
                classification: text(m.classification, 40) || 'Member',
                dobOrAge: text(m.dobOrAge, 40),
                address: text(m.address, 300),
            };
            if (out.name.length < 2) fail(`${who}: enter the full legal name.`);
            if (!out.relationshipToKarta) fail(`${who}: enter the relationship to Karta.`);
            if (!['Member', 'Coparcener'].includes(out.classification)) fail(`${who}: select Member or Coparcener.`);
            return out;
        });
    }

    let partners = [];
    let residency = undefined;
    if (businessType === 'Partnership' || businessType === 'LLP') {
        const rawPartners = parseList(body.partners, businessType === 'LLP' ? 'designated partners' : 'partners');
        if (rawPartners.length < 2) {
            fail(businessType === 'LLP'
                ? 'An LLP must have at least 2 designated partners.'
                : 'A partnership firm must have at least 2 partners.');
        }
        if (rawPartners.length > 10) fail('You can add up to 10 partners.');

        let totalRatio = 0;
        partners = rawPartners.map((p, i) => {
            const who = businessType === 'LLP' ? `Designated Partner ${i + 1}` : `Partner ${i + 1}`;
            const out = {
                name: text(p.name, 100),
                ...(businessType === 'Partnership' ? { designation: text(p.designation, 80) } : {}),
                email: text(p.email).toLowerCase(),
                phone: phone(p.phone),
                panNumber: text(p.panNumber).toUpperCase(),
                idProofType: text(p.idProofType),
                residentialAddress: text(p.residentialAddress, 300),
                ...(businessType === 'LLP' ? {
                    countryOfResidence: text(p.countryOfResidence, 80),
                    dinDpin: text(p.dinDpin, 20).toUpperCase(),
                    consentToAct: isTrue(p.consentToAct),
                    consentAt: isTrue(p.consentToAct) ? new Date() : null,
                } : {
                    profitSharingRatio: Number(p.profitSharingRatio),
                }),
            };
            if (out.name.length < 2) fail(`${who}: enter the full legal name.`);
            if (businessType === 'Partnership' && !out.designation) fail(`${who}: enter the designation.`);
            if (!EMAIL.test(out.email)) fail(`${who}: enter a valid email address.`);
            if (!/^\d{10}$/.test(out.phone)) fail(`${who}: enter a 10-digit mobile number.`);
            if (!PAN.test(out.panNumber)) fail(`${who}: enter a valid personal PAN.`);
            if (!ID_PROOF_TYPES.includes(out.idProofType)) fail(`${who}: select the type of identity proof.`);
            if (!out.residentialAddress) fail(`${who}: enter the residential address.`);
            if (businessType === 'Partnership') {
                if (!Number.isFinite(out.profitSharingRatio) || out.profitSharingRatio <= 0 || out.profitSharingRatio > 100) {
                    fail(`${who}: enter a valid profit-sharing ratio between 0 and 100.`);
                }
                totalRatio += out.profitSharingRatio;
            } else {
                if (!out.countryOfResidence) fail(`${who}: enter the country of residence.`);
                if (!/^\d{8}$/.test(out.dinDpin)) fail(`${who}: enter a valid 8-digit DIN/DPIN.`);
                if (!out.consentToAct) fail(`${who}: consent to act as a designated partner is required.`);
            }
            if (!has(`partner${i}_pan`)) fail(`${who}: please upload the personal PAN card.`);
            if (out.idProofType !== 'PAN Card' && !has(`partner${i}_id`)) fail(`${who}: please upload the identity proof.`);
            return out;
        });

        if (businessType === 'Partnership' && Math.abs(totalRatio - 100) > 0.01) {
            fail(`Combined profit-sharing ratio across all partners must total 100% (currently ${totalRatio}%).`);
        }

        if (businessType === 'LLP') {
            const fy = text(body.residencyFinancialYear, 20);
            if (!fy) fail('Enter the financial year for the statutory resident-in-India declaration.');
            const idx = body.residencyPartnerIndex !== undefined && body.residencyPartnerIndex !== ''
                ? Number(body.residencyPartnerIndex)
                : -1;
            const hasResident = Number.isInteger(idx) && idx >= 0 && idx < partners.length;
            residency = {
                financialYear: fy,
                partnerIndex: hasResident ? idx : null,
                partnerName: hasResident ? partners[idx].name : null,
                flagged: !hasResident,
            };
        }
    }

    if (!text(body.businessAddress) || !text(body.city) || !text(body.state)) fail('Enter the business address, city and state.');
    if (!PINCODE.test(text(body.pincode))) fail('Enter a valid 6-digit PIN code for the business address.');
    if (!PREMISES_TYPES.includes(body.premisesType)) fail('Select the type of business premises.');
    if (['LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) && body.premisesType === 'virtual_office') {
        fail(`Virtual Office is not permitted for ${businessType} registered offices.`);
    }
    if (!has('addressProof')) fail('Please upload the business address proof.');

    const seenTypes = new Set();
    const otherAddresses = parseList(body.otherAddresses, 'additional addresses').map((a) => {
        const label = OTHER_ADDRESS_TYPES[a.type];
        if (!label || seenTypes.has(a.type)) fail('The additional addresses could not be read. Please fill them in again.');
        seenTypes.add(a.type);
        const premisesType = text(a.premisesType);
        if (!PREMISES_TYPES.includes(premisesType)) fail(`Select the premises type for the ${label.toLowerCase()} address.`);
        if (['LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) && premisesType === 'virtual_office') {
            fail(`Virtual Office is not permitted for ${businessType} ${label.toLowerCase()} addresses.`);
        }
        const out = { type: a.type, premisesType, street: text(a.street, 300), city: text(a.city), state: text(a.state), pincode: text(a.pincode) };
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
        const isExistingPartner = (businessType === 'Partnership' || businessType === 'LLP') && isTrue(r.isExistingPartner);
        if (isExistingPartner) {
            const pIdx = Number(r.partnerIndex);
            if (!Number.isInteger(pIdx) || pIdx < 0 || pIdx >= partners.length) {
                fail(`${who}: select a valid partner from the list.`);
            }
            const linked = partners[pIdx];
            return {
                isExistingPartner: true,
                partnerIndex: pIdx,
                name: linked.name,
                designation: linked.designation || (businessType === 'LLP' ? 'Designated Partner' : 'Partner'),
                relationship: businessType === 'LLP' ? 'Designated Partner' : 'Partner',
                email: linked.email,
                phone: linked.phone,
                panNumber: linked.panNumber,
                idProofType: linked.idProofType,
            };
        }
        const isExistingSoleMember = businessType === 'One Person Company (OPC)' && isTrue(r.isExistingSoleMember) && soleMember;
        if (isExistingSoleMember) {
            return {
                isExistingSoleMember: true,
                name: soleMember.name,
                designation: 'Sole Member',
                relationship: 'Sole Member',
                email: soleMember.email,
                phone: soleMember.phone,
                panNumber: soleMember.panNumber,
                idProofType: soleMember.idProofType,
            };
        }
        const isExistingKarta = businessType === 'Hindu Undivided Family (HUF)' && isTrue(r.isExistingKarta) && karta;
        if (isExistingKarta) {
            return {
                isExistingKarta: true,
                name: karta.name,
                designation: 'Karta',
                relationship: 'Karta',
                email: karta.email,
                phone: karta.phone,
                panNumber: karta.panNumber,
                idProofType: karta.idProofType,
            };
        }
        const isExistingDirector = ['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) && isTrue(r.isExistingDirector);
        if (isExistingDirector) {
            const dIdx = Number(r.directorIndex);
            if (!Number.isInteger(dIdx) || dIdx < 0 || dIdx >= directors.length) {
                fail(`${who}: select a valid director from the list.`);
            }
            const linked = directors[dIdx];
            return {
                isExistingDirector: true,
                directorIndex: dIdx,
                name: linked.name,
                designation: linked.designation || 'Director',
                relationship: 'Director',
                email: linked.email,
                phone: linked.phone,
                panNumber: linked.panNumber,
                idProofType: linked.idProofType,
            };
        }
        const relationship = text(r.relationship);
        const out = {
            isExistingPartner: false,
            name: text(r.name, 100),
            designation: text(r.designation),
            ...(relationship ? { relationship } : {}),
            email: text(r.email).toLowerCase(),
            phone: phone(r.phone),
            panNumber: text(r.panNumber).toUpperCase(),
            idProofType: text(r.idProofType),
        };
        if (out.name.length < 2) fail(`${who}: enter the full legal name.`);
        if (!out.designation) fail(`${who}: enter or select the designation.`);
        if (relationship && !RELATIONSHIPS.includes(relationship)) fail(`${who}: select a valid relationship with the business.`);
        if (!EMAIL.test(out.email)) fail(`${who}: enter a valid email address.`);
        if (!/^\d{10}$/.test(out.phone)) fail(`${who}: enter a 10-digit mobile number.`);
        if (!PAN.test(out.panNumber)) fail(`${who}: enter a valid personal PAN.`);
        if (!ID_PROOF_TYPES.includes(out.idProofType)) fail(`${who}: select the type of identity proof.`);
        if (!has(`rep${i}_pan`)) fail(`${who}: please upload the personal PAN card.`);
        if (out.idProofType !== 'PAN Card' && !has(`rep${i}_id`)) fail(`${who}: please upload the identity proof.`);
        if (needsAssociationProof(out.designation, out.relationship) && !has(`rep${i}_association`)) {
            fail(`${who}: please upload proof of association with the business.`);
        }
        if (needsAuthorityProof(out.designation, out.relationship) && !has(`rep${i}_authority`)) {
            fail(`${who}: please upload proof of authority to act for the business.`);
        }
        return out;
    });

    if (!isTrue(body.declareAccurate)) fail('Please confirm that the submitted information is accurate.');
    if (!isTrue(body.declareAuthentic)) fail('Please accept the product authenticity declaration.');
    if (!isTrue(body.acceptPolicies)) fail('Please accept the PLE vendor policies.');
    if (!isTrue(body.acceptAgreement)) fail('Please accept the PLE Vendor Agreement and applicable commercial terms.');
    if (['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) && !isTrue(body.declareAuthority)) {
        fail('Please confirm that you are authorised to submit this application.');
    }
    if (businessType === 'LLP') {
        if (!isTrue(body.declareLlpActive)) fail('Please confirm that the LLP is legally registered and active.');
        if (!isTrue(body.declareVerificationConsent)) fail('Please consent to verification of submitted business and identity information.');
    }
    if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType)) {
        if (!isTrue(body.declareCompanyActive) && !isTrue(body.declareLlpActive)) {
            fail('Please confirm that the company is legally incorporated and active.');
        }
        if (!isTrue(body.declareVerificationConsent)) {
            fail('Please consent to verification of submitted company, representative, identity and banking information.');
        }
    }
    if (businessType === 'Hindu Undivided Family (HUF)') {
        if (!isTrue(body.declareKartaCapacity)) fail('Please confirm the HUF identity and Karta capacity declaration.');
        if (!isTrue(body.declareMembersList)) fail('Please confirm the accuracy of declared members and coparceners.');
        if (!isTrue(body.declareVerificationConsent)) {
            fail('Please consent to verification of HUF, Karta, representative, identity and banking information.');
        }
    }

    return {
        alternatePhone,
        llpin: llpin || undefined,
        cin: cin || undefined,
        dateOfIncorporation: dateOfIncorporation || undefined,
        listingStatus: listingStatus || undefined,
        stockExchange: stockExchange || undefined,
        scripCode: scripCode || undefined,
        hufFormationDate: hufFormationDate || undefined,
        tan: tanApplicable ? { number: tanNumber } : undefined,
        premisesType: body.premisesType,
        otherAddresses,
        partners,
        soleMember,
        nominee,
        directors,
        karta,
        hufMembers,
        residency,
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

    const uploadedPartners = await Promise.all((parsed.partners || []).map(async (p, i) => {
        const [panCardFile, idProofFile, consentFile] = await Promise.all([
            store(`partner${i}_pan`, 'partners'),
            p.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store(`partner${i}_id`, 'partners'),
            store(`partner${i}_consent`, 'partners'),
        ]);
        const idProof = idProofFile || (p.idProofType === 'PAN Card' ? panCardFile : undefined);
        return { ...p, panCard: panCardFile, idProof, ...(consentFile ? { consentDoc: consentFile } : {}) };
    }));

    let uploadedSoleMember = undefined;
    let uploadedNominee = undefined;
    if (parsed.soleMember) {
        const [panCardFile, idProofFile] = await Promise.all([
            store('soleMember_pan', 'sole_member'),
            parsed.soleMember.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store('soleMember_id', 'sole_member'),
        ]);
        uploadedSoleMember = { ...parsed.soleMember, panCard: panCardFile, idProof: idProofFile || (parsed.soleMember.idProofType === 'PAN Card' ? panCardFile : undefined) };
    }
    if (parsed.nominee) {
        const [panCardFile, idProofFile, consentFile] = await Promise.all([
            store('nominee_pan', 'nominee'),
            parsed.nominee.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store('nominee_id', 'nominee'),
            store('nominee_consent', 'nominee'),
        ]);
        uploadedNominee = { ...parsed.nominee, panCard: panCardFile, idProof: idProofFile || (parsed.nominee.idProofType === 'PAN Card' ? panCardFile : undefined), consentDoc: consentFile };
    }

    let uploadedKarta = undefined;
    if (parsed.karta) {
        const [panCardFile, idProofFile] = await Promise.all([
            store('karta_pan', 'karta'),
            parsed.karta.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store('karta_id', 'karta'),
        ]);
        uploadedKarta = { ...parsed.karta, panCard: panCardFile, idProof: idProofFile || (parsed.karta.idProofType === 'PAN Card' ? panCardFile : undefined) };
    }
    const uploadedHufMembers = await Promise.all((parsed.hufMembers || []).map(async (m, i) => {
        const doc = await store(`hufMember${i}_doc`, 'huf_members');
        return { ...m, ...(doc ? { supportingDoc: doc } : {}) };
    }));

    const uploadedDirectors = await Promise.all((parsed.directors || []).map(async (d, i) => {
        if (d.sameAsSoleMember && uploadedSoleMember) {
            return { ...d, panCard: uploadedSoleMember.panCard, idProof: uploadedSoleMember.idProof };
        }
        const [panCardFile, idProofFile] = await Promise.all([
            store(`director${i}_pan`, 'directors'),
            d.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store(`director${i}_id`, 'directors'),
        ]);
        const idProof = idProofFile || (d.idProofType === 'PAN Card' ? panCardFile : undefined);
        return { ...d, panCard: panCardFile, idProof };
    }));

    const [panCard, proprietorshipDeclaration, hufDeclaration, kartaAffidavit, boardResolution, vendorContract, addressProof, premisesRightToUse, moa, aoa, llpAgreement, tanCertificate, otherAddresses, representatives] = await Promise.all([
        store('panCard', 'pan'),
        storeIfApplies('proprietorshipDeclaration', 'company'),
        storeIfApplies('hufDeclaration', 'company'),
        businessType === 'Hindu Undivided Family (HUF)' ? store('kartaAffidavit', 'company') : Promise.resolve(undefined),
        ['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) ? store('boardResolution', 'company') : Promise.resolve(undefined),
        businessType === 'Partnership' ? store('vendorContract', 'company') : Promise.resolve(undefined),
        store('addressProof', 'address'),
        store('premisesRightToUse', 'address'),
        storeIfApplies('moa', 'company'),
        storeIfApplies('aoa', 'company'),
        storeIfApplies('llpAgreement', 'company'),
        parsed.tan ? store('tanCertificate', 'tan') : undefined,
        Promise.all(parsed.otherAddresses.map(async (a) => ({ ...a, proof: await store(`addressProof_${a.type}`, 'address') }))),
        Promise.all(parsed.representatives.map(async (r, i) => {
            if (r.isExistingPartner) {
                const linked = uploadedPartners[r.partnerIndex];
                const [associationProof, authorityProof] = await Promise.all([
                    store(`rep${i}_association`, 'representatives'),
                    store(`rep${i}_authority`, 'representatives'),
                ]);
                return {
                    ...r,
                    panCard: linked?.panCard,
                    idProof: linked?.idProof,
                    ...(associationProof ? { associationProof } : {}),
                    ...(authorityProof ? { authorityProof } : {}),
                };
            }
            if (r.isExistingSoleMember && uploadedSoleMember) {
                const [associationProof, authorityProof] = await Promise.all([
                    store(`rep${i}_association`, 'representatives'),
                    store(`rep${i}_authority`, 'representatives'),
                ]);
                return {
                    ...r,
                    panCard: uploadedSoleMember.panCard,
                    idProof: uploadedSoleMember.idProof,
                    ...(associationProof ? { associationProof } : {}),
                    ...(authorityProof ? { authorityProof } : {}),
                };
            }
            if (r.isExistingKarta && uploadedKarta) {
                const [associationProof, authorityProof] = await Promise.all([
                    store(`rep${i}_association`, 'representatives'),
                    store(`rep${i}_authority`, 'representatives'),
                ]);
                return {
                    ...r,
                    panCard: uploadedKarta.panCard,
                    idProof: uploadedKarta.idProof,
                    ...(associationProof ? { associationProof } : {}),
                    ...(authorityProof ? { authorityProof } : {}),
                };
            }
            if (r.isExistingDirector) {
                const linked = uploadedDirectors[r.directorIndex];
                const [associationProof, authorityProof] = await Promise.all([
                    store(`rep${i}_association`, 'representatives'),
                    store(`rep${i}_authority`, 'representatives'),
                ]);
                return {
                    ...r,
                    panCard: linked?.panCard,
                    idProof: linked?.idProof,
                    ...(associationProof ? { associationProof } : {}),
                    ...(authorityProof ? { authorityProof } : {}),
                };
            }
            const [panCardFile, idProofFile, associationProof, poaaProof, authorityProof] = await Promise.all([
                store(`rep${i}_pan`, 'representatives'),
                r.idProofType === 'PAN Card' ? Promise.resolve(undefined) : store(`rep${i}_id`, 'representatives'),
                store(`rep${i}_association`, 'representatives'),
                store(`rep${i}_poaa`, 'representatives'),
                store(`rep${i}_authority`, 'representatives'),
            ]);
            const idProof = idProofFile || (r.idProofType === 'PAN Card' ? panCardFile : undefined);
            return { ...r, panCard: panCardFile, idProof, associationProof, ...(poaaProof ? { poaaProof } : {}), authorityProof };
        })),
    ]);

    return {
        version: KYC_VERSION,
        alternatePhone: parsed.alternatePhone,
        ...(parsed.llpin ? { llpin: parsed.llpin } : {}),
        ...(parsed.cin ? { cin: parsed.cin } : {}),
        ...(parsed.dateOfIncorporation ? { dateOfIncorporation: parsed.dateOfIncorporation } : {}),
        ...(parsed.listingStatus ? { listingStatus: parsed.listingStatus } : {}),
        ...(parsed.stockExchange ? { stockExchange: parsed.stockExchange } : {}),
        ...(parsed.scripCode ? { scripCode: parsed.scripCode } : {}),
        ...(parsed.hufFormationDate ? { hufFormationDate: parsed.hufFormationDate } : {}),
        panCard,
        proprietorshipDeclaration,
        hufDeclaration,
        ...(kartaAffidavit ? { kartaAffidavit } : {}),
        ...(boardResolution ? { boardResolution } : {}),
        ...(vendorContract ? { vendorContract } : {}),
        tan: parsed.tan ? { ...parsed.tan, certificate: tanCertificate } : undefined,
        moa,
        aoa,
        llpAgreement,
        premises: { type: parsed.premisesType, addressProof, rightToUse: premisesRightToUse },
        otherAddresses,
        ...(uploadedPartners.length ? { partners: uploadedPartners } : {}),
        ...(uploadedSoleMember ? { soleMember: uploadedSoleMember } : {}),
        ...(uploadedNominee ? { nominee: uploadedNominee } : {}),
        ...(uploadedDirectors.length ? { directors: uploadedDirectors } : {}),
        ...(uploadedKarta ? { karta: uploadedKarta } : {}),
        ...(uploadedHufMembers.length ? { hufMembers: uploadedHufMembers } : {}),
        ...(parsed.residency ? { residency: parsed.residency } : {}),
        representatives,
        selling: parsed.selling,
        declarations: {
            accurate: true,
            productAuthenticity: true,
            vendorPolicies: true,
            vendorAgreement: true,
            ...( ['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) ? { authority: true } : {} ),
            ...( businessType === 'LLP' ? { llpActive: true, verificationConsent: true } : {} ),
            ...( ['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) ? { companyActive: true, verificationConsent: true } : {} ),
            ...( businessType === 'Hindu Undivided Family (HUF)' ? { kartaCapacity: true, membersList: true, verificationConsent: true } : {} ),
            acceptedAt: new Date(),
        },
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
        proprietorshipDeclaration: kyc.proprietorshipDeclaration?.url,
        hufDeclaration: kyc.hufDeclaration?.url,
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
    return missing;
};
