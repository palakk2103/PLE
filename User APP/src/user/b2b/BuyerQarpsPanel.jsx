import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import api from '../../shared/utils/api';

const PILL_BADGE = {
  pink: 'bg-pink-100 border-pink-300',
  green: 'bg-emerald-100 border-emerald-300',
  grey: 'bg-slate-100 border-slate-300',
};

const PILL_TEXT = {
  pink: 'text-pink-800',
  green: 'text-emerald-800',
  grey: 'text-slate-700',
};

export function BuyerQarpsPanel({ order }) {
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
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [returnEligibility, setReturnEligibility] = useState(null);

  // Buyer Return / Replacement form
  const [affectedCodesText, setAffectedCodesText] = useState('');
  const [reasonDetails, setReasonDetails] = useState('');
  const [requestType, setRequestType] = useState('RETURN');
  const [evidenceZipUrl, setEvidenceZipUrl] = useState('');

  // Embedded Dispute form
  const [disputeReason, setDisputeReason] = useState('');
  const [chatMap, setChatMap] = useState({});
  const [nudgeMap, setNudgeMap] = useState({});

  const loadQarps = async () => {
    if (!orderId || !isB2B) return;
    setLoading(true);
    setLoadError('');
    setQarps(null);
    setReturnEligibility(null);
    try {
      const res = await api.get(`/user/qarps/orders/${orderId}`);
      setQarps(res?.data?.qarps || null);
      if (!res?.data?.qarps) throw new Error('QARPS data is unavailable for this order.');
      setReturnEligibility(res.data.returnEligibility || null);
    } catch (err) {
      setLoadError(err?.response?.data?.message || err.message || 'Could not load QARPS. Please retry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadQarps();
  }, [orderId, isB2B]);

  if (!isB2B) return null;

  const handleSubmitReturn = async () => {
    let affectedCodes = affectedCodesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!affectedCodes.length) affectedCodes = (qarps?.items || []).map(item => item.assessmentCode);
    if (!returnEligibility?.canRequest) return toast.error(returnEligibility?.message || 'Return eligibility could not be loaded.');
    if (!evidenceZipUrl.trim()) return toast.error('Provide the ZIP video evidence URL for this damage or defect claim.');
    if (!reasonDetails.trim()) {
      return toast.error('Please enter return/replacement reason details.');
    }
    try {
      const res = await api.post(`/user/qarps/orders/${orderId}/returns`, {
        scope: affectedCodesText.trim() ? 'ITEM' : 'WHOLE_ORDER',
        affectedCodes,
        reasonCategory: 'DAMAGED_DEFECTIVE',
        reasonDetails: reasonDetails.trim(),
        evidenceZipUrl: evidenceZipUrl.trim(),
        requestType,
      });
      setQarps(res?.data?.qarps);
      setAffectedCodesText('');
      setReasonDetails('');
      setEvidenceZipUrl('');
      toast.success(`${requestType === 'REPLACEMENT' ? 'Replacement' : 'Return'} request submitted.`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit return request.');
    }
  };

  const handleOpenDispute = async () => {
    if (!disputeReason.trim()) return toast.error('Enter a dispute reason.');
    try {
      const res = await api.post(`/user/qarps/orders/${orderId}/disputes`, {
        reason: disputeReason.trim(),
      });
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
      const res = await api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/messages`, {
        text: text.trim(),
      });
      setQarps(res?.data?.qarps);
      setChatMap({ ...chatMap, [disputeId]: '' });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Message failed.');
    }
  };

  const handleSendNudge = async (disputeId) => {
    const text = nudgeMap[disputeId];
    if (!text?.trim()) return;
    try {
      const res = await api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/nudge`, {
        proposedResolution: text.trim(),
      });
      setQarps(res?.data?.qarps);
      setNudgeMap({ ...nudgeMap, [disputeId]: '' });
      toast.success('Nudge sent.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to send nudge.');
    }
  };

  const handlePayDispute = async (disputeId, amount) => {
    try {
      const res = await api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/pay`, {
        party: 'BUYER',
        amount,
      });
      setQarps(res?.data?.qarps);
      toast.success('Dispute fee recorded.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Payment failed.');
    }
  };

  if (!qarps) return (
    <View className="bg-white rounded-2xl p-4 border border-indigo-200 gap-3 mt-3">
      <Text className="text-sm font-bold text-gray-900">QARPS — Returns &amp; Disputes</Text>
      <Text accessibilityRole={loadError ? 'alert' : 'text'} className="text-xs text-slate-700">
        {loadError || 'Loading QARPS and return eligibility…'}
      </Text>
      {loadError && <Pressable onPress={loadQarps} className="p-2 rounded border border-slate-300">
        <Text className="text-xs text-indigo-700">Retry QARPS</Text>
      </Pressable>}
    </View>
  );

  return (
    <View className="bg-white dark:bg-zinc-900 rounded-2xl p-4 border border-indigo-200 gap-3 mt-3">
      <View className="flex-row justify-between items-center">
        <View className="flex-1">
          <Text className="text-sm font-bold text-gray-900 dark:text-white">
            QARPS (Quality Assurance, Returns & Disputes)
          </Text>
          <Text className="text-[11px] text-gray-500 mt-0.5">
            Track packing verification, request returns/replacements, or open an embedded dispute.
          </Text>
        </View>
        <View className="px-2.5 py-1 rounded-full bg-indigo-50 border border-indigo-200">
          <Text className="text-[10px] font-bold text-indigo-700">
            {loading ? 'LOADING...' : qarps?.status || 'ACTIVATED'}
          </Text>
        </View>
      </View>

      {/* Assessment Codes / Packing Verification */}
      {qarps?.items?.length > 0 ? (
        <View className="border-t border-gray-100 pt-2.5 gap-1.5">
          <Text className="text-[11px] font-bold text-gray-700">
            Assessment Codes ({qarps.items.length})
          </Text>
          {qarps.items.slice(0, 15).map((it) => (
            <View
              key={it.assessmentCode}
              className="flex-row justify-between items-center py-1 border-b border-gray-50"
            >
              <Text className="text-xs font-mono text-gray-800">{it.assessmentCode}</Text>
              <Text className="text-[10px] font-semibold text-gray-500">
                {it.packingStatus}
                {it.crateNumber ? ` · Crate #${it.crateNumber}` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text className="text-[11px] text-gray-500 border-t border-gray-100 pt-2">
          Waiting for seller to declare QARPS assessment codes &amp; crate packing details.
        </Text>
      )}

      {/* Return / Replacement Request */}
      <View className="border-t border-gray-100 pt-3 gap-2">
        <Text className="text-xs font-bold text-gray-900 dark:text-white">
          Submit Return / Replacement
        </Text>
        <Text className="text-xs text-slate-700">
          {returnEligibility?.message || 'Return eligibility could not be loaded. Refresh QARPS to check availability.'}
        </Text>
        {returnEligibility?.deadlineAt && <Text className="text-xs text-slate-600">
          Return deadline: {new Intl.DateTimeFormat('en-IN', {dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'})
            .format(new Date(returnEligibility.deadlineAt))} IST
        </Text>}
        {returnEligibility?.canRequest && <>
        <View className="flex-row gap-2">
          {['RETURN', 'REPLACEMENT'].map((t) => (
            <Pressable
              key={t}
              onPress={() => setRequestType(t)}
              className={`flex-1 py-1.5 rounded-lg border items-center ${
                requestType === t
                  ? 'bg-indigo-600 border-indigo-600'
                  : 'bg-white border-gray-200'
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  requestType === t ? 'text-white' : 'text-gray-700'
                }`}
              >
                {t}
              </Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          placeholder="Affected codes (comma-separated, optional for whole order)"
          value={affectedCodesText}
          onChangeText={setAffectedCodesText}
          className="border border-gray-200 rounded-lg px-3 py-2 text-xs bg-white"
        />
        <TextInput
          placeholder="Evidence ZIP File URL"
          value={evidenceZipUrl}
          onChangeText={setEvidenceZipUrl}
          autoCapitalize="none"
          className="border border-gray-200 rounded-lg px-3 py-2 text-xs bg-white"
        />
        <TextInput
          placeholder="Describe damage / defect / issue..."
          value={reasonDetails}
          onChangeText={setReasonDetails}
          className="border border-gray-200 rounded-lg px-3 py-2 text-xs bg-white"
        />
        <Pressable
          onPress={handleSubmitReturn}
          className="py-2 rounded-lg bg-slate-900 items-center"
        >
          <Text className="text-xs font-semibold text-white">
            Submit {requestType === 'REPLACEMENT' ? 'Replacement' : 'Return'} Request
          </Text>
        </Pressable>
        </>}
      </View>

      {/* Embedded Disputes */}
      <View className="border-t border-gray-100 pt-3 gap-2">
        <Text className="text-xs font-bold text-gray-900 dark:text-white">
          Embedded Order Dispute Window
        </Text>
        <View className="flex-row gap-2">
          <TextInput
            placeholder="Dispute reason..."
            value={disputeReason}
            onChangeText={setDisputeReason}
            className="flex-1 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs bg-white"
          />
          <Pressable
            onPress={handleOpenDispute}
            className="px-3 py-1.5 rounded-lg bg-rose-600 justify-center"
          >
            <Text className="text-xs font-semibold text-white">Open</Text>
          </Pressable>
        </View>

        {(qarps?.disputes || []).map((d) => {
          const pill = d.assignedPersonnel?.pillColor || 'grey';
          const buyerDue = Number(d.billing?.buyerDueInr || 0);
          return (
            <View key={d._id} className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 gap-2">
              <View className="flex-row items-center justify-between flex-wrap gap-1">
                <Text className="text-xs font-bold text-slate-900">
                  {d.disputeNumber} · {d.prioritySlot}
                </Text>
                <View className={`px-2 py-0.5 rounded-full border ${PILL_BADGE[pill] || PILL_BADGE.grey}`}>
                  <Text className={`text-[10px] font-bold ${PILL_TEXT[pill] || PILL_TEXT.grey}`}>
                    {pill.toUpperCase()}
                  </Text>
                </View>
              </View>
              <Text className="text-[11px] text-gray-600">
                Buyer Fee: ₹{buyerDue} ({d.billing?.buyerPaymentStatus || 'UNPAID'})
              </Text>
              {buyerDue > 0 && d.billing?.buyerPaymentStatus !== 'PAID' ? (
                <Pressable
                  onPress={() => handlePayDispute(d._id, buyerDue)}
                  className="self-start px-2.5 py-1 rounded bg-emerald-600"
                >
                  <Text className="text-[10px] font-bold text-white">Pay ₹{buyerDue}</Text>
                </Pressable>
              ) : null}
              <View className="flex-row gap-2">
                <TextInput
                  placeholder="Message..."
                  value={chatMap[d._id] || ''}
                  onChangeText={(v) => setChatMap({ ...chatMap, [d._id]: v })}
                  className="flex-1 border border-gray-200 rounded px-2 py-1 text-xs bg-white"
                />
                <Pressable
                  onPress={() => handleSendChat(d._id)}
                  className="px-3 py-1 rounded bg-slate-900 justify-center"
                >
                  <Text className="text-xs text-white font-semibold">Send</Text>
                </Pressable>
              </View>
              <View className="flex-row gap-2">
                <TextInput
                  placeholder="Propose resolution (nudge)..."
                  value={nudgeMap[d._id] || ''}
                  onChangeText={(v) => setNudgeMap({ ...nudgeMap, [d._id]: v })}
                  className="flex-1 border border-gray-200 rounded px-2 py-1 text-xs bg-white"
                />
                <Pressable
                  onPress={() => handleSendNudge(d._id)}
                  className="px-3 py-1 rounded bg-amber-600 justify-center"
                >
                  <Text className="text-xs text-white font-semibold">Nudge</Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

export default BuyerQarpsPanel;
