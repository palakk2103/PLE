/**
 * Vendor registration KYC: what the form asks for and checks before submitting.
 * The same file is used by the web app and the Vendor app; keep the two copies identical.
 * The backend enforces these rules again (backend/src/services/vendorKyc.service.js).
 */

export const BUSINESS_TYPES = [
  'Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Public Limited', 'Other',
];

export const PREMISES_TYPES = [
  { value: 'rented', label: 'Rented premises', proof: 'Rent agreement or lease agreement' },
  { value: 'company_owned', label: 'Company-owned premises', proof: 'Sale deed, title deed or other ownership document in the company’s name' },
  { value: 'leased_commercial', label: 'Leased commercial / industrial premises', proof: 'Lease, allotment or possession document' },
  { value: 'owned_by_other', label: 'Owned by a director, proprietor or another person', proof: 'Ownership document of the premises' },
];

export const OTHER_ADDRESS_TYPES = [
  { value: 'operating', label: 'Operating address' },
  { value: 'warehouse', label: 'Warehouse address' },
  { value: 'dispatch', label: 'Dispatch address' },
];

export const DESIGNATIONS = ['Director', 'Partner', 'Proprietor', 'Owner', 'Employee', 'Authorised Representative'];
export const ID_PROOF_TYPES = ['Voter ID', 'Passport', 'Driving Licence'];
export const MAX_REPRESENTATIVES = 5;

/** The main registration / incorporation document for a business constitution. */
export const registrationProofFor = (type) => {
  switch (type) {
    case 'Private Limited':
    case 'Public Limited': return { label: 'Certificate of Incorporation', required: true };
    case 'LLP': return { label: 'LLP Certificate of Incorporation', required: true };
    case 'Partnership': return { label: 'Firm Registration Certificate (if registered)', required: false };
    case 'Proprietorship': return { label: 'Business registration proof (local licence or Udyam registration)', required: true };
    case 'Other': return { label: 'Business Registration Certificate', required: true };
    default: return { label: 'Business Registration Proof', required: true };
  }
};

