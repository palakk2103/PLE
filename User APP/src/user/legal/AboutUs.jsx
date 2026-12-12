import { Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowLeft, Heart, Award, Target, Users } from 'lucide-react-native';
import { useColorScheme } from 'nativewind';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';

const VALUES = [
  { icon: Heart, title: 'Customer First', description: 'Everything we do is designed to create a seamless, satisfying shopping experience for our customers.' },
  { icon: Award, title: 'Premium Quality', description: 'We partner exclusively with verified suppliers and top brands to ensure only authentic products reach you.' },
  { icon: Target, title: 'Innovation', description: 'We constantly evolve our technology platform to offer state-of-the-art features and personalization.' },
  { icon: Users, title: 'Community & Trust', description: 'We build secure relationships with our sellers, buyers, and delivery team to foster community trust.' },
];

/** Port of UserApp/pages/AboutUs.jsx. */
export function AboutUs() {
  const navigate = useNavigate();
  const { colorScheme } = useColorScheme();
  const dark = colorScheme === 'dark';
  const accent = dark ? '#F87171' : '#7B0A0A';
  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 20, paddingBottom: 40 }}>
        <View className="flex-row items-center gap-3 mb-8">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800">
            <ArrowLeft size={20} color={dark ? '#D1D5DB' : '#374151'} />
          </Pressable>
          <View>
            <View className="flex-row items-center gap-2">
              <Users size={18} color={accent} />
              <Text className="text-xl font-extrabold text-gray-800 dark:text-gray-100">About Us</Text>
            </View>
            <Text className="text-xs text-gray-500 font-medium">Discover who we are and what we stand for</Text>
          </View>
        </View>

        <LinearGradient
          colors={dark ? ['#171717', '#000000'] : ['#FEF2F2', '#FFFFFF']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={{ borderRadius: 24, padding: 32, marginBottom: 48, borderWidth: dark ? 0 : 1, borderColor: 'rgba(254,226,226,0.6)' }}
        >
          <Text className="text-xs font-semibold uppercase tracking-wider" style={{ color: accent }}>Our Mission</Text>
          <Text className="text-2xl font-extrabold mt-2 mb-4 leading-tight" style={{ color: dark ? '#FFFFFF' : '#7B0A0A' }}>
            Redefining the Future of Smart Commerce.
          </Text>
          <Text className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">
            At PLE, we connect global and local brands directly with consumers, providing an elegant and high-speed shopping experience built on trust, transparency, and top-tier customer service.
          </Text>
        </LinearGradient>

        <View className="gap-8 mb-12">
          <View className="gap-4">
            <Text className="text-lg font-bold text-gray-800 dark:text-gray-200">Our Story</Text>
            <Text className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              Founded with the vision to bridge the gap between premium lifestyle products and accessibility, PLE started as a boutique hub. Today, we have expanded to serve millions of customers, delivering authentic fashion, electronics, daily essentials, and unique refurbished collections.
            </Text>
            <Text className="text-sm text-gray-600 dark:text-gray-400 leading-relaxed">
              We believe in sustainability and value. Through our refurbished and marketplace initiatives, we give high-quality items a second life, promoting a greener circular economy.
            </Text>
          </View>
          <View className="bg-red-50/25 dark:bg-neutral-900 border border-red-100/50 dark:border-neutral-800 rounded-2xl p-6">
            {[['5M+', 'Happy Customers Globally'], ['99.8%', 'Verified Safe Deliveries'], ['200+', 'Premium Curated Partners']].map(([n, l], i) => (
              <View key={n} className={i < 2 ? 'mb-4' : ''}>
                <Text className="text-3xl font-extrabold mb-1" style={{ color: accent }}>{n}</Text>
                <Text className="text-sm font-semibold text-gray-800 dark:text-gray-200">{l}</Text>
              </View>
            ))}
          </View>
        </View>

        <View className="gap-6">
          <Text className="text-lg font-bold text-gray-800 dark:text-gray-200 text-center mb-2">Our Core Values</Text>
          {VALUES.map((v) => {
            const Icon = v.icon;
            return (
              <View key={v.title} className="bg-white dark:bg-neutral-950 border border-red-50 dark:border-neutral-900 rounded-2xl p-6 flex-row gap-4">
                <View className="p-3 bg-red-50 dark:bg-neutral-900 rounded-xl self-start">
                  <Icon size={22} color={accent} />
                </View>
                <View className="flex-1">
                  <Text className="text-base font-bold text-gray-800 dark:text-gray-200 mb-1">{v.title}</Text>
                  <Text className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed">{v.description}</Text>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}

export default AboutUs;
