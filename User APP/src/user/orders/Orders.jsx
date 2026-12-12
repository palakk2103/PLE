import { isAwaitingPayment } from '../../shared/utils/orderPayment';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowLeft, Filter, Package, Calendar, ChevronRight, ShoppingBag, IndianRupee } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { useOrderStore } from '../../shared/store/orderStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import socketService from '../../shared/utils/socket';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';

const STATUS_OPTIONS = [
  { value: 'all', label: 'All Orders' }, { value: 'pending', label: 'Confirmed' }, { value: 'processing', label: 'Packed' },
  { value: 'shipped', label: 'Shipped' }, { value: 'out_for_delivery', label: 'Out for Delivery' }, { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

/** Status chip colours and labels (Mobile/MobileOrderCard), shared with the order screens. */
export const STATUS_TONE = {
  delivered: ['bg-green-50 border-green-200', 'text-green-700'],
  out_for_delivery: ['bg-purple-50 border-purple-200', 'text-purple-700'],
  shipped: ['bg-blue-50 border-blue-200', 'text-blue-700'],
  processing: ['bg-amber-50 border-amber-200', 'text-amber-700'],
  cancelled: ['bg-red-50 border-red-200', 'text-red-700'],
};
export function orderStatusLabel(order) {
  const po = order?.companyPo?.reviewStatus;
  const s = order?.status?.toLowerCase();
  if (po === 'rejected' && s !== 'cancelled') return 'PO Rejected';
  if (isAwaitingPayment(order)) return 'Awaiting Payment';
  return { pending: 'Order Confirmed', processing: 'Packed', shipped: 'Shipped', out_for_delivery: 'Out for Delivery', delivered: 'Delivered', cancelled: 'Cancelled', returned: 'Returned' }[s] || order?.status || 'Confirmed';
}

/** Mobile/MobileOrderCard */
export function OrderCard({ order }) {
  const navigate = useNavigate();
  const variants = (order?.items || []).map((i) => formatVariantLabel(i?.variant)).filter(Boolean);
  const variantSummary = variants.length === 1 ? variants[0] : variants.length > 1 ? `${variants.length} variant selections` : '';
  const [box, text] = STATUS_TONE[order?.status?.toLowerCase()] || ['bg-gray-50 border-gray-200', 'text-gray-700'];
  return (
    <Pressable onPress={() => navigate(`/orders/${order.id}`)} className="bg-white dark:bg-zinc-900 rounded-2xl p-4 mb-3 border border-gray-100 dark:border-zinc-800">
      <View className="flex-row items-start justify-between mb-3">
        <View className="flex-row items-center gap-3">
          <LinearGradient colors={['#7B0A0A', '#AE020B']} style={{ width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' }}><Package size={20} color="#FFFFFF" /></LinearGradient>
          <View>
            <Text className="font-bold text-gray-800 dark:text-white text-base">Order #{order.id}</Text>
            <View className="flex-row items-center gap-1"><Calendar size={11} color="#6B7280" /><Text className="text-xs text-gray-500">{new Date(order.date || order.createdAt).toLocaleDateString()}</Text></View>
          </View>
        </View>
        <ChevronRight size={20} color="#9CA3AF" />
      </View>
      <View className="gap-2 mb-3">
        {order.vendorItems?.length ? (
          <View className="self-start flex-row items-center gap-2 px-2 py-1 bg-red-50 rounded-lg"><ShoppingBag size={11} color="#7B0A0A" /><Text className="text-xs font-semibold text-red-800">{order.vendorItems.length} {order.vendorItems.length === 1 ? 'Vendor' : 'Vendors'}</Text></View>
        ) : null}
        <View className="flex-row items-center justify-between"><Text className="text-sm text-gray-600">Items</Text><Text className="text-sm font-semibold text-gray-800 dark:text-white">{order.items?.length || 0} item{(order.items?.length || 0) !== 1 ? 's' : ''}</Text></View>
        {variantSummary ? <View className="flex-row items-center justify-between"><Text className="text-sm text-gray-600">Variant</Text><Text className="text-xs font-semibold text-gray-700">{variantSummary}</Text></View> : null}
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1"><IndianRupee size={11} color="#4B5563" /><Text className="text-sm text-gray-600">Total</Text></View>
          <Text className="text-base font-bold text-[#7B0A0A]">{formatPrice(order.total || order.amount || 0)}</Text>
        </View>
      </View>
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-1.5 flex-wrap flex-1">
          <View className={`px-3 py-1 rounded-lg border ${box}`}><Text className={`text-xs font-semibold ${text}`}>{orderStatusLabel(order)}</Text></View>
          {order.loyaltyPointsEarned > 0 && !['cancelled', 'returned'].includes(order.status) ? <View className="bg-emerald-50 px-2 py-0.5 rounded"><Text className="text-[10px] font-bold text-emerald-700">+{order.loyaltyPointsEarned} Pts{order.status !== 'delivered' ? ' (pending)' : ''}</Text></View> : null}
          {order.loyaltyPointsRedeemed > 0 ? <View className="bg-rose-50 px-2 py-0.5 rounded"><Text className="text-[10px] font-bold text-rose-700">-{order.loyaltyPointsRedeemed} Pts</Text></View> : null}
        </View>
        <Text className="text-xs text-gray-500">View Details</Text>
      </View>
    </Pressable>
  );
}

/** Port of UserApp/pages/Orders.jsx */
export function Orders() {
  const navigate = useNavigate();
  const { getAllOrders, fetchUserOrders, isLoading, orderPagination, lastError } = useOrderStore();
  const { user } = useAuthStore();
  const { adminProfile } = useB2BAdminStore();
  const [status, setStatus] = useState('all');
  const [showFilter, setShowFilter] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const userId = user?.id || adminProfile?.id || adminProfile?._id || null;
  const all = getAllOrders(userId);

  useEffect(() => {
    if (!userId) return undefined;
    fetchUserOrders(1, 20).catch(() => null);
    const socket = socketService.getSocket();
    socket.emit('join_user_room', userId);
    const onUpdate = (data) => {
      toast(`Order #${data.orderId} status updated to ${data.status}`);
      fetchUserOrders(1, 20).catch(() => null);
    };
    socket.on('order_status_updated', onUpdate);
    return () => { socket.off('order_status_updated', onUpdate); socket.emit('leave_user_room', userId); };
  }, [userId, fetchUserOrders]);

  const orders = useMemo(() => (status === 'all' ? all : all.filter((o) => o.status === status)), [status, all]);
  const hasMore = orderPagination.page < orderPagination.pages;
  const refresh = async () => {
    if (!userId) return;
    setRefreshing(true);
    try { await fetchUserOrders(1, 20); } catch { toast.error('Could not refresh orders'); } finally { setRefreshing(false); }
  };
  const loadMore = async () => {
    if (!userId || !hasMore || loadingMore) return;
    setLoadingMore(true);
    try { await fetchUserOrders(orderPagination.page + 1, 20); } catch { toast.error('Failed to load more orders'); } finally { setLoadingMore(false); }
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800">
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-xl font-bold text-gray-800 dark:text-white">My Orders</Text>
            <Text className="text-sm text-gray-600">{orders.length} {orders.length === 1 ? 'order' : 'orders'}</Text>
          </View>
          <Pressable onPress={() => setShowFilter(!showFilter)} className="p-2 rounded-xl border border-gray-200"><Filter size={18} color="#4B5563" /></Pressable>
        </View>
        {showFilter ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
            {STATUS_OPTIONS.map((o) => (
              <Pressable key={o.value} onPress={() => { setStatus(o.value); setShowFilter(false); }} className={`px-4 py-2 rounded-xl ${status === o.value ? 'bg-[#7B0A0A]' : 'bg-gray-100'}`}>
                <Text className={`font-semibold text-sm ${status === o.value ? 'text-white' : 'text-gray-700'}`}>{o.label}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
      </View>
      <FlatList
        data={orders}
        keyExtractor={(o) => String(o.id)}
        renderItem={({ item }) => <OrderCard order={item} />}
        contentContainerStyle={{ padding: 16, paddingBottom: 32, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} colors={['#7B0A0A']} />}
        ListEmptyComponent={isLoading ? (
          <View className="items-center py-12"><Spinner size={32} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading orders...</Text></View>
        ) : lastError ? (
          <View className="items-center py-12">
            <Text className="text-xl font-bold text-gray-800 mb-2">Could not load orders</Text>
            <Text className="text-gray-600 mb-6">Please check your connection and try again.</Text>
            <Pressable onPress={() => fetchUserOrders(1, 20).catch(() => null)} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Retry</Text></Pressable>
          </View>
        ) : (
          <View className="items-center py-12">
            <Text className="text-6xl mb-4">📦</Text>
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2">No orders found</Text>
            <Text className="text-gray-600 mb-6">{status === 'all' ? "You haven't placed any orders yet" : `No ${status} orders`}</Text>
            <Pressable onPress={() => navigate('/home')} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Start Shopping</Text></Pressable>
          </View>
        )}
        ListFooterComponent={status === 'all' && hasMore && orders.length ? (
          <Pressable onPress={loadMore} disabled={loadingMore} className="py-3 bg-white border border-gray-200 rounded-xl items-center mt-1"><Text className="font-semibold text-gray-700">{loadingMore ? 'Loading...' : 'Load More Orders'}</Text></Pressable>
        ) : null}
      />
    </Screen>
  );
}

export default Orders;
