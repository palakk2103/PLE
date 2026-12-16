import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, Pencil, Trash2, IndianRupee, Lock, Download, SlidersHorizontal } from 'lucide-react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { ConfirmSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { NegotiationSheet } from './NegotiationSheet';
import { Pill, Thumb, Empty, money, shareCsv, humanize } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';
import { useCategoryStore } from '../../shared/store/categoryStore';

const STOCK = [{ value: 'all', label: 'All Status' }, { value: 'in_stock', label: 'In Stock' }, { value: 'low_stock', label: 'Low Stock' }, { value: 'out_of_stock', label: 'Out of Stock' }];
const CHANNELS = [{ value: 'all', label: 'All Channels' }, { value: 'B2C', label: 'B2C' }, { value: 'B2B', label: 'B2B' }, { value: 'BOTH', label: 'Both' }];
const CONDITIONS = [{ value: 'all', label: 'All Conditions' }, { value: 'brand_new', label: 'Brand New' }, { value: 'refurbished', label: 'Refurbished' }, { value: 'renewed', label: 'Renewed' }, { value: 'open_box', label: 'Open Box' }];

const channelOf = (p) => p.salesChannel || (p.b2bEnabled ? 'BOTH' : 'B2C');
const approvalTone = (s) => (s === 'approved' ? 'green' : s === 'pending' ? 'yellow' : s === 'rejected' ? 'red' : 'gray');
const stockTone = (s) => (s === 'in_stock' ? 'green' : s === 'low_stock' ? 'yellow' : 'red');

