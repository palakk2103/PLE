import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { Search as SearchIcon, Filter, X, Mic, Grid, List, Clock, Trash2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { TextField, Select, RadioChip } from '../../kit/form';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useAuthStore } from '../../shared/store/authStore';
import { getChannelParam } from '../../shared/utils/salesChannel';
import { formatPrice } from '../../shared/utils/helpers';
import ProductCard from '../../shared/components/ProductCard';
import ProductListItem from '../../shared/components/ProductListItem';
import { useVoiceSearch } from '../../hooks/useVoiceSearch';
import { normalizeProduct, normalizeId } from '../home/catalog';

const PAGE_SIZE = 20;
const SORTS = [
  { value: 'newest', label: 'Newest' }, { value: 'oldest', label: 'Oldest' },
  { value: 'price-asc', label: 'Price: Low to High' }, { value: 'price-desc', label: 'Price: High to Low' },
  { value: 'popular', label: 'Popular' }, { value: 'rating', label: 'Top Rated' },
];
const CONDITIONS = [
  { value: '', label: 'All Conditions' }, { value: 'brand_new', label: 'Brand New' }, { value: 'refurbished', label: 'Refurbished' },
  { value: 'renewed', label: 'Renewed' }, { value: 'open_box', label: 'Open Box' },
];
const FILTER_KEYS = ['category', 'vendor', 'minPrice', 'maxPrice', 'minRating', 'condition'];

