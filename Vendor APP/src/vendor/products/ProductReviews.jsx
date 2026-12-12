import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { Star, Search, MessageSquare, Download, SlidersHorizontal } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Img } from '../../kit/web';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';
import { getAllVendorReviews, updateVendorReviewStatus, addVendorReviewResponse } from '../../modules/Vendor/services/vendorService';

const RATINGS = [{ value: 'all', label: 'All Ratings' }, ...[5, 4, 3, 2, 1].map((r) => ({ value: String(r), label: `${r} Star${r > 1 ? 's' : ''}` }))];
const TYPES = [{ value: 'all', label: 'All Reviews' }, { value: 'B2C', label: 'B2C Reviews' }, { value: 'B2B', label: 'B2B Reviews' }];
const statusTone = (s) => (s === 'approved' ? 'green' : s === 'hidden' ? 'yellow' : 'gray');

function Stars({ rating, size = 13 }) {
  return (
    <View className="flex-row gap-0.5">
      {[1, 2, 3, 4, 5].map((s) => <Star key={s} size={size} color={s <= rating ? '#FACC15' : '#D1D5DB'} fill={s <= rating ? '#FACC15' : 'transparent'} />)}
    </View>
  );
}

function Photos({ images, size = 56 }) {
  if (!Array.isArray(images) || !images.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
      {images.map((src, i) => <Img key={`${src}-${i}`} src={typeof src === 'string' ? src : src?.url} style={{ width: size, height: size, borderRadius: 8 }} />)}
    </ScrollView>
  );
}

function BuyerBadge({ review }) {
  const b2b = review.reviewerType === 'B2B';
  return (
    <View className="flex-row items-center gap-1.5 flex-wrap">
      <Pill label={b2b ? 'B2B' : 'B2C'} tone={b2b ? 'blue' : 'green'} />
      {b2b && review.companyName ? <Text className="text-[11px] text-gray-600 dark:text-gray-300">🏢 {review.companyName}</Text> : null}
      {b2b && review.verificationStatus === 'Approved' ? <Text className="text-[11px] font-semibold text-emerald-600">✓ Verified</Text> : null}
    </View>
  );
}

