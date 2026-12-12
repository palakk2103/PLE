import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ArrowLeft, Filter, Search, X, Tag } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { normalizeBrand, normalizeProduct } from '../home/catalog';
import { ProductFeed, ViewToggle, PriceRatingFilters, applyPriceRating, Select } from './ProductFeed';

export const SORTS = [
  { value: 'newest', label: 'Newest' }, { value: 'popular', label: 'Most Popular' }, { value: 'rating', label: 'Top Rated' },
  { value: 'price-asc', label: 'Price: Low to High' }, { value: 'price-desc', label: 'Price: High to Low' },
];
export function sortProducts(products = [], sortBy = 'newest') {
  const list = [...products];
  switch (sortBy) {
    case 'price-asc': return list.sort((a, b) => Number(a?.price || 0) - Number(b?.price || 0));
    case 'price-desc': return list.sort((a, b) => Number(b?.price || 0) - Number(a?.price || 0));
    case 'rating': return list.sort((a, b) => Number(b?.rating || 0) - Number(a?.rating || 0));
    case 'popular': return list.sort((a, b) => Number(b?.reviewCount || 0) - Number(a?.reviewCount || 0));
    default: return list.sort((a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime());
  }
}
const NO_FILTERS = { minPrice: '', maxPrice: '', minRating: '' };

/** Port of UserApp/pages/Brand.jsx (/brand/:id): every page of the brand's products, sorted and filtered here. */
export function Brand() {
  const { id } = useParams();
  const navigate = useNavigate();
  const brandId = String(id ?? '').trim();
  const [brand, setBrand] = useState(null);
  const [all, setAll] = useState([]);
  const [resolving, setResolving] = useState(true);
  const [showFilters, setShowFilters] = useState(false);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('grid');
  const [sortBy, setSortBy] = useState('rating');
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!brandId) { setBrand(null); setAll([]); setResolving(false); return; }
      setResolving(true);
      try {
        const [brandsRes, productsRes] = await Promise.all([
          api.get('/brands/all'),
          api.get('/products', { params: { brand: brandId, page: 1, limit: 100, sort: sortBy } }),
        ]);
        if (!active) return;
        const brands = Array.isArray(brandsRes?.data ?? brandsRes) ? (brandsRes?.data ?? brandsRes).map(normalizeBrand) : [];
        const payload = productsRes?.data ?? productsRes;
        const items = Array.isArray(payload?.products) ? [...payload.products] : [];
        const pages = Math.max(1, Number(payload?.pages || 1));
        for (let page = 2; page <= pages; page += 1) {
          const next = await api.get('/products', { params: { brand: brandId, page, limit: 100, sort: sortBy } });
          const np = next?.data ?? next;
          if (Array.isArray(np?.products)) items.push(...np.products);
        }
        if (!active) return;
        setBrand(brands.find((b) => String(b.id) === brandId) || null);
        setAll(items.map(normalizeProduct));
      } catch {
        if (active) { setBrand(null); setAll([]); }
      } finally { if (active) setResolving(false); }
    })();
    return () => { active = false; };
  }, [brandId, sortBy]);

  const products = useMemo(() => sortProducts(applyPriceRating(all, filters, query), sortBy), [all, filters, query, sortBy]);
  const active = filters.minPrice || filters.maxPrice || filters.minRating;

  if (resolving && !brand) return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={30} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading brand...</Text></Screen>;
  if (!brand) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-4">Brand Not Found</Text>
        <Pressable onPress={() => navigate('/home')} className="bg-green-600 px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Go Back Home</Text></Pressable>
      </Screen>
    );
  }

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-3 py-3 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-2">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100"><Img src={brand.logo} className="w-full h-full" resizeMode="contain" /></View>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white" numberOfLines={1}>{brand.name}</Text>
          <View className="flex-row items-center bg-gray-100 rounded-xl px-2.5 mt-1">
            <Search size={12} color="#9CA3AF" />
            <TextInput value={query} onChangeText={setQuery} placeholder="Search in brand..." placeholderTextColor="#9CA3AF" className="flex-1 py-1.5 pl-2 text-xs text-gray-800" />
            {query ? <Pressable onPress={() => setQuery('')} hitSlop={6}><X size={12} color="#9CA3AF" /></Pressable> : null}
          </View>
          <Text className="text-[10px] text-gray-500 mt-1">{products.length} product{products.length !== 1 ? 's' : ''} available</Text>
        </View>
        <View className="items-end gap-2">
          <ViewToggle viewMode={viewMode} onChange={setViewMode} />
          <Pressable onPress={() => setShowFilters(true)} className="p-2 rounded-xl border border-gray-200" accessibilityLabel="Filters"><Filter size={18} color={active ? '#2563EB' : '#4B5563'} /></Pressable>
        </View>
      </View>

      <ProductFeed
        products={products}
        viewMode={viewMode}
        loading={resolving}
        empty={(
          <View className="items-center py-12">
            <Tag size={56} color="#D1D5DB" />
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2 mt-4">No products found</Text>
            <Text className="text-gray-600 text-center">There are no products available for this brand at the moment.</Text>
          </View>
        )}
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

export default Brand;
