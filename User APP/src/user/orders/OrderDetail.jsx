import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, View } from 'react-native';
import { Package, Truck, MapPin, CreditCard, RotateCw, ArrowLeft, ShoppingBag, Download, Mail } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import Badge from '../../shared/components/Badge';
import OrderStatusTimeline from '../../shared/components/OrderStatusTimeline';
import { wasNeverPaid } from '../../shared/utils/orderPayment';
import { useOrderStore } from '../../shared/store/orderStore';
import { useCartStore } from '../../shared/store/useStore';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel, getVariantSignature } from '../../shared/utils/variant';
import socketService from '../../shared/utils/socket';
import api from '../../shared/utils/api';
import { openRazorpayCheckout } from '../../services/payments';
import { downloadAndShare } from '../../services/files';
import { CompanyPoOrderStatus } from './OrderParts';
import { BuyerQarpsPanel } from '../b2b/BuyerQarpsPanel';

const Card = ({ children, className = '' }) => (
  <View className={`bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800 ${className}`}>{children}</View>
);
const Row = ({ label, children, strong }) => (
  <View className="flex-row items-center justify-between gap-3">
    <Text className={`text-sm ${strong ? 'font-bold text-gray-800 dark:text-white' : 'text-gray-600'}`}>{label}</Text>
    {typeof children === 'string' || typeof children === 'number'
      ? <Text className={`text-sm ${strong ? 'font-bold text-[#7B0A0A] text-lg' : 'font-semibold text-gray-800 dark:text-white'}`}>{children}</Text>
      : children}
  </View>
);

function ItemRow({ item }) {
  const variant = formatVariantLabel(item?.variant);
  return (
    <View className="flex-row gap-3 items-center">
      <View className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100"><Img src={item.image} className="w-full h-full" /></View>
      <View className="flex-1">
        <Text className="font-semibold text-gray-800 dark:text-white text-sm" numberOfLines={2}>{item.name}</Text>
        <Text className="text-xs text-gray-500 mt-0.5">{formatPrice(item.price)} x {item.quantity}</Text>
        {variant ? <Text className="text-[11px] text-gray-500 mt-0.5">{variant}</Text> : null}
      </View>
      <Text className="font-bold text-gray-800 dark:text-white text-sm">{formatPrice(item.price * item.quantity)}</Text>
    </View>
  );
}

