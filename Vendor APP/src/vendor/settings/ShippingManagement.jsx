import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, View } from 'react-native';
import { Truck, MapPin, Plus, Pencil, Trash2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Chips, Empty, money } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import {
  getVendorShippingZones, createVendorShippingZone, updateVendorShippingZone, deleteVendorShippingZone,
  getVendorShippingRates, createVendorShippingRate, updateVendorShippingRate, deleteVendorShippingRate,
} from '../../modules/Vendor/services/vendorService';

function L({ children }) {
  return <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{children}</Text>;
}

function SaveBar({ onClose, onSave, busy }) {
  return (
    <View className="flex-row gap-2">
      <Pressable onPress={onClose} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
      <Pressable onPress={onSave} disabled={busy} className={`flex-[2] h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>{busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">{busy ? 'Saving...' : 'Save'}</Text></Pressable>
    </View>
  );
}

function ZoneSheet({ zone, onSave, onClose, busy }) {
  const [name, setName] = useState(zone?.name || '');
  const [countries, setCountries] = useState(Array.isArray(zone?.countries) ? zone.countries.join(', ') : '');
  const save = () => {
    if (!name.trim()) return toast.error('Please enter a zone name');
    return onSave({ name: name.trim(), countries: countries.split(',').map((c) => c.trim()).filter(Boolean) });
  };
  return (
    <BottomSheet open onClose={onClose} title={zone?._id ? 'Edit Zone' : 'Add Zone'} footer={<SaveBar onClose={onClose} onSave={save} busy={busy} />}>
      <View className="gap-3 pb-2">
        <View><L>Zone Name</L><TextField value={name} onChangeText={setName} placeholder="e.g. North India" /></View>
        <View><L>Countries (comma-separated)</L><TextField value={countries} onChangeText={setCountries} placeholder="e.g. India" /></View>
      </View>
    </BottomSheet>
  );
}

function RateSheet({ rate, zones, onSave, onClose, busy }) {
  const [zoneId, setZoneId] = useState(rate?.zoneId?._id || rate?.zoneId || '');
  const [name, setName] = useState(rate?.name || '');
  const [amount, setAmount] = useState(String(rate?.rate ?? 0));
  const [free, setFree] = useState(String(rate?.freeShippingThreshold ?? 0));
  const save = () => {
    if (!zoneId) return toast.error('Please select a zone');
    return onSave({ zoneId, name, rate: Number(amount) || 0, freeShippingThreshold: Number(free) || 0 });
  };
  return (
    <BottomSheet open onClose={onClose} title={rate?._id ? 'Edit Rate' : 'Add Rate'} footer={<SaveBar onClose={onClose} onSave={save} busy={busy} />}>
      <View className="gap-3 pb-2">
        <View><L>Zone</L><Select value={zoneId} onChange={setZoneId} options={[{ value: '', label: 'Select Zone' }, ...zones.map((z) => ({ value: z._id, label: z.name }))]} title="Zone" /></View>
        <View><L>Method Name</L><TextField value={name} onChangeText={setName} placeholder="e.g. Standard Delivery" /></View>
        <View className="flex-row gap-2">
          <View className="flex-1"><L>Rate (₹)</L><TextField value={amount} onChangeText={setAmount} keyboardType="decimal-pad" /></View>
          <View className="flex-1"><L>Free Shipping Above (₹)</L><TextField value={free} onChangeText={setFree} keyboardType="decimal-pad" /></View>
        </View>
      </View>
    </BottomSheet>
  );
}

/** Port of Vendor/pages/ShippingManagement: shipping zones and rates. */
export function VendorShippingManagement() {
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [zones, setZones] = useState([]);
  const [rates, setRates] = useState([]);
  const [tab, setTab] = useState('zones');
  const [editingZone, setEditingZone] = useState(null);
  const [editingRate, setEditingRate] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(null);

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const [z, r] = await Promise.all([getVendorShippingZones(), getVendorShippingRates()]);
      setZones(Array.isArray(z?.data) ? z.data : []);
      setRates(Array.isArray(r?.data) ? r.data : []);
    } catch { /* api.js shows the error */ } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const run = async (fn, msg, after) => {
    setBusy(true);
    try {
      await fn();
      toast.success(msg);
      after?.();
      load();
    } catch { /* api.js shows the error */ } finally {
      setBusy(false);
    }
  };

  return (
    <VendorShell title="Shipping Management" back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View>
        <View className="flex-row items-center gap-2"><Truck size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Shipping Management</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage shipping zones and rates</Text>
      </View>
      <Chips options={[{ value: 'zones', label: 'Shipping Zones' }, { value: 'rates', label: 'Shipping Rates' }]} value={tab} onChange={setTab} />

      {tab === 'zones' ? (
        <View className="gap-2.5">
          <Pressable onPress={() => setEditingZone({})} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl bg-[#AE020B]"><Plus size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Add Zone</Text></Pressable>
          {loading && !zones.length ? <Text className="text-center text-gray-400 text-xs py-6">Loading zones...</Text> : zones.length ? zones.map((z) => (
            <View key={z._id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 flex-row items-center gap-3">
              <MapPin size={18} color="#6B7280" />
              <View className="flex-1">
                <Text className="font-semibold text-sm text-gray-900 dark:text-white">{z.name}</Text>
                <Text className="text-xs text-gray-500">{Array.isArray(z.countries) && z.countries.length ? z.countries.join(', ') : 'N/A'}</Text>
              </View>
              <Pressable onPress={() => setEditingZone(z)} hitSlop={8} className="p-1.5" accessibilityLabel="Edit"><Pencil size={15} color="#2563EB" /></Pressable>
              <Pressable onPress={() => setDel({ id: z._id, type: 'zone' })} hitSlop={8} className="p-1.5" accessibilityLabel="Delete"><Trash2 size={15} color="#DC2626" /></Pressable>
            </View>
          )) : <Empty title="No shipping zones yet" />}
        </View>
      ) : (
        <View className="gap-2.5">
          <Pressable onPress={() => (zones.length ? setEditingRate({}) : toast.error('Please add a shipping zone first'))} className="self-start flex-row items-center gap-1.5 px-4 h-10 rounded-xl bg-[#AE020B]"><Plus size={14} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Add Rate</Text></Pressable>
          {loading && !rates.length ? <Text className="text-center text-gray-400 text-xs py-6">Loading rates...</Text> : rates.length ? rates.map((r) => (
            <View key={r._id} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 flex-row items-center gap-3">
              <Truck size={18} color="#6B7280" />
              <View className="flex-1">
                <Text className="font-semibold text-sm text-gray-900 dark:text-white">{r.name} · {money(r.rate)}</Text>
                <Text className="text-xs text-gray-500">{r.zoneName} · Free above {r.freeShippingThreshold ? money(r.freeShippingThreshold) : 'N/A'}</Text>
              </View>
              <Pressable onPress={() => setEditingRate(r)} hitSlop={8} className="p-1.5" accessibilityLabel="Edit"><Pencil size={15} color="#2563EB" /></Pressable>
              <Pressable onPress={() => setDel({ id: r._id, type: 'rate' })} hitSlop={8} className="p-1.5" accessibilityLabel="Delete"><Trash2 size={15} color="#DC2626" /></Pressable>
            </View>
          )) : <Empty title="No shipping rates yet" />}
        </View>
      )}

      {editingZone ? (
        <ZoneSheet
          zone={editingZone}
          busy={busy}
          onClose={() => setEditingZone(null)}
          onSave={(data) => run(() => (editingZone._id ? updateVendorShippingZone(editingZone._id, data) : createVendorShippingZone(data)), editingZone._id ? 'Zone updated' : 'Zone added', () => setEditingZone(null))}
        />
      ) : null}
      {editingRate ? (
        <RateSheet
          rate={editingRate}
          zones={zones}
          busy={busy}
          onClose={() => setEditingRate(null)}
          onSave={(data) => run(() => (editingRate._id ? updateVendorShippingRate(editingRate._id, data) : createVendorShippingRate(data)), editingRate._id ? 'Rate updated' : 'Rate added', () => setEditingRate(null))}
        />
      ) : null}
      <ConfirmSheet
        open={!!del}
        danger
        title="Delete"
        message="Are you sure you want to delete this item?"
        confirmLabel="Delete"
        onConfirm={() => { const d = del; setDel(null); run(() => (d.type === 'zone' ? deleteVendorShippingZone(d.id) : deleteVendorShippingRate(d.id)), 'Deleted successfully'); }}
        onCancel={() => setDel(null)}
      />
    </VendorShell>
  );
}

export default VendorShippingManagement;
