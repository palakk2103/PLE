/**
 * Vendor registration KYC: what the form asks for and checks before submitting.
 * The same file is used by the web app and the Vendor app; keep the two copies identical.
 * The backend enforces these rules again (backend/src/services/vendorKyc.service.js).
 */

export const BUSINESS_TYPES = [
  'Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)', 'Other',
];

export const PREMISES_TYPES = [
  { value: 'owned', label: 'Owned', proof: 'Ownership document, property tax receipt or other suitable property/address evidence' },
  { value: 'rented_leased', label: 'Rented or Leased', proof: 'Rent agreement or lease agreement, with supporting address evidence where required' },
  { value: 'shared', label: 'Shared', proof: 'Premises-sharing agreement or NOC, with supporting address evidence' },
  { value: 'virtual_office', label: 'Virtual Office', proof: 'Virtual office/service agreement and supporting address evidence' },
  { value: 'other', label: 'Other', proof: 'Relevant documents establishing the address and the right to use the premises' },
];

export const premisesTypesFor = (businessType) =>
  (['LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType)
    ? PREMISES_TYPES.filter((p) => p.value !== 'virtual_office')
    : PREMISES_TYPES);

export const OTHER_ADDRESS_TYPES = [
  { value: 'operating', label: 'Operating address' },
  { value: 'warehouse', label: 'Warehouse address' },
  { value: 'dispatch', label: 'Dispatch address' },
];

export const DESIGNATIONS = ['Director', 'Partner', 'Proprietor', 'Owner', 'Employee', 'Authorised Representative'];
export const RELATIONSHIPS = ['Proprietor', 'Employee', 'Authorised Representative', 'Other'];
export const ID_PROOF_TYPES = ['PAN Card', 'Driving Licence', 'Voter ID Card', 'Passport'];
export const MAX_REPRESENTATIVES = 5;

/** The main registration / incorporation document for a business constitution. */
export const registrationProofFor = (type) => {
  switch (type) {
    case 'Private Limited':
    case 'Public Limited':
    case 'One Person Company (OPC)': return { label: 'Certificate of Incorporation', required: true };
    case 'Hindu Undivided Family (HUF)': return { label: 'HUF Supporting Document (optional)', required: false };
    case 'LLP': return { label: 'LLP Certificate of Incorporation', required: true };
    case 'Partnership': return { label: 'Firm Registration Certificate (if registered)', required: false };
    case 'Proprietorship': return { label: 'Business registration proof (local licence or Udyam registration, optional)', required: false };
    case 'Other': return { label: 'Business Registration Certificate', required: true };
    default: return { label: 'Business Registration Proof', required: true };
  }
};

/** Further company documents, on top of the registration proof. All are required. */
export const companyDocumentsFor = (type) => {
  switch (type) {
    case 'Proprietorship': return [
      { key: 'proprietorshipDeclaration', label: 'Proprietorship Declaration' },
    ];
    case 'Private Limited':
    case 'Public Limited':
    case 'One Person Company (OPC)': return [
      { key: 'moa', label: 'Memorandum of Association (MOA)' },
      { key: 'aoa', label: 'Articles of Association (AOA)' },
    ];
    case 'Hindu Undivided Family (HUF)': return [
      { key: 'hufDeclaration', label: 'HUF Declaration / Deed' },
    ];
    case 'LLP': return [{ key: 'llpAgreement', label: 'LLP Agreement' }];
    default: return [];
  }
};

export const needsBusinessLetter = (type, settings) =>
  type === 'Other' || Boolean(settings?.businessLetterRequiredTypes?.includes(type));
export const businessLetterLabel = (type) =>
  (type === 'Other' ? 'Signed Letter of Intent / Business Declaration' : 'Signed Business Declaration Letter');

export const needsPartnershipDocument = (type, settings) =>
  type === 'Partnership' || Boolean(settings?.partnershipAgreementRequiredTypes?.includes(type));
export const partnershipDocumentLabel = (type) =>
  (type === 'Partnership' ? 'Partnership Deed' : 'PLE Vendor Contract');
export const needsVendorContract = (type, settings) =>
  Boolean(settings?.partnershipAgreementRequiredTypes?.includes(type));

export const needsAuthorityProof = (designation, relationship) =>
  ['Employee', 'Authorised Representative'].includes(designation)
  || ['Employee', 'Authorised Representative', 'Other'].includes(relationship);
export const needsAssociationProof = (designation, relationship) =>
  (relationship ? relationship !== 'Proprietor' : designation !== 'Proprietor');

const emptyRepresentative = () => ({
  id: Math.random().toString(36).slice(2),
  isExistingPartner: false,
  partnerIndex: '',
  isExistingDirector: false,
  directorIndex: '',
  isExistingSoleMember: false,
  isExistingKarta: false,
  name: '', designation: '', relationship: '', email: '', phone: '', panNumber: '', idProofType: '',
  files: { pan: null, id: null, association: null, poaa: null, authority: null },
});
export const newRepresentative = emptyRepresentative;

const emptyPartner = () => ({
  id: Math.random().toString(36).slice(2),
  name: '', designation: '', email: '', phone: '', panNumber: '', idProofType: '',
  residentialAddress: '', countryOfResidence: 'India', dinDpin: '', profitSharingRatio: '', consentToAct: false,
  files: { pan: null, id: null, consent: null },
});
export const newPartner = emptyPartner;

const emptyDirector = () => ({
  id: Math.random().toString(36).slice(2),
  sameAsSoleMember: false,
  name: '', din: '', designation: '', email: '', phone: '', panNumber: '', idProofType: '',
  residentialAddress: '',
  files: { pan: null, id: null },
});
export const newDirector = emptyDirector;

const emptyHufMember = () => ({
  id: Math.random().toString(36).slice(2),
  name: '', relationshipToKarta: '', classification: 'Member', dobOrAge: '', address: '',
  files: { doc: null },
});
export const newHufMember = emptyHufMember;

export const initialKyc = () => ({
  llpin: '',
  cin: '',
  dateOfIncorporation: '',
  listingStatus: '',
  stockExchange: '',
  scripCode: '',
  hufFormationDate: '',
  tanApplicable: false,
  tanNumber: '',
  files: { panCard: null, proprietorshipDeclaration: null, hufDeclaration: null, kartaAffidavit: null, boardResolution: null, tanCertificate: null, addressProof: null, premisesRightToUse: null, moa: null, aoa: null, llpAgreement: null, vendorContract: null },
  otherAddresses: Object.fromEntries(OTHER_ADDRESS_TYPES.map((t) => [t.value, { on: false, premisesType: '', street: '', city: '', state: '', pincode: '', file: null }])),
  partners: [emptyPartner(), emptyPartner()],
  directors: [emptyDirector()],
  soleMember: {
    name: '', capacity: 'Sole Member / Subscriber', email: '', phone: '', panNumber: '', idProofType: '',
    dateOfBirth: '', residentialAddress: '', shareholding: '', memberDeclaration: false,
    files: { pan: null, id: null },
  },
  nominee: {
    name: '', indianCitizen: false, dateOfBirth: '', email: '', phone: '', panNumber: '', idProofType: '',
    residentialAddress: '', nomineeDeclaration: false,
    files: { pan: null, id: null, consent: null },
  },
  karta: {
    name: '', capacity: 'Karta', email: '', phone: '', panNumber: '', idProofType: '',
    dateOfBirth: '', residentialAddress: '', kartaDeclaration: false,
    files: { pan: null, id: null },
  },
  hufMembers: [emptyHufMember()],
  residencyPartnerIndex: '0',
  residencyFinancialYear: '2025-26',
  representatives: [emptyRepresentative()],
  declarations: { accurate: false, authentic: false, policies: false, agreement: false, authority: false, llpActive: false, companyActive: false, kartaCapacity: false, membersList: false, verificationConsent: false },
});

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const TAN = /^[A-Z]{4}[0-9]{5}[A-Z]$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PINCODE = /^[1-9]\d{5}$/;
const clean = (v) => String(v || '').trim();
const phone = (v) => clean(v).replace(/[\s-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');

/**
 * First problem with the KYC part of the form, or null.
 * `form` is the main form state, `kyc` comes from initialKyc(), `files` holds
 * registrationProof / businessLetter / partnershipAgreement.
 */
export const validateKyc = ({ form, kyc, files, settings }) => {
  const type = form.businessType;
  if (!type) return 'Select your business constitution.';
  if (!PAN.test(clean(form.panNumber).toUpperCase())) return 'Enter a valid PAN, for example ABCDE1234F.';
  if (clean(form.alternatePhone) && !/^\d{10}$/.test(phone(form.alternatePhone))) return 'Alternate contact number must be 10 digits, or leave it empty.';

  if (!kyc.files.panCard) return 'Please upload the business PAN card.';
  const proof = registrationProofFor(type);
  if (proof.required && !files.registrationProof) return `Please upload the ${proof.label}.`;
  for (const doc of companyDocumentsFor(type)) {
    if (!kyc.files[doc.key]) return `Please upload the ${doc.label}.`;
  }
  if (needsPartnershipDocument(type, settings) && !files.partnershipAgreement) return `Please upload the ${partnershipDocumentLabel(type)}.`;
  if (type === 'Partnership' && needsVendorContract(type, settings) && !kyc.files?.vendorContract) return 'Please upload the PLE Vendor Contract.';
  if (needsBusinessLetter(type, settings) && !files.businessLetter) return `Please upload the ${businessLetterLabel(type)}.`;

  if (kyc.tanApplicable) {
    if (!TAN.test(clean(kyc.tanNumber).toUpperCase())) return 'Enter a valid TAN, for example ABCD12345E.';
    if (!kyc.files.tanCertificate) return 'Please upload the TAN certificate.';
  }

  if (!clean(form.businessAddress) || !clean(form.city) || !clean(form.state)) return 'Enter the business address, city and state.';
  if (!PINCODE.test(clean(form.pincode))) return 'Enter a valid 6-digit PIN code for the business address.';
  if (!form.premisesType) return 'Select the type of business premises.';
  if (['LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(type) && form.premisesType === 'virtual_office') {
    return `Virtual Office is not permitted for ${type} registered offices.`;
  }
  if (!kyc.files.addressProof) return 'Please upload the business address proof.';
  for (const t of OTHER_ADDRESS_TYPES) {
    const a = kyc.otherAddresses[t.value];
    if (!a.on) continue;
    const name = t.label.toLowerCase();
    if (!a.premisesType) return `Select the premises type for the ${name}.`;
    if (['LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(type) && a.premisesType === 'virtual_office') {
      return `Virtual Office is not permitted for ${type} ${name}es.`;
    }
    if (!clean(a.street) || !clean(a.city) || !clean(a.state)) return `Enter the ${name}, city and state.`;
    if (!PINCODE.test(clean(a.pincode))) return `Enter a valid 6-digit PIN code for the ${name}.`;
    if (!a.file) return `Please upload the proof for the ${name}.`;
  }

  if (type === 'LLP') {
    if (clean(kyc.llpin).length < 6) return 'Enter a valid LLPIN.';
    if (!clean(kyc.dateOfIncorporation)) return 'Enter the LLP Date of Incorporation.';
  }
  if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(type)) {
    if (!/^[LU]\d{5}[A-Z]{2}\d{4}[A-Z]{3}\d{6}$/.test(clean(kyc.cin).toUpperCase())) {
      return 'Enter a valid 21-character CIN, for example U26209KA2025PTC212469.';
    }
    if (!clean(kyc.dateOfIncorporation)) return 'Enter the Date of Incorporation.';
    if (type === 'Public Limited') {
      if (!['Listed', 'Unlisted'].includes(kyc.listingStatus)) return 'Select the Listing Status (Listed or Unlisted).';
      if (kyc.listingStatus === 'Listed') {
        if (!clean(kyc.stockExchange)) return 'Enter the Stock Exchange for the listed company.';
        if (!clean(kyc.scripCode)) return 'Enter the Scrip Code for the listed company.';
      }
    }
    if (type === 'One Person Company (OPC)') {
      const m = kyc.soleMember || {};
      if (clean(m.name).length < 2) return 'Sole Member: enter the full legal name.';
      if (!EMAIL.test(clean(m.email))) return 'Sole Member: enter a valid email address.';
      if (!/^\d{10}$/.test(phone(m.phone))) return 'Sole Member: enter a 10-digit mobile number.';
      if (!PAN.test(clean(m.panNumber).toUpperCase())) return 'Sole Member: enter a valid personal PAN.';
      if (!m.idProofType) return 'Sole Member: select the type of identity proof.';
      if (!clean(m.dateOfBirth)) return 'Sole Member: enter the Date of Birth.';
      if (!clean(m.residentialAddress)) return 'Sole Member: enter the residential address.';
      if (!clean(m.shareholding)) return 'Sole Member: enter shareholding / shares held.';
      if (!m.memberDeclaration) return 'Sole Member: confirm the sole member eligibility declaration.';
      if (!m.files?.pan) return 'Sole Member: please upload the personal PAN card.';
      if (m.idProofType !== 'PAN Card' && !m.files?.id) return 'Sole Member: please upload the identity proof.';

      const nom = kyc.nominee || {};
      if (clean(nom.name).length < 2) return 'Nominee: enter the full legal name.';
      if (!nom.indianCitizen) return 'Nominee: confirm Indian citizenship eligibility.';
      if (!clean(nom.dateOfBirth)) return 'Nominee: enter the Date of Birth.';
      const dob = new Date(nom.dateOfBirth);
      const now = new Date();
      let age = now.getFullYear() - dob.getFullYear();
      if (now.getMonth() < dob.getMonth() || (now.getMonth() === dob.getMonth() && now.getDate() < dob.getDate())) age -= 1;
      if (Number.isNaN(dob.getTime()) || age < 18) return 'Nominee: must be at least 18 years old (not a minor).';
      if (!EMAIL.test(clean(nom.email))) return 'Nominee: enter a valid email address.';
      if (!/^\d{10}$/.test(phone(nom.phone))) return 'Nominee: enter a 10-digit mobile number.';
      if (!PAN.test(clean(nom.panNumber).toUpperCase())) return 'Nominee: enter a valid personal PAN.';
      if (!nom.idProofType) return 'Nominee: select the type of identity proof.';
      if (!clean(nom.residentialAddress)) return 'Nominee: enter the residential address.';
      if (!nom.nomineeDeclaration) return 'Nominee: confirm nominee eligibility and consent declaration.';
      if (!nom.files?.pan) return 'Nominee: please upload the personal PAN card.';
      if (nom.idProofType !== 'PAN Card' && !nom.files?.id) return 'Nominee: please upload the identity proof.';
      if (!nom.files?.consent) return 'Nominee: please upload the prior written consent record.';
    }
    const directors = kyc.directors || [];
    const minDirectors = type === 'Public Limited' ? 2 : 1;
    if (directors.length < minDirectors) {
      return type === 'Public Limited'
        ? 'A Public Limited Company must enter at least 2 directors for onboarding.'
        : `A ${type} must enter at least 1 director.`;
    }
    for (let i = 0; i < directors.length; i += 1) {
      const d = directors[i];
      const who = `Director ${i + 1}`;
      if (!/^\d{8}$/.test(clean(d.din))) return `${who}: enter a valid 8-digit DIN.`;
      if (!clean(d.designation)) return `${who}: enter the designation / board position.`;
      if (type === 'One Person Company (OPC)' && d.sameAsSoleMember) continue;
      if (clean(d.name).length < 2) return `${who}: enter the full legal name.`;
      if (!EMAIL.test(clean(d.email))) return `${who}: enter a valid email address.`;
      if (!/^\d{10}$/.test(phone(d.phone))) return `${who}: enter a 10-digit mobile number.`;
      if (!PAN.test(clean(d.panNumber).toUpperCase())) return `${who}: enter a valid personal PAN.`;
      if (!d.idProofType) return `${who}: select the type of identity proof.`;
      if (!clean(d.residentialAddress)) return `${who}: enter the residential address.`;
      if (!d.files?.pan) return `${who}: please upload the personal PAN card.`;
      if (d.idProofType !== 'PAN Card' && !d.files?.id) return `${who}: please upload the identity proof.`;
    }
  }
  if (type === 'Hindu Undivided Family (HUF)') {
    const k = kyc.karta || {};
    if (clean(k.name).length < 2) return 'Karta: enter the full legal name.';
    if (!EMAIL.test(clean(k.email))) return 'Karta: enter a valid email address.';
    if (!/^\d{10}$/.test(phone(k.phone))) return 'Karta: enter a 10-digit mobile number.';
    if (!PAN.test(clean(k.panNumber).toUpperCase())) return 'Karta: enter a valid personal PAN.';
    if (!k.idProofType) return 'Karta: select the type of identity proof.';
    if (!clean(k.dateOfBirth)) return 'Karta: enter the Date of Birth.';
    if (!clean(k.residentialAddress)) return 'Karta: enter the residential address.';
    if (!k.kartaDeclaration) return 'Karta: confirm the Karta identity and capacity declaration.';
    if (!k.files?.pan) return 'Karta: please upload the personal PAN card.';
    if (k.idProofType !== 'PAN Card' && !k.files?.id) return 'Karta: please upload the identity proof.';
    const members = kyc.hufMembers || [];
    if (!members.length) return 'Add at least one HUF member / coparcener.';
    for (let i = 0; i < members.length; i += 1) {
      const m = members[i];
      if (clean(m.name).length < 2) return `HUF Member ${i + 1}: enter the full legal name.`;
      if (!clean(m.relationshipToKarta)) return `HUF Member ${i + 1}: enter the relationship to Karta.`;
    }
  }

  if (type === 'Partnership' || type === 'LLP') {
    const partners = kyc.partners || [];
    if (partners.length < 2) {
      return type === 'LLP' ? 'An LLP must have at least 2 designated partners.' : 'A partnership firm must have at least 2 partners.';
    }
    let totalRatio = 0;
    for (let i = 0; i < partners.length; i += 1) {
      const p = partners[i];
      const who = type === 'LLP' ? `Designated Partner ${i + 1}` : `Partner ${i + 1}`;
      if (clean(p.name).length < 2) return `${who}: enter the full legal name.`;
      if (type === 'Partnership' && !clean(p.designation)) return `${who}: enter the designation.`;
      if (!EMAIL.test(clean(p.email))) return `${who}: enter a valid email address.`;
      if (!/^\d{10}$/.test(phone(p.phone))) return `${who}: enter a 10-digit mobile number.`;
      if (!PAN.test(clean(p.panNumber).toUpperCase())) return `${who}: enter a valid personal PAN.`;
      if (!p.idProofType) return `${who}: select the type of identity proof.`;
      if (!clean(p.residentialAddress)) return `${who}: enter the residential address.`;
      if (type === 'Partnership') {
        const ratio = Number(p.profitSharingRatio);
        if (!Number.isFinite(ratio) || ratio <= 0 || ratio > 100) return `${who}: enter a valid profit-sharing ratio (1-100).`;
        totalRatio += ratio;
      } else {
        if (!clean(p.countryOfResidence)) return `${who}: enter the country of residence.`;
        if (!/^\d{8}$/.test(clean(p.dinDpin))) return `${who}: enter a valid 8-digit DIN/DPIN.`;
        if (!p.consentToAct) return `${who}: consent to act as a designated partner is required.`;
      }
      if (!p.files?.pan) return `${who}: please upload the personal PAN card.`;
      if (p.idProofType !== 'PAN Card' && !p.files?.id) return `${who}: please upload the identity proof.`;
    }
    if (type === 'Partnership' && Math.abs(totalRatio - 100) > 0.01) {
      return `Combined profit-sharing ratio across all partners must total 100% (currently ${totalRatio}%).`;
    }
    if (type === 'LLP' && !clean(kyc.residencyFinancialYear)) {
      return 'Enter the financial year for the statutory resident-in-India declaration.';
    }
  }

  for (let i = 0; i < kyc.representatives.length; i += 1) {
    const r = kyc.representatives[i];
    const who = `Representative ${i + 1}`;
    if ((type === 'Partnership' || type === 'LLP') && r.isExistingPartner) {
      if (r.partnerIndex === '' || r.partnerIndex === undefined || !kyc.partners?.[Number(r.partnerIndex)]) {
        return `${who}: select an existing partner from the list.`;
      }
      continue;
    }
    if (type === 'One Person Company (OPC)' && r.isExistingSoleMember) continue;
    if (type === 'Hindu Undivided Family (HUF)' && r.isExistingKarta) continue;
    if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(type) && r.isExistingDirector) {
      if (r.directorIndex === '' || r.directorIndex === undefined || !kyc.directors?.[Number(r.directorIndex)]) {
        return `${who}: select an existing director from the list.`;
      }
      continue;
    }
    if (clean(r.name).length < 2) return `${who}: enter the full legal name.`;
    if (!r.designation) return `${who}: select the designation.`;
    if (!EMAIL.test(clean(r.email))) return `${who}: enter a valid email address.`;
    if (!/^\d{10}$/.test(phone(r.phone))) return `${who}: enter a 10-digit mobile number.`;
    if (!PAN.test(clean(r.panNumber).toUpperCase())) return `${who}: enter a valid personal PAN.`;
    if (!r.idProofType) return `${who}: select the type of identity proof.`;
    if (!r.files.pan) return `${who}: please upload the personal PAN card.`;
    if (r.idProofType !== 'PAN Card' && !r.files.id) return `${who}: please upload the identity proof.`;
    if (needsAssociationProof(r.designation, r.relationship) && !r.files.association) return `${who}: please upload proof of association with the business.`;
    if (needsAuthorityProof(r.designation, r.relationship) && !r.files.authority) return `${who}: please upload proof of authority to act for the business.`;
  }

  if (!kyc.declarations.accurate) return 'Please confirm that the submitted information is accurate.';
  if (!kyc.declarations.authentic) return 'Please accept the product authenticity declaration.';
  if (!kyc.declarations.policies) return 'Please accept the PLE vendor policies.';
  if (!kyc.declarations.agreement) return 'Please accept the PLE Vendor Agreement and applicable commercial terms.';
  if (['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(type) && !kyc.declarations.authority) {
    return 'Please confirm that you are authorised to submit this application.';
  }
  if (type === 'LLP') {
    if (!kyc.declarations.llpActive) return 'Please confirm that the LLP is legally registered and active.';
    if (!kyc.declarations.verificationConsent) return 'Please consent to verification of submitted business and identity information.';
  }
  if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(type)) {
    if (!kyc.declarations.companyActive) return 'Please confirm that the company is legally incorporated and active.';
    if (!kyc.declarations.verificationConsent) return 'Please consent to verification of submitted company, representative, identity and banking information.';
  }
  if (type === 'Hindu Undivided Family (HUF)') {
    if (!kyc.declarations.kartaCapacity) return 'Please confirm the HUF identity and Karta capacity declaration.';
    if (!kyc.declarations.membersList) return 'Please confirm the accuracy of declared members and coparceners.';
    if (!kyc.declarations.verificationConsent) return 'Please consent to verification of HUF, Karta, representative, identity and banking information.';
  }
  return null;
};

/** Adds the KYC fields and files to the registration FormData. `toPart` turns a picked file into a form part. */
export const appendKyc = (data, { form, kyc }, toPart = (f) => f) => {
  const file = (field, f) => { if (f) data.append(field, toPart(f)); };
  data.append('kycVersion', '2');
  if (form.businessType === 'LLP') {
    data.append('llpin', clean(kyc.llpin).toUpperCase());
    data.append('dateOfIncorporation', clean(kyc.dateOfIncorporation));
    data.append('residencyFinancialYear', clean(kyc.residencyFinancialYear));
    data.append('residencyPartnerIndex', String(kyc.residencyPartnerIndex ?? ''));
  }
  if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(form.businessType)) {
    data.append('cin', clean(kyc.cin).toUpperCase());
    data.append('dateOfIncorporation', clean(kyc.dateOfIncorporation));
    if (form.businessType === 'Public Limited') {
      data.append('listingStatus', clean(kyc.listingStatus));
      if (kyc.listingStatus === 'Listed') {
        data.append('stockExchange', clean(kyc.stockExchange));
        data.append('scripCode', clean(kyc.scripCode).toUpperCase());
      }
    }
    if (form.businessType === 'One Person Company (OPC)') {
      const m = kyc.soleMember || {};
      data.append('soleMember', JSON.stringify({
        name: clean(m.name), capacity: clean(m.capacity) || 'Sole Member / Subscriber',
        email: clean(m.email), phone: phone(m.phone), panNumber: clean(m.panNumber).toUpperCase(),
        idProofType: m.idProofType, dateOfBirth: clean(m.dateOfBirth),
        residentialAddress: clean(m.residentialAddress), shareholding: clean(m.shareholding),
        memberDeclaration: Boolean(m.memberDeclaration),
      }));
      file('soleMember_pan', m.files?.pan);
      if (m.idProofType !== 'PAN Card') file('soleMember_id', m.files?.id);

      const nom = kyc.nominee || {};
      data.append('nominee', JSON.stringify({
        name: clean(nom.name), indianCitizen: Boolean(nom.indianCitizen), dateOfBirth: clean(nom.dateOfBirth),
        email: clean(nom.email), phone: phone(nom.phone), panNumber: clean(nom.panNumber).toUpperCase(),
        idProofType: nom.idProofType, residentialAddress: clean(nom.residentialAddress),
        nomineeDeclaration: Boolean(nom.nomineeDeclaration),
      }));
      file('nominee_pan', nom.files?.pan);
      if (nom.idProofType !== 'PAN Card') file('nominee_id', nom.files?.id);
      file('nominee_consent', nom.files?.consent);
    }
    file('boardResolution', kyc.files.boardResolution);
    const directors = kyc.directors || [];
    data.append('directors', JSON.stringify(directors.map((d) => (
      form.businessType === 'One Person Company (OPC)' && d.sameAsSoleMember
        ? { sameAsSoleMember: true, din: clean(d.din).toUpperCase(), designation: clean(d.designation) }
        : {
            sameAsSoleMember: false,
            name: clean(d.name),
            din: clean(d.din).toUpperCase(),
            designation: clean(d.designation),
            email: clean(d.email),
            phone: phone(d.phone),
            panNumber: clean(d.panNumber).toUpperCase(),
            idProofType: d.idProofType,
            residentialAddress: clean(d.residentialAddress),
          }
    ))));
    directors.forEach((d, i) => {
      if (form.businessType === 'One Person Company (OPC)' && d.sameAsSoleMember) return;
      file(`director${i}_pan`, d.files?.pan);
      if (d.idProofType !== 'PAN Card') file(`director${i}_id`, d.files?.id);
    });
  }
  if (form.businessType === 'Hindu Undivided Family (HUF)') {
    if (clean(kyc.hufFormationDate)) data.append('hufFormationDate', clean(kyc.hufFormationDate));
    file('kartaAffidavit', kyc.files.kartaAffidavit);
    const k = kyc.karta || {};
    data.append('karta', JSON.stringify({
      name: clean(k.name), capacity: 'Karta', email: clean(k.email), phone: phone(k.phone),
      panNumber: clean(k.panNumber).toUpperCase(), idProofType: k.idProofType,
      dateOfBirth: clean(k.dateOfBirth), residentialAddress: clean(k.residentialAddress),
      kartaDeclaration: Boolean(k.kartaDeclaration),
    }));
    file('karta_pan', k.files?.pan);
    if (k.idProofType !== 'PAN Card') file('karta_id', k.files?.id);
    const members = kyc.hufMembers || [];
    data.append('hufMembers', JSON.stringify(members.map((m) => ({
      name: clean(m.name), relationshipToKarta: clean(m.relationshipToKarta),
      classification: m.classification || 'Member', dobOrAge: clean(m.dobOrAge), address: clean(m.address),
    }))));
    members.forEach((m, i) => file(`hufMember${i}_doc`, m.files?.doc));
  }
  if (form.businessType === 'Partnership' || form.businessType === 'LLP') {
    const partners = kyc.partners || [];
    data.append('partners', JSON.stringify(partners.map((p) => ({
      name: clean(p.name),
      ...(form.businessType === 'Partnership' ? { designation: clean(p.designation), profitSharingRatio: Number(p.profitSharingRatio) } : {}),
      email: clean(p.email),
      phone: phone(p.phone),
      panNumber: clean(p.panNumber).toUpperCase(),
      idProofType: p.idProofType,
      residentialAddress: clean(p.residentialAddress),
      ...(form.businessType === 'LLP' ? {
        countryOfResidence: clean(p.countryOfResidence),
        dinDpin: clean(p.dinDpin).toUpperCase(),
        consentToAct: Boolean(p.consentToAct),
      } : {}),
    }))));
    partners.forEach((p, i) => {
      file(`partner${i}_pan`, p.files?.pan);
      if (p.idProofType !== 'PAN Card') file(`partner${i}_id`, p.files?.id);
      if (form.businessType === 'LLP' && p.files?.consent) file(`partner${i}_consent`, p.files.consent);
    });
  }
  data.append('sellingCategories', form.sellingCategories || '');
  data.append('sellingBrands', clean(form.sellingBrands));
  data.append('alternatePhone', clean(form.alternatePhone));
  data.append('premisesType', form.premisesType);
  data.append('tanApplicable', String(kyc.tanApplicable));
  data.append('tanNumber', kyc.tanApplicable ? clean(kyc.tanNumber).toUpperCase() : '');

  file('panCard', kyc.files.panCard);
  companyDocumentsFor(form.businessType).forEach((doc) => file(doc.key, kyc.files[doc.key]));
  if (form.businessType === 'Partnership' && kyc.files?.vendorContract) file('vendorContract', kyc.files.vendorContract);
  if (kyc.tanApplicable) file('tanCertificate', kyc.files.tanCertificate);
  file('addressProof', kyc.files.addressProof);
  if (form.premisesType === 'owned_by_other') file('premisesRightToUse', kyc.files.premisesRightToUse);

  const others = OTHER_ADDRESS_TYPES.filter((t) => kyc.otherAddresses[t.value].on);
  data.append('otherAddresses', JSON.stringify(others.map((t) => {
    const a = kyc.otherAddresses[t.value];
    return { type: t.value, premisesType: a.premisesType, street: clean(a.street), city: clean(a.city), state: clean(a.state), pincode: clean(a.pincode) };
  })));
  others.forEach((t) => file(`addressProof_${t.value}`, kyc.otherAddresses[t.value].file));

  data.append('representatives', JSON.stringify(kyc.representatives.map((r) => {
    if ((form.businessType === 'Partnership' || form.businessType === 'LLP') && r.isExistingPartner) {
      return { isExistingPartner: true, partnerIndex: Number(r.partnerIndex) };
    }
    if (form.businessType === 'One Person Company (OPC)' && r.isExistingSoleMember) {
      return { isExistingSoleMember: true };
    }
    if (form.businessType === 'Hindu Undivided Family (HUF)' && r.isExistingKarta) {
      return { isExistingKarta: true };
    }
    if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(form.businessType) && r.isExistingDirector) {
      return { isExistingDirector: true, directorIndex: Number(r.directorIndex) };
    }
    return {
      isExistingPartner: false,
      isExistingDirector: false,
      name: clean(r.name), designation: r.designation, ...(r.relationship ? { relationship: r.relationship } : {}),
      email: clean(r.email), phone: phone(r.phone), panNumber: clean(r.panNumber).toUpperCase(), idProofType: r.idProofType,
    };
  })));
  kyc.representatives.forEach((r, i) => {
    if (((form.businessType === 'Partnership' || form.businessType === 'LLP') && r.isExistingPartner)
      || (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(form.businessType) && r.isExistingDirector)
      || (form.businessType === 'One Person Company (OPC)' && r.isExistingSoleMember)
      || (form.businessType === 'Hindu Undivided Family (HUF)' && r.isExistingKarta)) {
      ['association', 'authority'].forEach((k) => file(`rep${i}_${k}`, r.files[k]));
      return;
    }
    ['pan', 'association', 'poaa', 'authority'].forEach((k) => file(`rep${i}_${k}`, r.files[k]));
    if (r.idProofType !== 'PAN Card') file(`rep${i}_id`, r.files.id);
  });

  data.append('declareAccurate', String(kyc.declarations.accurate));
  data.append('declareAuthentic', String(kyc.declarations.authentic));
  data.append('acceptPolicies', String(kyc.declarations.policies));
  data.append('acceptAgreement', String(kyc.declarations.agreement));
  if (['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(form.businessType)) {
    data.append('declareAuthority', String(kyc.declarations.authority));
  }
  if (form.businessType === 'LLP') {
    data.append('declareLlpActive', String(kyc.declarations.llpActive));
    data.append('declareVerificationConsent', String(kyc.declarations.verificationConsent));
  }
  if (['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(form.businessType)) {
    data.append('declareCompanyActive', String(kyc.declarations.companyActive));
    data.append('declareVerificationConsent', String(kyc.declarations.verificationConsent));
  }
  if (form.businessType === 'Hindu Undivided Family (HUF)') {
    data.append('declareKartaCapacity', String(kyc.declarations.kartaCapacity));
    data.append('declareMembersList', String(kyc.declarations.membersList));
    data.append('declareVerificationConsent', String(kyc.declarations.verificationConsent));
  }
};
