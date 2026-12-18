import { useEffect, useState, useCallback } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Shield, Eye, UploadCloud, Lock, AlertCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, pickDocument, filePart } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { getDownloadUrl } from '../../shared/utils/documentUrl';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getRegistrationDocuments, uploadRegistrationDocument, getVendorProfile } from '../../modules/Vendor/services/vendorService';

const BADGE = {
  verified: { label: 'Verified', box: 'bg-green-100', text: 'text-green-700' },
  pending: { label: 'Under review', box: 'bg-amber-100', text: 'text-amber-700' },
  rejected: { label: 'Re-upload needed', box: 'bg-red-100', text: 'text-red-700' },
  resubmission_required: { label: 'Re-upload needed', box: 'bg-red-100', text: 'text-red-700' },
  missing: { label: 'Missing', box: 'bg-gray-100', text: 'text-gray-600' },
};

/**
 * Registration documents: view only. A vendor can add one that is missing, or upload again one that PLE
 * sent back, but never change or delete a document that was submitted.
 */
export function VendorLegalDocuments() {
  const { vendor, setVendor } = useVendorAuthStore();
  const [docs, setDocs] = useState(null);
  const [uploading, setUploading] = useState(null);
  const [aadhaar, setAadhaar] = useState({});

  const load = useCallback(async () => {
    try {
      const res = await getRegistrationDocuments();
      const list = res?.data?.data || res?.data || res;
      setDocs(Array.isArray(list) ? list : []);
    } catch { setDocs([]); }
  }, []);

  useEffect(() => {
    load();
    getVendorProfile().then((res) => { const fresh = res?.data?.data || res?.data || res; if (fresh) setVendor(fresh); }).catch(() => {});
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const upload = async (doc) => {
    const isAadhaar = /_aadhaar$/.test(doc.key);
    if (isAadhaar && !/^\d{4}$/.test(aadhaar[doc.key] || '')) return toast.error('Enter the last 4 digits of the Aadhaar number first.');
    const file = await pickDocument(['application/pdf', 'image/jpeg', 'image/png']);
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) return toast.error('File size exceeds the 10MB limit.');
    setUploading(doc.key);
    const id = toast.loading(`Uploading ${doc.label}...`);
    try {
      const res = await uploadRegistrationDocument(doc.key, filePart(file), isAadhaar ? { aadhaarLast4: aadhaar[doc.key] } : {});
      const list = res?.data?.data || res?.data || res;
      if (Array.isArray(list)) setDocs(list);
      toast.success(`${doc.label} uploaded. We will review it.`, { id });
    } catch (err) {
      toast.error(err?.response?.data?.message || `Failed to upload ${doc.label}.`, { id });
    } finally {
      setUploading(null);
    }
    return null;
  };

  const toDo = (docs || []).filter((d) => d.canUpload && (d.required || d.file));
  const groups = [];
  (docs || []).forEach((d) => {
    if (!d.file && !d.required) return; // an optional document nobody uploaded stays out of the list
    let g = groups.find((x) => x.name === d.group);
    if (!g) { g = { name: d.group, items: [] }; groups.push(g); }
    g.items.push(d);
  });

  return (
    <VendorShell title="Legal Documents" back>
      <View className="p-4 rounded-2xl bg-[#1C1412] gap-2">
        <View className="flex-row items-center gap-2"><Shield size={18} color="#FCA5A5" /><Text className="text-lg font-bold text-white">Legal & Registration Documents</Text></View>
        <Text className="text-xs text-gray-300">The documents you submitted at registration. You can view them, but they cannot be changed or deleted. If a document is missing, or PLE asks for it again, upload it here.</Text>
      </View>
      {vendor?.verificationRemark && vendor?.verificationStatus === 'Rejected' ? (
        <View className="p-3 rounded-xl bg-red-50 border border-red-200">
          <Text className="text-xs text-red-800"><Text className="font-bold">Verification Reject Remark:</Text> {vendor.verificationRemark}</Text>
        </View>
      ) : null}
      {toDo.length > 0 ? (
        <View className="p-3 rounded-xl bg-amber-50 border border-amber-200 gap-1">
          <View className="flex-row items-center gap-1.5"><AlertCircle size={14} color="#92400E" /><Text className="text-sm font-bold text-amber-900">{toDo.length} document{toDo.length > 1 ? 's' : ''} to upload</Text></View>
          <Text className="text-xs text-amber-900">Upload these to keep using your account: {toDo.map((d) => d.label).join(', ')}.</Text>
        </View>
      ) : null}
      {docs === null ? <Spinner /> : null}
      {docs && groups.length === 0 ? <Text className="text-sm text-gray-500">No documents on file.</Text> : null}
      {groups.map((g) => (
        <View key={g.name} className="gap-2">
          <Text className="text-[11px] font-bold uppercase text-gray-500">{g.name}</Text>
          {g.items.map((d) => {
            const b = BADGE[d.status] || BADGE.pending;
            const busy = uploading === d.key;
            return (
              <View key={d.key} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5 gap-2">
                <View className="flex-row items-start gap-2">
                  <Text className="flex-1 text-sm font-bold text-gray-900 dark:text-white">{d.label}{d.required && !d.file ? <Text className="text-[10px] text-red-600">  Required</Text> : null}</Text>
                  <View className={`px-2 py-0.5 rounded-full ${b.box}`}><Text className={`text-[10px] font-bold ${b.text}`}>{b.label}</Text></View>
                </View>
                {d.reason ? <Text className="text-xs text-red-700">PLE note: {d.reason}</Text> : null}
                {d.file?.name ? <Text className="text-[11px] text-gray-400">{d.file.name}</Text> : null}
                {d.canUpload && /_aadhaar$/.test(d.key) ? (
                  <TextField value={aadhaar[d.key] || ''} onChangeText={(v) => setAadhaar((a) => ({ ...a, [d.key]: v.replace(/\D/g, '') }))} placeholder="Aadhaar last 4 digits" keyboardType="number-pad" maxLength={4} />
                ) : null}
                <View className="flex-row gap-2 items-center">
                  {d.file ? <Pressable onPress={() => Linking.openURL(getDownloadUrl(d.file.url))} className="flex-row items-center gap-1 px-3 h-9 rounded-lg border border-gray-300 dark:border-white/20"><Eye size={13} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">View / Download</Text></Pressable> : null}
                  {d.canUpload ? (
                    <Pressable onPress={() => upload(d)} disabled={busy} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-[#AE020B]">
                      {busy ? <Spinner size={13} /> : <UploadCloud size={13} color="#FFFFFF" />}<Text className="text-xs font-bold text-white">{d.file ? 'Upload again' : 'Upload'}</Text>
                    </Pressable>
                  ) : (
                    <View className="flex-row items-center gap-1"><Lock size={11} color="#9CA3AF" /><Text className="text-[11px] text-gray-400">Cannot be changed or deleted</Text></View>
                  )}
                </View>
              </View>
            );
          })}
        </View>
      ))}
    </VendorShell>
  );
}

export default VendorLegalDocuments;
