import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, View } from 'react-native';
import { ArrowLeft, Clock, CheckCircle, XCircle, Info, Truck, IndianRupee, CreditCard, Folder } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { useReturnStore } from '../../shared/store/returnStore';
import { formatPrice } from '../../shared/utils/helpers';

const STAGES = ['Request Submitted', 'Under Review', 'Approved', 'Pickup Scheduled', 'Picked Up', 'Refund Initiated', 'Refund Completed'];
const Card = ({ children }) => <View className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800">{children}</View>;
const Caps = ({ children }) => <Text className="text-[10px] text-gray-500 uppercase tracking-wider font-semibold">{children}</Text>;

/** UserApp/components/Refund/RefundStatusBadge */
function RefundStatusBadge({ destination }) {
  const isWallet = destination === 'Wallet';
  return (
    <View className="flex-row items-center gap-2 mt-1 bg-gray-50 dark:bg-white/5 border border-gray-100 rounded-xl px-3 py-2">
      {isWallet ? <Folder size={14} color="#7B0A0A" /> : <CreditCard size={14} color="#6B7280" />}
      <View>
        <Text className="text-[10px] text-gray-400 uppercase tracking-wider font-semibold">Refund Destination</Text>
        <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">{isWallet ? 'Wallet' : (destination || 'Original Payment Method')}</Text>
      </View>
    </View>
  );
}

