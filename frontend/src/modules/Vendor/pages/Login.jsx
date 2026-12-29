import { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { FiMail, FiLock, FiEye, FiEyeOff, FiArrowLeft } from 'react-icons/fi';
import { motion } from 'framer-motion';
import { useVendorAuthStore } from "../store/vendorAuthStore";
import toast from 'react-hot-toast';
import TwoFactorVerify from '../../../shared/components/TwoFactorVerify';

const VendorLogin = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isAuthenticated, isLoading } = useVendorAuthStore();
  const [twoFactorData, setTwoFactorData] = useState(null);

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);

  // Redirect if already authenticated
  useEffect(() => {
    if (isAuthenticated) {
      const from = location.state?.from?.pathname || '/vendor/dashboard';
      navigate(from, { replace: true });
    }
  }, [isAuthenticated, navigate, location]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!formData.email || !formData.password) {
      toast.error('Please fill in all fields');
      return;
    }

    try {
      const result = await login(formData.email, formData.password, rememberMe);
      if (result?.twoFactorRequired) {
        setTwoFactorData({
          tempToken: result.tempToken,
          email: result.email,
          apiVerifyEndpoint: '/vendor/auth/2fa/verify-login'
        });
        return;
      }
      toast.success('Login successful!');
      const from = location.state?.from?.pathname || '/vendor/dashboard';
      navigate(from, { replace: true });
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Invalid credentials');
    }
  };

  if (twoFactorData) {
    const handleSuccess = () => {
      toast.success('Login successful!');
      const from = location.state?.from?.pathname || '/vendor/dashboard';
      navigate(from, { replace: true });
    };

    return (
      <div className="min-h-screen bg-gradient-to-br from-primary-900 via-primary-800 to-primary-900 flex items-center justify-center p-4">
        <TwoFactorVerify
          tempToken={twoFactorData.tempToken}
          email={twoFactorData.email}
          apiVerifyEndpoint={twoFactorData.apiVerifyEndpoint}
          onSuccess={handleSuccess}
          onCancel={() => setTwoFactorData(null)}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white flex items-center justify-center p-3 sm:p-6">
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="w-full max-w-4xl bg-white border border-gray-200 rounded-2xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col md:flex-row"
      >
        {/* Left PLE Seller Branding Panel (Matches PLE Vendor Registration Form) */}
        <div className="md:w-5/12 bg-gradient-to-b from-[#D49253] via-[#C07A3D] to-[#A4612B] text-white p-6 sm:p-8 flex flex-col justify-between">
          <div>
            <button
              type="button"
              onClick={() => navigate(-1)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-full transition-colors mb-4 md:mb-8"
              title="Go Back"
            >
              <FiArrowLeft /> Back
            </button>
            <div className="flex items-center gap-3 md:block">
              <span className="inline-block text-[10px] md:text-[11px] font-bold uppercase tracking-wider bg-white/20 text-white px-2.5 md:px-3 py-1 rounded-full md:mb-4 shrink-0">
                PLE Seller Central
              </span>
              <h2 className="text-xl sm:text-3xl font-extrabold leading-tight md:mb-3">
                PLE Vendor Portal
              </h2>
            </div>
            <p className="hidden md:block text-xs sm:text-sm text-white/80 leading-relaxed">
              Sign in to manage your storefront, inventory, orders, settlements, and KYC documents on PLE eStore.
            </p>
          </div>
          <div className="hidden md:block pt-6 border-t border-white/15 text-xs text-white/75">
            Peoples League of Electronics Private Limited
          </div>
        </div>

        {/* Right Login Form */}
        <div className="flex-1 p-6 sm:p-8 md:p-10">
          <div className="mb-6">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-gray-900 mb-1">Vendor Login</h1>
            <p className="text-xs sm:text-sm text-gray-500">Enter your credentials to access your vendor dashboard</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Email Field */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Email or Username
              </label>
              <div className="relative">
                <FiMail className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  type="text"
                  name="email"
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="vendor@example.com or username"
                  className="w-full pl-12 pr-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-[#C07A3D] text-gray-800 placeholder:text-gray-400"
                  required
                />
              </div>
            </div>

            {/* Password Field */}
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Password
              </label>
              <div className="relative">
                <FiLock className="absolute left-4 top-1/2 transform -translate-y-1/2 text-gray-400" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Enter your password"
                  className="w-full pl-12 pr-12 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-[#C07A3D] text-gray-800 placeholder:text-gray-400"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  {showPassword ? <FiEyeOff /> : <FiEye />}
                </button>
              </div>
            </div>

            {/* Remember Me & Forgot Password */}
            <div className="flex items-center justify-between">
              <label className="flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 accent-[#C07A3D] rounded"
                />
                <span className="ml-2 text-sm text-gray-700">Remember me</span>
              </label>
              <Link
                to="/vendor/forgot-password"
                className="text-sm text-[#C07A3D] hover:underline font-medium"
              >
                Forgot password?
              </Link>
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isLoading}
              className="w-full bg-[#C07A3D] hover:bg-[#A6652E] text-white py-3 rounded-xl font-semibold shadow-sm transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isLoading ? 'Logging in...' : 'Login'}
            </button>

            {/* Register Link */}
            <div className="text-center pt-3 border-t border-gray-100">
              <p className="text-sm text-gray-600">
                Don&apos;t have an account?{' '}
                <Link
                  to="/vendor/register"
                  className="text-[#C07A3D] hover:underline font-semibold"
                >
                  Register as Vendor
                </Link>
              </p>
              <p className="text-sm text-gray-600 mt-2">
                Already applied?{' '}
                <Link
                  to="/vendor/application-status"
                  className="text-[#C07A3D] hover:underline font-semibold"
                >
                  Check application status
                </Link>
              </p>
            </div>
          </form>
        </div>
      </motion.div>
    </div>
  );
};

export default VendorLogin;

