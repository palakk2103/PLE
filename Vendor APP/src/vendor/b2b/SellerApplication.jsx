import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { CheckCircle, AlertCircle, XCircle, UploadCloud, FileText, Shield, ArrowRight, Clock, Lock, Unlock, Info, ExternalLink, RefreshCw } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, pickDocument, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getB2BApplication, submitB2BApplication, uploadB2BGstCertificate } from '../../modules/Vendor/services/vendorService';
import { box } from './shared';

const GST_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
const EMPTY = {
  b2bSellingStatus: 'not_applied', b2bSellingGstNumber: '', b2bSellingGstCertificate: '', b2bSellingLegalName: '', b2bSellingTradeName: '', b2bSellingPan: '',
  b2bSellingAddress: '', b2bSellingCity: '', b2bSellingState: '', b2bSellingPincode: '', b2bSellingDeclaration: '',
  b2bSellingAppliedAt: null, b2bSellingApprovedAt: null, b2bSellingRejectedAt: null, b2bSellingRejectionReason: '',
};

const Field = ({ label, required, hint, children }) => (
  <View>
    <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}{required ? <Text className="text-xs text-red-600"> *</Text> : null}</Text>
    {children}
    {hint ? <Text className="text-[10px] text-gray-400 mt-1">{hint}</Text> : null}
  </View>
);

function StatusBanner({ app, onRefresh, onAddProduct }) {
  const s = app.b2bSellingStatus;
  if (s === 'approved') {
    return (
      <View className="p-4 rounded-xl bg-green-50 border border-green-200 gap-2">
        <View className="flex-row items-center gap-2"><CheckCircle size={18} color="#16A34A" /><Text className="text-[10px] font-bold uppercase text-green-700">Verified & Active · Approved on: {app.b2bSellingApprovedAt ? new Date(app.b2bSellingApprovedAt).toLocaleDateString() : 'Active'}</Text></View>
        <Text className="text-sm font-bold text-green-900">B2B Selling Authorization Approved!</Text>
        <Text className="text-xs text-green-800">Your GST details have been verified. You can now publish wholesale products, create bulk tier discounts, and respond to buyer RFQs.</Text>
        <Pressable onPress={onAddProduct} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl bg-green-600"><Unlock size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Add B2B Product</Text></Pressable>
      </View>
    );
  }
  if (s === 'pending') {
    return (
      <View className="p-4 rounded-xl bg-amber-50 border border-amber-200 gap-2">
        <View className="flex-row items-center gap-2"><Clock size={18} color="#D97706" /><Text className="text-[10px] font-bold uppercase text-amber-700">Pending Admin Review · Submitted: {app.b2bSellingAppliedAt ? new Date(app.b2bSellingAppliedAt).toLocaleString() : 'Recently'}</Text></View>
        <Text className="text-sm font-bold text-amber-900">Application Under Verification</Text>
        <Text className="text-xs text-amber-800">Your B2B Seller Application and GST certificate are being reviewed by the compliance admin. Verification usually takes 24-48 hours.</Text>
        <Pressable onPress={onRefresh} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl border border-amber-300"><RefreshCw size={14} color="#B45309" /><Text className="text-xs font-bold text-amber-800">Refresh Status</Text></Pressable>
      </View>
    );
  }
  if (s === 'rejected') {
    return (
      <View className="p-4 rounded-xl bg-red-50 border border-red-200 gap-2">
        <View className="flex-row items-center gap-2"><XCircle size={18} color="#DC2626" /><Text className="text-[10px] font-bold uppercase text-red-700">Application Rejected</Text></View>
        <Text className="text-sm font-bold text-red-900">Verification Could Not Be Completed</Text>
        {app.b2bSellingRejectionReason ? <Text className="text-xs text-red-800"><Text className="text-xs font-bold text-red-900">Admin Remark: </Text>{app.b2bSellingRejectionReason}</Text> : null}
        <Text className="text-xs text-red-700">Please correct the required details or upload a valid GST Certificate document below and resubmit for review.</Text>
      </View>
    );
  }
  return (
    <View className="p-4 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 flex-row gap-3">
      <Lock size={18} color="#6B7280" />
      <View className="flex-1">
        <Text className="text-sm font-bold text-gray-900 dark:text-white">B2B Selling is Currently Locked</Text>
        <Text className="text-xs text-gray-600 dark:text-gray-400 mt-0.5">Third-party vendor accounts require verified business details and GST registration to list products on the wholesale B2B marketplace. Fill out the application below to unlock B2B sales.</Text>
      </View>
    </View>
  );
}

