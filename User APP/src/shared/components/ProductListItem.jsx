import { Pressable, View } from 'react-native';
import { Heart, ShoppingBag, Star, Trash2 } from 'lucide-react-native';
import LinearGradient from 'react-native-linear-gradient';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { useCartStore } from '../store/useStore';
import { useWishlistStore } from '../store/wishlistStore';
import { formatPrice } from '../utils/helpers';
import { getVariantSignature } from '../utils/variant';

/** Port of UserApp/components/Mobile/ProductListItem.jsx: a product row for list view. */
export default function ProductListItem({ product }) {
  const navigate = useNavigate();
  const addItem = useCartStore((s) => s.addItem);
  const removeItem = useCartStore((s) => s.removeItem);
  const inCart = useCartStore((s) => s.items.some((i) => String(i.id) === String(product.id) && !getVariantSignature(i?.variant || {})));
  const addFav = useWishlistStore((s) => s.addItem);
  const removeFav = useWishlistStore((s) => s.removeItem);
  const isFav = useWishlistStore((s) => s.items.some((i) => String(i.id) === String(product.id)));
  const link = `/product/${product.id}`;
  const discounted = Number(product.originalPrice) > Number(product.price);

  const add = () => {
    const v = product?.variants || {};
    if ((v.attributes || []).some((a) => a?.values?.length) || v.sizes?.length || v.colors?.length) {
      toast.error('Please select variant on product page');
      navigate(link, { state: { product } });
      return;
    }
    const gst = product.gstRate !== undefined ? Number(product.gstRate) : (product.taxRate ? Number(product.taxRate) : undefined);
    if (addItem({ id: product.id, name: product.name, price: product.price, image: product.image, unit: product.unit, quantity: 1, stockQuantity: product.stockQuantity, vendorId: product.vendorId, vendorName: product.vendorName, gstRate: gst, taxRate: gst, taxIncluded: Boolean(product.taxIncluded) })) {
      toast.success('Added to cart!');
    }
  };
  const fav = () => {
    if (isFav) { removeFav(product.id); toast.success('Removed from wishlist'); return; }
    if (addFav({ id: product.id, name: product.name, price: product.price, image: product.image })) toast.success('Added to wishlist');
  };
  const stockLeft = product.stockQuantity && product.stockQuantity < 20;

  return (
    <Pressable onPress={() => navigate(link, { state: { product } })} className="flex-row gap-4 bg-white dark:bg-zinc-900 rounded-2xl p-3 border border-gray-100 dark:border-zinc-800">
      <View className="w-24 h-24 rounded-xl overflow-hidden">
        <LinearGradient colors={['#F9FAFB', '#F3F4F6']} style={{ flex: 1, padding: 8 }}>
          <Img src={product.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
        </LinearGradient>
        {discounted ? (
          <View className="absolute top-1 left-1 bg-red-500 px-1.5 py-0.5 rounded-lg">
            <Text className="text-white text-[9px] font-bold">{Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)}% OFF</Text>
          </View>
        ) : null}
      </View>
      <View className="flex-1">
        <View className="flex-row items-start justify-between gap-2 mb-1">
          <Text numberOfLines={2} className="flex-1 font-bold text-gray-800 dark:text-white text-sm leading-snug">{product.name}</Text>
          <Pressable onPress={fav} hitSlop={8}><Heart size={16} color={isFav ? '#EF4444' : '#9CA3AF'} fill={isFav ? '#EF4444' : 'transparent'} /></Pressable>
        </View>
        {product.rating ? (
          <View className="flex-row items-center gap-2 mb-1">
            <View className="flex-row items-center bg-yellow-400/10 px-1.5 py-0.5 rounded-md gap-0.5">
              <Text className="text-[10px] font-bold text-yellow-700">{product.rating}</Text>
              <Star size={9} color="#EAB308" fill="#EAB308" />
              <Text className="text-[9px] text-gray-400 font-medium ml-1">({product.reviewCount || 0})</Text>
            </View>
          </View>
        ) : null}
        {stockLeft ? (
          <View className="mb-2 gap-1 max-w-[200px]">
            <View className="flex-row justify-between"><Text className="text-[9px] font-bold text-gray-400 uppercase">Stock Left</Text><Text className="text-[9px] font-bold text-orange-600">{product.stockQuantity}</Text></View>
            <View className="h-1 w-full bg-gray-100 rounded-full overflow-hidden"><View className="h-full bg-orange-400" style={{ width: `${Math.min(100, product.stockQuantity * 5)}%` }} /></View>
          </View>
        ) : null}
        <View className="mt-auto flex-row items-center justify-between gap-3 pt-2 border-t border-gray-50">
          <View>
            <Text className="text-base font-black text-gray-900 dark:text-white">{formatPrice(product.price)}</Text>
            {discounted ? <Text className="text-[10px] text-gray-400 line-through font-medium">{formatPrice(product.originalPrice)}</Text> : null}
          </View>
          {inCart ? (
            <Pressable onPress={() => { removeItem(product.id, {}); toast.success('Removed from cart!'); }} className="px-4 py-2 rounded-xl bg-red-50 border border-red-100 flex-row items-center gap-2">
              <Trash2 size={12} color="#DC2626" /><Text className="text-red-600 font-bold text-xs">Remove</Text>
            </Pressable>
          ) : (
            <Pressable onPress={add} disabled={product.stock === 'out_of_stock'} className={`px-4 py-2 rounded-xl flex-row items-center gap-2 ${product.stock === 'out_of_stock' ? 'bg-gray-100' : 'bg-[#7B0A0A]'}`}>
              <ShoppingBag size={12} color={product.stock === 'out_of_stock' ? '#9CA3AF' : '#FFFFFF'} />
              <Text className={`font-bold text-xs ${product.stock === 'out_of_stock' ? 'text-gray-400' : 'text-white'}`}>{product.stock === 'out_of_stock' ? 'Out of Stock' : 'Add'}</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Pressable>
  );
}
