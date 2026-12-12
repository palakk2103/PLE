import { Modal, Pressable, ScrollView, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { X, Calendar, User, Info, Tag } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../../kit/Text';
import { Img } from '../../../kit/web';

/** Port of modules/offers/components/OfferModal.jsx */
export function OfferModal({ isOpen, onClose, offer }) {
  if (!isOpen || !offer) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable onPress={onClose} className="flex-1 bg-black/60 items-center justify-center p-4">
        <Pressable onPress={() => {}} className="bg-white dark:bg-[#1A1310] w-full rounded-3xl overflow-hidden border border-gray-100">
          <View className="h-40 bg-[#120D0B]">
            {offer.bannerImage ? <Img src={offer.bannerImage} className="w-full h-full" style={{ opacity: 0.75 }} /> : <View className="flex-1 items-center justify-center"><Text className="text-4xl">🏷️</Text></View>}
            <Pressable onPress={onClose} className="absolute top-4 right-4 p-2 bg-black/40 rounded-full" accessibilityLabel="Close"><X size={18} color="#FFFFFF" /></Pressable>
            <View className="absolute bottom-4 left-6 right-6">
              <View className="self-start bg-[#C07A3D] px-2.5 py-1 rounded-full"><Text className="text-[10px] font-black uppercase tracking-wider text-white">{offer.offerType}</Text></View>
              <Text className="text-lg font-black text-white mt-2 leading-tight">{offer.title}</Text>
            </View>
          </View>
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 24, gap: 16 }}>
            <View>
              <Text className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Description</Text>
              <Text className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{offer.description}</Text>
            </View>
            <View className="flex-row gap-4 pt-2">
              {[[Calendar, 'Validity', `${offer.startDate} to ${offer.endDate}`], [User, 'Created By', `${offer.createdBy} (${offer.creatorType})`]].map(([Icon, k, v]) => (
                <View key={k} className="flex-1 flex-row items-center gap-2.5">
                  <View className="p-2 bg-gray-50 rounded-xl"><Icon size={14} color="#C07A3D" /></View>
                  <View className="flex-1"><Text className="text-[10px] text-gray-400 font-bold uppercase tracking-wider">{k}</Text><Text className="text-xs text-gray-700 dark:text-gray-200 font-medium" numberOfLines={2}>{v}</Text></View>
                </View>
              ))}
            </View>
            {offer.couponCode ? (
              <View className="bg-[#C07A3D]/5 border border-[#C07A3D]/20 p-4 rounded-2xl flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Tag size={16} color="#C07A3D" />
                  <View>
                    <Text className="text-[10px] text-[#C07A3D] font-black uppercase tracking-wider">Use Coupon Code</Text>
                    <Text className="text-sm font-mono font-bold text-gray-800 dark:text-white" selectable>{offer.couponCode}</Text>
                  </View>
                </View>
                <Pressable onPress={() => { Clipboard.setString(offer.couponCode); toast.success('Coupon code copied!'); }} className="bg-[#C07A3D] py-2 px-4 rounded-xl"><Text className="text-white font-bold text-xs">Copy</Text></Pressable>
              </View>
            ) : null}
            <View className="pt-2 border-t border-gray-100">
              <View className="flex-row items-center gap-1.5 mb-1"><Info size={14} color="#9CA3AF" /><Text className="text-xs font-bold text-gray-400 uppercase tracking-wider">Terms & Conditions</Text></View>
              <Text className="text-xs text-gray-500 leading-relaxed">{offer.termsAndConditions || 'Standard eCommerce promo terms apply. This offer is non-transferable.'}</Text>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export default OfferModal;
