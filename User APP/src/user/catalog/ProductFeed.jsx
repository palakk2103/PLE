import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { Grid, List } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { TextField, Select } from '../../kit/form';
import ProductCard from '../../shared/components/ProductCard';
import ProductListItem from '../../shared/components/ProductListItem';

/**
 * The web catalogue pages (category, brand, seller, deals...) show a grid or
 * list of products, 10 at a time with "Load more" (useInfiniteScroll). This is
 * that list: products arrive whole, more are revealed as the list scrolls.
 */
export function ProductFeed({ products = [], viewMode = 'grid', loading = false, header = null, empty = null, pageSize = 10, contentPadding = 12, cardProps = {}, ...rest }) {
  const [shown, setShown] = useState(pageSize);
  useEffect(() => { setShown(pageSize); }, [products, pageSize]);
  const data = products.slice(0, shown);
  const hasMore = shown < products.length;
  const grid = viewMode === 'grid';
  return (
    <FlatList
      key={viewMode}
      data={loading ? [] : data}
      numColumns={grid ? 2 : 1}
      keyExtractor={(p, i) => String(p.id || p._id || i)}
      renderItem={({ item }) => (grid
        ? <View className="flex-1 p-1" style={{ maxWidth: '50%' }}><ProductCard product={item} {...cardProps} /></View>
        : <View className="px-1 py-1.5"><ProductListItem product={item} {...cardProps} /></View>)}
      contentContainerStyle={{ padding: contentPadding, paddingBottom: 40, flexGrow: 1 }}
      onEndReached={() => { if (hasMore) setShown((s) => s + pageSize); }}
      onEndReachedThreshold={0.5}
      ListHeaderComponent={header}
      ListEmptyComponent={loading ? (
        <View className="items-center py-16"><Spinner size={40} color="#7B0A0A" /><Text className="text-gray-500 font-semibold text-sm mt-4">Loading products...</Text></View>
      ) : empty}
      ListFooterComponent={hasMore ? <View className="py-4 items-center"><Spinner size={20} color="#7B0A0A" /></View> : null}
      {...rest}
    />
  );
}

/** The web's list / grid toggle (FiList, FiGrid). */
export function ViewToggle({ viewMode, onChange }) {
  return (
    <View className="flex-row items-center bg-gray-100 rounded-lg p-1">
      {[['list', List], ['grid', Grid]].map(([mode, Icon]) => (
        <Pressable key={mode} onPress={() => onChange(mode)} className={`p-1.5 rounded ${viewMode === mode ? 'bg-white' : ''}`} accessibilityLabel={`${mode} view`}>
          <Icon size={17} color={viewMode === mode ? '#7B0A0A' : '#4B5563'} />
        </Pressable>
      ))}
    </View>
  );
}

/** Min/max price and minimum rating, as in the web's filter dropdowns. `extra` goes on top (e.g. a category switcher). */
export function PriceRatingFilters({ open, onClose, filters, onChange, onClear, extra = null, showRating = true }) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Filters"
      footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={onClear} className="flex-1 py-3 bg-gray-200 rounded-xl items-center"><Text className="text-gray-700 font-semibold text-sm">Clear All</Text></Pressable>
          <Pressable onPress={onClose} className="flex-1 py-3 bg-[#7B0A0A] rounded-xl items-center"><Text className="text-white font-semibold text-sm">Apply Filters</Text></Pressable>
        </View>
      )}
    >
      <View className="gap-4">
        {extra}
        <View>
          <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Price Range</Text>
          <View className="flex-row gap-2">
            <View className="flex-1"><TextField value={filters.minPrice} onChangeText={(v) => onChange('minPrice', v)} keyboardType="number-pad" placeholder="Min Price" /></View>
            <View className="flex-1"><TextField value={filters.maxPrice} onChangeText={(v) => onChange('maxPrice', v)} keyboardType="number-pad" placeholder="Max Price" /></View>
          </View>
        </View>
        {showRating ? <View>
          <Text className="font-semibold text-gray-700 mb-1.5 text-xs">Minimum Rating</Text>
          <View className="gap-1">
            {[4, 3, 2, 1].map((r) => {
              const on = filters.minRating === String(r);
              return (
                <Pressable key={r} onPress={() => onChange('minRating', on ? '' : String(r))} className="flex-row items-center gap-2 p-1.5">
                  <View className={`w-4 h-4 rounded-full border-2 items-center justify-center ${on ? 'border-[#7B0A0A]' : 'border-gray-300'}`}>{on ? <View className="w-2 h-2 rounded-full bg-[#7B0A0A]" /> : null}</View>
                  <Text className="text-sm text-gray-700">{r}+ Stars</Text>
                </Pressable>
              );
            })}
          </View>
        </View> : null}
      </View>
    </BottomSheet>
  );
}

/** Client-side price/rating/name filter the web pages apply to their fetched list. */
export function applyPriceRating(list, filters, query = '') {
  let out = list;
  const q = query.trim().toLowerCase();
  if (q) out = out.filter((p) => String(p.name || '').toLowerCase().includes(q));
  if (filters.minPrice) out = out.filter((p) => p.price >= parseFloat(filters.minPrice));
  if (filters.maxPrice) out = out.filter((p) => p.price <= parseFloat(filters.maxPrice));
  if (filters.minRating) out = out.filter((p) => p.rating >= parseFloat(filters.minRating));
  return out;
}

export { Select };
