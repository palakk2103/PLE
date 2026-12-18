import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import {
  DESIGNATIONS, ID_PROOF_TYPES, MAX_REPRESENTATIVES, OTHER_ADDRESS_TYPES, PREMISES_TYPES,
  companyDocumentsFor, needsAssociationProof, needsAuthorityProof, newRepresentative,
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
      <FileField
        name="panCard" label="Business PAN Card" required file={kyc.files.panCard} onChange={setFileIn(setKyc, 'panCard')}
        hint={businessType === 'Proprietorship' ? 'A proprietorship has no separate PAN. Upload the proprietor’s PAN card.' : null}
      />
      {companyDocumentsFor(businessType).map((doc) => (
        <FileField key={doc.key} name={doc.key} label={doc.label} required file={kyc.files[doc.key]} onChange={setFileIn(setKyc, doc.key)} />
      ))}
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
export function AddressVerification({ premisesType, onPremisesType, kyc, setKyc }) {
  const premises = PREMISES_TYPES.find((p) => p.value === premisesType);
  const patch = (type, value) => setKyc((k) => ({ ...k, otherAddresses: { ...k.otherAddresses, [type]: { ...k.otherAddresses[type], ...value } } }));
  return (
    <div className="space-y-4">
      <div className={`${box} space-y-4`}>
        <div>
          <Label required>Business premises</Label>
          <select name="premisesType" value={premisesType} onChange={(e) => onPremisesType(e.target.value)} className={input}>
            <option value="">Select premises type</option>
            {PREMISES_TYPES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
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

export function Representatives({ kyc, setKyc }) {
  const reps = kyc.representatives;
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
              <div>
                <Label required>Aadhaar number (last 4 digits)</Label>
                <input type="text" inputMode="numeric" name={`rep${i}_aadhaarLast4`} value={r.aadhaarLast4 || ''} maxLength={4} placeholder="1234" onChange={(e) => patch(r.id, { aadhaarLast4: e.target.value.replace(/\D/g, '') })} className={`${input} font-mono`} />
              </div>
            </div>
            <FileField name={`rep${i}_aadhaar`} label="Aadhaar card" required hint="Needed for the authorised signatory and the alternate person. Only the last 4 digits of the number are kept." file={r.files.aadhaar} onChange={patchFile(r.id, 'aadhaar')} />
            <FileField name={`rep${i}_pan`} label="Personal PAN card" required file={r.files.pan} onChange={patchFile(r.id, 'pan')} />
            <FileField name={`rep${i}_id`} label={r.idProofType ? `${r.idProofType} copy` : 'Identity proof copy'} required file={r.files.id} onChange={patchFile(r.id, 'id')} />
            <FileField
              name={`rep${i}_association`} label="Proof of association with the business" required={needsAssociationProof(r.designation)}
              hint="Company ID card, MCA / director records, partnership deed, LLP records or employment certificate."
              file={r.files.association} onChange={patchFile(r.id, 'association')}
            />
            <FileField
              name={`rep${i}_authority`} label="Proof of authority to sign" required={needsAuthorityProof(r.designation)}
              hint="Board resolution, authorisation letter, partner / LLP authorisation, power of attorney or proprietor declaration. An ID card alone is not enough."
              file={r.files.authority} onChange={patchFile(r.id, 'authority')}
            />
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

export function Declarations({ kyc, setKyc }) {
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
      </div>
    </div>
  );
}
