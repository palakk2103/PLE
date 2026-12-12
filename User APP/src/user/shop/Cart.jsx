import { useEffect, useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ShoppingBag, Trash2, Plus, Minus, Heart, ArrowLeft, Shield, Truck, CheckCircle, Lock, MapPin, TrendingDown, AlertCircle, Percent, Clock,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { TextField } from '../../kit/form';
import { useCartStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useAddressStore } from '../../shared/store/addressStore';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { getProductById } from '../../modules/UserApp/data/catalogData';
import { formatPrice, unitLabel } from '../../shared/utils/helpers';
import { formatVariantLabel } from '../../shared/utils/variant';
import { ChangeVariantSheet } from './ChangeVariantSheet';

/** B2B/B2BCartSummary: MOQ warnings, claimable GST, savings and payment terms for business buyers. */
function B2BCartSummary({ cartItems, subtotal }) {
  const { isBusiness, getWholesaleSpecs } = useBusinessBuyer();
  if (!isBusiness || !cartItems?.length) return null;
  let gst = 0;
  let savings = 0;
  const warnings = [];
  cartItems.forEach((item) => {
    const specs = getWholesaleSpecs(item.id, item.price);
    if (item.quantity < specs.moq) warnings.push(`${item.name} needs min. ${specs.moq} ${unitLabel(item.unit, true)}`);
    const retail = Number(getProductById(item.id)?.price);
    savings += ((retail > item.price ? retail : item.price) - item.price) * item.quantity;
    const pct = Number(item.gstRate ?? item.taxRate ?? specs.gstSlab ?? 18);
    const line = item.price * item.quantity;
    gst += item.taxIncluded ? line - line / (1 + pct / 100) : (line * pct) / 100;
  });
  return (
    <View className="mt-4 bg-primary-50/50 border border-primary-100 rounded-xl p-3 gap-2">
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-1.5"><TrendingDown size={14} color="#AE020B" /><Text className="text-xs font-bold text-primary-800">Business Order Summary</Text></View>
        <View className="bg-emerald-100 px-2 py-0.5 rounded-full"><Text className="text-[10px] font-bold text-emerald-700">Wholesale Active</Text></View>
      </View>
      {warnings.length ? (
        <View className="bg-amber-50 border border-amber-200 rounded-lg p-2">
          <View className="flex-row items-center gap-1.5 mb-1"><AlertCircle size={12} color="#B45309" /><Text className="text-[11px] font-bold text-amber-800">MOQ Requirement Warning</Text></View>
          {warnings.slice(0, 3).map((w) => <Text key={w} className="text-[11px] text-amber-700">• {w}</Text>)}
        </View>
      ) : null}
      {[['Gross Subtotal:', formatPrice(subtotal)], ['GST Input Tax Credit (Claimable):', formatPrice(gst)], ['Estimated Business Savings:', `-${formatPrice(savings)}`], ['Payment Terms:', 'NET 30 (Credit Available)']].map(([l, v], i) => (
        <View key={l} className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1">{i === 1 ? <Percent size={11} color="#6B7280" /> : i === 3 ? <Clock size={11} color="#6B7280" /> : null}<Text className="text-xs text-gray-600">{l}</Text></View>
          <Text className={`text-xs font-bold ${i === 2 ? 'text-emerald-600' : 'text-gray-800'}`}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Port of UserApp/pages/Cart.jsx: the cart grouped by seller, quantity,
 * save-for-later and remove; delivery fee estimated for the PIN code
 * (/shipping/estimate, courier breakdown), GST by slab from each product's live
 * rate, the payable total and the way to checkout. Business buyers get the
 * wholesale summary and can't proceed below an item's MOQ.
 */
export function Cart() {
  const navigate = useNavigate();
  const insets = useSafeAreaInsets();
  const { isBusiness, getWholesaleSpecs } = useBusinessBuyer();
  const { isAuthenticated } = useAuthStore();
  const { addresses, getDefaultAddress, fetchAddresses } = useAddressStore();
  const { items, getTotal, removeItem, updateQuantity, clearCart, getItemsByVendor, addItem } = useCartStore();
  const { addItem: addToWishlist } = useWishlistStore();
  const [pincode, setPincode] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [changingPin, setChangingPin] = useState(false);
  const [estimated, setEstimated] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [couriers, setCouriers] = useState(null);
  const [notDeliverable, setNotDeliverable] = useState(false);
  const [variantItem, setVariantItem] = useState(null);
  const [gstRates, setGstRates] = useState({});
  const total = getTotal();
  const groups = useMemo(() => getItemsByVendor(), [items, getItemsByVendor]);
  const belowMoq = isBusiness ? items.filter((i) => i.quantity < getWholesaleSpecs(i.id, i.price).moq) : [];

  useEffect(() => { if (!isAuthenticated && items.length) clearCart(); }, [isAuthenticated, items.length, clearCart]);
  useEffect(() => { if (isAuthenticated) fetchAddresses().catch(() => null); }, [isAuthenticated, fetchAddresses]);
  useEffect(() => {
    const def = getDefaultAddress() || addresses[0] || null;
    if (def?.zipCode && !pincode) { setPincode(def.zipCode); setPinInput(def.zipCode); }
  }, [addresses, getDefaultAddress, pincode]);

  useEffect(() => {
    if (!items.length) return undefined;
    let cancelled = false;
    const ids = [...new Set(items.map((i) => i.id).filter(Boolean))];
    Promise.all(ids.map((pid) => api.get(`/products/${pid}`, { skipErrorToast: true }).then((res) => {
      const p = res?.data || res;
      return [String(pid), p.gstRate !== undefined ? Number(p.gstRate) : (p.taxRate !== undefined ? Number(p.taxRate) : 18)];
    }).catch(() => null))).then((pairs) => {
      if (!cancelled) setGstRates(Object.fromEntries(pairs.filter(Boolean)));
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  useEffect(() => {
    let active = true;
    const t = setTimeout(async () => {
      const valid = items.map((i) => ({ productId: i?.id, quantity: Number(i?.quantity || 1), variant: i?.variant || undefined })).filter((i) => i.productId);
      if (!valid.length) { if (active) setEstimated(0); return; }
      setEstimating(true);
      try {
        const res = await api.post('/shipping/estimate', {
          items: valid,
          shippingAddress: { zipCode: String(pincode || '').trim(), pincode: String(pincode || '').trim() },
          shippingOption: isBusiness ? 'bulk' : 'standard',
          paymentMethod: 'prepaid',
        }, { skipErrorToast: true });
        const payload = res?.data ?? res;
        const n = Number(payload?.shipping);
        if (active) { setEstimated(Number.isFinite(n) ? n : null); setNotDeliverable(payload?.isServiceable === false); if (payload?.courierInfo) setCouriers(payload.courierInfo); }
      } catch {
        if (active) { setEstimated(null); setCouriers(null); }
      } finally {
        if (active) setEstimating(false);
      }
    }, 300);
    return () => { active = false; clearTimeout(t); };
  }, [items, pincode, isBusiness]);

  const gst = useMemo(() => {
    const slabs = {};
    let totalTax = 0;
    let topTax = 0;
    items.forEach((item) => {
      const qty = Math.max(1, Number(item.quantity || 1));
      const sub = Math.max(0, Number(item.price || 0)) * qty;
      const rate = Number(gstRates[String(item.id)] ?? item.gstRate ?? item.resolvedGstRate ?? item.taxRate ?? 18);
      const tax = item.taxIncluded ? sub - sub / (1 + rate / 100) : (sub * rate) / 100;
      totalTax += tax;
      if (!item.taxIncluded) topTax += tax;
      const k = `${rate}%`;
      slabs[k] = slabs[k] || { rate, taxableAmount: 0, taxAmount: 0, count: 0 };
      slabs[k].taxableAmount += item.taxIncluded ? sub - tax : sub;
      slabs[k].taxAmount += tax;
      slabs[k].count += qty;
    });
    return { totalTax: +totalTax.toFixed(2), topTax: +topTax.toFixed(2), slabs: Object.values(slabs).sort((a, b) => b.rate - a.rate) };
  }, [items, gstRates]);

  const shipping = estimated !== null ? estimated : (isBusiness ? 50 : (total >= 100 ? 0 : 50));
  const finalTotal = total + shipping + gst.topTax;
  const count = items.reduce((a, i) => a + (i.quantity || 1), 0);

  const changeQty = (item, d) => {
    const next = item.quantity + d;
    const stock = Number(item?.stockQuantity);
    if (next <= 0) { remove(item); return; }
    if (Number.isFinite(stock) && next > stock) { toast.error(`Only ${stock} items available in stock`); return; }
    updateQuantity(item.id, next, item.variant);
  };
  const remove = (item) => {
    const copy = { ...item };
    removeItem(item.id, item.variant);
    Alert.alert('Item removed', `${item.name} was removed from your cart.`, [
      { text: 'Undo', onPress: () => addItem(copy) },
      { text: 'OK', style: 'cancel' },
    ]);
  };
  const saveForLater = (item) => {
    if (!addToWishlist({ id: item.id, name: item.name, price: item.price, image: item.image, variant: item.variant })) return;
    removeItem(item.id, item.variant);
    toast.success('Item saved to wishlist!');
  };
  const clearAll = () => Alert.alert('Clear cart', 'Are you sure you want to remove all items from your cart?', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Clear', style: 'destructive', onPress: () => { clearCart(); toast.success('Cart cleared'); } },
  ]);
  const applyPin = () => {
    const clean = String(pinInput || '').trim();
    if (!/^\d{6}$/.test(clean)) { toast.error('Please enter a valid 6-digit PIN code'); return; }
    setPincode(clean);
    setChangingPin(false);
    toast.success(`Checking delivery fee for PIN ${clean}...`);
  };
  const checkout = () => {
    if (belowMoq.length) {
      const f = belowMoq[0];
      toast.error(`${f.name} needs at least ${getWholesaleSpecs(f.id, f.price).moq} ${f.unit || 'Piece'}s. Increase the quantity to continue.`);
      return;
    }
    navigate('/checkout');
  };
  const courierList = couriers ? Object.values(couriers).filter(Boolean) : [];

  return (
    <Screen className="bg-gray-50 dark:bg-[#0f0f10]">
      <View className="flex-row items-center justify-between px-4 py-3 bg-white dark:bg-zinc-950 border-b border-gray-100 dark:border-zinc-800">
        <View className="flex-row items-center gap-3 flex-1">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View>
            <Text className="text-lg font-extrabold text-gray-900 dark:text-white">Shopping Cart</Text>
            <Text className="text-xs text-gray-500">{count > 0 ? `You have ${count} ${count === 1 ? 'item' : 'items'} in your cart` : 'Your cart is currently empty'}</Text>
          </View>
        </View>
        {items.length ? (
          <Pressable onPress={clearAll} className="flex-row items-center gap-1 px-3 py-2 rounded-xl border border-gray-200"><Trash2 size={13} color="#6B7280" /><Text className="text-xs font-bold text-gray-600">Clear Cart</Text></Pressable>
        ) : null}
      </View>

      {items.length === 0 ? (
        <View className="flex-1 items-center justify-center px-8">
          <View className="w-36 h-36 rounded-full bg-red-50 items-center justify-center mb-6"><ShoppingBag size={64} color="#FCA5A5" /></View>
          <Text className="text-xl font-bold text-gray-900 dark:text-white mb-2">Your Cart is Empty</Text>
          <Text className="text-sm text-gray-500 text-center mb-6">Looks like you haven&apos;t added anything to your cart yet. Explore our categories to find great deals and products.</Text>
          <Pressable onPress={() => navigate('/home')} className="flex-row items-center gap-2 px-8 py-3 rounded-xl bg-[#7B0A0A]"><ShoppingBag size={16} color="#FFFFFF" /><Text className="text-white font-bold">Start Shopping</Text></Pressable>
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ padding: 12, gap: 12, paddingBottom: 120 + insets.bottom }}>
            {groups.map((g) => (
              <View key={g.vendorId} className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 overflow-hidden">
                <View className="flex-row items-center justify-between px-4 py-3 bg-gray-50 dark:bg-zinc-800/50 border-b border-gray-100 dark:border-zinc-800">
                  <View className="flex-row items-center gap-2 flex-1">
                    <View className="w-7 h-7 rounded-lg bg-red-100 items-center justify-center"><ShoppingBag size={13} color="#7B0A0A" /></View>
                    <Text numberOfLines={1} className="text-sm font-bold text-gray-800 dark:text-white flex-1">Sold by: <Text className="text-[#7B0A0A] text-sm font-bold">{g.vendorName}</Text></Text>
                  </View>
                  <Text className="text-xs font-semibold text-gray-600">Subtotal: <Text className="font-bold text-gray-900 dark:text-white text-xs">{formatPrice(g.subtotal)}</Text></Text>
                </View>
                {g.items.map((item, idx) => {
                  const variant = formatVariantLabel(item.variant);
                  const maxed = Number.isFinite(Number(item.stockQuantity)) && item.quantity >= Number(item.stockQuantity);
                  const rate = Number(gstRates[String(item.id)] ?? item.gstRate ?? item.resolvedGstRate ?? item.taxRate ?? 18);
                  const line = item.price * item.quantity;
                  const lineTax = item.taxIncluded ? line - line / (1 + rate / 100) : (line * rate) / 100;
                  return (
                    <View key={item.cartLineKey || `${item.id}-${idx}`} className={`p-4 gap-3 ${idx > 0 ? 'border-t border-gray-100 dark:border-zinc-800' : ''}`}>
                      <View className="flex-row items-start gap-3">
                        <Pressable onPress={() => navigate(`/product/${item.id}`)} className="w-20 h-20 rounded-xl bg-gray-50 p-1.5 overflow-hidden">
                          <Image source={{ uri: imageUri(item.image) || undefined }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                        </Pressable>
                        <View className="flex-1 gap-1.5">
                          <Text numberOfLines={2} onPress={() => navigate(`/product/${item.id}`)} className="font-bold text-sm text-gray-800 dark:text-white">{item.name}</Text>
                          {variant ? (
                            <View className="flex-row items-center gap-2">
                              <View className="bg-gray-100 px-2 py-0.5 rounded"><Text className="text-[11px] text-gray-600">{variant}</Text></View>
                              <Pressable onPress={() => setVariantItem(item)} hitSlop={8} accessibilityLabel="Change options"><Text className="text-xs font-bold text-[#7B0A0A] underline">Change</Text></Pressable>
                            </View>
                          ) : null}
                          <View className="flex-row flex-wrap items-center gap-2">
                            <Text className="text-sm font-bold text-gray-700 dark:text-zinc-300">{formatPrice(item.price)}<Text className="text-[11px] font-normal text-gray-500"> / {unitLabel(item.unit)}</Text></Text>
                            <View className="bg-emerald-50 px-1.5 py-0.5 rounded"><Text className="text-[10px] font-bold text-emerald-700">{rate}% GST ({item.taxIncluded ? 'incl.' : '+'}{formatPrice(lineTax)})</Text></View>
                            {item.stock === 'low_stock' ? <Text className="text-[10px] font-bold text-orange-600">Low Stock</Text> : null}
                          </View>
                        </View>
                      </View>
                      <View className="flex-row items-center justify-between">
                        <View className="flex-row items-center gap-1.5 bg-gray-100 dark:bg-zinc-800 rounded-xl p-1">
                          <Pressable onPress={() => changeQty(item, -1)} className="w-7 h-7 rounded-lg bg-white dark:bg-zinc-700 items-center justify-center"><Minus size={12} color="#374151" /></Pressable>
                          <Text className="w-8 text-center text-xs font-bold text-gray-900 dark:text-white">{item.quantity}</Text>
                          <Pressable onPress={() => changeQty(item, 1)} disabled={maxed} className={`w-7 h-7 rounded-lg bg-white dark:bg-zinc-700 items-center justify-center ${maxed ? 'opacity-40' : ''}`}><Plus size={12} color="#374151" /></Pressable>
                        </View>
                        <Text className="text-base font-black text-gray-900 dark:text-white">{formatPrice(line)}</Text>
                      </View>
                      <View className="flex-row items-center gap-3">
                        <Pressable onPress={() => saveForLater(item)} className="flex-row items-center gap-1"><Heart size={13} color="#6B7280" /><Text className="text-xs text-gray-500">Save for later</Text></Pressable>
                        <Text className="text-gray-300">|</Text>
                        <Pressable onPress={() => remove(item)} className="flex-row items-center gap-1"><Trash2 size={13} color="#6B7280" /><Text className="text-xs text-gray-500">Remove</Text></Pressable>
                      </View>
                    </View>
                  );
                })}
              </View>
            ))}

            <View className="flex-row gap-2">
              {[[Truck, '#16A34A', 'Fast Delivery', 'Doorstep delivery across India'], [Shield, '#2563EB', 'Secure Checkout', '256-bit encrypted payments'], [CheckCircle, '#DC2626', 'Verified Products', '100% Genuine and assured']].map(([Icon, c, t, s]) => (
                <View key={t} className="flex-1 p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-gray-100 dark:border-zinc-800 gap-1.5">
                  <Icon size={18} color={c} />
                  <Text className="text-[11px] font-bold text-gray-900 dark:text-white">{t}</Text>
                  <Text className="text-[10px] text-gray-500">{s}</Text>
                </View>
              ))}
            </View>

            <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-5">
              <Text className="text-lg font-extrabold text-gray-900 dark:text-white">Order Summary</Text>
              <B2BCartSummary cartItems={items} subtotal={total} />
              <View className="gap-3.5 py-4">
                <View className="flex-row items-center justify-between"><Text className="text-sm text-gray-600">Items Subtotal ({count} items)</Text><Text className="text-sm font-semibold text-gray-900 dark:text-white">{formatPrice(total)}</Text></View>
                <View className="pt-2 border-t border-dashed border-gray-200">
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-1.5"><Truck size={14} color="#AE020B" /><Text className="text-sm text-gray-600 font-medium">Estimated Delivery Fee</Text>{estimating ? <Spinner size={12} color="#AE020B" /> : null}</View>
                    {shipping === 0 ? <Text className="text-sm font-bold text-emerald-600">FREE</Text> : <Text className="text-sm font-bold text-gray-900 dark:text-white">{formatPrice(shipping)}</Text>}
                  </View>
                  <View className="mt-1.5 flex-row items-center justify-between">
                    <View className="flex-row items-center gap-1"><MapPin size={11} color="#AE020B" /><Text className="text-xs text-gray-500">{pincode ? <>Delivery to: <Text className="font-bold text-xs text-gray-800">{pincode}</Text></> : 'Standard delivery nationwide'}</Text></View>
                    <Text onPress={() => setChangingPin(!changingPin)} className="text-xs font-bold text-primary-600">{changingPin ? 'Cancel' : pincode ? 'Change PIN' : 'Check PIN'}</Text>
                  </View>
                  {notDeliverable && pincode ? (
                    <Text className="mt-1 text-xs font-semibold text-red-600">Delivery is not available to PIN {pincode}. Please enter a different PIN.</Text>
                  ) : null}
                  {changingPin ? (
                    <View className="mt-2 flex-row gap-1.5">
                      <TextField className="flex-1" value={pinInput} onChangeText={(t) => setPinInput(t.replace(/\D/g, '').slice(0, 6))} placeholder="Enter 6-digit PIN" keyboardType="number-pad" maxLength={6} inputClassName="py-1.5 text-xs border" onSubmitEditing={applyPin} />
                      <Pressable onPress={applyPin} className="px-3 justify-center bg-primary-600 rounded-lg"><Text className="text-white text-xs font-bold">Check</Text></Pressable>
                    </View>
                  ) : null}
                  {courierList.length ? (
                    <View className="mt-2 p-2.5 rounded-xl bg-blue-50/70 gap-1">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-[11px] font-bold text-blue-800">{courierList[0].source === 'shiprocket' ? '🚀 Shiprocket Live Rate' : '📦 Assigned Courier'}</Text>
                        <Text className="text-[11px] text-blue-700">{courierList[0].estimatedDays || '2–4 Business Days'}</Text>
                      </View>
                      <View className="flex-row items-center justify-between">
                        <Text numberOfLines={1} className="text-[11px] text-blue-800 font-medium flex-1">{courierList[0].courierName || 'Standard Express'}</Text>
                        <Text className="text-[11px] font-bold text-blue-800">{formatPrice(courierList[0].rate ?? shipping)}</Text>
                      </View>
                      {courierList.length > 1 ? <Text className="text-[10px] text-blue-600">Multi-vendor shipment: {courierList.length} separate parcels will be delivered.</Text> : null}
                    </View>
                  ) : null}
                </View>
                <View className="pt-2 border-t border-dashed border-gray-200">
                  <View className="flex-row items-center justify-between"><Text className="text-sm text-gray-600 font-medium">Estimated GST & Taxes</Text><Text className="text-sm font-bold text-gray-900 dark:text-white">{formatPrice(gst.totalTax)}</Text></View>
                  {gst.slabs.length ? (
                    <View className="mt-2 p-2.5 rounded-xl bg-gray-50 dark:bg-zinc-800 gap-1">
                      <View className="flex-row items-center justify-between"><Text className="text-[11px] font-bold text-gray-700">Configured GST Slabs</Text><Text className="text-[10px] text-gray-400 uppercase">CGST+SGST / IGST</Text></View>
                      {gst.slabs.map((s) => (
                        <View key={s.rate} className="flex-row items-center justify-between">
                          <Text className="text-[11px] text-gray-500 flex-1">GST @ {s.rate}% ({s.count} items, {formatPrice(s.taxableAmount)})</Text>
                          <Text className="text-[11px] font-semibold text-gray-800">{formatPrice(s.taxAmount)}</Text>
                        </View>
                      ))}
                    </View>
                  ) : null}
                  <Text className="text-[10px] text-gray-400 mt-1">Calculated directly from seller & platform configured GST slabs</Text>
                </View>
              </View>
              <View className="pt-4 border-t border-gray-200 flex-row items-center justify-between">
                <View><Text className="text-base font-bold text-gray-900 dark:text-white">Total Payable</Text><Text className="text-[11px] text-gray-500">Items + Delivery + GST</Text></View>
                <Text className="text-2xl font-black text-[#7B0A0A]">{formatPrice(finalTotal)}</Text>
              </View>
            </View>
          </ScrollView>

          <View className="absolute bottom-0 left-0 right-0 bg-white dark:bg-zinc-950 border-t border-gray-100 dark:border-zinc-800 px-4 pt-3 gap-1.5" style={{ paddingBottom: 10 + insets.bottom, elevation: 12 }}>
            <Pressable onPress={checkout} className={`py-3.5 rounded-xl bg-[#7B0A0A] flex-row items-center justify-center gap-2 ${belowMoq.length ? 'opacity-60' : ''}`}>
              <Lock size={16} color="#FFFFFF" /><Text className="text-white font-bold">Proceed to Checkout · {formatPrice(finalTotal)}</Text>
            </Pressable>
            <Pressable onPress={() => navigate('/home')} className="py-2.5 rounded-xl border-2 border-[#7B0A0A] items-center">
              <Text className="text-[#7B0A0A] font-bold text-sm">Continue Shopping</Text>
            </Pressable>
            <View className="flex-row items-center justify-center gap-1"><Shield size={11} color="#22C55E" /><Text className="text-[11px] text-gray-500">Safe and Secure 256-Bit SSL Checkout</Text></View>
          </View>
        </>
      )}
      {variantItem ? <ChangeVariantSheet item={variantItem} onClose={() => setVariantItem(null)} /> : null}
    </Screen>
  );
}

export default Cart;
