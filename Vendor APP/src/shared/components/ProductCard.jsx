import { memo, useMemo, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Heart, ShoppingBag, Star, Trash2, ArrowRight, BarChart2, Share2, AlertCircle } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { ActionSheet } from '../../kit/ActionSheet';
import { useCartStore, useUIStore } from '../store/useStore';
import { useWishlistStore } from '../store/wishlistStore';
import { useCompareStore, MAX_COMPARE } from '../store/compareStore';
import { formatPrice, unitLabel } from '../utils/helpers';
import { getVariantSignature } from '../utils/variant';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { offerMockService } from '../../modules/offers/services/offerMockService';
import OfferBadge from '../../modules/offers/components/OfferBadge';
import Badge from './Badge';
import { WEB_ORIGIN } from '../../config';

/**
 * Port of shared/components/ProductCard.jsx: the grid card used on every
 * listing. Tap opens the product; heart, compare and the cart button work in
 * place; long-press opens the quick actions (cart, wishlist, share). Business
 * buyers see bulk price + MOQ and "Order Bulk" instead.
 */

/** The small round compare toggle (shared/components/CompareToggle, icon variant). */
export function CompareToggle({ product }) {
  const id = String(product?.id || product?._id || '');
  const selected = useCompareStore((s) => s.items.some((i) => i.id === id));
  const add = useCompareStore((s) => s.add);
  const remove = useCompareStore((s) => s.remove);
  const onPress = () => {
    if (selected) {
      remove(id);
      toast.success('Removed from compare');
      return;
    }
    const res = add(product);
    if (res.ok) toast.success('Added to compare');
    else if (res.reason === 'full') toast.error(`You can compare up to ${MAX_COMPARE} products. Remove one first.`);
    else if (res.reason === 'invalid') toast.error('This product cannot be compared.');
  };
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityLabel={selected ? 'Remove from compare' : 'Add to compare'}
      className="p-1.5 bg-white/80 rounded-full" style={{ elevation: 2 }}>
      <BarChart2 size={12} color={selected ? '#7B0A0A' : '#9CA3AF'} />
    </Pressable>
  );
}

/** Bulk price and MOQ for business buyers (B2B/B2BProductCardOverlay). */
function B2BPriceRow({ product }) {
  const { getWholesaleSpecs } = useBusinessBuyer();
  const specs = getWholesaleSpecs(product.id, product.price);
  const entry = specs.tiers[0]?.price;
  return (
    <View className="mt-auto pt-1 border-t border-dashed border-gray-100 mb-1.5">
      <View className="flex-row items-baseline gap-1">
        <Text className="text-[10px] text-gray-500 font-semibold">Bulk Price:</Text>
        <Text className="text-xs font-extrabold text-primary-600">{formatPrice(entry)}</Text>
        <Text className="text-[9px] text-gray-400">/{unitLabel(product.unit)}</Text>
      </View>
      <View className="flex-row items-center gap-1">
        <AlertCircle size={10} color="#AE020B" />
        <Text className="text-[9px] text-gray-500 font-medium">MOQ: {specs.moq} {unitLabel(product.unit, specs.moq !== 1)}</Text>
      </View>
    </View>
  );
}