/** Port of Vendor/pages/products/ManageProducts. The data table becomes product cards. */
export function VendorManageProducts() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const { products, isLoading, fetchProducts, removeProduct } = useVendorProductStore();
  const { categories, initialize: initCategories } = useCategoryStore();
  const vendorId = vendor?.id || vendor?._id;
  const managed = vendor?.role === 'managed_vendor';

  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [category, setCategory] = useState('all');
  const [channel, setChannel] = useState('all');
  const [condition, setCondition] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [deleteId, setDeleteId] = useState(null);
  const [negotiate, setNegotiate] = useState(null);

  const load = () => fetchProducts({ fetchAll: true, limit: 200 });

  useEffect(() => {
    initCategories();
    if (vendorId) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vendorId]);

  const filtered = useMemo(() => {
    let list = products;
    if (query) list = list.filter((p) => String(p.name || '').toLowerCase().includes(query.toLowerCase()));
    if (status !== 'all') list = list.filter((p) => p.stock === status);
    if (category !== 'all') list = list.filter((p) => String(p.categoryId?._id ?? p.categoryId ?? '') === category);
    if (channel !== 'all') list = list.filter((p) => channelOf(p) === channel);
    if (condition !== 'all') list = list.filter((p) => (condition === 'brand_new' ? p.condition === 'brand_new' || !p.condition : p.condition === condition));
    return list;
  }, [products, query, status, category, channel, condition]);

  const categoryOptions = [{ value: 'all', label: 'All Categories' }, ...categories.filter((c) => c.isActive !== false).map((c) => ({ value: String(c._id ?? c.id), label: c.name }))];
  const activeFilters = [status, category, channel, condition].filter((v) => v !== 'all').length;

  const exportCsv = () => shareCsv(filtered, [
    { label: 'ID', accessor: (r) => String(r._id ?? r.id) },
    { label: 'Name', accessor: (r) => r.name },
    { label: 'Price', accessor: (r) => money(r.price) },
    { label: 'Stock', accessor: (r) => r.stockQuantity || 0 },
    { label: 'Status', accessor: (r) => r.stock || 'N/A' },
  ], 'vendor-products');

  const header = (
    <View className="gap-3 pb-3">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-900 dark:text-white">Manage Products</Text>
          <Text className="text-xs text-gray-500 dark:text-gray-400">View, edit, and manage your product catalog</Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        <Pressable onPress={() => navigate('/vendor/products/bulk-upload')} className="flex-1 h-10 rounded-xl border border-gray-300 dark:border-white/10 items-center justify-center"><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">+ Bulk Upload</Text></Pressable>
        <Pressable onPress={() => navigate('/vendor/products/add-product')} className="flex-1 h-10 rounded-xl bg-[#AE020B] items-center justify-center"><Text className="text-xs font-bold text-white">+ Add Product</Text></Pressable>
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search products..." /></View>
        <Pressable onPress={() => setFiltersOpen((v) => !v)} className={`w-12 rounded-xl border-2 items-center justify-center ${activeFilters ? 'border-[#AE020B]' : 'border-gray-200 dark:border-zinc-800'}`} accessibilityLabel="Filters">
          <SlidersHorizontal size={16} color={activeFilters ? '#AE020B' : '#374151'} />
        </Pressable>
        <Pressable onPress={exportCsv} className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center" accessibilityLabel="Export"><Download size={16} color="#374151" /></Pressable>
      </View>
      {filtersOpen ? (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <View className="flex-1"><Select value={status} onChange={setStatus} options={STOCK} title="Stock status" /></View>
            <View className="flex-1"><Select value={category} onChange={setCategory} options={categoryOptions} title="Category" /></View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Select value={channel} onChange={setChannel} options={CHANNELS} title="Sales channel" /></View>
            <View className="flex-1"><Select value={condition} onChange={setCondition} options={CONDITIONS} title="Condition" /></View>
          </View>
        </View>
      ) : null}
    </View>
  );

  const renderItem = ({ item: p }) => {
    const id = p._id ?? p.id;
    const approval = p.approvalStatus || (p.shopId ? 'pending' : 'approved');
    const editable = !managed || ['pending', 'rejected'].includes(p.approvalStatus || 'pending');
    const blocked = !!p.adminBlock?.isBlocked;
    const agreement = p.agreementId;
    const isManagedRow = managed || !!p.shopId;
    const priceShown = isManagedRow && agreement?.isLocked && agreement.finalAgreedPrice ? agreement.finalAgreedPrice : p.price;
    const adminOffer = agreement?.currentOffer?.offeredByRole === 'admin' && agreement?.currentOffer?.status === 'pending';
    return (
      <Pressable onPress={() => (editable ? navigate(`/vendor/products/${id}`) : null)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 border border-gray-200 dark:border-white/5 gap-2.5">
        <View className="flex-row gap-3">
          <Thumb src={p.image || p.images?.[0]} size={60} />
          <View className="flex-1 min-w-0 gap-0.5">
            <Text className="font-semibold text-sm text-gray-900 dark:text-white" numberOfLines={2}>{p.name}</Text>
            {p.customBrandName || p.brandId?.name ? (
              <Text className="text-[11px] text-gray-500">Brand: <Text className="font-semibold">{p.customBrandName || p.brandId?.name}</Text>{p.brandApprovalStatus === 'pending' ? '  · Brand Review' : ''}</Text>
            ) : null}
            <Text className="text-[11px] text-gray-400">#{String(id).slice(-6).toUpperCase()} · Stock {Number(p.stockQuantity || 0).toLocaleString()}</Text>
          </View>
          <View className="items-end gap-0.5">
            <Text className="font-bold text-sm text-gray-900 dark:text-white">{money(priceShown)}</Text>
            {isManagedRow ? (
              agreement?.isLocked ? <View className="flex-row items-center gap-0.5"><Lock size={10} color="#059669" /><Text className="text-[10px] text-emerald-600 font-semibold">Price Locked</Text></View>
                : adminOffer ? <Text className="text-[10px] text-blue-600 font-semibold">Admin Offer: {money(agreement.currentOffer.price)}</Text>
                  : agreement?.status === 'in_negotiation' ? <Text className="text-[10px] text-amber-600 font-semibold">In Negotiation</Text>
                    : <Text className="text-[10px] text-gray-400">Asked Price</Text>
            ) : null}
          </View>
        </View>
        <View className="flex-row flex-wrap gap-1.5">
          <Pill label={p.stock ? humanize(p.stock) : 'N/A'} tone={stockTone(p.stock)} />
          {blocked ? <Pill label="Blocked by Admin" tone="red" /> : <Pill label={approval} tone={approvalTone(approval)} />}
          <Pill label={channelOf(p)} tone={channelOf(p) === 'B2C' ? 'green' : channelOf(p) === 'B2B' ? 'yellow' : 'blue'} />
          {p.condition && p.condition !== 'brand_new' ? <Pill label={`${humanize(p.condition)}${p.refurbishedGrade ? ` (Grade ${p.refurbishedGrade})` : ''}`} tone="indigo" /> : null}
          {p.refurbishedApprovalStatus ? <Pill label={`Vetting: ${humanize(p.refurbishedApprovalStatus)}`} tone={approvalTone(p.refurbishedApprovalStatus)} /> : null}
        </View>
        {blocked ? (
          <View className="rounded-lg bg-red-50 border border-red-200 p-2 gap-0.5">
            <Text className="text-[11px] font-semibold text-red-700">Hidden from customers. Fix the issue and contact the Admin to get it unblocked.</Text>
            <Text className="text-[11px] text-red-600">Reason: {p.adminBlock.reason}</Text>
          </View>
        ) : approval === 'rejected' && p.rejectionReason ? <Text className="text-[11px] text-red-600">Reason: {p.rejectionReason}</Text> : null}
        <View className="flex-row gap-2 justify-end">
          {managed ? (
            <Pressable onPress={() => setNegotiate({ id, name: p.name })} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-orange-50 border border-orange-200">
              <IndianRupee size={13} color="#C07A3D" /><Text className="text-xs font-semibold text-[#C07A3D]">Terms</Text>
            </Pressable>
          ) : null}
          {editable ? (
            <Pressable onPress={() => navigate(`/vendor/products/${id}`)} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-blue-50 border border-blue-200">
              <Pencil size={13} color="#2563EB" /><Text className="text-xs font-semibold text-blue-600">Edit</Text>
            </Pressable>
          ) : <Text className="text-[11px] text-gray-400 self-center">Live products cannot be edited</Text>}
          {!managed && !blocked ? (
            <Pressable onPress={() => setDeleteId(id)} className="flex-row items-center gap-1 px-3 h-9 rounded-lg bg-red-50 border border-red-200">
              <Trash2 size={13} color="#DC2626" /><Text className="text-xs font-semibold text-red-600">Delete</Text>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
    );
  };

  return (
    <VendorShell title="Manage Products" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(p) => String(p._id ?? p.id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={isLoading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        renderItem={renderItem}
        ListEmptyComponent={isLoading ? <Text className="text-center text-gray-400 text-xs py-10">Loading products...</Text> : (
          <Empty title="No products found">
            <Pressable onPress={() => navigate('/vendor/products/add-product')} className="mt-3 px-4 py-2 rounded-lg bg-[#AE020B]"><Text className="text-xs font-bold text-white">Add Your First Product</Text></Pressable>
          </Empty>
        )}
      />
      <NegotiationSheet open={!!negotiate} onClose={() => setNegotiate(null)} productId={negotiate?.id} productName={negotiate?.name} onUpdated={load} />
      <ConfirmSheet
        open={!!deleteId}
        danger
        title="Delete Product?"
        message="Are you sure you want to delete this product? This action cannot be undone."
        confirmLabel="Delete"
        onConfirm={async () => { const id = deleteId; setDeleteId(null); await removeProduct(id); }}
        onCancel={() => setDeleteId(null)}
      />
    </VendorShell>
  );
}

export default VendorManageProducts;
