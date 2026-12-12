import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Filter, Search, X } from 'lucide-react-native';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { TextField } from '../../kit/form';
import api from '../../shared/utils/api';
import ProductCard from '../../shared/components/ProductCard';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { normalizeId, normalizeProduct } from '../home/catalog';
import { applyPriceRating } from './ProductFeed';

const NO_FILTERS = { minPrice: '', maxPrice: '', minRating: '' };

/** Port of UserApp/pages/RefurbishedCatalog.jsx (/refurbished-categories): category rail + refurbished products. */
export function RefurbishedCatalog() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { categories, initialize, getCategoriesByParent, getRootCategories } = useCategoryStore();
  const initialCategoryId = searchParams.get('category') || null;
  const [refurbCats, setRefurbCats] = useState(new Set());
  const [selectedCategoryId, setSelectedCategoryId] = useState(initialCategoryId);
  const [selectedSub, setSelectedSub] = useState(null);
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [feed, setFeed] = useState([]);
  const [fetching, setFetching] = useState(true);

  useEffect(() => { initialize(); }, [initialize]);
  useEffect(() => {
    (async () => {
      try {
        const res = await api.get('/products', { params: { condition: 'refurbished', limit: 200 } });
        const products = (res?.data ?? res)?.products || [];
        const ids = new Set();
        products.forEach((p) => {
          if (p.categoryId) ids.add(normalizeId(typeof p.categoryId === 'object' ? p.categoryId._id : p.categoryId));
          if (p.category) ids.add(normalizeId(typeof p.category === 'object' ? p.category._id : p.category));
        });
        setRefurbCats(ids);
      } catch { /* the rail falls back to flagged categories */ }
    })();
  }, [categories]);

  // Root categories that are refurbished, hold refurbished subcategories or refurbished products.
  const roots = useMemo(() => getRootCategories().filter((cat) => {
    if (cat.isActive === false) return false;
    if (cat.isRefurbishedCategory === true) return true;
    const subs = getCategoriesByParent(cat.id || cat._id);
    if (refurbCats.has(normalizeId(cat.id)) || subs.some((s) => refurbCats.has(normalizeId(s.id)))) return true;
    if (subs.some((s) => s.isActive !== false && s.isRefurbishedCategory === true)) return true;
    return normalizeId(cat.id) === normalizeId(initialCategoryId);
  }), [categories, getRootCategories, getCategoriesByParent, initialCategoryId, refurbCats]); // eslint-disable-line react-hooks/exhaustive-deps

  const subcategories = useMemo(() => {
    if (!selectedCategoryId) return [];
    const parent = categories.find((c) => normalizeId(c.id) === normalizeId(selectedCategoryId));
    const parentRefurb = parent?.isRefurbishedCategory === true;
    return getCategoriesByParent(selectedCategoryId).filter((c) => c.isActive !== false && (parentRefurb || c.isRefurbishedCategory === true));
  }, [selectedCategoryId, categories, getCategoriesByParent]);

  useEffect(() => {
    if (!roots.length) return;
    if (!selectedCategoryId || !roots.some((c) => normalizeId(c.id) === normalizeId(selectedCategoryId))) setSelectedCategoryId(roots[0].id);
  }, [roots, selectedCategoryId]);
  useEffect(() => { setSelectedSub(subcategories.length ? subcategories[0].id : null); }, [selectedCategoryId, subcategories]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const target = normalizeId(selectedSub || selectedCategoryId);
      if (!target) { setFeed([]); setFetching(false); return; }
      setFetching(true);
      try {
        const res = await api.get('/products', { params: { category: target, condition: 'refurbished', page: 1, limit: 200, sort: 'newest' } });
        const products = (res?.data ?? res)?.products || [];
        if (!cancelled) setFeed(products.map(normalizeProduct).filter((p) => p.id));
      } catch { if (!cancelled) setFeed([]); } finally { if (!cancelled) setFetching(false); }
    })();
    return () => { cancelled = true; };
  }, [selectedCategoryId, selectedSub]);

  const products = useMemo(() => (selectedCategoryId ? applyPriceRating(feed, filters, query) : []), [selectedCategoryId, feed, filters, query]);
  const active = Boolean(filters.minPrice || filters.maxPrice || filters.minRating);
  const selected = roots.find((c) => normalizeId(c.id) === normalizeId(selectedCategoryId));

  return (
    <Screen className="bg-white dark:bg-black">
      <View className="bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 px-4 py-3">
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-lg font-bold text-gray-800 dark:text-white" numberOfLines={1}>{selected ? selected.name : 'Refurbished Store'}</Text>
            <Text className="text-[10px] text-gray-500">{products.length} refurbished item{products.length !== 1 ? 's' : ''} available</Text>
          </View>
          <Pressable onPress={() => setShowFilters(!showFilters)} className={`p-2 rounded-full ${showFilters ? 'bg-gray-100' : ''}`} accessibilityLabel="Filters"><Filter size={20} color={active ? '#7B0A0A' : '#374151'} /></Pressable>
        </View>
        {showFilters ? (
          <View className="mt-3 p-3 bg-gray-50 rounded-xl border border-gray-200 gap-2">
            <View className="flex-row gap-3">
              <View className="flex-1"><Text className="text-xs font-semibold text-gray-600 mb-1">Min Price</Text><TextField value={filters.minPrice} onChangeText={(v) => setFilters((f) => ({ ...f, minPrice: v }))} keyboardType="number-pad" placeholder="Min Price" /></View>
              <View className="flex-1"><Text className="text-xs font-semibold text-gray-600 mb-1">Max Price</Text><TextField value={filters.maxPrice} onChangeText={(v) => setFilters((f) => ({ ...f, maxPrice: v }))} keyboardType="number-pad" placeholder="Max Price" /></View>
            </View>
            {active ? <Pressable onPress={() => setFilters(NO_FILTERS)}><Text className="text-xs font-bold text-[#7B0A0A] underline">Clear Filters</Text></Pressable> : null}
          </View>
        ) : null}
        <View className="mt-3 justify-center">
          <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search in refurbished..." inputClassName="pr-9" />
          {query ? <Pressable onPress={() => setQuery('')} className="absolute right-3" hitSlop={6}><X size={14} color="#9CA3AF" /></Pressable> : null}
        </View>
      </View>

      <View className="flex-1 flex-row">
        <ScrollView style={{ width: 84, flexGrow: 0 }} className="bg-gray-50 border-r border-gray-200">
          {roots.map((cat) => {
            const on = normalizeId(cat.id) === normalizeId(selectedCategoryId);
            return (
              <Pressable key={cat.id} onPress={() => setSelectedCategoryId(cat.id)} className={`px-2 py-4 items-center gap-1 ${on ? 'bg-white' : ''}`}>
                <View className={`w-12 h-12 rounded-xl overflow-hidden bg-gray-100 ${on ? 'border-2 border-[#7B0A0A]' : ''}`}><Img src={cat.image} className="w-full h-full" /></View>
                <Text className={`text-[10px] font-semibold text-center leading-tight ${on ? 'text-[#7B0A0A]' : 'text-gray-700'}`}>{cat.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <FlatList
          style={{ flex: 1 }}
          data={fetching ? [] : products}
          numColumns={2}
          keyExtractor={(p) => p.id}
          renderItem={({ item }) => <View className="flex-1 p-1.5" style={{ maxWidth: '50%' }}><ProductCard product={item} /></View>}
          contentContainerStyle={{ padding: 6, paddingBottom: 40, flexGrow: 1 }}
          ListHeaderComponent={subcategories.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12, paddingHorizontal: 6 }} className="border-b border-gray-100 mb-3">
              {subcategories.map((sub) => {
                const on = normalizeId(selectedSub) === normalizeId(sub.id);
                return (
                  <Pressable key={sub.id} onPress={() => setSelectedSub(sub.id)} className={`px-3 py-1 rounded-lg border ${on ? 'bg-[#7B0A0A] border-transparent' : 'bg-gray-50 border-gray-200'}`}>
                    <Text className={`text-xs font-semibold ${on ? 'text-white' : 'text-gray-600'}`}>{sub.name}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}
          ListEmptyComponent={fetching ? <View className="items-center justify-center h-48"><Spinner size={30} color="#7B0A0A" /></View> : (
            <Text className="text-center text-sm text-gray-500 font-medium py-12">No refurbished items found in this section.</Text>
          )}
        />
      </View>
    </Screen>
  );
}

export default RefurbishedCatalog;
