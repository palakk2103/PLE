import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Mail, Lock, Upload, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, pickDocument } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { AuthLayout } from './AuthLayout';
import api from '../../shared/utils/api';
import { AgreementSigning } from './AgreementSigning';
import { MobileVerification } from './MobileVerification';

/** Port of Vendor/pages/ApplicationStatus: review status of a pending application, and re-upload. */

const STATUS = {
  pending: { label: 'Under review', box: 'bg-amber-100', text: 'text-amber-800' },
  verified: { label: 'Verified', box: 'bg-green-100', text: 'text-green-800' },
  rejected: { label: 'Rejected', box: 'bg-red-100', text: 'text-red-700' },
  resubmission_required: { label: 'Upload again', box: 'bg-orange-100', text: 'text-orange-800' },
};

const TYPES = ['application/pdf', 'image/jpeg', 'image/png'];
const MAX_BYTES = 10 * 1024 * 1024;

const summaryOf = (application, toFix) => {
  if (application.applicationStatus === 'approved') return 'Your application is approved. You can log in to your vendor account.';
  if (application.applicationStatus === 'rejected') return 'Your application was not approved.';
  const todo = [
    toFix === 1 && 'One document needs a new copy from you.',
    toFix > 1 && `${toFix} documents need a new copy from you.`,
    application.mobile?.verified === false && 'Please verify your mobile number below.',
    application.agreement?.canSign && 'Please sign the Vendor Agreement below.',
  ].filter(Boolean);
  if (todo.length) return todo.join(' ');
  return 'Your application is with our team for review. There is nothing you need to do right now.';
};

export function VendorApplicationStatus() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [application, setApplication] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(null);

  const check = async () => {
    if (!email.trim() || !password) return toast.error('Enter your email and password.');
    setLoading(true);
    try {
      const res = await api.post('/vendor/auth/application/status', { email: email.trim(), password }, { skipErrorToast: true });
      const data = res?.data ?? res;
      setApplication(data);
      setToken(data.token);
      setPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load your application. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const upload = async (doc) => {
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
    form.append('document', doc.key);
    form.append('file', { uri: file.uri, name: file.name, type: file.type || 'application/octet-stream' });
    setUploading(doc.key);
    try {
      const res = await api.post('/vendor/auth/application/upload', form, {
        headers: { 'x-application-token': token, 'Content-Type': 'multipart/form-data' },
        skipErrorToast: true,
      });
      setApplication(res?.data ?? res);
      toast.success('Document uploaded. We will review it again.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not upload the document. Please try again.');
      if (err.response?.status === 401) {
        setApplication(null);
        setToken(null);
      }
    } finally {
      setUploading(null);
    }
  };

  const docs = application?.documents || [];
  const toFix = docs.filter((d) => d.canUpload);
  const ordered = [...toFix, ...docs.filter((d) => !d.canUpload)];

  return (
    <AuthLayout>
      <View className="items-center mb-6 pt-4">
        <Text className="text-2xl font-extrabold text-gray-900 dark:text-white mb-1">Application Status</Text>
        {!application ? (
          <Text className="text-[13px] text-gray-600 dark:text-zinc-400 text-center">Enter the email and password you registered with.</Text>
        ) : null}
      </View>

      {!application ? (
        <View className="gap-4">
          <TextField icon={Mail} value={email} onChangeText={setEmail} placeholder="Email address" autoCapitalize="none" autoCorrect={false} keyboardType="email-address" autoComplete="email" />
          <TextField icon={Lock} secure value={password} onChangeText={setPassword} placeholder="Password" autoCapitalize="none" autoComplete="password" returnKeyType="go" onSubmitEditing={check} />
          <Pressable onPress={check} disabled={loading} accessibilityRole="button" className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${loading ? 'opacity-50' : ''}`}>
            {loading ? <Spinner size={16} /> : null}
            <Text className="text-white font-bold text-[15px]">{loading ? 'Checking...' : 'Check status'}</Text>
          </Pressable>
          <Pressable onPress={() => navigate('/vendor/forgot-password')} className="items-center" hitSlop={6}>
            <Text className="text-sm font-semibold text-[#AE020B]">Forgot password?</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-3.5">
          <View className="p-4 rounded-xl border border-gray-200 dark:border-zinc-800 gap-1">
            <Text className="text-xs text-gray-500">Reference number</Text>
            <Text selectable className="font-bold text-gray-900 dark:text-white">{application.referenceNumber}</Text>
            <Text className="text-sm text-gray-700 dark:text-zinc-300 mt-1">{summaryOf(application, toFix.length)}</Text>
            {application.remark ? <Text className="text-sm text-red-700">Reason: {application.remark}</Text> : null}
            {application.applicationStatus === 'pending' && !application.emailVerified ? (
              <Text className="text-xs text-orange-700">Your email address is not verified yet. Your application can only be approved after you verify it.</Text>
            ) : null}
          </View>

          {application.mobile ? (
            <MobileVerification
              mobile={application.mobile}
              token={token}
              onChange={setApplication}
              onExpired={() => { setApplication(null); setToken(null); }}
            />
          ) : null}

          {application.agreement ? (
            <AgreementSigning
              key={`${application.agreement.id}-${application.agreement.status}`}
              agreement={application.agreement}
              token={token}
              onChange={setApplication}
              onExpired={() => { setApplication(null); setToken(null); }}
            />
          ) : null}

          {ordered.map((doc) => (
            <View key={doc.key} className={`p-3 rounded-xl border gap-2 ${doc.canUpload ? 'border-orange-300' : 'border-gray-200 dark:border-zinc-800'}`}>
              <View className="flex-row items-start justify-between gap-2">
                <View className="flex-1 min-w-0">
                  <Text className="text-sm font-semibold text-gray-800 dark:text-white">{doc.label}</Text>
                  <Text className="text-[11px] text-gray-500">{doc.group}</Text>
                </View>
                <View className={`px-2 py-0.5 rounded-full ${STATUS[doc.status].box}`}>
                  <Text className={`text-[11px] font-bold ${STATUS[doc.status].text}`}>{STATUS[doc.status].label}</Text>
                </View>
              </View>
              {doc.reason ? (
                <View className="bg-red-50 rounded-lg p-2"><Text className="text-xs text-red-700">{doc.reason}</Text></View>
              ) : null}
              {doc.canUpload ? (
                <Pressable
                  onPress={() => upload(doc)}
                  disabled={!!uploading}
                  accessibilityRole="button"
                  className={`flex-row items-center justify-center gap-2 p-3 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 ${uploading ? 'opacity-50' : ''}`}
                >
                  {uploading === doc.key ? <Spinner size={14} /> : <Upload size={14} color="#6B7280" />}
                  <Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">{uploading === doc.key ? 'Uploading...' : 'Upload new file (PDF, JPG, PNG, up to 10MB)'}</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
        </View>
      )}

      <Pressable onPress={() => navigate('/vendor/login', { reset: true })} className="flex-row items-center justify-center gap-1.5 mt-6" hitSlop={8}>
        <ArrowLeft size={14} color="#AE020B" />
        <Text className="text-sm font-semibold text-[#AE020B]">Back to Login</Text>
      </Pressable>
    </AuthLayout>
  );
}

export default VendorApplicationStatus;
