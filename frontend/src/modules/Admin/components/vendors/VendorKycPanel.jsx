import { useEffect, useState } from 'react';
import { getVendorById } from '../../services/adminService';
import { PREMISES_TYPES, OTHER_ADDRESS_TYPES } from '../../../Vendor/utils/vendorKycRules';

const labelOf = (list, value) => list.find((x) => x.value === value)?.label || value;

const Doc = ({ label, file }) => (
  <div className="flex items-center justify-between gap-3 bg-white p-3 rounded-lg border">
    <span className="text-xs font-semibold text-gray-700">{label}</span>
    {file?.url ? (
      <a href={file.url} target="_blank" rel="noreferrer" title={file.name} className="text-xs text-purple-600 hover:underline font-semibold shrink-0">View File</a>
    ) : (
      <span className="text-xs text-gray-400 shrink-0">Not uploaded</span>
    )}
  </div>
);

/** KYC collected at registration. Vendors who registered on the older form have none. */
const VendorKycPanel = ({ vendorId, businessType }) => {
  const [kyc, setKyc] = useState(null);

  useEffect(() => {
    let live = true;
    // Fetched here: the vendor list, which the page may have the vendor from, does not carry KYC
    getVendorById(vendorId)
      .then((res) => { if (live) setKyc((res?.data ?? res)?.kyc || null); })
      .catch(() => {});
    return () => { live = false; };
  }, [vendorId]);

  if (!kyc) return null;
  const card = 'p-4 bg-gray-50 rounded-xl border space-y-3';
  return (
    <div className="mt-6 space-y-4" data-testid="vendor-kyc-panel">
      <h3 className="font-bold text-gray-800">KYC details</h3>

      <div className={card}>
        <h4 className="font-bold text-gray-800 text-sm">Tax and company documents</h4>
        {kyc.alternatePhone && <p className="text-xs text-gray-600">Alternate contact: <span className="font-semibold text-gray-800">{kyc.alternatePhone}</span></p>}
        <Doc label="Business PAN card" file={kyc.panCard} />
        {['Private Limited', 'Public Limited'].includes(businessType) && (
          <>
            <Doc label="Memorandum of Association (MOA)" file={kyc.moa} />
            <Doc label="Articles of Association (AOA)" file={kyc.aoa} />
          </>
        )}
        {businessType === 'LLP' && <Doc label="LLP Agreement" file={kyc.llpAgreement} />}
        {kyc.tan ? <Doc label={`TAN certificate (${kyc.tan.number})`} file={kyc.tan.certificate} /> : <p className="text-xs text-gray-500">TAN: vendor said it does not apply</p>}
      </div>

      <div className={card}>
        <h4 className="font-bold text-gray-800 text-sm">Business premises</h4>
        <p className="text-xs text-gray-600">Type: <span className="font-semibold text-gray-800">{labelOf(PREMISES_TYPES, kyc.premises?.type)}</span></p>
        <Doc label="Business address proof" file={kyc.premises?.addressProof} />
        {kyc.premises?.type === 'owned_by_other' && <Doc label="Right to use the premises (optional)" file={kyc.premises?.rightToUse} />}
        {(kyc.otherAddresses || []).map((a) => (
          <div key={a.type} className="space-y-2 pt-2 border-t">
            <p className="text-xs text-gray-600">
              {labelOf(OTHER_ADDRESS_TYPES, a.type)}: <span className="font-semibold text-gray-800">{a.street}, {a.city}, {a.state} - {a.pincode}</span>
            </p>
            <Doc label={`Proof for the ${labelOf(OTHER_ADDRESS_TYPES, a.type).toLowerCase()}`} file={a.proof} />
          </div>
        ))}
      </div>

      <div className={card}>
        <h4 className="font-bold text-gray-800 text-sm">Authorised representatives</h4>
        {(kyc.representatives || []).map((r, i) => (
          <div key={i} className={`space-y-2 ${i ? 'pt-3 border-t' : ''}`}>
            <p className="text-sm font-semibold text-gray-800">{r.name} <span className="font-normal text-gray-500">({r.designation})</span></p>
            <p className="text-xs text-gray-600">{r.email} · {r.phone} · PAN {r.panNumber}{r.aadhaarLast4 ? ` · Aadhaar ending ${r.aadhaarLast4}` : ''}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <Doc label="Personal PAN card" file={r.panCard} />
              <Doc label={r.idProofType} file={r.idProof} />
              <Doc label="Aadhaar card" file={r.aadhaarCard} />
              <Doc label="Proof of association" file={r.associationProof} />
              <Doc label="Proof of authority" file={r.authorityProof} />
            </div>
          </div>
        ))}
      </div>

      {kyc.selling && (
        <div className={card} data-testid="vendor-selling-info">
          <h4 className="font-bold text-gray-800 text-sm">What the vendor sells</h4>
          <p className="text-xs text-gray-600">Product categories: <span className="font-semibold text-gray-800">{kyc.selling.categories?.join(', ') || 'None given'}</span></p>
          <p className="text-xs text-gray-600">Brands: <span className="font-semibold text-gray-800">{kyc.selling.brands?.join(', ') || 'None given'}</span></p>
        </div>
      )}

      {kyc.declarations?.acceptedAt && (
        <p className="text-xs text-gray-500">
          Accuracy declaration, product authenticity declaration and vendor policies accepted on {new Date(kyc.declarations.acceptedAt).toLocaleString('en-IN')}.
        </p>
      )}
    </div>
  );
};

export default VendorKycPanel;
