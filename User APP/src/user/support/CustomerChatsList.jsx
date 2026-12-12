import { useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { ArrowLeft, Inbox, CheckCircle } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2bStore } from '../../shared/store/b2bStore';

/** Port of UserApp/pages/CustomerChatsList.jsx: a business buyer's store conversations. */
export function CustomerChatsList() {
  const navigate = useNavigate();
  const [threads, setThreads] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const { user } = useAuthStore();
  const b2bUserRole = useB2bStore((s) => s.userRole);
  const isB2BUser = user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee' || user?.isEmployee || b2bUserRole === 'business_buyer';

  const fetchThreads = async () => {
    try {
      const res = await api.get('/user/chat/vendor/threads');
      const payload = res?.data || res;
      setThreads(Array.isArray(payload) ? payload : []);
    } catch { /* keep the list */ } finally { setLoading(false); }
  };
  useEffect(() => {
    if (user && !isB2BUser) { navigate('/home', { replace: true }); return; }
    fetchThreads();
  }, [user, isB2BUser]); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = async () => { setRefreshing(true); await fetchThreads(); setRefreshing(false); };

  const renderItem = ({ item: thread, index }) => {
    const vendor = thread.vendorId || {};
    const storeName = vendor.storeName || vendor.name || 'Unknown Store';
    const lastActivity = thread.lastActivity ? new Date(thread.lastActivity).toLocaleDateString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return (
      <Pressable onPress={() => navigate(`/chat/vendor/${thread._id}`)} className={`p-4 flex-row items-center gap-3.5 bg-white dark:bg-zinc-900 ${index ? 'border-t border-gray-100 dark:border-zinc-800' : ''}`}>
        <View className="w-12 h-12 rounded-full border border-gray-100 overflow-hidden bg-gray-50">
          {vendor.storeLogo ? <Img src={vendor.storeLogo} className="w-full h-full" /> : (
            <View className="w-full h-full items-center justify-center bg-red-50"><Text className="text-[#7B0A0A] font-black text-base">{storeName.charAt(0).toUpperCase()}</Text></View>
          )}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center justify-between mb-1.5 gap-2">
            <View className="flex-row items-center gap-1.5 flex-1">
              <Text className="font-extrabold text-gray-800 dark:text-white text-sm" numberOfLines={1}>{storeName}</Text>
              {vendor.isVerified ? <CheckCircle size={12} color="#3B82F6" /> : null}
            </View>
            <Text className="text-[10px] text-gray-400 font-semibold">{lastActivity}</Text>
          </View>
          <Text className="text-xs text-gray-600 font-medium" numberOfLines={1}>{thread.lastMessage || 'No messages yet'}</Text>
        </View>
      </Pressable>
    );
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full" accessibilityLabel="Back"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View>
          <Text className="text-xl font-extrabold text-gray-900 dark:text-white">My Inbox</Text>
          <Text className="text-xs text-gray-500 font-semibold">Store Conversations</Text>
        </View>
      </View>
      {loading ? (
        <View className="items-center justify-center py-20"><Spinner size={32} color="#7B0A0A" /><Text className="font-semibold text-sm text-gray-500 mt-4">Loading conversations...</Text></View>
      ) : (
        <FlatList
          data={threads}
          keyExtractor={(t) => String(t._id)}
          renderItem={renderItem}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          style={{ flex: 1 }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#7B0A0A']} />}
          ListHeaderComponent={threads.length ? <View className="rounded-t-2xl overflow-hidden" /> : null}
          ListEmptyComponent={(
            <View className="bg-white dark:bg-zinc-900 rounded-2xl p-10 items-center border border-gray-100">
              <View className="w-16 h-16 rounded-full bg-red-50 items-center justify-center mb-4"><Inbox size={28} color="#7B0A0A" /></View>
              <Text className="font-bold text-gray-800 dark:text-white text-lg mb-1">No chats yet</Text>
              <Text className="text-xs text-gray-500 text-center leading-relaxed mb-6">When you ask questions on store profile pages, your conversations will show up here.</Text>
              <Pressable onPress={() => navigate('/home')} className="px-6 py-2.5 bg-[#7B0A0A] rounded-xl"><Text className="text-white font-extrabold text-xs">Explore Stores</Text></Pressable>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

export default CustomerChatsList;
