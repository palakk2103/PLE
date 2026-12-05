import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { User, Globe, CheckCircle, Sun, Moon, ShoppingBag, Briefcase, ArrowRight } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Checkbox } from '../../kit/web';
import { useB2bStore } from '../../shared/store/b2bStore';
import { useThemeStore } from '../../shared/store/themeStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';

const pleLogo = require('../../assets/web/PLEwhite.png');
const mascot = require('../../assets/splash/mascot-happy-clear.png');
const RED = '#AE020B';

/**
 * Port of UserApp/pages/PortalSelection.jsx (its mobile layout): choose the
 * Retail store or Enterprise B2B, after agreeing to that portal's policies.
 * The splash the web shows here first is the app's launch splash (App.jsx).
 */
function Chip({ icon: Icon, label, dark }) {
  return (
    <View className={`flex-row items-center gap-1 px-2.5 py-1 rounded-lg ${dark ? 'bg-zinc-800' : 'bg-zinc-100'}`}>
      <Icon size={11} color={RED} />
      <Text className={`text-[10px] font-semibold ${dark ? 'text-zinc-300' : 'text-zinc-700'}`}>{label}</Text>
    </View>
  );
}

function PolicyLink({ label, onPress }) {
  return (
    <Text onPress={onPress} className="text-[10px] font-bold text-[#AE020B]" suppressHighlighting={false}>
      {label}
    </Text>
  );
}

function PortalCard({
  dark, icon: Icon, title, badge, description, chips, agreed, setAgreed, links, cta, onEnter,
}) {
  return (
    <View className={`rounded-2xl p-4 border ${dark ? 'bg-zinc-900/60 border-zinc-800' : 'bg-white border-gray-200'}`}>
      <View className="flex-row items-center justify-between mb-1.5">
        <View className="flex-row items-center gap-2">
          <View className={`w-7 h-7 rounded-lg items-center justify-center ${dark ? 'bg-red-950/50' : 'bg-red-50'}`}>
            <Icon size={14} color={dark ? '#F87171' : '#DC2626'} />
          </View>
          <Text className={`font-black text-base ${dark ? 'text-zinc-50' : 'text-zinc-900'}`}>{title}</Text>
        </View>
        <View className="px-2 py-0.5 rounded-full bg-red-500/10 border border-red-500/20">
          <Text className={`text-[9px] font-bold uppercase tracking-wider ${dark ? 'text-red-400' : 'text-red-600'}`}>{badge}</Text>
        </View>
      </View>

      <Text className={`text-xs leading-relaxed mb-2.5 ${dark ? 'text-zinc-400' : 'text-zinc-600'}`}>{description}</Text>

      <View className="flex-row flex-wrap gap-1.5 mb-3">
        {chips.map((c) => <Chip key={c.label} icon={c.icon} label={c.label} dark={dark} />)}
      </View>

      <View className={`flex-row items-start gap-2 pt-2 pb-2.5 border-t ${dark ? 'border-zinc-800/70' : 'border-gray-100'}`}>
        <Checkbox checked={agreed} onChange={setAgreed} size={15} className="mt-0.5" accessibilityLabel={`I agree to the ${title} terms and policies`} />
        <Text onPress={() => setAgreed(!agreed)} className={`flex-1 text-[10px] leading-4 ${dark ? 'text-zinc-400' : 'text-zinc-600'}`}>
          I agree to{' '}
          {links.map((l, i) => (
            <Text key={l.label}>
              <PolicyLink label={l.label} onPress={l.onPress} />
              {i < links.length - 1 ? ', ' : ''}
            </Text>
          ))}
        </Text>
      </View>

      <Pressable
        onPress={onEnter}
        accessibilityRole="button"
        accessibilityState={{ disabled: !agreed }}
        className="w-full bg-[#AE020B] active:bg-[#8d0208] py-2.5 rounded-xl flex-row items-center justify-center gap-1.5"
      >
        <Text className="text-white font-bold tracking-wider text-xs uppercase">{cta}</Text>
        <ArrowRight size={13} color="#FFFFFF" />
      </Pressable>
    </View>
  );
}

