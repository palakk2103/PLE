import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Check, FileText, Upload } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select, pickDocument } from '../../kit/form';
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

function Label({ children }) {
  return <Text className="text-[11px] font-semibold text-gray-600 dark:text-zinc-400 mb-1.5">{children}</Text>;
}

export function AgreementSigning({ agreement, token, onChange, onExpired }) {
  const [signerName, setSignerName] = useState(agreement.signers.length === 1 ? agreement.signers[0].name : '');
  const [designation, setDesignation] = useState('');
  const [signature, setSignature] = useState('');
  const [agree, setAgree] = useState(false);
  const [otp, setOtp] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const headers = { 'x-application-token': token };
  const fail = (err, fallback) => {
    toast.error(err.response?.data?.message || fallback);
    if (err.response?.status === 401) onExpired();
  };

  const listed = agreement.signers.length > 0;
  const problem = () => {
    if (!signerName.trim()) return listed ? 'Choose who is signing.' : 'Enter the full name of the person signing.';
    if (!listed && !designation.trim()) return 'Enter the designation of the person signing.';
    if (!agree) return 'Tick the box to confirm that you have read and accept the agreement.';
    if (!signature.trim()) return 'Type your full name as your signature.';
    return null;
  };

  const sendCode = async () => {
    const wrong = problem();
    if (wrong) return toast.error(wrong);
    setBusy(true);
    try {
      await api.post('/vendor/auth/application/agreement/code', { agreementId: agreement.id }, { headers, skipErrorToast: true });
      setCodeSent(true);
      setOtp('');
      toast.success('We have emailed you a 6-digit code.');
    } catch (err) {
      fail(err, 'Could not send the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const sign = async () => {
    const wrong = problem();
    if (wrong) return toast.error(wrong);
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code we emailed you.');
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/agreement/sign',
        { agreementId: agreement.id, signerName, designation, signature, agree, otp },
        { headers, skipErrorToast: true });
      toast.success('Agreement signed. We will review it.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not sign the agreement. Please try again.');
    } finally {
      setBusy(false);
    }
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

      <Pressable onPress={openAgreement} accessibilityRole="button" className="flex-row items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-gray-200 dark:border-zinc-700">
        <FileText size={14} color="#AE020B" />
        <Text className="text-xs font-semibold text-[#AE020B]">Read the agreement (PDF)</Text>
      </Pressable>

      {agreement.canSign ? (
        <>
          <View className="gap-3">
            <Text className="text-xs font-bold text-gray-800 dark:text-white">Sign online</Text>
            {listed ? (
              <View>
                <Label>Who is signing?</Label>
                <Select value={signerName} onChange={setSignerName} options={agreement.signers.map((s) => ({ value: s.name, label: `${s.name} (${s.designation})` }))} placeholder="Select a representative" title="Who is signing?" />
              </View>
            ) : (
              <>
                <TextField value={signerName} onChangeText={setSignerName} placeholder="Full name of the person signing" maxLength={100} />
                <TextField value={designation} onChangeText={setDesignation} placeholder="Designation, e.g. Proprietor" maxLength={100} />
              </>
            )}
            <Pressable onPress={() => setAgree((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: agree }} className="flex-row items-start gap-3">
              <View className={`w-5 h-5 rounded-md border-2 items-center justify-center ${agree ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-400'}`}>
                {agree ? <Check size={14} color="#FFFFFF" /> : null}
              </View>
              <Text className="flex-1 text-xs text-gray-700 dark:text-zinc-300 leading-5">I have read the {agreement.title} and accept it on behalf of the business. I am authorised to sign it.</Text>
            </Pressable>
            <View>
              <Label>Signature (type your full name)</Label>
              <TextField value={signature} onChangeText={setSignature} maxLength={100} autoCorrect={false} />
            </View>
            {codeSent ? (
              <View>
                <Label>Code from your email</Label>
                <TextField value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
              </View>
            ) : null}
            <Pressable onPress={codeSent ? sign : sendCode} disabled={busy} accessibilityRole="button" className={`h-11 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}>
              {busy ? <Spinner size={16} /> : null}
              <Text className="text-white font-bold text-sm">{codeSent ? 'Sign agreement' : 'Email me the signing code'}</Text>
            </Pressable>
            {codeSent ? (
              <Pressable onPress={sendCode} disabled={busy} className="items-center" hitSlop={6}>
                <Text className="text-xs font-semibold text-[#AE020B]">Send a new code</Text>
              </Pressable>
            ) : null}
          </View>

          <Text className="text-[11px] text-gray-400 text-center">or</Text>

          <Pressable onPress={uploadCopy} disabled={busy} accessibilityRole="button" className={`flex-row items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 ${busy ? 'opacity-50' : ''}`}>
            <Upload size={14} color="#6B7280" />
            <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">Upload a signed copy (PDF, JPG, PNG, up to 10MB)</Text>
          </Pressable>
        </>
      ) : null}
    </View>
  );
}

export default AgreementSigning;