const ProductCard = memo(({ product, hideRating = false, isFlashSale = false, showCondition = false }) => {
  const navigate = useNavigate();
  const { isBusiness } = useBusinessBuyer();
  const productLink = `/product/${product?.id}`;
  const addItem = useCartStore((s) => s.addItem);
  const removeItem = useCartStore((s) => s.removeItem);
  const isInCart = useCartStore((s) => s.items.some(
    (item) => String(item.id) === String(product?.id) && !getVariantSignature(item?.variant || {}),
  ));
  const triggerCartAnimation = useUIStore((s) => s.triggerCartAnimation);
  const addToWishlist = useWishlistStore((s) => s.addItem);
  const removeFromWishlist = useWishlistStore((s) => s.removeItem);
  const isFavorite = useWishlistStore((s) => s.items.some((item) => String(item.id) === String(product?.id)));
  const [menuOpen, setMenuOpen] = useState(false);

  const activeOffer = useMemo(() => {
    if (!product?.id) return null;
    return offerMockService.getOffersForProduct(product.id, product.categoryId)[0] || null;
  }, [product?.id, product?.categoryId]);

  const open = () => navigate(productLink, { state: { product } });

  const handleAddToCart = () => {
    const v = product?.variants || {};
    const hasVariants = (Array.isArray(v.attributes) && v.attributes.some((a) => Array.isArray(a?.values) && a.values.length > 0))
      || (Array.isArray(v.sizes) && v.sizes.length > 0) || (Array.isArray(v.colors) && v.colors.length > 0);
    if (hasVariants) {
      toast.error('Please select variant on product page');
      open();
      return;
    }
    const gst = product.gstRate !== undefined ? Number(product.gstRate) : (product.taxRate ? Number(product.taxRate) : undefined);
    const added = addItem({
      id: product.id,
      name: product.name,
      price: product.price,
      image: product.image,
      unit: product.unit,
      quantity: 1,
      stockQuantity: product.stockQuantity,
      vendorId: product.vendorId,
      vendorName: product.vendorName,
      gstRate: gst,
      taxRate: gst,
      taxIncluded: Boolean(product.taxIncluded),
    });
    if (!added) return;
    triggerCartAnimation?.();
    toast.success('Added to cart!');
  };

  const handleRemoveFromCart = () => {
    removeItem(product.id, {});
    toast.success('Removed from cart!');
  };

  const handleFavorite = () => {
    if (isFavorite) {
      removeFromWishlist(product.id);
      toast.success('Removed from wishlist');
    } else if (addToWishlist({ id: product.id, name: product.name, price: product.price, image: product.image })) {
      toast.success('Added to wishlist');
    }
  };

  const handleShare = () => {
    Share.share({ title: product?.name, message: `Check out ${product?.name}\n${WEB_ORIGIN}${productLink}` }).catch(() => {});
  };

  const discounted = Number(product?.originalPrice) > Number(product?.price);
  const outOfStock = product?.stock === 'out_of_stock';
  const soldPercentage = product?.stockQuantity ? Math.min(95, Math.floor(100 - (product.stockQuantity / 2))) : 75;
  const refurbished = showCondition && product?.condition && product.condition !== 'brand_new';

  return (
    <>
      <Pressable
        onPress={open}
        onLongPress={() => setMenuOpen(true)}
        delayLongPress={500}
        className={`rounded-xl overflow-hidden flex-1 bg-white dark:bg-zinc-900 border ${isFlashSale ? 'border-red-100 dark:border-[#7B0A0A]' : 'border-gray-100 dark:border-zinc-800'} active:opacity-90`}
        style={{ elevation: 1 }}
      >
        <View className="relative">
          <View className="absolute top-2 right-2 z-20 gap-1.5">
            <CompareToggle product={product} />
            <Pressable onPress={handleFavorite} hitSlop={6} className="p-1.5 bg-white/80 rounded-full" style={{ elevation: 2 }}
              accessibilityLabel={isFavorite ? 'Remove from wishlist' : 'Add to wishlist'}>
              <Heart size={12} color={isFavorite ? '#EF4444' : '#9CA3AF'} fill={isFavorite ? '#EF4444' : 'transparent'} />
            </Pressable>
          </View>

          <LinearGradient colors={['#F9FAFB', '#F3F4F6']} className="w-full h-28 items-center justify-center overflow-hidden">
            {activeOffer ? <OfferBadge offer={activeOffer} /> : discounted ? (
              <LinearGradient
                colors={isFlashSale ? ['#DC2626', '#AE020B'] : ['#EF4444', '#EF4444']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={{ position: 'absolute', top: 0, left: 0, zIndex: 10, paddingHorizontal: 8, paddingVertical: 4, borderBottomRightRadius: 8 }}
              >
                <Text className="text-white text-[10px] font-bold">
                  {Math.round(((product.originalPrice - product.price) / product.originalPrice) * 100)}% OFF
                </Text>
              </LinearGradient>
            ) : null}
            <Img src={product?.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} className="p-2" />
            {refurbished ? (
              <View className="absolute bottom-2 left-2 z-10">
                <Badge variant={product.condition === 'open_box' ? 'open-box' : product.condition} className="px-2 py-0.5 rounded" textClassName="text-[8px] uppercase font-extrabold tracking-wider">
                  {product.condition.replace('_', ' ')}
                </Badge>
              </View>
            ) : null}
          </LinearGradient>
          {isFlashSale ? (
            <View className="absolute top-1 right-9 bg-red-600 rounded-full px-1.5 py-0.5">
              <Text className="text-white text-[8px] font-black uppercase">Hot Deal</Text>
            </View>
          ) : null}
        </View>

        <View className="p-1.5 flex-1">
          <Text numberOfLines={2} className="font-bold text-gray-800 dark:text-zinc-100 text-[11px] leading-tight">{product?.name}</Text>
          <Text className="text-[9px] text-gray-400 mb-0.5 font-medium">{unitLabel(product?.unit)}</Text>

          {refurbished ? (
            <View className="flex-row flex-wrap gap-1 mb-1 items-center">
              <View className="px-1.5 py-0.5 bg-gray-100 rounded"><Text className="text-[8px] font-extrabold uppercase text-gray-700">Grade {product.refurbishedGrade}</Text></View>
              {product.refurbishedWarrantyDuration ? (
                <View className="px-1.5 py-0.5 bg-red-50 rounded"><Text className="text-[8px] font-medium text-[#7B0A0A]">{product.refurbishedWarrantyDuration} Warranty</Text></View>
              ) : null}
            </View>
          ) : null}

          {!!product?.rating && !hideRating ? (
            <View className="flex-row items-center mb-1.5">
              <View className="flex-row items-center bg-yellow-50 px-1.5 py-0.5 rounded-md border border-yellow-100">
                <Text className="text-[9px] font-bold text-yellow-700 mr-0.5">{product.rating}</Text>
                <Star size={8} color="#EAB308" fill="#EAB308" />
              </View>
            </View>
          ) : null}

          {isFlashSale ? (
            <View className="mb-3 gap-1">
              <View className="flex-row justify-between">
                <Text className="text-[8px] font-bold text-gray-500 uppercase">Available</Text>
                <Text className="text-[8px] font-bold text-red-600">{soldPercentage}% Sold</Text>
              </View>
              <View className="h-1.5 w-full bg-gray-100 rounded-full overflow-hidden">
                <LinearGradient colors={['#EF4444', '#DC2626']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: '100%', width: `${soldPercentage}%` }} />
              </View>
            </View>
          ) : null}

          {!isBusiness ? (
            <View className="flex-row flex-wrap items-baseline gap-1 mb-1.5 mt-auto">
              <Text className={`text-sm font-black ${isFlashSale ? 'text-red-600' : 'text-gray-900 dark:text-white'}`}>{formatPrice(product?.price)}</Text>
              {discounted ? <Text className="text-[10px] text-gray-400 line-through font-medium">{formatPrice(product.originalPrice)}</Text> : null}
              {product?.condition && product.condition !== 'brand_new' && discounted ? (
                <Text className="text-[9px] text-green-600 font-bold">(Save {formatPrice(product.originalPrice - product.price)})</Text>
              ) : null}
            </View>
          ) : <B2BPriceRow product={product} />}

          {isBusiness ? (
            <Pressable onPress={open} className="w-full py-2 rounded-full bg-[#7B0A0A] active:bg-[#AE020B] flex-row items-center justify-center gap-1.5">
              <Text className="text-white font-bold text-xs">Order Bulk</Text>
              <ArrowRight size={12} color="#FFFFFF" />
            </Pressable>
          ) : isInCart ? (
            <Pressable onPress={handleRemoveFromCart} className="w-full py-2 rounded-full bg-red-50 border border-red-100 flex-row items-center justify-center gap-1.5">
              <Trash2 size={12} color="#DC2626" />
              <Text className="text-red-600 font-bold text-xs">Remove</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={handleAddToCart}
              disabled={outOfStock}
              className={`w-full py-2 rounded-full flex-row items-center justify-center gap-1 ${outOfStock ? 'bg-gray-100 border border-gray-200' : 'bg-[#7B0A0A] active:bg-[#AE020B]'}`}
            >
              <ShoppingBag size={12} color={outOfStock ? '#9CA3AF' : '#FFFFFF'} />
              <Text className={`font-bold text-xs ${outOfStock ? 'text-gray-400' : 'text-white'}`}>{outOfStock ? 'Out of Stock' : 'Add'}</Text>
            </Pressable>
          )}
        </View>
      </Pressable>

      <ActionSheet
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Quick Actions"
        subtitle={product?.name}
        actions={[
          !isBusiness && !outOfStock ? { label: 'Add to Cart', icon: ShoppingBag, onClick: handleAddToCart } : null,
          { label: isFavorite ? 'Remove from Wishlist' : 'Add to Wishlist', icon: Heart, onClick: handleFavorite },
          { label: 'Share', icon: Share2, onClick: handleShare },
        ]}
      />
    </>
  );
});

export default ProductCard;
