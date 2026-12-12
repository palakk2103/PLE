import { View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Text } from '../../../kit/Text';
import { OFFER_TYPES } from '../constants/offerTypes';

/** Port of offers/components/OfferBadge.jsx: the corner ribbon on a product image. */
export const OfferBadge = ({ offer }) => {
  if (!offer) return null;
  let text;
  let colors = ['#DC2626', '#AE020B'];
  switch (offer.offerType) {
    case OFFER_TYPES.BANK_OFFER: text = `🏦 ${offer.discountValue ? `${offer.discountValue}% OFF` : 'Bank Offer'}`; colors = ['#7B0A0A', '#7B0A0A']; break;
    case OFFER_TYPES.CASHBACK_OFFER: text = '🎁 Cashback'; colors = ['#EF4444', '#EF4444']; break;
    case OFFER_TYPES.FREE_SHIPPING: text = '🚚 Free Shipping'; colors = ['#DC2626', '#DC2626']; break;
    case OFFER_TYPES.COUPON_OFFER: text = `🏷️ ${offer.couponCode}`; colors = ['#AE020B', '#AE020B']; break;
    case OFFER_TYPES.FESTIVAL_OFFER: text = `🎉 ${offer.discountValue}% OFF`; break;
    default: text = offer.discountValue ? `${offer.discountValue}% OFF` : 'Special Offer';
  }
  return (
    <View className="absolute top-0 left-0 z-10" style={{ borderBottomRightRadius: 8, overflow: 'hidden' }}>
      <LinearGradient colors={colors} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ paddingHorizontal: 10, paddingVertical: 4 }}>
        <Text className="text-[9px] font-black text-white">{text}</Text>
      </LinearGradient>
    </View>
  );
};

export default OfferBadge;
