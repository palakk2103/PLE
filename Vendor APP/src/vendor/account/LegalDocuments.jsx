import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Shield, CheckCircle, Clock, XCircle, AlertCircle, Eye, UploadCloud } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { pickDocument, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { fmtDate } from '../components/ui';
import api from '../../shared/utils/api';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import {
  uploadGstCertificate, uploadMsmeCertificate, uploadIdentityProof, uploadRegistrationProof, uploadPartnershipAgreement, uploadBusinessLetter, getVendorProfile,
} from '../../modules/Vendor/services/vendorService';

const STATUS = {
  Approved: { icon: CheckCircle, label: 'Account Verified', box: 'bg-green-100', text: 'text-green-800', color: '#16A34A' },
  Pending: { icon: Clock, label: 'Under Verification', box: 'bg-amber-100', text: 'text-amber-800', color: '#D97706' },
  Rejected: { icon: XCircle, label: 'Verification Rejected', box: 'bg-red-100', text: 'text-red-800', color: '#DC2626' },
};

/** Port of Vendor/pages/VendorLegalDocuments: the registration documents, viewable and replaceable. */
export function VendorLegalDocuments() {
  const { vendor, setVendor } = useVendorAuthStore();
  const [uploading, setUploading] = useState(null);
  const [settings, setSettings] = useState(null);

  const refresh = async () => {
    try {
      const res = await getVendorProfile();
      const fresh = res?.data?.data || res?.data || res;
      if (fresh) setVendor(fresh);
    } catch { /* keep what we have */ }
  };

  useEffect(() => {
    api.get('/settings/general').then((res) => { if (res?.data) setSettings(res.data); }).catch(() => {});
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const docs = [
    { key: 'gstCertificate', name: 'GST Registration Certificate', description: 'Official GSTIN registration certificate showing Legal Name and GST Number', url: vendor?.gstCertificate || vendor?.documents?.gst, uploadFn: uploadGstCertificate, required: vendor?.gstRegistered, meta: vendor?.gstNumber ? `GSTIN: ${vendor.gstNumber}` : null },
    { key: 'identityProof', name: 'Identity Proof of Owner / Director', description: 'Government issued official ID (Aadhaar Card, PAN Card, or Passport)', url: vendor?.identityProof || vendor?.documents?.pan || vendor?.documents?.aadhar, uploadFn: uploadIdentityProof, required: true, meta: vendor?.panNumber ? `PAN: ${vendor.panNumber}` : null },
    { key: 'registrationProofUrl', name: 'Business Registration Proof', description: 'Certificate of Incorporation, Shop & Establishment Act license, or Trade License', url: vendor?.registrationProofUrl || vendor?.documents?.businessLicense, fileName: vendor?.registrationProofName, uploadedAt: vendor?.registrationProofUploadedAt, uploadFn: uploadRegistrationProof, required: true },
    { key: 'businessLetterUrl', name: 'Authority / Business Letter', description: 'Official company letterhead authorization for platform operations and transactions', url: vendor?.businessLetterUrl, fileName: vendor?.businessLetterName, uploadedAt: vendor?.businessLetterUploadedAt, uploadFn: uploadBusinessLetter, required: false },
    { key: 'msmeCertificate', name: 'MSME / Udyam Certificate', description: 'Micro, Small & Medium Enterprises registration certificate (if applicable)', url: vendor?.msmeCertificate, uploadFn: uploadMsmeCertificate, required: vendor?.businessType === 'MSME' },
    { key: 'partnershipAgreementUrl', name: 'Partnership Deed / Agreement', description: 'Signed, notarized and stamped partnership agreement document', url: vendor?.partnershipAgreementUrl, fileName: vendor?.partnershipAgreementName, uploadedAt: vendor?.partnershipAgreementUploadedAt, uploadFn: uploadPartnershipAgreement, required: settings?.partnershipAgreementRequiredTypes?.includes(vendor?.businessType) || vendor?.businessType === 'Partnership' },
    ...(vendor?.b2bSellingGstCertificate ? [{ key: 'b2bSellingGstCertificate', name: 'B2B Selling GST Certificate', description: 'Authorized wholesale/B2B selling GST verification certificate', url: vendor.b2bSellingGstCertificate, fileName: 'B2B_Selling_GST.pdf', readOnly: true }] : []),
  ].filter((d) => !((d.key === 'gstCertificate' && !vendor?.gstRegistered && !d.url) || (['partnershipAgreementUrl', 'msmeCertificate'].includes(d.key) && !d.required && !d.url)));

  const upload = async (doc) => {
    const file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
    setUploading(doc.key);
    const id = toast.loading(`Uploading ${doc.name}...`);
    try {
      const res = await doc.uploadFn(filePart(file));
      const data = res?.data?.data || res?.data || res;
      const next = { ...vendor };
      if (['registrationProofUrl', 'businessLetterUrl', 'partnershipAgreementUrl'].includes(doc.key)) {
        const base = doc.key.replace('Url', '');
        next[doc.key] = data[doc.key];
        next[`${base}Name`] = data[`${base}Name`];
        next[`${base}UploadedAt`] = new Date();
      } else next[doc.key] = data[doc.key];
      if (data.verificationStatus) next.verificationStatus = data.verificationStatus;
      setVendor(next);
      toast.success(`${doc.name} updated successfully.`, { id });
      refresh();
    } catch (err) {
      toast.error(err?.response?.data?.message || `Failed to upload ${doc.name}.`, { id });
    } finally {
      setUploading(null);
    }
    return null;
  };

  const s = STATUS[vendor?.verificationStatus] || { icon: AlertCircle, label: 'Unsubmitted', box: 'bg-gray-100', text: 'text-gray-700', color: '#6B7280' };

  return (
    <VendorShell title="Legal Documents" back>
      <View className="p-4 rounded-2xl bg-[#1C1412] gap-2">
        <View className="flex-row items-center gap-2"><Shield size={18} color="#FCA5A5" /><Text className="text-lg font-bold text-white">Legal & Registration Documents</Text></View>
        <Text className="text-xs text-gray-300">All official compliance documents and certificates submitted during registration. You can view, download, or replace your documents here.</Text>
        <View className="flex-row items-center gap-2 mt-1">
          <Text className="text-[11px] text-gray-400">Compliance Status</Text>
          <View className={`flex-row items-center gap-1 px-2.5 py-1 rounded-full ${s.box}`}><s.icon size={12} color={s.color} /><Text className={`text-[11px] font-bold ${s.text}`}>{s.label}</Text></View>
        </View>
      </View>
      {vendor?.verificationRemark && vendor?.verificationStatus === 'Rejected' ? (
        <View className="p-3 rounded-xl bg-red-50 border border-red-200">
          <Text className="text-xs text-red-800"><Text className="font-bold">Verification Reject Remark:</Text> {vendor.verificationRemark}</Text>
          <Text className="text-xs text-red-700 mt-1">Please replace the necessary documents below for re-verification by the administrator.</Text>
        </View>
      ) : null}
      {docs.map((d) => {
        const busy = uploading === d.key;
        return (
          <View key={d.key} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5 gap-2">
            <View className="flex-row items-start gap-2">
              <View className="flex-1">
                <Text className="text-sm font-bold text-gray-900 dark:text-white">{d.name}{d.required ? <Text className="text-[10px] text-red-600">  Required</Text> : null}</Text>
                <Text className="text-[11px] text-gray-500 mt-0.5">{d.description}</Text>
              </View>
              <View className={`px-2 py-0.5 rounded-full ${d.url ? 'bg-green-100' : 'bg-red-100'}`}><Text className={`text-[10px] font-bold ${d.url ? 'text-green-700' : 'text-red-700'}`}>{d.url ? 'Uploaded' : 'Missing'}</Text></View>
            </View>
            {d.meta ? <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">{d.meta}</Text> : null}
            {d.fileName || d.uploadedAt ? <Text className="text-[11px] text-gray-400">{d.fileName || ''}{d.uploadedAt ? ` · ${fmtDate(d.uploadedAt)}` : ''}</Text> : null}
            <View className="flex-row gap-2">
              {d.url ? <Pressable onPress={() => Linking.openURL(getDownloadUrl(d.url))} className="flex-row items-center gap-1 px-3 h-9 rounded-lg border border-gray-300 dark:border-white/20"><Eye size={13} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">View / Download</Text></Pressable> : null}
              {!d.readOnly ? (
                <Pressable onPress={() => upload(d)} disabled={busy} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-[#AE020B]">
                  {busy ? <Spinner size={13} /> : <UploadCloud size={13} color="#FFFFFF" />}<Text className="text-xs font-bold text-white">{d.url ? 'Replace' : 'Upload'}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        );
      })}
    </VendorShell>
  );
}

export default VendorLegalDocuments;
