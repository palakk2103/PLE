import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft, Truck, Plus, MapPin, Check, Edit2, Phone, CreditCard, Award, Tag, X, Lock,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Checkbox } from '../../kit/web';
import { TextField } from '../../kit/form';
import { useCartStore } from '../../shared/store/useStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useWalletStore } from '../../shared/store/walletStore';
import { useOrderStore } from '../../shared/store/orderStore';
import { useLoyaltyStore } from '../../shared/store/loyaltyStore';
import { useB2BAdminStore } from '../../modules/B2BAdmin/store/b2bAdminStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { formatPrice } from '../../shared/utils/helpers';
import { isIndianPincode } from '../../shared/utils/pincode';
import { openRazorpayCheckout } from '../../services/payments';
import { CheckoutSteps, OrderSummary, CompanyPoSelector, AddressListModal, AddressFormModal } from './CheckoutParts';
import PendingDeletionNotice from '../../shared/components/PendingDeletionNotice';

const fmtInr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function OptionCard({ selected, disabled, onPress, children }) {
  return (
    <Pressable onPress={onPress} className={`flex-row items-start gap-3 p-4 rounded-xl border-2 ${disabled ? 'border-gray-200 bg-gray-50/70 opacity-60' : selected ? 'border-[#AE020B] bg-red-50/60' : 'border-gray-200 bg-white dark:bg-zinc-900'}`}>
      <View className={`w-4 h-4 rounded-full border-2 items-center justify-center mt-0.5 ${selected && !disabled ? 'border-[#AE020B]' : 'border-gray-400'}`}>
        {selected && !disabled ? <View className="w-2 h-2 rounded-full bg-[#AE020B]" /> : null}
      </View>
      <View className="flex-1">{children}</View>
    </Pressable>
  );
}

/**
 * Port of UserApp/pages/Checkout.jsx: step 1 delivery address, step 2 payment
 * (company PO and business wallet, Razorpay or COD, shipping option, loyalty
 * points, coupons) with the same live shipping estimate, GST split, spending
 * limits and totals as the web. The order is created on the server; online
 * payments go through Razorpay's native sheet and are verified with
 * /user/payments/verify exactly as the web's handler does.
 */
