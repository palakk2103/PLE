import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import { ArrowLeft, Filter, Search, X } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { useSafeBack } from '../../shared/hooks/useSafeBack';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { useAuthStore } from '../../shared/store/authStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { getChannelParam } from '../../shared/utils/salesChannel';
import { useOffers } from '../../modules/offers/hooks/useOffers';
import { OfferBanner } from '../../modules/offers/components/OfferBanner';
import { OfferModal } from '../../modules/offers/components/OfferModal';
import { normalizeId, normalizeProduct } from '../home/catalog';
import { ProductFeed, ViewToggle, PriceRatingFilters, applyPriceRating, Select } from './ProductFeed';

const parentOf = (c) => {
  const p = c?.parentId;
  if (!p) return null;
  return typeof p === 'object' ? normalizeId(p?._id ?? p?.id) : normalizeId(p);
};
const NO_FILTERS = { minPrice: '', maxPrice: '', minRating: '' };

/** Port of UserApp/pages/Category.jsx (/category/:id). The web's mock-catalogue fallback is not used. */
export function Category() {
  const { id } = useParams();
  const navigate = useNavigate();
  const back = useSafeBack('/home');
  const categoryId = normalizeId(id);
  const { categories, isLoading: catLoading, initialize, getCategoryById } = useCategoryStore();
  const { offers: categoryOffers } = useOffers({ categoryId });
  const [selectedOffer, setSelectedOffer] = useState(null);
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [feed, setFeed] = useState([]);
  const [fetching, setFetching] = useState(true);
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => { initialize(); }, [initialize]);
  const category = useMemo(() => getCategoryById(categoryId), [categoryId, categories, getCategoryById]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!categoryId) { setFeed([]); setFetching(false); return; }
      setFetching(true);
      try {
        const channel = getChannelParam(useAuthStore.getState().user?.role);
        const res = await api.get('/products', { params: { category: categoryId, page: 1, limit: 200, sort: 'newest', channel } });
        const payload = res?.data ?? res;
        if (!cancelled) setFeed((Array.isArray(payload?.products) ? payload.products : []).map(normalizeProduct).filter((p) => p.id));
      } catch { if (!cancelled) setFeed([]); } finally { if (!cancelled) setFetching(false); }
    })();
    return () => { cancelled = true; };
  }, [categoryId]);

  const roots = useMemo(() => categories.filter((c) => !parentOf(c) && c.isActive !== false), [categories]);
  const products = useMemo(() => (category ? applyPriceRating(feed, filters, query) : []), [category, feed, filters, query]);
  const active = filters.minPrice || filters.maxPrice || filters.minRating;

  if (!category) {
    if (catLoading || categories.length === 0) return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={32} color="#7B0A0A" /></Screen>;
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-4">Category Not Found</Text>
        <Pressable onPress={() => navigate('/home')} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Go Back Home</Text></Pressable>
      </Screen>
    );
  }

  const header = categoryOffers?.length ? (
    <View className="pb-2 gap-2">
      <Text className="text-xs font-black text-gray-500 uppercase tracking-wider px-1">Available Category Offers</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
        {categoryOffers.map((offer) => <View key={offer.id} style={{ width: 300 }}><OfferBanner offer={offer} onClick={() => setSelectedOffer(offer)} /></View>)}
      </ScrollView>
    </View>
  ) : null;

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={back} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100"><Img src={category.image} className="w-full h-full" /></View>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white" numberOfLines={1}>{category.name}</Text>
          <View className="flex-row items-center bg-gray-100 rounded-xl px-2.5 mt-1">
            <Search size={12} color="#9CA3AF" />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search in category..." placeholderTextColor="#9CA3AF" className="flex-1 py-1.5 pl-2 text-xs text-gray-800" />
            {query ? <Pressable onPress={() => setQuery('')} hitSlop={6}><X size={12} color="#9CA3AF" /></Pressable> : null}
          </View>
          <Text className="text-[10px] text-gray-500 mt-1">{products.length} product{products.length !== 1 ? 's' : ''} available</Text>
        </View>
        <View className="items-end gap-2">
          <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          <Pressable onPress={() => setShowFilters(true)} className="p-2.5 rounded-xl border border-gray-200" accessibilityLabel="Filters"><Filter size={18} color={active ? '#7B0A0A' : '#4B5563'} /></Pressable>
        </View>
      </View>

      <ProductFeed
        products={products}
        viewMode={viewMode}
        loading={fetching}
        header={header}
        empty={(
          <View className="items-center py-12">
            <Text className="text-6xl mb-4">📦</Text>
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2">No products found</Text>
            <Text className="text-gray-600 text-center">There are no products available in this category at the moment.</Text>
          </View>
        )}
      />

      <PriceRatingFilters
        open={showFilters}
        onClose={() => setShowFilters(false)}
        filters={filters}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => { setFilters(NO_FILTERS); setQuery(''); }}
        extra={(
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Switch Category</Text>
            <Select value={categoryId} onChange={(v) => { setShowFilters(false); if (v) navigate(`/category/${v}`); }} options={roots.map((c) => ({ value: normalizeId(c.id ?? c._id), label: c.name }))} title="Switch Category" />
          </View>
        )}
      />
      <OfferModal isOpen={!!selectedOffer} onClose={() => setSelectedOffer(null)} offer={selectedOffer} />
    </Screen>
  );
}

export default Category;
