import { PasswordChecklist } from './PasswordChecklist';
import { passwordProblem } from './vendorPasswordRules';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Mail, Lock, Check, RefreshCw, ArrowLeft } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, OtpInput } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { AuthLayout } from './AuthLayout';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { verifyVendorOTP, resendVendorOTP } from '../../modules/Vendor/services/vendorService';

const OTP_LENGTH = 6;

function Header({ icon: Icon, title, children }) {
  return (
    <View className="items-center mb-6 pt-4">
      <View className="w-14 h-14 rounded-2xl bg-[#AE020B] items-center justify-center mb-3">
        <Icon size={24} color="#FFFFFF" />
      </View>
      <Text className="text-2xl font-extrabold text-gray-900 dark:text-white mb-1">{title}</Text>
      <Text className="text-[13px] text-gray-600 dark:text-zinc-400 text-center">{children}</Text>
    </View>
  );
}

function Primary({ label, busyLabel, busy, disabled, onPress, icon: Icon }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={busy || disabled}
      className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy || disabled ? 'opacity-50' : ''}`}
      accessibilityRole="button"
    >
      {busy ? <Spinner size={16} /> : Icon ? <Icon size={16} color="#FFFFFF" /> : null}
      <Text className="text-white font-bold text-[15px]">{busy ? busyLabel : label}</Text>
    </Pressable>
  );
}

function BackToLogin() {
  const navigate = useNavigate();
  return (
    <Pressable onPress={() => navigate('/vendor/login', { reset: true })} className="flex-row items-center justify-center gap-1.5 mt-6" hitSlop={8}>
      <ArrowLeft size={14} color="#AE020B" />
      <Text className="text-sm font-semibold text-[#AE020B]">Back to Login</Text>
    </Pressable>
  );
}

/** Port of Vendor/pages/ForgotPassword: email → OTP → reset page. */
export function VendorForgotPassword() {
  const navigate = useNavigate();
  const { forgotPassword, verifyResetOtp, isLoading } = useVendorAuthStore();
  const [email, setEmail] = useState('');
  const [step, setStep] = useState('request');
  const [otp, setOtp] = useState('');

  const request = async () => {
    if (!email.trim()) return toast.error('Please enter your email.');
    try {
      await forgotPassword(email.trim().toLowerCase());
      toast.success('If the email exists, reset OTP has been sent.');
      setStep('verify');
    } catch { /* api.js shows the error */ }
  };

  const verify = async () => {
    if (otp.length !== OTP_LENGTH) return toast.error('Please enter the full OTP.');
    try {
      await verifyResetOtp(email.trim().toLowerCase(), otp);
      toast.success('OTP verified. Please set your new password.');
      navigate(`/vendor/reset-password?email=${encodeURIComponent(email.trim().toLowerCase())}`);
    } catch { /* api.js shows the error */ }
  };

  return (
    <AuthLayout>
      <Header icon={Mail} title="Forgot Password">
        {step === 'request' ? 'Enter your vendor account email to receive an OTP.' : `Enter the OTP sent to ${email}`}
      </Header>
      {step === 'request' ? (
        <View className="gap-4">
          <View>
            <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Email Address</Text>
            <TextField icon={Mail} value={email} onChangeText={setEmail} placeholder="vendor@example.com" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} onSubmitEditing={request} />
          </View>
          <Primary label="Send OTP" busyLabel="Sending OTP..." busy={isLoading} onPress={request} />
        </View>
      ) : (
        <View className="gap-4">
          <OtpInput value={otp} onChange={setOtp} length={OTP_LENGTH} />
          <View className="flex-row justify-between">
            <Pressable onPress={request} disabled={isLoading} className="flex-row items-center gap-1.5" hitSlop={8}>
              <RefreshCw size={14} color="#AE020B" />
              <Text className="text-sm font-semibold text-[#AE020B]">Resend OTP</Text>
            </Pressable>
            <Pressable onPress={() => { setStep('request'); setOtp(''); }} hitSlop={8}>
              <Text className="text-sm font-semibold text-gray-600 dark:text-gray-300">Change Email</Text>
            </Pressable>
          </View>
          <Primary label="Verify OTP" busyLabel="Verifying..." icon={Check} busy={isLoading} disabled={otp.length !== OTP_LENGTH} onPress={verify} />
        </View>
      )}
      <BackToLogin />
    </AuthLayout>
  );
}

/** Port of Vendor/pages/ResetPassword. */
export function VendorResetPassword() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { resetPassword, isLoading } = useVendorAuthStore();
  const email = location.state?.email || searchParams.get('email') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const submit = async () => {
    if (!email) {
      toast.error('Session expired. Please start forgot password flow again.');
      navigate('/vendor/forgot-password', { replace: true });
      return;
    }
    if (!password || !confirm) return toast.error('Please fill both password fields.');
    const weakPassword = passwordProblem(password);
    if (weakPassword) return toast.error(weakPassword);
    if (password !== confirm) return toast.error('Passwords do not match.');
    try {
      await resetPassword(email, password, confirm);
      toast.success('Password reset successful. Please login.');
      navigate('/vendor/login', { reset: true });
    } catch { /* api.js shows the error */ }
  };

  return (
    <AuthLayout>
      <Header icon={Lock} title="Reset Password">
        Set a new password for <Text className="font-bold">{email || 'your account'}</Text>
      </Header>
      <View className="gap-4">
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">New Password</Text>
          <TextField icon={Lock} secure value={password} onChangeText={setPassword} placeholder="Enter new password" autoCapitalize="none" />
          <PasswordChecklist value={password} />
        </View>
        <View>
          <Text className="text-sm font-semibold text-gray-700 dark:text-zinc-300 mb-2">Confirm Password</Text>
          <TextField icon={Lock} secure value={confirm} onChangeText={setConfirm} placeholder="Confirm new password" autoCapitalize="none" onSubmitEditing={submit} />
        </View>
        <Primary label="Reset Password" busyLabel="Resetting..." busy={isLoading} onPress={submit} />
      </View>
      <BackToLogin />
    </AuthLayout>
  );
}

/** Port of Vendor/pages/Verification: the email OTP after registering. */
export function VendorVerification() {
  const navigate = useNavigate();
  const location = useLocation();
  const email = location.state?.email || '';
  const referenceNumber = location.state?.referenceNumber || '';
  const [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const timer = useRef(null);

  useEffect(() => () => clearInterval(timer.current), []);

  const submit = async () => {
    if (otp.length !== OTP_LENGTH) return toast.error('Please enter the complete verification code');
    setBusy(true);
    try {
      await verifyVendorOTP(email, otp);
      toast.success('Email verified! Your account is pending admin approval.');
      navigate('/vendor/login', { reset: true });
    } catch { /* api.js shows the error */ } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || !email) return;
    try {
      await resendVendorOTP(email);
      toast.success('OTP resent! Please check your email.');
      setCooldown(30);
      clearInterval(timer.current);
      timer.current = setInterval(() => {
        setCooldown((s) => {
          if (s <= 1) { clearInterval(timer.current); return 0; }
          return s - 1;
        });
      }, 1000);
    } catch { /* api.js shows the error */ }
  };

  return (
    <AuthLayout>
      <Header icon={Mail} title="Verify Your Email">
        We've sent a verification code to{'\n'}<Text className="font-bold">{email}</Text>
        {referenceNumber ? <>{'\n\n'}Your application reference number is{'\n'}<Text className="font-bold">{referenceNumber}</Text></> : null}
      </Header>
      <View className="gap-4">
        <OtpInput value={otp} onChange={setOtp} length={OTP_LENGTH} />
        <Pressable onPress={resend} disabled={cooldown > 0} className="items-center" hitSlop={8}>
          <Text className={`text-sm font-semibold ${cooldown > 0 ? 'text-gray-400' : 'text-[#AE020B]'}`}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Didn't receive the code? Resend"}
          </Text>
        </Pressable>
        <Primary label="Verify Email" busyLabel="Verifying..." icon={Check} busy={busy} disabled={otp.length !== OTP_LENGTH} onPress={submit} />
      </View>
      <BackToLogin />
    </AuthLayout>
  );
}
