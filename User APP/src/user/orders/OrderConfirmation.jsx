import { isAwaitingPayment } from '../../shared/utils/orderPayment';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { CheckCircle, FileText, Download, Eye, Truck } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { useOrderStore } from '../../shared/store/orderStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';
import { downloadAndShare } from '../../services/files';
import { CompanyPoOrderStatus } from './OrderParts';

/** Port of UserApp/pages/OrderConfirmation.jsx (/order-confirmation/:orderId). */
export function OrderConfirmation() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { getOrder, fetchOrderById, lastError } = useOrderStore();
  const [resolving, setResolving] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const order = getOrder(orderId);
  const items = Array.isArray(order?.items) ? order.items : [];
  const displayId = order?.id || order?.orderId || orderId;
  const earned = parseInt(localStorage.getItem(`earned_points_${order?.id}`) || '0', 10);

  // Only a paid or cash order is "confirmed"; anything else goes to the order itself.
  useEffect(() => {
    if (!orderId) return undefined;
    let mounted = true;
    Promise.resolve(fetchOrderById(orderId)).then((fresh) => {
      if (mounted && fresh && (isAwaitingPayment(fresh) || String(fresh.status).toLowerCase() === 'cancelled')) {
        navigate(`/orders/${orderId}`, { replace: true });
      }
    }).catch(() => null);
    return () => { mounted = false; };
  }, [orderId, fetchOrderById, navigate]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      if (!order && orderId) await fetchOrderById(orderId);
      if (mounted) setResolving(false);
    })();
    return () => { mounted = false; };
  }, [order, orderId, fetchOrderById]);

  const invoice = async () => {
    if (!displayId) return;
    setDownloading(true);
    try {
      await downloadAndShare(`/user/orders/${displayId}/invoice/pdf`, `Invoice-${displayId}.pdf`);
    } catch {
      toast.error('Failed to download invoice PDF.');
    } finally {
      setDownloading(false);
    }
  };

  if (resolving) return <Screen><View className="flex-1 items-center justify-center"><Spinner size={32} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading order...</Text></View></Screen>;
  if (!order) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-xl font-bold text-gray-800 mb-2">Order Not Found</Text>
          {lastError ? <Text className="text-gray-500 mb-4 text-center">{lastError}</Text> : null}
          <Pressable onPress={() => navigate('/home', { reset: true })} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Go Home</Text></Pressable>
        </View>
      </Screen>
    );
  }
  const date = (d) => { const x = new Date(d); return d && !Number.isNaN(x.getTime()) ? x.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'N/A'; };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 32 }}>
        <View className="items-center pt-6">
          <View className="w-24 h-24 rounded-full bg-emerald-500 items-center justify-center mb-4"><CheckCircle size={52} color="#FFFFFF" /></View>
          <Text className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Order Confirmed!</Text>
          <Text className="text-gray-600 text-center px-4">Thank you for your purchase. Your order has been received and is being processed.</Text>
        </View>
        {earned > 0 ? (
          <View className="flex-row items-center gap-3 bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
            <Text className="text-2xl">🎉</Text>
            <View className="flex-1"><Text className="font-bold text-emerald-800">You earned {earned} Loyalty Points!</Text><Text className="text-xs text-emerald-700">Use these points on your next checkout to save money.</Text></View>
          </View>
        ) : null}
        <CompanyPoOrderStatus orderId={displayId} />
        <View className="bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-gray-100 dark:border-zinc-800 gap-3">
          <View className="items-center pb-3 border-b border-gray-100">
            <Text className="text-xs text-gray-500">Order Number</Text>
            <Text className="text-lg font-bold text-[#7B0A0A]">{displayId}</Text>
            {order.trackingNumber ? <><Text className="text-xs text-gray-500 mt-2">Tracking Number</Text><Text className="font-semibold text-gray-800">{order.trackingNumber}</Text></> : null}
          </View>
          {[['Order Date', date(order.date || order.createdAt)], ['Total Amount', formatPrice(order.total)], ['Payment Method', order.paymentMethod || 'N/A']].map(([l, v]) => (
            <View key={l} className="flex-row justify-between"><Text className="text-sm text-gray-600">{l}</Text><Text className="text-sm font-semibold text-gray-900 dark:text-white capitalize">{v}</Text></View>
          ))}
          <View className="flex-row items-center justify-between">
            <Text className="text-sm text-gray-600">Tax Invoice</Text>
            <View className="flex-row gap-2">
              <Pressable onPress={invoice} className="flex-row items-center gap-1 px-2.5 py-1 rounded-lg bg-gray-100"><FileText size={12} color="#374151" /><Text className="text-xs font-semibold text-gray-700">View</Text></Pressable>
              <Pressable onPress={invoice} disabled={downloading} className="flex-row items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50"><Download size={12} color="#7B0A0A" /><Text className="text-xs font-semibold text-[#7B0A0A]">Download</Text></Pressable>
            </View>
          </View>
        </View>
        <View className="bg-white dark:bg-zinc-900 rounded-2xl p-5 border border-gray-100 dark:border-zinc-800 gap-3">
          <Text className="text-base font-bold text-gray-900 dark:text-white">Order Items</Text>
          {items.slice(0, 3).map((item, i) => (
            <View key={item.id || i} className="flex-row items-center gap-3">
              <View className="w-14 h-14 rounded-lg bg-gray-50 overflow-hidden p-1"><Image source={{ uri: imageUri(item.image) || undefined }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /></View>
              <View className="flex-1">
                <Text numberOfLines={1} className="text-sm font-semibold text-gray-800 dark:text-white">{item.name}</Text>
                <Text className="text-xs text-gray-500">{formatPrice(item.price)} x {item.quantity}</Text>
                {formatVariantLabel(item?.variant) ? <Text className="text-[11px] text-gray-400">{formatVariantLabel(item.variant)}</Text> : null}
              </View>
              <Text className="text-sm font-bold text-gray-900 dark:text-white">{formatPrice(item.price * item.quantity)}</Text>
            </View>
          ))}
          {items.length > 3 ? <Text className="text-xs text-gray-500 text-center">+{items.length - 3} more item{items.length - 3 !== 1 ? 's' : ''}</Text> : null}
          {!items.length ? <Text className="text-sm text-gray-500">No item details available for this order.</Text> : null}
        </View>
        <View className="gap-3">
          <View className="flex-row gap-3">
            <Pressable onPress={invoice} className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl border border-gray-300 bg-white"><Eye size={15} color="#374151" /><Text className="font-semibold text-gray-700">View Invoice</Text></Pressable>
            <Pressable onPress={invoice} disabled={downloading} className="flex-1 flex-row items-center justify-center gap-2 py-3 rounded-xl border border-gray-300 bg-white"><Download size={15} color="#374151" /><Text className="font-semibold text-gray-700">{downloading ? 'Downloading...' : 'Download PDF'}</Text></Pressable>
          </View>
          <Pressable onPress={() => navigate(`/orders/${displayId}`)} className="flex-row items-center justify-center gap-2 py-3.5 rounded-xl bg-[#7B0A0A]"><Eye size={16} color="#FFFFFF" /><Text className="font-bold text-white">View Order Details</Text></Pressable>
          <Pressable onPress={() => navigate(`/track-order/${displayId}`)} className="flex-row items-center justify-center gap-2 py-3.5 rounded-xl border-2 border-[#7B0A0A]"><Truck size={16} color="#7B0A0A" /><Text className="font-bold text-[#7B0A0A]">Track Order</Text></Pressable>
          <Pressable onPress={() => navigate('/home', { reset: true })} className="py-3 items-center"><Text className="font-semibold text-gray-600">Continue Shopping</Text></Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default OrderConfirmation;
