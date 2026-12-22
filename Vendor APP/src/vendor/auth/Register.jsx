import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Mail, Lock, User, Phone, ShoppingBag } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select, RadioChip, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { AuthLayout } from './AuthLayout';
import { VendorDraftBar, clearVendorDraftSession } from './VendorDraftBar';
import { FilePick } from '../components/FilePick';
import { TaxAndCompanyDocuments, AddressVerification, PartnersSection, OpcMemberAndNomineeSection, HufKartaAndMembersSection, DirectorsSection, Representatives, Declarations } from './KycFields';
import {
  BUSINESS_TYPES, initialKyc, validateKyc, appendKyc, registrationProofFor,
  needsBusinessLetter, businessLetterLabel, needsPartnershipDocument, partnershipDocumentLabel,
} from './vendorKycRules';
import { SellingFields } from './SellingFields';
import { PasswordChecklist } from './PasswordChecklist';
import { passwordProblem } from './vendorPasswordRules';
import api from '../../shared/utils/api';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';

const INITIAL = {
  name: '', email: '', phone: '', password: '', confirmPassword: '', storeName: '', storeDescription: '',
  businessType: '', alternatePhone: '', premisesType: '', sellingCategories: '', sellingBrands: '', businessName: '', tradeName: '', gstNumber: '', panNumber: '',
  ownerName: '', businessAddress: '', city: '', state: '', pincode: '',
  bankAccountName: '', bankAccountNumber: '', confirmAccountNumber: '', bankName: '', bankIfscCode: '',
  bankBranchName: '', bankAccountType: 'Current', bankUpiId: '', bankProofType: 'cancelled_cheque',
  address: { street: '', city: '', state: '', zipCode: '', country: 'India' },
};

/** Label + input; at module level so typing never remounts the field. */
function Field({ label, required, children }) {
  return (
    <View>
      <Text className="text-xs font-semibold text-gray-700 dark:text-zinc-300 mb-1.5">
        {label}{required ? <Text className="text-red-500"> *</Text> : null}
      </Text>
      {children}
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View className="gap-3.5">
      <Text className="text-[15px] font-bold text-gray-800 dark:text-white border-b border-gray-200 dark:border-zinc-800 pb-2">{title}</Text>
      {children}
    </View>
  );
}

function Template({ url, name, what }) {
  if (!url) {
    return <Text className="text-[11px] text-amber-700 bg-amber-50 p-2 rounded-lg">Warning: Template file is not set by admin. Please contact support, or upload your own {what}.</Text>;
  }
  return (
    <Pressable onPress={() => Linking.openURL(getDownloadUrl(url))} className="flex-row items-center gap-1.5">
      <Text className="text-[11px] text-gray-600">Template:</Text>
      <Text className="text-[11px] font-bold text-[#AE020B] underline">Download Template ({name || 'Download'})</Text>
    </Pressable>
  );
}

