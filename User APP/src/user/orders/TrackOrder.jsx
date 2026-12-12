import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { CheckCircle, Clock, Package, Truck, MapPin, ArrowLeft } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import Badge from '../../shared/components/Badge';
import { useOrderStore } from '../../shared/store/orderStore';
import { useAuthStore } from '../../shared/store/authStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';

const Card = ({ children }) => (
  <View className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800">{children}</View>
);

/** Port of UserApp/pages/TrackOrder.jsx (also open to guests through the public tracking endpoint). */
export function TrackOrder() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { getOrder, fetchOrderById, fetchPublicTrackingOrder, lastError } = useOrderStore();
  const { user } = useAuthStore();
  const [isResolving, setIsResolving] = useState(true);
  useOrderStore((s) => s.orders); // re-render when the fetched order lands
  const order = getOrder(orderId);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (orderId) {
        const privateOrder = await fetchOrderById(orderId).catch(() => null);
        if (!privateOrder) await fetchPublicTrackingOrder(orderId).catch(() => null);
      }
      if (mounted) setIsResolving(false);
    })();
    return () => { mounted = false; };
  }, [orderId, fetchOrderById, fetchPublicTrackingOrder]);

  if (isResolving && !order) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading order...</Text></Screen>;
  }
  if (!order) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-6">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2">Order Not Found</Text>
        {lastError ? <Text className="text-sm text-gray-600 text-center mb-4">{lastError}</Text> : null}
        <Pressable onPress={() => navigate(user?.id ? '/orders' : '/home')} className="bg-[#7B0A0A] px-6 py-3 rounded-xl mt-2">
          <Text className="text-white font-semibold">{user?.id ? 'Back to Orders' : 'Go Home'}</Text>
        </Pressable>
      </Screen>
    );
  }

  const shipping = order.shippingAddress || {};
  const items = Array.isArray(order.items) ? order.items : [];
  const status = String(order.status || 'pending').toLowerCase();
  const displayOrderId = order.id || order.orderId || orderId;
  const hasAddress = Boolean(shipping.name || shipping.address || shipping.city || shipping.state || shipping.zipCode);
  const formatDate = (d) => {
    if (!d) return 'N/A';
    const date = new Date(d);
    return Number.isNaN(date.getTime()) ? 'N/A' : date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const isCancelled = status === 'cancelled';
  const isReturned = status === 'returned';
  const atLeast = (list) => !isCancelled && list.includes(status);
  const isDelivered = status === 'delivered';
  const steps = [
    { label: 'Order Confirmed', completed: true, date: order.date || order.createdAt, icon: CheckCircle },
    { label: 'Packed', completed: atLeast(['processing', 'shipped', 'out_for_delivery', 'delivered', 'returned']), date: order.processingAt, icon: Package },
    { label: 'Shipped', completed: atLeast(['shipped', 'out_for_delivery', 'delivered', 'returned']), date: order.shippedAt, icon: Truck },
    { label: 'Out for Delivery', completed: atLeast(['out_for_delivery', 'delivered', 'returned']), date: order.outForDeliveryAt, icon: Truck },
    { label: 'Delivered', completed: isDelivered, date: isDelivered ? (order.deliveredAt || order.estimatedDelivery) : null, icon: CheckCircle },
  ];
  if (isCancelled || isReturned) {
    steps.push({ label: isCancelled ? 'Cancelled' : 'Returned', completed: true, date: order.cancelledAt || order.returnedAt || order.updatedAt || order.date || order.createdAt, icon: Clock });
  }

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Track Order</Text>
          <Text className="text-sm text-gray-600">Order #{displayOrderId}</Text>
        </View>
        <Badge variant={status}>{status.toUpperCase()}</Badge>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Card>
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-4">Order Status</Text>
          {steps.map((step, i) => {
            const Icon = step.icon;
            const last = i === steps.length - 1;
            return (
              <View key={step.label} className="flex-row gap-4">
                <View className="items-center">
                  {step.completed ? (
                    <LinearGradient colors={['#22C55E', '#16A34A']} style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}><Icon size={18} color="#FFFFFF" /></LinearGradient>
                  ) : (
                    <View className="w-10 h-10 rounded-full bg-gray-200 items-center justify-center"><Icon size={18} color="#6B7280" /></View>
                  )}
                  {!last ? <View className={`w-0.5 flex-1 min-h-[20px] ${step.completed ? 'bg-green-400' : 'bg-gray-200'}`} /> : null}
                </View>
                <View className={`flex-1 pt-1 ${last ? '' : 'pb-5'}`}>
                  <Text className={`font-semibold text-sm mb-1 ${step.completed ? 'text-gray-800 dark:text-white' : 'text-gray-500'}`}>{step.label}</Text>
                  <Text className="text-xs text-gray-500">{formatDate(step.date)}</Text>
                </View>
              </View>
            );
          })}
        </Card>

        {order.trackingNumber ? (
          <Card>
            <Text className="text-lg font-bold text-gray-800 dark:text-white mb-2">Tracking Number</Text>
            <Text className="text-base font-mono font-semibold text-[#7B0A0A]" selectable>{order.trackingNumber}</Text>
          </Card>
        ) : null}

        {hasAddress ? (
          <Card>
            <View className="flex-row items-center gap-2 mb-3"><MapPin size={18} color="#7B0A0A" /><Text className="text-lg font-bold text-gray-800 dark:text-white">Shipping Address</Text></View>
            <Text className="font-semibold text-gray-800 dark:text-white">{shipping.name || 'N/A'}</Text>
            <Text className="text-sm text-gray-600">{shipping.address || 'N/A'}</Text>
            <Text className="text-sm text-gray-600">{shipping.city || 'N/A'}, {shipping.state || 'N/A'} {shipping.zipCode || 'N/A'}</Text>
          </Card>
        ) : null}

        <Card>
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-3">Order Items</Text>
          <View className="gap-3">
            {items.map((item, i) => {
              const variant = formatVariantLabel(item?.variant);
              return (
                <View key={`${item.id}-${i}`} className="flex-row gap-3 items-center">
                  <View className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100"><Img src={item.image} className="w-full h-full" /></View>
                  <View className="flex-1">
                    <Text className="font-semibold text-gray-800 dark:text-white text-sm" numberOfLines={2}>{item.name}</Text>
                    <Text className="text-xs text-gray-500 mt-0.5">{formatPrice(item.price)} x {item.quantity}</Text>
                    {variant ? <Text className="text-[11px] text-gray-500 mt-0.5">{variant}</Text> : null}
                  </View>
                  <Text className="font-bold text-gray-800 dark:text-white text-sm">{formatPrice(item.price * item.quantity)}</Text>
                </View>
              );
            })}
            {items.length === 0 ? <Text className="text-sm text-gray-500">Item details are not available for this tracking view.</Text> : null}
          </View>
        </Card>

        {order.estimatedDelivery ? (
          <View className="bg-red-50 border border-red-100 rounded-2xl p-4">
            <Text className="text-lg font-bold text-gray-800 mb-1">Estimated Delivery</Text>
            <Text className="text-base font-semibold text-[#7B0A0A]">{formatDate(order.estimatedDelivery)}</Text>
          </View>
        ) : null}

        <Pressable onPress={() => navigate(user?.id ? `/orders/${displayOrderId}` : '/home')} className="py-3.5 rounded-xl bg-[#7B0A0A] items-center">
          <Text className="font-semibold text-white">{user?.id ? 'View Order Details' : 'Continue Shopping'}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

export default TrackOrder;