/** Port of UserApp/pages/OrderDetail.jsx. The web's invoice viewer is replaced by the PDF share sheet. */
export function OrderDetail() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { getOrder, cancelOrder, fetchOrderById, fetchUserReturns } = useOrderStore();
  const addItem = useCartStore((s) => s.addItem);
  const [isResolving, setIsResolving] = useState(true);
  const [existingReturn, setExistingReturn] = useState(null);
  const [busy, setBusy] = useState('');

  const storeOrder = useOrderStore((s) => s.orders.find((o) => String(o.id) === String(orderId) || String(o.orderId) === String(orderId)));
  const order = storeOrder || getOrder(orderId);

  useEffect(() => {
    let mounted = true;
    if (orderId) fetchOrderById(orderId).catch(() => null).finally(() => { if (mounted) setIsResolving(false); });
    fetchUserReturns().then((returns) => {
      const found = (returns || []).find((r) => String(r.orderId) === String(orderId));
      if (mounted && found) setExistingReturn(found);
    }).catch(() => null);
    return () => { mounted = false; };
  }, [orderId, fetchOrderById, fetchUserReturns]);

  useEffect(() => {
    if (!order?.userId) return undefined;
    const socket = socketService.getSocket();
    socket.emit('join_user_room', order.userId);
    const onUpdate = (data) => {
      if (String(data?.orderId) === String(order.orderId) || String(data?._id) === String(order.id)) {
        toast(`Order #${data.orderId} status updated to ${data.status}`);
        fetchOrderById(orderId).catch(() => null);
      }
    };
    socket.on('order_status_updated', onUpdate);
    return () => { socket.off('order_status_updated', onUpdate); socket.emit('leave_user_room', order.userId); };
  }, [order?.userId, order?.orderId, order?.id, orderId, fetchOrderById]);

  useEffect(() => {
    if (!isResolving && !order) navigate('/orders', { replace: true });
  }, [isResolving, order, navigate]);

  if (isResolving && !order) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading order...</Text></Screen>;
  }
  if (!order) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-4">Order Not Found</Text>
        <Pressable onPress={() => navigate('/orders')} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Back to Orders</Text></Pressable>
      </Screen>
    );
  }

  const cleanId = order.orderId || order.id || order._id;
  const shipping = order.shippingAddress || {};
  const items = Array.isArray(order.items) ? order.items : [];
  const status = String(order.status || 'pending');
  const formatDate = (d) => new Date(d).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const couponDiscount = (order.discount || 0) - (order.loyaltyDiscount || 0);
  const tb = order.taxBreakdown || {};
  const invoiceEmailed = order.invoiceEmailSent || (order.emailNotifications || []).some((n) => n.status === 'invoice' && n.success);
  const refunded = order.paymentStatus === 'refunded' || order.refundDetails?.totalRefunded > 0;

  const handleDownloadInvoice = async () => {
    if (busy) return;
    setBusy('invoice');
    const id = toast.loading('Downloading official invoice...');
    try {
      await downloadAndShare(`/user/orders/${cleanId}/invoice/pdf`, `Invoice-${cleanId}.pdf`);
      toast.success('Invoice ready', { id });
    } catch {
      toast.error('Failed to download invoice PDF.', { id });
    } finally { setBusy(''); }
  };

  const handleRetryPayment = async () => {
    if (busy) return;
    setBusy('pay');
    const id = toast.loading('Initiating payment gateway...');
    try {
      const response = await api.post('/user/payments/retry', { orderId: cleanId });
      toast.dismiss(id);
      const rzp = response?.data?.data || response?.data || response;
      let result;
      try {
        result = await openRazorpayCheckout({
          key: rzp.key, amount: rzp.amount, currency: rzp.currency, order_id: rzp.id,
          name: 'PLE Marketplace', description: 'Retry Order Payment',
          prefill: { name: shipping.name, email: shipping.email, contact: shipping.phone },
        });
      } catch (err) {
        toast.error(err?.cancelled ? 'Payment checkout cancelled.' : err?.message || 'Payment failed');
        return;
      }
      const vid = toast.loading('Verifying payment...');
      try {
        await api.post('/user/payments/verify', {
          razorpay_payment_id: result.razorpay_payment_id,
          razorpay_order_id: result.razorpay_order_id,
          razorpay_signature: result.razorpay_signature,
          orderId: cleanId,
        });
        toast.success('Payment verified successfully!', { id: vid });
        await fetchOrderById(orderId);
      } catch (e) {
        toast.error(e?.response?.data?.message || e?.message || 'Payment verification failed.', { id: vid });
      }
    } catch (err) {
      toast.dismiss(id);
      toast.error(err?.response?.data?.message || err?.message || 'Failed to retry payment.');
    } finally { setBusy(''); }
  };

  const handleReorder = () => {
    items.forEach((item) => addItem({ id: item.id, name: item.name, price: item.price, image: item.image, quantity: item.quantity, variant: item.variant || undefined }));
    toast.success('Items added to cart!');
    navigate('/checkout');
  };

  const handleCancel = () => {
    Alert.alert('Cancel order', 'Are you sure you want to cancel this order?', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Yes, cancel', style: 'destructive', onPress: async () => {
          if (!['pending', 'processing'].includes(status)) { toast.error('This order cannot be cancelled'); return; }
          try {
            await cancelOrder(order.id);
            toast.success('Order cancelled successfully');
            navigate('/orders');
          } catch (error) { toast.error(error?.message || 'Failed to cancel order'); }
        },
      },
    ]);
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Order Details</Text>
          <Text className="text-sm text-gray-600">Order #{order.id}</Text>
        </View>
        <Badge variant={status}>{status.toUpperCase()}</Badge>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <CompanyPoOrderStatus orderId={order.id} refreshKey={order.status} />
        <OrderStatusTimeline order={order} returnRequest={existingReturn} showTrackingLink />

        <Card>
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-3">Order Items</Text>
          {order.vendorItems?.length ? (
            <View className="gap-3">
              {order.vendorItems.map((group) => (
                <View key={group.vendorId} className="border border-gray-100 dark:border-zinc-800 rounded-xl overflow-hidden">
                  <View className="flex-row items-center justify-between px-3 py-2 bg-red-50">
                    <View className="flex-row items-center gap-2 flex-1"><ShoppingBag size={14} color="#7B0A0A" /><Text className="text-sm font-bold text-red-900" numberOfLines={1}>{group.vendorName}</Text></View>
                    <Text className="text-sm font-bold text-red-900">{formatPrice(group.subtotal)}</Text>
                  </View>
                  <View className="p-3 gap-3">
                    {(group.items || []).map((item, i) => <ItemRow key={`${item.id}-${i}-${getVariantSignature(item?.variant || {})}`} item={item} />)}
                  </View>
                </View>
              ))}
            </View>
          ) : (
            <View className="gap-3">{items.map((item, i) => <ItemRow key={`${item.id}-${i}-${getVariantSignature(item?.variant || {})}`} item={item} />)}</View>
          )}
        </Card>

        <Card>
          <View className="flex-row items-center gap-2 mb-3"><MapPin size={18} color="#7B0A0A" /><Text className="text-lg font-bold text-gray-800 dark:text-white">Shipping Address</Text></View>
          <Text className="font-semibold text-gray-800 dark:text-white">{shipping.name || 'N/A'}</Text>
          <Text className="text-sm text-gray-600">{shipping.address || 'N/A'}</Text>
          <Text className="text-sm text-gray-600">{shipping.city || 'N/A'}, {shipping.state || 'N/A'} {shipping.zipCode || 'N/A'}</Text>
          <Text className="text-sm text-gray-600">{shipping.country || 'N/A'}</Text>
          <Text className="text-sm text-gray-600 mt-1">Phone: {shipping.phone || 'N/A'}</Text>
        </Card>

        <Card>
          <View className="flex-row items-center gap-2 mb-3"><CreditCard size={18} color="#7B0A0A" /><Text className="text-lg font-bold text-gray-800 dark:text-white">Payment Information</Text></View>
          <View className="gap-2">
            <Row label="Payment Method:">{order.paymentMethod === 'card' ? 'Credit/Debit Card' : String(order.paymentMethod || '')}</Row>
            <Row label="Payment Status:">
              <Badge variant={order.paymentStatus === 'paid' ? 'delivered' : order.paymentStatus === 'pending' ? 'pending' : 'cancelled'}>{order.paymentStatus || 'Pending'}</Badge>
            </Row>
            {order.paymentDetails?.razorpayPaymentId || order.walletTransactionId ? (
              <Row label="Transaction ID:"><Text className="text-xs font-mono text-gray-800 dark:text-white flex-shrink" selectable>{order.paymentDetails?.razorpayPaymentId || order.walletTransactionId}</Text></Row>
            ) : null}
            {order.trackingNumber && !wasNeverPaid(order) ? <Row label="Tracking Number:"><Text className="text-sm font-semibold text-gray-800 dark:text-white" selectable>{order.trackingNumber}</Text></Row> : null}
            <Row label="Order Date:">{formatDate(order.date || order.createdAt)}</Row>
            {!wasNeverPaid(order) ? (
            <Row label="Tax Invoice:">
              <Pressable onPress={handleDownloadInvoice} disabled={busy === 'invoice'} className="flex-row items-center gap-1 px-3 py-1.5 rounded-lg bg-[#7B0A0A]">
                {busy === 'invoice' ? <Spinner size={14} /> : <Download size={13} color="#FFFFFF" />}
                <Text className="text-xs font-semibold text-white">Download</Text>
              </Pressable>
            </Row>
            ) : null}
            {invoiceEmailed ? (
              <View className="flex-row items-center gap-2 bg-blue-50 rounded-lg px-3 py-2 mt-1"><Mail size={13} color="#1D4ED8" /><Text className="text-xs text-blue-700">Invoice sent to your registered email</Text></View>
            ) : null}
          </View>
        </Card>

        {refunded ? (
          <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
            <View className="flex-row items-center gap-2 mb-2">
              <View className="w-6 h-6 rounded-full bg-emerald-500 items-center justify-center"><Text className="text-white font-bold text-xs">✓</Text></View>
              <Text className="font-bold text-emerald-900">Refund Processed</Text>
            </View>
            <View className="gap-1">
              <Row label="Total Refunded:"><Text className="font-bold text-emerald-800">{formatPrice(order.refundDetails?.totalRefunded || order.total)}</Text></Row>
              {order.refundDetails?.walletAmountRefunded > 0 ? <Row label="• Credited to PLE Wallet:"><Text className="text-sm font-semibold text-emerald-800">{formatPrice(order.refundDetails.walletAmountRefunded)}</Text></Row> : null}
              {order.refundDetails?.gatewayAmountRefunded > 0 ? <Row label="• Original Payment Method:"><Text className="text-sm font-semibold text-emerald-800">{formatPrice(order.refundDetails.gatewayAmountRefunded)}</Text></Row> : null}
              {order.refundDetails?.gatewayRefundId ? <Row label="Gateway Ref ID:"><Text className="text-xs text-emerald-800" selectable>{order.refundDetails.gatewayRefundId}</Text></Row> : null}
            </View>
          </View>
        ) : null}

        <Card>
          <Text className="text-lg font-bold text-gray-800 dark:text-white mb-3">Order Summary</Text>
          <View className="gap-2">
            <Row label="Subtotal">{formatPrice(order.subtotal)}</Row>
            {couponDiscount > 0 ? <Row label="Coupon Discount"><Text className="text-sm font-semibold text-green-600">-{formatPrice(couponDiscount)}</Text></Row> : null}
            {order.loyaltyDiscount > 0 ? <Row label={`Loyalty Discount (${order.loyaltyPointsRedeemed} Pts)`}><Text className="text-sm font-semibold text-green-600">-{formatPrice(order.loyaltyDiscount)}</Text></Row> : null}
            <Row label="Shipping">{formatPrice(order.shipping)}</Row>
            <Row label="Tax">{formatPrice(order.tax)}</Row>
            {tb.cgst > 0 || tb.igst > 0 ? (
              <View className="pl-3 gap-1">
                {tb.cgst > 0 ? <Row label="CGST"><Text className="text-xs text-gray-600">{formatPrice(tb.cgst)}</Text></Row> : null}
                {tb.sgst > 0 ? <Row label="SGST"><Text className="text-xs text-gray-600">{formatPrice(tb.sgst)}</Text></Row> : null}
                {tb.igst > 0 ? <Row label="IGST"><Text className="text-xs text-gray-600">{formatPrice(tb.igst)}</Text></Row> : null}
                {tb.unsplit > 0 ? <Row label="GST"><Text className="text-xs text-gray-600">{formatPrice(tb.unsplit)}</Text></Row> : null}
              </View>
            ) : null}
            <View className="border-t border-gray-200 dark:border-zinc-800 pt-2"><Row label="Total" strong>{formatPrice(order.total)}</Row></View>
            {order.loyaltyPointsEarned > 0 && !['cancelled', 'returned'].includes(order.status) ? (
              <View className="bg-emerald-50 rounded-lg px-3 py-2">
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm text-emerald-700">{order.status === 'delivered' ? '🎯 Earned:' : '🎯 You will earn:'}</Text>
                  <Text className="text-sm font-bold text-emerald-700">{order.loyaltyPointsEarned} Loyalty Points</Text>
                </View>
                {order.status !== 'delivered' ? <Text className="text-[11px] text-gray-500 mt-1">Points are credited once the order is delivered.</Text> : null}
              </View>
            ) : null}
          </View>
        </Card>

        <View className="gap-3">
          {['pending', 'processing'].includes(status) ? (
            <Pressable onPress={handleCancel} className="py-3 rounded-xl border-2 border-red-500 items-center"><Text className="font-semibold text-red-600">Cancel Order</Text></Pressable>
          ) : null}
          {order.paymentMethod === 'card' && order.paymentStatus !== 'paid' && status !== 'cancelled' ? (
            <Pressable onPress={handleRetryPayment} disabled={busy === 'pay'} className="py-3 rounded-xl bg-amber-500 flex-row items-center justify-center gap-2">
              {busy === 'pay' ? <Spinner size={14} /> : <CreditCard size={18} color="#FFFFFF" />}
              <Text className="font-semibold text-white">{order.awaitingPayment ? 'Pay Now' : 'Retry Payment'}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={handleReorder} className="py-3 rounded-xl bg-[#7B0A0A] flex-row items-center justify-center gap-2"><RotateCw size={18} color="#FFFFFF" /><Text className="font-semibold text-white">Reorder</Text></Pressable>
          {status === 'delivered' ? (
            existingReturn ? (
              <Pressable onPress={() => navigate(`/returns/${existingReturn.id}`)} className="py-3 rounded-xl bg-blue-600 flex-row items-center justify-center gap-2"><Package size={18} color="#FFFFFF" /><Text className="font-semibold text-white">View Return Request ({existingReturn.status})</Text></Pressable>
            ) : (
              <Pressable onPress={() => navigate(`/returns/request/${order.id}`)} className="py-3 rounded-xl bg-orange-500 flex-row items-center justify-center gap-2"><Package size={18} color="#FFFFFF" /><Text className="font-semibold text-white">Return Item</Text></Pressable>
            )
          ) : null}
          {!wasNeverPaid(order) ? (
          <Pressable onPress={() => navigate(`/track-order/${order.id}`)} className="py-3 rounded-xl border-2 border-[#7B0A0A] flex-row items-center justify-center gap-2"><Truck size={18} color="#7B0A0A" /><Text className="font-semibold text-[#7B0A0A]">Track Order</Text></Pressable>
          ) : null}
        </View>
        <BuyerQarpsPanel order={order} />
      </ScrollView>
    </Screen>
  );
}

export default OrderDetail;
