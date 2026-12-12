import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { AlertCircle, ArrowLeft, CheckCircle, Clock, Send, XCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField } from '../../kit/form';
import { getApplicationToken, clearApplicationToken } from '../../shared/utils/b2bApplication';

/**
 * Port of UserApp/pages/B2BApplicationStatus.jsx: where a company that cannot
 * sign in yet sees its review status, documents, and messages the team.
 */
const STATUS = {
  'Pending Verification': { title: 'Pending verification', text: 'Your application is being reviewed. You can sign in once it is approved, and we will email you.', icon: Clock, box: 'bg-amber-50 border-amber-200', fg: '#78350F' },
  'Resubmission Required': { title: 'Corrections needed', text: 'Some documents need to be uploaded again. Sign in as the company admin to upload them under Legal Documents.', icon: AlertCircle, box: 'bg-orange-50 border-orange-200', fg: '#7C2D12' },
  Approved: { title: 'Approved', text: 'Your application is approved. You can sign in now.', icon: CheckCircle, box: 'bg-green-50 border-green-200', fg: '#14532D' },
  Rejected: { title: 'Not approved', text: 'Your application was not approved. To ask for reconsideration, send us a message below.', icon: XCircle, box: 'bg-red-50 border-red-200', fg: '#7F1D1D' },
  Deactivated: { title: 'Account deactivated', text: 'This business account has been deactivated. To ask for reconsideration, send us a message below.', icon: XCircle, box: 'bg-red-50 border-red-200', fg: '#7F1D1D' },
  Suspended: { title: 'Account suspended', text: 'This business account is suspended. Send us a message below if you need help.', icon: XCircle, box: 'bg-red-50 border-red-200', fg: '#7F1D1D' },
};

const DOC_STATE = {
  needs_correction: ['Needs correction', 'bg-red-100', 'text-red-700'],
  received: ['Received', 'bg-gray-100', 'text-gray-700'],
  accepted: ['Accepted', 'bg-green-100', 'text-green-700'],
};

const DETAIL_LABELS = [
  ['companyName', 'Company name'], ['companyType', 'Business type'], ['companyRegistrationNumber', 'Company Registration Number'],
  ['gstNumber', 'GSTIN'], ['businessEmail', 'Company email'], ['businessPhone', 'Contact number'],
  ['companyAddress', 'Address'], ['website', 'Website'], ['signatory', 'Authorised signatory'], ['bank', 'Bank account'],
];

const card = 'bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4';
const heading = 'text-sm font-bold text-gray-900 dark:text-white mb-3';

