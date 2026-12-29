import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import api from '../../shared/utils/api';

export function QarpsOrderPanel({ order }) {
  const orderId = order?._id;
  const isB2B = Boolean(
    order &&
      (order.orderType !== 'b2c' ||
        order.companyId ||
        order.rfqId ||
        order.multiRfqId ||
        order.requestProductId)
  );
  const [qarps, setQarps] = useState(null);
  const [pieces, setPieces] = useState('');
  const [crates, setCrates] = useState('1');
  const [disputeReason, setDisputeReason] = useState('');
  const [chatMap, setChatMap] = useState({});

  const loadQarps = async () => {
    if (!orderId || !isB2B) return;
    try {
      const res = await api.get(`/vendor/qarps/orders/${orderId}`);
      setQarps(res?.data?.qarps || null);
    } catch {
      // ignore if ineligible
    }
  };

  useEffect(() => {
    loadQarps();
  }, [orderId, isB2B]);

  if (!isB2B) return null;

  const handleDeclare = async () => {
    const p = Number(pieces || 0);
    const c = Number(crates || 1);
    if (p <= 0 || c <= 0) return toast.error('Enter valid pieces & crates.');
    const base = Math.floor(p / c);
    const rem = p % c;
    const crateAllocations = Array.from({ length: c }, (_, idx) => ({
      crateNumber: idx + 1,
      productAllocations: [{ productName: order?.items?.[0]?.name || 'B2B Item', quantity: idx === c - 1 ? base + rem : base }],
    }));
    try {
      const res = await api.post(`/vendor/qarps/orders/${orderId}/declare-codes`, {
        totalPieces: p,
        totalCrates: c,
        crateAllocations,
      });
      setQarps(res?.data?.qarps);
      toast.success('Assessment codes generated.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to generate codes.');
    }
  };

  const handlePackItem = async (assessmentCode) => {
    try {
      const res = await api.post(`/vendor/qarps/orders/${orderId}/pack-item`, { assessmentCode, stickersVerified: true });
      setQarps(res?.data?.qarps);
      toast.success(`${assessmentCode} packed (irrevocable).`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Pack failed.');
    }
  };

  const handleOpenDispute = async () => {
    if (!disputeReason.trim()) return;
    try {
      const res = await api.post(`/vendor/qarps/orders/${orderId}/disputes`, { reason: disputeReason });
      setQarps(res?.data?.qarps);
      setDisputeReason('');
      toast.success('Embedded order dispute opened.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to open dispute.');
    }
  };

  const handleSendChat = async (disputeId) => {
    const text = chatMap[disputeId];
    if (!text?.trim()) return;
    try {
      const res = await api.post(`/vendor/qarps/orders/${orderId}/disputes/${disputeId}/messages`, { text });
      setQarps(res?.data?.qarps);
      setChatMap({ ...chatMap, [disputeId]: '' });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Message failed.');
    }
  };

  return (
    <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-indigo-200 space-y-3 mt-4">
      <View className="flex-row justify-between items-center">
        <Text className="text-sm font-bold text-gray-900 dark:text-white">QARPS (B2B Packing & Dispute)</Text>
        <Text className="text-xs font-semibold text-indigo-700">{qarps?.status || 'ACTIVATED'}</Text>
      </View>

      {qarps && qarps.items?.length === 0 && (
        <View className="space-y-2">
          <TextInput placeholder="Total Pieces" keyboardType="numeric" value={pieces} onChangeText={setPieces} className="border rounded-lg px-3 py-2 text-xs" />
          <TextInput placeholder="Number of Crates" keyboardType="numeric" value={crates} onChangeText={setCrates} className="border rounded-lg px-3 py-2 text-xs" />
          <Pressable onPress={handleDeclare} className="px-3 py-2 rounded-lg bg-slate-900 items-center">
            <Text className="text-xs font-semibold text-white">Generate QARPS Codes</Text>
          </Pressable>
        </View>
      )}

      {(qarps?.items || []).slice(0, 20).map((it) => (
        <View key={it.assessmentCode} className="flex-row justify-between items-center border-t border-gray-100 pt-2">
          <Text className="text-xs font-semibold">{it.assessmentCode} ({it.packingStatus})</Text>
          {it.packingStatus === 'PENDING' && (
            <Pressable onPress={() => handlePackItem(it.assessmentCode)} className="px-2.5 py-1 rounded bg-emerald-600">
              <Text className="text-[11px] font-semibold text-white">Item Packed</Text>
            </Pressable>
          )}
        </View>
      ))}

      <View className="border-t border-gray-200 pt-3 space-y-2">
        <Text className="text-xs font-bold">Embedded Order Dispute Window</Text>
        <View className="flex-row gap-2">
          <TextInput placeholder="Dispute reason..." value={disputeReason} onChangeText={setDisputeReason} className="flex-1 border rounded-lg px-2.5 py-1.5 text-xs" />
          <Pressable onPress={handleOpenDispute} className="px-3 py-1.5 rounded-lg bg-rose-600 justify-center">
            <Text className="text-xs font-semibold text-white">Open</Text>
          </Pressable>
        </View>
        {(qarps?.disputes || []).map((d) => (
          <View key={d._id} className="p-2.5 rounded-lg bg-slate-50 border space-y-1.5">
            <Text className="text-xs font-bold">{d.disputeNumber} · {d.prioritySlot} · Pill: {d.assignedPersonnel?.pillColor || 'grey'}</Text>
            <Text className="text-[11px] text-gray-600">Seller Fee (Day 31+ ₹10/day): ₹{d.billing?.sellerDueInr || 0} ({d.billing?.sellerPaymentStatus || 'UNPAID'})</Text>
            <View className="flex-row gap-2">
              <TextInput
                placeholder="Message..."
                value={chatMap[d._id] || ''}
                onChangeText={(v) => setChatMap({ ...chatMap, [d._id]: v })}
                className="flex-1 border rounded px-2 py-1 text-xs bg-white"
              />
              <Pressable onPress={() => handleSendChat(d._id)} className="px-3 py-1 rounded bg-slate-900 justify-center">
                <Text className="text-xs text-white font-semibold">Send</Text>
              </Pressable>
            </View>
          </View>
        ))}
      </View>
    </View>
  );
}
export default QarpsOrderPanel;
