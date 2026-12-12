import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import { Copy, Tag } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';

const discountLabel = (c) => {
  if (c.type === 'percentage') return `${c.value}% OFF`;
  if (c.type === 'fixed') return `${formatPrice(c.value)} OFF`;
  return 'Free Shipping';
};

const formatDay = (date) => new Date(date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });

/** Port of UserApp/components/MyCoupons: the promo codes this customer can use right now. */
export function MyCoupons() {
  const navigate = useNavigate();
  const [coupons, setCoupons] = useState([]);
  const [status, setStatus] = useState('loading');

  const load = useCallback(async () => {
    setStatus('loading');
    try {
      const res = await api.get('/coupons/available', { skipErrorToast: true });
      const payload = res?.data ?? res;
      setCoupons(Array.isArray(payload) ? payload : []);
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const copy = (code) => { Clipboard.setString(code); toast.success(`Coupon ${code} copied`); };

  if (status === 'loading') return <View className="items-center py-10"><Text className="text-sm text-gray-500">Loading your coupons...</Text></View>;

  if (status === 'error') {
    return (
      <View className="items-center py-10 gap-3">
        <Text className="text-sm text-gray-500">Could not load your coupons.</Text>
        <Pressable onPress={load}><Text className="text-sm font-bold text-[#7B0A0A]">Try again</Text></Pressable>
      </View>
    );
  }

  if (!coupons.length) {
    return (
      <View className="items-center py-10 gap-3">
        <Text className="text-sm text-gray-500">No coupons are available right now.</Text>
        <Pressable onPress={() => navigate('/offers')}><Text className="text-sm font-bold text-[#7B0A0A]">See products on offer</Text></Pressable>
      </View>
    );
  }

  return (
    <View className="gap-3">
      {coupons.map((c) => (
        <View key={c._id || c.code} className="rounded-2xl border border-gray-200 bg-white dark:bg-zinc-900 p-4">
          <View className="flex-row items-center gap-2">
            <Tag size={14} color="#7B0A0A" />
            <Text className="text-base font-black text-[#7B0A0A]">{discountLabel(c)}</Text>
          </View>
          {c.name ? <Text className="text-sm font-bold text-gray-800 dark:text-white mt-1">{c.name}</Text> : null}
          {c.minOrderValue > 0 ? <Text className="text-xs text-gray-500 mt-1">Minimum order: {formatPrice(c.minOrderValue)}</Text> : null}
          {c.type === 'percentage' && c.maxDiscount > 0 ? <Text className="text-xs text-gray-500">Maximum discount: {formatPrice(c.maxDiscount)}</Text> : null}
          <Text className="text-xs text-gray-500">{c.expiresAt ? `Valid till ${formatDay(c.expiresAt)}` : 'No expiry date'}</Text>
          <View className="mt-3 flex-row items-center justify-between rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-2">
            <Text className="text-sm font-bold text-gray-800 tracking-wider">{c.code}</Text>
            <Pressable onPress={() => copy(c.code)} className="flex-row items-center gap-1 px-2 py-1">
              <Copy size={12} color="#7B0A0A" />
              <Text className="text-xs font-bold text-[#7B0A0A]">Copy</Text>
            </Pressable>
          </View>
        </View>
      ))}
      <Text className="text-xs text-gray-500">Enter the code at checkout to get the discount.</Text>
    </View>
  );
}
