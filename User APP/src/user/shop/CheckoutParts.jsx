import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useForm } from 'react-hook-form';
import { ShoppingBag, Check, X, MapPin, Edit2, Plus, Phone } from 'lucide-react-native';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { imageUri, Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { FormInput } from '../../kit/form';
import { formatPrice } from '../../shared/utils/helpers';
import { formatVariantLabel, getVariantSignature } from '../../shared/utils/variant';
import { useLoyaltyStore } from '../../shared/store/loyaltyStore';

/** Mobile/MobileCheckoutSteps: "1 Shipping — 2 Payment". */
export function CheckoutSteps({ currentStep }) {
  const steps = ['Shipping', 'Payment'];
  return (
    <View className="flex-row items-center justify-center gap-2 py-2">
      {steps.map((label, i) => {
        const n = i + 1;
        const done = currentStep > n;
        const on = currentStep === n;
        return (
          <View key={label} className="flex-row items-center gap-2">
            <View className={`w-7 h-7 rounded-full items-center justify-center ${done || on ? 'bg-[#7B0A0A]' : 'bg-gray-200'}`}>
              {done ? <Check size={14} color="#FFFFFF" /> : <Text className={`text-xs font-bold ${on ? 'text-white' : 'text-gray-500'}`}>{n}</Text>}
            </View>
            <Text className={`text-xs font-bold ${on ? 'text-[#7B0A0A]' : 'text-gray-500'}`}>{label}</Text>
            {i < steps.length - 1 ? <View className={`w-10 h-0.5 ${done ? 'bg-[#7B0A0A]' : 'bg-gray-200'}`} /> : null}
          </View>
        );
      })}
    </View>
  );
}

const Row = ({ label, value, tone = 'text-gray-600', bold }) => (
  <View className="flex-row items-center justify-between"><Text className={`text-sm ${tone}`}>{label}</Text><Text className={`text-sm ${bold ? 'font-bold' : 'font-semibold'} ${tone === 'text-gray-600' ? 'text-gray-900 dark:text-white' : tone}`}>{value}</Text></View>
);

/** Mobile/CheckoutOrderSummary: items by seller, discounts, delivery, GST slabs and split, total, points to earn. */
export function OrderSummary({
  itemsByVendor, total, discount, shipping, tax, finalTotal, pointsDiscount = 0, isEstimatingShipping, paymentMethod = 'card',
  courierBreakdown, liveGstRates = {}, gstSlabs = [], gstSplit,
}) {
  const { rules } = useLoyaltyStore();
  const couriers = courierBreakdown ? Object.values(courierBreakdown).filter(Boolean) : [];
  const earnBase = Math.max(0, total - discount);
  const earn = rules?.enabled && earnBase > 0 ? Math.floor((earnBase / (rules.purchaseAmountUnit || 100)) * (rules.purchaseToPointsRatio || 5)) : 0;
  return (
    <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-100 dark:border-zinc-800 p-4 gap-4">
      <Text className="text-base font-extrabold text-gray-900 dark:text-white">Order Summary</Text>
      {itemsByVendor.map((g) => (
        <View key={g.vendorId} className="gap-2">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5 flex-1"><ShoppingBag size={13} color="#7B0A0A" /><Text numberOfLines={1} className="text-xs font-bold text-gray-700 dark:text-zinc-300">{g.vendorName}</Text></View>
            <Text className="text-xs font-bold text-gray-900 dark:text-white">{formatPrice(g.subtotal)}</Text>
          </View>
          {g.items.map((item, i) => {
            const rate = Number(liveGstRates[String(item.id)] ?? item.gstRate ?? item.resolvedGstRate ?? item.taxRate ?? 18);
            const line = item.price * item.quantity;
            const lineTax = item.taxIncluded ? line - line / (1 + rate / 100) : (line * rate) / 100;
            return (
              <View key={`${item.id}-${i}-${getVariantSignature(item?.variant || {})}`} className="flex-row items-center gap-3">
                <View className="w-12 h-12 rounded-lg bg-gray-50 overflow-hidden p-1"><Image source={{ uri: imageUri(item.image) || undefined }} style={{ width: '100%', height: '100%' }} resizeMode="contain" /></View>
                <View className="flex-1">
                  <Text numberOfLines={1} className="text-xs font-semibold text-gray-800 dark:text-white">{item.name}</Text>
                  <Text className="text-[11px] text-gray-500">{formatPrice(item.price)} x {item.quantity}</Text>
                  {formatVariantLabel(item?.variant) ? <Text className="text-[10px] text-gray-400">{formatVariantLabel(item.variant)}</Text> : null}
                  <Text className="text-[10px] font-bold text-emerald-700">{rate}% GST ({item.taxIncluded ? 'incl.' : '+'}{formatPrice(lineTax)})</Text>
                </View>
              </View>
            );
          })}
        </View>
      ))}
      <View className="gap-2.5 pt-3 border-t border-gray-100 dark:border-zinc-800">
        <Row label="Subtotal" value={formatPrice(total)} />
        {discount - pointsDiscount > 0 ? <Row label="Coupon Discount" value={`-${formatPrice(discount - pointsDiscount)}`} tone="text-emerald-600" /> : null}
        {pointsDiscount > 0 ? <Row label="Points Discount" value={`-${formatPrice(pointsDiscount)}`} tone="text-emerald-600" /> : null}
        <View>
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5">
              <Text className="text-sm text-gray-600">Delivery Fee</Text>
              {isEstimatingShipping ? <Spinner size={11} color="#AE020B" /> : null}
              <View className="bg-gray-100 px-1.5 rounded"><Text className="text-[9px] font-bold text-gray-500">{paymentMethod === 'cash' || paymentMethod === 'cod' ? 'COD' : 'Prepaid'}</Text></View>
            </View>
            {shipping === 0 ? <Text className="text-sm font-bold text-emerald-600">FREE</Text> : <Text className="text-sm font-semibold text-gray-900 dark:text-white">{formatPrice(shipping)}</Text>}
          </View>
          {couriers.length ? (
            <View className="mt-1.5 p-2 rounded-lg bg-blue-50/70 gap-0.5">
              <View className="flex-row justify-between"><Text className="text-[10px] font-bold text-blue-800">{couriers[0].source === 'shiprocket' ? '🚀 Shiprocket Live Rate' : '📦 Assigned Courier'}</Text><Text className="text-[10px] text-blue-700">{couriers[0].estimatedDays || '2–4 Business Days'}</Text></View>
              <View className="flex-row justify-between"><Text numberOfLines={1} className="text-[10px] text-blue-800 flex-1">{couriers[0].courierName || 'Standard Express Line'}</Text><Text className="text-[10px] font-bold text-blue-800">{formatPrice(couriers[0].rate ?? shipping)}</Text></View>
              {couriers.length > 1 ? <Text className="text-[10px] text-blue-600">Multi-vendor order: {couriers.length} parcels dispatched separately.</Text> : null}
            </View>
          ) : null}
        </View>
        <View>
          <Row label="Estimated GST & Taxes" value={formatPrice(tax)} />
          {gstSlabs?.length ? (
            <View className="mt-1.5 p-2 rounded-lg bg-gray-50 dark:bg-zinc-800 gap-1">
              <View className="flex-row justify-between"><Text className="text-[10px] font-bold text-gray-700">Configured GST Slabs</Text>
                <Text className="text-[10px] text-gray-400">{gstSplit?.igst > 0 && gstSplit?.cgst > 0 ? 'CGST + SGST / IGST' : gstSplit?.igst > 0 ? 'IGST' : gstSplit?.cgst > 0 ? 'CGST + SGST' : 'GST'}</Text></View>
              {gstSlabs.map((s) => (
                <View key={s.rate} className="flex-row justify-between"><Text className="text-[10px] text-gray-500 flex-1">GST @ {s.rate}% ({s.count} items, {formatPrice(s.taxableAmount)})</Text><Text className="text-[10px] font-semibold text-gray-800">{formatPrice(s.taxAmount)}</Text></View>
              ))}
              {gstSplit && (gstSplit.cgst > 0 || gstSplit.igst > 0) ? (
                <View className="pt-1 border-t border-gray-200 gap-0.5">
                  {[['CGST', gstSplit.cgst], ['SGST', gstSplit.sgst], ['IGST', gstSplit.igst], ['GST', gstSplit.unsplit]].filter(([, v]) => v > 0).map(([l, v]) => (
                    <View key={l} className="flex-row justify-between"><Text className="text-[10px] text-gray-500">{l}</Text><Text className="text-[10px] font-semibold text-gray-800">{formatPrice(v)}</Text></View>
                  ))}
                  {gstSplit.placeOfSupply?.state ? <Text className="text-[10px] text-gray-400">Place of supply: {gstSplit.placeOfSupply.state}</Text> : null}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
        <View className="flex-row items-center justify-between pt-3 border-t border-gray-200 dark:border-zinc-700">
          <Text className="text-base font-bold text-gray-900 dark:text-white">Total</Text>
          <Text className="text-xl font-black text-[#7B0A0A]">{formatPrice(finalTotal)}</Text>
        </View>
      </View>
      {earn > 0 ? (
        <View className="flex-row items-center justify-between bg-emerald-50 rounded-xl px-3 py-2"><Text className="text-xs text-emerald-700">🎯 You will earn:</Text><Text className="text-xs font-extrabold text-emerald-700">{earn} Points</Text></View>
      ) : null}
    </View>
  );
}

/** Checkout/CompanyPoSelector: pick the company PO that authorises a business purchase. */
export function CompanyPoSelector({ amount, productIds, value, onChange }) {
  const navigate = useNavigate();
  const [pos, setPos] = useState(null);
  const [required, setRequired] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    let active = true;
    api.get('/b2b-user/employee/po-settings').then((res) => { if (active) setRequired(!!res?.data?.poRequired); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const ids = productIds.join(',');
  useEffect(() => {
    let active = true;
    api.get('/b2b-user/employee/checkout-pos', { params: { amount, productIds: ids } })
      .then((res) => { if (active) setPos(res?.data || []); })
      .catch(() => { if (active) setPos([]); });
    return () => { active = false; };
  }, [amount, ids, reload]);
  const selected = pos?.find((p) => p.id === value);
  useEffect(() => { if (value && pos && !selected?.eligible) onChange(''); }, [value, pos, selected, onChange]);
  if (!pos) return null;

  const Radio = ({ on, disabled }) => (
    <View className={`w-4 h-4 rounded-full border-2 items-center justify-center mt-0.5 ${on ? 'border-[#7B0A0A]' : 'border-gray-400'} ${disabled ? 'opacity-40' : ''}`}>
      {on ? <View className="w-2 h-2 rounded-full bg-[#7B0A0A]" /> : null}
    </View>
  );
  return (
    <View className="bg-amber-50/40 border border-amber-200 rounded-2xl p-4 gap-3 mb-4">
      <View>
        <Text className="text-sm font-bold text-gray-900">Company Purchase Order ({required ? 'required' : 'optional'})</Text>
        <Text className="text-xs text-gray-600 mt-0.5">A PO authorizes the purchase. It does not pay for the order; payment is handled separately.</Text>
      </View>
      {!required ? (
        <Pressable onPress={() => onChange('')} className="flex-row items-center gap-2"><Radio on={!value} /><Text className="text-sm text-gray-700">Do not use a PO</Text></Pressable>
      ) : null}
      {required && !pos.some((p) => p.eligible) ? <Text className="text-xs font-semibold text-red-600">Your company requires a PO and none of yours can cover this purchase. Ask your company admin.</Text> : null}
      {pos.map((p) => (
        <Pressable key={p.id} disabled={!p.eligible} onPress={() => onChange(p.id)} className={`flex-row items-start gap-2 p-3 rounded-xl border ${value === p.id ? 'border-[#7B0A0A] bg-white' : 'border-gray-200 bg-white'} ${p.eligible ? '' : 'opacity-60'}`}>
          <Radio on={value === p.id} disabled={!p.eligible} />
          <View className="flex-1 gap-0.5">
            <Text className="text-sm font-bold text-gray-900">{p.poNumber} · {p.title}</Text>
            <Text className="text-[11px] text-gray-500">{p.plePoId} · {String(p.poType).replace(/_/g, ' ')}{p.department ? ` · ${p.department}` : ''} · Signatory: {p.signatoryName || 'Not set'}</Text>
            <Text className="text-[11px] text-gray-500">Available {formatPrice(p.availableAmount)} · {p.expiryDate ? `Valid until ${new Date(p.expiryDate).toLocaleDateString('en-IN')}` : 'No expiry'}</Text>
            {p.paymentTerms ? <Text className="text-[11px] text-gray-500">Terms on PO: {p.paymentTerms} (recorded only, not credit)</Text> : null}
            {p.scopeNotes ? <Text className="text-[11px] text-gray-500">Scope: {p.scopeNotes}</Text> : null}
            {!p.eligible ? <Text className="text-[11px] text-red-600">{(p.problems || []).join(' ')}</Text> : null}
          </View>
        </Pressable>
      ))}
      <Text className="text-xs text-gray-600">
        Need a different PO? <Text onPress={() => navigate('/b2b-dashboard/po-requests')} className="text-xs font-bold text-[#7B0A0A] underline">Submit a new PO</Text>. It can be used here after your company approves it.{' '}
        <Text onPress={() => setReload((n) => n + 1)} className="text-xs font-bold text-[#7B0A0A]">Refresh list</Text>
      </Text>
      {selected ? (
        <Text className="text-xs text-amber-800 bg-amber-100 rounded-lg p-2">
          {amount ? `Reserving ${formatPrice(amount)} on ${selected.poNumber}. Balance after this order: ${formatPrice(Math.max(0, selected.availableAmount - amount))}.` : `The order total (including GST) will be reserved on ${selected.poNumber}.`} The order stays on hold until PLE verifies the PO.
        </Text>
      ) : null}
    </View>
  );
}

/** Saved addresses to deliver to (Checkout's AddressListModal). */
export function AddressListModal({ show, addresses, selectedId, onSelect, onClose, onAddNew, onEdit }) {
  return (
    <Modal visible={!!show} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white dark:bg-zinc-900 rounded-t-3xl" style={{ maxHeight: '85%' }}>
          <View className="flex-row items-center justify-between px-5 py-4 border-b border-gray-100">
            <Text className="text-lg font-bold text-gray-900 dark:text-white">Select Delivery Address</Text>
            <Pressable onPress={onClose} className="p-1.5"><X size={20} color="#6B7280" /></Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }}>
            {(addresses || []).map((a) => {
              const id = a.id || a._id;
              const on = id === selectedId;
              return (
                <Pressable key={id} onPress={() => onSelect(a)} className={`p-4 rounded-2xl border-2 flex-row gap-3 ${on ? 'border-[#7B0A0A] bg-red-50/40' : 'border-gray-200'}`}>
                  <MapPin size={16} color={on ? '#7B0A0A' : '#9CA3AF'} style={{ marginTop: 2 }} />
                  <View className="flex-1 gap-0.5">
                    <View className="flex-row items-center gap-2">
                      <Text className="font-bold text-sm text-gray-900 dark:text-white capitalize">{a.name || 'Address'}</Text>
                      {a.isDefault ? <View className="bg-red-100 px-1.5 rounded"><Text className="text-[10px] font-bold text-[#7B0A0A]">DEFAULT</Text></View> : null}
                    </View>
                    <Text className="text-xs font-semibold text-gray-700">{a.fullName}</Text>
                    <Text className="text-xs text-gray-500">{a.address}, {a.city}, {a.state} - {a.zipCode}</Text>
                    {a.phone ? <View className="flex-row items-center gap-1"><Phone size={11} color="#6B7280" /><Text className="text-xs text-gray-500">{a.phone}</Text></View> : null}
                  </View>
                  <Pressable onPress={() => onEdit(a)} hitSlop={8} className="p-1.5"><Edit2 size={14} color="#6B7280" /></Pressable>
                </Pressable>
              );
            })}
          </ScrollView>
          <View className="p-4 border-t border-gray-100">
            <Pressable onPress={onAddNew} className="flex-row items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-[#7B0A0A]">
              <Plus size={16} color="#7B0A0A" /><Text className="font-bold text-[#7B0A0A]">Add New Address</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** Add / edit an address from checkout (Checkout's AddressFormModal). */
export function AddressFormModal({ show, address, onSave, onClose }) {
  const empty = { name: 'Home', fullName: '', phone: '', address: '', city: '', state: '', zipCode: '', country: 'India', isDefault: false };
  const { control, handleSubmit, reset, setValue, watch, formState: { errors } } = useForm({ defaultValues: empty });
  useEffect(() => { if (show) reset({ ...empty, ...(address || {}) }); /* eslint-disable-next-line */ }, [show, address]);
  const f = (name, label, placeholder, rules, extra = {}) => <FormInput control={control} name={name} label={label} placeholder={placeholder} rules={rules} error={errors[name]} {...extra} />;
  return (
    <Modal visible={!!show} transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white dark:bg-zinc-900 rounded-t-3xl" style={{ maxHeight: '92%' }}>
          <View className="flex-row items-center justify-between px-5 py-4 border-b border-gray-100">
            <Text className="text-lg font-bold text-gray-900 dark:text-white">{address ? 'Edit Address' : 'Add New Address'}</Text>
            <Pressable onPress={onClose} className="p-1.5"><X size={20} color="#6B7280" /></Pressable>
          </View>
          <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
            {f('name', 'Address Label (e.g. Home, Work)', 'Home', { required: 'Label is required' })}
            {f('fullName', 'Full Name', "Recipient's full name", { required: 'Full name is required' })}
            {f('phone', 'Phone Number', '10-digit mobile number', { required: 'Phone number is required', pattern: { value: /^[6-9]\d{9}$/, message: 'Enter a valid 10-digit phone number' } }, { keyboardType: 'phone-pad', maxLength: 10 })}
            {f('address', 'Address (House / Flat / Street / Area)', 'Street address, flat/house number, landmark', { required: 'Address is required' }, { multiline: true })}
            <View className="flex-row gap-3">
              {f('city', 'City', 'City', { required: 'City is required' }, { className: 'flex-1' })}
              {f('state', 'State', 'State', { required: 'State is required' }, { className: 'flex-1' })}
            </View>
            <View className="flex-row gap-3">
              {f('zipCode', 'ZIP / PIN Code', '6-digit pincode', { required: 'PIN code is required', pattern: { value: /^\d{6}$/, message: 'Enter a valid 6-digit PIN code' } }, { className: 'flex-1', keyboardType: 'number-pad', maxLength: 6 })}
              {f('country', 'Country', 'Country', { required: 'Country is required' }, { className: 'flex-1' })}
            </View>
            <Pressable onPress={() => setValue('isDefault', !watch('isDefault'))} className="flex-row items-center gap-2">
              <Checkbox checked={!!watch('isDefault')} onChange={(v) => setValue('isDefault', v)} />
              <Text className="text-sm text-gray-700 dark:text-zinc-300">Make this my default address</Text>
            </Pressable>
            <Pressable onPress={handleSubmit(onSave)} className="py-3.5 rounded-xl bg-[#7B0A0A] items-center"><Text className="text-white font-bold">{address ? 'Update Address' : 'Save Address'}</Text></Pressable>
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}
