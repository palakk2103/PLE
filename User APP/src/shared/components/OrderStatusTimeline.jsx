import { useState } from 'react';
import { Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Check, Package, Truck, Navigation, CheckCircle, XCircle, RotateCcw, Clock, IndianRupee, ArrowRight } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { formatPrice } from '../utils/helpers';

/** Port of shared/components/OrderStatusTimeline.jsx (the web's mobile vertical stepper). */
const DELIVERY_STEPS = [
  { key: 'pending', label: 'Order Confirmed', description: 'Order placed & payment verified', icon: Check, dateField: 'createdAt' },
  { key: 'processing', label: 'Packed', description: 'Items packed & prepared for dispatch', icon: Package, dateField: 'processingAt' },
  { key: 'shipped', label: 'Shipped', description: 'In transit to distribution hub', icon: Truck, dateField: 'shippedAt' },
  { key: 'out_for_delivery', label: 'Out for Delivery', description: 'With delivery partner on the way', icon: Navigation, dateField: 'outForDeliveryAt' },
  { key: 'delivered', label: 'Delivered', description: 'Successfully delivered to customer', icon: CheckCircle, dateField: 'deliveredAt' },
];
const RETURN_STEPS = [
  { key: 'requested', label: 'Return Requested', description: 'Customer submitted return request', icon: RotateCcw },
  { key: 'approved', label: 'Return Accepted', description: 'Verified & approved by seller', icon: Check },
  { key: 'picked_up', label: 'Item Received', description: 'Item received & inventory restored', icon: Package },
  { key: 'refunded', label: 'Refund Dispatched', description: 'Sent to Bank / Wallet', icon: IndianRupee },
];
const ORDER_PROGRESS_INDEX = { pending: 0, processing: 1, shipped: 2, out_for_delivery: 3, delivered: 4 };

const formatTimestamp = (v) => {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};

