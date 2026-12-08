import { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, ScrollView } from 'react-native';
import api from '../../shared/utils/api';
import { formatPrice } from '../../shared/utils/helpers';
import { openRazorpayCheckout } from '../../services/payments';
import toast from 'react-hot-toast';

/** Checkout for confirmed / awarded RFQ orders: pay several at once, online or from the company wallet. */

const URL = '/b2b-user/admin/rfq-payments';

export function RfqPayments() {
  const [data, setData] = useState(null);
  const [skipped, setSkipped] = useState([]);
  const [method, setMethod] = useState('razorpay');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api.get(URL).then((r) => setData(r.data)).catch(() => setData({ orders: [], walletBalance: 0 })),
    [],
  );
  useEffect(() => { load(); }, [load]);

  const orders = data?.orders || [];
  const chosen = orders.filter((o) => !skipped.includes(o._id));
  const total = Math.round(chosen.reduce((s, o) => s + o.total, 0) * 100) / 100;
  const walletShort = method === 'wallet' && total > (data?.walletBalance || 0);

  const done = (message) => { toast.success(message || 'Payment successful.'); setSkipped([]); load(); };

  const pay = async () => {
    setBusy(true);
    try {
      const res = await api.post(URL, { orderIds: chosen.map((o) => o._id), method });
      if (res.data.paid) { done(res.message); return; }
      const rzp = res.data.razorpayOrder;
      const response = await openRazorpayCheckout({
        key: rzp.key, amount: rzp.amount, currency: rzp.currency, order_id: rzp.id, name: 'PLE', description: `${chosen.length} RFQ order(s)`,
      });
      if (!response?.razorpay_payment_id) return;
      const verified = await api.post(`${URL}/verify`, response);
      done(verified.message);
    } catch (e) {
      // The API client shows the server's reason; a closed payment window needs no message.
      if (!e?.cancelled && !e?.response) toast.error(e?.message || 'Payment failed');
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <Text className="p-10 text-center text-gray-500">Loading…</Text>;

  return (
    <ScrollView contentContainerClassName="p-4 gap-3">
      <Text className="text-xl font-extrabold text-gray-900">Pay for RFQ orders</Text>
      <Text className="text-sm text-gray-500">An order goes to the seller only after it is paid.</Text>

      {!orders.length ? <Text className="bg-white border border-gray-200 rounded-2xl p-6 text-center text-sm text-gray-500">Nothing to pay.</Text> : null}

      {orders.map((o) => {
        const on = !skipped.includes(o._id);
        return (
          <Pressable
            key={o._id}
            onPress={() => setSkipped((s) => (on ? [...s, o._id] : s.filter((id) => id !== o._id)))}
            className={`bg-white border rounded-2xl p-4 gap-1 ${on ? 'border-[#7B0A0A]' : 'border-gray-200'}`}
          >
            <View className="flex-row justify-between gap-2">
              <Text className="font-bold text-gray-900 flex-1">{on ? '☑ ' : '☐ '}{o.vendorItems?.[0]?.vendorName}</Text>
              <Text className="font-bold text-gray-900">{formatPrice(o.total)}</Text>
            </View>
            <Text className="text-xs text-gray-600">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(' · ')}</Text>
            <Text className="text-xs text-gray-400">{o.orderId}{o.companyPo?.poNumber ? ` · PO ${o.companyPo.poNumber}` : ''}</Text>
          </Pressable>
        );
      })}

      {orders.length ? (
        <View className="bg-white border border-gray-200 rounded-2xl p-4 gap-3">
          {[['razorpay', 'Pay online (card, UPI, netbanking)'], ['wallet', `Company wallet (balance ${formatPrice(data.walletBalance)})`]].map(([key, label]) => (
            <Pressable key={key} onPress={() => setMethod(key)}>
              <Text className="text-sm font-semibold text-gray-700">{method === key ? '◉ ' : '○ '}{label}</Text>
            </Pressable>
          ))}
          {walletShort ? <Text className="text-xs font-semibold text-red-700">The wallet balance is not enough for this amount.</Text> : null}
          <Pressable onPress={pay} disabled={busy || !chosen.length || walletShort} className={`py-3 rounded-xl bg-[#7B0A0A] items-center ${busy || !chosen.length || walletShort ? 'opacity-50' : ''}`}>
            <Text className="text-white text-sm font-bold">{busy ? 'Please wait…' : `Pay ${formatPrice(total)}`}</Text>
          </Pressable>
        </View>
      ) : null}
    </ScrollView>
  );
}
