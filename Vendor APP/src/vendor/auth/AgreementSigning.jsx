import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Download, Upload } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { pickDocument } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

/** Native counterpart of the web's Vendor/components/AgreementSigning. */

const STATUS = {
  not_signed: { label: 'Signature needed', box: 'bg-orange-100', text: 'text-orange-800' },
  pending: { label: 'Signed, under review', box: 'bg-amber-100', text: 'text-amber-800' },
  verified: { label: 'Verified', box: 'bg-green-100', text: 'text-green-800' },
  rejected: { label: 'Rejected', box: 'bg-red-100', text: 'text-red-700' },
  resubmission_required: { label: 'Sign again', box: 'bg-orange-100', text: 'text-orange-800' },
};

const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 10 * 1024 * 1024;

export function AgreementSigning({ agreement, token, onChange, onExpired }) {
  const [busy, setBusy] = useState(false);

  const headers = { 'x-application-token': token };
  const fail = (err, fallback) => {
    toast.error(err.response?.data?.message || fallback);
    if (err.response?.status === 401) onExpired();
  };

  const uploadCopy = async () => {
    let file;
    try {
      file = await pickDocument(TYPES);
    } catch {
      return toast.error('Could not open that file.');
    }
    if (!file) return;
    const ext = String(file.name || '').split('.').pop().toLowerCase();
    if (!['pdf', 'jpg', 'jpeg', 'png'].includes(ext)) return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
    if (file.size > MAX_BYTES) return toast.error('File size exceeds the 10MB limit.');
    const form = new FormData();
    form.append('document', 'vendorAgreement');
    form.append('agreementId', agreement.id);
    form.append('file', { uri: file.uri, name: file.name, type: file.type || 'application/octet-stream' });
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/upload', form, {
        headers: { ...headers, 'Content-Type': 'multipart/form-data' },
        skipErrorToast: true,
      });
      toast.success('Signed agreement uploaded. We will review it.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not upload the file. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const openAgreement = () => Linking.openURL(agreement.url).catch(() => toast.error('Could not open the agreement.'));
  const badge = STATUS[agreement.status];

  return (
    <View className={`p-3 rounded-xl border gap-3 ${agreement.canSign ? 'border-orange-300' : 'border-gray-200 dark:border-zinc-800'}`}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 min-w-0">
          <Text className="text-sm font-semibold text-gray-800 dark:text-white">{agreement.title}</Text>
          <Text className="text-[11px] text-gray-500">Vendor Agreement, version {agreement.version}</Text>
        </View>
        <View className={`px-2 py-0.5 rounded-full ${badge.box}`}>
          <Text className={`text-[11px] font-bold ${badge.text}`}>{badge.label}</Text>
        </View>
      </View>

      {agreement.reason ? (
        <View className="bg-red-50 rounded-lg p-2"><Text className="text-xs text-red-700">{agreement.reason}</Text></View>
      ) : null}

      {agreement.canSign ? (
        <Text className="text-xs text-gray-600 dark:text-zinc-400">Download the agreement, sign it (with your company stamp), and upload the signed copy.</Text>
      ) : null}

      <Pressable onPress={openAgreement} accessibilityRole="button" className="flex-row items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-gray-200 dark:border-zinc-700">
        <Download size={14} color="#AE020B" />
        <Text className="text-xs font-semibold text-[#AE020B]">Download the agreement (PDF)</Text>
      </Pressable>

      {agreement.canSign ? (
        <Pressable onPress={uploadCopy} disabled={busy} accessibilityRole="button" className={`flex-row items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 ${busy ? 'opacity-50' : ''}`}>
          <Upload size={14} color="#6B7280" />
          <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">{busy ? 'Uploading...' : 'Upload the signed copy (PDF, JPG, PNG, up to 10MB)'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default AgreementSigning;
