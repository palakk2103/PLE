import { useRef, useState } from 'react';
import { FlatList, Image, Pressable, useWindowDimensions, View } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';

/**
 * The first-launch slides the old Play app showed before the vendor login,
 * with vendor-specific text (the old app still carried its template's copy).
 * Shown once: finishing or skipping sets ONBOARDED_KEY.
 */
export const ONBOARDED_KEY = 'vendor-onboarding-done';

const SLIDES = [
  {
    image: require('../../assets/splash/mascot-happy-clear.png'),
    title: 'Sell on PLE',
    body: 'Reach shoppers and business buyers across India from one seller account.',
  },
  {
    image: require('../../assets/splash/mascot-helpful-clear.png'),
    title: 'Orders the moment they land',
    body: 'Get a loud alert for every new order, accept it, ship it and track it from your phone.',
  },
  {
    image: require('../../assets/splash/mascot-confident-clear.png'),
    title: 'Your store in your pocket',
    body: 'Products, stock, RFQs, earnings and payouts, all in the PLE Vendor app.',
  },
];

export function VendorOnboarding() {
  const navigate = useNavigate();
  const { width } = useWindowDimensions();
  const list = useRef(null);
  const [index, setIndex] = useState(0);
  const last = index === SLIDES.length - 1;

  const finish = () => {
    localStorage.setItem(ONBOARDED_KEY, '1');
    navigate('/vendor/login', { reset: true });
  };

  const next = () => {
    if (last) return finish();
    list.current?.scrollToIndex({ index: index + 1, animated: true });
  };

  return (
    <Screen className="bg-white dark:bg-black">
      <View className="flex-row justify-end px-5 pt-3 h-12">
        {last ? null : (
          <Pressable onPress={finish} hitSlop={10} accessibilityRole="button">
            <Text className="text-[14px] font-bold text-gray-500">Skip</Text>
          </Pressable>
        )}
      </View>

      <FlatList
        ref={list}
        data={SLIDES}
        horizontal
        pagingEnabled
        bounces={false}
        showsHorizontalScrollIndicator={false}
        keyExtractor={(s) => s.title}
        onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / width))}
        getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
        renderItem={({ item }) => (
          <View style={{ width }} className="flex-1 items-center justify-center px-8">
            <Image source={item.image} style={{ width: 220, height: 220 }} resizeMode="contain" />
            <Text className="text-[26px] font-extrabold text-gray-900 dark:text-white text-center mt-8">{item.title}</Text>
            <Text className="text-[15px] leading-6 text-gray-500 dark:text-gray-400 text-center mt-3">{item.body}</Text>
          </View>
        )}
      />

      <View className="px-6 pb-8 gap-6">
        <View className="flex-row justify-center gap-2">
          {SLIDES.map((s, i) => (
            <View key={s.title} className={`h-2 rounded-full ${i === index ? 'w-6 bg-[#AE020B]' : 'w-2 bg-gray-300'}`} />
          ))}
        </View>
        <Pressable onPress={next} className="h-14 rounded-2xl bg-[#AE020B] flex-row items-center justify-center gap-2" accessibilityRole="button">
          <Text className="text-white text-[16px] font-bold">{last ? 'Get started' : 'Next'}</Text>
          <ArrowRight size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </Screen>
  );
}

export default VendorOnboarding;
