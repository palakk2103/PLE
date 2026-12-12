import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronDown, ChevronRight, Check } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { BottomSheet } from '../../kit/BottomSheet';
import { useCategoryStore } from '../../shared/store/categoryStore';

/**
 * Port of Admin/components/CategorySelector for the vendor product form: a
 * category → subcategory picker in a sheet, or a custom category request
 * (name + optional parent) for the admin to approve. `onPatch(fields)` sets
 * categoryId / subcategoryId / isCustomCategory / customCategoryName /
 * customParentCategoryId together, as the web's chain of change events does.
 */
export function CategoryPicker({ value, subcategoryId, isCustomCategory, customCategoryName, customParentCategoryId, isRefurbished, onPatch }) {
  const { categories, getCategoryById, getCategoriesByParent, getRootCategories } = useCategoryStore();
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(null);
  const customActive = isCustomCategory || value === '__custom__';

  const usable = (c) => c.isActive !== false && c.status !== 'rejected' && (isRefurbished ? c.isRefurbishedCategory === true : !c.isRefurbishedCategory);
  const roots = useMemo(() => getRootCategories().filter(usable), [categories, isRefurbished]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = value && value !== '__custom__' ? getCategoryById(value) : null;
  const sub = subcategoryId ? getCategoryById(subcategoryId) : null;
  const parent = sub ? getCategoryById(sub.parentId) : selected;
  const display = sub && parent ? `${parent.name} (${sub.name})` : selected ? selected.name : 'Select Category';

  const pick = (categoryId, subId = '') => {
    onPatch({ isCustomCategory: false, customCategoryName: '', customParentCategoryId: '', categoryId, subcategoryId: subId });
    setOpen(false);
  };

  return (
    <View>
      <View className="flex-row items-center justify-between mb-1.5">
        <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">Category <Text className="text-red-500">*</Text></Text>
        {!customActive ? (
          <Pressable onPress={() => onPatch({ isCustomCategory: true, categoryId: '__custom__', subcategoryId: '' })} hitSlop={6}>
            <Text className="text-[11px] font-bold text-[#AE020B]">+ Category not listed?</Text>
          </Pressable>
        ) : null}
      </View>

      {!customActive ? (
        <Pressable onPress={() => setOpen(true)} className="flex-row items-center justify-between rounded-xl border-2 border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-3.5 py-3">
          <Text className={`text-sm flex-1 ${value ? 'text-gray-900 dark:text-white' : 'text-gray-400'}`} numberOfLines={1}>{display}</Text>
          <ChevronDown size={16} color="#6B7280" />
        </Pressable>
      ) : (
        <View className="p-3 rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/20 gap-2.5">
          <View className="flex-row items-center justify-between">
            <View className="flex-row items-center gap-1.5">
              <Text className="text-xs font-bold text-amber-900 dark:text-amber-200">Custom Category Request</Text>
              <View className="px-1.5 py-0.5 rounded bg-amber-200"><Text className="text-[9px] font-bold text-amber-900">Admin Approval Required</Text></View>
            </View>
            <Pressable onPress={() => onPatch({ isCustomCategory: false, customCategoryName: '', customParentCategoryId: '', categoryId: '', subcategoryId: '' })} hitSlop={6}>
              <Text className="text-[11px] font-bold text-gray-600">Cancel</Text>
            </Pressable>
          </View>
          <View>
            <Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">Category Type / Parent (Optional)</Text>
            <Select
              value={customParentCategoryId || ''}
              onChange={(v) => onPatch({ customParentCategoryId: v })}
              title="Parent category"
              options={[{ value: '', label: 'Top-Level Main Category (New Category)' }, ...roots.map((c) => ({ value: String(c.id ?? c._id), label: `Subcategory under: ${c.name}` }))]}
            />
          </View>
          <View>
            <Text className="text-[11px] font-semibold text-gray-700 dark:text-gray-300 mb-1">Custom Category Name *</Text>
            <TextField value={customCategoryName || ''} onChangeText={(v) => onPatch({ customCategoryName: v })} placeholder="e.g. Smart Wearables, Organic Honey, Solar Gadgets" />
          </View>
          <Text className="text-[11px] text-amber-800 dark:text-amber-300">Once approved by Admin, this category will become live for your product and available for all vendors.</Text>
        </View>
      )}

      <BottomSheet open={open} onClose={() => setOpen(false)} title="Select Category">
        <View className="pb-2">
          {roots.map((c) => {
            const id = String(c.id ?? c._id);
            const subs = getCategoriesByParent(id).filter(usable);
            const isOpen = expanded === id;
            return (
              <View key={id} className="border-b border-gray-100 dark:border-zinc-800">
                <View className="flex-row items-center">
                  <Pressable onPress={() => pick(id)} className="flex-1 py-3.5 flex-row items-center gap-2">
                    <Text className={`text-sm ${String(value) === id && !subcategoryId ? 'font-bold text-[#AE020B]' : 'text-gray-800 dark:text-gray-100'}`}>{c.name}</Text>
                    {String(value) === id && !subcategoryId ? <Check size={14} color="#AE020B" /> : null}
                  </Pressable>
                  {subs.length ? (
                    <Pressable onPress={() => setExpanded(isOpen ? null : id)} hitSlop={8} className="px-2 py-3 flex-row items-center gap-1">
                      <Text className="text-[11px] text-gray-500">{subs.length}</Text>
                      {isOpen ? <ChevronDown size={16} color="#6B7280" /> : <ChevronRight size={16} color="#6B7280" />}
                    </Pressable>
                  ) : null}
                </View>
                {isOpen ? subs.map((s) => {
                  const sid = String(s.id ?? s._id);
                  const on = String(subcategoryId) === sid;
                  return (
                    <Pressable key={sid} onPress={() => pick(id, sid)} className="py-3 pl-5 flex-row items-center gap-2">
                      <Text className={`text-[13px] ${on ? 'font-bold text-[#AE020B]' : 'text-gray-600 dark:text-gray-300'}`}>{s.name}</Text>
                      {on ? <Check size={13} color="#AE020B" /> : null}
                    </Pressable>
                  );
                }) : null}
              </View>
            );
          })}
          {!roots.length ? <Text className="text-center text-xs text-gray-500 py-6">No categories available</Text> : null}
        </View>
      </BottomSheet>
    </View>
  );
}

export default CategoryPicker;
