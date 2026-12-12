import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Switch, View } from 'react-native';
import Share from 'react-native-share';
import { ArrowLeft, CheckCircle, Star, X, MapPin, Share2 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { useCompareStore, MIN_COMPARE, MAX_COMPARE } from '../../shared/store/compareStore';
import { WEB_ORIGIN } from '../../config';

const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const STOCK = { in_stock: 'In stock', low_stock: 'Low stock', out_of_stock: 'Out of stock' };
const CONDITION = { brand_new: 'Brand new', refurbished: 'Refurbished', renewed: 'Renewed', open_box: 'Open box' };
const yesNo = (v) => (v ? 'Yes' : 'No');
const list = (a) => (a && a.length ? a.join(', ') : null);
const since = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) : null);
const COL = 150;
const LABEL = 112;

const baseRows = (products) => {
  const minPrice = Math.min(...products.map((p) => p.price));
  const maxRating = Math.max(...products.map((p) => p.rating));
  return [
    { key: 'price', label: 'Price', cells: products.map((p) => ({ text: inr(p.price), sub: p.originalPrice ? `${inr(p.originalPrice)} · ${p.discountPercent}% off` : null, best: products.length > 1 && p.price === minPrice, bestLabel: 'Lowest price' })) },
    { key: 'rating', label: 'Rating', cells: products.map((p) => ({ text: p.rating > 0 ? `${p.rating.toFixed(1)} ★` : 'No ratings', sub: p.reviewCount ? `${p.reviewCount} reviews` : null, best: maxRating > 0 && p.rating === maxRating && products.length > 1, bestLabel: 'Top rated' })) },
    { key: 'availability', label: 'Availability', cells: products.map((p) => ({ text: STOCK[p.stock] || p.stock, tone: p.stock === 'out_of_stock' ? 'bad' : p.stock === 'low_stock' ? 'warn' : 'good' })) },
    { key: 'brand', label: 'Brand', cells: products.map((p) => ({ text: p.brand || null })) },
    { key: 'category', label: 'Category', cells: products.map((p) => ({ text: p.category || null })) },
    { key: 'condition', label: 'Condition', cells: products.map((p) => ({ text: CONDITION[p.condition] || p.condition })) },
    { key: 'warranty', label: 'Warranty', cells: products.map((p) => ({ text: p.warranty || null })) },
    { key: 'colors', label: 'Colours', cells: products.map((p) => ({ text: list(p.variants?.colors) })) },
    { key: 'sizes', label: 'Sizes', cells: products.map((p) => ({ text: list(p.variants?.sizes) })) },
    { key: 'materials', label: 'Materials', cells: products.map((p) => ({ text: list(p.variants?.materials) })) },
    { key: 'moq', label: 'Minimum order', cells: products.map((p) => ({ text: `${p.minimumOrderQuantity} ${p.unit}` })) },
    { key: 'returns', label: 'Returnable', cells: products.map((p) => ({ text: yesNo(p.returnable) })) },
    { key: 'cod', label: 'Cash on delivery', cells: products.map((p) => ({ text: yesNo(p.codAllowed) })) },
  ];
};
const sellerRows = (products) => [
  { key: 's-name', label: 'Sold by', cells: products.map((p) => ({ seller: p.seller })) },
  { key: 's-rating', label: 'Seller rating', cells: products.map((p) => ({ text: p.seller.rating > 0 ? `${p.seller.rating.toFixed(1)} ★` : null, sub: p.seller.reviewCount ? `${p.seller.reviewCount} reviews` : null })) },
  { key: 's-loc', label: 'Location', cells: products.map((p) => ({ text: p.seller.location || null })) },
  { key: 's-since', label: 'Selling since', cells: products.map((p) => ({ text: since(p.seller.memberSince) })) },
  { key: 's-verified', label: 'Verified', cells: products.map((p) => ({ text: p.seller.isVerified ? (p.seller.gstVerified ? 'Verified · GST verified' : 'Verified') : 'Not verified', tone: p.seller.isVerified ? 'good' : 'warn' })) },
];
const differs = (cells) => new Set(cells.map((c) => (c.seller ? c.seller.id : (c.text ?? '—').toString().toLowerCase()))).size > 1;
const TONE = { good: 'text-green-700', warn: 'text-amber-700', bad: 'text-red-600' };
const isEmpty = (c) => !c.seller && (c.text === null || c.text === undefined || c.text === '');

