import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { CreditCard, CheckCircle, UploadCloud, Eye, Download, AlertCircle, FileText, Image as ImageIcon, Trash2, User } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { imageUri } from '../../kit/web';
import { TextField, Select, pickDocument, filePart } from '../../kit/form';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { B2BShell, CompanyLogo } from './B2BShell';

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const COMPANY_TYPES = ['Proprietorship', 'Partnership Firm', 'LLP (Limited Liability Partnership)', 'Private Limited Company', 'Public Limited Company', 'One Person Company (OPC)', 'Other'];
const ACCOUNT_TYPES = ['Current', 'Savings', 'Other'];
const STATUS = { Approved: ['bg-green-100', 'text-green-800'], 'Pending Verification': ['bg-amber-100', 'text-amber-800'], Rejected: ['bg-red-100', 'text-red-800'], Suspended: ['bg-gray-100', 'text-gray-800'] };
const Section = ({ children }) => <View className="bg-white dark:bg-[#121212] rounded-xl border border-gray-100 dark:border-white/10 p-5 gap-5">{children}</View>;
const Head = ({ icon: Icon, title, sub, right }) => (
  <View className="border-b border-gray-100 pb-4 gap-1">
    <View className="flex-row items-center justify-between gap-2 flex-wrap">
      <View className="flex-row items-center gap-2 flex-1">{Icon ? <Icon size={17} color="#D71920" /> : null}<Text className="text-lg font-semibold text-gray-800 dark:text-white">{title}</Text></View>
      {right}
    </View>
    {sub ? <Text className="text-xs text-gray-500">{sub}</Text> : null}
  </View>
);
const Label = ({ children }) => <Text className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">{children}</Text>;
const Hint = ({ children, className = 'text-gray-500' }) => <Text className={`text-[11px] mt-1 ${className}`}>{children}</Text>;
const open = (url) => url && Linking.openURL(imageUri(url));

