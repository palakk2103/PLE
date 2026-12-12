import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Lock, Clock, AlertCircle, Send, Info } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ConfirmSheet, ReasonSheet } from '../../kit/VendorDialogs';
import { Pill, money, fmtDate, fmtDateTime } from '../components/ui';
import api from '../../shared/utils/api';

const offerTone = (s) => (s === 'accepted' ? 'green' : s === 'rejected' ? 'red' : s === 'superseded' ? 'gray' : 'yellow');

/**
 * Port of Vendor/components/VendorNegotiationModal: a managed shop's supply
 * price negotiation with PLE (accept, reject or counter the admin's offer).
 */
export function NegotiationSheet({ open, onClose, productId, productName, onUpdated }) {
  const [neg, setNeg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [counterOpen, setCounterOpen] = useState(false);
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmAccept, setConfirmAccept] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);

  useEffect(() => {
    if (!open || !productId) {
      setNeg(null); setCounterOpen(false); setPrice(''); setNotes('');
      return;
    }
    (async () => {
      setLoading(true);
      try {
        const res = await api.get(`/vendor/products/${productId}/negotiation`);
        setNeg(res?.data?.data || res?.data || null);
      } catch (err) {
        toast.error(err?.response?.data?.message || 'Failed to load negotiation details');
        onClose();
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, productId]);

  const act = async (path, body, success) => {
    setBusy(true);
    try {
      const res = await api.post(`/vendor/products/${productId}/negotiation/${path}`, body);
      toast.success(success);
      setNeg(res?.data?.data || res?.data || null);
      onUpdated?.();
      return true;
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Something went wrong');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const counter = async () => {
    const n = Number(price);
    if (!n || n <= 0) return toast.error('Please enter a valid supply price greater than 0');
    if (await act('counter-offer', { price: n, notes }, 'Counter-offer submitted to Admin.')) {
      setCounterOpen(false); setPrice(''); setNotes('');
    }
  };

  const offer = neg?.currentOffer;
  const locked = neg?.isLocked;
  const canRespond = !locked && offer && offer.status === 'pending' && offer.offeredByRole === 'admin';
  const awaiting = !locked && offer && offer.status === 'pending' && offer.offeredByRole === 'managed_vendor';

  return (
    <>
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Commercial Price Negotiation"
        subtitle={productName || 'Product'}
        footer={canRespond && !counterOpen ? (
          <View className="gap-2">
            <View className="flex-row gap-2">
              <Pressable disabled={busy} onPress={() => setRejectOpen(true)} className="flex-1 h-11 rounded-xl border border-red-300 items-center justify-center"><Text className="font-semibold text-red-600">Reject</Text></Pressable>
              <Pressable disabled={busy} onPress={() => setCounterOpen(true)} className="flex-1 h-11 rounded-xl border border-gray-300 dark:border-white/20 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Counter</Text></Pressable>
            </View>
            <Pressable disabled={busy} onPress={() => setConfirmAccept(true)} className="h-12 rounded-xl bg-emerald-600 items-center justify-center flex-row gap-2">
              {busy ? <Spinner size={15} /> : null}
              <Text className="font-bold text-white">Accept {money(offer?.price)}</Text>
            </Pressable>
          </View>
        ) : null}
      >
        {loading ? (
          <Text className="py-8 text-center text-xs text-gray-500">Loading negotiation terms...</Text>
        ) : (
          <View className="gap-3.5 pb-2">
            {locked ? (
              <View className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 flex-row gap-2.5">
                <Lock size={18} color="#059669" />
                <View className="flex-1 gap-1">
                  <Text className="font-bold text-emerald-900 text-sm">Commercial Supply Price Locked</Text>
                  <Text className="text-xs text-emerald-800">Agreed Contract Supply Price: <Text className="font-bold">{money(neg?.finalAgreedPrice)}</Text> (Agreed on {fmtDate(neg?.lockedAt)})</Text>
                  <Text className="text-xs text-emerald-700">This agreed price is contractually locked and will be used for all order fulfillment payouts.</Text>
                </View>
              </View>
            ) : neg?.status === 'rejected' ? (
              <View className="p-3.5 rounded-xl bg-red-50 border border-red-200 flex-row gap-2.5">
                <AlertCircle size={18} color="#DC2626" />
                <View className="flex-1"><Text className="font-bold text-red-900 text-sm">Negotiation Rejected / Closed</Text><Text className="text-xs text-red-800">Commercial terms for this submission were not agreed upon.</Text></View>
              </View>
            ) : canRespond ? (
              <View className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2.5">
                <Clock size={18} color="#2563EB" />
                <View className="flex-1 gap-1">
                  <Text className="font-bold text-blue-900 text-sm">Admin Counter-Offer: {money(offer?.price)}</Text>
                  <Text className="text-xs text-blue-800">Admin offered a supply price of {money(offer?.price)}. You can accept this price, reject it, or submit a counter-offer.</Text>
                  {offer?.notes ? <Text className="text-xs text-blue-700 italic">Admin Note: “{offer.notes}”</Text> : null}
                </View>
              </View>
            ) : awaiting ? (
              <View className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 flex-row gap-2.5">
                <Clock size={18} color="#D97706" />
                <View className="flex-1"><Text className="font-bold text-amber-900 text-sm">Awaiting Admin Response</Text><Text className="text-xs text-amber-800">Your latest supply offer of <Text className="font-bold">{money(offer?.price)}</Text> is currently under review by Admin.</Text></View>
              </View>
            ) : null}

            <View className="flex-row gap-2">
              <View className="flex-1 p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10">
                <Text className="text-[10px] text-gray-500 uppercase font-bold">Initial Requested Price</Text>
                <Text className="text-base font-bold text-gray-900 dark:text-white mt-1">{money(neg?.initialSupplyPrice)}</Text>
              </View>
              <View className="flex-1 p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10">
                <Text className="text-[10px] text-gray-500 uppercase font-bold">Agreement State</Text>
                <View className="mt-1"><Pill label={locked ? 'Agreed & Locked' : (neg?.status || 'pending')} tone={locked ? 'green' : neg?.status === 'rejected' ? 'red' : 'yellow'} /></View>
              </View>
            </View>

            <Text className="text-sm font-bold text-gray-900 dark:text-white">Negotiation History ({neg?.offers?.length || 0} Rounds)</Text>
            {(neg?.offers || []).map((o, i) => {
              const mine = o.offeredByRole === 'managed_vendor';
              return (
                <View key={o._id || i} className="flex-row gap-2.5">
                  <View className={`w-6 h-6 rounded-full items-center justify-center ${o.status === 'accepted' ? 'bg-emerald-500' : o.status === 'rejected' ? 'bg-red-500' : mine ? 'bg-[#C07A3D]' : 'bg-blue-600'}`}>
                    <Text className="text-[10px] font-bold text-white">{o.round}</Text>
                  </View>
                  <View className="flex-1 p-3 rounded-xl bg-white dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-1">
                    <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-800 dark:text-gray-100">{mine ? 'You (Vendor)' : 'Admin'}</Text><Text className="text-[10px] text-gray-400">{fmtDateTime(o.offeredAt)}</Text></View>
                    <View className="flex-row items-center justify-between"><Text className="text-sm font-bold text-gray-900 dark:text-white">Supply Price: {money(o.price)}</Text><Pill label={o.status} tone={offerTone(o.status)} /></View>
                    {o.notes ? <Text className="text-xs text-gray-600 dark:text-gray-300 italic">“{o.notes}”</Text> : null}
                  </View>
                </View>
              );
            })}

            {counterOpen && !locked ? (
              <View className="p-3.5 rounded-xl bg-orange-50 dark:bg-orange-950/20 border border-orange-200 gap-2.5">
                <View className="flex-row items-center gap-1.5"><Send size={14} color="#C07A3D" /><Text className="font-bold text-sm text-gray-900 dark:text-white">Submit Counter-Offer</Text></View>
                <View>
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Proposed Supply Price (₹) *</Text>
                  <TextField value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="e.g. 850" />
                </View>
                <View>
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">Commercial Note / Justification (Optional)</Text>
                  <TextField multiline value={notes} onChangeText={setNotes} placeholder="e.g. Raw material cost breakdown, bulk discount terms..." />
                </View>
                <View className="flex-row gap-2">
                  <Pressable onPress={() => setCounterOpen(false)} className="flex-1 h-11 rounded-xl border border-gray-300 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
                  <Pressable onPress={counter} disabled={busy} className={`flex-1 h-11 rounded-xl bg-[#C07A3D] items-center justify-center ${busy ? 'opacity-60' : ''}`}><Text className="font-bold text-white">{busy ? 'Submitting...' : 'Send Counter-Offer'}</Text></Pressable>
                </View>
              </View>
            ) : null}

            <View className="flex-row items-center gap-2 p-2.5 rounded-lg bg-gray-50 dark:bg-white/5">
              <Info size={13} color="#6B7280" />
              <Text className="text-[11px] text-gray-500 flex-1">Agreed supply price becomes your contracted fulfillment payout.</Text>
            </View>
          </View>
        )}
      </BottomSheet>

      <ConfirmSheet
        open={confirmAccept}
        title="Accept this supply price?"
        message={`Accept the Admin supply price of ${money(offer?.price)}? This will lock the commercial supply price.`}
        confirmLabel="Accept & Lock"
        onConfirm={() => { setConfirmAccept(false); act('accept', undefined, 'Offer accepted! Commercial supply price is now locked.'); }}
        onCancel={() => setConfirmAccept(false)}
      />
      <ReasonSheet
        open={rejectOpen}
        title="Reject this offer?"
        message="Reason for rejecting this offer (optional):"
        submitLabel="Reject Offer"
        danger
        onSubmit={(reason) => { setRejectOpen(false); act('reject', { notes: reason || '' }, 'Offer rejected.'); }}
        onCancel={() => setRejectOpen(false)}
      />
    </>
  );
}

export default NegotiationSheet;
