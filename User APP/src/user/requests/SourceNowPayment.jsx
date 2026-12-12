import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { CreditCard, MapPin, Lock } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { useAuthStore } from '../../shared/store/authStore';
import api from '../../shared/utils/api';
import { openRazorpayCheckout } from '../../services/payments';
import { CompanyPoSelector } from '../shop/CheckoutParts';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const Line = ({ k, v, small }) => <View className="flex-row justify-between"><Text className={`${small ? 'text-xs' : 'text-sm'} text-indigo-200`}>{k}</Text><Text className={`${small ? 'text-xs' : 'text-sm'} text-white`}>{v}</Text></View>;

/**
 * Port of UserApp/components/SourceNowPayment.jsx: accept a Source Now
 * "Final Proposal" and pay with Razorpay. The order is created when the buyer
 * taps Accept & Pay; an unpaid order offers "Complete Payment".
 */
export default function SourceNowPayment({ request, onChanged }) {
  const navigate = useNavigate();
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [loadingAddresses, setLoadingAddresses] = useState(true);
  const [busy, setBusy] = useState(false);
  const [companyPoId, setCompanyPoId] = useState('');
  const role = useAuthStore((s) => s.user?.role);
  const [pendingOrder, setPendingOrder] = useState(null);
  const existingOrder = pendingOrder || request?.associatedOrder || null;
  const awaitingPayment = !!existingOrder && existingOrder.paymentStatus !== 'paid';

  const itemsValue = useMemo(() => {
    const f = request?.selectedFulfillment || {};
    const ple = Number(f.pleQuantity || 0) * Number(f.finalPrice || 0);
    const vend = (f.vendors || []).reduce((s, v) => s + Number(v.quantity || 0) * Number(v.price || f.finalPrice || 0), 0);
    return Math.round((ple + vend) * 100) / 100;
  }, [request]);

  useEffect(() => {
    if (awaitingPayment) { setLoadingAddresses(false); return undefined; }
    let alive = true;
    (async () => {
      try {
        const res = await api.get('/user/addresses');
        const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
        if (!alive) return;
        setAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) setAddressId(String(def._id || def.id));
      } catch { if (alive) setAddresses([]); } finally { if (alive) setLoadingAddresses(false); }
    })();
    return () => { alive = false; };
  }, [awaitingPayment]);

  const pay = async ({ order, razorpayOrder }) => {
    let resp;
    try {
      resp = await openRazorpayCheckout({
        key: razorpayOrder.key, amount: razorpayOrder.amount, currency: razorpayOrder.currency || 'INR', order_id: razorpayOrder.id,
        name: 'PLE Marketplace', description: `Source Now ${request.requestId} · Order ${order.orderId}`,
        prefill: { name: order.shippingAddress?.name, email: order.shippingAddress?.email, contact: order.shippingAddress?.phone },
      });
    } catch (err) {
      if (err?.cancelled) toast('Payment not completed. You can complete it from this page anytime.');
      else toast.error(err?.message || 'Payment failed');
      onChanged?.();
      return;
    }
    const t = toast.loading('Verifying payment...');
    try {
      await api.post('/user/payments/verify', {
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_signature: resp.razorpay_signature,
        orderId: order.orderId,
      });
      toast.success('Payment successful! Your order is confirmed.', { id: t });
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Payment verification failed. If money was deducted, contact support.', { id: t });
    } finally { onChanged?.(); }
  };

  const startPayment = async () => {
    if (busy) return;
    if (!awaitingPayment && !addressId) { toast.error('Please choose a delivery address.'); return; }
    setBusy(true);
    try {
      const res = await api.post(`/user/product-requests/${request.requestId}/confirm`, awaitingPayment ? {} : { addressId, companyPoId: companyPoId || undefined });
      const payload = res?.data || res;
      if (!payload?.razorpayOrder?.id) throw new Error('Could not start payment.');
      setPendingOrder({ ...payload.order, paymentStatus: 'pending' });
      await pay(payload);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not start payment.');
    } finally { setBusy(false); }
  };

  const tb = existingOrder?.taxBreakdown;
  return (
    <View className="gap-3">
      {awaitingPayment ? (
        <View className="bg-black/20 rounded-2xl p-4 gap-1.5">
          <Text className="text-xs font-bold uppercase tracking-wider text-amber-200">Payment pending · Order {existingOrder.orderId}</Text>
          <Line k="Items" v={inr(existingOrder.subtotal)} />
          {tb && (tb.cgst > 0 || tb.sgst > 0) ? <Line small k="CGST + SGST" v={`${inr(tb.cgst)} + ${inr(tb.sgst)}`} /> : null}
          {tb?.igst > 0 ? <Line small k="IGST" v={inr(tb.igst)} /> : null}
          <Line k="GST" v={inr(existingOrder.tax)} />
          <View className="flex-row justify-between border-t border-white/20 pt-1.5"><Text className="font-extrabold text-base text-white">Total</Text><Text className="font-extrabold text-base text-white">{inr(existingOrder.total)}</Text></View>
        </View>
      ) : (
        <>
          <View className="bg-black/20 rounded-2xl p-4 flex-row justify-between">
            <Text className="text-sm text-indigo-200">Items value</Text>
            <Text className="text-sm font-bold text-white">{inr(itemsValue)} <Text className="text-xs text-indigo-200">+ GST</Text></Text>
          </View>
          {['b2bAdmin', 'b2bEmployee'].includes(role) ? <CompanyPoSelector productIds={[]} value={companyPoId} onChange={setCompanyPoId} /> : null}
          <View className="gap-1.5">
            <View className="flex-row items-center gap-1"><MapPin size={12} color="#E0E7FF" /><Text className="text-xs font-bold text-indigo-100">Deliver to</Text></View>
            {loadingAddresses ? (
              <Text className="text-xs text-indigo-200">Loading addresses…</Text>
            ) : addresses.length ? (
              <Select
                value={addressId}
                onChange={setAddressId}
                title="Deliver to"
                options={addresses.map((a) => ({ value: String(a._id || a.id), label: `${a.name || a.fullName || 'Address'} — ${a.address}, ${a.city}, ${a.state} ${a.zipCode}` }))}
              />
            ) : (
              <Text className="text-xs text-amber-200">No saved address. <Text onPress={() => navigate('/addresses')} className="text-xs underline font-bold text-white">Add a delivery address</Text> to continue.</Text>
            )}
            <Text className="text-[11px] text-indigo-200">GST (CGST+SGST or IGST) is added based on this address. The exact total is shown before you pay.</Text>
          </View>
        </>
      )}
      <Pressable onPress={startPayment} disabled={busy || (!awaitingPayment && !addressId)} className={`py-3 bg-emerald-600 rounded-xl flex-row items-center justify-center gap-2 ${busy || (!awaitingPayment && !addressId) ? 'opacity-50' : ''}`}>
        <CreditCard size={16} color="#FFFFFF" />
        <Text className="text-white font-bold text-sm">{busy ? 'Starting secure payment…' : awaitingPayment ? `Complete Payment · ${inr(existingOrder.total)}` : 'Accept Proposal & Pay Online'}</Text>
      </Pressable>
      <View className="flex-row items-center justify-center gap-1"><Lock size={10} color="#C7D2FE" /><Text className="text-[11px] text-indigo-200">Secured by Razorpay · Order is confirmed after payment</Text></View>
    </View>
  );
}
