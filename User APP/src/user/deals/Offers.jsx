import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Clipboard from '@react-native-clipboard/clipboard';
import { ArrowLeft, Filter, Tag } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useWalletStore } from '../../shared/store/walletStore';
import { normalizeProduct } from '../home/catalog';
import { ProductFeed, ViewToggle, PriceRatingFilters, applyPriceRating, Select } from '../catalog/ProductFeed';

const discountOf = (p) => {
  const o = Number(p?.originalPrice); const c = Number(p?.price);
  if (!Number.isFinite(o) || !Number.isFinite(c) || o <= c || o <= 0) return 0;
  return Math.round(((o - c) / o) * 100);
};
const NO_FILTERS = { category: '', minPrice: '', maxPrice: '', minRating: '' };

/** Port of UserApp/pages/Offers.jsx (/offers): products from every live campaign, best discount first, plus coupons. */
export function Offers() {
  const navigate = useNavigate();
  const { categories: storeCategories, initialize } = useCategoryStore();
  const { isAuthenticated, user } = useAuthStore();
  const { balance: walletBalance, fetchWallet } = useWalletStore();
  const [live, setLive] = useState([]);
  const [loading, setLoading] = useState(true);
  const [coupons, setCoupons] = useState([]);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState('grid');
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => { if (isAuthenticated) fetchWallet().catch(() => null); }, [isAuthenticated, fetchWallet]);
  const userWallet = user?.role === 'b2bEmployee' ? (user?.b2bWalletBalance || 0) : (walletBalance || 0);
  const isWalletZero = isAuthenticated && userWallet <= 0;
  useEffect(() => { initialize(); }, [initialize]);
  const categories = useMemo(() => storeCategories.filter((c) => c.isActive !== false), [storeCategories]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const lists = await Promise.allSettled(['festival', 'special_offer', 'daily_deal', 'flash_sale'].map((type) => api.get('/campaigns', { params: { type, limit: 10 } })));
        const slugs = [...new Set(lists.filter((r) => r.status === 'fulfilled').flatMap((r) => { const p = r.value?.data ?? r.value; return Array.isArray(p) ? p : []; })
          .map((c) => String(c?.slug || '').trim()).filter(Boolean))].slice(0, 20);
        if (!slugs.length) { if (!cancelled) setLive([]); return; }
        const details = await Promise.allSettled(slugs.map((slug) => api.get(`/campaigns/${slug}`)));
        const map = new Map();
        details.filter((r) => r.status === 'fulfilled').forEach((r) => {
          const p = r.value?.data ?? r.value;
          (Array.isArray(p?.products) ? p.products : []).forEach((raw) => { const n = normalizeProduct(raw); if (n.id && !map.has(n.id)) map.set(n.id, n); });
        });
        if (!cancelled) setLive(Array.from(map.values()));
      } catch { if (!cancelled) setLive([]); } finally { if (!cancelled) setLoading(false); }
    })();
    api.get('/coupons/available').then((res) => { const p = res?.data ?? res; if (!cancelled) setCoupons(Array.isArray(p) ? p : []); }).catch(() => { if (!cancelled) setCoupons([]); });
    return () => { cancelled = true; };
  }, []);

  const products = useMemo(() => {
    const sorted = live.map((p) => ({ ...p, discount: discountOf(p) })).sort((a, b) => b.discount - a.discount);
    const byCat = filters.category ? sorted.filter((p) => String(p.categoryId || '') === String(filters.category)) : sorted;
    return applyPriceRating(byCat, filters);
  }, [live, filters]);
  const active = filters.minPrice || filters.maxPrice || filters.minRating || filters.category;
  const copy = (code) => { Clipboard.setString(code); toast.success(`Coupon ${code} copied`); };

  const header = (
    <View className="gap-4 pb-3">
      <LinearGradient colors={['#FEF2F2', '#FFF7ED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ borderRadius: 16, paddingHorizontal: 16, paddingVertical: 20 }}>
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-2xl font-black text-gray-800 tracking-tight uppercase">Special Offers</Text>
            <Text className="text-sm font-medium text-red-600">{products.length} {products.length === 1 ? 'offer' : 'offers'} live now • Extra savings</Text>
          </View>
          <View className="items-end gap-2">
            <ViewToggle viewMode={viewMode} onChange={setViewMode} />
            <Pressable onPress={() => setShowFilters(true)} className="p-2 rounded-xl border border-gray-200 bg-white/70" accessibilityLabel="Filters"><Filter size={17} color={active ? '#DC2626' : '#4B5563'} /></Pressable>
          </View>
        </View>
      </LinearGradient>
      {!isWalletZero && coupons.length ? (
        <View className="bg-white dark:bg-zinc-900 border border-gray-200 rounded-xl p-3">
          <View className="flex-row items-center gap-2 mb-2"><Tag size={14} color="#DC2626" /><Text className="text-sm font-bold text-gray-800 dark:text-white">Available Coupons</Text></View>
          <View className="gap-2">
            {coupons.slice(0, 4).map((c) => (
              <Pressable key={c._id || c.code} onPress={() => copy(c.code)} className="p-2 rounded-lg bg-gray-50">
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm font-semibold text-gray-800">{c.code}</Text>
                  <Text className="text-xs text-red-600 font-semibold">{c.type === 'percentage' ? `${c.value}% OFF` : c.type === 'fixed' ? `${formatPrice(c.value)} OFF` : 'Free Shipping'}</Text>
                </View>
                <Text className="text-xs text-gray-600">Min order: {formatPrice(c.minOrderValue || 0)}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ProductFeed
        products={products}
        viewMode={viewMode}
        loading={loading}
        header={header}
        cardProps={{ isFlashSale: true }}
        empty={(
          <View className="items-center py-12">
            <Text className="text-6xl text-gray-300 mb-4">[ ]</Text>
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2">No offers found</Text>
            <Text className="text-gray-600">Try adjusting your filters</Text>
          </View>
        )}
      />
      <PriceRatingFilters
        open={showFilters}
        onClose={() => setShowFilters(false)}
        filters={filters}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => setFilters(NO_FILTERS)}
        extra={(
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Category</Text>
            <Select value={filters.category} onChange={(v) => setFilters((f) => ({ ...f, category: v }))} options={[{ value: '', label: 'All Categories' }, ...categories.map((c) => ({ value: String(c.id ?? c._id), label: c.name }))]} title="Category" />
          </View>
        )}
      />
    </Screen>
  );
}

export default Offers;
