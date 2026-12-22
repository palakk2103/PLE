import { Linking, Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { FilePick } from '../components/FilePick';
import {
  DESIGNATIONS, RELATIONSHIPS, ID_PROOF_TYPES, MAX_REPRESENTATIVES, OTHER_ADDRESS_TYPES, premisesTypesFor,
  companyDocumentsFor, needsAssociationProof, needsAuthorityProof, newRepresentative, newPartner, newDirector, newHufMember,
} from './vendorKycRules';

/** Native counterpart of the web's Vendor/components/registration/KycFields. */

const BOX = 'gap-3.5 p-3 rounded-xl border-2 border-dashed border-gray-200 dark:border-zinc-800';

function Label({ children, required }) {
  return (
    <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">
      {children}{required ? <Text className="text-red-500"> *</Text> : null}
    </Text>
  );
}

function Tick({ checked, onPress, children }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: !!checked }} className="flex-row items-start gap-3 py-1">
      <View className={`w-5 h-5 rounded-md border-2 items-center justify-center ${checked ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-400'}`}>
        {checked ? <Check size={14} color="#FFFFFF" /> : null}
      </View>
      <Text className="flex-1 text-xs text-gray-700 dark:text-zinc-300 leading-5">{children}</Text>
    </Pressable>
  );
}

const setFileIn = (setKyc, key) => (f) => setKyc((k) => ({ ...k, files: { ...k.files, [key]: f } }));

