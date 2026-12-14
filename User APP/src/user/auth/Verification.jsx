import api from '../../shared/utils/api';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, Check } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { OtpInput } from '../../kit/form';
import { AuthLayout } from './AuthLayout';
import { useAuthStore } from '../../shared/store/authStore';

/** Port of UserApp/pages/Verification.jsx: the email OTP after sign-up. */
export function Verification() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { verifyOTP, resendOTP, pendingEmail, isLoading } = useAuthStore();
  const [code, setCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(30);
  const [isResending, setIsResending] = useState(false);
  const email = String(location.state?.email || pendingEmail || searchParams.get('email') || '').trim().toLowerCase();

  useEffect(() => {
    if (!email) navigate('/register', { replace: true });
  }, [email, navigate]);

  useEffect(() => {
    if (resendCooldown <= 0) return undefined;
    const timer = setInterval(() => setResendCooldown((p) => p - 1), 1000);
    return () => clearInterval(timer);
  }, [resendCooldown]);

  const handleSubmit = async () => {
    if (code.length !== 6) {
      toast.error('Please enter the complete 6-digit code');
      return;
    }
    try {
      await verifyOTP(email, code);
      toast.success('Verification successful!');
      // Offer SMS verification of the phone number, when the server can send SMS.
      const phone = await api.get('/user/auth/phone/status').then((res) => res?.data ?? res).catch(() => null);
      if (phone?.enabled && phone.phone && !phone.verified) navigate('/verify-phone', { reset: true, state: { next: '/home' } });
      else navigate('/home', { reset: true });
    } catch (error) {
      const errMsg = error?.response?.data?.message || error?.message || 'Invalid verification code. Please try again.';
      if (errMsg.toLowerCase().includes('already verified')) {
        toast.success('Account is already verified! Redirecting to login...');
        setTimeout(() => navigate('/login', { replace: true }), 1500);
        return;
      }
      toast.error(errMsg);
    }
  };

  const handleResend = async () => {
    if (!email || resendCooldown > 0 || isResending) return;
    setIsResending(true);
    try {
      await resendOTP(email);
      toast.success('New verification code sent to your email!');
      setResendCooldown(45);
    } catch (error) {
      const errMsg = error?.response?.data?.message || error?.message || 'Failed to resend code.';
      if (errMsg.toLowerCase().includes('already verified')) {
        toast.success('Your email is already verified! Redirecting to login...');
        setTimeout(() => navigate('/login', { replace: true }), 1500);
        return;
      }
      toast.error(errMsg);
    } finally {
      setIsResending(false);
    }
  };

  return (
    <AuthLayout back={false} cardClassName="p-6">
      <Pressable onPress={() => navigate(-1)} className="mb-4 flex-row items-center self-start">
        <ArrowLeft size={20} color="#4B5563" />
        <Text className="ml-2 text-sm font-medium text-gray-600 dark:text-zinc-400">Back</Text>
      </Pressable>

      <View className="items-center mb-6">
        <Text className="text-2xl font-bold text-gray-900 dark:text-zinc-50 mb-4">Verification</Text>
        <View className="w-16 h-16 rounded-full bg-red-50 dark:bg-red-950/40 items-center justify-center mb-4">
          <View className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-900/30 items-center justify-center">
            <View className="w-9 h-9 rounded-full bg-[#AE020B] items-center justify-center">
              <Check size={18} color="#FFFFFF" />
            </View>
          </View>
        </View>
        <Text className="text-lg font-semibold text-gray-900 dark:text-zinc-200 mb-1">Verification code</Text>
        <Text className="text-xs text-gray-600 dark:text-zinc-400 text-center">
          Enter the 6-digit verification code sent to{'\n'}
          <Text className="font-semibold text-gray-900 dark:text-zinc-100">{email || 'your email'}</Text>
        </Text>
      </View>

      <OtpInput value={code} onChange={setCode} boxClassName="rounded-xl" />

      <Pressable
        onPress={handleSubmit}
        disabled={isLoading || code.length !== 6}
        className={`mt-6 w-full bg-[#AE020B] active:bg-[#8d0208] py-3.5 rounded-xl items-center ${isLoading || code.length !== 6 ? 'opacity-50' : ''}`}
      >
        <Text className="text-white font-semibold text-base">{isLoading ? 'Verifying...' : 'Confirm'}</Text>
      </Pressable>

      <View className="mt-6 items-center">
        <Text className="text-sm text-gray-600 dark:text-zinc-400">
          Didn&apos;t receive the code?{' '}
          <Text
            onPress={handleResend}
            className={`font-semibold ${resendCooldown > 0 || isResending ? 'text-gray-400' : 'text-[#AE020B]'}`}
          >
            {resendCooldown > 0 ? `Resend in ${resendCooldown}s` : (isResending ? 'Sending...' : 'Resend')}
          </Text>
        </Text>
      </View>
    </AuthLayout>
  );
}

export default Verification;
