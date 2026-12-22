import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Save, CheckCircle, AlertCircle, XCircle, Shield, UploadCloud, ExternalLink } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select, filePart } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { FilePick } from '../components/FilePick';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import {
  getVendorBusinessProfile, updateVendorBusinessProfile, uploadGstCertificate, uploadMsmeCertificate, uploadIdentityProof,
} from '../../modules/Vendor/services/vendorService';

const TYPES = ['Proprietorship', 'Partnership', 'LLP', 'Private Limited', 'Public Limited', 'Other'];
// Retired types stay selectable only for vendors who already have one
const RETIRED_TYPES = ['Home Business', 'Small Business', 'MSME', 'Startup'];
const EMPTY = {
  businessType: 'Other', gstRegistered: false, businessName: '', tradeName: '', gstNumber: '', panNumber: '', gstCertificate: '', msmeCertificate: '',
  ownerName: '', businessAddress: '', city: '', state: '', pincode: '', identityProof: '', verificationStatus: 'Unsubmitted', verificationRemark: '',
};

const BADGES = {
  Approved: { icon: CheckCircle, box: 'bg-green-50 border-green-200', text: 'text-green-800', color: '#16A34A', title: 'Verification Status: Approved', body: 'Your business documents have been verified. You have full system access.' },
  Pending: { icon: AlertCircle, box: 'bg-amber-50 border-amber-200', text: 'text-amber-800', color: '#D97706', title: 'Verification Status: Pending', body: 'Your application is currently being reviewed by our compliance team.' },
  Rejected: { icon: XCircle, box: 'bg-red-50 border-red-200', text: 'text-red-800', color: '#DC2626', title: 'Verification Status: Rejected', body: 'Please review, make corrections, and re-upload/update details to resubmit.' },
  Unsubmitted: { icon: AlertCircle, box: 'bg-gray-50 border-gray-200', text: 'text-gray-800', color: '#6B7280', title: 'Verification Status: Unsubmitted', body: 'Please fill in details and upload documents to verify your business.' },
};

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

/** One document: the uploaded copy (if any), a picker and an Upload button. */
function DocUpload({ title, hint, url, viewLabel, file, onPick, onUpload, disabled }) {
  return (
    <View className="p-3.5 rounded-xl border border-gray-200 dark:border-white/10 gap-2">
      <Text className="text-sm font-bold text-gray-900 dark:text-white">{title}</Text>
      <Text className="text-[11px] text-gray-500">{hint}</Text>
      {url ? <Pressable onPress={() => Linking.openURL(url)} className="flex-row items-center gap-1"><ExternalLink size={12} color="#2563EB" /><Text className="text-xs font-semibold text-blue-600">{viewLabel}</Text></Pressable> : null}
      {url ? <Text className="text-[11px] text-gray-400">Submitted documents cannot be changed or deleted.</Text> : null}
      {!disabled && !url ? (
        <>
          <FilePick file={file} onChange={onPick} hint="" />
          {file ? <Pressable onPress={onUpload} className="self-start flex-row items-center gap-1.5 px-4 h-9 rounded-lg bg-[#AE020B]"><UploadCloud size={13} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Upload</Text></Pressable> : null}
        </>
      ) : null}
    </View>
  );
}