/** Port of Vendor/pages/Register: personal, business verification, bank, store and security details. */
export function VendorRegister() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { register: registerVendor, isLoading } = useVendorAuthStore();
  const [form, setForm] = useState(INITIAL);
  const [settings, setSettings] = useState(null);
  const [files, setFiles] = useState({
    gstCertificate: null, msmeCertificate: null, registrationProof: null,
    businessLetter: null, partnershipAgreement: null, bankProof: null,
  });
  const [kyc, setKyc] = useState(initialKyc);
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    api.get('/categories', { skipErrorToast: true })
      .then((res) => {
        const list = res?.data ?? res;
        if (Array.isArray(list)) setCategories([...new Set(list.filter((c) => !c.parentId).map((c) => c.name))]);
      })
      .catch(() => {});
  }, []);
  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setFile = (k) => (v) => setFiles((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api.get('/settings/general').then((res) => { if (res?.data) setSettings(res.data); }).catch(() => {});
  }, []);

  const letterRequired = needsBusinessLetter(form.businessType, settings);
  const agreementRequired = needsPartnershipDocument(form.businessType, settings);
  const registrationProof = registrationProofFor(form.businessType);

  const submit = async () => {
    if (!form.name || !form.email || !form.phone || !form.password || !form.storeName) return toast.error('Please fill in all required fields');
    if (form.password !== form.confirmPassword) return toast.error('Passwords do not match');
    const weakPassword = passwordProblem(form.password);
    if (weakPassword) return toast.error(weakPassword);
    // GST registration is mandatory for every vendor
    if (!form.businessName || !form.gstNumber || !form.panNumber) return toast.error('Business Legal Name, GSTIN, and PAN are mandatory.');
    if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(form.gstNumber.trim().toUpperCase())) return toast.error('Invalid GST Number format.');
    if (!files.gstCertificate) return toast.error('Please upload your GST Certificate.');
    if (!form.bankAccountName.trim() || !form.bankName.trim()) return toast.error('Account holder name and bank name are required.');
    if (!/^\d{9,18}$/.test(form.bankAccountNumber.trim())) return toast.error('Account number must be 9 to 18 digits.');
    if (form.bankAccountNumber.trim() !== form.confirmAccountNumber.trim()) return toast.error('Account numbers do not match.');
    if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(form.bankIfscCode.trim().toUpperCase())) return toast.error('Invalid IFSC code format.');
    if (!files.bankProof) return toast.error('Please upload a bank statement or cancelled cheque.');
    const kycError = validateKyc({ form, kyc, files, settings });
    if (kycError) return toast.error(kycError);
    if (categories.length && !form.sellingCategories) return toast.error('Select at least one product category that you sell.');

    const data = new FormData();
    data.append('name', form.name.trim());
    data.append('email', form.email.trim().toLowerCase());
    data.append('password', form.password);
    data.append('phone', form.phone.trim());
    data.append('storeName', form.storeName.trim());
    data.append('storeDescription', form.storeDescription.trim());
    data.append('businessType', form.businessType);
    data.append('address', JSON.stringify({
      street: form.businessAddress || form.address.street,
      city: form.city || form.address.city,
      state: form.state || form.address.state,
      zipCode: form.pincode || form.address.zipCode,
      country: 'India',
    }));
    data.append('gstRegistered', 'true');
    data.append('businessName', form.businessName.trim());
    data.append('tradeName', form.tradeName.trim());
    data.append('gstNumber', form.gstNumber.trim().toUpperCase());
    data.append('panNumber', form.panNumber.trim().toUpperCase());
    data.append('ownerName', form.ownerName.trim());
    data.append('businessAddress', form.businessAddress.trim());
    data.append('city', form.city.trim());
    data.append('state', form.state.trim());
    data.append('pincode', form.pincode.trim());
    data.append('gstCertificate', filePart(files.gstCertificate));
    if (files.msmeCertificate) data.append('msmeCertificate', filePart(files.msmeCertificate));
    data.append('bankAccountName', form.bankAccountName.trim());
    data.append('bankAccountNumber', form.bankAccountNumber.trim());
    data.append('bankName', form.bankName.trim());
    data.append('bankIfscCode', form.bankIfscCode.trim().toUpperCase());
    data.append('bankBranchName', form.bankBranchName.trim());
    data.append('bankAccountType', form.bankAccountType);
    data.append('bankUpiId', form.bankUpiId.trim());
    data.append('bankProofType', form.bankProofType);
    data.append('bankProof', filePart(files.bankProof));
    if (files.registrationProof) data.append('registrationProof', filePart(files.registrationProof));
    if (letterRequired && files.businessLetter) data.append('businessLetter', filePart(files.businessLetter));
    if (agreementRequired && files.partnershipAgreement) data.append('partnershipAgreement', filePart(files.partnershipAgreement));
    appendKyc(data, { form, kyc }, filePart);

    try {
      const result = await registerVendor(data);
      toast.success(result?.message || 'Registration successful!');
      clearVendorDraftSession();
      navigate('/vendor/verification', { state: { email: form.email, referenceNumber: result?.referenceNumber || result?.data?.referenceNumber } });
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Registration failed. Please try again.');
    }
  };

  return (
    <AuthLayout>
      <View className="items-center mb-5 pt-4">
        <View className="w-14 h-14 rounded-2xl bg-[#AE020B] items-center justify-center mb-3">
          <ShoppingBag size={24} color="#FFFFFF" />
        </View>
        <Text className="text-2xl font-extrabold text-gray-900 dark:text-white mb-1">Become a Vendor</Text>
        <Text className="text-[13px] text-gray-600 dark:text-zinc-400 text-center">Register your store, verify your email, then await admin approval</Text>
      </View>

      <VendorDraftBar
        formData={form}
        linkToken={searchParams.get('resume')}
        linkEmail={searchParams.get('email')}
        onRestore={(saved) => setForm((prev) => ({
          ...prev,
          ...saved,
          address: { ...prev.address, ...(saved.address || {}) },
          // never restored: re-entered by the vendor
          password: '', confirmPassword: '', bankAccountNumber: '', confirmAccountNumber: '',
        }))}
      />

      <View className="gap-6">
        <Section title="Personal Information">
          <Field label="Full Legal Name" required><TextField icon={User} value={form.name} onChangeText={set('name')} placeholder="John Doe" autoCapitalize="words" /></Field>
          <Field label="Email Address" required><TextField icon={Mail} value={form.email} onChangeText={set('email')} placeholder="vendor@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} /></Field>
          <Field label="Phone Number" required><TextField icon={Phone} value={form.phone} onChangeText={set('phone')} placeholder="9876543210" keyboardType="phone-pad" /></Field>
          <Field label="Alternate Contact Number (Optional)"><TextField icon={Phone} value={form.alternatePhone} onChangeText={set('alternatePhone')} placeholder="9876543210" keyboardType="phone-pad" /></Field>
        </Section>

        <Section title="Business Verification Details">
          <Field label="Business Constitution" required>
            <Select value={form.businessType} onChange={set('businessType')} options={BUSINESS_TYPES} placeholder="Select business constitution" title="Business Constitution" />
          </Field>
          {form.businessType ? (
            <FilePick label={registrationProof.label} required={registrationProof.required} file={files.registrationProof} onChange={setFile('registrationProof')} />
          ) : null}

          {letterRequired ? (
            <View className="gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40">
              <FilePick
                label={businessLetterLabel(form.businessType)}
                required
                note={`As a ${form.businessType}, you must upload a signed & stamped declaration letter.`}
                file={files.businessLetter}
                onChange={setFile('businessLetter')}
              />
              <Template url={settings?.businessLetterTemplateUrl} name={settings?.businessLetterTemplateName} what="letter" />
            </View>
          ) : null}

          {agreementRequired ? (
            <View className="gap-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40">
              <FilePick
                label={partnershipDocumentLabel(form.businessType)}
                required
                note={`As a ${form.businessType}, you must upload a signed & sealed/stamped copy of the partnership agreement.`}
                file={files.partnershipAgreement}
                onChange={setFile('partnershipAgreement')}
              />
              <Template url={settings?.partnershipAgreementTemplateUrl} name={settings?.partnershipAgreementTemplateName} what="signed agreement" />
            </View>
          ) : null}

          {/* GST registration is mandatory for every vendor */}
          <Field label="Business Legal Name" required><TextField value={form.businessName} onChangeText={set('businessName')} placeholder="As per GST registry" /></Field>
          <Field label="Trade Name"><TextField value={form.tradeName} onChangeText={set('tradeName')} placeholder="e.g. Brand Name" /></Field>
          <Field label="GST Number" required><TextField value={form.gstNumber} onChangeText={(v) => set('gstNumber')(v.toUpperCase())} placeholder="15-digit GSTIN" autoCapitalize="characters" maxLength={15} /></Field>
          <Field label="PAN Number" required><TextField value={form.panNumber} onChangeText={(v) => set('panNumber')(v.toUpperCase())} placeholder="10-digit PAN" autoCapitalize="characters" maxLength={10} /></Field>
          <FilePick label="GST Certificate (PDF/Image)" required file={files.gstCertificate} onChange={setFile('gstCertificate')} />
          <FilePick label="MSME Certificate (Optional)" file={files.msmeCertificate} onChange={setFile('msmeCertificate')} />

          {form.businessType ? <TaxAndCompanyDocuments businessType={form.businessType} kyc={kyc} setKyc={setKyc} /> : null}

          <Field label="Business / Registered Office Address" required><TextField value={form.businessAddress} onChangeText={set('businessAddress')} placeholder="Street, locality" /></Field>
          <View className="flex-row gap-3">
            <View className="flex-1"><Field label="City" required><TextField value={form.city} onChangeText={set('city')} placeholder="City" /></Field></View>
            <View className="flex-1"><Field label="State" required><TextField value={form.state} onChangeText={set('state')} placeholder="State" /></Field></View>
          </View>
          <Field label="Pincode" required><TextField value={form.pincode} onChangeText={set('pincode')} placeholder="Pincode" keyboardType="number-pad" maxLength={6} /></Field>
          <AddressVerification businessType={form.businessType} premisesType={form.premisesType} onPremisesType={set('premisesType')} kyc={kyc} setKyc={setKyc} />
        </Section>

        <Section title="Authorised Representative">
          <PartnersSection businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
          <OpcMemberAndNomineeSection businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
          <HufKartaAndMembersSection businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
          <DirectorsSection businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
          <Representatives businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
        </Section>

        <Section title="Bank Details">
          <Field label="Account Holder Name" required><TextField value={form.bankAccountName} onChangeText={set('bankAccountName')} placeholder="As per bank records" autoCapitalize="words" /></Field>
          <Field label="Bank Name" required><TextField value={form.bankName} onChangeText={set('bankName')} placeholder="e.g. HDFC Bank" /></Field>
          <Field label="Account Number" required><TextField value={form.bankAccountNumber} onChangeText={set('bankAccountNumber')} placeholder="9-18 digit account number" keyboardType="number-pad" /></Field>
          <Field label="Confirm Account Number" required><TextField value={form.confirmAccountNumber} onChangeText={set('confirmAccountNumber')} placeholder="Re-enter account number" keyboardType="number-pad" /></Field>
          <Field label="IFSC Code" required><TextField value={form.bankIfscCode} onChangeText={(v) => set('bankIfscCode')(v.toUpperCase())} placeholder="e.g. HDFC0001234" autoCapitalize="characters" maxLength={11} /></Field>
          <Field label="Branch Name"><TextField value={form.bankBranchName} onChangeText={set('bankBranchName')} placeholder="Branch name" /></Field>
          <Field label="Account Type" required>
            <Select value={form.bankAccountType} onChange={set('bankAccountType')} options={['Current', 'Savings', 'Other']} title="Account Type" />
          </Field>
          <Field label="UPI ID (Optional)"><TextField value={form.bankUpiId} onChangeText={set('bankUpiId')} placeholder="name@bank" autoCapitalize="none" autoCorrect={false} /></Field>
          <Field label="Bank Proof Document" required>
            <View className="flex-row gap-2 mb-2">
              <RadioChip label="Cancelled Cheque" checked={form.bankProofType === 'cancelled_cheque'} onPress={() => set('bankProofType')('cancelled_cheque')} className="flex-1" />
              <RadioChip label="Bank Statement" checked={form.bankProofType === 'bank_statement'} onPress={() => set('bankProofType')('bank_statement')} className="flex-1" />
            </View>
            <FilePick file={files.bankProof} onChange={setFile('bankProof')} />
          </Field>
        </Section>

        <Section title="Store Information">
          <Field label="Store Name" required><TextField icon={ShoppingBag} value={form.storeName} onChangeText={set('storeName')} placeholder="My Awesome Store" /></Field>
          <Field label="Store Description"><TextField multiline value={form.storeDescription} onChangeText={set('storeDescription')} placeholder="Describe your store and products..." /></Field>
          <SellingFields categories={categories} value={form.sellingCategories} onChange={set('sellingCategories')} brands={form.sellingBrands} onBrands={set('sellingBrands')} />
        </Section>

        <Section title="Account Security">
          <Field label="Password" required><TextField icon={Lock} secure value={form.password} onChangeText={set('password')} placeholder="At least 8 characters" autoCapitalize="none" /><PasswordChecklist value={form.password} /></Field>
          <Field label="Confirm Password" required><TextField icon={Lock} secure value={form.confirmPassword} onChangeText={set('confirmPassword')} placeholder="Re-enter password" autoCapitalize="none" /></Field>
        </Section>

        <Section title="Declarations">
          <Declarations businessType={form.businessType} kyc={kyc} setKyc={setKyc} />
        </Section>

        <View className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800/40">
          <Text className="text-xs text-blue-800 dark:text-blue-200 leading-5">
            <Text className="font-bold">Note:</Text> You must verify your email first, then your registration will be reviewed by admin. You will receive an email when your account is approved or rejected.
          </Text>
        </View>

        <Pressable onPress={submit} disabled={isLoading} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${isLoading ? 'opacity-50' : ''}`}>
          {isLoading ? <Spinner size={16} /> : null}
          <Text className="text-white font-bold text-[15px]">{isLoading ? 'Registering...' : 'Register as Vendor'}</Text>
        </Pressable>

        <View className="flex-row justify-center">
          <Text className="text-sm text-gray-600 dark:text-zinc-400">Already have an account? </Text>
          <Pressable onPress={() => navigate('/vendor/login')} hitSlop={6}><Text className="text-sm font-bold text-[#AE020B]">Login</Text></Pressable>
        </View>
      </View>
    </AuthLayout>
  );
}

export default VendorRegister;
