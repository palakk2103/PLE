import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { File, Download, UploadCloud, AlertCircle, CheckCircle, Clock, XCircle, Eye, ExternalLink, FileText, Briefcase, RefreshCw } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { Img, imageUri } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { pickDocument, filePart } from '../../kit/form';
import api from '../../shared/utils/api';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { B2BShell } from './B2BShell';

const formatBytes = (bytes, dm = 2) => {
  if (!bytes) return '0 Bytes';
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${parseFloat((bytes / 1024 ** i).toFixed(dm))} ${['Bytes', 'KB', 'MB', 'GB'][i]}`;
};
const isPdf = (url) => url && (url.toLowerCase().endsWith('.pdf') || url.includes('/raw/upload/') || url.includes('application/pdf'));
const openUrl = (url) => url && Linking.openURL(imageUri(url));
const STATUS = {
  Approved: [CheckCircle, '#10B981', 'Account Approved', 'bg-emerald-500/15 border-emerald-500/30', 'text-emerald-300'],
  'Resubmission Required': [RefreshCw, '#D97706', 'Action Required: Re-upload', 'bg-amber-500/15 border-amber-500/30', 'text-amber-300'],
  'Pending Verification': [Clock, '#F59E0B', 'Pending Review', 'bg-amber-500/15 border-amber-500/30', 'text-amber-300'],
  Rejected: [XCircle, '#F43F5E', 'Verification Rejected', 'bg-rose-500/15 border-rose-500/30', 'text-rose-300'],
};

/** Port of B2BAdmin/pages/LegalDocuments.jsx */
export function LegalDocuments() {
  const { companyProfile: cp, fetchCompanyProfile, uploadCompanyLegalDocument, submitDocumentResubmission, isLoading } = useB2BAdminStore();
  const [template, setTemplate] = useState(null);
  const [uploading, setUploading] = useState(null);
  const [preview, setPreview] = useState(null);
  const [resubmitting, setResubmitting] = useState(false);

  useEffect(() => { fetchCompanyProfile(); }, [fetchCompanyProfile]);
  useEffect(() => {
    api.get('/agreement-template/active', { skipErrorToast: true }).then((res) => {
      const t = res?.data?.data || res?.data || res;
      if (t && (t.url || t._id)) setTemplate(t);
    }).catch(() => {});
  }, []);

  const resubmit = async () => {
    setResubmitting(true);
    try { if (await submitDocumentResubmission()) await fetchCompanyProfile(); } finally { setResubmitting(false); }
  };
  const upload = async (key) => {
    let file;
    try { file = await pickDocument(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']); } catch { toast.error('Could not open the file.'); return; }
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { toast.error('File size exceeds the 10MB limit.'); return; }
    setUploading(key);
    try { await uploadCompanyLegalDocument(filePart(file), key); await fetchCompanyProfile(); } finally { setUploading(null); }
  };

  const docs = [
    { key: 'acceptanceExecutionDocument', name: 'Signed Acceptance & Execution Agreement', description: 'Official signed and company-sealed B2B Platform Agreement submitted during registration.', doc: cp?.acceptanceExecutionDocument, tag: 'Mandatory Agreement' },
    { key: 'gstCertificate', name: 'GST Registration Certificate', description: `Official GSTIN certificate for registered business (${cp?.gstNumber || 'GST Details'}).`, doc: cp?.gstCertificate, tag: cp?.gstNumber ? `GSTIN: ${cp.gstNumber}` : 'Tax Document' },
    { key: 'companyRegistrationProof', name: cp?.companyType ? `${cp.companyType} Registration Proof` : 'Company Incorporation / Registration Proof', description: `Official registration document for ${cp?.companyType || 'Company'} (e.g. Certificate of Incorporation, Partnership Deed, LLP Agreement, or Shop Act / Udyam).`, doc: cp?.companyRegistrationProof, tag: cp?.companyType || 'Corporate Document' },
  ];
  const [SIcon, sColor, sLabel, sBox, sText] = STATUS[cp?.verificationStatus] || [AlertCircle, '#9CA3AF', cp?.verificationStatus || 'Active', 'bg-white/10 border-white/20', 'text-gray-300'];

  return (
    <B2BShell>
      <LinearGradient colors={['#171717', '#262626', '#171717']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 24, padding: 20, gap: 14 }}>
        <View className="flex-row items-center gap-2.5">
          <View className="p-2.5 bg-[#D71920]/20 rounded-xl"><Briefcase size={22} color="#F87171" /></View>
          <View className="flex-1">
            <Text className="text-2xl font-extrabold text-white">Legal & Registration Documents</Text>
            <Text className="text-xs text-red-400 font-semibold">{cp?.companyName || 'B2B Client Company'}</Text>
          </View>
        </View>
        <Text className="text-neutral-300 text-sm">View, download, and manage your company&apos;s registered legal contracts and official verification certificates.</Text>
        <View className="gap-1">
          <Text className="text-xs text-neutral-400 font-medium">Verification Status</Text>
          <View className={`self-start flex-row items-center gap-1.5 px-3 py-1.5 rounded-full border ${sBox}`}><SIcon size={13} color={sColor} /><Text className={`text-xs font-bold ${sText}`}>{sLabel}</Text></View>
        </View>
      </LinearGradient>

      {cp?.verificationStatus === 'Resubmission Required' ? (
        <View className="bg-amber-50 border-2 border-amber-400 rounded-2xl p-5 gap-3">
          <View className="flex-row items-start gap-3">
            <View className="p-3 bg-amber-500/20 rounded-xl"><AlertCircle size={22} color="#D97706" /></View>
            <View className="flex-1 gap-1">
              <Text className="font-extrabold text-amber-900">Action Required: Document Re-upload Requested</Text>
              <View className="bg-white/70 border border-amber-200 rounded-lg p-2.5"><Text className="text-xs text-amber-900"><Text className="text-xs font-bold text-amber-950 uppercase">Admin Review Notes: </Text>{cp.documentResubmitNotes || 'Please review and re-upload the requested documents below.'}</Text></View>
              {cp.documentResubmitRequestedAt ? <Text className="text-[11px] text-amber-700 font-medium">Requested on {new Date(cp.documentResubmitRequestedAt).toLocaleDateString()} at {new Date(cp.documentResubmitRequestedAt).toLocaleTimeString()}</Text> : null}
            </View>
          </View>
          <Pressable onPress={resubmit} disabled={resubmitting} className="flex-row items-center justify-center gap-2 px-5 py-3 bg-amber-600 rounded-xl">
            {resubmitting ? <Spinner size={15} /> : <CheckCircle size={15} color="#FFFFFF" />}<Text className="text-white font-bold text-sm">{resubmitting ? 'Submitting...' : 'Submit for Verification'}</Text>
          </Pressable>
        </View>
      ) : null}

      {template ? (
        <View className="bg-emerald-500/10 border border-emerald-500/30 rounded-2xl p-4 gap-3">
          <View className="flex-row items-start gap-3">
            <View className="p-2.5 bg-emerald-500/20 rounded-xl"><FileText size={19} color="#047857" /></View>
            <View className="flex-1"><Text className="font-bold text-gray-900 text-sm">Official Platform Agreement Template (v{template.version || 1})</Text><Text className="text-xs text-gray-600 mt-0.5">Download the official blank agreement template for your company legal records or re-signing.</Text></View>
          </View>
          <Pressable onPress={() => openUrl(getDownloadUrl(template.url))} className="self-start flex-row items-center gap-2 px-4 py-2 bg-emerald-600 rounded-lg"><Download size={14} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Download Blank Template</Text></Pressable>
        </View>
      ) : null}

      {docs.map((d) => {
        const up = uploading === d.key;
        const has = Boolean(d.doc?.url);
        const requested = cp?.verificationStatus === 'Resubmission Required' && (!cp?.resubmitRequestedDocs?.length || cp.resubmitRequestedDocs.includes(d.key));
        return (
          <View key={d.key} className={`bg-white dark:bg-[#121212] rounded-2xl border p-5 gap-3 ${requested ? 'border-2 border-amber-400 bg-amber-50/10' : 'border-gray-200'}`}>
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1"><Text className="font-bold text-gray-900 dark:text-white text-base">{d.name}</Text><Text className="text-[10px] text-red-600 font-bold uppercase mt-0.5">Required</Text></View>
              <View className="items-end gap-1">
                {requested ? <View className="bg-amber-100 px-2 py-0.5 rounded-full"><Text className="text-[10px] text-amber-800 font-bold">⚠️ Re-upload Required</Text></View> : null}
                {has ? <View className="flex-row items-center gap-1 bg-emerald-50 px-2 py-0.5 rounded-full"><CheckCircle size={10} color="#047857" /><Text className="text-[10px] text-emerald-700 font-bold">Uploaded</Text></View>
                  : <View className="bg-gray-100 px-2 py-0.5 rounded-full"><Text className="text-[10px] text-gray-500 font-bold">Pending Upload</Text></View>}
              </View>
            </View>
            <Text className="text-xs text-gray-500 leading-relaxed">{d.description}</Text>
            {d.tag ? <View className="self-start px-2.5 py-1 bg-gray-100 rounded-lg"><Text className="text-[11px] text-gray-700 font-semibold">{d.tag}</Text></View> : null}
            {has ? (
              <View className="border border-gray-200 rounded-xl p-3 flex-row items-center gap-3">
                <View className="p-2.5 bg-red-50 rounded-lg"><File size={20} color="#D71920" /></View>
                <View className="flex-1">
                  <Text className="text-xs font-bold text-gray-800" numberOfLines={1}>{d.doc.fileName || `${d.name.replace(/\s+/g, '_')}.pdf`}</Text>
                  <Text className="text-[10px] text-gray-500 mt-0.5">{d.doc.size ? formatBytes(d.doc.size) : 'PDF Document'} • {d.doc.uploadedAt ? new Date(d.doc.uploadedAt).toLocaleDateString() : 'Active'}</Text>
                </View>
                <Pressable onPress={() => (isPdf(d.doc.url) ? openUrl(d.doc.url) : setPreview({ ...d.doc, title: d.name }))} className="p-2" accessibilityLabel="Preview Document"><Eye size={18} color="#4B5563" /></Pressable>
                <Pressable onPress={() => openUrl(getDownloadUrl(d.doc.url))} className="p-2" accessibilityLabel="Download Document"><Download size={18} color="#D71920" /></Pressable>
              </View>
            ) : (
              <View className="border border-dashed border-gray-300 rounded-xl p-4 items-center">
                <AlertCircle size={22} color="#9CA3AF" />
                <Text className="text-xs text-gray-500 font-medium mt-1">No document uploaded yet</Text>
                <Text className="text-[11px] text-gray-400 mt-0.5">Tap below to upload this legal document</Text>
              </View>
            )}
            <Pressable onPress={() => upload(d.key)} disabled={up || isLoading} className="flex-row items-center justify-center gap-2 py-2.5 border border-gray-200 rounded-xl bg-gray-50">
              {up ? <><Spinner size={14} color="#4B5563" /><Text className="text-xs font-semibold text-gray-700">Uploading document...</Text></> : <><UploadCloud size={15} color="#4B5563" /><Text className="text-xs font-semibold text-gray-700">{has ? 'Replace Document' : 'Upload Document'}</Text></>}
            </Pressable>
          </View>
        );
      })}

      <BottomSheet open={!!preview} onClose={() => setPreview(null)} title={preview?.title || preview?.fileName || 'Legal Document Preview'}
        footer={preview ? (
          <View className="flex-row items-center justify-between gap-2">
            <Text className="text-xs text-gray-500 flex-1" numberOfLines={1}>{preview.fileName || 'Original Document'}</Text>
            <Pressable onPress={() => openUrl(preview.url)} className="p-2" accessibilityLabel="Open"><ExternalLink size={16} color="#6B7280" /></Pressable>
            <Pressable onPress={() => openUrl(getDownloadUrl(preview.url))} className="flex-row items-center gap-2 px-4 py-2 bg-[#D71920] rounded-lg"><Download size={14} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Download Original</Text></Pressable>
          </View>
        ) : null}
      >
        {preview ? <View className="bg-gray-100 rounded-lg h-96"><Img src={preview.url} className="w-full h-full" resizeMode="contain" /></View> : null}
      </BottomSheet>
    </B2BShell>
  );
}

export default LegalDocuments;
