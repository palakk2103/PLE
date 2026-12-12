import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowLeft, Filter, Tag, Search, X } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { TextField } from '../../kit/form';
import api from '../../shared/utils/api';
import ProductCard from '../../shared/components/ProductCard';
import ProductListItem from '../../shared/components/ProductListItem';
import { normalizeProduct } from '../home/catalog';
import { ViewToggle, PriceRatingFilters, Select } from '../catalog/ProductFeed';
import { SORTS } from '../catalog/Brand';

const NO_FILTERS = { minPrice: '', maxPrice: '', minRating: '' };

/** Port of UserApp/pages/NewArrivals.jsx (/new-arrivals): filtered and paged on the server. */
export function NewArrivals() {
  const navigate = useNavigate();
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [sortBy, setSortBy] = useState('newest');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [initial, setInitial] = useState(true);
  const active = Boolean(filters.minPrice || filters.maxPrice || filters.minRating) || sortBy !== 'newest';

  const fetchPage = useCallback(async ({ nextPage = 1, append = false } = {}) => {
    setLoading(true);
    try {
      const res = await api.get('/new-arrivals', {
        params: {
          page: nextPage, limit: 20, sort: sortBy,
          ...(query.trim() ? { search: query.trim() } : {}),
          ...(filters.minPrice ? { minPrice: Number(filters.minPrice) } : {}),
          ...(filters.maxPrice ? { maxPrice: Number(filters.maxPrice) } : {}),
          ...(filters.minRating ? { minRating: Number(filters.minRating) } : {}),
        },
      });
      const payload = res?.data ?? res;
      const list = Array.isArray(payload?.products) ? payload.products.map(normalizeProduct).filter((p) => p.id) : [];
      setProducts((prev) => (append ? [...prev, ...list] : list));
      const current = Number(payload?.page || nextPage);
      setPage(current);
      setHasMore(current < Number(payload?.pages || 1));
    } catch {
      if (!append) { setProducts([]); setPage(1); setHasMore(false); }
    } finally { setLoading(false); setInitial(false); }
  }, [filters.maxPrice, filters.minPrice, filters.minRating, query, sortBy]);

  useEffect(() => { const t = setTimeout(() => fetchPage({ nextPage: 1 }), 250); return () => clearTimeout(t); }, [fetchPage]);
  const loadMore = () => { if (!loading && hasMore) fetchPage({ nextPage: page + 1, append: true }); };
  const grid = viewMode === 'grid';

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <LinearGradient colors={['#ECFEFF', '#EFF6FF']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 12, borderBottomWidth: 1, borderColor: '#E5E7EB' }}>
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <View className="flex-row items-center gap-2"><Text className="text-xl font-bold text-gray-800">New Arrivals</Text><Tag size={16} color="#06B6D4" /></View>
            <Text className="text-[10px] text-gray-500 mt-0.5">{initial ? 'Loading items...' : `${products.length} new items`}</Text>
          </View>
          <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          <Pressable onPress={() => setShowFilters(true)} className="p-1.5 rounded-lg border border-gray-200 bg-white/70" accessibilityLabel="Filters"><Filter size={15} color={active ? '#2563EB' : '#4B5563'} /></Pressable>
        </View>
        <View className="justify-center">
          <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search new arrivals..." inputClassName="pr-9" />
          {query ? <Pressable onPress={() => setQuery('')} className="absolute right-3" hitSlop={6}><X size={14} color="#9CA3AF" /></Pressable> : null}
        </View>
      </LinearGradient>

      <FlatList
        key={viewMode}
        data={initial ? [] : products}
        numColumns={grid ? 2 : 1}
        keyExtractor={(p) => p.id}
        renderItem={({ item }) => (grid ? <View className="flex-1 p-1" style={{ maxWidth: '50%' }}><ProductCard product={item} /></View> : <View className="px-1 py-1.5"><ProductListItem product={item} /></View>)}
        contentContainerStyle={{ padding: 12, paddingBottom: 40, flexGrow: 1 }}
        onEndReached={loadMore}
        onEndReachedThreshold={0.4}
        ListEmptyComponent={initial || loading ? <View className="items-center py-16"><Spinner size={36} color="#7B0A0A" /></View> : (
          <View className="items-center py-12">
            <Tag size={56} color="#D1D5DB" />
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2 mt-4">No new arrivals</Text>
            <Text className="text-gray-600">Check back later for fresh products.</Text>
          </View>
        )}
        ListFooterComponent={loading && products.length ? <View className="py-4 items-center"><Spinner size={22} color="#7B0A0A" /></View> : null}
      />

      <PriceRatingFilters
        open={showFilters}
        onClose={() => setShowFilters(false)}
        filters={filters}
        onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))}
        onClear={() => { setFilters(NO_FILTERS); setQuery(''); setSortBy('newest'); }}
        extra={<View><Text className="font-semibold text-gray-700 mb-1.5 text-xs">Sort By</Text><Select value={sortBy} onChange={setSortBy} options={SORTS} title="Sort By" /></View>}
      />
    </Screen>
  );
}

export default NewArrivals;