/** Port of UserApp/pages/ReturnDetail.jsx */
export function ReturnDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { fetchReturnRequestById } = useReturnStore();
  const [request, setRequest] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = async () => {
      const data = await fetchReturnRequestById(id);
      if (active) { setRequest(data); setLoading(false); }
    };
    load();
    const onUpdate = (e) => { if (active && e?.detail?.returnRequestId === id) load(); };
    window.addEventListener('return-status-updated', onUpdate);
    return () => { active = false; window.removeEventListener('return-status-updated', onUpdate); };
  }, [id, fetchReturnRequestById]);

  if (loading) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading return details...</Text></Screen>;
  }
  if (!request) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-lg font-bold text-gray-800 dark:text-white mb-2">Return Request Not Found</Text>
        <Pressable onPress={() => navigate('/orders')} className="bg-[#7B0A0A] px-6 py-2 rounded-xl"><Text className="text-white font-semibold">Go to My Orders</Text></Pressable>
      </Screen>
    );
  }

  const isRejected = request.status === 'Rejected';
  const statusIndex = STAGES.indexOf(isRejected ? 'Approved' : request.status);
  const stageStatus = (name, i) => {
    if (isRejected && name === 'Approved') return 'rejected';
    if (isRejected && i > 2) return 'cancelled';
    if (i < statusIndex) return 'completed';
    if (i === statusIndex) return 'active';
    return 'upcoming';
  };
  const refundDone = request.refundStatus === 'Completed' || request.refundStatus === 'processed';
  const wallet = request.refundDestination === 'Wallet';
  // Cash orders are refunded by bank or UPI, even before the refund itself has been started
  const manualRefund = request.refundDetails?.destination === 'Bank/UPI Transfer (Manual)'
    || (request.refundDestination !== 'Wallet' && ['cod', 'cash'].includes(String(request.paymentMethod || '').toLowerCase()));
  const [headBox, headText] = isRejected ? ['bg-red-50 border border-red-200', 'text-red-700'] : request.status === 'Refund Completed' ? ['bg-green-50', 'text-green-700'] : ['bg-red-50 border border-red-200', 'text-[#7B0A0A]'];

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate('/profile')} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Return Details</Text>
          <Text className="text-xs text-gray-500">Return ID: {request.returnId || request.id}</Text>
        </View>
        <View className={`px-3 py-1 rounded-full ${headBox}`}><Text className={`text-xs font-bold ${headText}`}>{request.status}</Text></View>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Card>
          <View className="flex-row items-center justify-between pb-3 border-b border-gray-100 mb-3">
            <Text className="text-xs font-semibold text-gray-500">Order ID:</Text>
            <Pressable onPress={() => navigate(`/orders/${request.orderId}`)}><Text className="text-xs font-bold text-[#7B0A0A] underline">#{request.orderId}</Text></Pressable>
          </View>
          {request.invoiceNumber ? (
            <View className="flex-row items-center justify-between pb-3 border-b border-gray-100 mb-3">
              <Text className="text-xs font-semibold text-gray-500">Invoice No:</Text>
              <Text className="text-xs font-bold text-gray-800 dark:text-white">{request.invoiceNumber}</Text>
            </View>
          ) : null}
          <Text className="text-xs font-bold text-gray-800 dark:text-white mb-2">Returned Items</Text>
          <View className="gap-3">
            {(request.items || []).map((item, idx) => (
              <View key={item.orderItemId || item.id || idx} className="flex-row gap-3 items-center">
                <View className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100 border border-gray-200"><Img src={item.image} className="w-full h-full" /></View>
                <View className="flex-1">
                  <Text className="font-semibold text-gray-800 dark:text-white text-xs" numberOfLines={1}>{item.name}</Text>
                  <Text className="text-xs text-gray-500 mt-0.5">{formatPrice(item.price)} x {item.quantity || 1}</Text>
                </View>
                <Text className="font-bold text-xs text-gray-800 dark:text-white">{formatPrice(Number(item.price || 0) * Number(item.quantity || 1))}</Text>
              </View>
            ))}
          </View>
        </Card>

        <Card>
          <View className="flex-row items-center gap-1.5 mb-3"><IndianRupee size={16} color="#7B0A0A" /><Text className="text-sm font-bold text-gray-800 dark:text-white">Refund Information</Text></View>
          <View className="flex-row gap-4 bg-gray-50 dark:bg-white/5 rounded-xl p-3 border border-gray-200/50 mb-3">
            <View className="flex-1"><Caps>Refund Amount</Caps><Text className="text-lg font-extrabold text-[#7B0A0A]">{formatPrice(request.refundAmount || 0)}</Text></View>
            <View className="flex-1">
              <Caps>Refund Status</Caps>
              {wallet ? (
                <View className="self-start px-2.5 py-1 rounded-md mt-1 bg-green-100"><Text className="text-xs font-bold text-green-700">Credited to Wallet</Text></View>
              ) : (
                <View className={`self-start px-2.5 py-1 rounded-md mt-1 ${refundDone ? 'bg-blue-100 border border-blue-200' : request.refundStatus === 'Processing' ? 'bg-yellow-100' : 'bg-gray-100'}`}>
                  <Text className={`text-xs font-bold ${refundDone ? 'text-blue-800' : request.refundStatus === 'Processing' ? 'text-yellow-700' : 'text-gray-700'}`}>{refundDone ? (manualRefund ? 'Paid' : 'Sent to Bank (In Clearing)') : (request.refundStatus || 'Pending')}</Text>
                </View>
              )}
            </View>
          </View>
          <View className="mb-4"><RefundStatusBadge destination={manualRefund ? 'Bank / UPI Transfer' : (request.refundDestination || 'Original Payment Method')} /></View>
          <View className="gap-2 pt-2">
            <Caps>Refund Log</Caps>
            <View className="flex-row gap-3 items-center">
              <View className={`w-2.5 h-2.5 rounded-full ${refundDone ? (wallet ? 'bg-green-500' : 'bg-blue-600') : 'bg-yellow-500'}`} />
              <Text className="text-xs text-gray-700 font-medium flex-1">
                {manualRefund
                  ? (refundDone ? 'Refund paid by bank or UPI transfer' : 'Waiting for our bank or UPI transfer. Our team will contact you for the details.')
                  : refundDone
                  ? (wallet ? 'Refund Credited to PLE Wallet' : 'Refund Dispatched to Bank • Awaiting Bank Credit (2-4 hrs)')
                  : request.refundStatus === 'Processing'
                    ? (wallet ? 'Refund is being processed to Wallet' : 'Refund is being processed by bank partners')
                    : 'Awaiting product verification/approval for refund initiation'}
              </Text>
            </View>
            {request.refundDetails?.gatewayRefundId ? (
              <View className="mt-2 bg-emerald-50/60 p-2.5 rounded-lg border border-emerald-200 gap-1.5">
                <View className="flex-row justify-between items-center gap-2"><Text className="text-[11px] text-gray-600">Gateway Refund ID:</Text><Text className="text-[11px] font-mono font-bold text-emerald-900" selectable>{request.refundDetails.gatewayRefundId}</Text></View>
                {request.refundDetails?.gatewayRrn ? (
                  <View className="flex-row justify-between items-center pt-1 border-t border-emerald-100 gap-2">
                    <Text className="text-[11px] font-semibold text-emerald-800">Bank Reference (RRN / UTR):</Text>
                    <Text className="text-[11px] font-mono font-extrabold text-emerald-950 bg-emerald-100/80 px-2 py-0.5 rounded" selectable>{request.refundDetails.gatewayRrn}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
            {request.refundDetails?.destination ? (
              <View className="mt-1 bg-gray-50 p-2 rounded-lg border border-gray-100 flex-row justify-between items-center">
                <Text className="text-[11px] text-gray-600">{refundDone ? 'Settled To:' : 'Pay by:'}</Text><Text className="text-[11px] font-bold text-gray-800">{request.refundDetails.destination}</Text>
              </View>
            ) : null}
            {refundDone ? (
              <View className="mt-2.5 p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80">
                <Text className="font-bold mb-1 text-amber-800 text-[11px]">ℹ️ Bank Account Credit Status:</Text>
                <Text className="text-[11px] text-amber-900 leading-relaxed">
                  {manualRefund ? `We paid this by bank or UPI transfer. Reference: ${request.refundDetails.reference || 'not recorded'}.` : wallet ? 'Your refund has been credited to your PLE Wallet.' : 'Your refund has been sent to your original payment method. It can take a few banking days to appear in your account.'}
                  {request.refundDetails?.gatewayRrn ? <> If it does not, share Bank RRN <Text className="text-[11px] font-bold text-amber-900">{request.refundDetails.gatewayRrn}</Text> with your bank.</> : null}
                </Text>
              </View>
            ) : null}
          </View>
        </Card>

        <Card>
          <View className="flex-row items-center gap-1 mb-2"><Info size={13} color="#6B7280" /><Text className="text-xs font-bold text-gray-800 dark:text-white">Return Details</Text></View>
          <View className="gap-3">
            <View><Text className="text-xs text-gray-500">Reason:</Text><Text className="text-xs font-semibold text-gray-800 dark:text-white mt-0.5">{request.reason}</Text></View>
            <View>
              <Text className="text-xs text-gray-500">Description:</Text>
              <Text className="text-xs text-gray-700 bg-gray-50 p-2.5 rounded-xl border border-gray-100 mt-1 leading-relaxed">{request.description}</Text>
            </View>
            {request.notes ? <View><Text className="text-xs text-gray-500">Additional Notes:</Text><Text className="text-xs text-gray-700 mt-0.5">{request.notes}</Text></View> : null}
            {request.rejectionReason ? (
              <View className="bg-red-50 p-3 rounded-xl border border-red-200">
                <Text className="font-bold text-xs text-red-800">Rejection Reason:</Text>
                <Text className="mt-1 font-medium text-xs text-red-800">{request.rejectionReason}</Text>
              </View>
            ) : null}
          </View>
        </Card>

        {request.images?.length ? (
          <Card>
            <Text className="text-xs font-bold text-gray-800 dark:text-white mb-2">Uploaded Images</Text>
            <View className="flex-row flex-wrap gap-2">
              {request.images.map((img, idx) => (
                <Pressable key={idx} onPress={() => { const u = imageUri(img); if (u && /^https?:/.test(u)) Linking.openURL(u); }} className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100 border border-gray-200">
                  <Img src={img} className="w-full h-full" />
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        <Card>
          <View className="flex-row items-center gap-1.5 mb-4"><Truck size={16} color="#7B0A0A" /><Text className="text-sm font-bold text-gray-800 dark:text-white">Return Status Timeline</Text></View>
          {STAGES.map((name, i) => {
            const st = stageStatus(name, i);
            const match = (request.timeline || []).find((t) => t.status === name || (isRejected && name === 'Approved' && t.status === 'Rejected'));
            const time = match ? new Date(match.date).toLocaleDateString('en-US', { hour: '2-digit', minute: '2-digit' }) : '';
            const note = match?.note || '';
            const node = { completed: ['bg-red-600', CheckCircle, '#FFFFFF'], active: ['bg-red-600', Clock, '#FFFFFF'], rejected: ['bg-red-600', XCircle, '#FFFFFF'], cancelled: ['bg-gray-100', XCircle, '#D1D5DB'] }[st] || ['bg-gray-200', Clock, '#9CA3AF'];
            const Icon = node[1];
            const last = i === STAGES.length - 1;
            return (
              <View key={name} className="flex-row gap-3">
                <View className="items-center">
                  <View className={`w-5 h-5 rounded-full items-center justify-center ${node[0]}`}><Icon size={11} color={node[2]} /></View>
                  {!last ? <View className="w-0.5 flex-1 min-h-[20px] bg-gray-200" /> : null}
                </View>
                <View className={`flex-1 flex-row justify-between items-start gap-4 ${last ? '' : 'pb-5'}`}>
                  <View className="flex-1">
                    <Text className={`text-xs font-bold ${st === 'active' ? 'text-[#7B0A0A]' : st === 'rejected' ? 'text-red-600' : st === 'completed' ? 'text-gray-800 dark:text-white' : 'text-gray-400'}`}>{isRejected && name === 'Approved' ? 'Rejected' : name}</Text>
                    {note ? <Text className="text-[11px] text-gray-600 mt-1 bg-gray-50 p-2 rounded-lg border border-gray-100">{note}</Text> : null}
                  </View>
                  {time ? <Text className="text-[10px] text-gray-500">{time}</Text> : null}
                </View>
              </View>
            );
          })}
        </Card>
      </ScrollView>
    </Screen>
  );
}

export default ReturnDetail;
