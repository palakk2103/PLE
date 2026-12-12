import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft, Lock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { AuthLayout } from './AuthLayout';
import { useAuthStore } from '../../shared/store/authStore';

/** Port of UserApp/pages/ResetPassword.jsx: set the new password after the reset OTP. */
export function ResetPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { resetPassword, isLoading } = useAuthStore();
  const email = location.state?.email || searchParams.get('email') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const handleSubmit = async () => {
    if (!email) {
      toast.error('Session expired. Please start forgot password again.');
      navigate('/forgot-password', { replace: true });
      return;
    }
    if (!password || !confirmPassword) {
      toast.error('Please fill both password fields.');
      return;
    }
    if (password.length < 6) {
      toast.error('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('Passwords do not match.');
      return;
    }
    try {
      await resetPassword(email, password, confirmPassword);
      toast.success('Password reset successful. Please login.');
      navigate('/login', { replace: true });
    } catch {
      // The API client shows the reason.
    }
  };

  return (
    <AuthLayout back={false} cardClassName="p-6">
      <View className="items-center mb-8">
        <Text className="text-2xl font-bold text-gray-900 dark:text-zinc-50 mb-2">Reset Password</Text>
        <Text className="text-sm text-gray-600 dark:text-zinc-400 text-center">
          Set a new password for <Text className="font-medium text-gray-900 dark:text-zinc-300">{email || 'your account'}</Text>
        </Text>
      </View>
      <View className="gap-5">
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">New Password</Text>
          <TextField icon={Lock} secure value={password} onChangeText={setPassword} placeholder="Enter new password" autoComplete="new-password" />
        </View>
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Confirm Password</Text>
          <TextField icon={Lock} secure value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Confirm new password" autoComplete="new-password" onSubmitEditing={handleSubmit} />
        </View>
        <Pressable
          onPress={handleSubmit}
          disabled={isLoading}
          className={`w-full bg-[#AE020B] active:bg-[#8d0208] py-3.5 rounded-xl items-center ${isLoading ? 'opacity-50' : ''}`}
        >
          <Text className="text-white font-semibold">{isLoading ? 'Resetting...' : 'Reset Password'}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => navigate('/login', { replace: true })} className="pt-6 flex-row items-center justify-center gap-2">
        <ArrowLeft size={16} color="#AE020B" />
        <Text className="text-sm font-semibold text-[#AE020B]">Back to Login</Text>
      </Pressable>
    </AuthLayout>
  );
}

export default ResetPassword;
