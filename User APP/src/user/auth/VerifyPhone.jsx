import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import api from '../../shared/utils/api';

const INPUT = 'rounded-xl border-2 border-gray-200 dark:border-neutral-700 bg-white dark:bg-[#111] text-gray-900 dark:text-white px-4 py-3';

function Button({ label, onPress, disabled }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} className={`rounded-xl bg-[#7B0A0A] py-3 items-center ${disabled ? 'opacity-50' : ''}`}>
      <Text className="font-bold text-white">{label}</Text>
    </Pressable>
  );
}

/** Port of UserApp/pages/VerifyPhone.jsx (/verify-phone). */
export function VerifyPhone() {
  const navigate = useNavigate();
  const { state } = useLocation();
  const next = state?.next || '/profile';
  const [status, setStatus] = useState(null);
  const [phone, setPhone] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);

  useEffect(() => {
    api.get('/user/auth/phone/status')
      .then((res) => {
        const data = res?.data ?? res;
        setStatus(data);
        setPhone(data?.phone || '');
      })
      .catch(() => setStatus({ enabled: false }));
  }, []);

  useEffect(() => {
    if (wait <= 0) return undefined;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const send = async () => {
    setBusy(true);
    try {
      const res = await api.post('/user/auth/phone/send-otp', { phone });
      setSentTo((res?.data ?? res)?.phone || phone);
      setCode('');
      setWait(60);
      toast.success('Code sent by SMS');
    } catch {
      // the API client already shows the message
    } finally { setBusy(false); }
  };

  const verify = async () => {
    setBusy(true);
    try {
      await api.post('/user/auth/phone/verify', { otp: code });
      toast.success('Phone number verified');
      navigate(next, { replace: true });
    } catch {
      // the API client already shows the message
    } finally { setBusy(false); }
  };

  const open = status?.enabled && !status.verified;
  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-8 gap-3">
        <Text className="text-2xl font-black text-gray-900 dark:text-white">Verify your phone number</Text>
        {!status ? <Text className="text-gray-500">Loading...</Text> : null}
        {status && !status.enabled ? <Text className="text-gray-600">Phone verification is not available yet.</Text> : null}
        {status?.enabled && status.verified ? <Text className="font-bold text-green-600">{status.phone} is verified.</Text> : null}

        {open && !sentTo ? (
          <>
            <Text className="text-sm text-gray-600">We will send a 6-digit code by SMS.</Text>
            <TextInput value={phone} onChangeText={(t) => setPhone(t.replace(/\D/g, '').slice(0, 10))} editable={!status.phone}
              keyboardType="number-pad" placeholder="10-digit mobile number" placeholderTextColor="#9CA3AF" accessibilityLabel="Mobile number" className={INPUT} />
            <Button label="Send code" onPress={send} disabled={busy || phone.length !== 10} />
          </>
        ) : null}

        {open && sentTo ? (
          <>
            <Text className="text-sm text-gray-600">Enter the code sent to {sentTo}.</Text>
            <TextInput value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad"
              textContentType="oneTimeCode" placeholder="6-digit code" placeholderTextColor="#9CA3AF" accessibilityLabel="Code" className={INPUT} />
            <Button label="Verify" onPress={verify} disabled={busy || code.length !== 6} />
            <Pressable onPress={send} disabled={busy || wait > 0} className="py-2 items-center">
              <Text className={`text-sm font-bold ${wait > 0 ? 'text-gray-400' : 'text-[#7B0A0A]'}`}>{wait > 0 ? `Send again in ${wait}s` : 'Send again'}</Text>
            </Pressable>
          </>
        ) : null}

        <Pressable onPress={() => navigate(next, { replace: true })} className="py-2 items-center">
          <Text className="text-sm text-gray-500">{status?.verified || !status?.enabled ? 'Continue' : 'Skip for now'}</Text>
        </Pressable>
      </View>
    </Screen>
  );
}