export function PortalSelection() {
  const navigate = useNavigate();
  const setUserRole = useB2bStore((state) => state.setUserRole);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isB2BAuthenticated = useB2BAdminStore((state) => state.isAuthenticated);
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  const b2bToken = localStorage.getItem('b2bAdminToken') || sessionStorage.getItem('b2bAdminToken');

  // Already signed in: skip the choice and go home.
  useEffect(() => {
    if ((isAuthenticated && token) || (isB2BAuthenticated && b2bToken)) {
      navigate('/home', { reset: true });
    }
  }, [isAuthenticated, isB2BAuthenticated, token, b2bToken, navigate]);

  const { theme, setTheme } = useThemeStore();
  const dark = theme === 'dark';
  const [retailAgreed, setRetailAgreed] = useState(false);
  const [enterpriseAgreed, setEnterpriseAgreed] = useState(false);

  const handleSelectB2C = () => {
    if (!retailAgreed) {
      toast.error('Please agree to the Terms & Conditions and Policies to proceed.');
      return;
    }
    setUserRole('customer');
    navigate('/portal/retail');
  };

  const handleSelectB2B = () => {
    if (!enterpriseAgreed) {
      toast.error('Please agree to the Business Terms and Policies to proceed.');
      return;
    }
    setUserRole('business_buyer');
    navigate('/portal/business');
  };

  return (
    <Screen className={dark ? 'bg-zinc-950' : 'bg-gray-50'}>
      <ScrollView contentContainerClassName="flex-grow px-4 py-5">
        {/* Top bar */}
        <View className={`flex-row items-center justify-between pb-3 mb-4 border-b ${dark ? 'border-zinc-800' : 'border-gray-200/70'}`}>
          <View className="flex-row items-center gap-2.5">
            <View className={`w-9 h-9 rounded-full p-0.5 border items-center justify-center ${dark ? 'bg-zinc-900 border-zinc-700' : 'bg-white border-red-200'}`}>
              <Image source={pleLogo} className="w-full h-full rounded-full" resizeMode="cover" />
            </View>
            <View>
              <Text className={`text-base font-black ${dark ? 'text-zinc-50' : 'text-zinc-900'}`}>
                PLE <Text className="text-[#AE020B] font-black">PORTAL</Text>
              </Text>
              <Text className={`text-[10px] uppercase font-semibold tracking-wider ${dark ? 'text-zinc-400' : 'text-zinc-500'}`}>
                Choose Your Portal
              </Text>
            </View>
          </View>
          <Pressable
            onPress={() => setTheme(dark ? 'light' : 'dark')}
            accessibilityLabel="Toggle Theme"
            className={`p-2 rounded-xl border ${dark ? 'bg-zinc-900 border-zinc-800' : 'bg-white border-gray-200'}`}
          >
            {dark ? <Sun size={17} color="#FACC15" /> : <Moon size={17} color="#374151" />}
          </Pressable>
        </View>

        {/* Hero: the web centres the cards (my-auto), which leaves an empty band on tall
            phones; the app fills it with the PLE mascot and a short welcome. */}
        <View className="flex-1 justify-center gap-4">
        <View className="items-center">
          <Image source={mascot} style={{ width: 132, height: 132 }} resizeMode="contain" accessibilityIgnoresInvertColors />
          <Text className={`text-xl font-black mt-1 ${dark ? 'text-zinc-50' : 'text-zinc-900'}`}>
            Welcome to <Text className="text-xl font-black text-[#AE020B]">PLE</Text>
          </Text>
          <Text className={`text-xs text-center mt-1 px-6 ${dark ? 'text-zinc-400' : 'text-zinc-500'}`}>
            Peoples League of Electronics. Choose how you would like to shop today.
          </Text>
        </View>
        <View className="gap-3.5">
          <PortalCard
            dark={dark}
            icon={ShoppingBag}
            title="Retail Store"
            badge="B2C Shopping"
            description="Discover, compare & purchase consumer electronics with verified warranty."
            chips={[{ icon: User, label: 'Multi-Category Tech' }, { icon: Globe, label: 'Special Sourcing' }]}
            agreed={retailAgreed}
            setAgreed={setRetailAgreed}
            links={[
              { label: 'Terms', onPress: () => navigate('/portal/policies/b2c?policy=terms') },
              { label: 'Privacy', onPress: () => navigate('/portal/policies/b2c?policy=privacy') },
              { label: 'User Agreement', onPress: () => navigate('/portal/policies/b2c?policy=user-agreement') },
              { label: 'etc. (View All)', onPress: () => navigate('/portal/policies/b2c') },
            ]}
            cta="Enter Retail Store"
            onEnter={handleSelectB2C}
          />
          <PortalCard
            dark={dark}
            icon={Briefcase}
            title="Enterprise B2B"
            badge="B2B & RFQ"
            description="Bulk sourcing, customized RFQ pricing & GST-compliant enterprise logistics."
            chips={[
              { icon: CheckCircle, label: 'GST Validation' },
              { icon: CheckCircle, label: 'RFQ System' },
              { icon: CheckCircle, label: 'Bulk Pricing' },
            ]}
            agreed={enterpriseAgreed}
            setAgreed={setEnterpriseAgreed}
            links={[
              { label: 'Business Terms', onPress: () => navigate('/portal/policies/b2b?policy=business-terms') },
              { label: 'Privacy', onPress: () => navigate('/portal/policies/b2b?policy=privacy') },
              { label: 'Onboarding', onPress: () => navigate('/portal/policies/b2b?policy=business-onboarding') },
              { label: 'etc. (View All)', onPress: () => navigate('/portal/policies/b2b') },
            ]}
            cta="Business Onboarding"
            onEnter={handleSelectB2B}
          />
        </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default PortalSelection;
