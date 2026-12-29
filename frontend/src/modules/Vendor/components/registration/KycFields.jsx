import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  DESIGNATIONS, RELATIONSHIPS, ID_PROOF_TYPES, MAX_REPRESENTATIVES, OTHER_ADDRESS_TYPES, premisesTypesFor,
  companyDocumentsFor, needsAssociationProof, needsAuthorityProof, newRepresentative, newPartner, newDirector, newHufMember,
} from '../../utils/vendorKycRules';

const input = 'w-full px-4 py-2.5 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 text-sm';
const box = 'bg-gray-50/50 p-4 rounded-2xl border-2 border-dashed border-gray-200';

const Label = ({ children, required }) => (
  <label className="block text-sm font-semibold text-gray-700 mb-2">
    {children} {required && <span className="text-red-500">*</span>}
  </label>
);

export function FileField({ name, label, required, hint, file, onChange }) {
  const pick = (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(f.name.split('.').pop().toLowerCase())) {
      return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
    }
    if (f.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
    onChange(f);
  };
  return (
    <div data-testid={`file-${name}`}>
      <Label required={required}>{label}</Label>
      {hint && <p className="text-[11px] text-gray-500 -mt-1 mb-2">{hint}</p>}
      {file ? (
        <div className="flex items-center justify-between bg-white p-3 rounded-xl border border-gray-200">
          <div className="flex flex-col min-w-0 mr-4">
            <span className="text-sm font-medium text-gray-800 truncate">{file.name}</span>
            <span className="text-xs text-gray-500">{(file.size / (1024 * 1024)).toFixed(2)} MB</span>
          </div>
          <div className="flex gap-3 shrink-0">
            <label className="cursor-pointer text-xs font-semibold text-primary-600 hover:text-primary-700">
              Replace
              <input type="file" name={name} accept=".pdf,.jpg,.jpeg,.png" onChange={pick} className="hidden" />
            </label>
            <button type="button" onClick={() => onChange(null)} className="text-xs font-semibold text-red-600 hover:text-red-700">Remove</button>
          </div>
        </div>
      ) : (
        <>
          <input type="file" name={name} accept=".pdf,.jpg,.jpeg,.png" onChange={pick} className="w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-primary-50 file:text-primary-700 hover:file:bg-primary-100" />
          <p className="text-[11px] text-gray-500 mt-1">PDF, JPG or PNG, up to 10MB</p>
        </>
      )}
    </div>
  );
}

const setFileIn = (setKyc, key) => (f) => setKyc((k) => ({ ...k, files: { ...k.files, [key]: f } }));

