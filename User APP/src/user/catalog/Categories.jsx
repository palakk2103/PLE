import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Filter, X, Search } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { TextField, RadioChip } from '../../kit/form';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { categories as fallbackCategories } from '../../data/categories';
import { ProductGrid } from '../home/HomeSections';
import { normalizeProduct, normalizeId } from '../home/catalog';

/**
 * Port of UserApp/pages/categories.jsx (the Categories tab): the category rail
 * on the left, that category's products (with its sub-category chips) on the
 * right, search within the category and price / rating filters.
 */
export function Categories() {
  const navigate = useNavigate();
  const { categories, initialize, getCategoriesByParent, getRootCategories } = useCategoryStore();
  useEffect(() => { initialize(); }, [initialize]);

  const rootCategories = useMemo(() => {
    const roots = getRootCategories().filter((c) => c.isActive !== false);
    return roots.map((cat) => {
      const fb = fallbackCategories.find((fc) => normalizeId(fc.id) === normalizeId(cat.id) || fc.name?.toLowerCase() === cat.name?.toLowerCase());
      return fb ? { ...fb, ...cat, image: cat.image || fb.image } : cat;
    });
  }, [categories, getRootCategories]);

  const [selectedCategoryId, setSelectedCategoryId] = useState(null);
  const [selectedSub, setSelectedSub] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState({ minPrice: '', maxPrice: '', minRating: '' });
  const [feed, setFeed] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!rootCategories.length) return;
    if (!selectedCategoryId || !rootCategories.some((c) => normalizeId(c.id) === normalizeId(selectedCategoryId))) {
      setSelectedCategoryId(rootCategories[0].id);
    }
  }, [rootCategories, selectedCategoryId]);
  useEffect(() => { setSelectedSub(null); }, [selectedCategoryId]);

  const subcategories = useMemo(() => (selectedCategoryId ? getCategoriesByParent(selectedCategoryId).filter((c) => c.isActive !== false) : []),
    [selectedCategoryId, categories, getCategoriesByParent]);

  useEffect(() => {
    let cancelled = false;
    const target = normalizeId(selectedSub && selectedSub !== 'all' ? selectedSub : selectedCategoryId);
    if (!target) { setFeed([]); setLoading(false); return undefined; }
    setLoading(true);
    api.get('/products', { params: { category: target, page: 1, limit: 200, sort: 'newest' } })
      .then((res) => {
        const payload = res?.data ?? res;
        if (!cancelled) setFeed((Array.isArray(payload?.products) ? payload.products : []).map(normalizeProduct).filter((p) => p.id));
      })
      .catch(() => { if (!cancelled) setFeed([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [selectedCategoryId, selectedSub]);

  const products = useMemo(() => {
    let list = [...feed];
    if (searchQuery) list = list.filter((p) => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
    if (filters.minPrice) list = list.filter((p) => p.price >= parseFloat(filters.minPrice));
    if (filters.maxPrice) list = list.filter((p) => p.price <= parseFloat(filters.maxPrice));
    if (filters.minRating) list = list.filter((p) => p.rating >= parseFloat(filters.minRating));
    return list;
  }, [feed, searchQuery, filters]);

  const selected = rootCategories.find((c) => normalizeId(c.id) === normalizeId(selectedCategoryId));
  const hasFilters = filters.minPrice || filters.maxPrice || filters.minRating;

  if (!rootCategories.length) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-4">
          <Text className="text-6xl mb-4">📦</Text>
          <Text className="text-xl font-bold text-gray-800 mb-2">No Categories Available</Text>
          <Text className="text-gray-600 text-center">There are no categories to display at the moment.</Text>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {selected ? (
        <View className="bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 px-4 py-3">
          <View className="flex-row items-center gap-2">
            <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
            <View className="flex-1">
              <Text className="text-lg font-bold text-gray-800 dark:text-white">{selected.name}</Text>
              <Text className="text-[10px] text-gray-500">{products.length} product{products.length !== 1 ? 's' : ''} available</Text>
            </View>
            <Pressable onPress={() => setShowFilters(true)} className={`p-2 rounded-full ${showFilters ? 'bg-gray-100' : ''}`} accessibilityLabel="Filters">
              <Filter size={20} color={hasFilters ? '#7B0A0A' : '#374151'} />
            </Pressable>
          </View>
          <View className="mt-3 justify-center">
            <TextField icon={Search} value={searchQuery} onChangeText={setSearchQuery} placeholder="Search in category..." inputClassName="py-2 border" />
            {searchQuery ? (
              <Pressable onPress={() => setSearchQuery('')} className="absolute right-3.5 p-1"><X size={14} color="#9CA3AF" /></Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      <View className="flex-1 flex-row">
        <ScrollView className="w-20 bg-gray-50 dark:bg-zinc-900 border-r border-gray-200 dark:border-zinc-800 flex-grow-0" contentContainerStyle={{ paddingBottom: 40 }}>
          {rootCategories.map((c) => {
            const on = normalizeId(c.id) === normalizeId(selectedCategoryId);
            return (
              <Pressable key={c.id} onPress={() => setSelectedCategoryId(c.id)} className={`w-20 px-2 py-3 items-center gap-1.5 ${on ? 'bg-white dark:bg-zinc-950' : ''}`}>
                <View className={`w-12 h-12 rounded-xl overflow-hidden bg-gray-100 ${on ? 'border-2 border-[#7B0A0A]' : ''}`}>
                  <Img src={c.image} style={{ width: '100%', height: '100%' }} fallback={<View className="flex-1 items-center justify-center"><Text className="text-xs font-bold text-gray-400">{c.name?.charAt(0)}</Text></View>} />
                </View>
                <Text className={`text-[10px] font-semibold text-center leading-tight ${on ? 'text-[#7B0A0A]' : 'text-gray-700 dark:text-zinc-300'}`}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView className="flex-1 bg-white dark:bg-black" contentContainerStyle={{ paddingBottom: 24 }}>
          {subcategories.length ? (
            <View className="mb-3 pb-3 border-b border-gray-200 dark:border-zinc-800">
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingHorizontal: 8, paddingTop: 8 }}>
                <Pressable onPress={() => setSelectedSub(null)} className={`px-3 py-1 rounded-lg border ${!selectedSub ? 'bg-white border-red-300' : 'bg-gray-50 border-gray-200'}`}>
                  <Text className={`text-xs ${!selectedSub ? 'text-[#7B0A0A] font-bold' : 'text-gray-600 font-semibold'}`}>All {selected?.name || ''}</Text>
                </Pressable>
                {subcategories.map((s) => {
                  const on = normalizeId(selectedSub) === normalizeId(s.id);
                  return (
                    <Pressable key={s.id} onPress={() => setSelectedSub(s.id)} className={`px-2.5 py-1 rounded-lg border ${on ? 'bg-white border-red-200' : 'bg-gray-50 border-gray-200'}`}>
                      <Text className={`text-xs ${on ? 'text-[#7B0A0A] font-bold' : 'text-gray-600 font-medium'}`}>{s.name}</Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}

          {loading ? (
            <View className="items-center justify-center py-16 gap-4">
              <Spinner size={40} color="#7B0A0A" />
              <Text className="text-gray-500 font-semibold text-sm">Loading products...</Text>
            </View>
          ) : products.length === 0 ? (
            <View className="items-center py-12 px-4">
              <Text className="text-6xl mb-4">📦</Text>
              <Text className="text-lg font-bold text-gray-800 dark:text-white mb-2">No products found</Text>
              <Text className="text-sm text-gray-600 text-center">There are no products available in this category at the moment.</Text>
            </View>
          ) : (
            <View className="p-1"><ProductGrid products={products} gap={6} /></View>
          )}
        </ScrollView>
      </View>

      <BottomSheet open={showFilters} onClose={() => setShowFilters(false)} title="Filters">
        <View className="gap-4">
          <View>
            <Text className="font-semibold text-gray-700 mb-2 text-xs">Price Range</Text>
            <View className="flex-row gap-2">
              <TextField className="flex-1" value={filters.minPrice} onChangeText={(t) => setFilters((f) => ({ ...f, minPrice: t }))} placeholder="Min Price" keyboardType="number-pad" />
              <TextField className="flex-1" value={filters.maxPrice} onChangeText={(t) => setFilters((f) => ({ ...f, maxPrice: t }))} placeholder="Max Price" keyboardType="number-pad" />
            </View>
          </View>
          <View>
            <Text className="font-semibold text-gray-700 mb-2 text-xs">Minimum Rating</Text>
            <View className="flex-row flex-wrap gap-2">
              {[4, 3, 2, 1].map((r) => (
                <RadioChip key={r} label={`${r}+ Stars`} checked={filters.minRating === String(r)} onPress={() => setFilters((f) => ({ ...f, minRating: String(r) }))} />
              ))}
            </View>
          </View>
          <View className="flex-row gap-2 pt-2">
            <Pressable onPress={() => setFilters({ minPrice: '', maxPrice: '', minRating: '' })} className="flex-1 py-3 bg-gray-200 rounded-xl items-center"><Text className="text-gray-700 font-semibold text-sm">Clear All</Text></Pressable>
            <Pressable onPress={() => setShowFilters(false)} className="flex-1 py-3 bg-[#7B0A0A] rounded-xl items-center"><Text className="text-white font-semibold text-sm">Apply Filters</Text></Pressable>
          </View>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default Categories;
