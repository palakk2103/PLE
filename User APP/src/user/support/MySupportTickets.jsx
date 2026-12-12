import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { ArrowLeft, Filter, Plus, MessageSquare, Calendar } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useSupportStore } from '../../shared/store/supportStore';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Statuses' }, { value: 'open', label: 'Open' }, { value: 'in_progress', label: 'In Progress' },
  { value: 'waiting_for_user', label: 'Waiting For User' }, { value: 'resolved', label: 'Resolved' }, { value: 'closed', label: 'Closed' },
];
const BADGE = {
  open: ['bg-red-50 border-red-100', 'text-red-700'],
  in_progress: ['bg-yellow-50 border-yellow-100', 'text-yellow-700'],
  waiting_for_user: ['bg-blue-50 border-blue-100', 'text-blue-700'],
  resolved: ['bg-green-50 border-green-100', 'text-green-700'],
  closed: ['bg-gray-50 border-gray-100', 'text-gray-700'],
};
export const ticketStatusLabel = (s) => s?.replace('_', ' ').replace(/\b\w/g, (c) => c.toUpperCase()) || 'Unknown';

/** Port of UserApp/pages/MySupportTickets.jsx */
export function MySupportTickets() {
  const navigate = useNavigate();
  const { tickets = [], fetchTickets, isLoading } = useSupportStore();
  const [status, setStatus] = useState('all');
  const [showFilter, setShowFilter] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { fetchTickets().catch(() => null); }, [fetchTickets]);
  const list = useMemo(() => {
    const all = Array.isArray(tickets) ? tickets : [];
    return status === 'all' ? all : all.filter((t) => t.status === status);
  }, [status, tickets]);
  const refresh = async () => { setRefreshing(true); try { await fetchTickets(); } catch { /* list stays */ } finally { setRefreshing(false); } };

  const renderItem = ({ item: t }) => {
    const [box, text] = BADGE[t.status] || ['bg-gray-50 border-gray-100', 'text-gray-700'];
    return (
      <Pressable onPress={() => navigate(`/support-chat/${t.id}`)} className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 mb-3 gap-3">
        <View className="flex-row justify-between items-center pb-2 border-b border-gray-100">
          <View>
            <Text className="text-[10px] text-gray-400 font-semibold">Ticket ID</Text>
            <Text className="text-xs font-bold text-gray-800 dark:text-white">{t.id}</Text>
          </View>
          <View className={`px-2 py-0.5 rounded-full border ${box}`}><Text className={`text-[10px] font-bold ${text}`}>{ticketStatusLabel(t.status)}</Text></View>
        </View>
        <View>
          <Text className="font-semibold text-gray-800 dark:text-white text-sm">{t.subject}</Text>
          <Text className="text-xs text-gray-500 mt-1" numberOfLines={2}>{t.description}</Text>
        </View>
        <View className="flex-row justify-between items-center pt-2 border-t border-gray-100">
          <View className="px-2 py-0.5 bg-gray-100 rounded"><Text className="text-xs font-semibold text-gray-600">{t.category}</Text></View>
          <View className="flex-row items-center gap-1"><Calendar size={11} color="#9CA3AF" /><Text className="text-xs text-gray-400">{new Date(t.createdAt).toLocaleDateString()}</Text></View>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">My Support Tickets</Text>
          <Text className="text-sm text-gray-600">{list.length} {list.length === 1 ? 'ticket' : 'tickets'}</Text>
        </View>
        <Pressable onPress={() => navigate('/help-support')} className="p-2 bg-primary-50 rounded-xl" accessibilityLabel="Create Ticket"><Plus size={18} color="#950A0A" /></Pressable>
        <Pressable onPress={() => setShowFilter(!showFilter)} className="p-2 rounded-xl border border-gray-200"><Filter size={18} color="#4B5563" /></Pressable>
      </View>
      {showFilter ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-grow-0 bg-gray-50 border-b border-gray-100" contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingVertical: 12 }}>
          {STATUS_OPTIONS.map((o) => (
            <Pressable key={o.value} onPress={() => { setStatus(o.value); setShowFilter(false); }} className={`px-3 py-1.5 rounded-xl ${status === o.value ? 'bg-green-600' : 'bg-white border border-gray-200'}`}>
              <Text className={`font-semibold text-xs ${status === o.value ? 'text-white' : 'text-gray-700'}`}>{o.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(t) => String(t.id)}
        renderItem={renderItem}
        contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#7B0A0A']} />}
        ListEmptyComponent={isLoading ? <Text className="text-center text-gray-600 text-sm py-12">Loading tickets...</Text> : (
          <View className="items-center py-12 bg-white dark:bg-zinc-900 rounded-2xl border border-dashed border-gray-200 p-6">
            <MessageSquare size={44} color="#D1D5DB" />
            <Text className="text-base font-bold text-gray-800 dark:text-white mb-1 mt-3">No tickets found</Text>
            <Text className="text-xs text-gray-500 mb-4 text-center">{status === 'all' ? "You don't have any support tickets yet" : `No tickets found with status: ${ticketStatusLabel(status)}`}</Text>
            <Pressable onPress={() => navigate('/help-support')} className="bg-green-600 px-5 py-2.5 rounded-xl"><Text className="text-white font-semibold text-xs">Create New Ticket</Text></Pressable>
          </View>
        )}
      />
    </Screen>
  );
}

export default MySupportTickets;
