import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Percent, RefreshCw, Info, CheckCircle, Save, Search, Pencil } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select, RadioChip } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { Chips, Thumb, Empty } from '../components/ui';
import api from '../../shared/utils/api';

const GST_RATES = [0, 5, 12, 18, 28];
const ok = (res) => res?.success || res?.data?.success;
const hasRate = (c) => c?.vendorCategoryGstRate !== null && c?.vendorCategoryGstRate !== undefined;

function RatePicker({ value, onChange }) {
  return (
    <View className="gap-2">
      <View className="flex-row flex-wrap gap-2">
        {GST_RATES.map((r) => (
          <Pressable key={r} onPress={() => onChange(r)} className={`px-3.5 py-2 rounded-xl border ${Number(value) === r && value !== '' ? 'bg-emerald-600 border-emerald-600' : 'border-gray-200 dark:border-white/20 bg-white dark:bg-transparent'}`}>
            <Text className={`text-sm font-bold ${Number(value) === r && value !== '' ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{r}%</Text>
          </Pressable>
        ))}
      </View>
      <TextField
        value={value === '' ? '' : String(value)}
        onChangeText={(v) => onChange(v === '' ? '' : Math.max(0, Math.min(100, Number(v) || 0)))}
        keyboardType="decimal-pad"
        placeholder="Or type a rate, e.g. 18 or 7.5"
      />
    </View>
  );
}

/** Port of Vendor/pages/GstSettings: store-wide, per-category and per-product GST rates. */
export function GstSettings() {
  const [tab, setTab] = useState('global');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState({ totalProducts: 0, customGstCount: 0, categoryGstCount: 0, categoryBreakdown: [], products: [] });
  const [globalRate, setGlobalRate] = useState(18);
  const [confirmGlobal, setConfirmGlobal] = useState(null); // true = apply rate, false = reset
  const [selectedCat, setSelectedCat] = useState(null);
  const [catRate, setCatRate] = useState(18);
  const [catMode, setCatMode] = useState('custom');
  const [catQuery, setCatQuery] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState('all');
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({ gstMode: 'category', gstRate: 18 });

  const pickCategory = (c) => {
    setSelectedCat(c);
    setCatMode(hasRate(c) ? 'custom' : 'category');
    setCatRate(hasRate(c) ? c.vendorCategoryGstRate : (c.categoryGstRate || 18));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await api.get('/vendor/gst-settings');
      const p = res?.data?.data || res?.data || res;
      if (p) {
        const cats = Array.isArray(p.categoryBreakdown) ? p.categoryBreakdown : [];
        setData({ totalProducts: p.totalProducts || 0, customGstCount: p.customGstCount || 0, categoryGstCount: p.categoryGstCount || 0, categoryBreakdown: cats, products: Array.isArray(p.products) ? p.products : [] });
        if (cats.length) {
          if (selectedCat) {
            const fresh = cats.find((c) => String(c.categoryId) === String(selectedCat.categoryId));
            if (fresh) setSelectedCat(fresh);
          } else pickCategory(cats[0]);
        }
      }
    } catch {
      toast.error('Failed to load GST settings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const post = async (fn, fallback) => {
    setSaving(true);
    try {
      const res = await fn();
      if (ok(res)) { toast.success(res?.message || res?.data?.message || fallback); load(); }
      return res;
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to update GST');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const cats = (data.categoryBreakdown || []).filter((c) => {
    if (!String(c.categoryName || '').toLowerCase().includes(catQuery.toLowerCase())) return false;
    if (catFilter === 'withProducts') return (c.totalProducts || 0) > 0;
    if (catFilter === 'withRules') return hasRate(c);
    return true;
  });
  const products = (data.products || []).filter((p) => String(p.name || '').toLowerCase().includes(query.toLowerCase()) && (mode === 'all' || p.gstMode === mode));

  return (
    <View className="gap-4">
      <View className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40 gap-2">
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center gap-1.5"><Percent size={13} color="#059669" /><Text className="text-[11px] font-bold text-emerald-700 uppercase">Tax Management & Compliance</Text></View>
          <Pressable onPress={load} disabled={loading} className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-emerald-200"><RefreshCw size={12} color="#059669" /><Text className="text-[11px] font-semibold text-emerald-700">Refresh</Text></Pressable>
        </View>
        <Text className="text-lg font-bold text-gray-900 dark:text-white">GST Settings Hub</Text>
        <Text className="text-xs text-gray-600 dark:text-gray-300">Manage GST rates across your entire catalog. Set global defaults, category-wise rules, or custom product overrides easily.</Text>
        <View className="flex-row gap-2 mt-1">
          {[['Active Products', data.totalProducts], ['Category Default', `${data.categoryGstCount} Items`], ['Custom Overrides', `${data.customGstCount} Items`]].map(([l, v]) => (
            <View key={l} className="flex-1 p-2 rounded-lg bg-white dark:bg-black/20"><Text className="text-[10px] text-gray-500">{l}</Text><Text className="text-sm font-bold text-gray-900 dark:text-white">{v}</Text></View>
          ))}
        </View>
      </View>

      <Chips options={[{ value: 'global', label: '1. Global GST' }, { value: 'category', label: '2. Category-Wise' }, { value: 'product', label: '3. Product Overrides' }]} value={tab} onChange={setTab} />

      {loading ? <Text className="text-center text-gray-500 py-8">Loading GST configuration...</Text> : null}

      {!loading && tab === 'global' ? (
        <View className="gap-3">
          <Text className="text-sm font-bold text-gray-900 dark:text-white">Set Store-Wide Global GST Rate</Text>
          <Text className="text-xs text-gray-500">Choose a default GST percentage to apply across all products in your store in one click.</Text>
          <RatePicker value={globalRate} onChange={setGlobalRate} />
          <View className="p-3 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2">
            <Info size={14} color="#2563EB" />
            <Text className="flex-1 text-xs text-blue-800">Active selected rate: <Text className="font-bold">{globalRate}% GST</Text>. The green button applies it to all <Text className="font-bold">{data.totalProducts} active products</Text> at once.</Text>
          </View>
          <Pressable onPress={() => setConfirmGlobal(true)} disabled={saving || globalRate === ''} className={`h-12 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-2 ${saving || globalRate === '' ? 'opacity-60' : ''}`}>
            {saving ? <Spinner size={15} /> : <CheckCircle size={16} color="#FFFFFF" />}<Text className="font-bold text-white text-sm">{saving ? 'Applying to All Products...' : `Apply ${globalRate}% GST to All Products (${data.totalProducts})`}</Text>
          </Pressable>
          <Pressable onPress={() => setConfirmGlobal(false)} disabled={saving} className="h-11 rounded-xl border border-gray-300 dark:border-white/20 flex-row items-center justify-center gap-2">
            <RefreshCw size={14} color="#374151" /><Text className="font-semibold text-gray-700 dark:text-gray-200 text-sm">Reset All Products to Category Default GST</Text>
          </Pressable>
        </View>
      ) : null}

      {!loading && tab === 'category' ? (
        <View className="gap-3">
          <Text className="text-sm font-bold text-gray-900 dark:text-white">All Categories ({data.categoryBreakdown.length}) · {data.categoryBreakdown.filter(hasRate).length} custom configured</Text>
          <TextField icon={Search} value={catQuery} onChangeText={setCatQuery} placeholder="Search any category (e.g. Women, Electronics)..." />
          <Chips
            options={[
              { value: 'all', label: `All (${data.categoryBreakdown.length})` },
              { value: 'withProducts', label: `In My Store (${data.categoryBreakdown.filter((c) => (c.totalProducts || 0) > 0).length})` },
              { value: 'withRules', label: `My Rates (${data.categoryBreakdown.filter(hasRate).length})` },
            ]}
            value={catFilter}
            onChange={setCatFilter}
          />
          <Select
            value={selectedCat ? String(selectedCat.categoryId) : ''}
            onChange={(id) => { const c = data.categoryBreakdown.find((x) => String(x.categoryId) === String(id)); if (c) pickCategory(c); }}
            options={cats.map((c) => ({ value: String(c.categoryId), label: `${c.categoryName} · ${hasRate(c) ? `My Store: ${c.vendorCategoryGstRate}%` : `System: ${c.categoryGstRate}%`} · ${c.totalProducts || 0} products` }))}
            title="Category"
            placeholder={cats.length ? 'Select a category' : 'No categories match'}
          />
          {selectedCat ? (
            <View className="p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-3">
              <View>
                <Text className="text-[11px] font-bold text-emerald-700 uppercase">Configure Store Rate for Category</Text>
                <Text className="text-base font-bold text-gray-900 dark:text-white">{selectedCat.categoryName}</Text>
                <Text className="text-xs text-gray-500">Platform Default: <Text className="font-bold">{selectedCat.categoryGstRate}%</Text> · {hasRate(selectedCat) ? `Your Saved Rate: ${selectedCat.vendorCategoryGstRate}%` : 'No store override saved yet'} · Active Products: <Text className="font-bold">{selectedCat.totalProducts || 0}</Text> · Effective: <Text className="font-bold">{selectedCat.effectiveGstRate ?? selectedCat.categoryGstRate}%</Text></Text>
              </View>
              <View className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                <Text className="text-xs text-blue-800">
                  {selectedCat.totalProducts > 0
                    ? `${selectedCat.totalProducts} active products in store: saving this rate will update all existing products in ${selectedCat.categoryName}, and apply automatically to future products in this category.`
                    : `Pre-configure for future products: you have 0 products in ${selectedCat.categoryName}. Saving a rate here applies it automatically to new products in this category.`}
                </Text>
              </View>
              <View className="gap-2">
                <RadioChip label="Set My Store's Category Rate" checked={catMode === 'custom'} onPress={() => setCatMode('custom')} />
                <RadioChip label={`Use Platform Category Default (${selectedCat.categoryGstRate}%)`} checked={catMode === 'category'} onPress={() => setCatMode('category')} />
              </View>
              {catMode === 'custom' ? <RatePicker value={catRate} onChange={setCatRate} /> : null}
              <Pressable
                onPress={() => post(() => api.post('/vendor/gst-settings/category', { categoryId: selectedCat.categoryId, gstRate: catRate, gstMode: catMode }), 'Category GST updated successfully')}
                disabled={saving}
                className={`min-h-12 py-2.5 px-3 rounded-xl bg-emerald-600 flex-row items-center justify-center gap-2 ${saving ? 'opacity-60' : ''}`}
              >
                {saving ? <Spinner size={15} /> : <Save size={15} color="#FFFFFF" />}
                <Text className="font-bold text-white text-sm text-center flex-shrink">
                  {saving ? 'Saving...' : catMode === 'custom'
                    ? `Save ${catRate}% for ${selectedCat.categoryName}${selectedCat.totalProducts > 0 ? ` (${selectedCat.totalProducts} Products)` : ''}`
                    : `Reset ${selectedCat.categoryName} to Platform Default (${selectedCat.categoryGstRate}%)`}
                </Text>
              </Pressable>
            </View>
          ) : <Text className="text-xs text-gray-500">Select a category to configure.</Text>}
        </View>
      ) : null}

      {!loading && tab === 'product' ? (
        <View className="gap-3">
          <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search product name..." />
          <Select value={mode} onChange={setMode} options={[{ value: 'all', label: 'All Products' }, { value: 'custom', label: 'Custom GST Only' }, { value: 'category', label: 'Category Default GST Only' }]} title="Filter" />
          {products.length ? products.map((p) => {
            const editing = editingId === p._id;
            return (
              <View key={p._id} className="p-3 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 gap-2">
                <View className="flex-row items-center gap-3">
                  <Thumb src={p.image} size={40} />
                  <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{p.name}</Text><Text className="text-[11px] text-gray-500">{p.categoryName} · ₹{p.price}</Text></View>
                  {!editing ? (
                    <View className="items-end">
                      <Text className={`text-[10px] font-bold ${p.gstMode === 'custom' ? 'text-purple-700' : 'text-gray-500'}`}>{p.gstMode === 'custom' ? 'Custom Override' : 'Category Default'}</Text>
                      <Text className="text-sm font-bold text-emerald-700">{p.gstMode === 'custom' ? `${p.gstRate}%` : `Uses ${p.categoryDefaultRate}%`}</Text>
                    </View>
                  ) : null}
                </View>
                {editing ? (
                  <View className="gap-2">
                    <Select value={editForm.gstMode} onChange={(v) => setEditForm((f) => ({ ...f, gstMode: v }))} options={[{ value: 'category', label: 'Category Default' }, { value: 'custom', label: 'Custom Override' }]} title="GST mode" />
                    {editForm.gstMode === 'custom' ? <TextField value={String(editForm.gstRate)} onChangeText={(v) => setEditForm((f) => ({ ...f, gstRate: v }))} keyboardType="decimal-pad" placeholder="GST %" /> : null}
                    <View className="flex-row gap-2">
                      <Pressable onPress={() => setEditingId(null)} className="flex-1 h-10 rounded-lg border border-gray-300 dark:border-white/20 items-center justify-center"><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Cancel</Text></Pressable>
                      <Pressable
                        onPress={async () => {
                          const rate = Number(editForm.gstRate);
                          if (editForm.gstMode === 'custom' && (Number.isNaN(rate) || rate < 0 || rate > 100)) return toast.error('Please enter a valid GST percentage (0 - 100%)');
                          const res = await post(() => api.patch('/vendor/gst-settings/product', { productId: p._id, gstMode: editForm.gstMode, gstRate: rate }), 'Product GST updated');
                          if (ok(res)) setEditingId(null);
                          return null;
                        }}
                        disabled={saving}
                        className="flex-1 h-10 rounded-lg bg-emerald-600 flex-row items-center justify-center gap-1"
                      >
                        <Save size={13} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Save GST</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <Pressable onPress={() => { setEditingId(p._id); setEditForm({ gstMode: p.gstMode || 'category', gstRate: p.gstRate }); }} className="self-end flex-row items-center gap-1 px-3 h-8 rounded-lg border border-gray-300 dark:border-white/20">
                    <Pencil size={11} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Edit GST</Text>
                  </Pressable>
                )}
              </View>
            );
          }) : <Empty title="No products found" />}
        </View>
      ) : null}

      <ConfirmSheet
        open={confirmGlobal !== null}
        title={confirmGlobal ? `Set ${globalRate}% GST on all products?` : 'Reset all products?'}
        message={confirmGlobal ? `Are you sure you want to set ${globalRate}% GST on ALL ${data.totalProducts || 0} products?` : 'Reset ALL products to use Category Default GST rates?'}
        confirmLabel={confirmGlobal ? 'Apply to All' : 'Reset All'}
        onConfirm={() => { const apply = confirmGlobal; setConfirmGlobal(null); post(() => api.post('/vendor/gst-settings/global', { gstRate: globalRate, applyToAll: apply }), 'Global GST updated successfully'); }}
        onCancel={() => setConfirmGlobal(null)}
      />
    </View>
  );
}

export default GstSettings;
