import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, Trash2 } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { DateInput } from '../../kit/DateInput';
import api from '../../shared/utils/api';
import { SPEC_GROUP_META, normalizeSpecifications } from '../../shared/utils/productSpecs';

/**
 * Port of shared/components/Product/ProductSpecificationsForm: step 2 of the
 * product form, the category's specification template (/spec-template) plus
 * custom rows per group and "What's in the box".
 */
export function SpecificationsForm({ categoryId, value, onChange, onTemplateLoaded, errors = {} }) {
  const [fields, setFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const specs = useMemo(() => normalizeSpecifications(value), [value]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api.get('/spec-template', { params: categoryId ? { categoryId } : {} })
      .then((res) => {
        if (cancelled) return;
        const list = res?.data?.fields || res?.data?.data?.fields || [];
        setFields(list);
        onTemplateLoaded?.(list);
      })
      .catch(() => {
        if (cancelled) return;
        setFields([]);
        onTemplateLoaded?.([]);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categoryId]);

  const fieldKeys = useMemo(() => new Set(fields.map((f) => f.key)), [fields]);
  const setGroup = (group, rows) => onChange({ ...specs, [group]: rows });

  const setFieldValue = (field, patch) => {
    const rows = specs[field.group] || [];
    const idx = rows.findIndex((r) => r.key === field.key);
    const prev = idx >= 0 ? rows[idx] : { key: field.key, label: field.label, type: field.type, unit: field.unit };
    const next = { ...prev, ...patch };
    const empty = next.value === undefined || next.value === '' || next.value === null || (Array.isArray(next.value) && !next.value.length);
    let updated;
    if (empty) updated = rows.filter((r) => r.key !== field.key);
    else if (idx >= 0) updated = rows.map((r, i) => (i === idx ? next : r));
    else updated = [...rows, next];
    setGroup(field.group, updated);
  };

  const renderInput = (field, entry) => {
    const val = entry?.value;
    const unitPicker = field.units?.length > 1 ? (
      <View style={{ width: 100 }}>
        <Select value={entry?.unit || field.unit || ''} onChange={(u) => setFieldValue(field, { unit: u })} options={field.units} title={`${field.label} unit`} />
      </View>
    ) : null;
    switch (field.type) {
      case 'textarea':
        return <TextField multiline value={val ?? ''} onChangeText={(v) => setFieldValue(field, { value: v })} placeholder={field.placeholder} />;
      case 'select':
        return <Select value={val ?? ''} onChange={(v) => setFieldValue(field, { value: v })} options={[{ value: '', label: 'Select…' }, ...(field.options || [])]} title={field.label} />;
      case 'multiselect': {
        const selected = Array.isArray(val) ? val : [];
        return (
          <View className="flex-row flex-wrap gap-2">
            {(field.options || []).map((o) => {
              const on = selected.includes(o);
              return (
                <Pressable key={o} onPress={() => setFieldValue(field, { value: on ? selected.filter((x) => x !== o) : [...selected, o] })} className={`px-3 py-1.5 rounded-full border ${on ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-300 dark:border-zinc-700'}`}>
                  <Text className={`text-xs ${on ? 'text-white font-semibold' : 'text-gray-700 dark:text-gray-200'}`}>{o}</Text>
                </Pressable>
              );
            })}
          </View>
        );
      }
      case 'boolean':
        return (
          <Select
            value={val === undefined ? '' : val ? 'true' : 'false'}
            onChange={(v) => setFieldValue(field, { value: v === '' ? '' : v === 'true' })}
            options={[{ value: '', label: 'Select…' }, { value: 'true', label: 'Yes' }, { value: 'false', label: 'No' }]}
            title={field.label}
          />
        );
      case 'date':
        return <DateInput value={val ?? ''} onChange={(v) => setFieldValue(field, { value: v })} clearable />;
      case 'number':
        return (
          <View className="flex-row gap-2 items-center">
            <View className="flex-1"><TextField value={val === undefined || val === null ? '' : String(val)} onChangeText={(v) => setFieldValue(field, { value: v })} keyboardType="decimal-pad" placeholder={field.placeholder} /></View>
            {unitPicker || (field.unit ? <Text className="text-xs text-gray-500">{field.unit}</Text> : null)}
          </View>
        );
      default:
        return (
          <View className="flex-row gap-2 items-center">
            <View className="flex-1"><TextField value={val ?? ''} onChangeText={(v) => setFieldValue(field, { value: v })} placeholder={field.placeholder} /></View>
            {unitPicker}
          </View>
        );
    }
  };

  const customRows = (group) => (specs[group] || []).map((r, i) => ({ r, i })).filter(({ r }) => !fieldKeys.has(r.key));
  const box = specs.whatsInBox;
  const setBox = (list) => onChange({ ...specs, whatsInBox: list });

  return (
    <View className="gap-5">
      {loading ? <Text className="text-xs text-gray-500">Loading specification fields…</Text> : null}
      {SPEC_GROUP_META.map((group) => {
        const groupFields = fields.filter((f) => f.group === group.id);
        const custom = customRows(group.id);
        return (
          <View key={group.id} className="gap-3">
            <View>
              <Text className="text-[15px] font-bold text-gray-900 dark:text-white">{group.title}</Text>
              {group.hint ? <Text className="text-xs text-gray-500">{group.hint}</Text> : null}
            </View>
            {groupFields.map((field) => {
              const entry = (specs[group.id] || []).find((r) => r.key === field.key);
              return (
                <View key={field.key}>
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{field.label}{field.required ? <Text className="text-red-500"> *</Text> : null}</Text>
                  {renderInput(field, entry)}
                  {errors[field.key] ? <Text className="text-[11px] text-red-600 mt-1">{errors[field.key]}</Text> : null}
                </View>
              );
            })}
            {custom.map(({ r, i }) => (
              <View key={r.key} className="flex-row gap-2 items-center">
                <View className="flex-1"><TextField value={r.label || ''} onChangeText={(v) => setGroup(group.id, (specs[group.id] || []).map((x, j) => (j === i ? { ...x, label: v } : x)))} placeholder="Specification name" /></View>
                <View className="flex-1"><TextField value={Array.isArray(r.value) ? r.value.join(', ') : r.value ?? ''} onChangeText={(v) => setGroup(group.id, (specs[group.id] || []).map((x, j) => (j === i ? { ...x, value: v } : x)))} placeholder="Value" /></View>
                <Pressable onPress={() => setGroup(group.id, (specs[group.id] || []).filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove specification"><Trash2 size={16} color="#DC2626" /></Pressable>
              </View>
            ))}
            <Pressable onPress={() => setGroup(group.id, [...(specs[group.id] || []), { key: `custom_${Date.now().toString(36)}`, label: '', type: 'text', value: '' }])} className="flex-row items-center gap-1.5 self-start">
              <Plus size={14} color="#AE020B" /><Text className="text-xs font-semibold text-[#AE020B]">Add custom specification</Text>
            </Pressable>
          </View>
        );
      })}
      <View className="gap-3">
        <View>
          <Text className="text-[15px] font-bold text-gray-900 dark:text-white">What's in the Box?</Text>
          <Text className="text-xs text-gray-500">Box contents, included accessories and components.</Text>
        </View>
        {box.map((item, i) => (
          <View key={i} className="flex-row gap-2 items-center">
            <View className="flex-1"><TextField value={item} onChangeText={(v) => setBox(box.map((x, j) => (j === i ? v : x)))} placeholder="e.g. Power Cable" /></View>
            <Pressable onPress={() => setBox(box.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove item"><Trash2 size={16} color="#DC2626" /></Pressable>
          </View>
        ))}
        <Pressable onPress={() => setBox([...box, ''])} className="flex-row items-center gap-1.5 self-start">
          <Plus size={14} color="#AE020B" /><Text className="text-xs font-semibold text-[#AE020B]">Add item</Text>
        </Pressable>
      </View>
    </View>
  );
}

export default SpecificationsForm;