export function B2BApplicationStatus() {
  const navigate = useNavigate();
  const token = getApplicationToken();
  const [application, setApplication] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get('/b2b-user/auth/application', { headers: { 'x-application-token': token }, skipErrorToast: true });
      setApplication(res?.data ?? res);
      setError('');
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not load your application. Please sign in again.');
    }
  }, [token]);

  useEffect(() => {
    if (!token) {
      navigate('/b2b/login', { replace: true });
      return;
    }
    load();
  }, [token, load, navigate]);

  const send = async () => {
    if (sending || !message.trim()) return;
    setSending(true);
    try {
      const res = await api.post('/b2b-user/auth/application/messages', { message }, { headers: { 'x-application-token': token }, skipErrorToast: true });
      setApplication((cur) => ({ ...cur, messages: res?.data ?? res }));
      setMessage('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Your message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  const status = application ? (STATUS[application.status] || STATUS['Pending Verification']) : null;
  const StatusIcon = status?.icon;

  return (
    <Screen className="bg-gray-50 dark:bg-[#09090b]">
      <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 16 }}>
        <View className="flex-row items-center justify-between">
          <Pressable onPress={() => { clearApplicationToken(); navigate('/b2b/login', { replace: true }); }} className="flex-row items-center gap-2">
            <ArrowLeft size={16} color="#374151" />
            <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-200">Back to login</Text>
          </Pressable>
          <Text onPress={() => navigate('/support')} className="text-sm font-semibold text-[#AE020B] dark:text-red-400">Contact support</Text>
        </View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Business application status</Text>

        {error ? <View className={card}><Text className="text-sm text-red-700 dark:text-red-300">{error}</Text></View> : null}
        {!application && !error ? <Text className="text-center text-gray-500 py-12">Loading your application…</Text> : null}

        {application ? (
          <>
            <View className={`border rounded-2xl p-4 flex-row gap-3 ${status.box}`}>
              <StatusIcon size={20} color={status.fg} style={{ marginTop: 2 }} />
              <View className="flex-1">
                <Text className="font-bold" style={{ color: status.fg }}>{status.title}</Text>
                <Text className="text-sm mt-1" style={{ color: status.fg }}>{status.text}</Text>
                {application.reason ? <Text className="text-sm mt-2" style={{ color: status.fg }}><Text className="font-bold" style={{ color: status.fg }}>Reason / review note:</Text> {application.reason}</Text> : null}
                {application.submittedAt ? (
                  <Text className="text-xs mt-2 opacity-75" style={{ color: status.fg }}>
                    Submitted on {new Date(application.submittedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                ) : null}
              </View>
            </View>

            <View className={card}>
              <Text className={heading}>What you submitted</Text>
              <View className="gap-3">
                {DETAIL_LABELS.map(([key, label]) => (
                  <View key={key}>
                    <Text className="text-xs text-gray-500 dark:text-zinc-400">{label}</Text>
                    <Text className={`text-sm font-semibold ${application.details?.[key] ? 'text-gray-900 dark:text-zinc-100' : 'text-gray-400'}`}>
                      {application.details?.[key] || 'Not provided'}
                    </Text>
                  </View>
                ))}
              </View>
            </View>

            <View className={card}>
              <Text className={heading}>Documents</Text>
              <View className="gap-2">
                {(application.documents || []).map((doc) => {
                  const [label, bg, fg] = DOC_STATE[doc.state] || DOC_STATE.received;
                  return (
                    <View key={doc.key} className="flex-row items-center justify-between gap-3 border border-gray-100 dark:border-zinc-800 rounded-xl px-3 py-2">
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-gray-900 dark:text-zinc-100">{doc.label}</Text>
                        {doc.fileName ? <Text numberOfLines={1} className="text-xs text-gray-500">{doc.fileName}</Text> : null}
                      </View>
                      <View className={`px-2 py-1 rounded-lg ${bg}`}><Text className={`text-xs font-bold ${fg}`}>{label}</Text></View>
                    </View>
                  );
                })}
              </View>
            </View>

            <View className={card}>
              <Text className={heading}>Messages with our team</Text>
              <View className="gap-2">
                {(application.messages || []).length === 0 ? (
                  <Text className="text-sm text-gray-500">No messages yet. Ask a question or explain a correction here.</Text>
                ) : null}
                {(application.messages || []).map((m) => (
                  <View key={m._id || m.createdAt} className={`max-w-[85%] rounded-xl px-3 py-2 ${m.senderType === 'applicant' ? 'self-end bg-red-50 dark:bg-red-950/30' : 'self-start bg-gray-100 dark:bg-zinc-800'}`}>
                    <Text className="text-[11px] font-bold text-gray-500">{m.senderType === 'applicant' ? 'You' : m.senderName} · {new Date(m.createdAt).toLocaleString('en-IN')}</Text>
                    <Text className="text-sm text-gray-900 dark:text-zinc-100">{m.message}</Text>
                  </View>
                ))}
              </View>
              <View className="mt-3 flex-row gap-2 items-end">
                <TextField className="flex-1" multiline value={message} onChangeText={setMessage} maxLength={2000} placeholder="Write a message" inputClassName="min-h-[64px] border" />
                <Pressable onPress={send} disabled={sending || !message.trim()} className={`flex-row items-center gap-1.5 bg-[#AE020B] rounded-xl px-4 py-2.5 ${sending || !message.trim() ? 'opacity-50' : ''}`}>
                  <Send size={14} color="#FFFFFF" />
                  <Text className="text-white text-sm font-bold">Send</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : null}
      </KeyboardAwareScrollView>
    </Screen>
  );
}

export default B2BApplicationStatus;