export function Checkout() {
  const navigate = useNavigate();
  const location = useLocation();
  const insets = useSafeAreaInsets();
  const cartStore = useCartStore();
  const proposal = location.state?.proposalCheckout || null;
  const proposalItems = useMemo(() => {
    if (!proposal) return null;
    const qty = Math.max(1, Number(proposal.quantity || 1));
    const net = Math.max(0, Number(proposal.subtotal || 0) - Number(proposal.discount || 0));
    return [{
      id: String(proposal.productId || ''), productId: String(proposal.productId || ''), proposalId: proposal.proposalId, name: proposal.name,
      variant: typeof proposal.variant === 'string' ? { variant: proposal.variant } : proposal.variant || undefined, image: proposal.image,
      price: net / qty, quantity: qty, vendorId: proposal.vendorId, vendorName: 'Negotiated offer', gstRate: net > 0 ? (Number(proposal.tax || 0) / net) * 100 : 0,
    }];
  }, [proposal]);
  const items = proposalItems || cartStore.items;
  const getTotal = proposalItems ? () => Math.max(0, Number(proposal.subtotal || 0) - Number(proposal.discount || 0)) : cartStore.getTotal;
  const clearCart = proposalItems ? () => {} : cartStore.clearCart;
  const getItemsByVendor = proposalItems
    ? () => [{ vendorId: String(proposal.vendorId), vendorName: 'Negotiated offer', items: proposalItems, subtotal: getTotal() }]
    : cartStore.getItemsByVendor;

  const { user, isAuthenticated } = useAuthStore();
  const { companyProfile } = useB2BAdminStore();
  const { addresses, getDefaultAddress, addAddress, updateAddress, fetchAddresses } = useAddressStore();
  const { createOrder } = useOrderStore();
  const { availablePoints, rules: loyaltyConfig, fetchBalance, fetchConfig } = useLoyaltyStore();
  const [appliedPoints, setAppliedPoints] = useState(0);
  const { isBusiness } = useBusinessBuyer();
  const [companyPoId, setCompanyPoId] = useState('');
  const { balance: walletBalance, fetchWallet } = useWalletStore();
  const [useWallet, setUseWallet] = useState(false);
  const isEmployee = user?.role === 'b2bEmployee';
  const walletUsable = isEmployee ? (user?.b2bWalletBalance || 0) : (walletBalance || 0);
  const [spendSummary, setSpendSummary] = useState(null);

  useEffect(() => {
    if (!isAuthenticated || !isEmployee) { setSpendSummary(null); return undefined; }
    let alive = true;
    api.get('/user/spending-limits').then((res) => { if (alive) setSpendSummary(res?.data ?? null); }).catch(() => { if (alive) setSpendSummary(null); });
    return () => { alive = false; };
  }, [isAuthenticated, isEmployee]);
  useEffect(() => { if (isAuthenticated) fetchWallet().catch(() => null); }, [isAuthenticated, fetchWallet]);
  useEffect(() => { if (isAuthenticated) { fetchBalance(); fetchConfig(user?.role); } /* eslint-disable-next-line */ }, [isAuthenticated, user]);

  const itemsByVendor = useMemo(() => getItemsByVendor(), [items, getItemsByVendor]); // eslint-disable-line react-hooks/exhaustive-deps
  const [step, setStep] = useState(1);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [showAddressList, setShowAddressList] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const activeAddress = useMemo(() => {
    if (!addresses?.length) return null;
    return addresses.find((a) => a.id === selectedAddressId) || getDefaultAddress() || addresses[0];
  }, [addresses, selectedAddressId, getDefaultAddress]);

  const [couponCode, setCouponCode] = useState('');
  const [availableCoupons, setAvailableCoupons] = useState([]);
  const [b2bSettings, setB2bSettings] = useState(null);
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [appliedDiscount, setAppliedDiscount] = useState(0);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [shippingOption, setShippingOption] = useState(() => (isBusiness ? 'bulk' : 'standard'));
  const [estimatedShipping, setEstimatedShipping] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [codAvailable, setCodAvailable] = useState(true);
  const [serviceable, setServiceable] = useState(true);
  const [expressAvailable, setExpressAvailable] = useState(false);
  const [courierBreakdown, setCourierBreakdown] = useState(null);
  const [gstSupply, setGstSupply] = useState(null);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [optionRates, setOptionRates] = useState({});
  const [form, setForm] = useState({ name: '', email: '', phone: '', address: '', city: '', zipCode: '', state: '', country: '', paymentMethod: 'card' });
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  useEffect(() => { setShippingOption(isBusiness ? 'bulk' : 'standard'); }, [isBusiness]);
  useEffect(() => { if (isAuthenticated) fetchAddresses().catch(() => null); }, [isAuthenticated, fetchAddresses]);
  useEffect(() => {
    let cancelled = false;
    api.get('/coupons/available', { skipErrorToast: true }).then((res) => {
      const payload = res?.data?.data ?? res?.data ?? res;
      if (!cancelled) setAvailableCoupons(Array.isArray(payload) ? payload : []);
    }).catch(() => { if (!cancelled) setAvailableCoupons([]); });
    if (isBusiness) api.get('/settings/b2b', { skipErrorToast: true }).then((res) => { if (res.data?.data && !cancelled) setB2bSettings(res.data.data); }).catch(() => {});
    return () => { cancelled = true; };
  }, [isBusiness]);

  useEffect(() => {
    if (!isAuthenticated || !user) return;
    let baseName = user.name || '';
    const baseEmail = user.email || '';
    let basePhone = user.phone || '';
    let baseAddress = user.address || '';
    if (isBusiness && companyProfile) {
      baseAddress = companyProfile.companyAddress || baseAddress;
      baseName = companyProfile.companyName || baseName;
      if (user.role === 'b2bAdmin') basePhone = companyProfile.businessPhone || basePhone;
    }
    setForm((p) => ({ ...p, name: p.name || baseName, email: p.email || baseEmail, phone: p.phone || basePhone, address: p.address || baseAddress, country: p.country || 'India' }));
    const a = (selectedAddressId && addresses.find((x) => x.id === selectedAddressId)) || getDefaultAddress() || addresses[0] || null;
    if (a) {
      setSelectedAddressId(a.id);
      setForm((p) => ({
        ...p, name: a.fullName || a.name || baseName, email: p.email || baseEmail, phone: a.phone || basePhone, address: a.address || baseAddress,
        city: a.city || '', zipCode: a.zipCode || '', state: a.state || '', country: a.country || 'India',
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, user, companyProfile, isBusiness, getDefaultAddress, addresses]);

  const [liveGstRates, setLiveGstRates] = useState({});
  useEffect(() => {
    if (proposal || !items?.length) return undefined;
    let cancelled = false;
    const ids = [...new Set(items.map((i) => i.id).filter(Boolean))];
    Promise.all(ids.map((pid) => api.get(`/products/${pid}`, { skipErrorToast: true }).then((res) => {
      const p = res?.data || res;
      return [String(pid), p.gstRate !== undefined ? Number(p.gstRate) : (p.taxRate !== undefined ? Number(p.taxRate) : 18)];
    }).catch(() => null))).then((pairs) => {
      const rates = Object.fromEntries(pairs.filter(Boolean));
      if (cancelled || !Object.keys(rates).length) return;
      setLiveGstRates(rates);
      const current = useCartStore.getState().items;
      let changed = false;
      const updated = current.map((it) => {
        const r = rates[String(it.id)];
        if (r !== undefined && it.gstRate !== r) { changed = true; return { ...it, gstRate: r, taxRate: r }; }
        return it;
      });
      if (changed) useCartStore.setState({ items: updated });
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  const total = getTotal();
  const fallbackShipping = () => {
    if (isBusiness) return 50;
    if (shippingOption === 'express') return 150;
    if (appliedCoupon?.type === 'freeship') return 0;
    return total >= 100 ? 0 : 50;
  };

  const gst = useMemo(() => {
    let totalTax = 0;
    let topTax = 0;
    const slabs = {};
    const split = { cgst: 0, sgst: 0, igst: 0, unsplit: 0 };
    const coupDisc = appliedCoupon ? appliedDiscount : 0;
    const ratio = total > 0 ? Math.min(1, coupDisc / total) : 0;
    items.forEach((item) => {
      const qty = Math.max(1, Number(item.quantity || 1));
      const sub = Math.max(0, Number(item.price || 0)) * qty;
      const net = Math.max(0, sub - sub * ratio);
      const rate = Number(liveGstRates[String(item.id)] ?? item.gstRate ?? item.resolvedGstRate ?? item.taxRate ?? 18);
      const tax = item.taxIncluded ? net - net / (1 + rate / 100) : (net * rate) / 100;
      totalTax += tax;
      if (!item.taxIncluded) topTax += tax;
      const supply = gstSupply?.byProduct?.[String(item.id)]?.supplyType;
      if (supply === 'INTRA_STATE') { split.cgst += tax / 2; split.sgst += tax / 2; } else if (supply === 'INTER_STATE') split.igst += tax; else split.unsplit += tax;
      const k = `${rate}%`;
      slabs[k] = slabs[k] || { rate, taxableAmount: 0, taxAmount: 0, count: 0 };
      slabs[k].taxableAmount += item.taxIncluded ? net - tax : net;
      slabs[k].taxAmount += tax;
      slabs[k].count += qty;
    });
    const r2 = (n) => Math.round(n * 100) / 100;
    return {
      totalTax: +totalTax.toFixed(2), topTax: +topTax.toFixed(2), slabs: Object.values(slabs).sort((a, b) => b.rate - a.rate),
      split: { cgst: r2(split.cgst), sgst: r2(split.sgst), igst: r2(split.igst), unsplit: r2(split.unsplit), placeOfSupply: gstSupply?.placeOfSupply || null },
    };
  }, [items, liveGstRates, appliedCoupon, appliedDiscount, gstSupply, total]);

  const shipping = proposal ? Number(proposal.shipping || 0) : (estimatedShipping !== null ? estimatedShipping : fallbackShipping());
  const couponDiscount = appliedCoupon ? appliedDiscount : 0;
  const tax = proposal ? Number(proposal.tax || 0) : gst.totalTax;
  const taxOnTop = proposal ? tax : gst.topTax;
  const prePointsTotal = Math.max(0, total - couponDiscount) + shipping + taxOnTop;
  const loyaltyCapCash = (Math.max(0, total - couponDiscount) * (loyaltyConfig?.maxRedemptionPercent ?? 50)) / 100;
  const pointsDiscount = Math.min(prePointsTotal, loyaltyCapCash, appliedPoints * (loyaltyConfig?.redemptionRatio || 0.2));
  const discount = couponDiscount + pointsDiscount;
  const finalTotal = Math.max(0, prePointsTotal - pointsDiscount);

  const spendLimitError = (() => {
    if (!isEmployee || !spendSummary) return null;
    if (spendSummary.perOrderLimit > 0 && finalTotal > spendSummary.perOrderLimit) return `This order (${fmtInr(finalTotal)}) is above your per-order limit of ${fmtInr(spendSummary.perOrderLimit)}.`;
    if (spendSummary.monthlyLimit > 0 && finalTotal > spendSummary.remainingThisMonth) return `This order (${fmtInr(finalTotal)}) is more than the ${fmtInr(spendSummary.remainingThisMonth)} left in your monthly limit of ${fmtInr(spendSummary.monthlyLimit)}.`;
    return null;
  })();

  // A coupon applies to the total it was validated for.
  const couponForTotal = useRef(null);
  useEffect(() => {
    if (appliedCoupon && couponForTotal.current !== null && couponForTotal.current !== total) {
      setAppliedCoupon(null); setAppliedDiscount(0); couponForTotal.current = null;
    }
  }, [total, appliedCoupon]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      const valid = items.map((i) => ({ productId: i?.id, quantity: Number(i?.quantity || 1), variant: i?.variant || undefined })).filter((i) => i.productId);
      if (!valid.length) { if (active) { setEstimatedShipping(0); setCodAvailable(true); setServiceable(true); } return; }
      setEstimating(true);
      const addr = {
        address: String(form.address || '').trim(), city: String(form.city || '').trim(), state: String(form.state || '').trim(),
        zipCode: String(form.zipCode || '').trim(), pincode: String(form.zipCode || '').trim(), country: String(form.country || '').trim(),
      };
      const body = (opt) => ({ items: valid, shippingAddress: addr, shippingOption: opt, paymentMethod: form.paymentMethod === 'cash' ? 'cod' : 'prepaid', couponType: appliedCoupon?.type || null });
      try {
        const res = await api.post('/shipping/estimate', body(shippingOption), { skipErrorToast: true });
        const payload = res?.data ?? res;
        const n = Number(payload?.shipping);
        if (!active) return;
        setEstimatedShipping(Number.isFinite(n) ? n : null);
        if (Number.isFinite(n)) setOptionRates((p) => ({ ...p, [shippingOption]: n }));
        if (!isBusiness) {
          const other = shippingOption === 'express' ? 'standard' : 'express';
          api.post('/shipping/estimate', body(other), { skipErrorToast: true }).then((r2) => {
            const v = Number((r2?.data ?? r2)?.shipping);
            if (active && Number.isFinite(v)) setOptionRates((p) => ({ ...p, [other]: v }));
          }).catch(() => null);
        }
        if (payload?.isCodAvailable !== undefined) setCodAvailable(Boolean(payload.isCodAvailable));
        if (payload?.isServiceable !== undefined) setServiceable(Boolean(payload.isServiceable));
        const expressOk = Boolean(payload?.isExpressAvailable);
        setExpressAvailable(expressOk);
        if (!expressOk && shippingOption === 'express') setShippingOption('standard');
        if (payload?.courierInfo && !proposalItems) setCourierBreakdown(payload.courierInfo);
        setGstSupply(payload?.gst || null);
      } catch {
        if (active) setEstimatedShipping(null);
      } finally {
        if (active) setEstimating(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, form.zipCode, form.city, form.state, form.country, form.paymentMethod, shippingOption, appliedCoupon?.type]);

  const applyCoupon = async (override = '') => {
    const code = String(override || couponCode).trim().toUpperCase();
    if (!code) { toast.error('Please enter a coupon code'); return; }
    setApplyingCoupon(true);
    try {
      const res = await api.post('/coupons/validate', { code, cartTotal: total });
      const payload = res?.data ?? res;
      if (!payload?.coupon) throw new Error('Invalid coupon response');
      setCouponCode(payload.coupon.code || code);
      couponForTotal.current = total;
      setAppliedCoupon(payload.coupon);
      setAppliedDiscount(Number(payload?.discount || 0));
      toast.success(`Coupon "${payload.coupon.code}" applied!`);
    } catch {
      setAppliedCoupon(null);
      setAppliedDiscount(0);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const selectAddress = (a) => {
    if (!a) return;
    setSelectedAddressId(a.id || a._id);
    setForm((p) => ({ ...p, name: a.fullName || a.name || p.name, phone: a.phone || p.phone, address: a.address || p.address, city: a.city || p.city, zipCode: a.zipCode || p.zipCode, state: a.state || p.state, country: a.country || p.country || 'India' }));
  };
  const saveAddress = async (data) => {
    try {
      if (editingAddress) {
        const updated = await updateAddress(editingAddress.id || editingAddress._id, data);
        selectAddress(updated || { ...editingAddress, ...data });
        toast.success('Address updated successfully!');
      } else {
        selectAddress(await addAddress(data));
        toast.success('Address added and selected!');
      }
      setShowAddressForm(false);
      setEditingAddress(null);
    } catch (error) {
      toast.error(error?.message || 'Failed to save address');
    }
  };

  const finishOrder = (order) => {
    const oid = order.orderId || order.id;
    localStorage.setItem(`earned_points_${oid}`, order.loyaltyPointsEarned?.toString() || '0');
    localStorage.setItem(`applied_points_${oid}`, appliedPoints.toString());
    clearCart();
    setOrderSuccess(true);
    setTimeout(() => navigate(`/order-confirmation/${oid}`, { replace: true }), 2000);
  };

  const submit = async () => {
    const ship = {
      name: String(form.name || '').trim(), email: String(form.email || '').trim().toLowerCase(), phone: String(form.phone || '').replace(/\D/g, '').slice(-10),
      address: String(form.address || '').trim(), city: String(form.city || '').trim(), zipCode: String(form.zipCode || '').trim(),
      state: String(form.state || '').trim(), country: String(form.country || '').trim(),
    };
    if (Object.values(ship).some((v) => !v)) { toast.error('Please fill all shipping details correctly.'); return; }
    if (ship.phone.length !== 10) { toast.error('Please enter a valid 10-digit phone number.'); return; }
    if (ship.address.length < 5) { toast.error('Please enter your full street address.'); return; }
    if (!/^[A-Za-z][A-Za-z .'()-]*$/.test(ship.city)) { toast.error('Please enter a valid city name.'); return; }
    if (/^(india|in)$/i.test(ship.country) && !isIndianPincode(ship.zipCode)) { toast.error('Please enter a valid 6-digit PIN code.'); return; }
    if (form.paymentMethod === 'cash' && !codAvailable && /^\d{6}$/.test(ship.zipCode)) { toast.error(`Cash on Delivery is not available for pincode ${ship.zipCode}. Please select Online Payment.`); return; }
    if (!serviceable && /^\d{6}$/.test(ship.zipCode)) { toast.error(`Delivery is currently not serviceable to pincode ${ship.zipCode}. Please verify your address.`); return; }
    if (isBusiness && b2bSettings?.minOrderValue && total < b2bSettings.minOrderValue) { toast.error(`Minimum order value for B2B purchases is ${formatPrice(b2bSettings.minOrderValue)}`); return; }
    if (step === 2 && applyingCoupon) { toast.error('Please wait for coupon validation to complete.'); return; }
    if (step === 2 && placing) return;

    if (step === 1) {
      if (isAuthenticated && addresses.length === 0 && ship.address) {
        addAddress({ name: 'Home', fullName: ship.name, phone: ship.phone, address: ship.address, city: ship.city, state: ship.state, zipCode: ship.zipCode, country: ship.country || 'India', isDefault: true }).catch(() => null);
      }
      setStep(2);
      return;
    }

    if (spendLimitError) { toast.error(`${spendLimitError} Reduce the order or ask your company admin to raise the limit.`); return; }
    setPlacing(true);
    try {
      const walletAmountToUse = useWallet ? Math.min(walletUsable, finalTotal) : 0;
      if (walletAmountToUse > 0 && walletAmountToUse < finalTotal && form.paymentMethod === 'cash') {
        toast.error('Wallet balance cannot be combined with Cash on Delivery. Choose online payment for the rest, or turn off the wallet.');
        setPlacing(false);
        return;
      }
      const paymentMethod = walletAmountToUse >= finalTotal ? 'wallet' : (useWallet ? 'mixed' : form.paymentMethod);
      const order = await createOrder({
        userId: isAuthenticated ? user?.id : null, items, shippingAddress: ship, paymentMethod, walletAmountToUse,
        subtotal: total, shipping, tax, discount, total: finalTotal,
        couponCode: appliedCoupon ? (appliedCoupon.code || couponCode.trim().toUpperCase()) : null,
        shippingOption, loyaltyPointsToRedeem: appliedPoints > 0 ? appliedPoints : undefined, companyPoId: companyPoId || undefined,
      });
      const oid = order.orderId || order.id;
      if (order.razorpayOrder) {
        let response;
        try {
          response = await openRazorpayCheckout({
            key: order.razorpayOrder.key,
            amount: order.razorpayOrder.amount,
            currency: order.razorpayOrder.currency,
            name: 'PLE Marketplace',
            description: 'Order Checkout Payment',
            order_id: order.razorpayOrder.id,
            prefill: { name: ship.name, email: ship.email, contact: ship.phone },
            theme: { color: '#7B0A0A' },
          });
        } catch (err) {
          // Nothing was paid: drop the order and send the buyer back to an untouched cart.
          const res = await api.post('/user/payments/cancel', { orderId: oid }, { skipErrorToast: true }).catch(() => null);
          if ((res?.data ?? res)?.cancelled) {
            toast.error(proposalItems ? 'Payment cancelled. Your agreed offer is still in the chat.' : 'Payment cancelled. Your items are still in your cart.');
            if (proposalItems) navigate(-1); else navigate('/cart', { replace: true });
          } else {
            toast.error(err?.cancelled ? 'Payment not completed.' : (err?.message || 'Payment failed'));
            navigate(`/orders/${oid}`, { replace: true });
          }
          return;
        }
        try {
          await api.post('/user/payments/verify', {
            razorpay_payment_id: response.razorpay_payment_id,
            razorpay_order_id: response.razorpay_order_id,
            razorpay_signature: response.razorpay_signature,
            orderId: oid,
          });
          finishOrder(order);
        } catch (verifyError) {
          toast.error(verifyError?.response?.data?.message || verifyError?.message || 'Payment verification failed.');
          navigate(`/orders/${oid}`, { replace: true });
        }
      } else {
        finishOrder(order);
      }
    } catch (error) {
      toast.error(error?.response?.data?.errors?.[0]?.message || error?.response?.data?.message || error?.message || 'Failed to place order');
    } finally {
      setPlacing(false);
    }
  };

  if (items.length === 0 && !orderSuccess) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-4">
          <Text className="text-xl font-bold text-gray-800 mb-4">Your cart is empty</Text>
          <Pressable onPress={() => navigate('/home', { reset: true })} className="bg-[#7B0A0A] px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Continue Shopping</Text></Pressable>
        </View>
      </Screen>
    );
  }

  const zipValid = /^\d{6}$/.test(String(form.zipCode || '').trim());
  const field = (k, label, ph, extra = {}) => (
    <View className={extra.className}>
      <Text className="text-xs font-semibold text-gray-700 mb-1.5">{label}</Text>
      <TextField value={form[k]} onChangeText={(t) => set(k, t)} placeholder={ph} {...extra} className={undefined} />
    </View>
  );
  const redemptionRatio = loyaltyConfig?.redemptionRatio || 0.2;
  const minRedeem = loyaltyConfig?.minRedeemPoints || 50;
  const maxPct = loyaltyConfig?.maxRedemptionPercent || 50;
  const autoPoints = Math.min(availablePoints, Math.floor((((total - couponDiscount) * maxPct) / 100) / redemptionRatio));

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="bg-white dark:bg-zinc-950 border-b border-gray-100 dark:border-zinc-800 px-4 pt-2">
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => (step > 1 ? setStep(1) : navigate(-1))} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <Text className="text-lg font-bold text-gray-900 dark:text-white">Checkout</Text>
        </View>
        <CheckoutSteps currentStep={step} />
      </View>

      <KeyboardAwareScrollView bottomOffset={90} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 14, gap: 16, paddingBottom: 110 + insets.bottom }}>
        <PendingDeletionNotice enabled={isAuthenticated} />
        {step === 1 ? (
          <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-4">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2"><Truck size={18} color="#7B0A0A" /><Text className="text-base font-bold text-gray-900 dark:text-white">Delivery Address</Text></View>
              {isAuthenticated && addresses.length ? (
                <Pressable onPress={() => { setEditingAddress(null); setShowAddressForm(true); }} className="flex-row items-center gap-1"><Plus size={13} color="#7B0A0A" /><Text className="text-xs font-bold text-[#7B0A0A]">Add New Address</Text></Pressable>
              ) : null}
            </View>
            {isAuthenticated && addresses.length && activeAddress ? (
              <View className="rounded-2xl border-2 border-[#7B0A0A]/30 bg-red-50/30 p-4 gap-2">
                <View className="flex-row items-center justify-between flex-wrap gap-2">
                  <View className="flex-row items-center gap-2">
                    <MapPin size={14} color="#7B0A0A" />
                    <Text className="font-bold text-sm text-gray-900 dark:text-white">{activeAddress.name || 'Delivery Address'}</Text>
                    {activeAddress.isDefault ? <View className="bg-red-100 px-1.5 rounded"><Text className="text-[10px] font-bold text-[#7B0A0A]">Default</Text></View> : null}
                    <View className="flex-row items-center gap-1 bg-emerald-50 px-1.5 rounded"><Check size={10} color="#059669" /><Text className="text-[10px] font-bold text-emerald-700">Delivering Here</Text></View>
                  </View>
                  <View className="flex-row items-center gap-3">
                    <Pressable onPress={() => { setEditingAddress(activeAddress); setShowAddressForm(true); }} className="flex-row items-center gap-1"><Edit2 size={12} color="#374151" /><Text className="text-xs font-semibold text-gray-700">Edit</Text></Pressable>
                    <Text onPress={() => setShowAddressList(true)} className="text-xs font-bold text-[#7B0A0A]">Change</Text>
                  </View>
                </View>
                <Text className="text-sm font-bold text-gray-800 dark:text-white">{form.name || activeAddress.fullName || activeAddress.name}</Text>
                {form.phone || activeAddress.phone ? <View className="flex-row items-center gap-1"><Phone size={12} color="#6B7280" /><Text className="text-xs text-gray-600">{form.phone || activeAddress.phone}</Text></View> : null}
                <Text className="text-xs text-gray-600">{form.address || activeAddress.address}</Text>
                <Text className="text-xs text-gray-600">{[form.city || activeAddress.city, form.state || activeAddress.state].filter(Boolean).join(', ')} - <Text className="font-bold text-xs">{form.zipCode || activeAddress.zipCode}</Text></Text>
                <View className="flex-row items-center justify-between pt-2 border-t border-gray-100 flex-wrap gap-2">
                  <Text className={`text-[11px] font-semibold ${estimating ? 'text-gray-500' : serviceable ? 'text-emerald-700' : 'text-red-600'}`}>
                    {estimating ? 'Checking delivery serviceability...' : serviceable ? '✓ We deliver to this pincode' : `⚠️ Pincode ${form.zipCode} not serviceable`}
                  </Text>
                  <Text onPress={() => setShowAddressList(true)} className="text-[11px] font-bold text-[#7B0A0A]">{addresses.length > 1 ? `Choose from ${addresses.length} saved addresses →` : '+ Add another address'}</Text>
                </View>
              </View>
            ) : (
              <View className="gap-3">
                {field('name', 'Full Name', "Recipient's full name")}
                <View className="flex-row gap-3">
                  {field('email', 'Email', 'example@mail.com', { className: 'flex-1', keyboardType: 'email-address', autoCapitalize: 'none' })}
                  {field('phone', 'Phone Number', '10-digit mobile number', { className: 'flex-1', keyboardType: 'phone-pad', maxLength: 10 })}
                </View>
                {field('address', 'Address (House / Flat / Street / Area)', 'Street address, flat/house number, landmark', { multiline: true })}
                <View className="flex-row gap-3">
                  {field('city', 'City', 'City', { className: 'flex-1' })}
                  {field('state', 'State', 'State', { className: 'flex-1' })}
                </View>
                <View className="flex-row gap-3">
                  {field('zipCode', 'ZIP / PIN Code', '6-digit pincode', { className: 'flex-1', keyboardType: 'number-pad', maxLength: 6 })}
                  {field('country', 'Country', 'Country', { className: 'flex-1' })}
                </View>
              </View>
            )}
          </View>
        ) : (
          <View className="gap-4">
            <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-3">
              <View className="flex-row items-center gap-2"><CreditCard size={18} color="#7B0A0A" /><Text className="text-base font-bold text-gray-900 dark:text-white">Payment Method</Text></View>
              {isBusiness && ['b2bAdmin', 'b2bEmployee'].includes(user?.role) ? (
                <CompanyPoSelector amount={Math.round(finalTotal * 100) / 100} productIds={items.map((i) => String(i.id))} value={companyPoId} onChange={setCompanyPoId} />
              ) : null}
              {isBusiness ? (
                <View className="bg-emerald-50/50 border border-emerald-200 rounded-xl p-3 gap-2">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-sm font-bold text-gray-800">Use Business Wallet Balance</Text>
                    <Text className="text-sm font-bold text-emerald-700">₹{walletUsable.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</Text>
                  </View>
                  {isEmployee && spendSummary && (spendSummary.perOrderLimit > 0 || spendSummary.monthlyLimit > 0) ? (
                    <View className="gap-0.5">
                      {spendSummary.monthlyLimit > 0 ? <Text className="text-[11px] text-gray-600">Monthly limit left: <Text className="font-bold text-[11px]">{fmtInr(spendSummary.remainingThisMonth)} of {fmtInr(spendSummary.monthlyLimit)}</Text></Text> : null}
                      {spendSummary.perOrderLimit > 0 ? <Text className="text-[11px] text-gray-600">Per-order limit: <Text className="font-bold text-[11px]">{fmtInr(spendSummary.perOrderLimit)}</Text></Text> : null}
                    </View>
                  ) : null}
                  {spendLimitError ? <Text className="text-[11px] text-red-600 font-semibold">{spendLimitError} Reduce the order or ask your company admin to raise the limit.</Text> : null}
                  <Pressable onPress={() => setUseWallet(!useWallet)} className="flex-row items-center gap-2">
                    <Checkbox checked={useWallet} onChange={setUseWallet} />
                    <Text className="text-sm text-gray-700">Pay ₹{Math.min(walletUsable, finalTotal).toLocaleString('en-IN')} from wallet</Text>
                  </Pressable>
                  {useWallet && walletUsable < finalTotal ? <Text className="text-[11px] text-amber-700">Partial payment: Wallet covers ₹{walletUsable.toLocaleString('en-IN')}. Remaining ₹{(finalTotal - walletUsable).toLocaleString('en-IN')} will be paid online.</Text> : null}
                </View>
              ) : null}
              {!useWallet || walletUsable < finalTotal ? (
                <View className="gap-2.5">
                  {[
                    { id: 'card', title: 'Online Payment (Razorpay)', desc: 'Pay securely via Credit/Debit Cards, UPI, NetBanking & Wallets', badge: 'Instant & Secure', icon: '⚡', disabled: false },
                    { id: 'cash', title: 'Cash on Delivery (COD)', desc: 'Pay in cash upon physical order delivery', badge: !codAvailable && zipValid ? 'Unavailable for PIN' : 'Pay at Doorstep', icon: '💵', disabled: !codAvailable && zipValid },
                  ].map((o) => (
                    <OptionCard key={o.id} selected={form.paymentMethod === o.id} disabled={o.disabled}
                      onPress={() => (o.disabled ? toast.error(`Cash on Delivery is not available for delivery pincode ${form.zipCode || ''}. Please select Online Payment.`) : set('paymentMethod', o.id))}>
                      <View className="flex-row items-center justify-between gap-2">
                        <Text className="text-sm font-bold text-gray-900 dark:text-white flex-1">{o.icon} {o.title}</Text>
                        <View className={`px-2 py-0.5 rounded-full ${o.disabled ? 'bg-red-100' : 'bg-emerald-100'}`}><Text className={`text-[9px] font-bold ${o.disabled ? 'text-red-700' : 'text-emerald-700'}`}>{o.badge}</Text></View>
                      </View>
                      <Text className="text-xs text-gray-500 mt-1">{o.desc}</Text>
                    </OptionCard>
                  ))}
                </View>
              ) : null}
            </View>

            <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-3">
              <Text className="text-base font-bold text-gray-900 dark:text-white">Shipping Method</Text>
              {isBusiness ? (
                <OptionCard selected>
                  <View className="flex-row items-start justify-between gap-2">
                    <View className="flex-1">
                      <Text className="text-sm font-bold text-gray-900">📦 B2B Bulk Pallet Dispatch</Text>
                      <Text className="text-[10px] font-bold text-[#7B0A0A]">Enterprise SLA</Text>
                      <Text className="text-xs text-gray-600 mt-1">Estimated Handover: 3–5 Business Days</Text>
                      <Text className="text-[11px] text-gray-500 mt-1">High-volume pallet security dispatch with priority freight logistics. Delivery is fully vetted and audited for business invoice clearance.</Text>
                    </View>
                    <Text className="text-sm font-bold text-gray-900">{formatPrice(shipping)}</Text>
                  </View>
                </OptionCard>
              ) : (
                <>
                  {!expressAvailable ? <Text className="text-xs text-gray-500">Same-city express is not available for this address and the sellers in your cart.</Text> : null}
                  {[['express', '⚡ Local Same-City Express', 'Faster local delivery within your city', 'Your sellers dispatch from the same area as your delivery PIN.', () => {
                    const r = shippingOption === 'express' ? shipping : optionRates.express;
                    return r === undefined ? formatPrice(150) : r === 0 ? 'FREE' : formatPrice(r);
                  }], ['standard', 'Standard National Courier', 'Delivered in 2–4 Business Days', 'Nationwide delivery via regional express cargo lines.', () => {
                    const r = shippingOption === 'standard' ? shipping : optionRates.standard;
                    return r === undefined ? (total >= 100 ? 'FREE' : formatPrice(50)) : r === 0 ? 'FREE' : formatPrice(r);
                  }]].filter(([id]) => id !== 'express' || expressAvailable).map(([id, title, eta, desc, price]) => (
                    <OptionCard key={id} selected={shippingOption === id} onPress={() => setShippingOption(id)}>
                      <View className="flex-row items-start justify-between gap-2">
                        <View className="flex-1">
                          <Text className="text-sm font-bold text-gray-900 dark:text-white">{title}</Text>
                          <Text className="text-xs font-semibold text-emerald-700 mt-0.5">{eta}</Text>
                          <Text className="text-[11px] text-gray-500 mt-1">{desc}</Text>
                        </View>
                        <Text className="text-sm font-bold text-gray-900 dark:text-white">{price()}</Text>
                      </View>
                    </OptionCard>
                  ))}
                </>
              )}
              <View className="flex-row items-center justify-between flex-wrap gap-1">
                <Text className="text-xs text-gray-600">Logistics Fee: {shipping === 0 ? 'FREE' : formatPrice(shipping)}</Text>
                {courierBreakdown && Object.values(courierBreakdown)[0]?.source === 'shiprocket' ? <Text className="text-[10px] font-bold text-blue-700">🚀 Shiprocket Live</Text> : null}
              </View>
              {courierBreakdown && Object.values(courierBreakdown)[0]?.courierName ? (
                <Text className="text-[11px] text-gray-500">Partner: <Text className="font-bold text-[11px]">{Object.values(courierBreakdown)[0].courierName}</Text> • Est. Delivery: {Object.values(courierBreakdown)[0].estimatedDays || '2–4 Business Days'}</Text>
              ) : null}
            </View>

            {!isBusiness && loyaltyConfig?.enabled ? (
              <Pressable
                onPress={() => {
                  if (appliedPoints > 0) { setAppliedPoints(0); toast.success('Loyalty points removed'); return; }
                  if (availablePoints < minRedeem) { toast.error(`Minimum redemption amount is ${minRedeem} points.`); return; }
                  setAppliedPoints(autoPoints);
                  toast.success(`Applied ${autoPoints} loyalty points! Saved ${formatPrice(autoPoints * redemptionRatio)}`);
                }}
                className="bg-white dark:bg-zinc-900 rounded-2xl border border-amber-200 p-4 flex-row items-center gap-3"
              >
                <Award size={22} color="#D97706" />
                <View className="flex-1">
                  <Text className="text-sm font-bold text-gray-900 dark:text-white">Use Loyalty Points</Text>
                  <Text className="text-xs text-gray-600">Balance: <Text className="font-bold text-xs">{availablePoints} Points</Text> (worth {formatPrice(availablePoints * redemptionRatio)})</Text>
                  <Text className={`text-[11px] font-semibold ${availablePoints >= minRedeem ? 'text-emerald-700' : 'text-gray-400'}`}>
                    {availablePoints >= minRedeem ? `Check to save ${formatPrice(autoPoints * redemptionRatio)} using ${autoPoints} points` : `Min ${minRedeem} points required to redeem`}
                  </Text>
                </View>
                <Checkbox checked={appliedPoints > 0} onChange={() => {}} />
              </Pressable>
            ) : null}

            <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-3">
              <Text className="text-base font-bold text-gray-900 dark:text-white">Coupon Code</Text>
              {!appliedCoupon ? (
                <>
                  <View className="flex-row gap-2">
                    <TextField className="flex-1" value={couponCode} onChangeText={setCouponCode} placeholder="Enter code" autoCapitalize="characters" />
                    <Pressable onPress={() => applyCoupon()} disabled={applyingCoupon} className={`px-4 justify-center rounded-xl bg-[#7B0A0A] ${applyingCoupon ? 'opacity-50' : ''}`}><Text className="text-white font-bold text-sm">{applyingCoupon ? 'Applying...' : 'Apply'}</Text></Pressable>
                  </View>
                  {availableCoupons.length ? (
                    <View className="gap-2">
                      <View className="flex-row items-center gap-1.5"><Tag size={13} color="#7B0A0A" /><Text className="text-xs font-bold text-gray-700">Available coupons</Text></View>
                      {availableCoupons.slice(0, 8).map((c) => (
                        <Pressable key={c._id || c.code} onPress={() => applyCoupon(c.code)} disabled={applyingCoupon} className="flex-row items-center justify-between p-3 rounded-xl border border-dashed border-[#7B0A0A]/40 bg-red-50/30">
                          <View>
                            <Text className="text-sm font-bold text-[#7B0A0A]">{c.code}</Text>
                            <Text className="text-[11px] text-gray-500">Min order: {formatPrice(c.minOrderValue || 0)}</Text>
                          </View>
                          <Text className="text-xs font-bold text-emerald-700">{c.type === 'percentage' ? `${c.value}% OFF` : c.type === 'fixed' ? `${formatPrice(c.value)} OFF` : 'Free Shipping'}</Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : null}
                </>
              ) : (
                <View className="flex-row items-center justify-between bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                  <View><Text className="text-sm font-bold text-emerald-800">{appliedCoupon.code || 'Coupon'} Applied</Text><Text className="text-xs text-emerald-700">Code: {couponCode}</Text></View>
                  <Pressable onPress={() => { setAppliedCoupon(null); setAppliedDiscount(0); setCouponCode(''); }} className="p-1.5"><X size={16} color="#047857" /></Pressable>
                </View>
              )}
            </View>
          </View>
        )}

        <OrderSummary
          itemsByVendor={itemsByVendor} total={total} discount={discount} shipping={shipping} tax={tax} finalTotal={finalTotal}
          pointsDiscount={pointsDiscount} isEstimatingShipping={estimating} paymentMethod={form.paymentMethod} courierBreakdown={courierBreakdown}
          liveGstRates={liveGstRates} gstSlabs={gst.slabs} gstSplit={proposal ? null : gst.split}
        />
        <View className="flex-row items-center justify-center gap-1.5"><Lock size={12} color="#6B7280" /><Text className="text-xs text-gray-500">Secure Checkout</Text></View>
      </KeyboardAwareScrollView>

      <View className="absolute bottom-0 left-0 right-0 bg-white dark:bg-zinc-950 border-t border-gray-100 dark:border-zinc-800 px-4 pt-3 flex-row gap-3" style={{ paddingBottom: 10 + insets.bottom, elevation: 12 }}>
        {step > 1 ? <Pressable onPress={() => setStep(1)} className="px-6 py-3.5 rounded-xl border border-gray-300 items-center"><Text className="font-bold text-gray-700">Back</Text></Pressable> : null}
        <Pressable onPress={submit} disabled={step === 2 && placing} className={`flex-1 py-3.5 rounded-xl bg-[#7B0A0A] items-center ${step === 2 && placing ? 'opacity-60' : ''}`}>
          <Text className="text-white font-bold">{step === 2 ? (placing ? 'Placing...' : `Place Order · ${formatPrice(finalTotal)}`) : 'Continue'}</Text>
        </Pressable>
      </View>

      <AddressListModal
        show={showAddressList}
        addresses={addresses}
        selectedId={selectedAddressId}
        onSelect={(a) => { selectAddress(a); setShowAddressList(false); }}
        onClose={() => setShowAddressList(false)}
        onAddNew={() => { setShowAddressList(false); setEditingAddress(null); setShowAddressForm(true); }}
        onEdit={(a) => { setShowAddressList(false); setEditingAddress(a); setShowAddressForm(true); }}
      />
      <AddressFormModal show={showAddressForm} address={editingAddress} onSave={saveAddress} onClose={() => { setShowAddressForm(false); setEditingAddress(null); }} />

      <Modal visible={orderSuccess} transparent animationType="fade" statusBarTranslucent>
        <View className="flex-1 bg-black/60 items-center justify-center p-6">
          <View className="bg-white rounded-3xl p-8 items-center w-full">
            <View className="w-20 h-20 rounded-full bg-emerald-500 items-center justify-center mb-4"><Check size={40} color="#FFFFFF" strokeWidth={3} /></View>
            <Text className="text-2xl font-black text-gray-900">Order Successful!</Text>
            <Text className="text-sm text-gray-500 mt-1">Sit tight, we are redirecting you.</Text>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

export default Checkout;
