import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { ArrowLeft, Search } from 'lucide-react-native';
import { useSafeBack } from '../../shared/hooks/useSafeBack';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField } from '../../kit/form';
import api from '../../shared/utils/api';
import { normalizeVendor } from '../home/catalog';
import { VendorCard } from '../home/HomeSections';

/** Port of UserApp/pages/AllSellers.jsx (/sellers). */
export function AllSellers() {
  const back = useSafeBack('/home');
  const [vendors, setVendors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get('/vendors/all', { params: { status: 'approved', page: 1, limit: 500 } });
        const payload = res?.data ?? res;
        if (!cancelled) setVendors((Array.isArray(payload?.vendors) ? payload.vendors : []).map(normalizeVendor).filter((v) => v.id));
      } catch { if (!cancelled) setVendors([]); } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? vendors.filter((v) => (v.storeName || v.name || '').toLowerCase().includes(q)) : vendors;
  }, [vendors, query]);

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <FlatList
        data={loading ? [] : filtered}
        keyExtractor={(v) => v.id}
        numColumns={2}
        columnWrapperStyle={{ gap: 12, justifyContent: 'center' }}
        contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 40 }}
        renderItem={({ item }) => <VendorCard vendor={item} />}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={(
          <View className="gap-4 mb-1">
            <View className="flex-row items-center gap-3">
              <Pressable onPress={back} className="p-2 rounded-full" accessibilityLabel="Back"><ArrowLeft size={20} color="#1F2937" /></Pressable>
              <View>
                <Text className="text-xl font-bold text-gray-800 dark:text-white">All Shops</Text>
                <Text className="text-xs text-gray-600 dark:text-[#888888]">{filtered.length} registered {filtered.length === 1 ? 'shop' : 'shops'}</Text>
              </View>
            </View>
            <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search shops" />
          </View>
        )}
        ListEmptyComponent={<Text className="text-center text-sm text-gray-500 py-10">{loading ? 'Loading shops...' : 'No shops found'}</Text>}
      />
    </Screen>
  );
}

export default AllSellers;
