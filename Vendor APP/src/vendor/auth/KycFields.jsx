import { Linking, Pressable, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { FilePick } from '../components/FilePick';
import {
  DESIGNATIONS, ID_PROOF_TYPES, MAX_REPRESENTATIVES, OTHER_ADDRESS_TYPES, PREMISES_TYPES,
  companyDocumentsFor, needsAssociationProof, needsAuthorityProof, newRepresentative,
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
      <FilePick
        label="Business PAN Card" required file={kyc.files.panCard} onChange={setFileIn(setKyc, 'panCard')}
        note={businessType === 'Proprietorship' ? 'A proprietorship has no separate PAN. Upload the proprietor’s PAN card.' : null}
      />
      {companyDocumentsFor(businessType).map((doc) => (
        <FilePick key={doc.key} label={doc.label} required file={kyc.files[doc.key]} onChange={setFileIn(setKyc, doc.key)} />
      ))}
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

export function AddressVerification({ premisesType, onPremisesType, kyc, setKyc }) {
  const premises = PREMISES_TYPES.find((p) => p.value === premisesType);
  const patch = (type, value) => setKyc((k) => ({ ...k, otherAddresses: { ...k.otherAddresses, [type]: { ...k.otherAddresses[type], ...value } } }));
  return (
    <View className="gap-3.5">
      <View className={BOX}>
        <View>
          <Label required>Business premises</Label>
          <Select value={premisesType} onChange={onPremisesType} options={PREMISES_TYPES.map(({ value, label }) => ({ value, label }))} placeholder="Select premises type" title="Business premises" />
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

export function Representatives({ kyc, setKyc }) {
  const reps = kyc.representatives;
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
          <View><Label required>Full legal name</Label><TextField value={r.name} onChangeText={(v) => patch(r.id, { name: v })} autoCapitalize="words" /></View>
          <View><Label required>Designation</Label><Select value={r.designation} onChange={(v) => patch(r.id, { designation: v })} options={DESIGNATIONS} placeholder="Select designation" title="Designation" /></View>
          <View><Label required>Email address</Label><TextField value={r.email} onChangeText={(v) => patch(r.id, { email: v })} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /></View>
          <View><Label required>Mobile number</Label><TextField value={r.phone} onChangeText={(v) => patch(r.id, { phone: v })} placeholder="9876543210" keyboardType="phone-pad" /></View>
          <View><Label required>Personal PAN</Label><TextField value={r.panNumber} onChangeText={(v) => patch(r.id, { panNumber: v.toUpperCase() })} placeholder="ABCDE1234F" autoCapitalize="characters" maxLength={10} /></View>
          <View><Label required>Identity proof type</Label><Select value={r.idProofType} onChange={(v) => patch(r.id, { idProofType: v })} options={ID_PROOF_TYPES} placeholder="Select identity proof" title="Identity proof" /></View>
          <View><Label required>Aadhaar number (last 4 digits)</Label><TextField value={r.aadhaarLast4 || ''} onChangeText={(v) => patch(r.id, { aadhaarLast4: v.replace(/\D/g, '') })} placeholder="1234" keyboardType="number-pad" maxLength={4} /></View>
          <FilePick label="Aadhaar card" required note="Needed for the authorised signatory and the alternate person. Only the last 4 digits of the number are kept." file={r.files.aadhaar} onChange={patchFile(r.id, 'aadhaar')} />
          <FilePick label="Personal PAN card" required file={r.files.pan} onChange={patchFile(r.id, 'pan')} />
          <FilePick label={r.idProofType ? `${r.idProofType} copy` : 'Identity proof copy'} required file={r.files.id} onChange={patchFile(r.id, 'id')} />
          <FilePick
            label="Proof of association with the business" required={needsAssociationProof(r.designation)}
            note="Company ID card, MCA / director records, partnership deed, LLP records or employment certificate."
            file={r.files.association} onChange={patchFile(r.id, 'association')}
          />
          <FilePick
            label="Proof of authority to sign" required={needsAuthorityProof(r.designation)}
            note="Board resolution, authorisation letter, partner / LLP authorisation, power of attorney or proprietor declaration. An ID card alone is not enough."
            file={r.files.authority} onChange={patchFile(r.id, 'authority')}
          />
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

export function Declarations({ kyc, setKyc }) {
  const toggle = (key) => () => setKyc((k) => ({ ...k, declarations: { ...k.declarations, [key]: !k.declarations[key] } }));
  return (
    <View className={BOX}>
      <Tick checked={kyc.declarations.accurate} onPress={toggle('accurate')}>I declare that the business and representative information and documents I have submitted are accurate. *</Tick>
      <Tick checked={kyc.declarations.authentic} onPress={toggle('authentic')}>I declare that the products I list and sell on PLE are genuine and that I have the right to sell them. *</Tick>
      <Tick checked={kyc.declarations.policies} onPress={toggle('policies')}>I accept the applicable PLE vendor policies, including the Vendor Privacy Policy. *</Tick>
      <Pressable onPress={() => Linking.openURL('https://pleecom.com/vendor/privacy-policy')} hitSlop={6}>
        <Text className="text-xs font-semibold text-[#AE020B] underline">Read the Vendor Privacy Policy</Text>
      </Pressable>
    </View>
  );
}
