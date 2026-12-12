import { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { MapPin, CheckCircle, XCircle, Search, Shield, Save } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { Chips } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { checkDeliveryServiceability } from '../../modules/Vendor/services/vendorService';

/** Port of Vendor/components/DeliveryServiceabilityCheck: can I deliver to this pincode? */
function ServiceabilityCheck() {
  const [pincode, setPincode] = useState('');
  const [cod, setCod] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const submit = async () => {
    setError('');
    setResult(null);
    if (!/^\d{6}$/.test(pincode)) return setError('Enter a valid 6-digit pincode.');
    setLoading(true);
    try {
      const res = await checkDeliveryServiceability({ pincode, cod });
      setResult(res?.data || null);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not check serviceability.');
    } finally {
      setLoading(false);
    }
    return null;
  };

  return (
    <View className="p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-3">
      <View className="flex-row items-center gap-1.5"><MapPin size={15} color="#AE020B" /><Text className="text-sm font-bold text-gray-900 dark:text-white">Check delivery serviceability</Text></View>
      <Text className="text-xs text-gray-500">Enter the customer's delivery pincode to see if delivery is available from your pickup location.</Text>
      <View className="flex-row gap-2 items-center">
        <View className="flex-1"><TextField value={pincode} onChangeText={(v) => setPincode(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder="Customer pincode" /></View>
        <Pressable onPress={submit} disabled={loading} className="h-12 px-4 rounded-xl bg-[#AE020B] flex-row items-center gap-1.5">
          {loading ? <Spinner size={14} /> : <Search size={14} color="#FFFFFF" />}<Text className="text-xs font-bold text-white">{loading ? 'Checking…' : 'Check'}</Text>
        </Pressable>
      </View>
      <Pressable onPress={() => setCod((v) => !v)} className="flex-row items-center gap-2"><Checkbox checked={cod} onChange={setCod} accessibilityLabel="Cash on delivery" /><Text className="text-xs text-gray-700 dark:text-gray-300">Cash on delivery</Text></Pressable>
      {error ? <Text className="text-xs text-red-600">{error}</Text> : null}
      {result ? (
        <View className={`p-3 rounded-xl gap-1.5 ${result.serviceable ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
          <View className="flex-row items-center gap-1.5">
            {result.serviceable ? <CheckCircle size={14} color="#16A34A" /> : <XCircle size={14} color="#DC2626" />}
            <Text className={`text-xs font-bold ${result.serviceable ? 'text-green-800' : 'text-red-800'}`}>{result.serviceable ? 'Delivery available' : 'Delivery not available'} · {result.pickupPincode} → {result.deliveryPincode}</Text>
          </View>
          {!result.serviceable && result.reason ? <Text className="text-xs text-red-700">{result.reason}</Text> : null}
          {result.serviceable ? (
            <>
              <Text className="text-xs text-green-800">COD: {result.codAvailable ? 'available' : 'not available'}{result.selectedCourier?.courierName ? ` · Recommended: ${result.selectedCourier.courierName}` : ''}{result.selectedCourier?.etd ? ` · ETA ${result.selectedCourier.etd}` : ''}</Text>
              {(result.couriers || []).map((c, i) => (
                <View key={i} className="flex-row justify-between"><Text className="text-xs text-gray-700">{c.name}</Text><Text className="text-xs text-gray-700">₹{c.rate}{c.etd ? ` · ${c.etd}` : ''}</Text></View>
              ))}
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const METHODS = [{ id: 'standard', label: 'Standard Shipping', note: '5-7 business days' }, { id: 'express', label: 'Express Shipping', note: '2-3 business days' }, { id: 'overnight', label: 'Overnight Shipping', note: 'Next business day' }];

/** Port of Vendor/pages/settings/ShippingSettings. */
export function ShippingSettings() {
  const navigate = useNavigate();
  const { vendor, updateProfile } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const [section, setSection] = useState('general');
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ shippingEnabled: true, freeShippingThreshold: '100', defaultShippingRate: '5', shippingMethods: ['standard'], handlingTime: '1', processingTime: '1' });

  useEffect(() => {
    if (!vendor) return;
    setForm({
      shippingEnabled: vendor.shippingEnabled !== false,
      freeShippingThreshold: String(vendor.freeShippingThreshold || 100),
      defaultShippingRate: String(vendor.defaultShippingRate || 5),
      shippingMethods: vendor.shippingMethods || ['standard'],
      handlingTime: String(vendor.handlingTime || 1),
      processingTime: String(vendor.processingTime || 1),
    });
  }, [vendor]);

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));
  const toggleMethod = (m) => setForm((f) => ({ ...f, shippingMethods: f.shippingMethods.includes(m) ? f.shippingMethods.filter((x) => x !== m) : [...f.shippingMethods, m] }));

  const save = async () => {
    setSaving(true);
    try {
      await updateProfile({
        shippingEnabled: form.shippingEnabled,
        freeShippingThreshold: parseFloat(form.freeShippingThreshold) || 0,
        defaultShippingRate: parseFloat(form.defaultShippingRate) || 0,
        shippingMethods: form.shippingMethods,
        handlingTime: parseInt(form.handlingTime, 10) || 1,
        processingTime: parseInt(form.processingTime, 10) || 1,
      });
      toast.success('Shipping settings saved successfully');
    } catch { /* api.js shows the error */ } finally {
      setSaving(false);
    }
  };

  if (!vendor) return <Text className="text-sm text-gray-500">Loading vendor information...</Text>;

  const Num = ({ k, label, hint }) => (
    <View style={{ width: '48.5%' }}>
      <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}</Text>
      <TextField value={form[k]} onChangeText={set(k)} keyboardType="decimal-pad" editable={!managed} />
      <Text className="text-[10px] text-gray-400 mt-1">{hint}</Text>
    </View>
  );

  return (
    <View className="gap-4">
      <View>
        <Text className="text-lg font-bold text-gray-900 dark:text-white">Shipping Settings</Text>
        <Text className="text-xs text-gray-500">Configure your shipping options and rates</Text>
      </View>
      <ServiceabilityCheck />
      <Chips options={[{ value: 'general', label: 'General Settings' }, { value: 'zones', label: 'Shipping Zones' }]} value={section} onChange={setSection} />
      {managed ? (
        <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2"><Shield size={15} color="#2563EB" /><View className="flex-1"><Text className="text-xs font-bold text-blue-900">Managed Shipping Settings Notice</Text><Text className="text-xs text-blue-800">Shipping settings and zones are managed directly by the Shop Administrator. Editing is disabled for managed accounts.</Text></View></View>
      ) : null}
      {section === 'general' ? (
        <View className="gap-3.5">
          <View className="flex-row items-center justify-between p-3 rounded-xl bg-gray-50 dark:bg-white/5">
            <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white">Enable Shipping</Text><Text className="text-xs text-gray-500">Allow customers to purchase products with shipping</Text></View>
            <Switch value={form.shippingEnabled} onValueChange={set('shippingEnabled')} disabled={managed} trackColor={{ true: '#AE020B' }} />
          </View>
          {form.shippingEnabled ? (
            <>
              <View className="flex-row flex-wrap justify-between gap-y-3">
                {Num({ k: 'freeShippingThreshold', label: 'Free Shipping Threshold', hint: 'Free shipping for orders above this amount' })}
                {Num({ k: 'defaultShippingRate', label: 'Default Shipping Rate', hint: 'Default shipping cost per order' })}
                {Num({ k: 'processingTime', label: 'Processing Time (Days)', hint: 'Time to process orders before shipping' })}
                {Num({ k: 'handlingTime', label: 'Handling Time (Days)', hint: 'Time to prepare items for shipping' })}
              </View>
              <Text className="text-sm font-bold text-gray-900 dark:text-white">Shipping Methods</Text>
              {METHODS.map((m) => (
                <Pressable key={m.id} onPress={() => !managed && toggleMethod(m.id)} className="flex-row items-center gap-3 p-3 rounded-xl border border-gray-200 dark:border-white/10">
                  <Checkbox checked={form.shippingMethods.includes(m.id)} onChange={() => !managed && toggleMethod(m.id)} accessibilityLabel={m.label} />
                  <View><Text className="text-sm font-semibold text-gray-900 dark:text-white">{m.label}</Text><Text className="text-xs text-gray-500">{m.note}</Text></View>
                </Pressable>
              ))}
            </>
          ) : null}
          {!managed ? (
            <Pressable onPress={save} disabled={saving} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${saving ? 'opacity-60' : ''}`}>
              {saving ? <Spinner size={15} /> : <Save size={16} color="#FFFFFF" />}<Text className="font-bold text-white">Save Settings</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View className="p-4 rounded-xl bg-blue-50 border border-blue-200 gap-3">
          <Text className="text-xs text-blue-900"><Text className="font-bold">Note:</Text> Shipping zones and per-zone rates are managed from Shipping Management.</Text>
          <Pressable onPress={() => navigate('/vendor/shipping-management')} className="self-start px-4 h-10 rounded-xl bg-blue-600 justify-center"><Text className="text-xs font-bold text-white">Open Shipping Management</Text></Pressable>
        </View>
      )}
    </View>
  );
}

export default ShippingSettings;
