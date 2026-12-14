import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, TextInput, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { ArrowLeft, Camera, Trash2, X, ChevronLeft, ChevronRight } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img, Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { TextField, Select } from '../../kit/form';
import { useOrderStore } from '../../shared/store/orderStore';
import { useReturnStore } from '../../shared/store/returnStore';
import { useAuthStore } from '../../shared/store/authStore';
import { formatPrice } from '../../shared/utils/helpers';

const REASONS = ['Damaged Product', 'Wrong Product Received', 'Missing Parts', 'Defective Item', 'Not As Described', 'Other'];
const Card = ({ children }) => <View className="rounded-2xl p-4 bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800">{children}</View>;
const Label = ({ children }) => <Text className="text-sm font-bold text-gray-800 dark:text-white mb-2">{children}</Text>;
const keyOf = (item) => item.orderItemId || item.id || item.productId;

function DestinationOption({ active, onPress, title, tag, tagClass, body }) {
  return (
    <Pressable onPress={onPress} className={`flex-row items-start gap-3 p-3.5 rounded-xl border ${active ? 'border-[#7B0A0A] bg-red-50/50' : 'border-gray-200 bg-white dark:bg-zinc-900'}`}>
      <View className={`w-4 h-4 mt-0.5 rounded-full border-2 items-center justify-center ${active ? 'border-[#7B0A0A]' : 'border-gray-300'}`}>{active ? <View className="w-2 h-2 rounded-full bg-[#7B0A0A]" /> : null}</View>
      <View className="flex-1">
        <View className="flex-row items-center gap-1.5 flex-wrap">
          <Text className="text-sm font-bold text-gray-900 dark:text-white">{title}</Text>
          <View className={`px-1.5 py-0.5 rounded ${tagClass[0]}`}><Text className={`text-[10px] ${tagClass[1]}`}>{tag}</Text></View>
        </View>
        <Text className="text-xs text-gray-500 mt-0.5">{body}</Text>
      </View>
    </Pressable>
  );
}

