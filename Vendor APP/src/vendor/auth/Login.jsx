import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Mail, Lock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Checkbox } from '../../kit/web';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { AuthLayout } from './AuthLayout';
import TwoFactorVerify from '../../shared/components/TwoFactorVerify';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';

const LOGO = require('../../assets/splash/ple-estore-logo.png');

/** Port of Vendor/pages/Login. */
export function VendorLogin() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isLoading } = useVendorAuthStore();
  const [twoFactorData, setTwoFactorData] = useState(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);

  const goOn = () => {
    const from = location.state?.from?.pathname;
    navigate(from && from !== '/vendor/login' ? from : '/vendor/dashboard', { reset: true });
  };

  // Already signed in: on to the dashboard.
  useEffect(() => {
    if (isAuthenticated && localStorage.getItem('vendor-token')) goOn();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated]);

  const submit = async () => {
    if (!email.trim() || !password) {
      toast.error('Please fill in all fields');
      return;
    }
    try {
      const result = await login(email.trim(), password, rememberMe);
      if (result?.twoFactorRequired) {
        setTwoFactorData({ tempToken: result.tempToken, email: result.email, apiVerifyEndpoint: '/vendor/auth/2fa/verify-login' });
        return;
      }
      toast.success('Login successful!');
      goOn();
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Invalid credentials');
    }
  };

  if (twoFactorData) {
    return (
      <AuthLayout back={false} cardClassName="p-0 border-0 bg-transparent">
        <TwoFactorVerify
          tempToken={twoFactorData.tempToken}
          email={twoFactorData.email}
          apiVerifyEndpoint={twoFactorData.apiVerifyEndpoint}
          onSuccess={() => { toast.success('Login successful!'); goOn(); }}
          onCancel={() => setTwoFactorData(null)}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout back={false}>
      <View className="items-center mb-6 pt-2">
        <Image source={LOGO} style={{ width: 120, height: 48 }} resizeMode="contain" />
        <View className="w-14 h-14 rounded-2xl bg-[#AE020B] items-center justify-center mt-4 mb-3">
          <Lock size={24} color="#FFFFFF" />
        </View>
        <Text className="text-2xl font-extrabold text-gray-900 dark:text-white mb-1">Vendor Login</Text>
        <Text className="text-[13px] text-gray-600 dark:text-zinc-400 text-center">Enter your credentials to access your vendor dashboard</Text>
      </View>

      <View className="gap-4">
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Email or Username</Text>
          <TextField
            icon={Mail}
            value={email}
            onChangeText={setEmail}
            placeholder="vendor@example.com or username"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="next"
          />
        </View>
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Password</Text>
          <TextField
            icon={Lock}
            secure
            value={password}
            onChangeText={setPassword}
            placeholder="Enter your password"
            autoCapitalize="none"
            autoComplete="password"
            returnKeyType="go"
            onSubmitEditing={submit}
          />
        </View>

        <View className="flex-row items-center justify-between">
          <Pressable onPress={() => setRememberMe((v) => !v)} className="flex-row items-center gap-2" hitSlop={6}>
            <Checkbox checked={rememberMe} onChange={setRememberMe} accessibilityLabel="Remember me" />
            <Text className="text-sm text-gray-700 dark:text-zinc-300">Remember me</Text>
          </Pressable>
          <Pressable onPress={() => navigate('/vendor/forgot-password')} hitSlop={6}>
            <Text className="text-sm font-semibold text-[#AE020B]">Forgot password?</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={submit}
          disabled={isLoading}
          className={`h-12 rounded-xl bg-[#AE020B] items-center justify-center flex-row gap-2 ${isLoading ? 'opacity-50' : ''}`}
          accessibilityRole="button"
        >
          {isLoading ? <Spinner size={18} /> : null}
          <Text className="text-white font-bold text-[15px]">{isLoading ? 'Logging in...' : 'Login'}</Text>
        </Pressable>

        <View className="flex-row justify-center pt-2">
          <Text className="text-sm text-gray-600 dark:text-zinc-400">Don't have an account? </Text>
          <Pressable onPress={() => navigate('/vendor/register')} hitSlop={6}>
            <Text className="text-sm font-bold text-[#AE020B]">Register as Vendor</Text>
          </Pressable>
        </View>
        <Pressable onPress={() => navigate('/vendor/application-status')} className="items-center" hitSlop={6}>
          <Text className="text-sm text-gray-600 dark:text-zinc-400">Already applied? <Text className="font-bold text-[#AE020B]">Check application status</Text></Text>
        </Pressable>
      </View>
    </AuthLayout>
  );
}

export default VendorLogin;