/** Port of Vendor/pages/ProductReviews: filter, read, respond to and moderate reviews. */
export function VendorProductReviews() {
  const { vendor } = useVendorAuthStore();
  const { products, fetchProducts } = useVendorProductStore();
  const vendorId = vendor?.id || vendor?._id || vendor?.shopId;
  const [reviews, setReviews] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [rating, setRating] = useState('all');
  const [product, setProduct] = useState('all');
  const [type, setType] = useState('all');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [selected, setSelected] = useState(null);
  const [response, setResponse] = useState('');

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      await fetchProducts({ fetchAll: true, limit: 200 });
      const res = await getAllVendorReviews({ limit: 100, reviewerType: type === 'all' ? undefined : type });
      setReviews(res?.reviews ?? res?.data?.reviews ?? (Array.isArray(res) ? res : []));
    } catch {
      setReviews([]);
    } finally {
      setLoading(false);
    }
  }, [vendorId, type, fetchProducts]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let list = reviews;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((r) => r.productName?.toLowerCase().includes(q) || r.customerName?.toLowerCase().includes(q) || r.comment?.toLowerCase().includes(q));
    }
    if (rating !== 'all') list = list.filter((r) => r.rating === parseInt(rating, 10));
    if (product !== 'all') list = list.filter((r) => String(r.productId) === String(product));
    if (type !== 'all') list = list.filter((r) => r.reviewerType === type);
    return list;
  }, [reviews, query, rating, product, type]);

  const ratingStats = useMemo(() => {
    const s = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviews.forEach((r) => { if (r.rating) s[r.rating] = (s[r.rating] || 0) + 1; });
    return s;
  }, [reviews]);

  const replace = (updated) => {
    setReviews((prev) => prev.map((r) => (r.id === updated?.id ? updated : r)));
    setSelected((prev) => (prev && prev.id === updated?.id ? updated : prev));
  };

  const respond = async () => {
    const text = response.trim();
    if (!text || !selected) return;
    try {
      const res = await addVendorReviewResponse(selected.id, text);
      replace(res?.data ?? res);
      setSelected(null);
      setResponse('');
      toast.success('Response added successfully');
    } catch { /* api.js shows the error */ }
  };

  const moderate = async (id, action) => {
    try {
      const res = await updateVendorReviewStatus(id, action === 'hide' ? 'hidden' : 'approved');
      replace(res?.data ?? res);
      toast.success(action === 'hide' ? 'Review hidden' : 'Review approved');
    } catch { /* api.js shows the error */ }
  };

  const filtersActive = query || rating !== 'all' || product !== 'all' || type !== 'all';

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Product Reviews</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage customer reviews and ratings</Text>
      </View>
      <View className="flex-row gap-1.5">
        {[5, 4, 3, 2, 1].map((r) => (
          <View key={r} className="flex-1 rounded-xl p-2 bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5 items-center">
            <View className="flex-row items-center gap-0.5"><Text className="text-[11px] text-gray-600 dark:text-gray-300">{r}</Text><Star size={10} color="#FACC15" fill="#FACC15" /></View>
            <Text className="text-base font-bold text-gray-900 dark:text-white">{ratingStats[r] || 0}</Text>
          </View>
        ))}
      </View>
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search reviews..." /></View>
        <Pressable onPress={() => setFiltersOpen((v) => !v)} className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center" accessibilityLabel="Filters"><SlidersHorizontal size={16} color="#374151" /></Pressable>
        <Pressable
          onPress={() => shareCsv(filtered, [
            { label: 'Product', accessor: (r) => r.productName },
            { label: 'Customer', accessor: (r) => r.customerName },
            { label: 'Review Type', accessor: (r) => (r.reviewerType === 'B2B' ? 'Business Buyer Review' : 'Customer Review') },
            { label: 'Buyer Type', accessor: (r) => (r.reviewerType === 'B2B' ? 'B2B' : 'B2C') },
            { label: 'Company', accessor: (r) => r.companyName || '' },
            { label: 'Rating', accessor: (r) => r.rating },
            { label: 'Review Content', accessor: (r) => r.comment },
            { label: 'Status', accessor: (r) => r.status },
            { label: 'Date', accessor: (r) => new Date(r.createdAt).toLocaleDateString() },
          ], 'vendor-reviews')}
          className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
      {filtersOpen ? (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <View className="flex-1"><Select value={rating} onChange={setRating} options={RATINGS} title="Rating" /></View>
            <View className="flex-1"><Select value={type} onChange={setType} options={TYPES} title="Review type" /></View>
          </View>
          <Select value={product} onChange={setProduct} options={[{ value: 'all', label: 'All Products' }, ...(products || []).map((p) => ({ value: String(p._id ?? p.id), label: p.name }))]} title="Product" />
        </View>
      ) : null}
    </View>
  );

  return (
    <VendorShell title="Product Reviews" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(r, i) => String(r.id ?? r._id ?? i)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading reviews...</Text> : (
          <Empty
            title={reviews.length === 0 ? 'No Customer Reviews Yet' : 'No Matching Reviews'}
            body={reviews.length === 0
              ? 'Customer reviews and feedback for your delivered products will appear here. You can track ratings, respond to buyer feedback, and moderate reviews.'
              : 'No reviews match your current filter criteria. Try clearing search query or filter settings.'}
          >
            {filtersActive ? (
              <Pressable onPress={() => { setQuery(''); setRating('all'); setProduct('all'); setType('all'); }} className="mt-3 px-4 py-2 rounded-lg border border-gray-300">
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Reset Filters</Text>
              </Pressable>
            ) : null}
          </Empty>
        )}
        renderItem={({ item: r }) => (
          <Pressable onPress={() => setSelected(r)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
            <View className="flex-row items-start justify-between gap-2">
              <Text className="font-semibold text-sm text-gray-900 dark:text-white flex-1" numberOfLines={1}>{r.productName || 'Unknown Product'}</Text>
              <Pill label={r.status || 'pending'} tone={statusTone(r.status)} />
            </View>
            <View className="flex-row items-center gap-2">
              <Stars rating={r.rating} />
              <Text className="text-xs text-gray-500">{r.customerName} · {fmtDate(r.createdAt)}</Text>
            </View>
            <BuyerBadge review={r} />
            <Text className="text-xs text-gray-700 dark:text-gray-300" numberOfLines={3}>{r.comment || 'No comment'}</Text>
            <Photos images={r.images} size={44} />
            <View className="flex-row gap-2 justify-end">
              {r.status !== 'hidden' ? <Pressable onPress={() => moderate(r.id, 'hide')} className="px-3 h-8 rounded-lg bg-yellow-50 border border-yellow-200 justify-center"><Text className="text-xs font-semibold text-yellow-700">Hide</Text></Pressable> : null}
              {r.status !== 'approved' ? <Pressable onPress={() => moderate(r.id, 'approve')} className="px-3 h-8 rounded-lg bg-green-50 border border-green-200 justify-center"><Text className="text-xs font-semibold text-green-700">Approve</Text></Pressable> : null}
              <Pressable onPress={() => setSelected(r)} className="px-3 h-8 rounded-lg bg-blue-50 border border-blue-200 justify-center"><Text className="text-xs font-semibold text-blue-700">{r.vendorResponse ? 'View' : 'Respond'}</Text></Pressable>
            </View>
          </Pressable>
        )}
      />

      <BottomSheet open={!!selected} onClose={() => { setSelected(null); setResponse(''); }} title="Review Details">
        {selected ? (
          <View className="gap-3.5 pb-2">
            <View><Text className="text-[11px] font-bold text-gray-400 uppercase">Product</Text><Text className="text-sm font-semibold text-gray-900 dark:text-white">{selected.productName}</Text></View>
            <View className="gap-1">
              <Text className="text-[11px] font-bold text-gray-400 uppercase">Customer / Business</Text>
              <Text className="text-sm font-semibold text-gray-900 dark:text-white">{selected.customerName}</Text>
              {selected.customerEmail ? <Text className="text-xs text-gray-500">{selected.customerEmail}</Text> : null}
              <BuyerBadge review={selected} />
            </View>
            <View><Text className="text-[11px] font-bold text-gray-400 uppercase mb-1">Rating</Text><Stars rating={selected.rating} size={18} /></View>
            <View><Text className="text-[11px] font-bold text-gray-400 uppercase">Review</Text><Text className="text-sm text-gray-700 dark:text-gray-300">{selected.comment || 'No comment provided'}</Text></View>
            {selected.images?.length ? <View><Text className="text-[11px] font-bold text-gray-400 uppercase mb-1">Customer Photos</Text><Photos images={selected.images} size={72} /></View> : null}
            {selected.vendorResponse ? (
              <View className="p-3 rounded-xl bg-blue-50 dark:bg-blue-950/30"><Text className="text-[11px] font-bold text-blue-700 uppercase">Your Response</Text><Text className="text-sm text-blue-900 dark:text-blue-100 mt-1">{selected.vendorResponse}</Text></View>
            ) : (
              <View className="gap-2">
                <Text className="text-[11px] font-bold text-gray-400 uppercase">Respond to Review</Text>
                <TextField multiline value={response} onChangeText={setResponse} placeholder="Write your response..." />
                <Pressable onPress={respond} disabled={!response.trim()} className={`h-11 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${!response.trim() ? 'opacity-50' : ''}`}>
                  <MessageSquare size={15} color="#FFFFFF" /><Text className="font-bold text-white">Submit Response</Text>
                </Pressable>
              </View>
            )}
            <View className="flex-row gap-2">
              {selected.status !== 'approved' ? <Pressable onPress={() => moderate(selected.id, 'approve')} className="flex-1 h-11 rounded-xl bg-green-600 items-center justify-center"><Text className="font-bold text-white">Approve Review</Text></Pressable> : null}
              {selected.status !== 'hidden' ? <Pressable onPress={() => moderate(selected.id, 'hide')} className="flex-1 h-11 rounded-xl bg-yellow-500 items-center justify-center"><Text className="font-bold text-white">Hide Review</Text></Pressable> : null}
            </View>
          </View>
        ) : null}
      </BottomSheet>
    </VendorShell>
  );
}

export default VendorProductReviews;