/** Search suggestions while typing (Mobile/SearchSuggestions): five top matches + recent searches. */
function Suggestions({ query, onSelect, recent, onDeleteRecent, onClearRecent }) {
  const [items, setItems] = useState([]);
  const q = String(query || '').trim();
  useEffect(() => {
    let cancelled = false;
    if (!q) { setItems([]); return undefined; }
    const t = setTimeout(() => {
      api.get('/products', { params: { q, page: 1, limit: 5, sort: 'rating', channel: getChannelParam(useAuthStore.getState().user?.role) } })
        .then((res) => {
          const payload = res?.data ?? res;
          if (!cancelled) setItems((payload?.products || []).map((p) => ({ id: p?._id || p?.id, name: p?.name || '', image: p?.image || p?.images?.[0] || '', price: Number(p?.price) || 0 })));
        })
        .catch(() => { if (!cancelled) setItems([]); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [q]);

  return (
    <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 mx-4 mt-2 overflow-hidden">
      {!q && recent.length ? (
        <View className="p-3">
          <View className="flex-row items-center justify-between mb-2">
            <Text className="text-xs font-bold text-gray-500 uppercase">Recent Searches</Text>
            <Text onPress={onClearRecent} className="text-xs font-semibold text-[#7B0A0A]">Clear all</Text>
          </View>
          {recent.map((r, i) => (
            <View key={r} className="flex-row items-center justify-between py-2">
              <Pressable onPress={() => onSelect(r)} className="flex-row items-center gap-2 flex-1"><Clock size={14} color="#9CA3AF" /><Text className="text-sm text-gray-700 dark:text-zinc-300">{r}</Text></Pressable>
              <Pressable onPress={() => onDeleteRecent(i)} hitSlop={8}><X size={14} color="#9CA3AF" /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      {q ? (
        <>
          <Pressable onPress={() => onSelect(q)} className="flex-row items-center gap-2 px-3 py-3 border-b border-gray-100">
            <SearchIcon size={14} color="#7B0A0A" /><Text className="text-sm text-gray-800 dark:text-white">Search for &quot;{q}&quot;</Text>
          </Pressable>
          {items.map((s) => (
            <Pressable key={s.id} onPress={() => onSelect(s.name)} className="flex-row items-center gap-3 px-3 py-2">
              <View className="w-10 h-10 rounded-lg bg-gray-50 overflow-hidden"><Img src={s.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} /></View>
              <Text numberOfLines={1} className="flex-1 text-sm text-gray-700 dark:text-zinc-300">{s.name}</Text>
              <Text className="text-xs font-bold text-gray-900 dark:text-white">{formatPrice(s.price)}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </View>
  );
}

/**
 * Port of UserApp/pages/Search.jsx (the Search tab): search with suggestions,
 * recent searches and voice; sort; grid / list; filters for category, vendor,
 * price, rating and condition; 20 results a page, loading more on scroll. The
 * query and filters live in the URL, as on the web.
 */
export function Search() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { categories: storeCategories, initialize } = useCategoryStore();
  const [searchQuery, setSearchQuery] = useState(searchParams.get('q') || '');
  const [focused, setFocused] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState('grid');
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem('recentSearches') || '[]'); } catch { return []; } });
  const [vendors, setVendors] = useState([]);
  const [products, setProducts] = useState([]);
  const latestRequest = useRef(0);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, pages: 1, total: 0 });

  // A search is ranked by relevance unless the shopper picks another order.
  const sortBy = searchParams.get('sort') || (searchParams.get('q') ? 'relevance' : 'rating');
  const filters = useMemo(() => Object.fromEntries(FILTER_KEYS.map((k) => [k, searchParams.get(k) || ''])), [searchParams]);

  useEffect(() => { setSearchQuery(searchParams.get('q') || ''); }, [searchParams]);
  useEffect(() => { initialize(); }, [initialize]);
  useEffect(() => {
    api.get('/vendors/all', { params: { status: 'approved', page: 1, limit: 200 } })
      .then((res) => setVendors(((res?.data ?? res)?.vendors) || []))
      .catch(() => setVendors([]));
  }, []);

  const categories = useMemo(() => storeCategories.filter((c) => c.isActive !== false), [storeCategories]);

  const saveRecent = (q) => {
    if (!q.trim()) return;
    const next = [q, ...recent.filter((s) => s !== q)].slice(0, 5);
    setRecent(next);
    localStorage.setItem('recentSearches', JSON.stringify(next));
  };

  const setParams = (mutate) => {
    const next = new URLSearchParams(searchParams);
    mutate(next);
    setSearchParams(next);
  };

  const runSearch = (q) => {
    const t = String(q || '').trim();
    setSearchQuery(t);
    setFocused(false);
    if (t) saveRecent(t);
    setParams((p) => { if (t) p.set('q', t); else p.delete('q'); });
  };

  const voice = useVoiceSearch({ onResult: (text) => runSearch(text), onError: (msg) => toast.error(msg) });

  const fetchResults = useCallback(async (page = 1, append = false) => {
    const query = { page, limit: PAGE_SIZE, sort: sortBy || 'rating', channel: getChannelParam(useAuthStore.getState().user?.role) };
    const q = String(searchParams.get('q') || '').trim();
    if (q) query.q = q;
    FILTER_KEYS.forEach((k) => { if (filters[k]) query[k] = k === 'category' || k === 'vendor' ? normalizeId(filters[k]) : filters[k]; });
    // Older, slower responses must not overwrite the results of a newer search or filter.
    const requestId = ++latestRequest.current;
    if (append) setLoadingMore(true); else setLoading(true);
    try {
      const res = await api.get('/products', { params: query });
      if (requestId !== latestRequest.current) return;
      const payload = res?.data ?? res;
      const list = (payload?.products || []).map(normalizeProduct).filter((p) => p.id);
      setProducts((prev) => (append ? [...prev, ...list] : list));
      setPagination({ page: Number(payload?.page || page), pages: Number(payload?.pages || 1), total: Number(payload?.total || list.length) });
    } catch {
      if (!append && requestId === latestRequest.current) { setProducts([]); setPagination({ page: 1, pages: 1, total: 0 }); }
    } finally {
      if (append) setLoadingMore(false); else setLoading(false);
    }
  }, [searchParams, sortBy, filters]);

  useEffect(() => { fetchResults(1, false); }, [fetchResults]);

  const hasMore = pagination.page < pagination.pages;
  const loadMore = () => { if (!loadingMore && !loading && hasMore) fetchResults(pagination.page + 1, true); };
  const setFilter = (name, value) => setParams((p) => { if (value) p.set(name, String(value).trim()); else p.delete(name); });
  const clearFilters = () => setParams((p) => FILTER_KEYS.forEach((k) => p.delete(k)));
  const activeFilters = filters.minPrice || filters.maxPrice || filters.minRating || filters.category || filters.vendor;

  const renderItem = ({ item }) => (viewMode === 'grid'
    ? <View className="flex-1 p-1"><ProductCard product={item} /></View>
    : <View className="px-3 py-1.5"><ProductListItem product={item} /></View>);

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="bg-white dark:bg-zinc-950 px-4 pt-3 pb-3 border-b border-gray-100 dark:border-zinc-800 gap-3">
        <View className="flex-row items-center gap-2">
          <View className="flex-1 justify-center">
            <TextField
              icon={SearchIcon}
              value={searchQuery}
              onChangeText={setSearchQuery}
              onFocus={() => setFocused(true)}
              onSubmitEditing={() => runSearch(searchQuery)}
              returnKeyType="search"
              placeholder="Search products..."
              inputClassName="pr-10"
            />
            <Pressable onPress={voice.toggleListening} className="absolute right-3" accessibilityLabel="Voice search" hitSlop={8}>
              {voice.isListening ? <Spinner size={16} color="#7B0A0A" /> : <Mic size={18} color="#7B0A0A" />}
            </Pressable>
          </View>
          {focused ? <Pressable onPress={() => setFocused(false)}><Text className="text-sm font-semibold text-gray-600">Cancel</Text></Pressable> : null}
        </View>
        {!focused ? (
          <View className="flex-row items-center gap-2">
            <View className="flex-1"><Select value={sortBy} onChange={(v) => setParams((p) => p.set('sort', v))} options={searchParams.get('q') ? [{ value: 'relevance', label: 'Relevance' }, ...SORTS] : SORTS} title="Sort by" /></View>
            <Pressable onPress={() => setViewMode('list')} className={`p-2.5 rounded-xl border ${viewMode === 'list' ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'border-gray-200'}`}><List size={16} color={viewMode === 'list' ? '#FFFFFF' : '#374151'} /></Pressable>
            <Pressable onPress={() => setViewMode('grid')} className={`p-2.5 rounded-xl border ${viewMode === 'grid' ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'border-gray-200'}`}><Grid size={16} color={viewMode === 'grid' ? '#FFFFFF' : '#374151'} /></Pressable>
            <Pressable onPress={() => setShowFilters(true)} className={`flex-row items-center gap-1 px-3 py-2.5 rounded-xl border ${activeFilters ? 'border-[#7B0A0A] bg-red-50' : 'border-gray-200'}`}>
              <Filter size={14} color={activeFilters ? '#7B0A0A' : '#374151'} />
              <Text className={`text-xs font-bold ${activeFilters ? 'text-[#7B0A0A]' : 'text-gray-700'}`}>Filters</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      {focused ? (
        <ScrollView keyboardShouldPersistTaps="handled">
          <Suggestions
            query={searchQuery}
            onSelect={runSearch}
            recent={recent}
            onDeleteRecent={(i) => { const next = recent.filter((_, x) => x !== i); setRecent(next); localStorage.setItem('recentSearches', JSON.stringify(next)); }}
            onClearRecent={() => { setRecent([]); localStorage.removeItem('recentSearches'); }}
          />
        </ScrollView>
      ) : (
        <FlatList
          key={viewMode}
          data={products}
          numColumns={viewMode === 'grid' ? 2 : 1}
          keyExtractor={(p) => p.id}
          renderItem={renderItem}
          contentContainerStyle={{ padding: viewMode === 'grid' ? 6 : 0, paddingVertical: 8, paddingBottom: 24, flexGrow: 1 }}
          onEndReached={loadMore}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={!loading && products.length ? <Text className="text-xs text-gray-500 px-2 pb-2">{pagination.total} result{pagination.total !== 1 ? 's' : ''}{searchParams.get('q') ? ` for "${searchParams.get('q')}"` : ''}</Text> : null}
          ListEmptyComponent={loading ? (
            <View className="items-center py-20"><Spinner size={36} color="#7B0A0A" /></View>
          ) : (
            <View className="items-center py-20 px-6">
              <SearchIcon size={44} color="#D1D5DB" />
              <Text className="text-lg font-bold text-gray-800 dark:text-white mt-3">No products found</Text>
              <Text className="text-sm text-gray-500 text-center mt-1">Try a different search or remove some filters.</Text>
            </View>
          )}
          ListFooterComponent={loadingMore ? <View className="py-4 items-center"><Spinner size={22} color="#7B0A0A" /></View> : null}
        />
      )}

      <BottomSheet open={showFilters} onClose={() => setShowFilters(false)} title="Filters">
        <View className="gap-4">
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Category</Text>
            <Select value={filters.category} onChange={(v) => setFilter('category', v)} options={[{ value: '', label: 'All Categories' }, ...categories.map((c) => ({ value: String(c.id), label: c.name }))]} title="Category" />
          </View>
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Vendor</Text>
            <Select value={filters.vendor} onChange={(v) => setFilter('vendor', v)} options={[{ value: '', label: 'All Vendors' }, ...vendors.map((v) => ({ value: String(v._id || v.id), label: v.storeName || v.name }))]} title="Vendor" />
          </View>
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Price Range</Text>
            <View className="flex-row gap-2">
              <TextField className="flex-1" value={filters.minPrice} onChangeText={(t) => setFilter('minPrice', t)} placeholder="Min Price" keyboardType="number-pad" />
              <TextField className="flex-1" value={filters.maxPrice} onChangeText={(t) => setFilter('maxPrice', t)} placeholder="Max Price" keyboardType="number-pad" />
            </View>
          </View>
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Condition</Text>
            <Select value={filters.condition} onChange={(v) => setFilter('condition', v)} options={CONDITIONS} title="Condition" />
          </View>
          <View>
            <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Minimum Rating</Text>
            <View className="flex-row flex-wrap gap-2">
              {[4, 3, 2, 1].map((r) => <RadioChip key={r} label={`${r}+ Stars`} checked={filters.minRating === String(r)} onPress={() => setFilter('minRating', String(r))} />)}
            </View>
          </View>
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={clearFilters} className="flex-1 py-3 bg-gray-200 rounded-xl flex-row items-center justify-center gap-1"><Trash2 size={13} color="#374151" /><Text className="text-gray-700 font-semibold text-sm">Clear All</Text></Pressable>
            <Pressable onPress={() => setShowFilters(false)} className="flex-1 py-3 bg-[#7B0A0A] rounded-xl items-center"><Text className="text-white font-semibold text-sm">Show Results</Text></Pressable>
          </View>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default Search;
