import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { ArrowLeft, Search } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { normalizeBrand } from '../home/catalog';

/** Port of UserApp/pages/Brands.jsx (/brands): every brand, with a name search. */
export function Brands() {
  const navigate = useNavigate();
  const [brands, setBrands] = useState([]);
  const [status, setStatus] = useState('loading');
  const [query, setQuery] = useState('');

  const load = () => {
    setStatus('loading');
    api.get('/brands/all')
      .then((res) => {
        const list = res?.data ?? res;
        setBrands(Array.isArray(list) ? list.map(normalizeBrand) : []);
        setStatus('ready');
      })
      .catch(() => setStatus('error'));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? brands.filter((b) => b.name.toLowerCase().includes(q)) : brands;
  }, [brands, query]);

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-3">
        <View className="flex-row items-center gap-3 mb-3">
          <Pressable onPress={() => navigate(-1)} accessibilityLabel="Go back" className="p-1.5">
            <ArrowLeft size={20} color="#7B0A0A" />
          </Pressable>
          <Text className="text-xl font-black text-gray-900 dark:text-white">All Brands</Text>
        </View>
        <View className="flex-row items-center gap-2 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-[#111] px-3 mb-3">
          <Search size={16} color="#9CA3AF" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search brands"
            placeholderTextColor="#9CA3AF"
            accessibilityLabel="Search brands"
            className="flex-1 py-2.5 text-sm text-gray-900 dark:text-white"
          />
        </View>

        {status === 'loading' ? <View className="py-10 items-center"><Spinner size={28} color="#7B0A0A" /></View> : null}
        {status === 'error' ? (
          <View className="py-10 items-center">
            <Text className="text-gray-600 mb-3">Could not load brands.</Text>
            <Pressable onPress={load} className="rounded-xl bg-[#7B0A0A] px-5 py-2.5"><Text className="text-sm font-bold text-white">Try again</Text></Pressable>
          </View>
        ) : null}
        {status === 'ready' && !shown.length ? (
          <Text className="py-10 text-center text-gray-500">{brands.length ? 'No brand matches that name.' : 'No brands yet.'}</Text>
        ) : null}
        {status === 'ready' && shown.length ? (
          <View className="flex-row flex-wrap">
            {shown.map((b) => (
              <Pressable key={b.id} onPress={() => navigate(`/brand/${b.id}`)} className="w-1/3 p-1.5 items-center">
                <View className="w-full aspect-square rounded-2xl bg-white border border-gray-100 dark:border-[#7B0A0A]/30 p-3 items-center justify-center">
                  {b.logo ? <Img src={b.logo} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : (
                    <Text className="text-3xl font-black text-gray-400">{String(b.name || '?').charAt(0).toUpperCase()}</Text>
                  )}
                </View>
                <Text numberOfLines={1} className="mt-1.5 text-xs font-bold text-gray-800 dark:text-white text-center">{b.name}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
