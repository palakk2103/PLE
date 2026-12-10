import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';

/** Port of shared/components/TwoFactorToggle.jsx: turn email-code 2FA on or off for an account. */
export default function TwoFactorToggle({ apiPrefix }) {
  const [isEnabled, setIsEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState('idle'); // idle | password_prompt | otp_prompt
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [actionType, setActionType] = useState('enable');

  useEffect(() => {
    api.get(`${apiPrefix}/2fa/status`).then((res) => setIsEnabled(!!(res?.data || res)?.twoFactorEnabled)).catch(() => {});
  }, [apiPrefix]);

  const start = (type) => { setActionType(type); setPassword(''); setOtp(''); setStep('password_prompt'); };

  const submitPassword = async () => {
    if (!password) { toast.error('Password is required.'); return; }
    setLoading(true);
    try {
      if (actionType === 'enable') {
        await api.post(`${apiPrefix}/2fa/enable`, { password });
        toast.success('Verification code sent to your email.');
      } else {
        // Disabling: check the password and email a fresh code to confirm.
        await api.post(`${apiPrefix}/2fa/enable`, { password, purpose: 'disable' });
        toast.success('Verification code sent to your email.');
      }
      setStep('otp_prompt');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Password verification failed.');
    } finally { setLoading(false); }
  };

  const submitOtp = async () => {
    if (!otp) { toast.error('Verification code is required.'); return; }
    setLoading(true);
    try {
      if (actionType === 'enable') {
        await api.post(`${apiPrefix}/2fa/verify-enable`, { otp });
        setIsEnabled(true);
        toast.success('Two-factor authentication enabled successfully.');
      } else {
        await api.post(`${apiPrefix}/2fa/disable`, { password, otp });
        setIsEnabled(false);
        toast.success('Two-factor authentication disabled successfully.');
      }
      setStep('idle');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Verification failed.');
    } finally { setLoading(false); }
  };

  const Actions = ({ onConfirm, label }) => (
    <View className="flex-row gap-3 mt-3">
      <Pressable onPress={onConfirm} disabled={loading} className={`flex-1 py-2.5 rounded-xl bg-[#7B0A0A] items-center ${loading ? 'opacity-50' : ''}`}><Text className="text-white font-semibold text-sm">{label}</Text></Pressable>
      <Pressable onPress={() => setStep('idle')} className="px-5 py-2.5 rounded-xl bg-gray-100 items-center"><Text className="text-gray-700 font-semibold text-sm">Cancel</Text></Pressable>
    </View>
  );

  return (
    <View className="bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-gray-100 dark:border-zinc-800">
      <View className="flex-row items-start justify-between gap-3 mb-4">
        <View className="flex-1">
          <Text className="font-bold text-gray-800 dark:text-white">Two-Factor Authentication (2FA)</Text>
          <Text className="text-xs text-gray-500 mt-1">Secure your account by requiring an additional email code on logins.</Text>
        </View>
        <View className={`px-2.5 py-1 rounded-full ${isEnabled ? 'bg-green-100' : 'bg-gray-100'}`}>
          <Text className={`text-xs font-bold ${isEnabled ? 'text-green-700' : 'text-gray-600'}`}>{isEnabled ? 'Enabled' : 'Disabled'}</Text>
        </View>
      </View>
      {step === 'idle' ? (
        <Pressable onPress={() => start(isEnabled ? 'disable' : 'enable')} className={`py-2.5 rounded-xl items-center ${isEnabled ? 'bg-red-50 border border-red-200' : 'bg-[#7B0A0A]'}`}>
          <Text className={`font-semibold text-sm ${isEnabled ? 'text-red-700' : 'text-white'}`}>{isEnabled ? 'Disable 2FA' : 'Enable 2FA'}</Text>
        </Pressable>
      ) : null}
      {step === 'password_prompt' ? (
        <View>
          <Text className="text-xs font-semibold text-gray-700 mb-1.5">Confirm Password</Text>
          <TextField value={password} onChangeText={setPassword} secure placeholder="Enter your current password" />
          <Actions onConfirm={submitPassword} label="Confirm" />
        </View>
      ) : null}
      {step === 'otp_prompt' ? (
        <View>
          <Text className="text-xs font-semibold text-gray-700 mb-1.5">Enter Verification Code</Text>
          <TextField value={otp} onChangeText={(t) => setOtp(t.replace(/\D/g, ''))} maxLength={6} keyboardType="number-pad" placeholder="6-digit verification code" />
          <Actions onConfirm={submitOtp} label="Verify & Submit" />
        </View>
      ) : null}
    </View>
  );
}
