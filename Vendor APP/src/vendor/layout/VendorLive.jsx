import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { ShoppingBag, X, User, MapPin, Check } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { openUrl } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import socketService from '../../shared/utils/socket';
import { formatPrice } from '../../shared/utils/helpers';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { updateVendorOrderStatus } from '../../modules/Vendor/services/vendorService';
import { registerFCMToken, setupForegroundNotificationHandler } from '../../services/pushNotificationService';
import { clearOrderAlert, ensureOrderChannel, isNewOrderNotification, showOrderAlert } from '../../services/orderAlerts';

/**
 * What the web's VendorLayout does around every page, for the signed-in
 * seller: refresh the profile, join the seller's socket room, ring and show
 * the Accept / Reject popup for a new order, and toast chat and RFQ updates.
 * Plus what only the app does: register this phone for push.
 */
export function VendorLive() {
  const vendor = useVendorAuthStore((s) => s.vendor);
  const refreshProfile = useVendorAuthStore((s) => s.refreshProfile);
  const vendorId = vendor?.id || vendor?._id;
  const [newOrder, setNewOrder] = useState(null);
  const [updating, setUpdating] = useState(false);
  const shownRef = useRef(null);

  // The "New Order Alerts" channel exists from the first launch, as in the old app,
  // so it shows in the phone's notification settings before any order arrives.
  useEffect(() => { ensureOrderChannel().catch(() => {}); }, []);

  useEffect(() => {
    if (!vendorId) return;
    refreshProfile?.();
    // The seller's own token: this shared endpoint is not under /vendor.
    registerFCMToken(false, localStorage.getItem('vendor-token') || sessionStorage.getItem('vendor-token')).catch(() => {});
  }, [vendorId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!vendorId) return undefined;
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const joinRoom = () => socket.emit('join_user_room', vendorId);
    if (socket.connected) joinRoom();
    socket.on('connect', joinRoom);

    const onNewOrder = (data) => {
      shownRef.current = data;
      setNewOrder(data);
      // The old app's ringtone, until the seller acts on the popup.
      showOrderAlert({ title: '🚨 New Order Received!', body: `Order ID: ${data?.orderId || ''} · ${formatPrice(data?.total || 0)}`, data: { orderId: data?.orderId, dbOrderId: data?.dbOrderId } }).catch(() => {});
    };
    const onChat = (data) => {
      if (String(window.location?.pathname || '').includes('/chat')) return; // already looking at the chats
      toast(`${data?.customerName || 'A customer'}: ${String(data?.message || '').slice(0, 80)}`, { icon: '💬', duration: 5000 });
    };
    const onRfq = (data) => toast(data?.title || `RFQ ${data?.rfqId || ''} updated`, { icon: '🏷️', duration: 5000 });

    socket.on('new_order_placed', onNewOrder);
    socket.on('vendor_chat_notification', onChat);
    socket.on('consumer_rfq_updated', onRfq);
    return () => {
      socket.off('connect', joinRoom);
      socket.off('new_order_placed', onNewOrder);
      socket.off('vendor_chat_notification', onChat);
      socket.off('consumer_rfq_updated', onRfq);
      socket.emit('leave_user_room', vendorId);
    };
  }, [vendorId]);

  // Pushes while the app is open: Android does not show them, so the app does.
  useEffect(() => {
    if (!vendorId) return undefined;
    return setupForegroundNotificationHandler(({ notification, data }) => {
      const merged = { ...data, title: notification.title, body: notification.body };
      if (isNewOrderNotification(merged)) showOrderAlert({ title: notification.title, body: notification.body, data }).catch(() => {});
      else if (notification.title) toast(`${notification.title}${notification.body ? `: ${notification.body}` : ''}`, { icon: '🔔', duration: 5000 });
    });
  }, [vendorId]);

  const close = (order = newOrder) => {
    if (order) clearOrderAlert({ orderId: order.orderId, dbOrderId: order.dbOrderId });
    setNewOrder(null);
  };

  const decide = async (status) => {
    if (!newOrder || updating) return;
    const id = newOrder.orderId || newOrder.dbOrderId;
    setUpdating(true);
    try {
      await updateVendorOrderStatus(id, status);
      close();
      if (status === 'processing') {
        toast.success('Order accepted! Opening details...');
        openUrl(`/vendor/orders/${id}`);
      } else toast.error('Order rejected/cancelled.');
    } catch {
      toast.error(`Failed to ${status === 'processing' ? 'accept' : 'reject'} order. Please try again.`);
    } finally {
      setUpdating(false);
    }
  };

  if (!newOrder) return null;
  const addr = newOrder.shippingAddress;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => !updating && close()} statusBarTranslucent>
      <View className="flex-1 bg-black/60 items-center justify-center px-4">
        <View className="w-full max-w-md bg-white dark:bg-[#1A1A1A] rounded-3xl overflow-hidden" style={{ maxHeight: '88%' }}>
          <View className="flex-row items-center gap-3 px-4 py-3.5 bg-[#AE020B]">
            <View className="w-10 h-10 rounded-full bg-white/20 items-center justify-center"><ShoppingBag size={20} color="#FFFFFF" /></View>
            <View className="flex-1">
              <Text className="text-base font-extrabold text-white">🚨 New Order Received!</Text>
              <Text className="text-xs text-red-100">Order ID: {newOrder.orderId}</Text>
            </View>
            <Pressable onPress={() => close()} disabled={updating} hitSlop={10} accessibilityLabel="Close"><X size={20} color="#FFFFFF" /></Pressable>
          </View>

          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
            <View className="flex-row gap-3">
              <View className="flex-1 p-3 rounded-xl bg-gray-50 dark:bg-white/5">
                <View className="flex-row items-center gap-1"><User size={12} color="#6B7280" /><Text className="text-[10px] font-bold uppercase text-gray-500">Customer</Text></View>
                <Text className="text-sm font-bold text-gray-900 dark:text-white mt-1" numberOfLines={1}>{newOrder.customerName || 'Customer'}</Text>
              </View>
              <View className="flex-1 p-3 rounded-xl bg-green-50">
                <Text className="text-[10px] font-bold uppercase text-green-700">💰 Your Earnings</Text>
                <Text className="text-base font-extrabold text-green-800 mt-1">{formatPrice(newOrder.total)}</Text>
              </View>
            </View>

            {addr ? (
              <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5">
                <View className="flex-row items-center gap-1"><MapPin size={12} color="#6B7280" /><Text className="text-[10px] font-bold uppercase text-gray-500">Delivery Address</Text></View>
                <Text className="text-sm font-semibold text-gray-900 dark:text-white mt-1">{addr.name}</Text>
                <Text className="text-xs text-gray-600 dark:text-gray-400">{[addr.address, addr.city, addr.state, addr.zipCode].filter(Boolean).join(', ')}</Text>
              </View>
            ) : null}

            <View className="gap-2">
              <Text className="text-[10px] font-bold uppercase text-gray-500">Items to Fulfill</Text>
              {(newOrder.items || []).map((item, i) => (
                <View key={i} className="flex-row items-center gap-3">
                  {item.image ? <Img src={item.image} style={{ width: 44, height: 44, borderRadius: 8 }} /> : (
                    <View className="w-11 h-11 rounded-lg bg-gray-100 items-center justify-center"><Text className="text-sm font-bold text-gray-500">{item.name?.charAt(0)}</Text></View>
                  )}
                  <View className="flex-1 min-w-0">
                    <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{item.name}</Text>
                    <Text className="text-xs text-gray-500">Qty: {item.quantity} × {formatPrice(item.price)}</Text>
                  </View>
                  <Text className="text-sm font-bold text-gray-900 dark:text-white">{formatPrice(item.price * item.quantity)}</Text>
                </View>
              ))}
            </View>
          </ScrollView>

          <View className="flex-row gap-3 p-4 border-t border-gray-100 dark:border-white/10">
            <Pressable onPress={() => decide('cancelled')} disabled={updating} className={`flex-1 h-12 rounded-xl border-2 border-red-200 flex-row items-center justify-center gap-1.5 ${updating ? 'opacity-50' : ''}`}>
              <X size={16} color="#DC2626" /><Text className="font-bold text-red-600">{updating ? 'Processing...' : 'Reject Order'}</Text>
            </Pressable>
            <Pressable onPress={() => decide('processing')} disabled={updating} className={`flex-1 h-12 rounded-xl bg-green-600 flex-row items-center justify-center gap-1.5 ${updating ? 'opacity-50' : ''}`}>
              {updating ? <Spinner size={15} /> : <Check size={16} color="#FFFFFF" />}<Text className="font-bold text-white">{updating ? 'Processing...' : 'Accept Order'}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

export default VendorLive;
