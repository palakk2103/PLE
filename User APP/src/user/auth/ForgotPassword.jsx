import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, Check, Mail, RefreshCw } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { OtpInput, TextField } from '../../kit/form';
import { AuthLayout } from './AuthLayout';
import { useAuthStore } from '../../shared/store/authStore';

/** Port of UserApp/pages/ForgotPassword.jsx: email → reset OTP → /reset-password. */
export function ForgotPassword() {
  const navigate = useNavigate();
  const { forgotPassword, verifyResetOtp, isLoading } = useAuthStore();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('request');
  const [code, setCode] = useState('');

  const handleRequestOtp = async () => {
    if (!email.trim()) {
      toast.error('Please enter your email.');
      return;
    }
    try {
      await forgotPassword(email.trim().toLowerCase());
      toast.success('If the email exists, reset OTP has been sent.');
      setStep('verify');
    } catch (error) {
      const message = String(error?.response?.data?.message || error?.response?.data?.error || error?.message || '').toLowerCase();
      if (message.includes('verify your email') || message.includes('verification otp has been sent')) {
        navigate('/verification', { state: { email: email.trim().toLowerCase() }, replace: true });
      }
    }
  };

  const handleVerifyOtp = async () => {
    if (code.length !== 6) {
      toast.error('Please enter the full OTP.');
      return;
    }
    try {
      await verifyResetOtp(email.trim().toLowerCase(), code);
      toast.success('OTP verified. Please set your new password.');
      navigate(`/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`, { replace: true });
    } catch {
      // The API client shows the reason.
    }
  };

  return (
    <AuthLayout back={false} cardClassName="p-5">
      <View className="items-center mb-8">
        <Text className="text-2xl font-bold text-gray-900 dark:text-zinc-50 mb-2">Forgot Password</Text>
        <Text className="text-sm text-gray-600 dark:text-zinc-400 text-center px-1">
          {step === 'request' ? 'Enter your account email to receive OTP.' : `Enter the OTP sent to ${email}`}
        </Text>
      </View>

      {step === 'request' ? (
        <View className="gap-5">
          <View>
            <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Email Address</Text>
            <TextField
              icon={Mail}
              value={email}
              onChangeText={setEmail}
              placeholder="your.email@example.com"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              onSubmitEditing={handleRequestOtp}
            />
          </View>
          <Pressable
            onPress={handleRequestOtp}
            disabled={isLoading}
            className={`w-full bg-[#AE020B] active:bg-[#8d0208] py-3.5 rounded-xl items-center ${isLoading ? 'opacity-50' : ''}`}
          >
            <Text className="text-white font-semibold">{isLoading ? 'Sending OTP...' : 'Send OTP'}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-5">
          <OtpInput value={code} onChange={setCode} boxClassName="rounded-xl" />
          <View className="flex-row items-center justify-between">
            <Pressable onPress={handleRequestOtp} disabled={isLoading} className="flex-row items-center gap-1.5">
              <RefreshCw size={14} color="#AE020B" />
              <Text className="text-sm font-semibold text-[#AE020B]">Resend OTP</Text>
            </Pressable>
            <Pressable onPress={() => { setStep('request'); setCode(''); }}>
              <Text className="text-sm font-semibold text-gray-600 dark:text-zinc-400">Change Email</Text>
            </Pressable>
          </View>
          <Pressable
            onPress={handleVerifyOtp}
            disabled={isLoading || code.length !== 6}
            className={`w-full bg-[#AE020B] active:bg-[#8d0208] py-3.5 rounded-xl flex-row items-center justify-center gap-2 ${isLoading || code.length !== 6 ? 'opacity-50' : ''}`}
          >
            {isLoading ? null : <Check size={16} color="#FFFFFF" />}
            <Text className="text-white font-semibold">{isLoading ? 'Verifying...' : 'Verify OTP'}</Text>
          </Pressable>
        </View>
      )}

      <Pressable onPress={() => navigate('/login', { replace: true })} className="pt-6 flex-row items-center justify-center gap-2">
        <ArrowLeft size={16} color="#AE020B" />
        <Text className="text-sm font-semibold text-[#AE020B]">Back to Login</Text>
      </Pressable>
    </AuthLayout>
  );
}

export default ForgotPassword;
