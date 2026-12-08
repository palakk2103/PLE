import { useEffect } from 'react';
import { Image, Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { CheckCircle, ArrowLeft } from 'lucide-react-native';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useB2bStore } from '../../shared/store/b2bStore';
import { useThemeStore } from '../../shared/store/themeStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';

const pleLogo = require('../../assets/web/PLEwhite.png');
const MASCOT = { retail: require('../../assets/splash/mascot-helpful-clear.png'), business: require('../../assets/splash/mascot-confident-clear.png') };

/**
 * Port of UserApp/pages/PortalWelcome.jsx: the Retail (/retail) or Business
 * (/business) welcome, with sign in, create account and, for retail, skip.
 */
export function PortalWelcome() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const isB2B = pathname.includes('business');
  const setUserRole = useB2bStore((state) => state.setUserRole);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isB2BAuthenticated = useB2BAdminStore((state) => state.isAuthenticated);
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  const b2bToken = localStorage.getItem('b2bAdminToken') || sessionStorage.getItem('b2bAdminToken');

  useEffect(() => {
    if ((isAuthenticated && token) || (isB2BAuthenticated && b2bToken)) {
      navigate('/home', { reset: true });
    }
  }, [isAuthenticated, isB2BAuthenticated, token, b2bToken, navigate]);

  const { theme } = useThemeStore();
  const dark = theme === 'dark';

  const handleSignIn = () => {
    setUserRole(isB2B ? 'business_buyer' : 'customer');
    navigate(isB2B ? '/b2b/login' : '/login');
  };
  const handleSignUp = () => {
    setUserRole(isB2B ? 'business_buyer' : 'customer');
    navigate(isB2B ? '/b2b/register' : '/register');
  };
  const handleSkip = () => {
    setUserRole(isB2B ? 'business_buyer' : 'customer');
    navigate('/home', { reset: true });
  };

  const benefits = isB2B
    ? ['Request bulk quotes (RFQ) & Source Now', 'Download 100% GST-compliant invoices', 'Access volume-based discount tiers']
    : ['View your wish list', 'Find & reorder past purchases', 'Track your active deliveries'];

  return (
    <Screen className="bg-transparent">
      <LinearGradient
        colors={dark ? ['#09090b', '#18181b', '#09090b'] : ['#F3F4F6', '#FFFFFF', '#F3F4F6']}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View className="flex-1 items-center justify-center p-4">
        <Pressable
          onPress={() => navigate(-1)}
          accessibilityLabel="Back to selection"
          className={`absolute top-4 left-4 py-2 px-3 rounded-full border flex-row items-center gap-1.5 ${dark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'}`}
        >
          <ArrowLeft size={15} color={dark ? '#D4D4D8' : '#374151'} />
          <Text className={`font-bold text-xs ${dark ? 'text-zinc-300' : 'text-gray-700'}`}>Back</Text>
        </Pressable>

        {/* The web centres a lone card, which leaves an empty band above it on tall phones;
            the PLE mascot fills it and stands on the card's top edge. */}
        <Image source={isB2B ? MASCOT.business : MASCOT.retail} style={{ width: 150, height: 150, marginBottom: -18, zIndex: 1 }} resizeMode="contain" accessibilityIgnoresInvertColors />
        <View className={`w-full max-w-sm p-5 pt-7 rounded-2xl border items-center ${dark ? 'bg-zinc-900/60 border-zinc-800/80' : 'bg-white/80 border-gray-200/80'}`}
          style={{ elevation: 6, shadowColor: '#9CA3AF', shadowOpacity: 0.25, shadowRadius: 20, shadowOffset: { width: 0, height: 8 } }}
        >
          <View className={`w-16 h-16 mb-3.5 rounded-full p-1 items-center justify-center border ${dark ? 'bg-zinc-800 border-zinc-700' : 'bg-white border-gray-100'}`}>
            <Image source={pleLogo} className="w-14 h-14 rounded-full" resizeMode="cover" />
          </View>

          <Text className={`text-xl font-extrabold mb-1 text-center ${dark ? 'text-white' : 'text-gray-900'}`}>
            {isB2B ? 'Welcome to Business Portal' : 'Welcome to Retail Store'}
          </Text>
          <Text className={`text-xs mb-4 font-medium text-center ${dark ? 'text-zinc-400' : 'text-gray-500'}`}>
            {isB2B ? 'Sign in to access your business benefits' : 'Sign in to your account'}
          </Text>

          <View className="w-full gap-2 mb-5 pl-1">
            {benefits.map((b) => (
              <View key={b} className="flex-row items-center gap-2.5">
                <CheckCircle size={16} color="#AE020B" />
                <Text className={`text-xs font-semibold ${dark ? 'text-zinc-300' : 'text-gray-600'}`}>{b}</Text>
              </View>
            ))}
          </View>

          <View className="w-full gap-2.5">
            <Pressable onPress={handleSignIn} className="w-full rounded-xl overflow-hidden border border-[#B51218] active:opacity-90">
              <LinearGradient colors={['#E22A31', '#D71920']} className="py-2.5 px-4 items-center">
                <Text className="text-white font-bold text-xs tracking-wide">
                  {isB2B ? 'Already a business buyer? Sign in' : 'Already a customer? Sign in'}
                </Text>
              </LinearGradient>
            </Pressable>
            <Pressable onPress={handleSignUp} className="w-full rounded-xl overflow-hidden border border-[#adb1b8] active:opacity-90">
              <LinearGradient colors={['#f7f8fa', '#e7e9ec']} className="py-2.5 px-4 items-center">
                <Text className="text-zinc-900 font-bold text-xs tracking-wide">
                  {isB2B ? 'New to PLE Business? Create an account' : 'New to PLE? Create an account'}
                </Text>
              </LinearGradient>
            </Pressable>
            {!isB2B ? (
              <Pressable onPress={handleSkip} className="w-full py-1.5 px-4 items-center">
                <Text className={`font-bold text-xs tracking-wide ${dark ? 'text-zinc-400' : 'text-zinc-500'}`}>Skip sign in</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
    </Screen>
  );
}

export default PortalWelcome;
