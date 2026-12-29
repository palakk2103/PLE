/**
 * What a B2B company record looks like to the person asking for it.
 * Employees get only what they need to shop and raise requests: never bank details,
 * signatory details, KYC documents or the onboarding history. A whitelist, so a field
 * added to the company later stays private until someone decides otherwise.
 */
const EMPLOYEE_COMPANY_FIELDS = [
    '_id', 'id', 'companyName', 'companyType', 'gstNumber', 'gstRegistered',
    'businessEmail', 'businessPhone', 'companyAddress', 'addressDetails', 'website',
    'companyLogo', 'verificationStatus', 'status', 'poRequired', 'createdAt', 'admin',
];

export const companyViewFor = (role, company) => {
    if (!company) return company;
    const plain = typeof company.toObject === 'function' ? company.toObject() : { ...company };
    delete plain.ownerSecretKey;
    if (role !== 'b2bEmployee') return plain;
    const out = {};
    for (const field of EMPLOYEE_COMPANY_FIELDS) {
        if (plain[field] !== undefined) out[field] = plain[field];
    }
    return out;
};
