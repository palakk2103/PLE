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
        {kyc.llpin && <p className="text-xs text-gray-600">LLPIN: <span className="font-semibold text-gray-800 font-mono">{kyc.llpin}</span></p>}
        {kyc.cin && <p className="text-xs text-gray-600">CIN: <span className="font-semibold text-gray-800 font-mono">{kyc.cin}</span></p>}
        {kyc.dateOfIncorporation && <p className="text-xs text-gray-600">Date of Incorporation: <span className="font-semibold text-gray-800">{kyc.dateOfIncorporation}</span></p>}
        {kyc.listingStatus && (
          <p className="text-xs text-gray-600">
            Listing Status: <span className="font-semibold text-gray-800">{kyc.listingStatus}</span>
            {kyc.listingStatus === 'Listed' && kyc.stockExchange ? ` (${kyc.stockExchange} · ${kyc.scripCode})` : ''}
          </p>
        )}
        {kyc.hufFormationDate && <p className="text-xs text-gray-600">Date of HUF Formation: <span className="font-semibold text-gray-800">{kyc.hufFormationDate}</span></p>}
        {kyc.alternatePhone && <p className="text-xs text-gray-600">Alternate contact: <span className="font-semibold text-gray-800">{kyc.alternatePhone}</span></p>}
        <Doc label="Business PAN card" file={kyc.panCard} />
        {businessType === 'Proprietorship' && <Doc label="Proprietorship Declaration" file={kyc.proprietorshipDeclaration} />}
        {businessType === 'Hindu Undivided Family (HUF)' && (
          <>
            <Doc label="HUF Declaration / Deed" file={kyc.hufDeclaration} />
            {kyc.kartaAffidavit && <Doc label="Karta Affidavit / Supporting Statement" file={kyc.kartaAffidavit} />}
          </>
        )}
        {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) && (
          <>
            <Doc label="Memorandum of Association (MOA)" file={kyc.moa} />
            <Doc label="Articles of Association (AOA)" file={kyc.aoa} />
            {kyc.boardResolution && <Doc label="Board Resolution / Company Authorisation" file={kyc.boardResolution} />}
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
              {labelOf(OTHER_ADDRESS_TYPES, a.type)} {a.premisesType ? `(${labelOf(PREMISES_TYPES, a.premisesType)})` : ''}: <span className="font-semibold text-gray-800">{a.street}, {a.city}, {a.state} - {a.pincode}</span>
            </p>
            <Doc label={`Proof for the ${labelOf(OTHER_ADDRESS_TYPES, a.type).toLowerCase()}`} file={a.proof} />
          </div>
        ))}
      </div>

      {(kyc.partners || []).length > 0 && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">{businessType === 'LLP' ? 'Designated partners' : 'Partners'}</h4>
          {kyc.residency && (
            <p className={`text-xs px-2.5 py-1.5 rounded-lg ${kyc.residency.flagged ? 'bg-red-50 text-red-700' : 'bg-green-50 text-green-700'}`}>
              Residency (FY {kyc.residency.financialYear}): {kyc.residency.flagged ? 'FLAGGED — No resident designated partner declared' : `${kyc.residency.partnerName} (120+ days in India)`}
            </p>
          )}
          {kyc.partners.map((p, i) => (
            <div key={i} className={`space-y-2 ${i ? 'pt-3 border-t' : ''}`}>
              <p className="text-sm font-semibold text-gray-800">
                {p.name}
                {p.designation ? <span className="font-normal text-gray-500"> ({p.designation})</span> : null}
                {p.profitSharingRatio !== undefined ? <span className="ml-2 text-xs text-purple-700 font-semibold">{p.profitSharingRatio}% share</span> : null}
                {p.dinDpin ? <span className="ml-2 text-xs text-gray-600 font-mono">DIN/DPIN: {p.dinDpin}</span> : null}
              </p>
              <p className="text-xs text-gray-600">{p.email} · {p.phone} · PAN {p.panNumber} · {p.residentialAddress}{p.countryOfResidence ? ` (${p.countryOfResidence})` : ''}</p>
              {p.consentToAct && <p className="text-xs text-green-700">Consent to act recorded{p.consentAt ? ` on ${new Date(p.consentAt).toLocaleString('en-IN')}` : ''}</p>}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Doc label="Personal PAN card" file={p.panCard} />
                {p.idProofType !== 'PAN Card' && <Doc label={p.idProofType} file={p.idProof} />}
                {p.consentDoc && <Doc label="Consent document" file={p.consentDoc} />}
              </div>
            </div>
          ))}
        </div>
      )}

      {kyc.soleMember && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">Sole Member (OPC)</h4>
          <p className="text-sm font-semibold text-gray-800">{kyc.soleMember.name} <span className="font-normal text-gray-500">({kyc.soleMember.capacity} · {kyc.soleMember.shareholding})</span></p>
          <p className="text-xs text-gray-600">{kyc.soleMember.email} · {kyc.soleMember.phone} · PAN {kyc.soleMember.panNumber} · DOB {kyc.soleMember.dateOfBirth}</p>
          <p className="text-xs text-gray-600">{kyc.soleMember.residentialAddress}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <Doc label="Personal PAN card" file={kyc.soleMember.panCard} />
            {kyc.soleMember.idProofType !== 'PAN Card' && <Doc label={kyc.soleMember.idProofType} file={kyc.soleMember.idProof} />}
          </div>
        </div>
      )}

      {kyc.nominee && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">Nominee (OPC)</h4>
          <p className="text-sm font-semibold text-gray-800">{kyc.nominee.name} <span className="font-normal text-gray-500">({kyc.nominee.indianCitizen ? 'Indian Citizen' : ''})</span></p>
          <p className="text-xs text-gray-600">{kyc.nominee.email} · {kyc.nominee.phone} · PAN {kyc.nominee.panNumber} · DOB {kyc.nominee.dateOfBirth}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <Doc label="Personal PAN card" file={kyc.nominee.panCard} />
            {kyc.nominee.idProofType !== 'PAN Card' && <Doc label={kyc.nominee.idProofType} file={kyc.nominee.idProof} />}
            <Doc label="Nominee Prior Written Consent" file={kyc.nominee.consentDoc} />
          </div>
        </div>
      )}

      {kyc.karta && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">Karta (HUF)</h4>
          <p className="text-sm font-semibold text-gray-800">{kyc.karta.name}</p>
          <p className="text-xs text-gray-600">{kyc.karta.email} · {kyc.karta.phone} · PAN {kyc.karta.panNumber} · DOB {kyc.karta.dateOfBirth}</p>
          <p className="text-xs text-gray-600">{kyc.karta.residentialAddress}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <Doc label="Personal PAN card" file={kyc.karta.panCard} />
            {kyc.karta.idProofType !== 'PAN Card' && <Doc label={kyc.karta.idProofType} file={kyc.karta.idProof} />}
          </div>
        </div>
      )}

      {(kyc.hufMembers || []).length > 0 && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">HUF Members / Coparceners</h4>
          {kyc.hufMembers.map((m, i) => (
            <div key={i} className={`space-y-1 ${i ? 'pt-2 border-t' : ''}`}>
              <p className="text-xs font-semibold text-gray-800">{m.name} ({m.classification} · {m.relationshipToKarta})</p>
              {(m.dobOrAge || m.address) && <p className="text-xs text-gray-600">{[m.dobOrAge, m.address].filter(Boolean).join(' · ')}</p>}
              {m.supportingDoc && <Doc label="Supporting Document" file={m.supportingDoc} />}
            </div>
          ))}
        </div>
      )}

      {(kyc.directors || []).length > 0 && (
        <div className={card}>
          <h4 className="font-bold text-gray-800 text-sm">Directors</h4>
          {kyc.directors.map((d, i) => (
            <div key={i} className={`space-y-2 ${i ? 'pt-3 border-t' : ''}`}>
              <p className="text-sm font-semibold text-gray-800">
                {d.name} <span className="font-normal text-gray-500">({d.designation})</span>
                {d.din ? <span className="ml-2 text-xs text-gray-600 font-mono">DIN: {d.din}</span> : null}
              </p>
              <p className="text-xs text-gray-600">{d.email} · {d.phone} · PAN {d.panNumber} · {d.residentialAddress}</p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <Doc label="Personal PAN card" file={d.panCard} />
                {d.idProofType !== 'PAN Card' && <Doc label={d.idProofType} file={d.idProof} />}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={card}>
        <h4 className="font-bold text-gray-800 text-sm">Authorised representatives</h4>
        {(kyc.representatives || []).map((r, i) => (
          <div key={i} className={`space-y-2 ${i ? 'pt-3 border-t' : ''}`}>
            <p className="text-sm font-semibold text-gray-800">
              {r.name} <span className="font-normal text-gray-500">({r.designation}{r.relationship ? ` · ${r.relationship}` : ''})</span>
              {r.isExistingPartner && <span className="ml-2 text-[11px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">Linked Partner</span>}
              {r.isExistingDirector && <span className="ml-2 text-[11px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded-full">Linked Director</span>}
            </p>
            <p className="text-xs text-gray-600">{r.email} · {r.phone} · PAN {r.panNumber}</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <Doc label="Personal PAN card" file={r.panCard} />
              {r.idProofType !== 'PAN Card' && <Doc label={r.idProofType} file={r.idProof} />}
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
