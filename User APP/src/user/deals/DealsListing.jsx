import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ArrowLeft, Filter, Search, X } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { normalizeProduct } from '../home/catalog';
import { ProductFeed, ViewToggle, PriceRatingFilters, applyPriceRating, Select } from '../catalog/ProductFeed';

/** Products of every running campaign of one type, de-duplicated (FlashSale.jsx / DailyDeals.jsx). */
async function campaignProducts(type) {
  const list = await api.get('/campaigns', { params: { type, limit: 20 } });
  const payload = list?.data ?? list;
  const slugs = Array.isArray(payload) ? payload.map((c) => String(c?.slug || '').trim()).filter(Boolean) : [];
  const details = await Promise.allSettled([...new Set(slugs)].map((slug) => api.get(`/campaigns/${slug}`)));
  const map = new Map();
  details.filter((r) => r.status === 'fulfilled').forEach((r) => {
    const p = r.value?.data ?? r.value;
    (Array.isArray(p?.products) ? p.products : []).forEach((raw) => {
      const n = normalizeProduct(raw);
      if (n.id && !map.has(n.id)) map.set(n.id, n);
    });
  });
  return { slugs, products: Array.from(map.values()) };
}

const LOADERS = {
  flash: async () => {
    const { slugs, products } = await campaignProducts('flash_sale');
    if (slugs.length) return products;
    const res = await api.get('/flash-sale');
    const payload = res?.data ?? res;
    return Array.isArray(payload) ? payload.map(normalizeProduct) : [];
  },
  daily: async () => {
    const { products } = await campaignProducts('daily_deal');
    if (products.length) return products;
    // No running daily-deal campaign: the home page's deals (flash-sale first, then discounted).
    const res = await api.get('/products', { params: { page: 1, limit: 200, sort: 'newest' } });
    const all = ((res?.data ?? res)?.products || []).map(normalizeProduct);
    return [...all.filter((p) => p.flashSale), ...all.filter((p) => !p.flashSale && Number(p.originalPrice || 0) > p.price)];
  },
};
const COPY = {
  flash: { title: 'Flash Sale', search: 'Search in flash sale...', empty: 'No flash sale items', emptySub: 'Check back later for flash sales.' },
  daily: { title: 'Daily Deals', search: 'Search in deals...', empty: 'No deals found', emptySub: 'Check back later for new deals.' },
};
const NO_FILTERS = { category: '', minPrice: '', maxPrice: '', minRating: '' };

function DealsListing({ kind }) {
  const navigate = useNavigate();
  const copy = COPY[kind];
  const { categories: storeCategories, initialize } = useCategoryStore();
  const [all, setAll] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => { initialize(); }, [initialize]);
  const categories = useMemo(() => storeCategories.filter((c) => c.isActive !== false), [storeCategories]);

  useEffect(() => {
    let cancelled = false;
    LOADERS[kind]().then((p) => { if (!cancelled) setAll(p); }).catch(() => { if (!cancelled) setAll([]); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [kind]);

  const products = useMemo(() => {
    const byCat = filters.category ? all.filter((p) => String(p.categoryId || '') === String(filters.category)) : all;
    return applyPriceRating(byCat, filters, query);
  }, [all, filters, query]);
  const active = filters.minPrice || filters.maxPrice || filters.minRating || filters.category;

  return (
    <Screen className="bg-gray-50 dark:bg-[#0D0D0D]">
      <View className="px-4 py-4 bg-white dark:bg-[#0D0D0D] border-b border-gray-200 dark:border-[#222222] flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">{copy.title}</Text>
          <View className="flex-row items-center bg-gray-100 rounded-xl px-2.5 mt-1">
            <Search size={12} color="#9CA3AF" />
            <TextInput value={query} onChangeText={setQuery} placeholder={copy.search} placeholderTextColor="#9CA3AF" className="flex-1 py-1.5 pl-2 text-xs text-gray-800" />
            {query ? <Pressable onPress={() => setQuery('')} hitSlop={6}><X size={12} color="#9CA3AF" /></Pressable> : null}
          </View>
        </View>
        <View className="items-end gap-1.5">
          <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          <Pressable onPress={() => setShowFilters(true)} className="p-1.5 rounded-lg border border-gray-200" accessibilityLabel="Filters"><Filter size={15} color={active ? '#2563EB' : '#4B5563'} /></Pressable>
        </View>
      </View>
      <ProductFeed
        products={products}
        viewMode={viewMode}
        loading={loading}
        cardProps={{ isFlashSale: true }}
        empty={(
          <View className="items-center py-12">
            <Text className="text-6xl text-gray-300 mb-4">[ ]</Text>
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2">{copy.empty}</Text>
            <Text className="text-gray-600 dark:text-[#888888]">{copy.emptySub}</Text>
          </View>
        )}
      />
      <PriceRatingFilters
        open={showFilters}
        onClose={() => setShowFilters(false)}
        filters={filters}
        showRating={false}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => { setFilters(NO_FILTERS); setQuery(''); }}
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

/** Port of UserApp/pages/FlashSale.jsx (/flash-sale). */
export const FlashSale = () => <DealsListing kind="flash" />;
/** Port of UserApp/pages/DailyDeals.jsx (/daily-deals). */
export const DailyDeals = () => <DealsListing kind="daily" />;
