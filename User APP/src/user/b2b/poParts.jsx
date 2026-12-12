import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Checkbox } from '../../kit/web';
import { money, Input } from './purchaseUi';

/** Ports of B2BAdmin/components/purchases/PoItemsEditor, PoLineUsage and PoRequiredSetting. */
const BLANK = { description: '', sku: '', quantity: '', unitPrice: '' };
export const cleanPoItems = (items = []) => items
  .filter((i) => i.description || i.sku || i.quantity || i.unitPrice)
  .map((i) => ({ description: i.description, sku: i.sku || '', quantity: Number(i.quantity), unitPrice: Number(i.unitPrice) }));

export function PoItemsEditor({ items = [], onChange }) {
  const set = (index, key, value) => onChange(items.map((row, i) => (i === index ? { ...row, [key]: value } : row)));
  const total = items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0);
  return (
    <View className="gap-2">
      <Text className="text-xs font-semibold text-gray-600">PO line items (optional, but they let PLE match your order faster). Use the product name or SKU, and the price before GST.</Text>
      {items.map((row, i) => (
        <View key={i} className="border border-gray-100 rounded-lg p-2 gap-2">
          <View className="flex-row gap-2">
            <Input className="flex-1" placeholder="Product name" maxLength={200} value={row.description} onChangeText={(v) => set(i, 'description', v)} accessibilityLabel={`Item ${i + 1} description`} />
            <Pressable onPress={() => onChange(items.filter((_, n) => n !== i))} className="px-2 justify-center" accessibilityLabel={`Remove item ${i + 1}`}><Text className="text-red-600 text-lg font-bold">×</Text></Pressable>
          </View>
          <View className="flex-row gap-2">
            <Input className="flex-1" placeholder="SKU" maxLength={80} value={row.sku || ''} onChangeText={(v) => set(i, 'sku', v)} />
            <Input className="flex-1" placeholder="Qty" keyboardType="number-pad" value={String(row.quantity ?? '')} onChangeText={(v) => set(i, 'quantity', v)} />
            <Input className="flex-1" placeholder="Unit price" keyboardType="decimal-pad" value={String(row.unitPrice ?? '')} onChangeText={(v) => set(i, 'unitPrice', v)} />
          </View>
        </View>
      ))}
      <View className="flex-row items-center justify-between">
        <Pressable onPress={() => onChange([...items, { ...BLANK }])}><Text className="text-xs font-bold underline text-[#D71920]">+ Add item</Text></Pressable>
        {items.length ? <Text className="text-xs text-gray-500">Items total: {money(total)}</Text> : null}
      </View>
    </View>
  );
}

export function PoLineUsage({ rows }) {
  if (!rows?.length) return null;
  const H = ['Item', 'Price', 'On PO', 'Ordered', 'Delivered', 'Left'];
  return (
    <View>
      <Text className="text-sm font-bold mb-1 text-gray-900">PO lines</Text>
      <ScrollView horizontal>
        <View>
          <View className="flex-row">{H.map((h, i) => <Text key={h} style={{ width: i ? 70 : 160 }} className="text-xs text-gray-500 py-1">{h}</Text>)}</View>
          {rows.map((r, n) => (
            <View key={n} className="flex-row border-t border-gray-100">
              <Text style={{ width: 160 }} className="text-xs py-1 text-gray-800">{r.description}{r.sku ? ` (${r.sku})` : ''}</Text>
              <Text style={{ width: 70 }} className="text-xs py-1 text-gray-800">{money(r.unitPrice)}</Text>
              <Text style={{ width: 70 }} className="text-xs py-1 text-gray-800">{r.quantity}</Text>
              <Text style={{ width: 70 }} className={`text-xs py-1 ${r.ordered > r.quantity ? 'text-red-700 font-bold' : 'text-gray-800'}`}>{r.ordered}</Text>
              <Text style={{ width: 70 }} className="text-xs py-1 text-gray-800">{r.delivered}</Text>
              <Text style={{ width: 70 }} className="text-xs py-1 text-gray-800">{r.remaining}</Text>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

export function PoRequiredSetting({ load, save }) {
  const [required, setRequired] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    load().then((res) => { if (active) setRequired(!!res?.data?.poRequired); }).catch(() => {});
    return () => { active = false; };
  }, [load]);
  if (required === null) return null;
  const toggle = async () => {
    if (saving) return;
    try {
      setSaving(true);
      await save({ poRequired: !required });
      setRequired(!required);
      toast.success(!required ? 'A PO is now required for every purchase.' : 'A PO is now optional.');
    } catch { /* the API client shows the reason */ } finally { setSaving(false); }
  };
  return (
    <Pressable onPress={toggle} className="flex-row items-start gap-3 bg-white border border-gray-200 rounded-xl p-4">
      <View className="mt-0.5"><Checkbox checked={required} onChange={toggle} color="#D71920" /></View>
      <View className="flex-1">
        <Text className="text-sm font-semibold text-gray-800">Require a PO for every purchase</Text>
        <Text className="text-xs text-gray-500">When on, cart, chat offer, Source Now and RFQ purchases by your company cannot be placed without an eligible PO.</Text>
      </View>
    </Pressable>
  );
}
