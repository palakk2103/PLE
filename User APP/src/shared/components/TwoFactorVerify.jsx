import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { Text } from '../../kit/Text';
import { OtpInput } from '../../kit/form';

/** Port of shared/components/TwoFactorVerify.jsx: the 6-digit sign-in code step. */
const TwoFactorVerify = ({ tempToken, email, apiVerifyEndpoint, onSuccess, onCancel }) => {
  const [otp, setOtp] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [cooldown, setCooldown] = useState(30);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown(cooldown - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const handleSubmit = async () => {
    if (otp.length !== 6) {
      toast.error('Please enter all 6 digits.');
      return;
    }
    setIsLoading(true);
    try {
      const response = await api.post(apiVerifyEndpoint, { tempToken, otp });
      const payload = response?.data || response;
      toast.success('Verification successful!');
      onSuccess(payload);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Invalid or expired 2FA code.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (cooldown > 0) return;
    setIsLoading(true);
    try {
      await api.post(apiVerifyEndpoint.replace('/verify-login', '/resend'), { tempToken });
      toast.success('Verification code resent successfully!');
      setCooldown(30);
      setOtp('');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to resend code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <View className="w-full p-5 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800">
      <View className="items-center mb-6">
        <Text className="text-2xl font-bold text-gray-800 dark:text-zinc-50 mb-2 text-center">Two-Factor Authentication</Text>
        <Text className="text-sm text-gray-500 text-center px-1">
          Enter the 6-digit verification code sent to <Text className="font-semibold text-gray-700 dark:text-zinc-300">{email}</Text>
        </Text>
      </View>
      <OtpInput value={otp} onChange={setOtp} />
      <Pressable
        onPress={handleSubmit}
        disabled={isLoading}
        className={`mt-6 w-full py-3 px-4 bg-primary-600 active:bg-primary-700 rounded-lg items-center ${isLoading ? 'opacity-50' : ''}`}
      >
        <Text className="text-white font-medium">{isLoading ? 'Verifying...' : 'Verify & Continue'}</Text>
      </Pressable>
      <View className="mt-6 items-center gap-3">
        <Pressable onPress={handleResend} disabled={cooldown > 0 || isLoading}>
          <Text className={`text-xs font-medium ${cooldown > 0 ? 'text-gray-400' : 'text-primary-600'}`}>
            {cooldown > 0 ? `Resend Code in ${cooldown}s` : 'Resend Code'}
          </Text>
        </Pressable>
        <Pressable onPress={onCancel}>
          <Text className="text-xs text-gray-400 font-medium">Cancel and return to Login</Text>
        </Pressable>
      </View>
    </View>
  );
};

export default TwoFactorVerify;