/** Port of Vendor/pages/b2b/B2BSellerApplication: GST details to unlock wholesale selling. */
export function VendorB2BSellerApplication() {
  const navigate = useNavigate();
  const { vendor, refreshProfile } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [app, setApp] = useState(EMPTY);

  const fetchApplication = async () => {
    setLoading(true);
    try {
      const res = await getB2BApplication();
      const data = res?.data ?? res;
      if (data) {
        const next = { ...EMPTY };
        Object.keys(EMPTY).forEach((k) => { if (data[k] != null) next[k] = data[k]; });
        setApp(next);
      }
    } catch { /* keep the empty form */ } finally {
      setLoading(false);
    }
  };
  useEffect(() => { fetchApplication(); }, []);

  const set = (k) => (v) => setApp((prev) => ({ ...prev, [k]: v }));
  const setGst = (v) => {
    const gst = v.toUpperCase().trim();
    // The PAN is characters 3-12 of the GSTIN: fill it in if it is still empty.
    setApp((prev) => ({ ...prev, b2bSellingGstNumber: gst, ...(gst.length >= 12 && !prev.b2bSellingPan ? { b2bSellingPan: gst.substring(2, 12) } : {}) }));
  };

  // On a phone the pick is the confirmation: the file uploads straight away.
  const pickCertificate = async () => {
    const file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('File size must be under 10MB.'); return; }
    setUploading(true);
    const id = toast.loading('Uploading GST Certificate...');
    try {
      const res = await uploadB2BGstCertificate(filePart(file));
      const data = res?.data ?? res;
      if (data?.fileUrl) {
        setApp((prev) => ({ ...prev, b2bSellingGstCertificate: data.fileUrl }));
        toast.success('GST Certificate uploaded successfully!', { id });
      } else toast.error('Upload failed', { id });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Upload failed', { id });
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    const gst = app.b2bSellingGstNumber.trim();
    if (!app.b2bSellingLegalName.trim()) return toast.error('Please enter your Legal Business Name.');
    if (!gst) return toast.error('GST registration is mandatory for B2B selling. Please enter your GST Number.');
    if (!GST_REGEX.test(gst)) return toast.error('Invalid GST Number format (15 characters expected, e.g., 22AAAAA0000A1Z5).');
    if (!app.b2bSellingGstCertificate) return toast.error('Please upload your GST Certificate document before submitting.');
    if (!app.b2bSellingPan.trim()) return toast.error('Please enter your PAN Number.');
    setSubmitting(true);
    try {
      const res = await submitB2BApplication({
        gstStatus: 'gst_registered', gstNumber: gst, gstCertificate: app.b2bSellingGstCertificate,
        legalName: app.b2bSellingLegalName, tradeName: app.b2bSellingTradeName, panNumber: app.b2bSellingPan,
        address: app.b2bSellingAddress, city: app.b2bSellingCity, state: app.b2bSellingState, pincode: app.b2bSellingPincode,
        declaration: app.b2bSellingDeclaration,
      });
      const data = res?.data ?? res ?? {};
      toast.success('B2B Seller Application submitted successfully!');
      setApp((prev) => ({ ...prev, b2bSellingStatus: data.b2bSellingStatus || 'pending', b2bSellingAppliedAt: data.b2bSellingAppliedAt || new Date().toISOString() }));
      await refreshProfile?.();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
    return null;
  };

  if (loading) return <VendorShell title="B2B Seller Application"><View className="py-16 items-center"><Spinner size={24} color="#AE020B" /></View></VendorShell>;

  const gstValid = GST_REGEX.test(app.b2bSellingGstNumber);
  const rejected = app.b2bSellingStatus === 'rejected';

  return (
    <VendorShell title="B2B Seller Application">
      <View className="p-4 rounded-2xl bg-[#1C1412] gap-1.5">
        <View className="flex-row items-center gap-1.5"><Shield size={13} color="#FCA5A5" /><Text className="text-[10px] font-bold uppercase tracking-wider text-red-200">Wholesale Seller Program</Text></View>
        <Text className="text-lg font-bold text-white">B2B Marketplace Seller Application</Text>
        <Text className="text-xs text-gray-300">Expand your business by selling bulk quantities directly to verified business buyers, corporate clients, and wholesalers across India.</Text>
      </View>

      {managed ? (
        <View className="p-4 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-3">
          <Info size={18} color="#2563EB" />
          <View className="flex-1">
            <Text className="text-sm font-bold text-blue-900">Managed Vendor Account</Text>
            <Text className="text-xs text-blue-800 mt-0.5">Your account is managed by the Shop Administrator. Products submitted by you are automatically routed for channel review and published to B2B or B2C directly by the Admin.</Text>
          </View>
        </View>
      ) : (
        <>
          <StatusBanner app={app} onRefresh={fetchApplication} onAddProduct={() => navigate('/vendor/products/add-product')} />

          <View className={`${box} gap-4`}>
            <View>
              <Text className="text-base font-bold text-gray-900 dark:text-white">{rejected ? 'Update & Resubmit Application' : 'Business & GST Information'}</Text>
              <Text className="text-xs text-gray-500 mt-0.5">Provide authentic tax and registration information for compliance verification.</Text>
            </View>
            <View className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex-row gap-2">
              <Shield size={15} color="#B45309" />
              <View className="flex-1">
                <Text className="text-xs font-bold text-amber-900">GST registration is mandatory</Text>
                <Text className="text-[11px] text-amber-800 mt-0.5">Only GST-registered sellers can apply for B2B wholesale selling. You need a valid GSTIN and your GST registration certificate. Sellers without GST can continue selling in B2C retail.</Text>
              </View>
            </View>

            <Field label="GST Identification Number (GSTIN)" required hint="15-digit alphanumeric Indian GST number">
              <TextField value={app.b2bSellingGstNumber} onChangeText={setGst} maxLength={15} autoCapitalize="characters" placeholder="22AAAAA0000A1Z5" />
              {app.b2bSellingGstNumber ? (
                <View className="flex-row items-center gap-1 mt-1">
                  {gstValid ? <CheckCircle size={11} color="#16A34A" /> : <AlertCircle size={11} color="#D97706" />}
                  <Text className={`text-[10px] font-bold ${gstValid ? 'text-green-700' : 'text-amber-700'}`}>{gstValid ? 'Valid Format' : '15 chars req.'}</Text>
                </View>
              ) : null}
            </Field>
            <Field label="PAN Number" required hint="Permanent Account Number associated with entity">
              <TextField value={app.b2bSellingPan} onChangeText={(v) => set('b2bSellingPan')(v.toUpperCase().trim())} maxLength={10} autoCapitalize="characters" placeholder="AAAAA0000A" />
            </Field>
            <Field label="Legal Business Name" required hint="Must match legal name on GST certificate">
              <TextField value={app.b2bSellingLegalName} onChangeText={set('b2bSellingLegalName')} placeholder="e.g. Acme Enterprise Private Limited" />
            </Field>
            <Field label="Trade / Brand Name" hint="Operating name or storefront brand">
              <TextField value={app.b2bSellingTradeName} onChangeText={set('b2bSellingTradeName')} placeholder="e.g. Acme Stores" />
            </Field>

            <View className="p-3 rounded-xl border border-dashed border-gray-300 dark:border-white/20 gap-2.5">
              <View className="flex-row items-center gap-1.5"><FileText size={14} color="#AE020B" /><Text className="text-xs font-bold text-gray-900 dark:text-white flex-1">GST Registration Certificate (Form REG-06) <Text className="text-xs text-red-600">*</Text></Text></View>
              <Text className="text-[11px] text-gray-500">Upload official certificate issued by the GST department (PDF, JPG, or PNG under 10MB)</Text>
              <Pressable onPress={pickCertificate} disabled={uploading} className="flex-row items-center justify-center gap-2 h-11 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10">
                {uploading ? <Spinner size={15} color="#AE020B" /> : <UploadCloud size={16} color="#AE020B" />}
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">{uploading ? 'Uploading...' : app.b2bSellingGstCertificate ? 'Replace GST document' : 'Select GST document'}</Text>
              </Pressable>
              {app.b2bSellingGstCertificate ? (
                <View className="flex-row items-center justify-between p-2.5 rounded-lg bg-green-50 border border-green-200">
                  <View className="flex-row items-center gap-1.5"><CheckCircle size={14} color="#16A34A" /><Text className="text-xs font-bold text-green-800">GST Certificate Uploaded</Text></View>
                  <Pressable onPress={() => Linking.openURL(getDownloadUrl(app.b2bSellingGstCertificate))} className="flex-row items-center gap-1"><Text className="text-xs font-bold text-green-700">View</Text><ExternalLink size={12} color="#15803D" /></Pressable>
                </View>
              ) : <Text className="text-[11px] text-amber-700">⚠️ GST Certificate is mandatory for B2B wholesale selling authorization.</Text>}
            </View>

            <Text className="text-sm font-bold text-gray-900 dark:text-white">Registered Business Address</Text>
            <Field label="Street Address"><TextField value={app.b2bSellingAddress} onChangeText={set('b2bSellingAddress')} placeholder="Plot No., Building, Industrial Area" /></Field>
            <View className="flex-row gap-2">
              <View className="flex-1"><Field label="City"><TextField value={app.b2bSellingCity} onChangeText={set('b2bSellingCity')} placeholder="e.g. Mumbai" /></Field></View>
              <View className="flex-1"><Field label="State"><TextField value={app.b2bSellingState} onChangeText={set('b2bSellingState')} placeholder="e.g. Maharashtra" /></Field></View>
            </View>

            <Text className="text-[11px] text-gray-500">By submitting, you certify that all entered tax information and documents are authentic.</Text>
            <Pressable onPress={submit} disabled={submitting} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${submitting ? 'opacity-60' : ''}`}>
              {submitting ? <Spinner size={15} /> : null}
              <Text className="font-bold text-white">{submitting ? 'Submitting Application...' : rejected ? 'Resubmit Application' : 'Submit B2B Application'}</Text>
              {!submitting ? <ArrowRight size={16} color="#FFFFFF" /> : null}
            </Pressable>
          </View>
        </>
      )}
    </VendorShell>
  );
}

export default VendorB2BSellerApplication;
