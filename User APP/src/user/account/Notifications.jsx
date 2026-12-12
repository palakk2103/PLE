import { useEffect } from 'react';
import { FlatList, Linking, Pressable, View } from 'react-native';
import { Bell, Check, Trash2, Inbox, RefreshCw, ArrowLeft } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { useUserNotificationStore } from '../../modules/UserApp/store/userNotificationStore';

const formatDateTime = (v) => {
  if (!v) return '-';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString();
};

/** Port of UserApp/pages/Notifications.jsx */
export function Notifications() {
  const navigate = useNavigate();
  const { notifications, unreadCount, isLoading, page, hasMore, fetchNotifications, markAsRead, markAllAsRead, removeNotification } = useUserNotificationStore();

  useEffect(() => { fetchNotifications(1); }, [fetchNotifications]);

  const open = (n) => {
    if (!n?.isRead) markAsRead(n?._id);
    if (n?.type === 'chat') {
      if (n?.data?.threadId) navigate(`/chat/vendor/${n.data.threadId}`);
    } else if (n?.type === 'order') {
      const id = n?.data?.orderId || n?.data?.id;
      if (id) navigate(`/orders/${id}`);
    } else if (n?.type === 'promotion') {
      const url = n?.data?.actionUrl || n?.data?.link;
      if (url) { if (/^https?:\/\//.test(url)) Linking.openURL(url); else navigate(url); }
    }
  };

  const renderItem = ({ item: n }) => (
    <Pressable onPress={() => open(n)} className={`rounded-2xl p-4 border mb-3 ${n?.isRead ? 'bg-white dark:bg-zinc-900 border-gray-200 dark:border-zinc-800' : 'bg-red-50 border-red-200'}`}>
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Bell size={16} color={n?.isRead ? '#9CA3AF' : '#7B0A0A'} />
            <Text className={`font-semibold flex-1 ${n?.isRead ? 'text-gray-800 dark:text-white' : 'text-gray-800'}`} numberOfLines={1}>{n?.title || 'Notification'}</Text>
          </View>
          <Text className="text-sm text-gray-700 mt-1">{n?.message || '-'}</Text>
          <Text className="text-xs text-gray-500 mt-2">{formatDateTime(n?.createdAt)}</Text>
        </View>
        <View className="flex-row items-center gap-2">
          {!n?.isRead ? <Pressable onPress={() => markAsRead(n?._id)} hitSlop={4} className="p-2 rounded-lg border border-gray-200 bg-white" accessibilityLabel="Mark as read"><Check size={15} color="#374151" /></Pressable> : null}
          <Pressable onPress={() => removeNotification(n?._id)} hitSlop={4} className="p-2 rounded-lg border border-red-200" accessibilityLabel="Delete notification"><Trash2 size={15} color="#DC2626" /></Pressable>
        </View>
      </View>
    </Pressable>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 pt-4 pb-3 flex-row items-start justify-between gap-3">
        <View className="flex-row items-center gap-3 flex-1">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full" accessibilityLabel="Go Back"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View>
            <Text className="text-2xl font-bold text-gray-800 dark:text-white">Notifications</Text>
            <Text className="text-sm text-gray-600">{unreadCount} unread</Text>
          </View>
        </View>
        <View className="flex-row items-center gap-2">
          <Pressable onPress={() => fetchNotifications(1)} className="px-3 py-2 rounded-lg border border-gray-200 flex-row items-center gap-1" accessibilityLabel="Refresh"><RefreshCw size={14} color="#374151" /></Pressable>
          <Pressable onPress={markAllAsRead} disabled={!notifications.length || unreadCount === 0} className={`px-3 py-2 rounded-lg bg-[#7B0A0A] ${!notifications.length || unreadCount === 0 ? 'opacity-50' : ''}`}>
            <Text className="text-white text-sm font-semibold">Mark all read</Text>
          </Pressable>
        </View>
      </View>
      <FlatList
        data={notifications}
        keyExtractor={(n, i) => String(n?._id || `${i}-${n?.createdAt || ''}`)}
        renderItem={renderItem}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40 }}
        ListEmptyComponent={isLoading ? (
          <View className="bg-white dark:bg-zinc-900 rounded-2xl p-6 border border-gray-200"><Text className="text-center text-gray-600">Loading notifications...</Text></View>
        ) : (
          <View className="bg-white dark:bg-zinc-900 rounded-2xl p-8 items-center border border-gray-200 dark:border-zinc-800">
            <Inbox size={36} color="#9CA3AF" />
            <Text className="text-gray-700 dark:text-zinc-300 font-semibold mt-3">No notifications yet</Text>
            <Text className="text-sm text-gray-500 mt-1 text-center">Order and account updates will appear here.</Text>
          </View>
        )}
        ListFooterComponent={hasMore && notifications.length > 0 ? (
          <Pressable onPress={() => fetchNotifications(Number(page || 1) + 1)} disabled={isLoading} className={`w-full py-2.5 rounded-xl bg-gray-100 items-center mt-2 ${isLoading ? 'opacity-50' : ''}`}>
            <Text className="text-gray-700 font-semibold">{isLoading ? 'Loading...' : 'Load more'}</Text>
          </Pressable>
        ) : null}
      />
    </Screen>
  );
}

export default Notifications;