/** Business PAN card, the extra company documents for this constitution, and TAN. */
export function TaxAndCompanyDocuments({ businessType, kyc, setKyc }) {
  return (
    <div className={`${box} space-y-4`}>
      {businessType === 'LLP' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label required>LLPIN</Label>
            <input type="text" name="llpin" value={kyc.llpin || ''} maxLength={15} placeholder="e.g. AAA-1234" onChange={(e) => setKyc((k) => ({ ...k, llpin: e.target.value.toUpperCase() }))} className={`${input} font-mono`} />
          </div>
          <div>
            <Label required>Date of Incorporation</Label>
            <input type="date" name="dateOfIncorporation" value={kyc.dateOfIncorporation || ''} onChange={(e) => setKyc((k) => ({ ...k, dateOfIncorporation: e.target.value }))} className={input} />
          </div>
        </div>
      )}
      {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <Label required>CIN (Corporate Identification Number)</Label>
            <input type="text" name="cin" value={kyc.cin || ''} maxLength={21} placeholder="e.g. U26209KA2025PTC212469" onChange={(e) => setKyc((k) => ({ ...k, cin: e.target.value.toUpperCase() }))} className={`${input} font-mono`} />
          </div>
          <div>
            <Label required>Date of Incorporation</Label>
            <input type="date" name="dateOfIncorporation" value={kyc.dateOfIncorporation || ''} onChange={(e) => setKyc((k) => ({ ...k, dateOfIncorporation: e.target.value }))} className={input} />
          </div>
          {businessType === 'Public Limited' && (
            <>
              <div>
                <Label required>Listing Status</Label>
                <select name="listingStatus" value={kyc.listingStatus || ''} onChange={(e) => setKyc((k) => ({ ...k, listingStatus: e.target.value }))} className={input}>
                  <option value="">Select listing status</option>
                  <option value="Listed">Listed</option>
                  <option value="Unlisted">Unlisted</option>
                </select>
              </div>
              {kyc.listingStatus === 'Listed' && (
                <>
                  <div>
                    <Label required>Stock Exchange</Label>
                    <input type="text" name="stockExchange" value={kyc.stockExchange || ''} placeholder="e.g. NSE / BSE" onChange={(e) => setKyc((k) => ({ ...k, stockExchange: e.target.value }))} className={input} />
                  </div>
                  <div>
                    <Label required>Scrip Code</Label>
                    <input type="text" name="scripCode" value={kyc.scripCode || ''} placeholder="e.g. 500325" onChange={(e) => setKyc((k) => ({ ...k, scripCode: e.target.value.toUpperCase() }))} className={`${input} font-mono`} />
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}
      {businessType === 'Hindu Undivided Family (HUF)' && (
        <div>
          <Label>Date of HUF Formation / Declaration (optional)</Label>
          <input type="date" name="hufFormationDate" value={kyc.hufFormationDate || ''} onChange={(e) => setKyc((k) => ({ ...k, hufFormationDate: e.target.value }))} className={input} />
        </div>
      )}
      <FileField
        name="panCard" label="Business PAN Card" required file={kyc.files.panCard} onChange={setFileIn(setKyc, 'panCard')}
        hint={businessType === 'Proprietorship' ? 'A proprietorship has no separate PAN. Upload the proprietor’s PAN card.' : (businessType === 'Hindu Undivided Family (HUF)' ? 'Upload the HUF PAN card (not the Karta’s personal PAN).' : null)}
      />
      {companyDocumentsFor(businessType).map((doc) => (
        <FileField key={doc.key} name={doc.key} label={doc.label} required file={kyc.files[doc.key]} onChange={setFileIn(setKyc, doc.key)} />
      ))}
      {businessType === 'Hindu Undivided Family (HUF)' && (
        <FileField
          name="kartaAffidavit"
          label="Karta Affidavit / Supporting Statement (optional)"
          file={kyc.files.kartaAffidavit}
          onChange={setFileIn(setKyc, 'kartaAffidavit')}
        />
      )}
      {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) && (
        <FileField
          name="boardResolution"
          label="Board Resolution / Company Authorisation"
          hint="Upload Board Resolution or valid company authorisation establishing authority to manage the PLE account and sign the PLE Vendor Contract."
          file={kyc.files.boardResolution}
          onChange={setFileIn(setKyc, 'boardResolution')}
        />
      )}
      <label className="flex items-center gap-2 text-sm font-semibold text-gray-700 cursor-pointer">
        <input type="checkbox" name="tanApplicable" checked={kyc.tanApplicable} onChange={(e) => setKyc((k) => ({ ...k, tanApplicable: e.target.checked }))} className="w-4 h-4" />
        TAN applies to my business
      </label>
      {kyc.tanApplicable && (
        <>
          <div>
            <Label required>TAN</Label>
            <input type="text" name="tanNumber" value={kyc.tanNumber} maxLength={10} placeholder="ABCD12345E" onChange={(e) => setKyc((k) => ({ ...k, tanNumber: e.target.value.toUpperCase() }))} className={`${input} font-mono`} />
          </div>
          <FileField name="tanCertificate" label="TAN Certificate" required file={kyc.files.tanCertificate} onChange={setFileIn(setKyc, 'tanCertificate')} />
        </>
      )}
    </div>
  );
}

/** Premises type with its proof, plus any operating / warehouse / dispatch address. */
export function AddressVerification({ businessType, premisesType, onPremisesType, kyc, setKyc }) {
  const allowedPremises = premisesTypesFor(businessType);
  const premises = allowedPremises.find((p) => p.value === premisesType);
  const patch = (type, value) => setKyc((k) => ({ ...k, otherAddresses: { ...k.otherAddresses, [type]: { ...k.otherAddresses[type], ...value } } }));
  return (
    <div className="space-y-4">
      <div className={`${box} space-y-4`}>
        <div>
          <Label required>Business premises</Label>
          <select name="premisesType" value={premisesType} onChange={(e) => onPremisesType(e.target.value)} className={input}>
            <option value="">Select premises type</option>
            {allowedPremises.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </div>
        <FileField name="addressProof" label="Business address proof" required hint={premises?.proof} file={kyc.files.addressProof} onChange={setFileIn(setKyc, 'addressProof')} />
        {premisesType === 'owned_by_other' && (
          <FileField name="premisesRightToUse" label="Proof that the business may use these premises" hint="For example a no-objection letter from the owner, if you have one." file={kyc.files.premisesRightToUse} onChange={setFileIn(setKyc, 'premisesRightToUse')} />
        )}
      </div>

      <div className={`${box} space-y-3`}>
        <p className="text-sm font-semibold text-gray-700">Do you use any address that is different from the registered office?</p>
        {OTHER_ADDRESS_TYPES.map((t) => {
          const a = kyc.otherAddresses[t.value];
          return (
            <div key={t.value}>
              <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                <input type="checkbox" name={`has_${t.value}`} checked={a.on} onChange={(e) => patch(t.value, { on: e.target.checked })} className="w-4 h-4" />
                {t.label}
              </label>
              {a.on && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3 mb-2 pl-6">
                  <select name={`${t.value}_premisesType`} value={a.premisesType || ''} onChange={(e) => patch(t.value, { premisesType: e.target.value })} className={`${input} md:col-span-2`}>
                    <option value="">Select premises type *</option>
                    {allowedPremises.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                  <input type="text" name={`${t.value}_street`} value={a.street} placeholder="Street, locality *" onChange={(e) => patch(t.value, { street: e.target.value })} className={`${input} md:col-span-2`} />
                  <input type="text" name={`${t.value}_city`} value={a.city} placeholder="City *" onChange={(e) => patch(t.value, { city: e.target.value })} className={input} />
                  <input type="text" name={`${t.value}_state`} value={a.state} placeholder="State *" onChange={(e) => patch(t.value, { state: e.target.value })} className={input} />
                  <input type="text" name={`${t.value}_pincode`} value={a.pincode} placeholder="PIN code *" maxLength={6} inputMode="numeric" onChange={(e) => patch(t.value, { pincode: e.target.value.replace(/\D/g, '') })} className={input} />
                  <div className="md:col-span-2">
                    <FileField name={`addressProof_${t.value}`} label={`Proof for the ${t.label.toLowerCase()}`} required file={a.file} onChange={(f) => patch(t.value, { file: f })} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PartnersSection({ businessType, kyc, setKyc }) {
  if (!['Partnership', 'LLP'].includes(businessType)) return null;
  const isLlp = businessType === 'LLP';
  const partners = kyc.partners || [];
  const patch = (id, value) => setKyc((k) => ({ ...k, partners: (k.partners || []).map((p) => (p.id === id ? { ...p, ...value } : p)) }));
  const patchFile = (id, key) => (f) => setKyc((k) => ({ ...k, partners: (k.partners || []).map((p) => (p.id === id ? { ...p, files: { ...p.files, [key]: f } } : p)) }));
  const totalRatio = partners.reduce((acc, p) => acc + (Number(p.profitSharingRatio) || 0), 0);

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <h3 className="text-lg font-semibold text-gray-800">{isLlp ? 'Designated Partners Information' : 'Partners / Owners Information'}</h3>
        {!isLlp && (
          <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${Math.abs(totalRatio - 100) <= 0.01 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-800'}`}>
            Profit-Sharing Total: {totalRatio}% / 100%
          </span>
        )}
      </div>
      <p className="text-xs text-gray-500 mb-4">
        {isLlp
          ? 'At least 2 designated partners are required. Add all designated partners shown in MCA records.'
          : 'Every partner must be added and undergo individual KYC. Combined profit-sharing ratios must total 100%.'}
      </p>
      <div className="space-y-4">
        {partners.map((p, i) => (
          <div key={p.id} className={`${box} space-y-4`} data-testid={`partner-${i}`}>
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-gray-800">{isLlp ? `Designated Partner ${i + 1}` : `Partner ${i + 1}`}</p>
              {partners.length > 2 && (
                <button type="button" onClick={() => setKyc((k) => ({ ...k, partners: k.partners.filter((x) => x.id !== p.id) }))} className="text-xs font-semibold text-red-600 hover:text-red-700">Remove</button>
              )}
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><Label required>Full legal name</Label><input type="text" name={`partner${i}_name`} value={p.name} onChange={(e) => patch(p.id, { name: e.target.value })} className={input} /></div>
              {!isLlp && (
                <div><Label required>Designation</Label><input type="text" name={`partner${i}_designation`} value={p.designation} placeholder="e.g. Managing Partner" onChange={(e) => patch(p.id, { designation: e.target.value })} className={input} /></div>
              )}
              <div><Label required>Email address</Label><input type="email" name={`partner${i}_email`} value={p.email} onChange={(e) => patch(p.id, { email: e.target.value })} className={input} /></div>
              <div><Label required>Mobile number</Label><input type="tel" name={`partner${i}_phone`} value={p.phone} placeholder="9876543210" onChange={(e) => patch(p.id, { phone: e.target.value })} className={input} /></div>
              <div><Label required>Personal PAN</Label><input type="text" name={`partner${i}_panNumber`} value={p.panNumber} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patch(p.id, { panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} /></div>
              <div>
                <Label required>Identity proof type</Label>
                <select name={`partner${i}_idProofType`} value={p.idProofType} onChange={(e) => patch(p.id, { idProofType: e.target.value })} className={input}>
                  <option value="">Select identity proof</option>
                  {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div className="md:col-span-2"><Label required>Residential address</Label><input type="text" name={`partner${i}_residentialAddress`} value={p.residentialAddress} onChange={(e) => patch(p.id, { residentialAddress: e.target.value })} className={input} /></div>
              {isLlp ? (
                <>
                  <div><Label required>Country of residence</Label><input type="text" name={`partner${i}_countryOfResidence`} value={p.countryOfResidence} onChange={(e) => patch(p.id, { countryOfResidence: e.target.value })} className={input} /></div>
                  <div><Label required>DIN / DPIN (8 digits)</Label><input type="text" name={`partner${i}_dinDpin`} value={p.dinDpin} maxLength={8} inputMode="numeric" placeholder="12345678" onChange={(e) => patch(p.id, { dinDpin: e.target.value.replace(/\D/g, '') })} className={`${input} font-mono`} /></div>
                </>
              ) : (
                <div><Label required>Profit-sharing ratio (%)</Label><input type="number" min="0.01" max="100" step="0.01" name={`partner${i}_profitSharingRatio`} value={p.profitSharingRatio} placeholder="e.g. 50" onChange={(e) => patch(p.id, { profitSharingRatio: e.target.value })} className={input} /></div>
              )}
            </div>
            <FileField name={`partner${i}_pan`} label="Personal PAN card" required file={p.files?.pan} onChange={patchFile(p.id, 'pan')} />
            {p.idProofType === 'PAN Card' ? (
              <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                Personal PAN card upload above satisfies both Personal PAN and Identity Proof requirements.
              </p>
            ) : (
              <FileField name={`partner${i}_id`} label={p.idProofType ? `${p.idProofType} copy` : 'Identity proof copy'} required file={p.files?.id} onChange={patchFile(p.id, 'id')} />
            )}
            {isLlp && (
              <>
                <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" name={`partner${i}_consentToAct`} checked={Boolean(p.consentToAct)} onChange={(e) => patch(p.id, { consentToAct: e.target.checked })} className="w-4 h-4 mt-0.5" />
                  <span>I confirm this designated partner has given consent to act in that capacity. <span className="text-red-500">*</span></span>
                </label>
                <FileField name={`partner${i}_consent`} label="Consent document (optional if electronic consent above applies)" file={p.files?.consent} onChange={patchFile(p.id, 'consent')} />
              </>
            )}
          </div>
        ))}
        {partners.length < 10 && (
          <button type="button" onClick={() => setKyc((k) => ({ ...k, partners: [...(k.partners || []), newPartner()] }))} className="text-sm font-semibold text-primary-700 hover:underline">
            + Add another {isLlp ? 'designated partner' : 'partner'}
          </button>
        )}

        {isLlp && (
          <div className={`${box} space-y-3`}>
            <p className="text-sm font-bold text-gray-800">Statutory Resident-in-India Requirement (Section 7, LLP Act)</p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label required>Financial Year</Label>
                <input type="text" name="residencyFinancialYear" value={kyc.residencyFinancialYear || ''} placeholder="2025-26" onChange={(e) => setKyc((k) => ({ ...k, residencyFinancialYear: e.target.value }))} className={input} />
              </div>
              <div>
                <Label>Resident Designated Partner (120+ days stay in India)</Label>
                <select name="residencyPartnerIndex" value={kyc.residencyPartnerIndex ?? ''} onChange={(e) => setKyc((k) => ({ ...k, residencyPartnerIndex: e.target.value }))} className={input}>
                  <option value="-1">None meets 120-day residency (flag for review)</option>
                  {partners.map((p, i) => <option key={p.id} value={String(i)}>{p.name || `Designated Partner ${i + 1}`}</option>)}
                </select>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function OpcMemberAndNomineeSection({ businessType, kyc, setKyc }) {
  if (businessType !== 'One Person Company (OPC)') return null;
  const m = kyc.soleMember || {};
  const nom = kyc.nominee || {};
  const patchM = (v) => setKyc((k) => ({ ...k, soleMember: { ...k.soleMember, ...v } }));
  const patchMFile = (key) => (f) => setKyc((k) => ({ ...k, soleMember: { ...k.soleMember, files: { ...k.soleMember?.files, [key]: f } } }));
  const patchN = (v) => setKyc((k) => ({ ...k, nominee: { ...k.nominee, ...v } }));
  const patchNFile = (key) => (f) => setKyc((k) => ({ ...k, nominee: { ...k.nominee, files: { ...k.nominee?.files, [key]: f } } }));

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-800 mb-1">Sole Member Information &amp; KYC</h3>
        <p className="text-xs text-gray-500 mb-3">An OPC has one current member who must be a natural person and an Indian citizen.</p>
        <div className={`${box} space-y-4`} data-testid="opc-sole-member">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><Label required>Full legal name</Label><input type="text" name="soleMember_name" value={m.name || ''} onChange={(e) => patchM({ name: e.target.value })} className={input} /></div>
            <div><Label required>Membership Capacity</Label><input type="text" name="soleMember_capacity" value={m.capacity || 'Sole Member / Subscriber'} onChange={(e) => patchM({ capacity: e.target.value })} className={input} /></div>
            <div><Label required>Email address</Label><input type="email" name="soleMember_email" value={m.email || ''} onChange={(e) => patchM({ email: e.target.value })} className={input} /></div>
            <div><Label required>Mobile number</Label><input type="tel" name="soleMember_phone" value={m.phone || ''} placeholder="9876543210" onChange={(e) => patchM({ phone: e.target.value })} className={input} /></div>
            <div><Label required>Personal PAN</Label><input type="text" name="soleMember_panNumber" value={m.panNumber || ''} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patchM({ panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} /></div>
            <div>
              <Label required>Identity proof type</Label>
              <select name="soleMember_idProofType" value={m.idProofType || ''} onChange={(e) => patchM({ idProofType: e.target.value })} className={input}>
                <option value="">Select identity proof</option>
                {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div><Label required>Date of Birth</Label><input type="date" name="soleMember_dob" value={m.dateOfBirth || ''} onChange={(e) => patchM({ dateOfBirth: e.target.value })} className={input} /></div>
            <div><Label required>Shareholding / Shares Held</Label><input type="text" name="soleMember_shareholding" value={m.shareholding || ''} placeholder="e.g. 10,000 Equity Shares" onChange={(e) => patchM({ shareholding: e.target.value })} className={input} /></div>
            <div className="md:col-span-2"><Label required>Residential address</Label><input type="text" name="soleMember_address" value={m.residentialAddress || ''} onChange={(e) => patchM({ residentialAddress: e.target.value })} className={input} /></div>
          </div>
          <FileField name="soleMember_pan" label="Sole Member Personal PAN card" required file={m.files?.pan} onChange={patchMFile('pan')} />
          {m.idProofType === 'PAN Card' ? (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">Personal PAN card upload above satisfies both Personal PAN and Identity Proof requirements.</p>
          ) : (
            <FileField name="soleMember_id" label={m.idProofType ? `${m.idProofType} copy` : 'Identity proof copy'} required file={m.files?.id} onChange={patchMFile('id')} />
          )}
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" name="soleMember_declaration" checked={Boolean(m.memberDeclaration)} onChange={(e) => patchM({ memberDeclaration: e.target.checked })} className="w-4 h-4 mt-0.5" />
            <span>I confirm the sole member is an Indian citizen and eligible under OPC rules (not a member/nominee of more than one OPC). <span className="text-red-500">*</span></span>
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-gray-800 mb-1">Nominee Information &amp; Consent</h3>
        <p className="text-xs text-gray-500 mb-3">The nominee must be an adult (18+) Indian citizen who has given prior written consent.</p>
        <div className={`${box} space-y-4`} data-testid="opc-nominee">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><Label required>Full legal name</Label><input type="text" name="nominee_name" value={nom.name || ''} onChange={(e) => patchN({ name: e.target.value })} className={input} /></div>
            <div><Label required>Date of Birth (must be 18+)</Label><input type="date" name="nominee_dob" value={nom.dateOfBirth || ''} onChange={(e) => patchN({ dateOfBirth: e.target.value })} className={input} /></div>
            <div><Label required>Email address</Label><input type="email" name="nominee_email" value={nom.email || ''} onChange={(e) => patchN({ email: e.target.value })} className={input} /></div>
            <div><Label required>Mobile number</Label><input type="tel" name="nominee_phone" value={nom.phone || ''} placeholder="9876543210" onChange={(e) => patchN({ phone: e.target.value })} className={input} /></div>
            <div><Label required>Personal PAN</Label><input type="text" name="nominee_panNumber" value={nom.panNumber || ''} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patchN({ panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} /></div>
            <div>
              <Label required>Identity proof type</Label>
              <select name="nominee_idProofType" value={nom.idProofType || ''} onChange={(e) => patchN({ idProofType: e.target.value })} className={input}>
                <option value="">Select identity proof</option>
                {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="md:col-span-2"><Label required>Residential address</Label><input type="text" name="nominee_address" value={nom.residentialAddress || ''} onChange={(e) => patchN({ residentialAddress: e.target.value })} className={input} /></div>
          </div>
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" name="nominee_citizen" checked={Boolean(nom.indianCitizen)} onChange={(e) => patchN({ indianCitizen: e.target.checked })} className="w-4 h-4 mt-0.5" />
            <span>I confirm the nominee is an Indian citizen. <span className="text-red-500">*</span></span>
          </label>
          <FileField name="nominee_pan" label="Nominee Personal PAN card" required file={nom.files?.pan} onChange={patchNFile('pan')} />
          {nom.idProofType === 'PAN Card' ? (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">Personal PAN card upload above satisfies both Personal PAN and Identity Proof requirements.</p>
          ) : (
            <FileField name="nominee_id" label={nom.idProofType ? `${nom.idProofType} copy` : 'Identity proof copy'} required file={nom.files?.id} onChange={patchNFile('id')} />
          )}
          <FileField name="nominee_consent" label="Nominee Prior Written Consent Record" required file={nom.files?.consent} onChange={patchNFile('consent')} />
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" name="nominee_declaration" checked={Boolean(nom.nomineeDeclaration)} onChange={(e) => patchN({ nomineeDeclaration: e.target.checked })} className="w-4 h-4 mt-0.5" />
            <span>I confirm nominee eligibility and that prior written consent has been obtained. <span className="text-red-500">*</span></span>
          </label>
        </div>
      </div>
    </div>
  );
}

export function HufKartaAndMembersSection({ businessType, kyc, setKyc }) {
  if (businessType !== 'Hindu Undivided Family (HUF)') return null;
  const k = kyc.karta || {};
  const members = kyc.hufMembers || [];
  const patchK = (v) => setKyc((state) => ({ ...state, karta: { ...state.karta, ...v } }));
  const patchKFile = (key) => (f) => setKyc((state) => ({ ...state, karta: { ...state.karta, files: { ...state.karta?.files, [key]: f } } }));
  const patchM = (id, v) => setKyc((state) => ({ ...state, hufMembers: (state.hufMembers || []).map((x) => (x.id === id ? { ...x, ...v } : x)) }));
  const patchMFile = (id) => (f) => setKyc((state) => ({ ...state, hufMembers: (state.hufMembers || []).map((x) => (x.id === id ? { ...x, files: { ...x.files, doc: f } } : x)) }));

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-semibold text-gray-800 mb-1">Karta Information &amp; KYC</h3>
        <p className="text-xs text-gray-500 mb-3">Identify the Karta as the principal representative of the HUF.</p>
        <div className={`${box} space-y-4`} data-testid="huf-karta">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div><Label required>Full legal name</Label><input type="text" name="karta_name" value={k.name || ''} onChange={(e) => patchK({ name: e.target.value })} className={input} /></div>
            <div><Label required>Date of Birth</Label><input type="date" name="karta_dob" value={k.dateOfBirth || ''} onChange={(e) => patchK({ dateOfBirth: e.target.value })} className={input} /></div>
            <div><Label required>Email address</Label><input type="email" name="karta_email" value={k.email || ''} onChange={(e) => patchK({ email: e.target.value })} className={input} /></div>
            <div><Label required>Mobile number</Label><input type="tel" name="karta_phone" value={k.phone || ''} placeholder="9876543210" onChange={(e) => patchK({ phone: e.target.value })} className={input} /></div>
            <div><Label required>Personal PAN</Label><input type="text" name="karta_panNumber" value={k.panNumber || ''} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patchK({ panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} /></div>
            <div>
              <Label required>Identity proof type</Label>
              <select name="karta_idProofType" value={k.idProofType || ''} onChange={(e) => patchK({ idProofType: e.target.value })} className={input}>
                <option value="">Select identity proof</option>
                {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div className="md:col-span-2"><Label required>Residential address</Label><input type="text" name="karta_address" value={k.residentialAddress || ''} onChange={(e) => patchK({ residentialAddress: e.target.value })} className={input} /></div>
          </div>
          <FileField name="karta_pan" label="Karta Personal PAN card" required file={k.files?.pan} onChange={patchKFile('pan')} />
          {k.idProofType === 'PAN Card' ? (
            <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">Personal PAN card upload above satisfies both Personal PAN and Identity Proof requirements.</p>
          ) : (
            <FileField name="karta_id" label={k.idProofType ? `${k.idProofType} copy` : 'Identity proof copy'} required file={k.files?.id} onChange={patchKFile('id')} />
          )}
          <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
            <input type="checkbox" name="karta_declaration" checked={Boolean(k.kartaDeclaration)} onChange={(e) => patchK({ kartaDeclaration: e.target.checked })} className="w-4 h-4 mt-0.5" />
            <span>I confirm the Karta&apos;s identity and capacity as Karta of the HUF. <span className="text-red-500">*</span></span>
          </label>
        </div>
      </div>

      <div>
        <h3 className="text-lg font-semibold text-gray-800 mb-1">HUF Members / Coparceners</h3>
        <p className="text-xs text-gray-500 mb-3">Declare family members and coparceners (individual PAN/ID KYC is not required for every member).</p>
        <div className="space-y-4">
          {members.map((m, i) => (
            <div key={m.id} className={`${box} space-y-4`} data-testid={`huf-member-${i}`}>
              <div className="flex items-center justify-between">
                <p className="text-sm font-bold text-gray-800">Member / Coparcener {i + 1}</p>
                {members.length > 1 && (
                  <button type="button" onClick={() => setKyc((state) => ({ ...state, hufMembers: state.hufMembers.filter((x) => x.id !== m.id) }))} className="text-xs font-semibold text-red-600 hover:text-red-700">Remove</button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div><Label required>Full legal name</Label><input type="text" name={`hufMember${i}_name`} value={m.name || ''} onChange={(e) => patchM(m.id, { name: e.target.value })} className={input} /></div>
                <div><Label required>Relationship to Karta</Label><input type="text" name={`hufMember${i}_relationship`} value={m.relationshipToKarta || ''} placeholder="e.g. Son / Spouse / Daughter" onChange={(e) => patchM(m.id, { relationshipToKarta: e.target.value })} className={input} /></div>
                <div>
                  <Label required>Classification</Label>
                  <select name={`hufMember${i}_classification`} value={m.classification || 'Member'} onChange={(e) => patchM(m.id, { classification: e.target.value })} className={input}>
                    <option value="Member">Member</option>
                    <option value="Coparcener">Coparcener</option>
                  </select>
                </div>
                <div><Label>Date of Birth / Age (optional)</Label><input type="text" name={`hufMember${i}_dobOrAge`} value={m.dobOrAge || ''} placeholder="e.g. 28 or 1998-05-10" onChange={(e) => patchM(m.id, { dobOrAge: e.target.value })} className={input} /></div>
                <div className="md:col-span-2"><Label>Address (optional)</Label><input type="text" name={`hufMember${i}_address`} value={m.address || ''} onChange={(e) => patchM(m.id, { address: e.target.value })} className={input} /></div>
              </div>
              <FileField name={`hufMember${i}_doc`} label="Additional Supporting Document (optional)" file={m.files?.doc} onChange={patchMFile(m.id)} />
            </div>
          ))}
          {members.length < 10 && (
            <button type="button" onClick={() => setKyc((state) => ({ ...state, hufMembers: [...(state.hufMembers || []), newHufMember()] }))} className="text-sm font-semibold text-primary-700 hover:underline">
              + Add Another Member
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function DirectorsSection({ businessType, kyc, setKyc }) {
  if (!['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType)) return null;
  const minDirectors = businessType === 'Public Limited' ? 2 : 1;
  const directors = kyc.directors || [];
  const patch = (id, value) => setKyc((k) => ({ ...k, directors: (k.directors || []).map((d) => (d.id === id ? { ...d, ...value } : d)) }));
  const patchFile = (id, key) => (f) => setKyc((k) => ({ ...k, directors: (k.directors || []).map((d) => (d.id === id ? { ...d, files: { ...d.files, [key]: f } } : d)) }));

  return (
    <div>
      <h3 className="text-lg font-semibold text-gray-800 mb-1">Director Information &amp; KYC</h3>
      <p className="text-xs text-gray-500 mb-4">
        {businessType === 'Public Limited'
          ? 'At least 2 directors are required for Public Limited vendor onboarding.'
          : `At least 1 director is required for ${businessType} vendor onboarding. You can add more directors below.`}
      </p>
      <div className="space-y-4">
        {directors.map((d, i) => (
          <div key={d.id} className={`${box} space-y-4`} data-testid={`director-${i}`}>
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-gray-800">Director {i + 1}</p>
              {directors.length > minDirectors && (
                <button type="button" onClick={() => setKyc((k) => ({ ...k, directors: k.directors.filter((x) => x.id !== d.id) }))} className="text-xs font-semibold text-red-600 hover:text-red-700">Remove</button>
              )}
            </div>
            {businessType === 'One Person Company (OPC)' && (
              <label className="flex items-center gap-2 text-sm font-medium text-gray-700 cursor-pointer">
                <input type="checkbox" name={`director${i}_sameAsSoleMember`} checked={Boolean(d.sameAsSoleMember)} onChange={(e) => patch(d.id, { sameAsSoleMember: e.target.checked })} className="w-4 h-4" />
                This director is the same person as the Sole Member (reuse KYC)
              </label>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div><Label required>DIN (8 digits)</Label><input type="text" name={`director${i}_din`} value={d.din} maxLength={8} inputMode="numeric" placeholder="12345678" onChange={(e) => patch(d.id, { din: e.target.value.replace(/\D/g, '') })} className={`${input} font-mono`} /></div>
              <div><Label required>Designation / Board Position</Label><input type="text" name={`director${i}_designation`} value={d.designation} placeholder="e.g. Managing Director" onChange={(e) => patch(d.id, { designation: e.target.value })} className={input} /></div>
              {!(businessType === 'One Person Company (OPC)' && d.sameAsSoleMember) && (
                <>
                  <div><Label required>Full legal name</Label><input type="text" name={`director${i}_name`} value={d.name} onChange={(e) => patch(d.id, { name: e.target.value })} className={input} /></div>
                  <div><Label required>Email address</Label><input type="email" name={`director${i}_email`} value={d.email} onChange={(e) => patch(d.id, { email: e.target.value })} className={input} /></div>
                  <div><Label required>Mobile number</Label><input type="tel" name={`director${i}_phone`} value={d.phone} placeholder="9876543210" onChange={(e) => patch(d.id, { phone: e.target.value })} className={input} /></div>
                  <div><Label required>Personal PAN</Label><input type="text" name={`director${i}_panNumber`} value={d.panNumber} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patch(d.id, { panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} /></div>
                  <div>
                    <Label required>Identity proof type</Label>
                    <select name={`director${i}_idProofType`} value={d.idProofType} onChange={(e) => patch(d.id, { idProofType: e.target.value })} className={input}>
                      <option value="">Select identity proof</option>
                      {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-2"><Label required>Residential address</Label><input type="text" name={`director${i}_residentialAddress`} value={d.residentialAddress} onChange={(e) => patch(d.id, { residentialAddress: e.target.value })} className={input} /></div>
                </>
              )}
            </div>
            {!(businessType === 'One Person Company (OPC)' && d.sameAsSoleMember) && (
              <>
                <FileField name={`director${i}_pan`} label="Personal PAN card" required file={d.files?.pan} onChange={patchFile(d.id, 'pan')} />
                {d.idProofType === 'PAN Card' ? (
                  <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                    Personal PAN card upload above satisfies both Personal PAN and Identity Proof requirements.
                  </p>
                ) : (
                  <FileField name={`director${i}_id`} label={d.idProofType ? `${d.idProofType} copy` : 'Identity proof copy'} required file={d.files?.id} onChange={patchFile(d.id, 'id')} />
                )}
              </>
            )}
          </div>
        ))}
        {directors.length < 10 && (
          <button type="button" onClick={() => setKyc((k) => ({ ...k, directors: [...(k.directors || []), newDirector()] }))} className="text-sm font-semibold text-primary-700 hover:underline">
            + Add Another Director
          </button>
        )}
      </div>
    </div>
  );
}

export function Representatives({ businessType, kyc, setKyc }) {
  const reps = kyc.representatives;
  const canLinkPartner = ['Partnership', 'LLP'].includes(businessType);
  const canLinkDirector = ['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType);
  const isOpc = businessType === 'One Person Company (OPC)';
  const isHuf = businessType === 'Hindu Undivided Family (HUF)';
  const partners = kyc.partners || [];
  const directors = kyc.directors || [];
  const patch = (id, value) => setKyc((k) => ({ ...k, representatives: k.representatives.map((r) => (r.id === id ? { ...r, ...value } : r)) }));
  const patchFile = (id, key) => (f) => setKyc((k) => ({ ...k, representatives: k.representatives.map((r) => (r.id === id ? { ...r, files: { ...r.files, [key]: f } } : r)) }));
  return (
    <div>
      <h3 className="text-lg font-semibold text-gray-800 mb-1">Authorised Representative</h3>
      <p className="text-xs text-gray-500 mb-4">Add each person who is registering, signing or acting on behalf of the business.</p>
      <div className="space-y-4">
        {reps.map((r, i) => (
          <div key={r.id} className={`${box} space-y-4`} data-testid={`representative-${i}`}>
            <div className="flex items-center justify-between">
              <p className="text-sm font-bold text-gray-800">Representative {i + 1}</p>
              {reps.length > 1 && (
                <button type="button" onClick={() => setKyc((k) => ({ ...k, representatives: k.representatives.filter((x) => x.id !== r.id) }))} className="text-xs font-semibold text-red-600 hover:text-red-700">Remove person</button>
              )}
            </div>
            {canLinkPartner && (
              <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-2">
                <p className="text-xs font-semibold text-gray-700">
                  Is this authorised representative one of the registered {businessType === 'LLP' ? 'designated partners' : 'partners'}?
                </p>
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isPartner`} checked={Boolean(r.isExistingPartner)} onChange={() => patch(r.id, { isExistingPartner: true })} />
                    Yes, existing {businessType === 'LLP' ? 'designated partner' : 'partner'}
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isPartner`} checked={!r.isExistingPartner} onChange={() => patch(r.id, { isExistingPartner: false, partnerIndex: '' })} />
                    No, external representative
                  </label>
                </div>
                {r.isExistingPartner && (
                  <div className="pt-2">
                    <Label required>Select {businessType === 'LLP' ? 'Designated Partner' : 'Partner'}</Label>
                    <select name={`rep${i}_partnerIndex`} value={r.partnerIndex ?? ''} onChange={(e) => patch(r.id, { partnerIndex: e.target.value })} className={input}>
                      <option value="">Select from above</option>
                      {partners.map((p, idx) => <option key={p.id} value={String(idx)}>{p.name || `${businessType === 'LLP' ? 'Designated Partner' : 'Partner'} ${idx + 1}`} ({p.panNumber || 'No PAN'})</option>)}
                    </select>
                    {r.partnerIndex !== '' && partners[Number(r.partnerIndex)] && (
                      <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mt-2">
                        Linked to {partners[Number(r.partnerIndex)].name}. Existing KYC, PAN, and Identity Proof documents will be reused automatically.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {isHuf && (
              <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-2">
                <p className="text-xs font-semibold text-gray-700">Will the Karta also manage the PLE eStore account and act as its authorised representative?</p>
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isKarta`} checked={Boolean(r.isExistingKarta)} onChange={() => patch(r.id, { isExistingKarta: true })} />
                    Yes, Karta is the authorised representative
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isKarta`} checked={!r.isExistingKarta} onChange={() => patch(r.id, { isExistingKarta: false })} />
                    No, external representative
                  </label>
                </div>
              </div>
            )}
            {canLinkDirector && (
              <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-2">
                <p className="text-xs font-semibold text-gray-700">
                  {isOpc ? 'Is this authorised representative the Sole Member or a registered Director?' : "Is this authorised representative one of the company's registered directors?"}
                </p>
                <div className="flex flex-wrap gap-4 text-sm">
                  {isOpc && (
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="radio" name={`rep${i}_isDirector`} checked={Boolean(r.isExistingSoleMember)} onChange={() => patch(r.id, { isExistingSoleMember: true, isExistingDirector: false, directorIndex: '' })} />
                      Yes, Sole Member
                    </label>
                  )}
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isDirector`} checked={Boolean(r.isExistingDirector)} onChange={() => patch(r.id, { isExistingDirector: true, isExistingSoleMember: false })} />
                    Yes, existing director
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="radio" name={`rep${i}_isDirector`} checked={!r.isExistingDirector && !r.isExistingSoleMember} onChange={() => patch(r.id, { isExistingDirector: false, isExistingSoleMember: false, directorIndex: '' })} />
                    No, external representative
                  </label>
                </div>
                {r.isExistingDirector && (
                  <div className="pt-2">
                    <Label required>Select Director</Label>
                    <select name={`rep${i}_directorIndex`} value={r.directorIndex ?? ''} onChange={(e) => patch(r.id, { directorIndex: e.target.value })} className={input}>
                      <option value="">Select from above</option>
                      {directors.map((d, idx) => <option key={d.id} value={String(idx)}>{(d.sameAsSoleMember ? kyc.soleMember?.name : d.name) || `Director ${idx + 1}`} ({d.din ? `DIN ${d.din}` : 'No DIN'})</option>)}
                    </select>
                    {r.directorIndex !== '' && directors[Number(r.directorIndex)] && (
                      <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2 mt-2">
                        Linked to {(directors[Number(r.directorIndex)].sameAsSoleMember ? kyc.soleMember?.name : directors[Number(r.directorIndex)].name) || 'Director'}. Existing KYC, PAN, and Identity Proof documents will be reused automatically.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {!((canLinkPartner && r.isExistingPartner) || (canLinkDirector && (r.isExistingDirector || r.isExistingSoleMember)) || (isHuf && r.isExistingKarta)) && (
            <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label required>Full legal name</Label>
                <input type="text" name={`rep${i}_name`} value={r.name} onChange={(e) => patch(r.id, { name: e.target.value })} className={input} />
              </div>
              <div>
                <Label required>Designation</Label>
                <select name={`rep${i}_designation`} value={r.designation} onChange={(e) => patch(r.id, { designation: e.target.value })} className={input}>
                  <option value="">Select designation</option>
                  {DESIGNATIONS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <Label>Relationship with business</Label>
                <select name={`rep${i}_relationship`} value={r.relationship || ''} onChange={(e) => patch(r.id, { relationship: e.target.value })} className={input}>
                  <option value="">Select relationship</option>
                  {RELATIONSHIPS.map((rel) => <option key={rel}>{rel}</option>)}
                </select>
              </div>
              <div>
                <Label required>Email address</Label>
                <input type="email" name={`rep${i}_email`} value={r.email} onChange={(e) => patch(r.id, { email: e.target.value })} className={input} />
              </div>
              <div>
                <Label required>Mobile number</Label>
                <input type="tel" name={`rep${i}_phone`} value={r.phone} placeholder="9876543210" onChange={(e) => patch(r.id, { phone: e.target.value })} className={input} />
              </div>
              <div>
                <Label required>Personal PAN</Label>
                <input type="text" name={`rep${i}_panNumber`} value={r.panNumber} maxLength={10} placeholder="ABCDE1234F" onChange={(e) => patch(r.id, { panNumber: e.target.value.toUpperCase() })} className={`${input} font-mono`} />
              </div>
              <div>
                <Label required>Identity proof type</Label>
                <select name={`rep${i}_idProofType`} value={r.idProofType} onChange={(e) => patch(r.id, { idProofType: e.target.value })} className={input}>
                  <option value="">Select identity proof</option>
                  {ID_PROOF_TYPES.map((t) => <option key={t}>{t}</option>)}
                </select>
              </div>
            </div>
            <FileField name={`rep${i}_pan`} label="Personal PAN card" required file={r.files.pan} onChange={patchFile(r.id, 'pan')} />
            {r.idProofType === 'PAN Card' ? (
              <p className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-xl px-3 py-2">
                Your Personal PAN card upload above satisfies both the Personal PAN and Identity Proof requirements.
              </p>
            ) : (
              <FileField name={`rep${i}_id`} label={r.idProofType ? `${r.idProofType} copy` : 'Identity proof copy'} required file={r.files.id} onChange={patchFile(r.id, 'id')} />
            )}
            <FileField
              name={`rep${i}_association`} label="Proof of association with the business" required={needsAssociationProof(r.designation, r.relationship)}
              hint="Company ID card, MCA / director records, partnership deed, LLP records or employment certificate."
              file={r.files.association} onChange={patchFile(r.id, 'association')}
            />
            {isHuf && (
              <FileField name={`rep${i}_poaa`} label="Proof of Authority to Act (POAA) (optional)" file={r.files.poaa} onChange={patchFile(r.id, 'poaa')} />
            )}
            <FileField
              name={`rep${i}_authority`} label="Proof of authority to sign" required={needsAuthorityProof(r.designation, r.relationship)}
              hint="Board resolution, authorisation letter, partner / LLP authorisation, power of attorney or proprietor declaration. An ID card alone is not enough."
              file={r.files.authority} onChange={patchFile(r.id, 'authority')}
            />
            </>
            )}
            {((canLinkPartner && r.isExistingPartner) || (canLinkDirector && (r.isExistingDirector || r.isExistingSoleMember)) || (isHuf && r.isExistingKarta)) && (
              <>
                <FileField name={`rep${i}_association`} label="Proof of association (optional if covered by deed/agreement)" file={r.files.association} onChange={patchFile(r.id, 'association')} />
                <FileField name={`rep${i}_authority`} label="Proof of authority to sign (optional if covered by board resolution/deed)" file={r.files.authority} onChange={patchFile(r.id, 'authority')} />
              </>
            )}
          </div>
        ))}
        {reps.length < MAX_REPRESENTATIVES && (
          <button type="button" onClick={() => setKyc((k) => ({ ...k, representatives: [...k.representatives, newRepresentative()] }))} className="text-sm font-semibold text-primary-700 hover:underline">
            + Add another representative
          </button>
        )}
      </div>
    </div>
  );
}

export function Declarations({ businessType, kyc, setKyc }) {
  const toggle = (key) => (e) => setKyc((k) => ({ ...k, declarations: { ...k.declarations, [key]: e.target.checked } }));
  const row = 'flex items-start gap-3 text-sm text-gray-700 cursor-pointer';
  return (
    <div>
      <h3 className="text-lg font-semibold text-gray-800 mb-4">Declarations</h3>
      <div className={`${box} space-y-3`}>
        <label className={row}>
          <input type="checkbox" name="declareAccurate" checked={kyc.declarations.accurate} onChange={toggle('accurate')} className="w-4 h-4 mt-0.5" />
          <span>I declare that the business and representative information and documents I have submitted are accurate. <span className="text-red-500">*</span></span>
        </label>
        <label className={row}>
          <input type="checkbox" name="declareAuthentic" checked={kyc.declarations.authentic} onChange={toggle('authentic')} className="w-4 h-4 mt-0.5" />
          <span>I declare that the products I list and sell on PLE are genuine and that I have the right to sell them. <span className="text-red-500">*</span></span>
        </label>
        <label className={row}>
          <input type="checkbox" name="acceptPolicies" checked={kyc.declarations.policies} onChange={toggle('policies')} className="w-4 h-4 mt-0.5" />
          <span>
            I accept the applicable PLE vendor policies, including the{' '}
            <Link to="/vendor/privacy-policy" target="_blank" rel="noreferrer" className="text-primary-700 font-semibold hover:underline">Vendor Privacy Policy</Link>. <span className="text-red-500">*</span>
          </span>
        </label>
        <label className={row}>
          <input type="checkbox" name="acceptAgreement" checked={kyc.declarations.agreement} onChange={toggle('agreement')} className="w-4 h-4 mt-0.5" />
          <span>I accept the PLE Vendor Agreement and applicable commercial terms. <span className="text-red-500">*</span></span>
        </label>
        {['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) && (
          <label className={row}>
            <input type="checkbox" name="declareAuthority" checked={kyc.declarations.authority} onChange={toggle('authority')} className="w-4 h-4 mt-0.5" />
            <span>I confirm authority to submit this application and that designated representatives have the authority stated in supporting documents. <span className="text-red-500">*</span></span>
          </label>
        )}
        {businessType === 'LLP' && (
          <>
            <label className={row}>
              <input type="checkbox" name="declareLlpActive" checked={kyc.declarations.llpActive} onChange={toggle('llpActive')} className="w-4 h-4 mt-0.5" />
              <span>I confirm that the LLP is legally registered and active. <span className="text-red-500">*</span></span>
            </label>
            <label className={row}>
              <input type="checkbox" name="declareVerificationConsent" checked={kyc.declarations.verificationConsent} onChange={toggle('verificationConsent')} className="w-4 h-4 mt-0.5" />
              <span>I consent to verification of submitted business and identity information for legitimate onboarding purposes. <span className="text-red-500">*</span></span>
            </label>
          </>
        )}
        {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) && (
          <>
            <label className={row}>
              <input type="checkbox" name="declareCompanyActive" checked={kyc.declarations.companyActive} onChange={toggle('companyActive')} className="w-4 h-4 mt-0.5" />
              <span>I confirm that the company is legally incorporated and active. <span className="text-red-500">*</span></span>
            </label>
            <label className={row}>
              <input type="checkbox" name="declareVerificationConsent" checked={kyc.declarations.verificationConsent} onChange={toggle('verificationConsent')} className="w-4 h-4 mt-0.5" />
              <span>I consent to necessary verification of company, representative, identity and banking information for legitimate onboarding purposes. <span className="text-red-500">*</span></span>
            </label>
          </>
        )}
        {businessType === 'Hindu Undivided Family (HUF)' && (
          <>
            <label className={row}>
              <input type="checkbox" name="declareKartaCapacity" checked={kyc.declarations.kartaCapacity} onChange={toggle('kartaCapacity')} className="w-4 h-4 mt-0.5" />
              <span>I have truthfully declared the HUF&apos;s identity and the Karta&apos;s capacity. <span className="text-red-500">*</span></span>
            </label>
            <label className={row}>
              <input type="checkbox" name="declareMembersList" checked={kyc.declarations.membersList} onChange={toggle('membersList')} className="w-4 h-4 mt-0.5" />
              <span>The persons listed as members or coparceners have been declared accurately. <span className="text-red-500">*</span></span>
            </label>
            <label className={row}>
              <input type="checkbox" name="declareVerificationConsent" checked={kyc.declarations.verificationConsent} onChange={toggle('verificationConsent')} className="w-4 h-4 mt-0.5" />
              <span>I consent to verification of HUF, Karta, representative, identity and banking information for legitimate onboarding purposes. <span className="text-red-500">*</span></span>
            </label>
          </>
        )}
      </div>
    </div>
  );
}
