import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, TextInput, View } from 'react-native';
import { ArrowLeft, Briefcase, CheckCircle, XCircle, MessageSquare, Paperclip, Send } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';

const variantFor = (s) => (['Accepted', 'Converted To Order'].includes(s) ? 'success' : s === 'Rejected' ? 'danger' : ['Negotiating', 'Seller Responded'].includes(s) ? 'warning' : 'info');
const Card = ({ children }) => <View className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800">{children}</View>;
const Field = ({ label, children }) => <View style={{ width: '47%' }}><Text className="text-gray-400 text-xs">{label}</Text>{children}</View>;

/** Port of UserApp/pages/RFQDetail.jsx: a business buyer's RFQ with one seller (/user/rfq). */
export function RFQDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [rfq, setRfq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [showCounter, setShowCounter] = useState(false);
  const [counterPrice, setCounterPrice] = useState('');
  const [counterQty, setCounterQty] = useState('');
  const [counterNotes, setCounterNotes] = useState('');

  const load = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/user/rfq/${id}`);
      if (res?.data) {
        setRfq(res.data);
        setCounterPrice(String(res.data.targetPrice ?? ''));
        setCounterQty(String(res.data.quantity ?? ''));
      } else toast.error('Failed to load RFQ details');
    } catch (error) { toast.error(error?.response?.data?.message || 'Error fetching RFQ'); } finally { setLoading(false); }
  };
  useEffect(() => { if (id) load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  const accept = () => Alert.alert('Accept quote', "Are you sure you want to accept the seller's latest quote and place an order?", [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Accept', onPress: async () => {
      try { setBusy(true); const res = await api.post(`/user/rfq/${id}/accept`); toast.success(res?.message || 'Quote accepted! Order has been generated.'); navigate('/orders'); }
      catch (error) { toast.error(error?.response?.data?.message || 'Failed to accept quote'); } finally { setBusy(false); }
    } },
  ]);
  const reject = () => Alert.alert('Reject RFQ', 'Are you sure you want to reject this RFQ/quote? This will close the negotiation.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Reject', style: 'destructive', onPress: async () => {
      try { setBusy(true); const res = await api.post(`/user/rfq/${id}/reject`); toast.success(res?.message || 'RFQ rejected successfully.'); load(); }
      catch (error) { toast.error(error?.response?.data?.message || 'Failed to reject RFQ'); } finally { setBusy(false); }
    } },
  ]);
  const submitCounter = async () => {
    const price = parseInt(counterPrice, 10) || 0;
    const quantity = parseInt(counterQty, 10) || 0;
    if (price <= 0 || quantity <= 0) { toast.error('Please enter valid counter price and quantity'); return; }
    try {
      setBusy(true);
      const res = await api.post(`/user/rfq/${id}/counter`, { price, quantity, notes: counterNotes });
      toast.success(res?.message || 'Counter offer sent successfully!');
      setShowCounter(false); setCounterNotes(''); load();
    } catch (error) { toast.error(error?.response?.data?.message || 'Failed to submit counter offer'); } finally { setBusy(false); }
  };

  if (loading && !rfq) return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-600 font-bold mt-3">Loading RFQ details...</Text></Screen>;
  if (!rfq) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-4">RFQ Not Found</Text>
        <Pressable onPress={() => navigate('/profile')} className="bg-green-600 px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Back to Profile</Text></Pressable>
      </Screen>
    );
  }

  const timeline = rfq.timeline || [];
  const latestOffer = [...timeline].reverse().find((t) => t.senderType === 'seller');
  const canAct = ['Pending', 'Negotiating', 'Seller Responded'].includes(rfq.status);
  const unit = rfq.productId?.unit;

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">RFQ Details</Text>
          <Text className="text-sm text-gray-600">ID: {rfq.rfqId}</Text>
        </View>
        <Badge variant={variantFor(rfq.status)}>{String(rfq.status || '').toUpperCase()}</Badge>
      </View>

      <ScrollView contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 48 }}>
        <Card>
          <Text className="text-base font-bold text-gray-800 dark:text-white mb-3">Product Requested</Text>
          <View className="flex-row items-center gap-3 mb-4">
            <View className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100"><Img src={rfq.productId?.image} className="w-full h-full" /></View>
            <View className="flex-1">
              <Text className="font-semibold text-gray-800 dark:text-white text-sm mb-1">{rfq.productId?.name}</Text>
              <Text className="text-xs text-gray-600">Retail Price: {formatPrice(rfq.productId?.price || 0)} / {unit || 'unit'}</Text>
            </View>
          </View>
          <View className="flex-row flex-wrap gap-4 border-t border-gray-100 pt-3">
            <Field label="RFQ Quantity"><Text className="font-bold text-gray-800 dark:text-white text-sm">{rfq.quantity} {unit || 'units'}</Text></Field>
            <Field label="Target Price"><Text className="font-bold text-gray-800 dark:text-white text-sm">{formatPrice(rfq.targetPrice)} / unit</Text></Field>
            {rfq.expectedDeliveryDate ? <Field label="Expected Delivery"><Text className="font-bold text-gray-800 dark:text-white text-sm">{new Date(rfq.expectedDeliveryDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text></Field> : null}
            {rfq.attachment ? (
              <Field label="Attachment">
                <Pressable onPress={() => Linking.openURL(imageUri(rfq.attachment))} className="flex-row items-center gap-1 mt-0.5"><Paperclip size={12} color="#950A0A" /><Text className="text-primary-600 font-bold text-sm">View File</Text></Pressable>
              </Field>
            ) : null}
          </View>
        </Card>

        <Card>
          <View className="flex-row items-center gap-2 mb-3"><Briefcase size={16} color="#950A0A" /><Text className="text-base font-bold text-gray-800 dark:text-white">Vendor Details</Text></View>
          <Text className="font-bold text-gray-800 dark:text-white text-sm">{rfq.sellerId?.storeName || rfq.sellerId?.name || 'N/A'}</Text>
          <Text className="text-sm text-gray-600">Email: {rfq.sellerId?.email || 'N/A'}</Text>
        </Card>

        <Card>
          <View className="flex-row items-center gap-2 mb-4"><MessageSquare size={16} color="#950A0A" /><Text className="text-base font-bold text-gray-800 dark:text-white">Negotiation History</Text></View>
          {timeline.map((step, index) => {
            const buyer = step.senderType === 'buyer';
            const last = index === timeline.length - 1;
            return (
              <View key={index} className="flex-row gap-3">
                <View className="items-center">
                  <View className={`w-4 h-4 rounded-full border-2 ${buyer ? 'bg-primary-500 border-primary-200' : 'bg-amber-500 border-amber-200'}`} />
                  {!last ? <View className="w-0.5 flex-1 bg-gray-200" /> : null}
                </View>
                <View className={`flex-1 gap-1 ${last ? '' : 'pb-6'}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-bold text-gray-800 dark:text-white">{buyer ? 'Your Offer (Buyer)' : 'Seller Quote'}</Text>
                    <Text className="text-[10px] text-gray-400">{step.timestamp ? new Date(step.timestamp).toLocaleDateString('en-IN', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' }) : ''}</Text>
                  </View>
                  <View className="bg-gray-50 rounded-xl p-3 border border-gray-100">
                    <View className="flex-row justify-between mb-1"><Text className="font-bold text-gray-900 text-sm">Qty: {step.quantity}</Text><Text className="font-bold text-gray-900 text-sm">{formatPrice(step.price)} / unit</Text></View>
                    {step.notes ? <Text className="text-xs text-gray-600 italic">&quot;{step.notes}&quot;</Text> : null}
                  </View>
                </View>
              </View>
            );
          })}
        </Card>

        {canAct ? (
          <View className="bg-white dark:bg-zinc-900 border border-gray-200 rounded-2xl p-4 gap-3">
            <Text className="text-sm font-bold text-gray-700 dark:text-zinc-300">Respond to Seller</Text>
            {latestOffer ? (
              <Pressable onPress={accept} disabled={busy} className={`py-3 bg-emerald-500 rounded-xl flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}>
                <CheckCircle size={18} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Accept Quote & Order</Text>
              </Pressable>
            ) : (
              <View className="bg-amber-50 p-2.5 rounded-xl border border-amber-100"><Text className="text-xs text-amber-600 text-center">Waiting for the seller&apos;s initial quote response.</Text></View>
            )}
            <View className="flex-row gap-3">
              <Pressable onPress={() => setShowCounter(true)} disabled={busy} className="flex-1 py-3 bg-white border border-primary-200 rounded-xl flex-row items-center justify-center gap-2">
                <Send size={15} color="#950A0A" /><Text className="text-primary-600 font-bold text-sm">Counter Offer</Text>
              </Pressable>
              <Pressable onPress={reject} disabled={busy} className="flex-1 py-3 bg-red-50 rounded-xl flex-row items-center justify-center gap-2">
                <XCircle size={15} color="#DC2626" /><Text className="text-red-600 font-bold text-sm">Reject / Close</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <BottomSheet open={showCounter} onClose={() => setShowCounter(false)} title="Submit Counter Offer"
        footer={(
          <View className="flex-row gap-3">
            <Pressable onPress={() => setShowCounter(false)} className="flex-1 py-2.5 rounded-xl border border-gray-300 items-center"><Text className="text-sm font-semibold text-gray-700">Cancel</Text></Pressable>
            <Pressable onPress={submitCounter} disabled={busy} className={`flex-1 py-2.5 rounded-xl bg-primary-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-50' : ''}`}><Send size={14} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Send Offer</Text></Pressable>
          </View>
        )}
      >
        <View className="gap-4">
          <View className="flex-row gap-4">
            <View className="flex-1">
              <Text className="text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">Quantity</Text>
              <TextInput value={counterQty} onChangeText={setCounterQty} keyboardType="number-pad" className="border border-gray-300 rounded-xl px-4 py-2.5 font-bold text-gray-900" />
            </View>
            <View className="flex-1">
              <Text className="text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">Offer Price (₹/unit)</Text>
              <TextInput value={counterPrice} onChangeText={setCounterPrice} keyboardType="number-pad" className="border border-gray-300 rounded-xl px-4 py-2.5 font-bold text-gray-900" />
            </View>
          </View>
          <View>
            <Text className="text-xs font-bold text-gray-700 mb-1.5 uppercase tracking-wider">Message / Notes</Text>
            <TextInput value={counterNotes} onChangeText={setCounterNotes} multiline numberOfLines={3} textAlignVertical="top" placeholder="Specify shipping requirements or negotiation terms..." placeholderTextColor="#9CA3AF"
              className="border border-gray-300 rounded-xl px-4 py-2.5 text-sm text-gray-900 min-h-[80px]" />
          </View>
        </View>
      </BottomSheet>
    </Screen>
  );
}

export default RFQDetail;
