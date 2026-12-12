import { useEffect, useState } from 'react';
import { FlatList, Pressable, View } from 'react-native';
import { ArrowLeft, Award, Calendar } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useLoyaltyStore } from '../../shared/store/loyaltyStore';

/** Port of UserApp/pages/LoyaltyHistory.jsx */
export function LoyaltyHistory() {
  const navigate = useNavigate();
  const { history, fetchHistory, fetchConfig, isLoading } = useLoyaltyStore();
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    fetchConfig();
    fetchHistory(page, 20).then((data) => { if (data) setTotalPages(data.pages || 1); });
  }, [page]); // eslint-disable-line react-hooks/exhaustive-deps

  const renderItem = ({ item }) => (
    <View className="bg-white dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-4 mb-3 flex-row items-start justify-between gap-3">
      <View className="flex-1 gap-1">
        <Text className="text-xs font-bold text-gray-800 dark:text-white">{item.description}</Text>
        {item.orderId ? <Text className="text-[10px] font-mono font-bold text-[#7B0A0A]">Order: #{item.orderId}</Text> : null}
        <View className="flex-row items-center gap-1">
          <Calendar size={10} color="#9CA3AF" />
          <Text className="text-[10px] text-gray-400 font-semibold">{new Date(item.date).toLocaleDateString('en-IN', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</Text>
        </View>
      </View>
      <View className="items-end gap-1">
        {item.earnedPoints > 0 ? (
          <View className="bg-emerald-50 px-2.5 py-0.5 rounded-full"><Text className="text-xs font-black text-emerald-700">+{item.earnedPoints}</Text></View>
        ) : item.redeemedPoints > 0 ? (
          <View className="bg-rose-50 px-2.5 py-0.5 rounded-full"><Text className="text-xs font-black text-rose-700">-{item.redeemedPoints}</Text></View>
        ) : null}
        <Text className="text-[10px] text-gray-400 font-bold">Bal: {item.balance} Pts</Text>
      </View>
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Points History</Text>
          <Text className="text-xs text-gray-500">Track all your reward logs</Text>
        </View>
      </View>
      <FlatList
        data={history}
        keyExtractor={(i, idx) => String(i._id || idx)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        ListEmptyComponent={isLoading ? <Text className="text-center py-12 text-gray-500">Loading history logs...</Text> : (
          <View className="items-center py-12 bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 p-6">
            <Award size={48} color="#D1D5DB" />
            <Text className="text-base font-bold text-gray-700 dark:text-zinc-300 mt-2">No logs found</Text>
            <Text className="text-xs text-gray-500 mt-1">Start shopping to earn reward points!</Text>
          </View>
        )}
        ListFooterComponent={totalPages > 1 && history.length ? (
          <View className="flex-row justify-between items-center pt-4">
            <Pressable disabled={page <= 1} onPress={() => setPage((p) => Math.max(1, p - 1))} className={`px-4 py-2 border border-gray-300 rounded-xl ${page <= 1 ? 'opacity-50' : ''}`}><Text className="font-semibold text-xs text-gray-700">Prev</Text></Pressable>
            <Text className="text-xs text-gray-500 font-bold">Page {page} of {totalPages}</Text>
            <Pressable disabled={page >= totalPages} onPress={() => setPage((p) => Math.min(totalPages, p + 1))} className={`px-4 py-2 border border-gray-300 rounded-xl ${page >= totalPages ? 'opacity-50' : ''}`}><Text className="font-semibold text-xs text-gray-700">Next</Text></Pressable>
          </View>
        ) : null}
      />
    </Screen>
  );
}

export default LoyaltyHistory;