/** Further company documents, on top of the registration proof. All are required. */
export const companyDocumentsFor = (type) => {
  switch (type) {
    case 'Private Limited':
    case 'Public Limited': return [
      { key: 'moa', label: 'Memorandum of Association (MOA)' },
      { key: 'aoa', label: 'Articles of Association (AOA)' },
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
  (type === 'Partnership' ? 'Partnership Deed' : 'Signed & Sealed Partnership Agreement');

export const needsAuthorityProof = (designation) => ['Employee', 'Authorised Representative'].includes(designation);
export const needsAssociationProof = (designation) => designation !== 'Proprietor';

const emptyRepresentative = () => ({
  id: Math.random().toString(36).slice(2),
  name: '', designation: '', email: '', phone: '', panNumber: '', idProofType: '', aadhaarLast4: '',
  files: { pan: null, id: null, aadhaar: null, association: null, authority: null },
});
export const newRepresentative = emptyRepresentative;

export const initialKyc = () => ({
  tanApplicable: false,
  tanNumber: '',
  files: { panCard: null, tanCertificate: null, addressProof: null, premisesRightToUse: null, moa: null, aoa: null, llpAgreement: null },
  otherAddresses: Object.fromEntries(OTHER_ADDRESS_TYPES.map((t) => [t.value, { on: false, street: '', city: '', state: '', pincode: '', file: null }])),
  representatives: [emptyRepresentative()],
  declarations: { accurate: false, authentic: false, policies: false },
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
  if (needsBusinessLetter(type, settings) && !files.businessLetter) return `Please upload the ${businessLetterLabel(type)}.`;

  if (kyc.tanApplicable) {
    if (!TAN.test(clean(kyc.tanNumber).toUpperCase())) return 'Enter a valid TAN, for example ABCD12345E.';
    if (!kyc.files.tanCertificate) return 'Please upload the TAN certificate.';
  }

  if (!clean(form.businessAddress) || !clean(form.city) || !clean(form.state)) return 'Enter the business address, city and state.';
  if (!PINCODE.test(clean(form.pincode))) return 'Enter a valid 6-digit PIN code for the business address.';
  if (!form.premisesType) return 'Select the type of business premises.';
  if (!kyc.files.addressProof) return 'Please upload the business address proof.';
  for (const t of OTHER_ADDRESS_TYPES) {
    const a = kyc.otherAddresses[t.value];
    if (!a.on) continue;
    const name = t.label.toLowerCase();
    if (!clean(a.street) || !clean(a.city) || !clean(a.state)) return `Enter the ${name}, city and state.`;
    if (!PINCODE.test(clean(a.pincode))) return `Enter a valid 6-digit PIN code for the ${name}.`;
    if (!a.file) return `Please upload the proof for the ${name}.`;
  }

  for (let i = 0; i < kyc.representatives.length; i += 1) {
    const r = kyc.representatives[i];
    const who = `Representative ${i + 1}`;
    if (clean(r.name).length < 2) return `${who}: enter the full legal name.`;
    if (!r.designation) return `${who}: select the designation.`;
    if (!EMAIL.test(clean(r.email))) return `${who}: enter a valid email address.`;
    if (!/^\d{10}$/.test(phone(r.phone))) return `${who}: enter a 10-digit mobile number.`;
    if (!PAN.test(clean(r.panNumber).toUpperCase())) return `${who}: enter a valid personal PAN.`;
    if (!r.idProofType) return `${who}: select the type of identity proof.`;
    if (!/^\d{4}$/.test(clean(r.aadhaarLast4))) return `${who}: enter the last 4 digits of the Aadhaar number.`;
    if (!r.files.aadhaar) return `${who}: please upload the Aadhaar card.`;
    if (!r.files.pan) return `${who}: please upload the personal PAN card.`;
    if (!r.files.id) return `${who}: please upload the identity proof.`;
    if (needsAssociationProof(r.designation) && !r.files.association) return `${who}: please upload proof of association with the business.`;
    if (needsAuthorityProof(r.designation) && !r.files.authority) return `${who}: please upload proof of authority to act for the business.`;
  }

  if (!kyc.declarations.accurate) return 'Please confirm that the submitted information is accurate.';
  if (!kyc.declarations.authentic) return 'Please accept the product authenticity declaration.';
  if (!kyc.declarations.policies) return 'Please accept the PLE vendor policies.';
  return null;
};

/** Adds the KYC fields and files to the registration FormData. `toPart` turns a picked file into a form part. */
export const appendKyc = (data, { form, kyc }, toPart = (f) => f) => {
  const file = (field, f) => { if (f) data.append(field, toPart(f)); };
  data.append('kycVersion', '2');
  data.append('sellingCategories', form.sellingCategories || '');
  data.append('sellingBrands', clean(form.sellingBrands));
  data.append('alternatePhone', clean(form.alternatePhone));
  data.append('premisesType', form.premisesType);
  data.append('tanApplicable', String(kyc.tanApplicable));
  data.append('tanNumber', kyc.tanApplicable ? clean(kyc.tanNumber).toUpperCase() : '');

  file('panCard', kyc.files.panCard);
  companyDocumentsFor(form.businessType).forEach((doc) => file(doc.key, kyc.files[doc.key]));
  if (kyc.tanApplicable) file('tanCertificate', kyc.files.tanCertificate);
  file('addressProof', kyc.files.addressProof);
  if (form.premisesType === 'owned_by_other') file('premisesRightToUse', kyc.files.premisesRightToUse);

  const others = OTHER_ADDRESS_TYPES.filter((t) => kyc.otherAddresses[t.value].on);
  data.append('otherAddresses', JSON.stringify(others.map((t) => {
    const a = kyc.otherAddresses[t.value];
    return { type: t.value, street: clean(a.street), city: clean(a.city), state: clean(a.state), pincode: clean(a.pincode) };
  })));
  others.forEach((t) => file(`addressProof_${t.value}`, kyc.otherAddresses[t.value].file));

  data.append('representatives', JSON.stringify(kyc.representatives.map((r) => ({
    name: clean(r.name), designation: r.designation, email: clean(r.email),
    phone: phone(r.phone), panNumber: clean(r.panNumber).toUpperCase(), idProofType: r.idProofType, aadhaarLast4: clean(r.aadhaarLast4),
  }))));
  kyc.representatives.forEach((r, i) => {
    ['pan', 'id', 'aadhaar', 'association', 'authority'].forEach((k) => file(`rep${i}_${k}`, r.files[k]));
  });

  data.append('declareAccurate', String(kyc.declarations.accurate));
  data.append('declareAuthentic', String(kyc.declarations.authentic));
  data.append('acceptPolicies', String(kyc.declarations.policies));
};