/** Port of Vendor/pages/settings/BusinessProfile: verification details and documents. */
export function BusinessProfile() {
  const { vendor } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [p, setP] = useState(EMPTY);
  const [files, setFiles] = useState({ gst: null, msme: null, identity: null });

  useEffect(() => {
    (async () => {
      try {
        const res = await getVendorBusinessProfile();
        const d = res?.data ?? res;
        if (d) setP(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, d[k] ?? EMPTY[k]])));
      } catch { /* shown by api.js */ } finally {
        setLoading(false);
      }
    })();
  }, []);

  const set = (k) => (v) => setP((x) => ({ ...x, [k]: v }));

  const upload = async (key) => {
    const file = files[key];
    if (!file) return toast.error('Please select a file to upload first.');
    const id = toast.loading('Uploading document...');
    try {
      const fn = key === 'gst' ? uploadGstCertificate : key === 'msme' ? uploadMsmeCertificate : uploadIdentityProof;
      const res = await fn(filePart(file));
      const d = res?.data ?? res;
      toast.success('Document uploaded successfully!', { id });
      setP((x) => ({
        ...x,
        [`${key}Certificate`]: d?.[`${key}Certificate`] || x[`${key}Certificate`],
        identityProof: d?.identityProof || x.identityProof,
        verificationStatus: d?.verificationStatus || x.verificationStatus,
      }));
      setFiles((f) => ({ ...f, [key]: null }));
    } catch (err) {
      toast.error(err?.message || 'Upload failed', { id });
    }
    return null;
  };

  const save = async () => {
    if (p.gstRegistered) {
      if (!p.businessName || !p.gstNumber || !p.panNumber) return toast.error('Please fill in Business Legal Name, GST Number, and PAN.');
      if (!/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/.test(p.gstNumber.trim().toUpperCase())) return toast.error('Invalid GST Number format.');
    } else if (!p.businessName || !p.ownerName) {
      return toast.error('Please fill in Business Name and Owner Name.');
    }
    setSaving(true);
    try {
      const res = await updateVendorBusinessProfile(p);
      const d = res?.data ?? res;
      toast.success('Business Profile updated successfully!');
      setP((x) => ({ ...x, verificationStatus: d?.verificationStatus || x.verificationStatus }));
    } catch { /* api.js shows the error */ } finally {
      setSaving(false);
    }
    return null;
  };

  if (loading) return <Text className="text-sm text-gray-500 py-6 text-center">Loading business profile...</Text>;

  const b = BADGES[p.verificationStatus] || BADGES.Unsubmitted;

  return (
    <View className="gap-4">
      <View className={`p-3.5 rounded-xl border flex-row gap-2.5 ${b.box}`}>
        <b.icon size={18} color={b.color} />
        <View className="flex-1 gap-0.5">
          <Text className={`text-sm font-bold ${b.text}`}>{b.title}</Text>
          {p.verificationStatus === 'Rejected' && p.verificationRemark ? <Text className={`text-xs ${b.text}`}><Text className="font-bold">Remarks:</Text> {p.verificationRemark}</Text> : null}
          <Text className={`text-xs ${b.text}`}>{b.body}</Text>
        </View>
      </View>
      {managed ? (
        <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2"><Shield size={15} color="#2563EB" /><View className="flex-1"><Text className="text-xs font-bold text-blue-900">Managed Business Profile Notice</Text><Text className="text-xs text-blue-800">Your business information and document verification are managed directly by the Shop Administrator. Direct modifications are disabled for managed accounts.</Text></View></View>
      ) : null}

      <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Business Information</Text>
      <View><L>Business Type</L><Select value={p.businessType} onChange={set('businessType')} options={RETIRED_TYPES.includes(p.businessType) ? [p.businessType, ...TYPES] : TYPES} title="Business Type" disabled={managed} /></View>
      <Pressable onPress={() => !managed && set('gstRegistered')(!p.gstRegistered)} className="flex-row items-center gap-2.5">
        <Checkbox checked={p.gstRegistered} onChange={(v) => !managed && set('gstRegistered')(v)} accessibilityLabel="GST registered" />
        <Text className="text-sm text-gray-800 dark:text-gray-200">Are you GST Registered?</Text>
      </Pressable>
      <View><L>{p.gstRegistered ? 'Business Legal Name *' : 'Business Name *'}</L><TextField value={p.businessName} onChangeText={set('businessName')} editable={!managed} /></View>
      {p.gstRegistered ? (
        <>
          <View><L>Trade Name</L><TextField value={p.tradeName} onChangeText={set('tradeName')} editable={!managed} /></View>
          <View><L>GST Number *</L><TextField value={p.gstNumber} onChangeText={(v) => set('gstNumber')(v.toUpperCase())} editable={!managed} autoCapitalize="characters" placeholder="e.g. 07AAAAA1111A1Z1" maxLength={15} /></View>
          <View><L>PAN Number *</L><TextField value={p.panNumber} onChangeText={(v) => set('panNumber')(v.toUpperCase())} editable={!managed} autoCapitalize="characters" maxLength={10} /></View>
        </>
      ) : (
        <View><L>Owner Name *</L><TextField value={p.ownerName} onChangeText={set('ownerName')} editable={!managed} autoCapitalize="words" /></View>
      )}

      <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Address Details</Text>
      <View><L>Street Address</L><TextField value={p.businessAddress} onChangeText={set('businessAddress')} editable={!managed} /></View>
      <View className="flex-row gap-2">
        <View className="flex-1"><L>City</L><TextField value={p.city} onChangeText={set('city')} editable={!managed} /></View>
        <View className="flex-1"><L>State</L><TextField value={p.state} onChangeText={set('state')} editable={!managed} /></View>
      </View>
      <View><L>Pincode</L><TextField value={p.pincode} onChangeText={set('pincode')} editable={!managed} keyboardType="number-pad" maxLength={6} /></View>
      {!managed ? (
        <Pressable onPress={save} disabled={saving} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${saving ? 'opacity-60' : ''}`}>
          {saving ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">{saving ? 'Saving...' : 'Save Profile Details'}</Text>
        </Pressable>
      ) : null}

      <Text className="text-[15px] font-bold text-gray-900 dark:text-white">Verification Documents</Text>
      {p.gstRegistered ? (
        <>
          <DocUpload title="GST Certificate *" hint="Upload your GST registration certificate (PDF, JPG, PNG)." url={p.gstCertificate} viewLabel="View Uploaded Certificate" file={files.gst} onPick={(f) => setFiles((x) => ({ ...x, gst: f }))} onUpload={() => upload('gst')} disabled={managed} />
          <DocUpload title="MSME Certificate (Optional)" hint="Upload MSME registration certificate if available." url={p.msmeCertificate} viewLabel="View Uploaded Certificate" file={files.msme} onPick={(f) => setFiles((x) => ({ ...x, msme: f }))} onUpload={() => upload('msme')} disabled={managed} />
        </>
      ) : (
        <DocUpload title="Identity Proof Upload *" hint="Upload PAN Card, Driving Licence, Voter ID Card, or Passport copy (PDF, JPG, PNG)." url={p.identityProof} viewLabel="View Uploaded Identity Proof" file={files.identity} onPick={(f) => setFiles((x) => ({ ...x, identity: f }))} onUpload={() => upload('identity')} disabled={managed} />
      )}
    </View>
  );
}

export default BusinessProfile;
