import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, Image, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { launchImageLibrary } from 'react-native-image-picker';
import { useForm } from 'react-hook-form';
import {
  Check, X, Star, Upload, ChevronDown, Box, Minus, Plus, AlertTriangle, CheckCircle, Package, Info, Bell, Mail,
  Percent, Truck, Briefcase, Shield, FileText, Send, Paperclip,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { imageUri } from '../../kit/web';
import { FormInput, TextField, Select, pickDocument } from '../../kit/form';
import { formatPrice, unitLabel } from '../../shared/utils/helpers';
import { getVariantSignature } from '../../shared/utils/variant';
import { SPEC_GROUP_META, normalizeSpecifications, formatSpecValue } from '../../shared/utils/productSpecs';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { useAuthStore } from '../../shared/store/authStore';

/* ── ImageGallery (shared/components/Product/ImageGallery) ─────────────── */

export function ImageGallery({ images = [], productName = 'Product' }) {
  const { width } = useWindowDimensions();
  const w = width - 32;
  const [index, setIndex] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const list = (Array.isArray(images) ? images : [images]).filter(Boolean);
  const ref = useRef(null);
  useEffect(() => { setIndex(0); ref.current?.scrollToOffset?.({ offset: 0, animated: false }); }, [list.length, list[0]]);

  if (!list.length) {
    return <View style={{ height: w }} className="bg-gray-100 rounded-2xl items-center justify-center"><Text className="text-gray-400">No image available</Text></View>;
  }
  const go = (i) => { setIndex(i); ref.current?.scrollToIndex?.({ index: i, animated: true }); };
  return (
    <View>
      <View style={{ height: w }} className="bg-gray-50 rounded-2xl overflow-hidden">
        <FlatList
          ref={ref}
          data={list}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(src, i) => `${src}-${i}`}
          getItemLayout={(_, i) => ({ length: w, offset: w * i, index: i })}
          onMomentumScrollEnd={(e) => setIndex(Math.round(e.nativeEvent.contentOffset.x / w))}
          renderItem={({ item }) => (
            <Pressable onPress={() => setLightbox(true)} style={{ width: w, height: w }} className="p-4">
              <Image source={{ uri: imageUri(item) }} style={{ width: '100%', height: '100%' }} resizeMode="contain" accessibilityLabel={productName} />
            </Pressable>
          )}
        />
        {list.length > 1 ? (
          <View className="absolute bottom-3 left-0 right-0 flex-row justify-center gap-1.5" pointerEvents="none">
            {list.map((_, i) => <View key={i} className={`h-1.5 rounded-full ${i === index ? 'w-5 bg-[#7B0A0A]' : 'w-1.5 bg-gray-300'}`} />)}
          </View>
        ) : null}
      </View>
      {list.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {list.map((src, i) => (
            <Pressable key={`${src}-${i}`} onPress={() => go(i)} className={`w-16 h-16 rounded-xl overflow-hidden border-2 bg-gray-50 ${i === index ? 'border-[#7B0A0A]' : 'border-gray-200'}`}>
              <Image source={{ uri: imageUri(src) }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <Modal visible={lightbox} transparent={false} animationType="fade" onRequestClose={() => setLightbox(false)} statusBarTranslucent>
        <View className="flex-1 bg-black">
          <FlatList
            data={list}
            horizontal
            pagingEnabled
            initialScrollIndex={index}
            getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
            keyExtractor={(src, i) => `lb-${src}-${i}`}
            renderItem={({ item }) => <Image source={{ uri: imageUri(item) }} style={{ width, height: '100%' }} resizeMode="contain" />}
          />
          <Pressable onPress={() => setLightbox(false)} className="absolute top-12 right-5 p-2 bg-white/20 rounded-full"><X size={22} color="#FFFFFF" /></Pressable>
        </View>
      </Modal>
    </View>
  );
}

/* ── VariantSelector (shared/components/Product/VariantSelector) ──────── */

const axisKey = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, '_');
const entriesOf = (v) => (!v ? [] : v instanceof Map ? Array.from(v.entries()) : typeof v === 'object' ? Object.entries(v) : []);
const lookup = (map, key) => {
  const entries = entriesOf(map);
  if (!entries.length || !key) return null;
  const hit = entries.find(([k]) => String(k).trim() === key) || entries.find(([k]) => String(k).trim().toLowerCase() === key.toLowerCase());
  if (!hit) return null;
  const n = Number(hit[1]);
  return Number.isFinite(n) ? n : null;
};

export function VariantSelector({ variants, onVariantChange, currentPrice }) {
  const [selected, setSelected] = useState({});
  const axes = useMemo(() => {
    const dyn = Array.isArray(variants?.attributes)
      ? variants.attributes.map((a) => ({ label: String(a?.name || '').trim(), key: axisKey(a?.name), values: Array.isArray(a?.values) ? a.values : [] }))
        .filter((a) => a.label && a.key && a.values.length) : [];
    if (dyn.length) return dyn;
    const out = [];
    if (variants?.sizes?.length) out.push({ label: 'Size', key: 'size', values: variants.sizes });
    if (variants?.colors?.length) out.push({ label: 'Color', key: 'color', values: variants.colors });
    return out;
  }, [variants]);

  useEffect(() => {
    const next = {};
    const def = variants?.defaultSelection && typeof variants.defaultSelection === 'object' ? variants.defaultSelection : {};
    axes.forEach((a) => {
      const legacy = a.key === 'size' ? String(variants?.defaultVariant?.size || '').trim() : a.key === 'color' ? String(variants?.defaultVariant?.color || '').trim() : '';
      const v = String(def?.[a.key] || '').trim() || legacy;
      if (v) next[a.key] = v;
    });
    setSelected(next);
  }, [axes, variants]);
  useEffect(() => { onVariantChange?.(selected || {}); }, [selected, onVariantChange]);

  if (!axes.length) return null;
  const toggle = (k, v) => setSelected((p) => {
    const n = { ...(p || {}) };
    if (String(p?.[k] || '') === String(v || '')) delete n[k]; else n[k] = v;
    return n;
  });
  const available = (k, v) => { const s = lookup(variants?.stockMap, getVariantSignature({ ...(selected || {}), [k]: v })); return s === null ? true : s > 0; };
  const price = lookup(variants?.prices, getVariantSignature(selected || {}));
  const variantPrice = price !== null && price >= 0 ? price : Number(currentPrice) || 0;

  return (
    <View className="gap-5">
      {axes.map((a) => (
        <View key={a.key}>
          <Text className="text-sm font-bold text-gray-700 mb-3">{a.label}: <Text className="font-normal text-gray-500">{selected?.[a.key] || `Select ${a.label.toLowerCase()}`}</Text></Text>
          <View className="flex-row flex-wrap gap-2">
            {a.values.map((o) => {
              const on = selected?.[a.key] === o;
              const ok = available(a.key, o);
              return (
                <Pressable key={`${a.key}-${o}`} disabled={!ok} onPress={() => toggle(a.key, o)}
                  className={`px-4 py-2 rounded-xl border-2 ${on ? 'border-primary-600 bg-primary-50' : ok ? 'border-gray-200 bg-white' : 'border-gray-100 bg-gray-50 opacity-50'}`}>
                  <Text className={`font-semibold ${on ? 'text-primary-700' : ok ? 'text-gray-700' : 'text-gray-400'}`}>{o}</Text>
                  {on ? <View className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-primary-600 items-center justify-center"><Check size={10} color="#FFFFFF" /></View> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
      {variantPrice !== Number(currentPrice || 0) ? (
        <View className="bg-primary-50 rounded-xl p-3 flex-row items-center justify-between">
          <Text className="text-sm text-gray-600">Selected variant price:</Text>
          <Text className="text-lg font-bold text-primary-700">{formatPrice(variantPrice)}</Text>
        </View>
      ) : null}
    </View>
  );
}

/* ── ProductInformationSection ─────────────────────────────────────────── */

const toSafeText = (html) => String(html || '')
  .replace(/<\s*br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/\n{3,}/g, '\n\n').trim();

function Accordion({ title, defaultOpen, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <View className="border border-gray-200 rounded-xl overflow-hidden mb-2">
      <Pressable onPress={() => setOpen((o) => !o)} className="flex-row items-center justify-between px-4 py-3 bg-gray-50">
        <Text className="font-bold text-gray-800 text-sm">{title}</Text>
        <ChevronDown size={16} color="#6B7280" style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }} />
      </Pressable>
      {open ? <View className="px-4 py-2">{children}</View> : null}
    </View>
  );
}

export function ProductInformationSection({ specifications, description }) {
  const specs = normalizeSpecifications(specifications);
  const groups = SPEC_GROUP_META.map((g) => ({
    ...g,
    rows: specs[g.id].map((e) => ({ key: `${e.key}-${e.label}`, label: e.label, value: formatSpecValue(e) })).filter((r) => r.label && r.value),
  })).filter((g) => g.rows.length);
  const box = specs.whatsInBox.map((x) => x.trim()).filter(Boolean);
  const desc = toSafeText(description);
  if (!groups.length && !box.length && !desc) return null;
  return (
    <View>
      <Text className="text-lg font-bold text-gray-900 dark:text-white mb-3">Product Information</Text>
      {groups.map((g, i) => (
        <Accordion key={g.id} title={g.title} defaultOpen={i === 0}>
          {g.rows.map((r) => (
            <View key={r.key} className="flex-row py-2 border-b border-gray-50">
              <Text className="w-2/5 text-xs font-semibold text-gray-500">{r.label}</Text>
              <Text className="flex-1 text-xs text-gray-800">{r.value}</Text>
            </View>
          ))}
        </Accordion>
      ))}
      {desc ? <View className="mt-4"><Text className="text-base font-bold text-gray-900 dark:text-white mb-2">Product Description</Text><Text className="text-sm text-gray-600 leading-relaxed">{desc}</Text></View> : null}
      {box.length ? (
        <View className="mt-4">
          <Text className="text-base font-bold text-gray-900 dark:text-white mb-2">What&apos;s in the Box?</Text>
          {box.map((b, i) => <Text key={`${b}-${i}`} className="text-sm text-gray-600">• {b}</Text>)}
        </View>
      ) : null}
    </View>
  );
}

/* ── ReviewForm / ReviewPhotos ─────────────────────────────────────────── */

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

export function ReviewForm({ productId, onSubmit }) {
  const [rating, setRating] = useState(0);
  const [images, setImages] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const { control, handleSubmit, reset, formState: { errors } } = useForm({ defaultValues: { title: '', comment: '' } });

  const addPhotos = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 3 - images.length, quality: 0.85, maxWidth: 1600, maxHeight: 1600 });
    const valid = (res?.assets || []).filter((a) => {
      if (!PHOTO_TYPES.includes(a.type || 'image/jpeg')) { toast.error(`${a.fileName}: only JPG, PNG, WEBP or GIF photos are allowed`); return false; }
      if (a.fileSize > 5 * 1024 * 1024) { toast.error(`${a.fileName} is larger than 5 MB`); return false; }
      return true;
    });
    if (images.length + valid.length > 3) toast.error('Maximum 3 photos allowed');
    setImages([...images, ...valid.slice(0, 3 - images.length)]);
  };

  const submit = async (data) => {
    if (rating === 0) { toast.error('Please select a rating'); return; }
    if (!onSubmit || submitting) return;
    setSubmitting(true);
    try {
      let urls = [];
      if (images.length) {
        try {
          const fd = new FormData();
          images.forEach((a) => fd.append('images', { uri: a.uri, name: a.fileName || 'photo.jpg', type: a.type || 'image/jpeg' }));
          const res = await api.post('/user/reviews/images', fd);
          urls = res?.data?.urls ?? res?.urls ?? res?.data?.data?.urls;
          if (!Array.isArray(urls) || urls.length !== images.length) throw new Error('Photo upload failed');
        } catch (err) {
          toast.error(err?.response?.data?.message || err?.message || 'Could not upload photos. Please try again.');
          return;
        }
      }
      const ok = await onSubmit({ ...data, rating, images: urls, productId, date: new Date().toISOString() });
      if (ok === false) return;
      reset();
      setRating(0);
      setImages([]);
      toast.success('Review submitted! It will appear after approval.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View className="bg-white dark:bg-zinc-900 border border-gray-100 rounded-2xl p-5 gap-4">
      <Text className="text-lg font-bold text-gray-900 dark:text-white">Write a Review</Text>
      <View>
        <Text className="text-sm font-semibold text-gray-700 mb-2">Rating <Text className="text-red-500">*</Text></Text>
        <View className="flex-row items-center gap-1">
          {[1, 2, 3, 4, 5].map((s) => (
            <Pressable key={s} onPress={() => setRating(s)} hitSlop={4}><Star size={30} color={s <= rating ? '#FACC15' : '#D1D5DB'} fill={s <= rating ? '#FACC15' : 'transparent'} /></Pressable>
          ))}
          {rating > 0 ? <Text className="ml-2 text-sm text-gray-600">({rating} out of 5)</Text> : null}
        </View>
      </View>
      <FormInput control={control} name="title" label="Review Title" placeholder="Give your review a title" error={errors.title}
        rules={{ required: 'Review title is required', minLength: { value: 3, message: 'Title must be at least 3 characters' } }} />
      <FormInput control={control} name="comment" label="Your Review *" placeholder="Share your experience with this product..." multiline error={errors.comment}
        rules={{ required: 'Review text is required', minLength: { value: 10, message: 'Review must be at least 10 characters' } }} inputClassName="min-h-[110px]" />
      <View>
        <Text className="text-sm font-semibold text-gray-700 mb-2">Photos (Optional, max 3)</Text>
        <View className="flex-row flex-wrap gap-2">
          {images.map((a, i) => (
            <View key={`${a.uri}-${i}`} className="w-20 h-20 rounded-xl overflow-hidden">
              <Image source={{ uri: a.uri }} style={{ width: '100%', height: '100%' }} />
              <Pressable onPress={() => setImages(images.filter((_, x) => x !== i))} className="absolute top-1 right-1 bg-black/60 rounded-full p-1"><X size={11} color="#FFFFFF" /></Pressable>
            </View>
          ))}
          {images.length < 3 ? (
            <Pressable onPress={addPhotos} className="w-20 h-20 rounded-xl border-2 border-dashed border-gray-300 items-center justify-center"><Upload size={20} color="#9CA3AF" /></Pressable>
          ) : null}
        </View>
      </View>
      <Pressable onPress={handleSubmit(submit)} disabled={submitting} className={`py-3 rounded-xl bg-[#7B0A0A] items-center ${submitting ? 'opacity-50' : ''}`}>
        <Text className="text-white font-bold">{submitting ? (images.length ? 'Uploading photos…' : 'Submitting…') : 'Submit Review'}</Text>
      </Pressable>
    </View>
  );
}

export function ReviewPhotos({ images = [] }) {
  const [open, setOpen] = useState(null);
  if (!images?.length) return null;
  return (
    <>
      <View className="flex-row flex-wrap gap-2 mt-3 pl-12">
        {images.map((src, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <Pressable key={i} onPress={() => setOpen(src)} className="w-16 h-16 rounded-lg overflow-hidden bg-gray-100">
            <Image source={{ uri: imageUri(src) }} style={{ width: '100%', height: '100%' }} />
          </Pressable>
        ))}
      </View>
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)} statusBarTranslucent>
        <Pressable onPress={() => setOpen(null)} className="flex-1 bg-black/90 items-center justify-center">
          {open ? <Image source={{ uri: imageUri(open) }} style={{ width: '100%', height: '70%' }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </>
  );
}

/* ── B2B blocks ────────────────────────────────────────────────────────── */

export function B2BBulkQuantitySelector({ product, quantity, onChange }) {
  const { getWholesaleSpecs } = useBusinessBuyer();
  const specs = getWholesaleSpecs(product.id, product.price);
  const { moq } = specs;
  const carton = specs.unitsPerCarton;
  const quick = (n) => onChange(quantity >= moq ? quantity + n : moq + n - 1);
  return (
    <View className="gap-4">
      <View>
        <View className="flex-row items-center gap-2 mb-3"><Box size={16} color="#AE020B" /><Text className="text-sm font-bold text-gray-800">Wholesale Price Tiers</Text></View>
        <View className="flex-row flex-wrap gap-2">
          {specs.tiers.map((t, i) => {
            const active = quantity >= t.minQty && (i === specs.tiers.length - 1 || quantity < specs.tiers[i + 1].minQty) && (!t.maxQty || quantity <= t.maxQty);
            return (
              // eslint-disable-next-line react/no-array-index-key
              <Pressable key={i} onPress={() => onChange(t.minQty)} style={{ width: '31%' }} className={`p-2.5 rounded-xl border items-center ${active ? 'border-primary-500 bg-primary-50' : 'border-gray-200 bg-white'}`}>
                <Text className="text-[10px] font-semibold text-gray-500">{t.minQty}+ Units</Text>
                <Text className={`text-sm font-extrabold ${active ? 'text-primary-700' : 'text-gray-900'}`}>{formatPrice(t.price)}</Text>
                <Text className="text-[9px] text-emerald-600 font-semibold">{t.price < product.price ? `Save ${Math.round(((product.price - t.price) / product.price) * 100)}%` : 'Standard price'}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View className="bg-gray-50 rounded-xl p-3 gap-3">
        <View className="flex-row items-center justify-between">
          <Text className="text-sm font-bold text-gray-700">Order Quantity</Text>
          {quantity < moq ? <Text className="text-[11px] font-bold text-red-600">Min Order (MOQ): {moq} {unitLabel(product.unit, true)}</Text> : null}
        </View>
        <View className="flex-row items-center gap-3">
          <View className="flex-row items-center bg-white rounded-xl border border-gray-200">
            <Pressable onPress={() => quantity > moq && onChange(quantity - 1)} disabled={quantity <= moq} className="w-10 h-10 items-center justify-center"><Minus size={16} color="#374151" /></Pressable>
            <TextField value={String(quantity)} onChangeText={(t) => onChange(parseInt(t, 10) || 0)} keyboardType="number-pad" inputClassName="w-16 text-center border-0 px-0" />
            <Pressable onPress={() => onChange(quantity + 1)} className="w-10 h-10 items-center justify-center"><Plus size={16} color="#374151" /></Pressable>
          </View>
          <View className="flex-1">
            <Text className="text-xs font-bold text-gray-700">{Math.floor(quantity / carton)} Carton(s){quantity % carton > 0 ? ` + ${quantity % carton} Unit(s)` : ''}</Text>
            <Text className="text-[10px] text-gray-500">(1 Carton = {carton} {unitLabel(product.unit, true)})</Text>
          </View>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-2">
        {[[`Min MOQ (${moq})`, () => onChange(moq)], [`+1 Carton (+${carton})`, () => quick(carton)], [`+2 Cartons (+${carton * 2})`, () => quick(carton * 2)], [`+5 Cartons (+${carton * 5})`, () => quick(carton * 5)]].map(([l, fn]) => (
          <Pressable key={l} onPress={fn} className="px-3 py-1.5 rounded-lg border border-gray-200 bg-white"><Text className="text-[11px] font-bold text-gray-700">{l}</Text></Pressable>
        ))}
      </View>
    </View>
  );
}

const TONE = {
  red: ['bg-red-50 border-red-200', 'text-red-700', '#DC2626'],
  orange: ['bg-orange-50 border-orange-200', 'text-orange-700', '#EA580C'],
  green: ['bg-green-50 border-green-200', 'text-green-700', '#16A34A'],
};

export function B2BStockAvailability({ product, stockQuantity = 0 }) {
  const { isBusiness, getWholesaleSpecs } = useBusinessBuyer();
  if (!isBusiness) return null;
  const { moq } = getWholesaleSpecs(product.id, product.price);
  let s;
  if (stockQuantity === 0 || product.stock === 'out_of_stock') s = { status: 'out', message: 'Out of Stock', sub: 'Bulk quantity available on request', color: 'red', Icon: AlertTriangle };
  else if (stockQuantity < 20) s = { status: 'low', message: `Only ${stockQuantity} units left`, sub: 'Bulk quantity available on request', color: 'orange', Icon: AlertTriangle };
  else if (stockQuantity >= moq * 10) s = { status: 'bulk', message: 'Bulk Stock Available', sub: `Ready for immediate dispatch (${stockQuantity} ${unitLabel(product.unit, true)})`, color: 'green', Icon: CheckCircle };
  else s = { status: 'in', message: 'In Stock', sub: `${stockQuantity} ${unitLabel(product.unit, true)} available`, color: 'green', Icon: CheckCircle };
  const [box, text, icon] = TONE[s.color];
  const short = s.status === 'out' || s.status === 'low';
  return (
    <View className={`rounded-2xl border p-4 mb-6 gap-3 ${box}`}>
      <View className="flex-row items-center gap-3">
        <s.Icon size={20} color={icon} />
        <View className="flex-1"><Text className={`font-bold ${text}`}>{s.message}</Text><Text className="text-xs text-gray-600">{s.sub}</Text></View>
      </View>
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-1.5"><Package size={14} color="#4B5563" /><Text className="text-xs font-bold text-gray-700">MOQ: {moq} {unitLabel(product.unit, moq !== 1)}</Text></View>
        {short ? <View className="flex-row items-center gap-1"><Info size={13} color="#AE020B" /><Text className="text-xs font-bold text-primary-600">Request Bulk</Text></View> : null}
      </View>
      {short ? (
        <View className="bg-white/70 rounded-xl p-3">
          <Text className="text-xs font-bold text-gray-800 mb-1">💡 Bulk Order Information</Text>
          <Text className="text-xs text-gray-600">{s.status === 'out' ? 'This product is currently out of stock, but we can arrange bulk orders with extended delivery timelines.' : 'Limited stock available for immediate delivery. Bulk orders may require additional processing time.'}</Text>
        </View>
      ) : null}
    </View>
  );
}

export function B2BNotifyMe({ product, isBusiness }) {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!product || product.stock !== 'out_of_stock') return null;
  if (subscribed) {
    return (
      <View className="flex-row items-center gap-3 bg-green-50 border border-green-200 rounded-2xl p-4 mb-6">
        <CheckCircle size={20} color="#16A34A" />
        <View className="flex-1"><Text className="font-bold text-green-800">You&apos;re on the notification list!</Text><Text className="text-xs text-green-700">We&apos;ll email you at {email} when stock is available.</Text></View>
        <Pressable onPress={() => { setSubscribed(false); setEmail(''); toast.success('Notification subscription removed'); }}><X size={16} color="#6B7280" /></Pressable>
      </View>
    );
  }
  return (
    <View className="bg-primary-50 border border-primary-200 rounded-2xl p-4 mb-6 gap-3">
      <View className="flex-row items-start gap-3">
        <Bell size={20} color="#AE020B" />
        <View className="flex-1">
          <Text className="font-bold text-gray-900">{isBusiness ? 'Bulk Stock Notification' : 'Notify Me When Available'}</Text>
          <Text className="text-xs text-gray-600">{isBusiness ? 'Get notified when bulk stock becomes available for this product.' : "Enter your email and we'll notify you when this product is back in stock."}</Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        <TextField className="flex-1" icon={Mail} value={email} onChangeText={setEmail} placeholder="Enter your email" keyboardType="email-address" autoCapitalize="none" />
        <Pressable disabled={busy} onPress={() => {
          if (!email.trim() || !email.includes('@')) { toast.error('Please enter a valid email address'); return; }
          setBusy(true);
          setTimeout(() => { setSubscribed(true); setBusy(false); toast.success('You will be notified when this product is available!'); }, 800);
        }} className="px-4 rounded-xl bg-primary-600 flex-row items-center gap-1.5">
          <Bell size={14} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{busy ? '...' : 'Notify'}</Text>
        </Pressable>
      </View>
      {isBusiness ? <Text className="text-[11px] text-gray-500">💡 Business buyers can also use the &quot;Request Stock&quot; button for urgent bulk requirements.</Text> : null}
    </View>
  );
}

export function B2BProductDetailSections({ product }) {
  const { isBusiness, getWholesaleSpecs } = useBusinessBuyer();
  if (!isBusiness) return null;
  const specs = getWholesaleSpecs(product.id, product.price);
  const items = [
    [Percent, 'GST input credit', `${specs.gstSlab}% GST Claimable`], [Truck, 'Bulk Delivery', '3 - 5 Dispatch Days'],
    [Briefcase, 'Credit Terms', 'NET 30 Available'], [Shield, 'Packaging', `${specs.unitsPerCarton} ${unitLabel(product.unit, true)}/Carton`],
  ];
  return (
    <View className="pt-6 gap-4">
      <Text className="text-lg font-bold text-gray-900 dark:text-white">Wholesale Specifications</Text>
      <View className="flex-row flex-wrap" style={{ gap: 10 }}>
        {items.map(([Icon, l, v]) => (
          <View key={l} style={{ width: '48%' }} className="flex-row items-center gap-3 bg-gray-50 rounded-xl p-3 border border-gray-100">
            <View className="p-2 rounded-lg bg-primary-50"><Icon size={18} color="#AE020B" /></View>
            <View className="flex-1"><Text className="text-[10px] text-gray-500 font-semibold">{l}</Text><Text className="text-xs font-bold text-gray-800">{v}</Text></View>
          </View>
        ))}
      </View>
      <View className="flex-row gap-3 bg-primary-50 rounded-xl p-4">
        <Briefcase size={18} color="#AE020B" />
        <View className="flex-1">
          <Text className="text-xs font-bold text-gray-800 mb-1">💡 Business Buyer Benefit Info</Text>
          <Text className="text-xs text-gray-600">GSTIN is pre-filled from your profile on invoices. Bulk shipping rates are automatically calculated during checkout. For custom high-volume contracts, use Request RFQ.</Text>
        </View>
      </View>
    </View>
  );
}

/* ── Modals: consumer quote request, product enquiry ───────────────────── */

function Sheet({ title, subtitle, icon: Icon, onClose, children }) {
  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View className="flex-1 bg-black/50 justify-end">
        <View className="bg-white rounded-t-3xl" style={{ maxHeight: '92%' }}>
          <View className="flex-row items-center justify-between px-5 py-4 bg-[#7B0A0A] rounded-t-3xl">
            <View className="flex-row items-center gap-2 flex-1">
              {Icon ? <Icon size={18} color="#FFFFFF" /> : null}
              <View className="flex-1">
                <Text className="text-white font-bold text-lg">{title}</Text>
                {subtitle ? <Text numberOfLines={1} className="text-white/80 text-xs">{subtitle}</Text> : null}
              </View>
            </View>
            <Pressable onPress={onClose} className="p-1.5"><X size={20} color="#FFFFFF" /></Pressable>
          </View>
          <KeyboardAwareScrollView bottomOffset={20} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, gap: 14, paddingBottom: 32 }}>
            {children}
          </KeyboardAwareScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** B2B/ConsumerRFQModal: a customer asks for a quotation on a listed product. */
export function ConsumerRFQModal({ isOpen, onClose, product }) {
  const navigate = useNavigate();
  const [quantity, setQuantity] = useState('1');
  const [expectedPrice, setExpectedPrice] = useState('');
  const [message, setMessage] = useState('');
  const [configuration, setConfiguration] = useState('');
  const [specifications, setSpecifications] = useState('');
  const [submitting, setSubmitting] = useState(false);
  if (!isOpen || !product) return null;
  const submit = async () => {
    if (!(Number(quantity) >= 1)) { toast.error('Please enter a quantity'); return; }
    setSubmitting(true);
    try {
      const res = await api.post('/user/consumer-rfq', {
        productId: product.id || product._id,
        quantity: Number(quantity),
        ...(expectedPrice ? { expectedPrice: Number(expectedPrice) } : {}),
        ...(message.trim() ? { message: message.trim() } : {}),
        ...(configuration.trim() ? { configuration: configuration.trim() } : {}),
        ...(specifications.trim() ? { specifications: specifications.trim() } : {}),
      });
      toast.success('Quotation request sent! You will be notified when you get a reply.');
      onClose();
      navigate(`/consumer-rfqs/${res.data._id}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit request');
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Sheet title="Request a Quotation" icon={FileText} onClose={onClose}>
      <View className="bg-gray-50 rounded-xl p-3">
        <Text className="font-bold text-gray-900">{product.name}</Text>
        <Text className="text-xs text-gray-500">Listed at {formatPrice(product.price)} / {unitLabel(product.unit)}</Text>
      </View>
      <View className="flex-row gap-3">
        <View className="flex-1"><Text className="text-xs font-bold text-gray-700 mb-1.5">Quantity</Text><TextField value={quantity} onChangeText={setQuantity} keyboardType="number-pad" /></View>
        <View className="flex-1"><Text className="text-xs font-bold text-gray-700 mb-1.5">Expected price / unit (₹)</Text><TextField value={expectedPrice} onChangeText={setExpectedPrice} keyboardType="decimal-pad" placeholder="Optional" /></View>
      </View>
      <View>
        <Text className="text-xs font-bold text-gray-700 mb-1.5">Configuration</Text>
        <TextField value={configuration} onChangeText={setConfiguration} maxLength={1000} placeholder="Optional: model, size, variant, colour…" />
      </View>
      <View>
        <Text className="text-xs font-bold text-gray-700 mb-1.5">Specifications</Text>
        <TextField multiline value={specifications} onChangeText={setSpecifications} maxLength={2000} placeholder="Optional: technical specifications, standards…" />
      </View>
      <View>
        <Text className="text-xs font-bold text-gray-700 mb-1.5">Additional requirements</Text>
        <TextField multiline value={message} onChangeText={setMessage} maxLength={2000} placeholder="Delivery timeline, special requirements…" />
        <Text className="text-[11px] text-gray-400 mt-1">Please don&apos;t share phone numbers, emails or payment details.</Text>
      </View>
      <Pressable onPress={submit} disabled={submitting} className={`flex-row items-center justify-center gap-2 py-3 rounded-xl bg-[#AE020B] ${submitting ? 'opacity-50' : ''}`}>
        <Send size={15} color="#FFFFFF" /><Text className="text-white font-bold">{submitting ? 'Sending...' : 'Send request'}</Text>
      </Pressable>
    </Sheet>
  );
}

/** Enquiry/ProductEnquiryModal: a question to the seller about a product. */
export function ProductEnquiryModal({ isOpen, onClose, product }) {
  const navigate = useNavigate();
  const { isAuthenticated } = useAuthStore();
  const [subject, setSubject] = useState('');
  const [question, setQuestion] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [attachmentName, setAttachmentName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  if (!isOpen) return null;
  const submit = async () => {
    if (!isAuthenticated) { toast.error('Please login to submit an enquiry.'); navigate('/login'); return; }
    if (!subject.trim()) { toast.error('Subject is required'); return; }
    if (!question.trim()) { toast.error('Question is required'); return; }
    setSubmitting(true);
    try {
      const res = await api.post('/user/enquiries', { productId: product.id || product._id, subject, question, priority, attachment: attachmentName || null });
      const data = res?.data || res;
      if (res?.success || res?.statusCode === 201 || res?.statusCode === 200 || data?.success) {
        toast.success('Product enquiry submitted successfully!');
        onClose();
        setSubject(''); setQuestion(''); setPriority('Medium'); setAttachmentName('');
      } else {
        toast.error(res?.message || data?.message || 'Failed to submit enquiry');
      }
    } catch (error) {
      toast.error(error.response?.data?.message || error.message || 'Failed to submit enquiry');
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Sheet title="Product Enquiry" subtitle={`Asking about: ${product?.name || ''}`} onClose={onClose}>
      <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Subject *</Text><TextField value={subject} onChangeText={setSubject} placeholder="e.g. Warranty details / Customization / Stock availability" /></View>
      <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Question / Details *</Text><TextField multiline value={question} onChangeText={setQuestion} placeholder="Write your specific question about the product..." /></View>
      <View><Text className="text-xs font-bold text-gray-700 mb-1.5">Priority</Text><Select value={priority} onChange={setPriority} options={['Low', 'Medium', 'High']} title="Priority" /></View>
      <View>
        <Text className="text-xs font-bold text-gray-700 mb-1.5">Attachment (optional)</Text>
        <Pressable onPress={async () => { try { const f = await pickDocument(['*/*']); if (f) setAttachmentName(f.name); } catch { /* ignore */ } }} className="flex-row items-center gap-2 px-3 py-3 rounded-xl border border-dashed border-gray-300">
          <Paperclip size={14} color="#6B7280" /><Text numberOfLines={1} className="text-sm text-gray-600 flex-1">{attachmentName || 'Choose File'}</Text>
        </Pressable>
      </View>
      <View className="flex-row gap-3 pt-2">
        <Pressable onPress={onClose} className="flex-1 py-3 rounded-xl bg-gray-100 items-center"><Text className="font-bold text-gray-700">Cancel</Text></Pressable>
        <Pressable onPress={submit} disabled={submitting} className={`flex-1 py-3 rounded-xl bg-[#7B0A0A] items-center ${submitting ? 'opacity-50' : ''}`}><Text className="font-bold text-white">{submitting ? 'Submitting...' : 'Submit Enquiry'}</Text></Pressable>
      </View>
    </Sheet>
  );
}
