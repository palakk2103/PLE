import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Clipboard from '@react-native-clipboard/clipboard';
import {
  ArrowRight, CheckCircle, Star, ShoppingBag, Tag, Zap, Clock, X, Calendar, User, Info,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img, imageUri } from '../../kit/web';
import ProductCard from '../../shared/components/ProductCard';
import { useCategoryStore } from '../../shared/store/categoryStore';
import api from '../../shared/utils/api';
import { categories as fallbackCategories } from '../../data/categories';
import { OFFER_TYPES } from '../../modules/offers/constants/offerTypes';

/**
 * The Home page's sections (UserApp/components/Mobile/* and offers/*), natively.
 * Each keeps the web section's data rules; where the web falls back to its
 * built-in demo catalogue when the API has nothing, the app shows nothing.
 */

const norm = (v) => String(v ?? '').trim();

/** Links a banner may open: an outside URL in the browser, an app URL as a screen. */
export function useOpenLink() {
  const navigate = useNavigate();
  return (target) => {
    const t = String(target || '').trim();
    if (!t) return;
    if (/^https?:\/\//i.test(t)) Linking.openURL(t).catch(() => {});
    else if (t.startsWith('/')) navigate(t);
  };
}

/** "Title  See All" row above a grid. */
export function SectionHeader({ title, accent, subtitle, to, label = 'See All', className = '' }) {
  const navigate = useNavigate();
  return (
    <View className={`flex-row items-center justify-between mb-4 ${className}`}>
      <View className="flex-1">
        <Text className="text-xl font-bold text-gray-800 dark:text-white">
          {title}{accent ? <Text className="text-xl font-bold text-gray-800 dark:text-[#7B0A0A]">{accent}</Text> : null}
        </Text>
        {subtitle ? <Text className="text-xs text-gray-600 dark:text-[#888888]">{subtitle}</Text> : null}
      </View>
      {to ? <Text onPress={() => navigate(to)} className="text-sm text-primary-600 dark:text-[#7B0A0A] font-semibold">{label}</Text> : null}
    </View>
  );
}

/** Two cards a row, like the web's `grid grid-cols-2 gap-2.5`. */
export function ProductGrid({ products, isFlashSale, showCondition, columns = 2, gap = 10 }) {
  const rows = [];
  for (let i = 0; i < products.length; i += columns) rows.push(products.slice(i, i + columns));
  return (
    <View style={{ gap }}>
      {rows.map((row) => (
        <View key={row.map((p) => p.id).join('-')} className="flex-row" style={{ gap }}>
          {row.map((p) => <View key={p.id} className="flex-1"><ProductCard product={p} isFlashSale={isFlashSale} showCondition={showCondition} /></View>)}
          {row.length < columns ? Array.from({ length: columns - row.length }).map((_, i) => <View key={`pad${i}`} className="flex-1" />) : null}
        </View>
      ))}
    </View>
  );
}

/** Auto-advancing swipeable banner carousel with the web's pill dots. */
export function HeroCarousel({ slides, height = 192, onPress, interval = 5000, rounded = 12 }) {
  const { width } = useWindowDimensions();
  const w = width - 20;
  const ref = useRef(null);
  const [index, setIndex] = useState(0);
  const paused = useRef(false);

  useEffect(() => {
    if (slides.length <= 1) return undefined;
    const t = setInterval(() => {
      if (paused.current) return;
      setIndex((i) => {
        const n = (i + 1) % slides.length;
        ref.current?.scrollTo({ x: n * w, animated: true });
        return n;
      });
    }, interval);
    return () => clearInterval(t);
  }, [slides.length, w, interval]);

  if (!slides.length) return null;
  return (
    <View style={{ height, borderRadius: rounded, overflow: 'hidden' }}>
      <ScrollView
        ref={ref}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => { paused.current = true; }}
        onMomentumScrollEnd={(e) => {
          setIndex(Math.round(e.nativeEvent.contentOffset.x / w));
          setTimeout(() => { paused.current = false; }, 2000);
        }}
      >
        {slides.map((s, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <Pressable key={s.id || i} onPress={() => onPress?.(s)} style={{ width: w, height }}>
            <Img src={s.image} style={{ width: w, height }} resizeMode="cover" fallback={<View style={{ width: w, height }} className="bg-gray-100" />} />
          </Pressable>
        ))}
      </ScrollView>
      {slides.length > 1 ? (
        <View className="absolute bottom-3 left-0 right-0 flex-row justify-center gap-2" pointerEvents="none">
          {slides.map((_, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <View key={i} className={`h-1.5 rounded-full ${i === index ? 'bg-white w-6' : 'bg-white/50 w-1.5'}`} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

/** BrandLogosScroll: brand tiles in a horizontal strip. */
export function BrandLogosScroll({ brands = [] }) {
  const navigate = useNavigate();
  if (!brands.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, paddingBottom: 8, gap: 10 }}>
      {brands.slice(0, 10).map((b) => (
        <Pressable key={b.id} onPress={() => navigate(`/brand/${b.id}`)} className="w-16 items-center">
          <View className="w-16 h-16 bg-white dark:bg-black rounded-2xl p-2 items-center justify-center mb-1.5 border border-gray-100 dark:border-[#7B0A0A]/30" style={{ elevation: 2 }}>
            <Img src={b.logo} resizeMode="contain" style={{ width: '85%', height: '85%' }} />
          </View>
          <Text numberOfLines={1} className="text-[10px] font-bold text-gray-800 dark:text-white text-center">{b.name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const OFFER_BADGE = {
  [OFFER_TYPES.BANK_OFFER]: '#2563EB',
  [OFFER_TYPES.SELLER_OFFER]: '#C07A3D',
  [OFFER_TYPES.FESTIVAL_OFFER]: '#EF4444',
};

/** offers/components/OfferCarousel: the dark offer banner that rotates every 4.5 s. */
export function OfferCarousel({ offers = [], onOfferClick }) {
  const active = offers.filter((o) => o.isActive && o.status === 'Active');
  const [i, setI] = useState(0);
  useEffect(() => {
    if (active.length <= 1) return undefined;
    const t = setTimeout(() => setI((p) => (p + 1) % active.length), 4500);
    return () => clearTimeout(t);
  }, [i, active.length]);
  if (!active.length) return null;
  const o = active[i % active.length];
  return (
    <Pressable onPress={() => onOfferClick?.(o)} className="w-full h-40 overflow-hidden bg-[#120D0B]">
      {o.bannerImage ? <Img src={o.bannerImage} style={{ position: 'absolute', width: '100%', height: '100%', opacity: 0.6 }} /> : (
        <LinearGradient colors={['#1A1310', '#2A1F1A']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
      )}
      <LinearGradient colors={['rgba(0,0,0,0.85)', 'rgba(0,0,0,0.35)', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 }} />
      <View className="flex-1 justify-center px-6">
        <View className="flex-row items-center gap-2">
          <View style={{ backgroundColor: OFFER_BADGE[o.offerType] || '#3F3F46' }} className="px-2 py-0.5 rounded-full">
            <Text className="text-[9px] font-black uppercase tracking-wider text-white">{o.offerType}</Text>
          </View>
          {o.discountValue > 0 ? (
            <View className="bg-yellow-400/10 px-2 py-0.5 rounded-full">
              <Text className="text-[9px] font-black uppercase tracking-wider text-yellow-400">
                {o.discountType === 'Percentage' ? `${o.discountValue}% OFF` : `₹${o.discountValue} OFF`}
              </Text>
            </View>
          ) : null}
        </View>
        <Text className="text-base font-black text-white leading-tight mt-2.5">{o.title}</Text>
        <Text className="text-xs text-gray-300 font-medium mt-1">{o.subtitle}</Text>
        {o.couponCode ? (
          <View className="mt-3 self-start bg-white/20 border border-white/20 px-2.5 py-1 rounded-lg">
            <Text className="text-[10px] font-bold text-white">CODE: {o.couponCode}</Text>
          </View>
        ) : null}
      </View>
      {active.length > 1 ? (
        <View className="absolute bottom-3 left-0 right-0 flex-row justify-center gap-1.5">
          {active.map((x, idx) => (
            <Pressable key={x.id || idx} onPress={() => setI(idx)} hitSlop={6} className={`h-1.5 rounded-full ${idx === i ? 'bg-white w-5' : 'bg-white/40 w-1.5'}`} />
          ))}
        </View>
      ) : null}
    </Pressable>
  );
}

/** offers/components/OfferModal: an offer's details and its coupon code. */
export function OfferModal({ isOpen, onClose, offer }) {
  if (!isOpen || !offer) return null;
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable onPress={onClose} className="flex-1 bg-black/60 items-center justify-center p-4">
        <Pressable onPress={(e) => e.stopPropagation()} className="bg-white dark:bg-[#1A1310] w-full rounded-3xl overflow-hidden">
          <View className="h-40 bg-[#120D0B]">
            {offer.bannerImage ? <Img src={offer.bannerImage} style={{ width: '100%', height: '100%', opacity: 0.75 }} /> : (
              <View className="flex-1 items-center justify-center"><Text className="text-4xl">🏷️</Text></View>
            )}
            <Pressable onPress={onClose} className="absolute top-4 right-4 p-2 bg-black/40 rounded-full"><X size={18} color="#FFFFFF" /></Pressable>
            <View className="absolute bottom-4 left-6 right-6">
              <View className="self-start bg-[#C07A3D] px-2.5 py-1 rounded-full"><Text className="text-[10px] font-black uppercase tracking-wider text-white">{offer.offerType}</Text></View>
              <Text className="text-lg font-black text-white mt-2 leading-tight">{offer.title}</Text>
            </View>
          </View>
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 24, gap: 16 }}>
            <View>
              <Text className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Description</Text>
              <Text className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{offer.description}</Text>
            </View>
            <View className="flex-row gap-4">
              <View className="flex-1 flex-row items-center gap-2.5">
                <View className="p-2 bg-gray-50 rounded-xl"><Calendar size={14} color="#C07A3D" /></View>
                <View className="flex-1">
                  <Text className="text-[10px] text-gray-400 font-bold uppercase">Validity</Text>
                  <Text className="text-xs text-gray-700 dark:text-gray-200 font-medium">{offer.startDate} to {offer.endDate}</Text>
                </View>
              </View>
              <View className="flex-1 flex-row items-center gap-2.5">
                <View className="p-2 bg-gray-50 rounded-xl"><User size={14} color="#C07A3D" /></View>
                <View className="flex-1">
                  <Text className="text-[10px] text-gray-400 font-bold uppercase">Created By</Text>
                  <Text numberOfLines={1} className="text-xs text-gray-700 dark:text-gray-200 font-medium">{offer.createdBy} ({offer.creatorType})</Text>
                </View>
              </View>
            </View>
            {offer.couponCode ? (
              <View className="bg-[#C07A3D]/5 border border-[#C07A3D]/20 p-4 rounded-2xl flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Tag size={14} color="#C07A3D" />
                  <View>
                    <Text className="text-[10px] text-[#C07A3D] font-black uppercase tracking-wider">Use Coupon Code</Text>
                    <Text className="text-sm font-bold text-gray-800 dark:text-white">{offer.couponCode}</Text>
                  </View>
                </View>
                <Pressable onPress={() => { Clipboard.setString(offer.couponCode); toast.success('Coupon code copied!'); }} className="bg-[#C07A3D] py-2 px-4 rounded-xl">
                  <Text className="text-white font-bold text-xs">Copy</Text>
                </Pressable>
              </View>
            ) : null}
            <View className="pt-2 border-t border-gray-100">
              <View className="flex-row items-center gap-1.5 mb-1">
                <Info size={13} color="#9CA3AF" />
                <Text className="text-xs font-bold text-gray-400 uppercase tracking-wider">Terms & Conditions</Text>
              </View>
              <Text className="text-xs text-gray-500 leading-relaxed">{offer.termsAndConditions || 'Standard eCommerce promo terms apply. This offer is non-transferable.'}</Text>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** MobileCategoryGrid: round category tiles that open the category on Home. */
export function MobileCategoryGrid() {
  const navigate = useNavigate();
  const { categories, initialize, getRootCategories } = useCategoryStore();
  useEffect(() => { initialize(); }, [initialize]);
  const display = useMemo(() => {
    const roots = getRootCategories().filter((c) => c.isActive !== false);
    if (!roots.length) return [];
    return roots.map((cat) => {
      const fb = fallbackCategories.find((fc) => norm(fc.id) === norm(cat.id) || fc.name?.toLowerCase() === cat.name?.toLowerCase());
      return { ...(fb || {}), ...cat, image: cat.image || fb?.image || '' };
    });
  }, [categories, getRootCategories]);
  if (!display.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 12, paddingBottom: 12, gap: 14 }} className="mt-2">
      {display.map((c) => (
        <Pressable key={c.id} onPress={() => navigate(`/home?category=${c.id}`)} className="items-center w-16">
          <View className="w-14 h-14 rounded-full overflow-hidden bg-white dark:bg-[#1A1A1A] items-center justify-center p-1.5 border border-purple-200 dark:border-[#7B0A0A]">
            {c.image ? <Img src={c.image} resizeMode="contain" style={{ width: '100%', height: '100%', borderRadius: 999 }} /> : (
              <Text className="text-xl font-black text-gray-400">{String(c.name || '?').charAt(0).toUpperCase()}</Text>
            )}
          </View>
          <Text numberOfLines={1} className="text-xs font-semibold text-gray-800 dark:text-white text-center mt-2">{c.name}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

/** VendorShowcaseCard */
export function VendorCard({ vendor }) {
  const navigate = useNavigate();
  const name = vendor.storeName || vendor.name || '';
  return (
    <Pressable onPress={() => navigate(`/seller/${vendor.id}`)} className="bg-white dark:bg-[#1A1A1A] border border-gray-100 dark:border-[#7B0A0A]/20 rounded-xl p-4 items-center w-[160px]" style={{ elevation: 1 }}>
      <View className="mb-3">
        <LinearGradient colors={['#EF4444', '#7B0A0A']} style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
          {vendor.storeLogo ? <Image source={{ uri: imageUri(vendor.storeLogo) }} style={{ width: 64, height: 64 }} /> : (
            <Text className="text-2xl font-bold text-white">{name.charAt(0).toUpperCase()}</Text>
          )}
        </LinearGradient>
        {vendor.isVerified ? (
          <View className="absolute -bottom-1 -right-1 bg-accent-500 dark:bg-[#7B0A0A] rounded-full p-1 border-2 border-white">
            <CheckCircle size={10} color="#FFFFFF" />
          </View>
        ) : null}
      </View>
      <Text numberOfLines={2} className="font-bold text-gray-800 dark:text-white text-sm mb-1 text-center min-h-[40px]">{name}</Text>
      {vendor.rating > 0 ? (
        <View className="flex-row items-center gap-1 mb-2">
          <View className="flex-row">
            {[0, 1, 2, 3, 4].map((s) => <Star key={s} size={10} color={s < Math.floor(vendor.rating) ? '#FACC15' : '#D1D5DB'} fill={s < Math.floor(vendor.rating) ? '#FACC15' : 'transparent'} />)}
          </View>
          <Text className="text-xs text-gray-600 font-medium">{Number(vendor.rating).toFixed(1)}</Text>
        </View>
      ) : null}
      <View className="flex-row items-center gap-1 mb-3">
        <ShoppingBag size={12} color="#7B0A0A" />
        <Text className="text-xs text-gray-600">{vendor.totalProducts || 0} products</Text>
      </View>
      <View className="mt-auto flex-row items-center gap-1">
        <Text className="text-[#7B0A0A] text-xs font-semibold">Visit Store</Text>
        <ArrowRight size={12} color="#7B0A0A" />
      </View>
    </Pressable>
  );
}

/** FeaturedVendorsSection ("Best Sellers"): verified stores with products, best rated first. */
export function FeaturedVendorsSection({ vendors = [] }) {
  const navigate = useNavigate();
  const featured = vendors.filter((v) => v.isVerified && Number(v.totalProducts) > 0)
    .sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 10);
  if (!featured.length) return null;
  return (
    <View className="py-4">
      <View className="flex-row items-center justify-between mb-4 px-2.5">
        <View>
          <Text className="text-xl font-bold text-gray-800 dark:text-white">Best Sellers</Text>
          <Text className="text-xs text-gray-600 dark:text-[#888888] mt-0.5">Shop from trusted stores</Text>
        </View>
        <Pressable onPress={() => navigate('/sellers')} className="flex-row items-center gap-1">
          <Text className="text-sm text-[#7B0A0A] font-semibold">See All</Text>
          <ArrowRight size={14} color="#7B0A0A" />
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 10, gap: 12, paddingBottom: 8 }}>
        {featured.map((v) => <VendorCard key={v.id} vendor={v} />)}
      </ScrollView>
    </View>
  );
}

const PALETTE = [['#E35F47', '#EB7963', '#F1937D'], ['#DE523D', '#EB735E', '#F3917C'], ['#E25C44', '#EA7A65', '#F0947E']];

/** AnimatedBanner: the admin's promotional banners, one at a time every 4 s. */
export function AnimatedBanner({ banners = [] }) {
  const open = useOpenLink();
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!banners.length) return undefined;
    const t = setInterval(() => setI((p) => (p + 1) % banners.length), 4000);
    return () => clearInterval(t);
  }, [banners.length]);
  if (!banners.length) return null;
  const b = banners[i % banners.length];
  const Icon = Tag;
  return (
    <View className="px-2.5 py-2">
      <Pressable onPress={() => open(b.link)} disabled={!b.link} className="h-32 rounded-2xl overflow-hidden">
        <LinearGradient colors={PALETTE[i % PALETTE.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, padding: 14 }}>
          <View className="absolute right-3 top-0 bottom-0 justify-center">
            <Img src={b.image} resizeMode="contain" style={{ width: 96, height: 96 }} />
          </View>
          <View className="flex-1 justify-center pr-28">
            <View className="flex-row items-center gap-2">
              <Icon size={16} color="#FFFFFF" />
              <Text className="text-white/90 text-xs font-medium">{b.subtitle || 'Limited Time'}</Text>
            </View>
            <Text numberOfLines={1} className="text-white text-xl font-black mt-1">{b.title || 'Special Offer'}</Text>
            <Text numberOfLines={1} className="text-white text-sm font-bold">{b.discount || 'Shop Now'}</Text>
            {b.link ? (
              <View className="self-start mt-2 bg-white/25 px-3 py-1 rounded-full flex-row items-center gap-1">
                <Text className="text-white text-[11px] font-bold">Shop Now</Text>
                <ArrowRight size={11} color="#FFFFFF" />
              </View>
            ) : null}
          </View>
        </LinearGradient>
      </Pressable>
    </View>
  );
}

/** NewArrivalsSection: six newest products as image tiles. */
export function NewArrivalsSection({ products = [] }) {
  const navigate = useNavigate();
  const list = products.slice(0, 6);
  if (!list.length) return null;
  return (
    <View className="my-4 bg-white dark:bg-[#0d0d0d] border-t border-b border-gray-100 dark:border-[#7B0A0A]/40 px-4 py-5">
      <View className="flex-row items-center justify-between mb-5">
        <View className="flex-row items-center gap-3">
          <View className="bg-[#7B0A0A] rounded-full p-3"><Tag size={20} color="#FFFFFF" /></View>
          <View>
            <Text className="text-2xl font-extrabold text-[#7B0A0A] dark:text-white">New Arrivals</Text>
            <Text className="text-xs text-gray-600 dark:text-[#BBBBBB] font-semibold">Fresh products just added</Text>
          </View>
        </View>
        <Pressable onPress={() => navigate('/new-arrivals')} className="bg-[#7B0A0A] px-4 py-2 rounded-full">
          <Text className="text-white text-xs font-bold">See All</Text>
        </Pressable>
      </View>
      <View className="flex-row flex-wrap" style={{ gap: 10 }}>
        {list.map((p) => (
          <Pressable key={p.id} onPress={() => navigate(`/product/${p.id}`)} style={{ width: '31%' }} className="aspect-square rounded-2xl overflow-hidden bg-gray-50 border border-gray-100 dark:bg-[#1a1a1a] dark:border-[#7B0A0A]/35">
            <Img src={p.image} style={{ width: '100%', height: '100%' }} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const pad = (v) => String(v).padStart(2, '0');

/**
 * Time left on the running Daily Deal campaign (the one ending first).
 * null when no campaign with an end date is running, so no timer is shown.
 */
function useDailyDealCountdown() {
  const [endsAt, setEndsAt] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    api
      .get('/campaigns', { params: { type: 'daily_deal', limit: 20 } })
      .then((res) => {
        const list = res?.data ?? res;
        const ends = (Array.isArray(list) ? list : [])
          .map((campaign) => new Date(campaign?.endDate || 0).getTime())
          .filter((time) => time > Date.now());
        if (!cancelled && ends.length) setEndsAt(Math.min(...ends));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!endsAt) return undefined;
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [endsAt]);

  const difference = endsAt ? endsAt - now : 0;
  if (difference <= 0) return null;
  return {
    days: Math.floor(difference / 86400000),
    hours: Math.floor((difference / 3600000) % 24),
    minutes: Math.floor((difference / 60000) % 60),
    seconds: Math.floor((difference / 1000) % 60),
  };
}

/** DailyDealsSection: today's deals with the countdown to the campaign end. */
export function DailyDealsSection({ products = [] }) {
  const navigate = useNavigate();
  const deals = products.slice(0, 5);
  const left = useDailyDealCountdown();
  if (!deals.length) return null;
  const Box = ({ v, l }) => (
    <LinearGradient colors={['#7B0A0A', '#AE020B']} style={{ borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, minWidth: 40, alignItems: 'center' }}>
      <Text className="text-sm font-extrabold text-white">{pad(v)}</Text>
      <Text className="text-[7px] text-white/90 font-medium uppercase">{l}</Text>
    </LinearGradient>
  );
  return (
    <View className="mx-2.5 my-4 rounded-2xl overflow-hidden border-2 border-[#7B0A0A]/40">
      <LinearGradient colors={['#7B0A0A', '#960E0E', '#5E0606']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: 12, paddingVertical: 20 }}>
        <View className="flex-row items-center justify-between mb-3">
          <View className="flex-row items-center gap-2 flex-1">
            <View className="bg-white/20 rounded-full p-2"><Zap size={18} color="#FFFFFF" /></View>
            <View className="flex-1">
              <Text className="text-xl font-extrabold text-white uppercase">Daily Deals</Text>
              <Text className="text-xs text-white/90 font-medium">Limited time offers</Text>
            </View>
          </View>
          <Pressable onPress={() => navigate('/daily-deals')} className="bg-white/20 px-3 py-1.5 rounded-lg">
            <Text className="text-white text-xs font-bold">See All</Text>
          </Pressable>
        </View>
        {left ? (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3 mb-4">
            <Text className="text-[11px] font-semibold text-gray-700 mb-1.5 ml-8">Deal ends in</Text>
            <View className="flex-row items-center gap-2">
              <LinearGradient colors={['#7B0A0A', '#AE020B']} style={{ borderRadius: 6, padding: 6 }}><Clock size={14} color="#FFFFFF" /></LinearGradient>
              {left.days > 0 ? (
                <>
                  <Box v={left.days} l="Days" />
                  <Text className="text-[#7B0A0A] font-bold text-base">:</Text>
                </>
              ) : null}
              <Box v={left.hours} l="Hrs" />
              <Text className="text-[#7B0A0A] font-bold text-base">:</Text>
              <Box v={left.minutes} l="Min" />
              <Text className="text-[#7B0A0A] font-bold text-base">:</Text>
              <Box v={left.seconds} l="Sec" />
            </View>
          </View>
        ) : null}
        <ProductGrid products={deals} isFlashSale />
      </LinearGradient>
    </View>
  );
}
