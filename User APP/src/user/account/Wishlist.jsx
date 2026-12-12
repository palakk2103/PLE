import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Heart, Grid, List, ShoppingBag, Trash2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useCartStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { formatPrice } from '../../shared/utils/helpers';
import { buildCartItemFromWishlist } from '../../shared/utils/wishlistCart';

/** One saved item, as a row (SwipeableWishlistItem) or a tile (WishlistGridItem). */
function WishlistItem({ item, grid, onMoveToCart, onRemove }) {
  const navigate = useNavigate();
  const open = () => navigate(`/product/${item.id}`);
  if (grid) {
    return (
      <View className="flex-1 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
        <Pressable onPress={open} className="h-32 bg-gray-50 p-2">
          <Img src={item.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} />
          <Pressable onPress={() => onRemove(item.id)} className="absolute top-2 right-2 p-1.5 bg-white rounded-full" accessibilityLabel="Remove"><Heart size={14} color="#EF4444" fill="#EF4444" /></Pressable>
        </Pressable>
        <View className="p-2.5 gap-1.5">
          <Text numberOfLines={2} className="text-xs font-bold text-gray-800 dark:text-white">{item.name}</Text>
          <Text className="text-sm font-black text-gray-900 dark:text-white">{formatPrice(item.price)}</Text>
          <Pressable onPress={() => onMoveToCart(item)} className="py-2 rounded-full bg-[#7B0A0A] flex-row items-center justify-center gap-1">
            <ShoppingBag size={12} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Move to Cart</Text>
          </Pressable>
        </View>
      </View>
    );
  }
  return (
    <Pressable onPress={open} className="flex-row gap-3 bg-white dark:bg-zinc-900 rounded-2xl p-3 border border-gray-100 dark:border-zinc-800">
      <View className="w-20 h-20 rounded-xl bg-gray-50 p-1.5 overflow-hidden"><Img src={item.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} /></View>
      <View className="flex-1 justify-between">
        <Text numberOfLines={2} className="text-sm font-bold text-gray-800 dark:text-white">{item.name}</Text>
        <Text className="text-base font-black text-gray-900 dark:text-white">{formatPrice(item.price)}</Text>
        <View className="flex-row gap-2">
          <Pressable onPress={() => onMoveToCart(item)} className="flex-1 py-2 rounded-xl bg-[#7B0A0A] flex-row items-center justify-center gap-1">
            <ShoppingBag size={12} color="#FFFFFF" /><Text className="text-white text-xs font-bold">Move to Cart</Text>
          </Pressable>
          <Pressable onPress={() => onRemove(item.id)} className="px-3 py-2 rounded-xl bg-red-50 border border-red-100" accessibilityLabel="Remove"><Trash2 size={14} color="#DC2626" /></Pressable>
        </View>
      </View>
    </Pressable>
  );
}

/** Port of UserApp/pages/Wishlist.jsx (the Wishlist tab). */
export function Wishlist() {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const { items, removeItem, moveToCart, clearWishlist, fetchWishlist, isLoading } = useWishlistStore();
  const { addItem } = useCartStore();
  const [viewMode, setViewMode] = useState('list');

  useEffect(() => { if (isAuthenticated) fetchWishlist().catch(() => null); }, [isAuthenticated, fetchWishlist]);

  const handleMoveToCart = async (item) => {
    try {
      const { needsVariant, item: cartItem } = await buildCartItemFromWishlist(item);
      if (needsVariant) {
        toast.error('Please choose a variant (size, color, etc.) first');
        navigate(`/product/${item.id}`);
        return;
      }
      // Leave the wishlist only after the cart has accepted the item.
      if (!addItem(cartItem)) return;
      moveToCart(item.id);
      toast.success('Moved to cart!');
    } catch (error) {
      toast.error(error?.response?.data?.message || 'This product is not available right now');
    }
  };
  const handleRemove = (id) => { removeItem(id); toast.success('Removed from wishlist'); };
  const handleClearAll = () => Alert.alert('Clear wishlist', 'Are you sure you want to clear your wishlist?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => { clearWishlist(); toast.success('Wishlist cleared'); } },
  ]);

  const rows = [];
  for (let i = 0; i < items.length; i += 2) rows.push(items.slice(i, i + 2));

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text numberOfLines={1} className="text-lg font-bold text-gray-800 dark:text-white">My Wishlist</Text>
          <Text className="text-xs text-gray-600">{items.length} {items.length === 1 ? 'item' : 'items'} saved</Text>
        </View>
        {items.length ? (
          <View className="flex-row items-center gap-2">
            <View className="flex-row items-center bg-gray-100 rounded-lg p-1">
              <Pressable onPress={() => setViewMode('list')} className={`p-1.5 rounded ${viewMode === 'list' ? 'bg-white' : ''}`}><List size={18} color={viewMode === 'list' ? '#AE020B' : '#4B5563'} /></Pressable>
              <Pressable onPress={() => setViewMode('grid')} className={`p-1.5 rounded ${viewMode === 'grid' ? 'bg-white' : ''}`}><Grid size={18} color={viewMode === 'grid' ? '#AE020B' : '#4B5563'} /></Pressable>
            </View>
            <Pressable onPress={handleClearAll} className="px-2 py-1 rounded-lg"><Text className="text-xs text-red-600 font-semibold">Clear All</Text></Pressable>
          </View>
        ) : null}
      </View>
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}>
        {isLoading ? (
          <Text className="text-center py-12 text-gray-600">Loading wishlist...</Text>
        ) : items.length === 0 ? (
          <View className="items-center py-12">
            <Heart size={56} color="#D1D5DB" />
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2 mt-4">Your wishlist is empty</Text>
            <Text className="text-gray-600 mb-6">Start adding items you love!</Text>
            <Pressable onPress={() => navigate('/home')} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Continue Shopping</Text></Pressable>
          </View>
        ) : viewMode === 'grid' ? rows.map((row) => (
          <View key={row.map((r) => r.id).join('-')} className="flex-row gap-3">
            {row.map((item) => <WishlistItem key={item.id} item={item} grid onMoveToCart={handleMoveToCart} onRemove={handleRemove} />)}
            {row.length === 1 ? <View className="flex-1" /> : null}
          </View>
        )) : items.map((item) => <WishlistItem key={item.id} item={item} onMoveToCart={handleMoveToCart} onRemove={handleRemove} />)}
      </ScrollView>
    </Screen>
  );
}

export default Wishlist;