/** Port of UserApp/pages/ReturnRequestForm.jsx. Photos are sent as data URLs, as on the web. */
export function ReturnRequestForm() {
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { fetchOrderById } = useOrderStore();
  const { createReturnRequest } = useReturnStore();
  const { user } = useAuthStore();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState({});
  const [quantities, setQuantities] = useState({});
  const [reason, setReason] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [images, setImages] = useState([]);
  const [refundDestination, setRefundDestination] = useState('Original Payment Method');
  const isCashOrder = ['cod', 'cash'].includes(String(order?.paymentMethod || '').toLowerCase());
  const [submitting, setSubmitting] = useState(false);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const fetched = await fetchOrderById(orderId).catch(() => null);
      if (!active) return;
      setOrder(fetched);
      setLoading(false);
      if (fetched?.items) {
        const sel = {}; const qty = {};
        fetched.items.forEach((item) => { sel[keyOf(item)] = true; qty[keyOf(item)] = item.quantity || 1; });
        setSelected(sel); setQuantities(qty);
      }
    })();
    return () => { active = false; };
  }, [orderId, fetchOrderById]);

  if (loading) {
    return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={28} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading order details...</Text></Screen>;
  }
  if (!order) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-lg font-bold text-gray-800 dark:text-white mb-2">Order Not Found</Text>
        <Pressable onPress={() => navigate('/orders')} className="bg-[#7B0A0A] px-6 py-2 rounded-xl"><Text className="text-white font-semibold">Go to Orders</Text></Pressable>
      </Screen>
    );
  }

  const setQty = (id, val, max) => setQuantities((p) => ({ ...p, [id]: Math.max(1, Math.min(max, val || 1)) }));

  const addImages = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 5 - images.length, includeBase64: true, quality: 0.7, maxWidth: 1400, maxHeight: 1400 });
    if (res?.didCancel || !res?.assets?.length) return;
    if (images.length + res.assets.length > 5) { toast.error('You can upload up to 5 images only'); return; }
    setImages((prev) => [...prev, ...res.assets.filter((a) => a.base64).map((a) => `data:${a.type || 'image/jpeg'};base64,${a.base64}`)]);
  };
  const removeImage = (index) => {
    setImages((prev) => prev.filter((_, i) => i !== index));
    if (preview === index) setPreview(null);
    else if (preview > index) setPreview((p) => p - 1);
  };

  const handleSubmit = async () => {
    if (!Object.keys(selected).some((k) => selected[k])) { toast.error('Please select at least one item to return'); return; }
    if (!reason) { toast.error('Please select a return reason'); return; }
    if (description.trim().length < 10) { toast.error('Please provide a detailed description (min 10 characters)'); return; }
    setSubmitting(true);
    const items = order.items.filter((item) => selected[keyOf(item)]).map((item) => ({
      id: keyOf(item), orderItemId: item.orderItemId, productId: item.productId, name: item.name, price: item.price,
      quantity: quantities[keyOf(item)] || 1, image: item.image, reason,
    }));
    const refundAmount = items.reduce((s, i) => s + i.price * i.quantity, 0);
    const result = await createReturnRequest({
      orderId: order.id,
      customer: {
        name: user?.name || order.shippingAddress?.name || 'Customer',
        email: user?.email || order.shippingAddress?.email || 'customer@example.com',
        phone: user?.phone || order.shippingAddress?.phone || '',
      },
      items, reason, description, notes, images, refundAmount, refundDestination,
    });
    setSubmitting(false);
    if (result) navigate(`/returns/${result.id}`, { replace: true });
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View>
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Return Items</Text>
          <Text className="text-xs text-gray-500">Order #{order.id}</Text>
        </View>
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 16, paddingBottom: 40 }}>
        <Card>
          <Text className="text-sm font-bold text-gray-800 dark:text-white mb-3">Select items to return</Text>
          {order.items.map((item, i) => {
            const id = keyOf(item);
            const on = !!selected[id];
            const max = item.quantity || 1;
            return (
              <View key={id} className={`flex-row gap-3 items-start ${i < order.items.length - 1 ? 'border-b border-gray-100 pb-3 mb-3' : ''}`}>
                <View className="mt-1"><Checkbox checked={on} onChange={() => setSelected((p) => ({ ...p, [id]: !p[id] }))} size={20} color="#7B0A0A" accessibilityLabel={item.name} /></View>
                <View className="w-12 h-12 rounded-xl overflow-hidden bg-gray-100"><Img src={item.image} className="w-full h-full" /></View>
                <View className="flex-1">
                  <Text className="font-semibold text-gray-800 dark:text-white text-xs" numberOfLines={1}>{item.name}</Text>
                  <Text className="text-xs text-gray-500 mt-0.5">{formatPrice(item.price)}</Text>
                  {on ? (
                    <View className="flex-row items-center gap-2 mt-2">
                      <Text className="text-[11px] text-gray-600 font-medium">Qty:</Text>
                      <Pressable onPress={() => setQty(id, (quantities[id] || 1) - 1, max)} className="w-6 h-6 rounded border border-gray-200 items-center justify-center"><Text className="text-xs font-bold text-gray-700">−</Text></Pressable>
                      <TextInput
                        value={String(quantities[id] || 1)}
                        onChangeText={(t) => setQty(id, parseInt(t, 10), max)}
                        keyboardType="number-pad"
                        className="w-10 text-center text-xs py-0.5 border border-gray-200 rounded text-gray-800 dark:text-white"
                      />
                      <Pressable onPress={() => setQty(id, (quantities[id] || 1) + 1, max)} className="w-6 h-6 rounded border border-gray-200 items-center justify-center"><Text className="text-xs font-bold text-gray-700">+</Text></Pressable>
                      <Text className="text-[10px] text-gray-400">max {max}</Text>
                    </View>
                  ) : null}
                </View>
              </View>
            );
          })}
        </Card>

        <Card>
          <Label>Reason for Return</Label>
          <Select value={reason} onChange={setReason} options={REASONS} placeholder="Select a reason" title="Reason for Return" />
        </Card>

        <Card>
          <Label>Detailed Description</Label>
          <TextField value={description} onChangeText={setDescription} multiline numberOfLines={4} placeholder="Please explain in detail why you are returning the product..." />
        </Card>

        <Card>
          <Label>Upload Product Images (Max 5)</Label>
          <View className="flex-row flex-wrap gap-2 items-center">
            {images.map((img, index) => (
              <Pressable key={index} onPress={() => setPreview(index)} className="w-16 h-16 rounded-xl overflow-hidden bg-gray-100 border border-gray-200">
                <Image source={{ uri: img }} style={{ width: '100%', height: '100%' }} />
                <Pressable onPress={() => removeImage(index)} hitSlop={6} className="absolute top-0.5 right-0.5 p-1 bg-red-600 rounded-full"><Trash2 size={10} color="#FFFFFF" /></Pressable>
              </Pressable>
            ))}
            {images.length < 5 ? (
              <Pressable onPress={addImages} className="w-16 h-16 rounded-xl border-2 border-dashed border-gray-300 items-center justify-center bg-gray-50">
                <Camera size={18} color="#9CA3AF" />
                <Text className="text-[9px] text-gray-500 mt-1">Add Image</Text>
              </Pressable>
            ) : null}
          </View>
        </Card>

        <Card>
          <Text className="text-sm font-bold text-gray-800 dark:text-white mb-1">Choose Refund Destination</Text>
          <Text className="text-xs text-gray-500 mb-3">Select where you want your refund credited once approved.</Text>
          <View className="gap-2.5">
            {['b2bAdmin', 'b2bEmployee'].includes(user?.role) && <DestinationOption active={refundDestination === 'Wallet'} onPress={() => setRefundDestination('Wallet')} title="PLE Wallet" tag="⚡ INSTANT" tagClass={['bg-emerald-100', 'font-extrabold text-emerald-800']} body="Credited instantly upon approval. Can be used anytime for any future order." />}
            <DestinationOption active={refundDestination === 'Original Payment Method'} onPress={() => setRefundDestination('Original Payment Method')} title={isCashOrder ? 'Bank / UPI Transfer' : 'Original Payment Method'} tag={isCashOrder ? 'After approval' : '3-5 Business Days'} tagClass={['bg-gray-100', 'font-semibold text-gray-700']} body={isCashOrder ? 'This was a cash order, so we pay you by bank or UPI transfer. Our team will contact you for the details.' : 'Refunded directly back to your original Bank Account, Card, or UPI ID.'} />
          </View>
        </Card>

        <Card>
          <Label>Additional Notes (Optional)</Label>
          <TextField value={notes} onChangeText={setNotes} multiline numberOfLines={2} placeholder="Any extra details or preferences..." />
        </Card>

        <Pressable onPress={handleSubmit} disabled={submitting} className={`w-full py-3.5 rounded-xl bg-green-600 items-center ${submitting ? 'opacity-75' : ''}`}>
          <Text className="text-white font-bold text-sm">{submitting ? 'Submitting Request...' : 'Submit Request'}</Text>
        </Pressable>
      </ScrollView>

      <Modal visible={preview !== null} transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <Pressable onPress={() => setPreview(null)} className="flex-1 bg-black/90 items-center justify-center p-4">
          <Pressable onPress={() => setPreview(null)} className="absolute top-10 right-4 w-12 h-12 bg-white/10 rounded-full items-center justify-center"><X size={24} color="#FFFFFF" /></Pressable>
          {preview !== null && images[preview] ? <Image source={{ uri: images[preview] }} style={{ width: '100%', height: '75%' }} resizeMode="contain" /> : null}
          {images.length > 1 ? (
            <>
              <Pressable onPress={() => setPreview((p) => (p - 1 + images.length) % images.length)} className="absolute left-2 w-10 h-10 bg-white/10 rounded-full items-center justify-center"><ChevronLeft size={24} color="#FFFFFF" /></Pressable>
              <Pressable onPress={() => setPreview((p) => (p + 1) % images.length)} className="absolute right-2 w-10 h-10 bg-white/10 rounded-full items-center justify-center"><ChevronRight size={24} color="#FFFFFF" /></Pressable>
              <View className="absolute bottom-12 bg-black/50 px-4 py-1.5 rounded-full"><Text className="text-white text-xs font-medium">{(preview ?? 0) + 1} / {images.length}</Text></View>
            </>
          ) : null}
        </Pressable>
      </Modal>
    </Screen>
  );
}

export default ReturnRequestForm;