/** Port of B2BAdmin/pages/CompanyProfile.jsx: logo, company details and the company bank account. */
export function CompanyProfile() {
  const navigate = useNavigate();
  const { companyProfile: cp, fetchCompanyProfile, updateCompanyProfile, uploadCompanyLegalDocument, uploadCompanyLogo, removeCompanyLogo, isLoading } = useB2BAdminStore();
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoPreview, setLogoPreview] = useState(null);
  const [form, setForm] = useState({ companyName: '', businessEmail: '', businessPhone: '', companyAddress: '', city: '', state: '', pincode: '', website: '', gstNumber: '', companyType: '', adminName: '' });
  const [bank, setBank] = useState({ accountHolderName: '', bankName: '', accountNumber: '', confirmAccountNumber: '', ifscCode: '', accountType: 'Current', branchName: '', upiId: '' });
  const [savingBank, setSavingBank] = useState(false);
  const [uploadingCheque, setUploadingCheque] = useState(false);
  const setF = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const setB = (k, fn = (x) => x) => (v) => setBank((b) => ({ ...b, [k]: fn(v) }));

  useEffect(() => { fetchCompanyProfile(); }, [fetchCompanyProfile]);
  useEffect(() => {
    if (!cp) return;
    setForm({ companyName: cp.companyName || '', businessEmail: cp.businessEmail || '', businessPhone: cp.businessPhone || '', companyAddress: cp.companyAddress || '', city: cp.addressDetails?.city || '', state: cp.addressDetails?.state || '', pincode: cp.addressDetails?.pincode || '', website: cp.website || '', gstNumber: cp.gstNumber || '', companyType: cp.companyType || '', adminName: cp.admin?.name || '' });
    const b = cp.bankDetails || {};
    setBank({ accountHolderName: b.accountHolderName || cp.companyName || '', bankName: b.bankName || '', accountNumber: b.accountNumber || '', confirmAccountNumber: b.accountNumber || '', ifscCode: b.ifscCode || '', accountType: b.accountType || 'Current', branchName: b.branchName || '', upiId: b.upiId || '' });
  }, [cp]);

  const pickLogo = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.9, maxWidth: 1200, maxHeight: 1200 });
    const a = res?.assets?.[0];
    if (res?.didCancel || !a?.uri) return;
    if (!LOGO_TYPES.includes(a.type)) { toast.error('Logo must be a PNG, JPG or WEBP image.'); return; }
    if ((a.fileSize || 0) > 2 * 1024 * 1024) { toast.error('Logo must be 2 MB or smaller.'); return; }
    setLogoPreview({ uri: a.uri, name: a.fileName || 'logo.jpg', type: a.type });
  };
  const saveLogo = async () => { setLogoBusy(true); const ok = await uploadCompanyLogo(logoPreview); setLogoBusy(false); if (ok) setLogoPreview(null); };
  const removeLogo = () => Alert.alert('Remove logo', 'Remove the company logo? It will disappear from the dashboard, RFQs and purchase orders.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Remove', style: 'destructive', onPress: async () => { setLogoBusy(true); await removeCompanyLogo(); setLogoBusy(false); } },
  ]);

  const saveGeneral = () => updateCompanyProfile({ businessPhone: form.businessPhone, companyAddress: form.companyAddress, addressDetails: { city: form.city, state: form.state, pincode: form.pincode }, website: form.website, companyType: form.companyType });
  const saveBank = async () => {
    if (!bank.accountHolderName.trim()) { toast.error('Account Holder Name is required.'); return; }
    if (!bank.bankName.trim()) { toast.error('Bank Name is required.'); return; }
    if (!bank.accountNumber.trim()) { toast.error('Bank Account Number is required.'); return; }
    if (bank.accountNumber !== bank.confirmAccountNumber) { toast.error('Bank Account Numbers do not match.'); return; }
    if (!bank.ifscCode.trim()) { toast.error('Bank IFSC Code is required.'); return; }
    const ifsc = bank.ifscCode.trim().toUpperCase();
    if (ifsc.length !== 11) { toast.error('IFSC code must be exactly 11 characters (e.g. HDFC0001234).'); return; }
    setSavingBank(true);
    try {
      const ok = await updateCompanyProfile({ bankDetails: { accountHolderName: bank.accountHolderName.trim(), bankName: bank.bankName.trim(), accountNumber: bank.accountNumber.trim(), ifscCode: ifsc, accountType: bank.accountType, branchName: bank.branchName.trim(), upiId: bank.upiId.trim() } });
      if (ok) toast.success('Company Bank Details saved successfully!');
    } finally { setSavingBank(false); }
  };
  const uploadCheque = async () => {
    let file;
    try { file = await pickDocument(['application/pdf', 'image/*']); } catch { toast.error('Could not open the file.'); return; }
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('File size exceeds the 10MB limit.'); return; }
    setUploadingCheque(true);
    try { if (await uploadCompanyLegalDocument(filePart(file), 'cancelledCheque')) { toast.success('Cancelled Cheque uploaded successfully!'); await fetchCompanyProfile(); } } finally { setUploadingCheque(false); }
  };

  if (isLoading && !cp) return <B2BShell><View className="items-center py-24"><Spinner size={32} color="#2563EB" /></View></B2BShell>;
  const [sBg, sText] = STATUS[cp?.verificationStatus] || ['bg-gray-100', 'text-gray-800'];
  const mismatch = bank.confirmAccountNumber && bank.accountNumber !== bank.confirmAccountNumber;
  const SaveBtn = ({ onPress, busy, label }) => (
    <View className="items-end pt-4 border-t border-gray-100"><Pressable onPress={onPress} disabled={busy} className={`px-6 py-2.5 bg-[#D71920] rounded-lg flex-row items-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={14} /> : null}<Text className="text-white font-medium">{label}</Text></Pressable></View>
  );

  return (
    <B2BShell>
      <View className="gap-2">
        <Text className="text-2xl font-bold text-gray-800 dark:text-white">Company Profile & Banking</Text>
        <Text className="text-gray-600 text-sm">Manage corporate information, bank accounts, and settlement details.</Text>
        {cp ? <View className="flex-row items-center gap-2"><Text className="text-sm text-gray-500 font-medium">Status:</Text><View className={`px-3 py-1 rounded-full ${sBg}`}><Text className={`text-xs font-semibold ${sText}`}>{cp.verificationStatus || 'N/A'}</Text></View></View> : null}
      </View>

      <Section>
        <Head icon={ImageIcon} title="Company Logo" sub="Upload once. The same logo is shown on the Enterprise Dashboard, RFQs and quotations, purchase orders and company documents." />
        <View className="flex-row gap-4 items-start">
          {logoPreview ? <Image source={{ uri: logoPreview.uri }} style={{ width: 96, height: 96, borderRadius: 12 }} resizeMode="contain" /> : <CompanyLogo size={96} />}
          <View className="flex-1 gap-2">
            {logoPreview ? <Text className="text-sm text-gray-700">Preview of <Text className="text-sm font-medium">{logoPreview.name}</Text>. Save to use it everywhere.</Text>
              : cp?.companyLogo?.url ? <Text className="text-sm text-gray-700">{cp.companyLogo.fileName || 'Logo'} · uploaded {cp.companyLogo.uploadedAt ? new Date(cp.companyLogo.uploadedAt).toLocaleDateString('en-IN') : ''}</Text>
                : <Text className="text-sm text-gray-500">No logo uploaded yet.</Text>}
            <Text className="text-xs text-gray-500">PNG, JPG or WEBP · max 2 MB · a square image works best.</Text>
            <View className="flex-row flex-wrap gap-2">
              {logoPreview ? (
                <>
                  <Pressable onPress={saveLogo} disabled={logoBusy} className="px-4 py-2 bg-[#D71920] rounded-lg"><Text className="text-white text-sm font-medium">{logoBusy ? 'Saving…' : 'Save logo'}</Text></Pressable>
                  <Pressable onPress={() => setLogoPreview(null)} disabled={logoBusy} className="px-4 py-2 bg-gray-100 rounded-lg"><Text className="text-gray-700 text-sm">Cancel</Text></Pressable>
                </>
              ) : (
                <>
                  <Pressable onPress={pickLogo} disabled={logoBusy} className={`px-4 py-2 rounded-lg flex-row items-center gap-2 ${logoBusy ? 'bg-gray-100' : 'bg-gray-900'}`}><UploadCloud size={14} color={logoBusy ? '#9CA3AF' : '#FFFFFF'} /><Text className={`text-sm font-medium ${logoBusy ? 'text-gray-400' : 'text-white'}`}>{cp?.companyLogo?.url ? 'Replace logo' : 'Upload logo'}</Text></Pressable>
                  {cp?.companyLogo?.url ? <Pressable onPress={removeLogo} disabled={logoBusy} className="px-4 py-2 border border-red-200 rounded-lg flex-row items-center gap-2"><Trash2 size={14} color="#DC2626" /><Text className="text-red-600 text-sm">Remove</Text></Pressable> : null}
                </>
              )}
            </View>
          </View>
        </View>
      </Section>

      <Section>
        <Head title="Company General Details" sub="Primary legal identity and registered communication details." />
        <View><Label>Company Name</Label><TextField value={form.companyName} editable={false} /><Hint>Contact Super Admin to change company name.</Hint></View>
        <View><Label>GST Number</Label><TextField value={form.gstNumber} editable={false} /><Hint>GST number cannot be edited after registration.</Hint></View>
        <View>
          <View className="flex-row items-center justify-between mb-1"><Text className="text-sm font-medium text-gray-700">Company Type</Text><Pressable onPress={() => navigate('/b2b-dashboard/legal-documents')}><Text className="text-xs font-semibold text-[#D71920]">Manage Legal Document →</Text></Pressable></View>
          <Select value={form.companyType} onChange={setF('companyType')} options={[{ value: '', label: 'Select Company Type' }, ...COMPANY_TYPES]} title="Company Type" />
          {cp?.companyRegistrationProof?.url
            ? <Text className="text-xs text-emerald-600 mt-1">✓ Document Attached: <Text onPress={() => open(cp.companyRegistrationProof.url)} className="text-xs font-semibold underline text-emerald-600">{cp.companyRegistrationProof.fileName || 'Registration Proof'}</Text></Text>
            : <Hint className="text-amber-600">⚠️ No registration document uploaded. You can upload in Legal Documents.</Hint>}
        </View>
        <View><Label>Website</Label><TextField value={form.website} onChangeText={setF('website')} placeholder="https://" autoCapitalize="none" keyboardType="url" /></View>
        <View><Label>Business Email</Label><TextField value={form.businessEmail} editable={false} /><Hint>Company communication address. Separate from the admin&apos;s sign-in email; contact PLE support to change it.</Hint></View>
        <View><Label>Business Phone</Label><TextField value={form.businessPhone} onChangeText={setF('businessPhone')} keyboardType="phone-pad" /></View>
        <View><Label>Company Address</Label><TextField value={form.companyAddress} onChangeText={setF('companyAddress')} multiline numberOfLines={3} /></View>
        <View><Label>City</Label><TextField value={form.city} onChangeText={setF('city')} /></View>
        <View><Label>State</Label><TextField value={form.state} onChangeText={setF('state')} /></View>
        <View>
          <Label>PIN Code</Label><TextField value={form.pincode} onChangeText={setF('pincode')} keyboardType="number-pad" maxLength={6} />
          <Text className="text-xs text-gray-500 mt-1">RFQ orders are delivered to this address. City, state and PIN code are needed before a quotation can be approved.</Text>
        </View>
        <View className="border-t border-gray-100 pt-5 flex-row items-start gap-3 flex-wrap">
          <View className="w-10 h-10 rounded-xl bg-gray-50 items-center justify-center"><User size={17} color="#4B5563" /></View>
          <View className="flex-1 min-w-[200px]">
            <Text className="text-sm font-semibold text-gray-800 dark:text-white">Company administrator: {form.adminName || '—'}</Text>
            <Text className="text-xs text-gray-500">The administrator&apos;s own email, phone and password are personal account details, kept separate from the company&apos;s Business Email above.</Text>
          </View>
          <Pressable onPress={() => navigate('/b2b-dashboard/admin-profile')}><Text className="text-sm font-semibold text-[#D71920]">Open Admin Profile →</Text></Pressable>
        </View>
        <SaveBtn onPress={saveGeneral} busy={isLoading} label="Save General Details" />
      </Section>

      <Section>
        <Head icon={CreditCard} title="Company Bank Account Details" sub="Official company bank account for verification, wire transfers (NEFT/RTGS), and direct corporate refunds."
          right={cp?.bankDetails?.accountNumber
            ? <View className="flex-row items-center gap-1 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200"><CheckCircle size={12} color="#047857" /><Text className="text-xs font-semibold text-emerald-700">Bank Details Configured</Text></View>
            : <View className="flex-row items-center gap-1 px-3 py-1 rounded-full bg-amber-50 border border-amber-200"><AlertCircle size={12} color="#B45309" /><Text className="text-xs font-semibold text-amber-700">Bank Details Pending</Text></View>} />
        <View><Label>Account Holder Name *</Label><TextField value={bank.accountHolderName} onChangeText={setB('accountHolderName')} placeholder="e.g. Acme Industries Pvt Ltd" /><Hint>Must match company name on official bank records.</Hint></View>
        <View><Label>Bank Name *</Label><TextField value={bank.bankName} onChangeText={setB('bankName')} placeholder="e.g. HDFC Bank, ICICI Bank, SBI" /></View>
        <View><Label>Account Number *</Label><TextField value={bank.accountNumber} onChangeText={setB('accountNumber', (v) => v.replace(/\s+/g, ''))} placeholder="Enter bank account number" keyboardType="number-pad" /></View>
        <View><Label>Confirm Account Number *</Label><TextField value={bank.confirmAccountNumber} onChangeText={setB('confirmAccountNumber', (v) => v.replace(/\s+/g, ''))} placeholder="Re-enter bank account number" keyboardType="number-pad" error={mismatch ? 'Account numbers do not match.' : undefined} />{mismatch ? <Hint className="text-red-500">Account numbers do not match.</Hint> : null}</View>
        <View><Label>IFSC Code *</Label><TextField value={bank.ifscCode} onChangeText={setB('ifscCode', (v) => v.toUpperCase().replace(/\s+/g, ''))} placeholder="e.g. HDFC0001234" maxLength={11} autoCapitalize="characters" /><Hint>11-character alphanumeric code.</Hint></View>
        <View><Label>Account Type</Label><Select value={bank.accountType} onChange={setB('accountType')} options={ACCOUNT_TYPES.map((t) => ({ value: t, label: `${t} Account` }))} title="Account Type" /></View>
        <View><Label>Branch Name (Optional)</Label><TextField value={bank.branchName} onChangeText={setB('branchName')} placeholder="e.g. Nariman Point, Mumbai" /></View>
        <View><Label>Corporate UPI ID (Optional)</Label><TextField value={bank.upiId} onChangeText={setB('upiId', (v) => v.trim())} placeholder="company@bank" autoCapitalize="none" /></View>
        <View className="border-t border-gray-100 pt-5 gap-3">
          <View className="flex-row items-center gap-2"><FileText size={15} color="#4B5563" /><Text className="text-sm font-semibold text-gray-800 dark:text-white">Cancelled Cheque / Passbook Copy</Text></View>
          <Text className="text-xs text-gray-500">Upload a scanned copy of a cancelled cheque or bank statement header for account verification. (Max 10MB, PDF/JPG/PNG)</Text>
          <Pressable onPress={uploadCheque} disabled={uploadingCheque} className={`self-start flex-row items-center gap-2 px-3 py-1.5 rounded-lg border ${uploadingCheque ? 'bg-gray-100 border-gray-200' : 'bg-red-50 border-red-200'}`}>
            {uploadingCheque ? <Spinner size={12} color="#9CA3AF" /> : <UploadCloud size={13} color="#D71920" />}<Text className={`text-xs font-semibold ${uploadingCheque ? 'text-gray-400' : 'text-[#D71920]'}`}>{uploadingCheque ? 'Uploading...' : cp?.cancelledCheque?.url ? 'Replace Cheque' : 'Upload Cheque'}</Text>
          </Pressable>
          {cp?.cancelledCheque?.url ? (
            <View className="bg-gray-50 rounded-xl p-3 border border-gray-100 gap-2">
              <View className="flex-row items-center gap-2"><CheckCircle size={16} color="#059669" /><View className="flex-1"><Text className="text-xs font-semibold text-gray-800">{cp.cancelledCheque.fileName || 'Cancelled_Cheque.pdf'}</Text><Text className="text-[10px] text-gray-500">Uploaded on {cp.cancelledCheque.uploadedAt ? new Date(cp.cancelledCheque.uploadedAt).toLocaleDateString() : 'N/A'}</Text></View></View>
              <View className="flex-row gap-2">
                <Pressable onPress={() => open(cp.cancelledCheque.url)} className="flex-row items-center gap-1 px-2 py-1 bg-white border border-gray-200 rounded-lg"><Eye size={12} color="#374151" /><Text className="text-xs text-gray-700">View</Text></Pressable>
                <Pressable onPress={() => open(getDownloadUrl(cp.cancelledCheque.url))} className="flex-row items-center gap-1 px-2 py-1 bg-white border border-gray-200 rounded-lg"><Download size={12} color="#374151" /><Text className="text-xs text-gray-700">Download</Text></Pressable>
              </View>
            </View>
          ) : (
            <View className="bg-amber-50/50 border border-amber-100 rounded-xl p-3 flex-row items-center gap-2"><AlertCircle size={14} color="#D97706" /><Text className="text-xs text-amber-800 flex-1">No cancelled cheque uploaded yet. Uploading a cheque speeds up business compliance verification.</Text></View>
          )}
        </View>
        <SaveBtn onPress={saveBank} busy={savingBank || uploadingCheque} label="Save Bank Details" />
      </Section>
    </B2BShell>
  );
}

export default CompanyProfile;
