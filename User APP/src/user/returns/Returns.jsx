import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ArrowLeft, Filter, IndianRupee } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { useReturnStore } from '../../shared/store/returnStore';
import { formatPrice } from '../../shared/utils/helpers';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Returns' }, { value: 'request_submitted', label: 'Request Submitted' },
  { value: 'under_review', label: 'Under Review' }, { value: 'approved', label: 'Approved' }, { value: 'rejected', label: 'Rejected' },
  { value: 'pickup_scheduled', label: 'Pickup Scheduled' }, { value: 'picked_up', label: 'Picked Up' },
  { value: 'refund_initiated', label: 'Refund Initiated' }, { value: 'refund_completed', label: 'Refund Completed' },
];

/** Port of UserApp/pages/Returns.jsx */
export function Returns() {
  const navigate = useNavigate();
  const { returnRequests, fetchReturnRequests, isLoading } = useReturnStore();
  const [status, setStatus] = useState('all');
  const [showFilter, setShowFilter] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    fetchReturnRequests();
    const onUpdate = () => fetchReturnRequests();
    window.addEventListener('return-status-updated', onUpdate);
    return () => window.removeEventListener('return-status-updated', onUpdate);
  }, [fetchReturnRequests]);

  const list = useMemo(() => {
    const all = returnRequests || [];
    return status === 'all' ? all : all.filter((r) => String(r.status || '').toLowerCase().replace(' ', '_') === status);
  }, [status, returnRequests]);

  const refresh = async () => { setRefreshing(true); try { await fetchReturnRequests(); } finally { setRefreshing(false); } };

  const renderItem = ({ item: req }) => {
    const first = req.items?.[0];
    const more = (req.items?.length || 0) - 1;
    const tone = req.status === 'Rejected' ? ['bg-red-50', 'text-red-700'] : req.status === 'Refund Completed' ? ['bg-green-50', 'text-green-700'] : ['bg-red-50', 'text-[#7B0A0A]'];
    return (
      <Pressable onPress={() => navigate(`/returns/${req.id}`)} className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 mb-3 gap-3">
        <View className="flex-row justify-between items-center pb-2 border-b border-gray-50">
          <View className="flex-1 pr-2">
            <Text className="text-[10px] text-gray-400 font-semibold">Return ID</Text>
            <Text className="text-xs font-bold text-gray-800 dark:text-white">{req.returnId || req.id}</Text>
            <Text className="text-[10px] text-gray-500 font-medium mt-0.5">Order ID: <Text className="text-[10px] font-bold text-[#7B0A0A]">#{req.orderId}</Text></Text>
          </View>
          <View className={`px-2 py-0.5 rounded-full ${tone[0]}`}><Text className={`text-[10px] font-bold ${tone[1]}`}>{req.status}</Text></View>
        </View>
        <View className="flex-row gap-3 items-center">
          <View className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 border border-gray-100"><Img src={first?.image} className="w-full h-full" /></View>
          <View className="flex-1">
            <Text className="font-semibold text-gray-800 dark:text-white text-xs" numberOfLines={1}>{first?.name || 'Unknown Product'}{more > 0 ? ` + ${more} more` : ''}</Text>
            <Text className="text-[10px] text-gray-500 mt-0.5">Qty: {first?.quantity || 1}{more > 0 ? ` (+${more} more)` : ''}</Text>
            <Text className="text-[10px] text-gray-400 mt-0.5">Requested on {new Date(req.requestDate).toLocaleDateString()}</Text>
          </View>
        </View>
        <View className="flex-row justify-between items-center pt-2 border-t border-gray-50">
          <View className="flex-row items-center gap-0.5"><IndianRupee size={11} color="#9CA3AF" /><Text className="text-xs text-gray-500 font-medium">Refund Amount:</Text></View>
          <Text className="text-xs font-bold text-[#7B0A0A]">{formatPrice(req.refundAmount || 0)}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate('/profile')} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">My Returns</Text>
          <Text className="text-sm text-gray-600">{list.length} {list.length === 1 ? 'request' : 'requests'}</Text>
        </View>
        <Pressable onPress={() => setShowFilter(!showFilter)} className="p-2 rounded-xl border border-gray-200"><Filter size={18} color="#4B5563" /></Pressable>
      </View>
      {showFilter ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0 bg-gray-50 border-b border-gray-100" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
          {STATUS_OPTIONS.map((o) => (
            <Pressable key={o.value} onPress={() => { setStatus(o.value); setShowFilter(false); }} className={`px-3 py-1.5 rounded-xl ${status === o.value ? 'bg-[#7B0A0A]' : 'bg-white border border-gray-200'}`}>
              <Text className={`font-semibold text-xs ${status === o.value ? 'text-white' : 'text-gray-700'}`}>{o.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(r) => String(r.id)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#7B0A0A']} />}
        ListEmptyComponent={isLoading ? (
          <Text className="text-center text-gray-600 text-sm py-12">Loading return requests...</Text>
        ) : (
          <View className="items-center py-12 bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-gray-200 p-6">
            <Text className="text-5xl mb-3">🔄</Text>
            <Text className="text-base font-bold text-gray-800 dark:text-white mb-1">No return requests</Text>
            <Text className="text-xs text-gray-500 mb-4">{status === 'all' ? "You haven't requested any returns yet" : 'No returns in this category'}</Text>
            <Pressable onPress={() => navigate('/orders')} className="bg-[#7B0A0A] px-5 py-2.5 rounded-xl"><Text className="text-white font-semibold text-xs">View My Orders</Text></Pressable>
          </View>
        )}
      />
    </Screen>
  );
}

export default Returns;
