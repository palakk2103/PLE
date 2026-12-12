import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { Mail, Lock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { openUrl, useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Checkbox } from '../../kit/web';
import { FormInput } from '../../kit/form';
import { AuthLayout } from './AuthLayout';
import { useAuthStore } from '../../shared/store/authStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useCartStore } from '../../shared/store/useStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { useB2bStore } from '../../shared/store/b2bStore';
import { clearPostLoginRedirect, consumePostLoginAction, getPostLoginRedirect, resolveReturnPath } from '../../shared/utils/postLoginAction';
import { isValidEmail } from '../../shared/utils/helpers';
import { saveApplicationToken } from '../../shared/utils/b2bApplication';
import TwoFactorVerify from '../../shared/components/TwoFactorVerify';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';

/** The B2B session's token also signs storefront requests (web: Login.jsx does the same). */
function syncB2BTokenIntoAuth() {
  const { adminProfile } = useB2BAdminStore.getState();
  const token = localStorage.getItem('b2bAdminToken') || sessionStorage.getItem('b2bAdminToken');
  if (token) {
    localStorage.setItem('token', token);
    sessionStorage.setItem('token', token);
    useAuthStore.setState({ isAuthenticated: true, token, user: adminProfile });
  }
  return adminProfile;
}

/** Port of UserApp/pages/Login.jsx (customer `/login` and business `/b2b/login`). */
export function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading, isAuthenticated } = useAuthStore();
  const [twoFactorData, setTwoFactorData] = useState(null);
  const { login: loginB2B, isLoading: isB2BLoading, isAuthenticated: isB2BAuthenticated } = useB2BAdminStore();
  const { setUserRole } = useBusinessBuyer();
  const isBusinessMode = location.pathname.startsWith('/b2b/');
  const [rememberMe, setRememberMe] = useState(false);

  useEffect(() => {
    setUserRole(isBusinessMode ? 'business_buyer' : 'customer');
  }, [isBusinessMode, setUserRole]);

  // Read once on arrival, then forget it, so a later sign-in does not reuse an old page.
  const [returnTo] = useState(() => resolveReturnPath(location.state?.from || getPostLoginRedirect()));
  useEffect(() => {
    clearPostLoginRedirect();
  }, []);

  // Home first, then the page the guest was on, so Back still leads into the store.
  const goOn = useCallback(() => {
    openUrl('/home', { reset: true });
    if (returnTo !== '/home') openUrl(returnTo);
  }, [returnTo]);

  // Signed in (here or already): into the store.
  useEffect(() => {
    const { adminProfile } = useB2BAdminStore.getState();
    const b2bStore = useB2bStore.getState();
    if (isB2BAuthenticated && adminProfile) {
      const token = localStorage.getItem('b2bAdminToken') || sessionStorage.getItem('b2bAdminToken');
      if (token && !useAuthStore.getState().isAuthenticated) {
        localStorage.setItem('token', token);
        sessionStorage.setItem('token', token);
        useAuthStore.setState({ isAuthenticated: true, token, user: adminProfile });
      }
    }
    if (isBusinessMode ? isB2BAuthenticated : isAuthenticated) {
      b2bStore.setUserRole(isBusinessMode ? 'business_buyer' : 'customer');
      goOn();
    }
  }, [isAuthenticated, isB2BAuthenticated, isBusinessMode, goOn]);

  const { control, handleSubmit, formState: { errors } } = useForm({ defaultValues: { email: '', password: '' } });

  const replayPendingAction = () => {
    const action = consumePostLoginAction();
    if (!action?.type) return;
    if (action.type === 'cart:add' && action.payload) useCartStore.getState().addItem(action.payload);
    else if (action.type === 'wishlist:add' && action.payload) useWishlistStore.getState().addItem(action.payload);
  };

  const finishLogin = () => {
    replayPendingAction();
    goOn();
  };

  const openApplicationStatus = (application) => {
    toast.dismiss();
    saveApplicationToken(application.applicationToken);
    navigate('/b2b/application-status');
  };

  const onSubmit = async (data) => {
    try {
      if (isBusinessMode) {
        const result = await loginB2B({ email: data.email, password: data.password });
        if (result?.twoFactorRequired) {
          setTwoFactorData({ tempToken: result.tempToken, email: result.email, apiVerifyEndpoint: '/b2b-user/auth/2fa/verify-login', isB2B: true });
          return;
        }
        if (result?.success || result === true) {
          useB2bStore.getState().setUserRole('business_buyer');
          syncB2BTokenIntoAuth();
          finishLogin();
          return;
        }
        if (result?.application) {
          openApplicationStatus(result.application);
          return;
        }
        toast.error(result?.error || 'Login failed. Please check your email and password.');
        return;
      }

      try {
        const result = await login(data.email, data.password, rememberMe);
        if (result?.twoFactorRequired) {
          setTwoFactorData({ tempToken: result.tempToken, email: result.email, apiVerifyEndpoint: '/user/auth/2fa/verify-login', isB2B: false });
          return;
        }
        // A business account signing in on the customer page: switch to business mode.
        const userRole = result?.user?.role;
        const b2bState = useB2bStore.getState();
        if (userRole === 'b2bAdmin' || userRole === 'b2bEmployee') {
          const token = useAuthStore.getState().token || localStorage.getItem('token');
          if (token) {
            localStorage.setItem('b2bAdminToken', token);
            useB2BAdminStore.setState({ isAuthenticated: true, adminProfile: result.user });
          }
          b2bState.setUserRole('business_buyer');
        } else {
          b2bState.setUserRole('customer');
        }
        replayPendingAction();
        toast.success('Login successful!');
        // The effect above moves on once the stores say signed in.
      } catch (err) {
        const errorMsg = String(err?.response?.data?.message || err?.message || '').toLowerCase();
        // Not a customer account: try the business login (company employees use this page too).
        if (errorMsg.includes('invalid') || errorMsg.includes('not found') || errorMsg.includes('failed')) {
          try {
            const b2bResult = await loginB2B({ email: data.email, password: data.password });
            if (b2bResult?.twoFactorRequired) {
              setTwoFactorData({ tempToken: b2bResult.tempToken, email: b2bResult.email, apiVerifyEndpoint: '/b2b-user/auth/2fa/verify-login', isB2B: true });
              return;
            }
            if (b2bResult?.success || b2bResult === true) {
              const adminProfile = syncB2BTokenIntoAuth();
              useB2bStore.getState().setUserRole('business_buyer');
              toast.success(adminProfile?.isEmployee ? 'Login successful as B2B Employee!' : 'Login successful as B2B Admin!');
              finishLogin();
              return;
            }
            if (b2bResult?.application) {
              openApplicationStatus(b2bResult.application);
              return;
            }
          } catch {
            // fall through to the original error
          }
        }
        if (errorMsg.includes('email not verified') || errorMsg.includes('verify your email')) {
          navigate('/verification', { state: { email: String(data.email || '').trim().toLowerCase() }, replace: true });
          return;
        }
        toast.error(err?.response?.data?.message || err?.message || 'Login failed. Please check your credentials.');
      }
    } catch (error) {
      toast.error(error?.message || 'Login failed. Please try again.');
    }
  };

  if (twoFactorData) {
    const handleSuccess = (payload) => {
      const accessToken = payload.accessToken || payload.data?.accessToken;
      const refresh = payload.refreshToken || payload.data?.refreshToken;
      const user = payload.user || payload.data?.user;
      if (twoFactorData.isB2B) {
        if (accessToken) localStorage.setItem('b2bAdminToken', accessToken);
        if (refresh) localStorage.setItem('b2bAdminRefreshToken', refresh);
        useB2BAdminStore.setState({ isAuthenticated: true, adminProfile: user });
        useB2bStore.getState().setUserRole('business_buyer');
        localStorage.setItem('token', accessToken);
        useAuthStore.setState({ isAuthenticated: true, token: accessToken, user });
      } else {
        if (accessToken) localStorage.setItem('token', accessToken);
        if (refresh) localStorage.setItem('refresh-token', refresh);
        useAuthStore.setState({ isAuthenticated: true, token: accessToken, refreshToken: refresh || null, user });
        const isB2BUser = user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee';
        if (isB2BUser) {
          localStorage.setItem('b2bAdminToken', accessToken);
          useB2BAdminStore.setState({ isAuthenticated: true, adminProfile: user });
        }
        useB2bStore.getState().setUserRole(isB2BUser ? 'business_buyer' : 'customer');
      }
      toast.success('Login successful!');
      finishLogin();
    };
    return (
      <AuthLayout back={false} cardClassName="p-0 border-0 bg-transparent">
        <TwoFactorVerify
          tempToken={twoFactorData.tempToken}
          email={twoFactorData.email}
          apiVerifyEndpoint={twoFactorData.apiVerifyEndpoint}
          onSuccess={handleSuccess}
          onCancel={() => setTwoFactorData(null)}
        />
      </AuthLayout>
    );
  }

  const busy = isBusinessMode ? isB2BLoading : isLoading;

  return (
    <AuthLayout>
      <View className="items-center mb-5 pt-1">
        <Text className="text-xl font-bold text-gray-900 dark:text-zinc-50 mb-1">Welcome Back</Text>
        <Text className="text-xs text-gray-600 dark:text-zinc-400">Login to access your account</Text>
      </View>

      {isBusinessMode ? (
        <View className="mb-4 p-3 bg-red-50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/30 rounded-xl">
          <Text className="text-[11px] text-[#AE020B] dark:text-red-400 font-bold leading-relaxed text-center">
            ✨ Business mode: unlock wholesale prices, tier discounts, MOQ, GST credit, and credit terms.
          </Text>
        </View>
      ) : null}

      <View className="gap-3.5">
        <FormInput
          control={control}
          name="email"
          label="Email Address"
          icon={Mail}
          placeholder="your.email@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={errors.email}
          rules={{
            required: 'Email is required',
            validate: (value) => !value || isValidEmail(value) || 'Please enter a valid email',
          }}
        />
        <FormInput
          control={control}
          name="password"
          label="Password"
          icon={Lock}
          placeholder="Enter your password"
          secure
          autoComplete="password"
          error={errors.password}
          rules={{
            required: 'Password is required',
            minLength: { value: 6, message: 'Password must be at least 6 characters' },
          }}
        />

        <View className="flex-row items-center justify-between pt-0.5">
          <Pressable onPress={() => setRememberMe((v) => !v)} className="flex-row items-center">
            <Checkbox checked={rememberMe} onChange={setRememberMe} size={15} />
            <Text className="ml-2 text-xs text-gray-700 dark:text-zinc-300">Remember me</Text>
          </Pressable>
          <Pressable onPress={() => navigate('/forgot-password')} hitSlop={8}>
            <Text className="text-xs text-[#AE020B] dark:text-red-400 font-medium">Forgot password?</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={handleSubmit(onSubmit)}
          disabled={busy}
          className={`w-full bg-[#AE020B] active:bg-[#8d0208] py-3 rounded-xl items-center ${busy ? 'opacity-50' : ''}`}
        >
          <Text className="text-white font-bold text-xs uppercase tracking-wider">{busy ? 'Logging in...' : 'Log In'}</Text>
        </Pressable>
      </View>

      <View className="mt-4 items-center">
        <Text className="text-xs text-gray-600 dark:text-zinc-400">
          Don&apos;t have an account?{' '}
          <Text onPress={() => navigate(isBusinessMode ? '/b2b/register' : '/register')} className="text-[#AE020B] dark:text-red-400 font-bold">
            Sign Up
          </Text>
        </Text>
      </View>

      <Text className="mt-3.5 text-center text-[11px] text-gray-500 dark:text-zinc-500 leading-relaxed px-2">
        By continuing, you agree to our{' '}
        <Text onPress={() => navigate('/terms-and-conditions')} className="text-[#7B0A0A] dark:text-red-400 font-bold underline">Terms & Conditions</Text>
        {' '}and{' '}
        <Text onPress={() => navigate('/privacy-policy')} className="text-[#7B0A0A] dark:text-red-400 font-bold underline">Privacy Policy</Text>
        .
      </Text>
    </AuthLayout>
  );
}

export default Login;
