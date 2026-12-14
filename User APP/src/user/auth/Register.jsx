import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import { useForm } from 'react-hook-form';
import { Mail, Lock, User, Phone } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { FormInput } from '../../kit/form';
import { AuthLayout } from './AuthLayout';
import { useAuthStore } from '../../shared/store/authStore';
import { isValidEmail, isValidPhone } from '../../shared/utils/helpers';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { B2BRegistrationWizard } from './B2BRegistrationWizard';

/** Port of UserApp/pages/Register.jsx: customer sign-up, or the business wizard on /b2b/register. */
export function Register() {
  const navigate = useNavigate();
  const location = useLocation();
  const { register: registerUser, isLoading } = useAuthStore();
  const { setUserRole } = useBusinessBuyer();
  const isBusinessMode = location.pathname.startsWith('/b2b/');

  useEffect(() => {
    setUserRole(isBusinessMode ? 'business_buyer' : 'customer');
  }, [isBusinessMode, setUserRole]);

  const { control, handleSubmit, formState: { errors } } = useForm({
    defaultValues: { firstName: '', lastName: '', email: '', phone: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async (data) => {
    try {
      const fullName = `${data.firstName} ${data.lastName}`;
      await registerUser(fullName, data.email, data.password, data.phone);
      toast.success('Registration successful! A verification OTP has been sent to your email.');
      navigate('/verification', { state: { email: data.email } });
    } catch (error) {
      // Server and network errors are already shown by the API interceptor.
      if (!error.isAxiosError) toast.error(error.message || 'Registration failed. Please try again.');
    }
  };

  if (isBusinessMode) return <B2BRegistrationWizard />;

  return (
    <AuthLayout>
      <View className="items-center mb-4 pt-1">
        <Text className="text-xl font-bold text-gray-900 dark:text-zinc-50 mb-1">Get Started Now</Text>
        <Text className="text-xs text-gray-600 dark:text-zinc-400 text-center">Create an account to unlock full portal features</Text>
      </View>

      <View className="gap-3">
        <View className="flex-row gap-2.5">
          <FormInput
            className="flex-1"
            control={control}
            name="firstName"
            label="First Name"
            icon={User}
            placeholder="First name"
            autoComplete="given-name"
            error={errors.firstName}
            rules={{ required: 'First name is required', minLength: { value: 2, message: 'Must be at least 2 characters' } }}
          />
          <FormInput
            className="flex-1"
            control={control}
            name="lastName"
            label="Last Name"
            icon={User}
            placeholder="Last name"
            autoComplete="family-name"
            error={errors.lastName}
            rules={{ required: 'Last name is required', minLength: { value: 2, message: 'Must be at least 2 characters' } }}
          />
        </View>
        <FormInput
          control={control}
          name="email"
          label="Email"
          icon={Mail}
          placeholder="you@example.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          error={errors.email}
          rules={{ required: 'Email is required', validate: (v) => isValidEmail(v) || 'Please enter a valid email' }}
        />
        <FormInput
          control={control}
          name="phone"
          label="Phone Number"
          icon={Phone}
          placeholder="9876543210"
          keyboardType="phone-pad"
          autoComplete="tel"
          error={errors.phone}
          rules={{ required: 'Phone number is required', validate: (v) => isValidPhone(v) || 'Please enter a valid phone number' }}
        />
        <FormInput
          control={control}
          name="password"
          label="Password"
          icon={Lock}
          placeholder="Create a password"
          secure
          autoComplete="new-password"
          error={errors.password}
          rules={{ required: 'Password is required', minLength: { value: 6, message: 'Password must be at least 6 characters' } }}
        />
        <FormInput
          control={control}
          name="confirmPassword"
          label="Confirm Password"
          icon={Lock}
          placeholder="Type the password again"
          secure
          autoComplete="new-password"
          error={errors.confirmPassword}
          rules={{ required: 'Please confirm your password', validate: (v, form) => v === form.password || 'Passwords do not match' }}
        />
        <Pressable
          onPress={handleSubmit(onSubmit)}
          disabled={isLoading}
          className={`w-full bg-[#AE020B] active:bg-[#8d0208] py-3 rounded-xl items-center ${isLoading ? 'opacity-50' : ''}`}
        >
          <Text className="text-white font-bold text-xs uppercase tracking-wider">{isLoading ? 'Creating Account...' : 'Sign Up'}</Text>
        </Pressable>
      </View>

      <View className="mt-4 items-center">
        <Text className="text-xs text-gray-600 dark:text-zinc-400">
          Already have an account?{' '}
          <Text onPress={() => navigate('/login', { replace: true })} className="text-[#AE020B] dark:text-red-400 font-bold">Sign In</Text>
        </Text>
      </View>
      <Text className="mt-3.5 text-center text-[11px] text-gray-500 dark:text-zinc-500 leading-relaxed px-2">
        By creating an account, you agree to our{' '}
        <Text onPress={() => navigate('/terms-and-conditions')} className="text-[#7B0A0A] dark:text-red-400 font-bold underline">Terms & Conditions</Text>
        {' '}and{' '}
        <Text onPress={() => navigate('/privacy-policy')} className="text-[#7B0A0A] dark:text-red-400 font-bold underline">Privacy Policy</Text>.
      </Text>
    </AuthLayout>
  );
}

export default Register;