export default function OrderStatusTimeline({ order, returnRequest = null, showTrackingLink = true }) {
  const navigate = useNavigate();
  const rawStatus = String(order?.status || 'pending').toLowerCase();
  const isCancelled = rawStatus === 'cancelled';
  const isReturned = rawStatus === 'returned' || !!returnRequest;
  const [viewMode, setViewMode] = useState(isReturned ? 'return' : 'delivery');
  if (!order) return null;

  const deliveryIndex = ORDER_PROGRESS_INDEX[rawStatus] ?? (rawStatus === 'delivered' || isReturned ? 4 : 0);
  let returnIndex = 0;
  if (isReturned) {
    const retStatus = String(returnRequest?.status || '').toLowerCase();
    const refStatus = String(returnRequest?.refundStatus || order.refundDetails?.status || '').toLowerCase();
    const refunded = order.paymentStatus === 'refunded' || refStatus === 'processed' || refStatus === 'completed';
    if (rawStatus === 'returned' || refunded || retStatus === 'completed') returnIndex = 3;
    else if (['processing', 'pickup_scheduled', 'picked_up'].includes(retStatus)) returnIndex = 2;
    else if (retStatus === 'approved') returnIndex = 1;
  }
  const isShowingReturn = isReturned && viewMode === 'return';
  // An order waiting on its company PO is placed, not confirmed.
  const poReview = order.companyPo?.reviewStatus;
  const deliverySteps = poReview && poReview !== 'accepted' && !isCancelled
    ? [{ ...DELIVERY_STEPS[0], label: poReview === 'rejected' ? 'PO Rejected' : 'On Hold', description: poReview === 'rejected' ? 'PLE rejected the company PO' : 'Waiting for PLE to verify the company PO', icon: Clock }, ...DELIVERY_STEPS.slice(1)]
    : DELIVERY_STEPS;
  const steps = isShowingReturn ? RETURN_STEPS : deliverySteps;
  const activeIndex = isShowingReturn ? returnIndex : deliveryIndex;

  const deliveryTs = (step) => {
    if (order[step.dateField]) return formatTimestamp(order[step.dateField]);
    if (step.key === 'pending' && order.date) return formatTimestamp(order.date);
    const h = Array.isArray(order.statusHistory) ? order.statusHistory.find((x) => x.status === step.key) : null;
    return h?.timestamp ? formatTimestamp(h.timestamp) : null;
  };
  const returnTs = (idx) => {
    if (idx > returnIndex) return null;
    if (idx === 0) return formatTimestamp(returnRequest?.requestDate || returnRequest?.createdAt || order.updatedAt);
    if (idx === 3) return formatTimestamp(order.refundDetails?.processedAt || returnRequest?.refundDetails?.processedAt || order.updatedAt);
    return formatTimestamp(returnRequest?.updatedAt || order.updatedAt);
  };
  const currentText = isShowingReturn ? 'text-emerald-700' : 'text-[#7B0A0A]';

  return (
    <View className="gap-3">
      {isCancelled ? (
        <View className="bg-red-50 border border-red-200 rounded-2xl p-4 flex-row gap-3">
          <XCircle size={22} color="#DC2626" />
          <View className="flex-1">
            <Text className="font-bold text-red-800">Order Cancelled</Text>
            <Text className="text-sm text-red-700 mt-0.5">{order.cancellationReason || 'This order was cancelled.'}</Text>
            {order.cancelledAt ? <View className="flex-row items-center gap-1 mt-1"><Clock size={11} color="#B91C1C" /><Text className="text-xs text-red-600">Cancelled on {formatTimestamp(order.cancelledAt)}</Text></View> : null}
          </View>
        </View>
      ) : null}
      {isReturned ? (
        <View className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex-row gap-3">
          <RotateCcw size={22} color="#059669" />
          <View className="flex-1">
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text className="text-sm font-bold text-emerald-950">Return Accepted & Refund Processed</Text>
              <View className="bg-emerald-600 px-2 py-0.5 rounded-full"><Text className="text-[10px] font-extrabold uppercase text-white">Refund Completed</Text></View>
            </View>
            <Text className="text-sm text-emerald-700 mt-0.5">
              Your return request has been verified and completed. Refund of{' '}
              <Text className="font-bold text-emerald-800">{formatPrice(returnRequest?.refundAmount || order.refundDetails?.totalRefunded || order.total)}</Text>{' '}
              has been processed to {returnRequest?.refundDestination || order.refundDetails?.destination || 'your account'}.
            </Text>
            {returnRequest?.id ? (
              <View className="flex-row items-center justify-between mt-2">
                <Text className="text-xs text-emerald-700">Return ID: #{returnRequest.id}</Text>
                <Pressable onPress={() => navigate(`/returns/${returnRequest.id}`)} className="flex-row items-center gap-1">
                  <Text className="text-xs font-bold text-emerald-800">View Return Details</Text><ArrowRight size={12} color="#065F46" />
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>
      ) : null}

      <View className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-gray-100 dark:border-zinc-800">
        <View className="flex-row items-start justify-between gap-2 mb-4">
          <View className="flex-1">
            <View className="flex-row items-center gap-2">
              <Text className="font-bold text-gray-800 dark:text-white">{isShowingReturn ? 'Return & Refund Progress' : 'Order Progress'}</Text>
              {isReturned ? <View className="bg-emerald-100 px-2 py-0.5 rounded-full"><Text className="text-[10px] font-bold text-emerald-700">Return Mode</Text></View> : null}
            </View>
            <Text className="text-xs text-gray-500 mt-0.5">{isShowingReturn ? `Live return and refund status for #${order.orderId || order.id}` : `Live delivery updates for #${order.orderId || order.id}`}</Text>
          </View>
          {isReturned ? (
            <Pressable onPress={() => setViewMode(viewMode === 'return' ? 'delivery' : 'return')} className="px-3 py-1.5 rounded-lg bg-gray-100">
              <Text className="text-xs font-semibold text-gray-700">{viewMode === 'return' ? 'View Delivery Steps' : 'View Return Steps'}</Text>
            </Pressable>
          ) : null}
          {!isShowingReturn && order.trackingNumber && showTrackingLink ? (
            <Pressable onPress={() => navigate(`/track-order/${order.orderId || order.id}`)} className="flex-row items-center gap-1 px-3 py-1.5 rounded-lg bg-red-50">
              <Navigation size={12} color="#7B0A0A" /><Text className="text-xs font-bold text-[#7B0A0A]">Live Track</Text>
            </Pressable>
          ) : null}
        </View>

        {steps.map((step, idx) => {
          const done = !isCancelled && activeIndex > idx;
          const current = !isCancelled && activeIndex === idx;
          const ts = isShowingReturn ? returnTs(idx) : deliveryTs(step);
          const Icon = step.icon;
          const last = idx === steps.length - 1;
          return (
            <View key={step.key} className="flex-row gap-3">
              <View className="items-center">
                {current && !isShowingReturn ? (
                  <LinearGradient colors={['#AE020B', '#7B0A0A']} style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' }}><Icon size={13} color="#FFFFFF" /></LinearGradient>
                ) : (
                  <View className={`w-7 h-7 rounded-full items-center justify-center ${done ? 'bg-emerald-500' : current ? 'bg-emerald-600' : 'bg-white border-2 border-gray-300'}`}>
                    <Icon size={13} color={done || current ? '#FFFFFF' : '#9CA3AF'} />
                  </View>
                )}
                {!last ? <View className={`w-0.5 flex-1 min-h-[24px] ${done ? 'bg-emerald-400' : 'bg-gray-200'}`} /> : null}
              </View>
              <View className={`flex-1 ${last ? '' : 'pb-4'}`}>
                <View className="flex-row items-center justify-between gap-2">
                  <Text className={`text-xs font-bold ${current ? currentText : done ? 'text-gray-800 dark:text-white' : 'text-gray-400'}`}>{step.label}</Text>
                  {ts ? <Text className="text-[10px] text-gray-500">{ts}</Text> : null}
                </View>
                <Text className="text-[11px] text-gray-500 mt-0.5">{step.description}</Text>
              </View>
            </View>
          );
        })}

        {!isShowingReturn && order.trackingNumber ? (
          <View className="flex-row items-center gap-2 mt-4 pt-3 border-t border-gray-100">
            <View className="w-2 h-2 rounded-full bg-emerald-500" />
            <Text className="text-xs text-gray-600">Tracking Number:</Text>
            <Text className="text-xs font-bold text-gray-800 dark:text-white">{order.trackingNumber}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}