export function TaxAndCompanyDocuments({ businessType, kyc, setKyc }) {
  return (
    <View className={BOX}>
      {businessType === 'LLP' ? (
        <>
          <View><Label required>LLPIN</Label><TextField value={kyc.llpin || ''} onChangeText={(v) => setKyc((k) => ({ ...k, llpin: v.toUpperCase() }))} placeholder="AAA-1234" autoCapitalize="characters" maxLength={15} /></View>
          <View><Label required>Date of Incorporation (YYYY-MM-DD)</Label><TextField value={kyc.dateOfIncorporation || ''} onChangeText={(v) => setKyc((k) => ({ ...k, dateOfIncorporation: v }))} placeholder="2020-01-15" maxLength={10} /></View>
        </>
      ) : null}
      {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) ? (
        <>
          <View><Label required>CIN</Label><TextField value={kyc.cin || ''} onChangeText={(v) => setKyc((k) => ({ ...k, cin: v.toUpperCase() }))} placeholder="U26209KA2025PTC212469" autoCapitalize="characters" maxLength={21} /></View>
          <View><Label required>Date of Incorporation (YYYY-MM-DD)</Label><TextField value={kyc.dateOfIncorporation || ''} onChangeText={(v) => setKyc((k) => ({ ...k, dateOfIncorporation: v }))} placeholder="2020-01-15" maxLength={10} /></View>
          {businessType === 'Public Limited' ? (
            <>
              <View><Label required>Listing Status</Label><Select value={kyc.listingStatus || ''} onChange={(v) => setKyc((k) => ({ ...k, listingStatus: v }))} options={['Listed', 'Unlisted']} placeholder="Select listing status" title="Listing Status" /></View>
              {kyc.listingStatus === 'Listed' ? (
                <>
                  <View><Label required>Stock Exchange</Label><TextField value={kyc.stockExchange || ''} onChangeText={(v) => setKyc((k) => ({ ...k, stockExchange: v }))} placeholder="NSE / BSE" /></View>
                  <View><Label required>Scrip Code</Label><TextField value={kyc.scripCode || ''} onChangeText={(v) => setKyc((k) => ({ ...k, scripCode: v.toUpperCase() }))} placeholder="500325" autoCapitalize="characters" /></View>
                </>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}
      {businessType === 'Hindu Undivided Family (HUF)' ? (
        <View><Label>Date of HUF Formation (YYYY-MM-DD, optional)</Label><TextField value={kyc.hufFormationDate || ''} onChangeText={(v) => setKyc((k) => ({ ...k, hufFormationDate: v }))} placeholder="2015-04-01" maxLength={10} /></View>
      ) : null}
      <FilePick
        label="Business PAN Card" required file={kyc.files.panCard} onChange={setFileIn(setKyc, 'panCard')}
        note={businessType === 'Proprietorship' ? 'A proprietorship has no separate PAN. Upload the proprietor’s PAN card.' : (businessType === 'Hindu Undivided Family (HUF)' ? 'Upload the HUF PAN card.' : null)}
      />
      {companyDocumentsFor(businessType).map((doc) => (
        <FilePick key={doc.key} label={doc.label} required file={kyc.files[doc.key]} onChange={setFileIn(setKyc, doc.key)} />
      ))}
      {businessType === 'Hindu Undivided Family (HUF)' ? (
        <FilePick label="Karta Affidavit / Supporting Statement (optional)" file={kyc.files.kartaAffidavit} onChange={setFileIn(setKyc, 'kartaAffidavit')} />
      ) : null}
      {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) ? (
        <FilePick label="Board Resolution / Company Authorisation" file={kyc.files.boardResolution} onChange={setFileIn(setKyc, 'boardResolution')} />
      ) : null}
      <Tick checked={kyc.tanApplicable} onPress={() => setKyc((k) => ({ ...k, tanApplicable: !k.tanApplicable }))}>TAN applies to my business</Tick>
      {kyc.tanApplicable ? (
        <>
          <View>
            <Label required>TAN</Label>
            <TextField value={kyc.tanNumber} onChangeText={(v) => setKyc((k) => ({ ...k, tanNumber: v.toUpperCase() }))} placeholder="ABCD12345E" autoCapitalize="characters" maxLength={10} />
          </View>
          <FilePick label="TAN Certificate" required file={kyc.files.tanCertificate} onChange={setFileIn(setKyc, 'tanCertificate')} />
        </>
      ) : null}
    </View>
  );
}

export function AddressVerification({ businessType, premisesType, onPremisesType, kyc, setKyc }) {
  const allowedPremises = premisesTypesFor(businessType);
  const premises = allowedPremises.find((p) => p.value === premisesType);
  const patch = (type, value) => setKyc((k) => ({ ...k, otherAddresses: { ...k.otherAddresses, [type]: { ...k.otherAddresses[type], ...value } } }));
  return (
    <View className="gap-3.5">
      <View className={BOX}>
        <View>
          <Label required>Business premises</Label>
          <Select value={premisesType} onChange={onPremisesType} options={allowedPremises.map(({ value, label }) => ({ value, label }))} placeholder="Select premises type" title="Business premises" />
        </View>
        <FilePick label="Business address proof" required note={premises?.proof} file={kyc.files.addressProof} onChange={setFileIn(setKyc, 'addressProof')} />
        {premisesType === 'owned_by_other' ? (
          <FilePick label="Proof that the business may use these premises" note="For example a no-objection letter from the owner, if you have one." file={kyc.files.premisesRightToUse} onChange={setFileIn(setKyc, 'premisesRightToUse')} />
        ) : null}
      </View>

      <View className={BOX}>
        <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300">Do you use any address that is different from the registered office?</Text>
        {OTHER_ADDRESS_TYPES.map((t) => {
          const a = kyc.otherAddresses[t.value];
          return (
            <View key={t.value}>
              <Tick checked={a.on} onPress={() => patch(t.value, { on: !a.on })}>{t.label}</Tick>
              {a.on ? (
                <View className="gap-3 mt-2 mb-2">
                  <Select value={a.premisesType || ''} onChange={(v) => patch(t.value, { premisesType: v })} options={allowedPremises.map(({ value, label }) => ({ value, label }))} placeholder="Select premises type *" title={`${t.label} premises`} />
                  <TextField value={a.street} onChangeText={(v) => patch(t.value, { street: v })} placeholder="Street, locality *" />
                  <TextField value={a.city} onChangeText={(v) => patch(t.value, { city: v })} placeholder="City *" />
                  <TextField value={a.state} onChangeText={(v) => patch(t.value, { state: v })} placeholder="State *" />
                  <TextField value={a.pincode} onChangeText={(v) => patch(t.value, { pincode: v.replace(/\D/g, '') })} placeholder="PIN code *" keyboardType="number-pad" maxLength={6} />
                  <FilePick label={`Proof for the ${t.label.toLowerCase()}`} required file={a.file} onChange={(f) => patch(t.value, { file: f })} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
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
    <View className="gap-3.5">
      <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300">
        {isLlp ? 'Designated Partners (min 2 required)' : `Partners / Owners (Profit-Sharing Total: ${totalRatio}% / 100%)`}
      </Text>
      {partners.map((p, i) => (
        <View key={p.id} className={BOX}>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-gray-800 dark:text-white">{isLlp ? `Designated Partner ${i + 1}` : `Partner ${i + 1}`}</Text>
            {partners.length > 2 ? (
              <Pressable onPress={() => setKyc((k) => ({ ...k, partners: k.partners.filter((x) => x.id !== p.id) }))} hitSlop={6}>
                <Text className="text-xs font-semibold text-red-600">Remove</Text>
              </Pressable>
            ) : null}
          </View>
          <View><Label required>Full legal name</Label><TextField value={p.name} onChangeText={(v) => patch(p.id, { name: v })} autoCapitalize="words" /></View>
          {!isLlp ? <View><Label required>Designation</Label><TextField value={p.designation} onChangeText={(v) => patch(p.id, { designation: v })} placeholder="Managing Partner" /></View> : null}
          <View><Label required>Email address</Label><TextField value={p.email} onChangeText={(v) => patch(p.id, { email: v })} keyboardType="email-address" autoCapitalize="none" /></View>
          <View><Label required>Mobile number</Label><TextField value={p.phone} onChangeText={(v) => patch(p.id, { phone: v })} placeholder="9876543210" keyboardType="phone-pad" /></View>
          <View><Label required>Personal PAN</Label><TextField value={p.panNumber} onChangeText={(v) => patch(p.id, { panNumber: v.toUpperCase() })} placeholder="ABCDE1234F" autoCapitalize="characters" maxLength={10} /></View>
          <View><Label required>Identity proof type</Label><Select value={p.idProofType} onChange={(v) => patch(p.id, { idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
          <View><Label required>Residential address</Label><TextField value={p.residentialAddress} onChangeText={(v) => patch(p.id, { residentialAddress: v })} /></View>
          {isLlp ? (
            <>
              <View><Label required>Country of residence</Label><TextField value={p.countryOfResidence} onChangeText={(v) => patch(p.id, { countryOfResidence: v })} /></View>
              <View><Label required>DIN / DPIN (8 digits)</Label><TextField value={p.dinDpin} onChangeText={(v) => patch(p.id, { dinDpin: v.replace(/\D/g, '') })} placeholder="12345678" keyboardType="number-pad" maxLength={8} /></View>
            </>
          ) : (
            <View><Label required>Profit-sharing ratio (%)</Label><TextField value={String(p.profitSharingRatio || '')} onChangeText={(v) => patch(p.id, { profitSharingRatio: v })} placeholder="50" keyboardType="numeric" /></View>
          )}
          <FilePick label="Personal PAN card" required file={p.files?.pan} onChange={patchFile(p.id, 'pan')} />
          {p.idProofType === 'PAN Card' ? (
            <Text className="text-xs text-green-700 bg-green-50 p-2 rounded-lg">Personal PAN card upload satisfies both requirements.</Text>
          ) : (
            <FilePick label={p.idProofType ? `${p.idProofType} copy` : 'Identity proof copy'} required file={p.files?.id} onChange={patchFile(p.id, 'id')} />
          )}
          {isLlp ? (
            <>
              <Tick checked={Boolean(p.consentToAct)} onPress={() => patch(p.id, { consentToAct: !p.consentToAct })}>Consent to act as a designated partner *</Tick>
              <FilePick label="Consent document (optional)" file={p.files?.consent} onChange={patchFile(p.id, 'consent')} />
            </>
          ) : null}
        </View>
      ))}
      {partners.length < 10 ? (
        <Pressable onPress={() => setKyc((k) => ({ ...k, partners: [...(k.partners || []), newPartner()] }))} hitSlop={6}>
          <Text className="text-sm font-semibold text-[#AE020B]">+ Add another {isLlp ? 'designated partner' : 'partner'}</Text>
        </Pressable>
      ) : null}
      {isLlp ? (
        <View className={BOX}>
          <Text className="text-xs font-bold text-gray-800 dark:text-white">Statutory Resident-in-India (120+ days)</Text>
          <View><Label required>Financial Year</Label><TextField value={kyc.residencyFinancialYear || ''} onChangeText={(v) => setKyc((k) => ({ ...k, residencyFinancialYear: v }))} placeholder="2025-26" /></View>
          <View><Label>Resident Designated Partner</Label><Select value={String(kyc.residencyPartnerIndex ?? '')} onChange={(v) => setKyc((k) => ({ ...k, residencyPartnerIndex: v }))} options={[{ value: '-1', label: 'None (flag for review)' }, ...partners.map((p, i) => ({ value: String(i), label: p.name || `Designated Partner ${i + 1}` }))]} placeholder="Select partner" title="Residency" /></View>
        </View>
      ) : null}
    </View>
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
    <View className="gap-3.5">
      <View className={BOX}>
        <Text className="text-sm font-bold text-gray-800 dark:text-white">Sole Member Information &amp; KYC</Text>
        <View><Label required>Full legal name</Label><TextField value={m.name || ''} onChangeText={(v) => patchM({ name: v })} /></View>
        <View><Label required>Email address</Label><TextField value={m.email || ''} onChangeText={(v) => patchM({ email: v })} keyboardType="email-address" autoCapitalize="none" /></View>
        <View><Label required>Mobile number</Label><TextField value={m.phone || ''} onChangeText={(v) => patchM({ phone: v })} keyboardType="phone-pad" /></View>
        <View><Label required>Personal PAN</Label><TextField value={m.panNumber || ''} onChangeText={(v) => patchM({ panNumber: v.toUpperCase() })} autoCapitalize="characters" maxLength={10} /></View>
        <View><Label required>Identity proof type</Label><Select value={m.idProofType || ''} onChange={(v) => patchM({ idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
        <View><Label required>Date of Birth (YYYY-MM-DD)</Label><TextField value={m.dateOfBirth || ''} onChangeText={(v) => patchM({ dateOfBirth: v })} placeholder="1990-01-01" maxLength={10} /></View>
        <View><Label required>Shareholding / Shares Held</Label><TextField value={m.shareholding || ''} onChangeText={(v) => patchM({ shareholding: v })} placeholder="10,000 Equity Shares" /></View>
        <View><Label required>Residential address</Label><TextField value={m.residentialAddress || ''} onChangeText={(v) => patchM({ residentialAddress: v })} /></View>
        <FilePick label="Sole Member Personal PAN card" required file={m.files?.pan} onChange={patchMFile('pan')} />
        {m.idProofType !== 'PAN Card' ? <FilePick label={m.idProofType ? `${m.idProofType} copy` : 'Identity proof copy'} required file={m.files?.id} onChange={patchMFile('id')} /> : null}
        <Tick checked={Boolean(m.memberDeclaration)} onPress={() => patchM({ memberDeclaration: !m.memberDeclaration })}>I confirm sole member eligibility under OPC rules. *</Tick>
      </View>

      <View className={BOX}>
        <Text className="text-sm font-bold text-gray-800 dark:text-white">Nominee Information &amp; Consent</Text>
        <View><Label required>Full legal name</Label><TextField value={nom.name || ''} onChangeText={(v) => patchN({ name: v })} /></View>
        <View><Label required>Date of Birth (18+, YYYY-MM-DD)</Label><TextField value={nom.dateOfBirth || ''} onChangeText={(v) => patchN({ dateOfBirth: v })} placeholder="1992-01-01" maxLength={10} /></View>
        <View><Label required>Email address</Label><TextField value={nom.email || ''} onChangeText={(v) => patchN({ email: v })} keyboardType="email-address" autoCapitalize="none" /></View>
        <View><Label required>Mobile number</Label><TextField value={nom.phone || ''} onChangeText={(v) => patchN({ phone: v })} keyboardType="phone-pad" /></View>
        <View><Label required>Personal PAN</Label><TextField value={nom.panNumber || ''} onChangeText={(v) => patchN({ panNumber: v.toUpperCase() })} autoCapitalize="characters" maxLength={10} /></View>
        <View><Label required>Identity proof type</Label><Select value={nom.idProofType || ''} onChange={(v) => patchN({ idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
        <View><Label required>Residential address</Label><TextField value={nom.residentialAddress || ''} onChangeText={(v) => patchN({ residentialAddress: v })} /></View>
        <Tick checked={Boolean(nom.indianCitizen)} onPress={() => patchN({ indianCitizen: !nom.indianCitizen })}>Nominee is an Indian citizen *</Tick>
        <FilePick label="Nominee Personal PAN card" required file={nom.files?.pan} onChange={patchNFile('pan')} />
        {nom.idProofType !== 'PAN Card' ? <FilePick label={nom.idProofType ? `${nom.idProofType} copy` : 'Identity proof copy'} required file={nom.files?.id} onChange={patchNFile('id')} /> : null}
        <FilePick label="Nominee Prior Written Consent" required file={nom.files?.consent} onChange={patchNFile('consent')} />
        <Tick checked={Boolean(nom.nomineeDeclaration)} onPress={() => patchN({ nomineeDeclaration: !nom.nomineeDeclaration })}>I confirm nominee eligibility and consent. *</Tick>
      </View>
    </View>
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
    <View className="gap-3.5">
      <View className={BOX}>
        <Text className="text-sm font-bold text-gray-800 dark:text-white">Karta Information &amp; KYC</Text>
        <View><Label required>Full legal name</Label><TextField value={k.name || ''} onChangeText={(v) => patchK({ name: v })} /></View>
        <View><Label required>Date of Birth (YYYY-MM-DD)</Label><TextField value={k.dateOfBirth || ''} onChangeText={(v) => patchK({ dateOfBirth: v })} placeholder="1980-01-01" maxLength={10} /></View>
        <View><Label required>Email address</Label><TextField value={k.email || ''} onChangeText={(v) => patchK({ email: v })} keyboardType="email-address" autoCapitalize="none" /></View>
        <View><Label required>Mobile number</Label><TextField value={k.phone || ''} onChangeText={(v) => patchK({ phone: v })} keyboardType="phone-pad" /></View>
        <View><Label required>Personal PAN</Label><TextField value={k.panNumber || ''} onChangeText={(v) => patchK({ panNumber: v.toUpperCase() })} autoCapitalize="characters" maxLength={10} /></View>
        <View><Label required>Identity proof type</Label><Select value={k.idProofType || ''} onChange={(v) => patchK({ idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
        <View><Label required>Residential address</Label><TextField value={k.residentialAddress || ''} onChangeText={(v) => patchK({ residentialAddress: v })} /></View>
        <FilePick label="Karta Personal PAN card" required file={k.files?.pan} onChange={patchKFile('pan')} />
        {k.idProofType !== 'PAN Card' ? <FilePick label={k.idProofType ? `${k.idProofType} copy` : 'Identity proof copy'} required file={k.files?.id} onChange={patchKFile('id')} /> : null}
        <Tick checked={Boolean(k.kartaDeclaration)} onPress={() => patchK({ kartaDeclaration: !k.kartaDeclaration })}>I confirm Karta identity and capacity. *</Tick>
      </View>

      {members.map((m, i) => (
        <View key={m.id} className={BOX}>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-gray-800 dark:text-white">HUF Member / Coparcener {i + 1}</Text>
            {members.length > 1 ? (
              <Pressable onPress={() => setKyc((state) => ({ ...state, hufMembers: state.hufMembers.filter((x) => x.id !== m.id) }))} hitSlop={6}>
                <Text className="text-xs font-semibold text-red-600">Remove</Text>
              </Pressable>
            ) : null}
          </View>
          <View><Label required>Full legal name</Label><TextField value={m.name || ''} onChangeText={(v) => patchM(m.id, { name: v })} /></View>
          <View><Label required>Relationship to Karta</Label><TextField value={m.relationshipToKarta || ''} onChangeText={(v) => patchM(m.id, { relationshipToKarta: v })} /></View>
          <View><Label required>Classification</Label><Select value={m.classification || 'Member'} onChange={(v) => patchM(m.id, { classification: v })} options={['Member', 'Coparcener']} title="Classification" /></View>
          <FilePick label="Supporting Document (optional)" file={m.files?.doc} onChange={patchMFile(m.id)} />
        </View>
      ))}
      {members.length < 10 ? (
        <Pressable onPress={() => setKyc((state) => ({ ...state, hufMembers: [...(state.hufMembers || []), newHufMember()] }))} hitSlop={6}>
          <Text className="text-sm font-semibold text-[#AE020B]">+ Add Another Member</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function DirectorsSection({ businessType, kyc, setKyc }) {
  if (!['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType)) return null;
  const minDirectors = businessType === 'Public Limited' ? 2 : 1;
  const directors = kyc.directors || [];
  const patch = (id, value) => setKyc((k) => ({ ...k, directors: (k.directors || []).map((d) => (d.id === id ? { ...d, ...value } : d)) }));
  const patchFile = (id, key) => (f) => setKyc((k) => ({ ...k, directors: (k.directors || []).map((d) => (d.id === id ? { ...d, files: { ...d.files, [key]: f } } : d)) }));

  return (
    <View className="gap-3.5">
      <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300">
        Director Information &amp; KYC ({minDirectors === 2 ? 'min 2 required' : 'min 1 required'})
      </Text>
      {directors.map((d, i) => (
        <View key={d.id} className={BOX}>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-gray-800 dark:text-white">Director {i + 1}</Text>
            {directors.length > minDirectors ? (
              <Pressable onPress={() => setKyc((k) => ({ ...k, directors: k.directors.filter((x) => x.id !== d.id) }))} hitSlop={6}>
                <Text className="text-xs font-semibold text-red-600">Remove</Text>
              </Pressable>
            ) : null}
          </View>
          {businessType === 'One Person Company (OPC)' ? (
            <Tick checked={Boolean(d.sameAsSoleMember)} onPress={() => patch(d.id, { sameAsSoleMember: !d.sameAsSoleMember })}>Same person as Sole Member (reuse KYC)</Tick>
          ) : null}
          <View><Label required>DIN (8 digits)</Label><TextField value={d.din} onChangeText={(v) => patch(d.id, { din: v.replace(/\D/g, '') })} placeholder="12345678" keyboardType="number-pad" maxLength={8} /></View>
          <View><Label required>Designation / Board Position</Label><TextField value={d.designation} onChangeText={(v) => patch(d.id, { designation: v })} placeholder="Managing Director" /></View>
          {!(businessType === 'One Person Company (OPC)' && d.sameAsSoleMember) ? (
            <>
              <View><Label required>Full legal name</Label><TextField value={d.name} onChangeText={(v) => patch(d.id, { name: v })} autoCapitalize="words" /></View>
              <View><Label required>Email address</Label><TextField value={d.email} onChangeText={(v) => patch(d.id, { email: v })} keyboardType="email-address" autoCapitalize="none" /></View>
              <View><Label required>Mobile number</Label><TextField value={d.phone} onChangeText={(v) => patch(d.id, { phone: v })} placeholder="9876543210" keyboardType="phone-pad" /></View>
              <View><Label required>Personal PAN</Label><TextField value={d.panNumber} onChangeText={(v) => patch(d.id, { panNumber: v.toUpperCase() })} placeholder="ABCDE1234F" autoCapitalize="characters" maxLength={10} /></View>
              <View><Label required>Identity proof type</Label><Select value={d.idProofType} onChange={(v) => patch(d.id, { idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
              <View><Label required>Residential address</Label><TextField value={d.residentialAddress} onChangeText={(v) => patch(d.id, { residentialAddress: v })} /></View>
              <FilePick label="Personal PAN card" required file={d.files?.pan} onChange={patchFile(d.id, 'pan')} />
              {d.idProofType === 'PAN Card' ? (
                <Text className="text-xs text-green-700 bg-green-50 p-2 rounded-lg">Personal PAN card upload satisfies both requirements.</Text>
              ) : (
                <FilePick label={d.idProofType ? `${d.idProofType} copy` : 'Identity proof copy'} required file={d.files?.id} onChange={patchFile(d.id, 'id')} />
              )}
            </>
          ) : null}
        </View>
      ))}
      {directors.length < 10 ? (
        <Pressable onPress={() => setKyc((k) => ({ ...k, directors: [...(k.directors || []), newDirector()] }))} hitSlop={6}>
          <Text className="text-sm font-semibold text-[#AE020B]">+ Add Another Director</Text>
        </Pressable>
      ) : null}
    </View>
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
    <View className="gap-3.5">
      <Text className="text-[11px] text-gray-500">Add each person who is registering, signing or acting on behalf of the business.</Text>
      {reps.map((r, i) => (
        <View key={r.id} className={BOX}>
          <View className="flex-row items-center justify-between">
            <Text className="text-sm font-bold text-gray-800 dark:text-white">Representative {i + 1}</Text>
            {reps.length > 1 ? (
              <Pressable onPress={() => setKyc((k) => ({ ...k, representatives: k.representatives.filter((x) => x.id !== r.id) }))} hitSlop={6}>
                <Text className="text-xs font-semibold text-red-600">Remove person</Text>
              </Pressable>
            ) : null}
          </View>
          {canLinkPartner ? (
            <View className="gap-2">
              <Tick checked={Boolean(r.isExistingPartner)} onPress={() => patch(r.id, { isExistingPartner: !r.isExistingPartner, partnerIndex: '' })}>
                This representative is an existing {businessType === 'LLP' ? 'designated partner' : 'partner'}
              </Tick>
              {r.isExistingPartner ? (
                <Select value={String(r.partnerIndex ?? '')} onChange={(v) => patch(r.id, { partnerIndex: v })} options={partners.map((p, idx) => ({ value: String(idx), label: p.name || `${businessType === 'LLP' ? 'Designated Partner' : 'Partner'} ${idx + 1}` }))} placeholder="Select partner" title="Select partner" />
              ) : null}
            </View>
          ) : null}
          {isHuf ? (
            <Tick checked={Boolean(r.isExistingKarta)} onPress={() => patch(r.id, { isExistingKarta: !r.isExistingKarta })}>
              Karta is the authorised representative
            </Tick>
          ) : null}
          {canLinkDirector ? (
            <View className="gap-2">
              {isOpc ? (
                <Tick checked={Boolean(r.isExistingSoleMember)} onPress={() => patch(r.id, { isExistingSoleMember: !r.isExistingSoleMember, isExistingDirector: false, directorIndex: '' })}>
                  This representative is the Sole Member
                </Tick>
              ) : null}
              <Tick checked={Boolean(r.isExistingDirector)} onPress={() => patch(r.id, { isExistingDirector: !r.isExistingDirector, isExistingSoleMember: false, directorIndex: '' })}>
                This representative is an existing director
              </Tick>
              {r.isExistingDirector ? (
                <Select value={String(r.directorIndex ?? '')} onChange={(v) => patch(r.id, { directorIndex: v })} options={directors.map((d, idx) => ({ value: String(idx), label: (d.sameAsSoleMember ? kyc.soleMember?.name : d.name) || `Director ${idx + 1}` }))} placeholder="Select director" title="Select director" />
              ) : null}
            </View>
          ) : null}
          {!((canLinkPartner && r.isExistingPartner) || (canLinkDirector && (r.isExistingDirector || r.isExistingSoleMember)) || (isHuf && r.isExistingKarta)) ? (
            <>
          <View><Label required>Full legal name</Label><TextField value={r.name} onChangeText={(v) => patch(r.id, { name: v })} autoCapitalize="words" /></View>
          <View><Label required>Designation</Label><Select value={r.designation} onChange={(v) => patch(r.id, { designation: v })} options={DESIGNATIONS} placeholder="Select designation" title="Designation" /></View>
          <View><Label>Relationship with business</Label><Select value={r.relationship || ''} onChange={(v) => patch(r.id, { relationship: v })} options={RELATIONSHIPS} placeholder="Select relationship" title="Relationship" /></View>
          <View><Label required>Email address</Label><TextField value={r.email} onChangeText={(v) => patch(r.id, { email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /></View>
          <View><Label required>Mobile number</Label><TextField value={r.phone} onChangeText={(v) => patch(r.id, { phone: v })} placeholder="9876543210" keyboardType="phone-pad" /></View>
          <View><Label required>Personal PAN</Label><TextField value={r.panNumber} onChangeText={(v) => patch(r.id, { panNumber: v.toUpperCase() })} placeholder="ABCDE1234F" autoCapitalize="characters" maxLength={10} /></View>
          <View><Label required>Identity proof type</Label><Select value={r.idProofType} onChange={(v) => patch(r.id, { idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
          <FilePick label="Personal PAN card" required file={r.files.pan} onChange={patchFile(r.id, 'pan')} />
          {r.idProofType === 'PAN Card' ? (
            <Text className="text-xs text-green-700 bg-green-50 p-2 rounded-lg">Your Personal PAN card upload above satisfies both the Personal PAN and Identity Proof requirements.</Text>
          ) : (
            <FilePick label={r.idProofType ? `${r.idProofType} copy` : 'Identity proof copy'} required file={r.files.id} onChange={patchFile(r.id, 'id')} />
          )}
          <FilePick
            label="Proof of association with the business" required={needsAssociationProof(r.designation, r.relationship)}
            note="Company ID card, MCA / director records, partnership deed, LLP records or employment certificate."
            file={r.files.association} onChange={patchFile(r.id, 'association')}
          />
          <FilePick
            label="Proof of authority to sign" required={needsAuthorityProof(r.designation, r.relationship)}
            note="Board resolution, authorisation letter, partner / LLP authorisation, power of attorney or proprietor declaration. An ID card alone is not enough."
            file={r.files.authority} onChange={patchFile(r.id, 'authority')}
          />
          </>
          ) : (
            <>
              <FilePick label="Proof of association (optional)" file={r.files.association} onChange={patchFile(r.id, 'association')} />
              <FilePick label="Proof of authority to sign (optional)" file={r.files.authority} onChange={patchFile(r.id, 'authority')} />
            </>
          )}
        </View>
      ))}
      {reps.length < MAX_REPRESENTATIVES ? (
        <Pressable onPress={() => setKyc((k) => ({ ...k, representatives: [...k.representatives, newRepresentative()] }))} hitSlop={6}>
          <Text className="text-sm font-semibold text-[#AE020B]">+ Add another representative</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Declarations({ businessType, kyc, setKyc }) {
  const toggle = (key) => () => setKyc((k) => ({ ...k, declarations: { ...k.declarations, [key]: !k.declarations[key] } }));
  return (
    <View className={BOX}>
      <Tick checked={kyc.declarations.accurate} onPress={toggle('accurate')}>I declare that the business and representative information and documents I have submitted are accurate. *</Tick>
      <Tick checked={kyc.declarations.authentic} onPress={toggle('authentic')}>I declare that the products I list and sell on PLE are genuine and that I have the right to sell them. *</Tick>
      <Tick checked={kyc.declarations.policies} onPress={toggle('policies')}>I accept the applicable PLE vendor policies, including the Vendor Privacy Policy. *</Tick>
      <Tick checked={kyc.declarations.agreement} onPress={toggle('agreement')}>I accept the PLE Vendor Agreement and applicable commercial terms. *</Tick>
      {['Partnership', 'LLP', 'Private Limited', 'Public Limited', 'One Person Company (OPC)', 'Hindu Undivided Family (HUF)'].includes(businessType) ? (
        <Tick checked={kyc.declarations.authority} onPress={toggle('authority')}>I confirm authority to submit this application and that designated representatives have the authority stated in supporting documents. *</Tick>
      ) : null}
      {businessType === 'LLP' ? (
        <>
          <Tick checked={kyc.declarations.llpActive} onPress={toggle('llpActive')}>I confirm that the LLP is legally registered and active. *</Tick>
          <Tick checked={kyc.declarations.verificationConsent} onPress={toggle('verificationConsent')}>I consent to verification of submitted business and identity information for legitimate onboarding purposes. *</Tick>
        </>
      ) : null}
      {['Private Limited', 'Public Limited', 'One Person Company (OPC)'].includes(businessType) ? (
        <>
          <Tick checked={kyc.declarations.companyActive} onPress={toggle('companyActive')}>I confirm that the company is legally incorporated and active. *</Tick>
          <Tick checked={kyc.declarations.verificationConsent} onPress={toggle('verificationConsent')}>I consent to necessary verification of company, representative, identity and banking information for legitimate onboarding purposes. *</Tick>
        </>
      ) : null}
      {businessType === 'Hindu Undivided Family (HUF)' ? (
        <>
          <Tick checked={kyc.declarations.kartaCapacity} onPress={toggle('kartaCapacity')}>I have truthfully declared the HUF&apos;s identity and the Karta&apos;s capacity. *</Tick>
          <Tick checked={kyc.declarations.membersList} onPress={toggle('membersList')}>The persons listed as members or coparceners have been declared accurately. *</Tick>
          <Tick checked={kyc.declarations.verificationConsent} onPress={toggle('verificationConsent')}>I consent to verification of HUF, Karta, representative, identity and banking information for legitimate onboarding purposes. *</Tick>
        </>
      ) : null}
      <Pressable onPress={() => Linking.openURL('https://pleecom.com/vendor/privacy-policy')} hitSlop={6}>
        <Text className="text-xs font-semibold text-[#AE020B] underline">Read the Vendor Privacy Policy</Text>
      </Pressable>
    </View>
  );
}
