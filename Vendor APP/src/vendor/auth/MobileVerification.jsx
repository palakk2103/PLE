import { useState } from 'react';
import { Pressable, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

/** Native counterpart of the web's Vendor/components/MobileVerification. */

function Label({ children }) {
  return <Text className="text-[11px] font-semibold text-gray-600 dark:text-zinc-400 mb-1.5">{children}</Text>;
}

export function MobileVerification({ mobile, token, onChange, onExpired }) {
  const [phone, setPhone] = useState(mobile.phone);
  const [otp, setOtp] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const headers = { 'x-application-token': token };
  const fail = (err, fallback) => {
    toast.error(err.response?.data?.message || fallback);
    if (err.response?.status === 401) onExpired();
  };

  const sendCode = async () => {
    if (!/^[6-9]\d{9}$/.test(phone)) return toast.error('Enter a valid 10-digit mobile number.');
    setBusy(true);
    try {
      await api.post('/vendor/auth/application/phone/code', { phone }, { headers, skipErrorToast: true });
      setCodeSent(true);
      setOtp('');
      toast.success('We have sent you a 6-digit code by SMS.');
    } catch (err) {
      fail(err, 'Could not send the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code from the SMS.');
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/phone/verify', { otp }, { headers, skipErrorToast: true });
      toast.success('Mobile number verified.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not verify the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const done = mobile.verified;
  return (
    <View className={`p-3 rounded-xl border gap-3 ${done ? 'border-gray-200 dark:border-zinc-800' : 'border-orange-300'}`}>
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1 min-w-0">
          <Text className="text-sm font-semibold text-gray-800 dark:text-white">Mobile number</Text>
          {done ? <Text className="text-[11px] text-gray-500">{mobile.phone}</Text> : null}
        </View>
        <View className={`px-2 py-0.5 rounded-full ${done ? 'bg-green-100' : 'bg-orange-100'}`}>
          <Text className={`text-[11px] font-bold ${done ? 'text-green-800' : 'text-orange-800'}`}>{done ? 'Verified' : 'Verification needed'}</Text>
        </View>
      </View>

      {!done ? (
        <View className="gap-3">
          <View>
            <Label>We will send a code to this number. Correct it first if it is wrong.</Label>
            <TextField value={phone} onChangeText={(v) => { setPhone(v.replace(/\D/g, '')); setCodeSent(false); }} keyboardType="number-pad" maxLength={10} />
          </View>
          {codeSent ? (
            <View>
              <Label>Code from the SMS</Label>
              <TextField value={otp} onChangeText={(v) => setOtp(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={6} autoComplete="one-time-code" />
            </View>
          ) : null}
          <Pressable onPress={codeSent ? verify : sendCode} disabled={busy} accessibilityRole="button" className={`h-11 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}>
            {busy ? <Spinner size={16} /> : null}
            <Text className="text-white font-bold text-sm">{codeSent ? 'Verify mobile number' : 'Send me the code'}</Text>
          </Pressable>
          {codeSent ? (
            <Pressable onPress={sendCode} disabled={busy} className="items-center" hitSlop={6}>
              <Text className="text-xs font-semibold text-[#AE020B]">Send a new code</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export default MobileVerification;
