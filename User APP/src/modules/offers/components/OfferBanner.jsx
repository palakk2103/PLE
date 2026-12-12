import { Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowRight, Tag } from 'lucide-react-native';
import { Text } from '../../../kit/Text';
import { Img } from '../../../kit/web';

/** Port of modules/offers/components/OfferBanner.jsx */
export function OfferBanner({ offer, onClick }) {
  if (!offer) return null;
  return (
    <Pressable onPress={onClick} className="rounded-2xl overflow-hidden bg-[#120D0B] border border-white/5" style={{ aspectRatio: 16 / 6 }}>
      {offer.bannerImage ? <Img src={offer.bannerImage} className="w-full h-full" style={{ opacity: 0.6 }} /> : <LinearGradient colors={['#1A1310', '#2A1F1A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />}
      <LinearGradient colors={['rgba(0,0,0,0.8)', 'rgba(0,0,0,0.4)', 'transparent']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingHorizontal: 24 }}>
        <View className="flex-row items-center gap-1 mb-1.5"><Tag size={10} color="#FACC15" /><Text className="text-[10px] uppercase tracking-wider font-extrabold text-yellow-400">{offer.offerType}</Text></View>
        <Text className="text-lg font-black text-white leading-tight" numberOfLines={2}>{offer.title}</Text>
        {offer.subtitle ? <Text className="text-xs text-white/80 font-medium mt-1" numberOfLines={1}>{offer.subtitle}</Text> : null}
        {offer.couponCode ? (
          <View className="mt-3 flex-row items-center gap-2">
            <View className="bg-white/20 border border-white/30 px-2 py-0.5 rounded"><Text className="text-[9px] font-mono font-bold text-white">USE CODE: {offer.couponCode}</Text></View>
            <View className="flex-row items-center gap-1"><Text className="text-[9px] font-bold text-yellow-400">Apply Now</Text><ArrowRight size={10} color="#FACC15" /></View>
          </View>
        ) : null}
      </LinearGradient>
    </Pressable>
  );
}

export default OfferBanner;