function Cell({ cell, highlight, onSeller }) {
  if (cell.seller) {
    const s = cell.seller;
    return (
      <Pressable disabled={!s.id} onPress={() => onSeller(s.id)} className="flex-row items-center gap-2">
        <View className="w-9 h-9 rounded-full bg-gray-100 overflow-hidden items-center justify-center">
          {s.logo ? <Img src={s.logo} className="w-full h-full" /> : <Text className="text-sm text-gray-500">{(s.name || '?').charAt(0)}</Text>}
        </View>
        <View className="flex-1">
          <View className="flex-row items-center gap-1"><Text className="font-semibold text-gray-800 text-sm flex-shrink">{s.name}</Text>{s.isVerified ? <CheckCircle size={12} color="#3B82F6" /> : null}</View>
          {s.tagline ? <Text className="text-xs text-gray-500">{s.tagline}</Text> : null}
        </View>
      </Pressable>
    );
  }
  if (isEmpty(cell)) return <Text className="text-gray-300">—</Text>;
  return (
    <View className={highlight ? 'bg-amber-50 dark:bg-amber-500/20 -mx-1 px-1 rounded' : ''}>
      <Text className={`text-sm ${cell.tone ? TONE[cell.tone] : 'text-gray-800 dark:text-white'}`}>{cell.text}</Text>
      {cell.sub ? <Text className="text-xs text-gray-500">{cell.sub}</Text> : null}
      {cell.best ? <View className="self-start mt-0.5 bg-green-50 border border-green-200 rounded px-1.5 py-0.5"><Text className="text-[10px] font-bold text-green-700">{cell.bestLabel}</Text></View> : null}
    </View>
  );
}

