import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Bell, Search, Check, X } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, fmtDateTime } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorNotificationStore } from '../../modules/Vendor/store/vendorNotificationStore';
import { openUrl } from '../../router';

const TYPES = [{ value: 'all', label: 'All Types' }, { value: 'order', label: 'Order' }, { value: 'payment', label: 'Payment' }, { value: 'promotion', label: 'Promotion' }, { value: 'system', label: 'System' }];
const READ = [{ value: 'all', label: 'All' }, { value: 'unread', label: 'Unread' }, { value: 'read', label: 'Read' }];
const TYPE_LABEL = { order: 'Order', payment: 'Payment', promotion: 'Promotion', system: 'System' };

/** A notification's page in the vendor app, when it carries one. */
const linkOf = (n) => {
  if (['blocked', 'unblocked'].includes(n?.data?.status) && n?.data?.productId) return '/vendor/products/manage-products';
  const raw = n?.data?.link || n?.link || n?.actionUrl || '';
  const path = String(raw).replace(/^https?:\/\/(www\.)?[^/]+/i, '');
  return path.startsWith('/vendor') ? path : '';
};

/** Port of Vendor/pages/Notifications. Tapping one marks it read (and opens its page when it has one). */
export function VendorNotifications() {
  const { vendor } = useVendorAuthStore();
  const { notifications, markAsRead, markAllAsRead, removeNotification, fetchNotifications } = useVendorNotificationStore();
  const vendorId = vendor?.id || vendor?._id;
  const [query, setQuery] = useState('');
  const [type, setType] = useState('all');
  const [read, setRead] = useState('all');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => { if (vendorId) fetchNotifications(1); }, [vendorId, fetchNotifications]);

  const filtered = useMemo(() => {
    let list = notifications || [];
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((n) => n.title?.toLowerCase().includes(q) || n.message?.toLowerCase().includes(q));
    }
    if (type !== 'all') list = list.filter((n) => n.type === type);
    if (read !== 'all') list = list.filter((n) => (read === 'read' ? n.isRead : !n.isRead));
    return [...list].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }, [notifications, query, type, read]);

  const unread = (notifications || []).filter((n) => !n.isRead).length;

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <View className="flex-row items-center gap-2">
            <Bell size={18} color="#AE020B" />
            <Text className="text-xl font-bold text-gray-900 dark:text-white">Notifications</Text>
            {unread > 0 ? <Pill label={String(unread)} tone="yellow" /> : null}
          </View>
          <Text className="text-xs text-gray-500 dark:text-gray-400">Manage your order and system notifications</Text>
        </View>
        {unread > 0 ? (
          <Pressable onPress={markAllAsRead} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-[#AE020B]"><Check size={13} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Mark All Read</Text></Pressable>
        ) : null}
      </View>
      <View className="flex-row gap-1.5">
        {[['Total', (notifications || []).length], ['Unread', unread], ['Read', (notifications || []).length - unread], ['Orders', (notifications || []).filter((n) => n.type === 'order').length]].map(([l, v]) => (
          <View key={l} className="flex-1 rounded-xl p-2.5 bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 items-center">
            <Text className="text-[10px] text-gray-500">{l}</Text>
            <Text className="text-base font-bold text-gray-900 dark:text-white">{v}</Text>
          </View>
        ))}
      </View>
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search notifications..." />
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={type} onChange={setType} options={TYPES} title="Type" /></View>
        <View className="flex-1"><Select value={read} onChange={setRead} options={READ} title="Read status" /></View>
      </View>
    </View>
  );

  return (
    <VendorShell title="Notifications" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(n) => String(n._id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await fetchNotifications(1); setRefreshing(false); }} />}
        ItemSeparatorComponent={() => <View className="h-2" />}
        ListEmptyComponent={<Empty title="No notifications" body="Order and account updates will appear here." />}
        renderItem={({ item: n }) => (
          <Pressable
            onPress={() => { if (!n.isRead) markAsRead(n._id); const link = linkOf(n); if (link) openUrl(link); }}
            className={`rounded-xl p-3.5 border gap-1 ${n.isRead ? 'bg-white dark:bg-[#1A1A1A] border-gray-200 dark:border-white/5' : 'bg-red-50/60 dark:bg-red-950/20 border-red-100 dark:border-red-900/40'}`}
          >
            <View className="flex-row items-start gap-2">
              <View className="flex-1">
                <Text className={`text-sm text-gray-900 dark:text-white ${n.isRead ? '' : 'font-bold'}`}>{n.title}</Text>
                <Text className="text-xs text-gray-600 dark:text-gray-300 mt-0.5">{n.message}</Text>
              </View>
              {!n.isRead ? <Pressable onPress={() => markAsRead(n._id)} hitSlop={8} className="p-1" accessibilityLabel="Mark as read"><Check size={15} color="#16A34A" /></Pressable> : null}
              <Pressable onPress={() => removeNotification(n._id)} hitSlop={8} className="p-1" accessibilityLabel="Delete"><X size={15} color="#DC2626" /></Pressable>
            </View>
            <View className="flex-row items-center gap-2">
              <Pill label={TYPE_LABEL[n.type] || n.type || 'system'} tone="blue" />
              <Pill label={n.isRead ? 'Read' : 'Unread'} tone={n.isRead ? 'green' : 'yellow'} />
              <Text className="text-[11px] text-gray-400">{fmtDateTime(n.createdAt)}</Text>
            </View>
          </Pressable>
        )}
      />
    </VendorShell>
  );
}

export default VendorNotifications;