/** Port of UserApp/pages/Compare.jsx: the comparison table scrolls sideways under a fixed label column. */
export function Compare() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const items = useCompareStore((s) => s.items);
  const remove = useCompareStore((s) => s.remove);
  const clear = useCompareStore((s) => s.clear);
  const urlIds = (params.get('ids') || '').split(',').map((x) => x.trim()).filter(Boolean);
  const ids = urlIds.length ? urlIds : items.map((i) => i.id);
  const key = ids.join(',');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [onlyDiff, setOnlyDiff] = useState(false);

  useEffect(() => {
    let alive = true;
    if (ids.length < MIN_COMPARE) { setData(null); setLoading(false); setError(''); return undefined; }
    setLoading(true); setError('');
    api.get('/products/compare', { params: { ids: key } })
      .then((res) => {
        if (!alive) return;
        const d = res?.data ?? res;
        setData(d);
        (d.unavailable || []).forEach((id) => remove(id));
        if ((d.unavailable || []).length) toast.error(`${d.unavailable.length} product${d.unavailable.length > 1 ? 's are' : ' is'} no longer available and was removed.`);
      })
      .catch((err) => { if (alive) { setData(null); setError(err?.response?.data?.message || 'Could not load the comparison.'); } })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const products = data?.products || [];
  const sections = useMemo(() => {
    if (products.length < 1) return [];
    // Across categories, a detail only one product has cannot be compared, so it is left out.
    const comparable = (r) => data.sameCategory || r.values.filter((v) => v !== null && v !== undefined && v !== '').length > 1;
    const specs = (data.specRows || []).filter(comparable).map((r) => ({ key: `spec-${r.label}`, label: r.label, cells: r.values.map((v) => ({ text: v })), diff: r.differs }));
    return [['Overview', baseRows(products)], ['Seller', sellerRows(products)], ['Specifications', specs]];
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const specCount = data?.specRows?.length || 0;

  const share = async () => {
    const url = `${WEB_ORIGIN}/compare?ids=${products.map((p) => p.id).join(',')}`;
    try { await Share.open({ message: url, failOnCancel: false }); } catch { toast.error('Could not share the link'); }
  };
  const dropProduct = (id) => {
    remove(id);
    if (urlIds.length) navigate(`/compare?ids=${urlIds.filter((x) => x !== id).join(',')}`, { replace: true });
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-3 py-3 flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full" accessibilityLabel="Back"><ArrowLeft size={20} color="#374151" /></Pressable>
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Compare products</Text>
        </View>
        {products.length > 0 ? (
          <View className="flex-row items-center gap-2">
            <Text className="text-xs text-gray-700">Differences only</Text>
            <Switch value={onlyDiff} onValueChange={setOnlyDiff} trackColor={{ true: '#7B0A0A', false: '#E5E7EB' }} thumbColor="#FFFFFF" />
            <Pressable onPress={share} className="p-2 rounded-lg border border-gray-200" accessibilityLabel="Share link"><Share2 size={15} color="#374151" /></Pressable>
          </View>
        ) : null}
      </View>

      {loading ? (
        <View className="items-center py-16"><Spinner size={30} color="#7B0A0A" /><Text className="text-gray-500 mt-3">Loading comparison…</Text></View>
      ) : error ? (
        <Text className="text-center text-red-600 py-16 px-6">{error}</Text>
      ) : ids.length < MIN_COMPARE || products.length < 1 ? (
        <View className="items-center py-16 px-6">
          <Text className="text-gray-700 font-semibold mb-1 text-center">Pick at least {MIN_COMPARE} products to compare</Text>
          <Text className="text-sm text-gray-500 mb-4 text-center">Tap the compare icon on any product (up to {MAX_COMPARE}).</Text>
          <Pressable onPress={() => navigate('/home')} className="px-5 py-2.5 rounded-xl bg-[#7B0A0A]"><Text className="text-white font-semibold">Browse products</Text></Pressable>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: 48 }}>
          {data && !data.sameCategory ? <Text className="mb-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">These products are in different categories, so only the details they have in common are compared.</Text> : null}
          {specCount === 0 ? <Text className="mb-3 text-xs text-gray-600 bg-gray-50 border border-gray-200 rounded-lg px-3 py-2">No detailed specifications have been added for these products yet, so only the general details are compared.</Text> : null}
          <View className="rounded-2xl border border-gray-200 bg-white dark:bg-zinc-900 overflow-hidden">
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                <View className="flex-row">
                  <View style={{ width: LABEL }} />
                  {products.map((p) => (
                    <View key={p.id} style={{ width: COL }} className="px-3 py-3">
                      <Pressable onPress={() => dropProduct(p.id)} className="absolute top-2 right-2 z-10 p-1 rounded-full bg-gray-100" accessibilityLabel={`Remove ${p.name}`}><X size={12} color="#6B7280" /></Pressable>
                      <Pressable onPress={() => navigate(`/product/${p.id}`)}>
                        <View className="w-full h-28 bg-gray-50 rounded-xl overflow-hidden items-center justify-center mb-2">
                          {p.image ? <Img src={p.image} className="w-full h-full" resizeMode="contain" /> : <Star size={28} color="#D1D5DB" />}
                        </View>
                        <Text className="text-sm font-semibold text-gray-800 dark:text-white" numberOfLines={2}>{p.name}</Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
                {sections.map(([title, rows]) => {
                  const visible = rows.filter((r) => !r.cells.every(isEmpty) && (!onlyDiff || (r.diff ?? differs(r.cells))));
                  if (!visible.length) return null;
                  return (
                    <View key={title}>
                      <View className="bg-gray-100 px-3 py-2"><Text className="text-xs font-bold uppercase tracking-wide text-gray-600">{title}</Text></View>
                      {visible.map((r) => {
                        const diff = r.diff ?? differs(r.cells);
                        return (
                          <View key={r.key} className="flex-row border-t border-gray-100">
                            <View style={{ width: LABEL }} className="px-3 py-3 bg-white dark:bg-zinc-900"><Text className="text-xs font-semibold text-gray-500">{r.label}</Text></View>
                            {r.cells.map((c, i) => (
                              <View key={products[i].id} style={{ width: COL }} className="px-3 py-3">
                                <Cell cell={c} highlight={diff && !c.seller && !onlyDiff} onSeller={(sid) => navigate(`/seller/${sid}`)} />
                              </View>
                            ))}
                          </View>
                        );
                      })}
                    </View>
                  );
                })}
              </View>
            </ScrollView>
          </View>
          <View className="mt-4 flex-row items-center justify-between gap-2">
            <View className="flex-row items-center gap-1 flex-1"><MapPin size={12} color="#6B7280" /><Text className="text-xs text-gray-500">Tap a seller name to see their store.</Text></View>
            <Pressable onPress={() => { clear(); navigate('/home'); }}><Text className="text-sm text-gray-500">Clear comparison</Text></Pressable>
          </View>
        </ScrollView>
      )}
    </Screen>
  );
}

export default Compare;
