import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { Edit3 } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useAuthStore } from '../../shared/store/authStore';
import { getChannelParam } from '../../shared/utils/salesChannel';
import { useOffers } from '../../modules/offers/hooks/useOffers';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { MobileHeader } from '../components/MobileHeader';
import {
  HeroCarousel, BrandLogosScroll, OfferCarousel, OfferModal, MobileCategoryGrid, FeaturedVendorsSection,
  AnimatedBanner, NewArrivalsSection, DailyDealsSection, ProductGrid, SectionHeader, useOpenLink,
} from './HomeSections';
import { normalizeProduct, normalizeVendor, normalizeBrand, toNumber, normalizeId } from './catalog';

/**
 * Port of UserApp/pages/Home.jsx: the storefront home (hero banners, brands,
 * offers, categories, Source Now, best sellers, refurbished, promos, new
 * arrivals, most popular, daily deals, flash sale, trending) built from
 * /products, /vendors/all, /brands/all and /banners; `?category=<id>` shows a
 * category's own page; business buyers get the B2B home.
 */
// The web's built-in hero slides, shown when the admin has set none (data/hero/slide1-4).
const DEFAULT_HERO_SLIDES = [
  { id: 'default-1', image: require('../../assets/hero/slide1.jpg') },
  { id: 'default-2', image: require('../../assets/hero/slide2.jpg') },
  { id: 'default-3', image: require('../../assets/hero/slide3.jpg') },
  { id: 'default-4', image: require('../../assets/hero/slide4.jpg') },
];
const REFURB_SLIDE = { id: 'refurbished-promo-slide', image: require('../../assets/hero/slide3.jpg'), link: '/refurbished-categories', title: 'Save up to 50% on Certified Refurbished Products' };

const asList = (v) => (Array.isArray(v) ? v : []);
const data = (res) => (res && typeof res === 'object' && Object.prototype.hasOwnProperty.call(res, 'data') ? res.data : res);

const KNOWN = ['/', '/home', '/search', '/offers', '/daily-deals', '/flash-sale', '/new-arrivals', '/categories', '/category/', '/brand/', '/seller/', '/product/', '/sale/', '/track-order/'];
const resolveBannerLink = (b) => {
  const c = String(b?.linkUrl || b?.link || b?.url || '').trim();
  if (!c) return '';
  if (/^https?:\/\//i.test(c)) return c;
  const path = c.split('?')[0].split('#')[0];
  return c.startsWith('/') && KNOWN.some((k) => (k.endsWith('/') ? path.startsWith(k) && path.length > k.length : path === k)) ? c : '';
};

const deriveDailyDeals = (products) => {
  const merged = [
    ...products.filter((p) => p.flashSale),
    ...products.filter((p) => p.originalPrice !== undefined && toNumber(p.originalPrice) > toNumber(p.price) && !p.flashSale),
  ];
  return merged.filter((p, i, a) => i === a.findIndex((x) => normalizeId(x.id) === normalizeId(p.id)));
};

export function Home() {
  const navigate = useNavigate();
  const { search } = useLocation();
  const openLink = useOpenLink();
  const { isBusiness } = useBusinessBuyer();
  const { offers } = useOffers();
  const [slides, setSlides] = useState([]);
  const [promoBanners, setPromoBanners] = useState([]);
  const [products, setProducts] = useState([]);
  const [vendors, setVendors] = useState([]);
  const [brands, setBrands] = useState([]);
  const [selectedOffer, setSelectedOffer] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const { categories: allCategories, getCategoryById, getCategoriesByParent, initialize: initCategories } = useCategoryStore();

  useEffect(() => { initCategories(); }, [initCategories]);

  const fetchHomeData = useCallback(async () => {
    try {
      const channel = getChannelParam(useAuthStore.getState().user?.role);
      const [pRes, vRes, bRes, bnRes] = await Promise.allSettled([
        api.get('/products', { params: { page: 1, limit: 200, sort: 'newest', channel } }),
        api.get('/vendors/all', { params: { status: 'approved', page: 1, limit: 50 } }),
        api.get('/brands/all'),
        api.get('/banners'),
      ]);
      if (pRes.status === 'fulfilled') setProducts(asList(data(pRes.value)?.products).map(normalizeProduct).filter((p) => p.id && p.isActive !== false));
      if (vRes.status === 'fulfilled') setVendors(asList(data(vRes.value)?.vendors).map(normalizeVendor).filter((v) => v.id));
      if (bRes.status === 'fulfilled') setBrands(asList(data(bRes.value)).map(normalizeBrand).filter((b) => b.id));
      if (bnRes.status === 'fulfilled') {
        const all = asList(data(bnRes.value)).filter((b) => b?.image && b?.isActive !== false);
        const byOrder = (a, b) => toNumber(a.order) - toNumber(b.order);
        setSlides(all.filter((b) => ['home_slider', 'hero'].includes(String(b?.type || ''))).sort(byOrder)
          .map((b, i) => ({ id: normalizeId(b._id || b.id || `home-slide-${i}`), image: b.image, link: resolveBannerLink(b), title: b.title || '' })));
        setPromoBanners(all.filter((b) => String(b?.type || '') === 'promotional').sort(byOrder).map((b, i) => ({
          id: normalizeId(b._id || b.id || `promo-banner-${i}`),
          title: b.title || 'Special Offer',
          subtitle: b.subtitle || 'Limited Time',
          discount: b.description || 'Shop Now',
          link: resolveBannerLink(b),
          image: b.image,
        })));
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => { fetchHomeData(); }, [fetchHomeData]);

  const onRefresh = async () => {
    setRefreshing(true);
    const ok = await fetchHomeData();
    setRefreshing(false);
    if (!ok) toast.error('Refresh failed. Showing available data.');
  };

  const activeCategoryId = new URLSearchParams(search).get('category');
  const activeCategory = useMemo(() => {
    if (!activeCategoryId) return null;
    return getCategoryById(activeCategoryId)
      || allCategories.find((c) => String(c.id) === String(activeCategoryId) || String(c._id) === String(activeCategoryId))
      || null;
  }, [activeCategoryId, allCategories, getCategoryById]);
  const subcategories = useMemo(() => (activeCategory ? getCategoriesByParent(activeCategory.id) || [] : []), [activeCategory, getCategoriesByParent]);
  const categoryProducts = useMemo(() => {
    if (!activeCategory) return [];
    const matched = products.filter((p) => String(p.categoryId) === String(activeCategory.id));
    if (matched.length) return matched;
    return products.filter((p) => String(p.categoryName || '').toLowerCase().includes(String(activeCategory.name || '').toLowerCase()));
  }, [activeCategory, products]);

  const refurbishedRoots = useMemo(() => {
    const explicit = allCategories.filter((c) => c.isActive !== false && c.isRefurbishedCategory === true);
    if (explicit.length) return explicit;
    const ids = new Set(products.filter((p) => p.isRefurbished || (p.condition && p.condition !== 'brand_new')).map((p) => normalizeId(p.categoryId)));
    return allCategories.filter((c) => c.isActive !== false && ids.has(normalizeId(c.id || c._id)));
  }, [allCategories, products]);

  const newArrivals = useMemo(() => {
    const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const fresh = [...products].filter((p) => p.isNew || (p.createdAt && new Date(p.createdAt).getTime() >= cutoff))
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    return (fresh.length ? fresh : products).slice(0, 10);
  }, [products]);
  const dailyDeals = useMemo(() => deriveDailyDeals(products).slice(0, 5), [products]);
  const mostPopular = useMemo(() => [...products].sort((a, b) => (toNumber(b.reviewCount) - toNumber(a.reviewCount)) || (toNumber(b.rating) - toNumber(a.rating))).slice(0, 6), [products]);
  const trending = useMemo(() => [...products].sort((a, b) => (toNumber(b.rating) - toNumber(a.rating)) || (toNumber(b.reviewCount) - toNumber(a.reviewCount))).slice(0, 6), [products]);
  const flashSale = useMemo(() => products.filter((p) => p.flashSale).slice(0, 6), [products]);
  const refurbished = useMemo(() => products.filter((p) => p.condition && p.condition !== 'brand_new').slice(0, 5), [products]);
  const topVendors = useMemo(() => [...vendors].filter((v) => v.status === 'approved').sort((a, b) => toNumber(b.rating) - toNumber(a.rating)).slice(0, 10), [vendors]);
  const topBrands = useMemo(() => brands.slice(0, 10), [brands]);
  const heroSlides = useMemo(() => [...(slides.length ? slides : DEFAULT_HERO_SLIDES), REFURB_SLIDE], [slides]);

  if (isBusiness) {
    const { B2BHome } = require('./B2BHome');
    return (
      <B2BHome
        computedBrands={topBrands}
        computedVendors={topVendors}
        computedNewArrivals={newArrivals}
        computedMostPopular={mostPopular}
        computedDailyDeals={dailyDeals}
        computedRefurbished={refurbished}
        computedFlashSale={flashSale}
        computedTrending={trending}
        offers={offers}
        promoBanners={promoBanners}
        setSelectedHomeOffer={setSelectedOffer}
        refreshing={refreshing}
        onRefresh={onRefresh}
      />
    );
  }

  return (
    <View className="flex-1 bg-white dark:bg-black">
      <MobileHeader />
      <ScrollView
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={['#7B0A0A']} />}
        contentContainerStyle={{ paddingBottom: 16 }}
      >
        {activeCategoryId && activeCategory ? (
          <View className="bg-gray-50 dark:bg-black pb-8">
            <View className="px-2.5 pt-3.5">
              <View className="rounded-2xl overflow-hidden aspect-[16/9]">
                <Img src={activeCategory.image} style={{ width: '100%', height: '100%' }} fallback={<View className="flex-1 bg-[#7B0A0A]" />} />
                <LinearGradient colors={['rgba(0,0,0,0.6)', 'transparent']} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, justifyContent: 'center', paddingHorizontal: 24 }}>
                  <Text className="text-[10px] uppercase tracking-wider font-extrabold text-yellow-400 mb-1">Special Offer</Text>
                  <Text className="text-xl font-black text-white leading-tight">{`${activeCategory.name} Sale`}</Text>
                  <Text className="text-xs text-white/90 font-medium mt-1">Limited time picks!</Text>
                </LinearGradient>
              </View>
            </View>
            {subcategories.length ? (
              <View className="px-2.5 py-4">
                <View className="flex-row flex-wrap bg-white dark:bg-zinc-900 p-4 rounded-2xl" style={{ rowGap: 16 }}>
                  {subcategories.map((sub) => (
                    <Pressable key={sub.id} onPress={() => navigate(`/category/${sub.id}`)} style={{ width: '25%' }} className="items-center gap-1.5">
                      <View className="w-14 h-14 rounded-full overflow-hidden border border-gray-100 bg-gray-50">
                        <Img src={sub.image} style={{ width: '100%', height: '100%' }} />
                      </View>
                      <Text numberOfLines={1} className="text-[10px] font-bold text-center text-gray-700 dark:text-zinc-300">{sub.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            <View className="px-2.5 py-2">
              <Text className="text-base font-extrabold text-gray-900 dark:text-white mb-3">Shop for loved ones!</Text>
              {categoryProducts.length === 0 ? (
                <View className="items-center py-12 bg-white dark:bg-zinc-900 rounded-2xl p-6">
                  <Text className="text-5xl mb-3">🛍️</Text>
                  <Text className="font-bold text-gray-800 dark:text-white">No products found</Text>
                  <Text className="text-xs text-gray-500 mt-1">We couldn&apos;t find any items in this category.</Text>
                </View>
              ) : <ProductGrid products={categoryProducts.slice(0, 10)} />}
            </View>
          </View>
        ) : (
          <>
            <View className="px-2.5 pt-3.5 pb-2">
              <HeroCarousel slides={heroSlides} onPress={(s) => openLink(s.link)} />
            </View>
            <BrandLogosScroll brands={topBrands} />
            <View className="py-2"><OfferCarousel offers={offers} onOfferClick={setSelectedOffer} /></View>
            <MobileCategoryGrid />
            <View className="px-2.5 py-2">
              <Pressable onPress={() => navigate('/product-request/new')} className="rounded-xl overflow-hidden active:opacity-90">
                <LinearGradient colors={['#9B1C1C', '#7B0A0A', '#4C0505']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingVertical: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                  <Edit3 size={16} color="#FFFFFF" />
                  <Text className="text-white font-bold text-sm tracking-wide">Source Now</Text>
                </LinearGradient>
              </Pressable>
            </View>
            <FeaturedVendorsSection vendors={topVendors} />
            {refurbishedRoots.length ? (
              <View className="px-2.5 py-4 my-4 border-t border-b border-gray-100 dark:border-gray-900 bg-cyan-50/20">
                <View className="flex-row items-center justify-between gap-4 mb-4">
                  <View className="flex-1">
                    <Text numberOfLines={1} className="text-xl font-black text-[#B91C1C]">Refurbished & Renewed Deals</Text>
                    <Text numberOfLines={1} className="text-xs text-gray-500">Certified products in like-new condition with full warranty</Text>
                  </View>
                  <Text onPress={() => navigate('/refurbished-categories')} className="text-sm text-[#7B0A0A] dark:text-[#FF4D4D] font-bold">View All</Text>
                </View>
                <View className="flex-row flex-wrap bg-white dark:bg-zinc-900 p-4 rounded-2xl" style={{ rowGap: 16 }}>
                  {refurbishedRoots.map((cat) => (
                    <Pressable key={cat.id || cat._id} onPress={() => navigate(`/refurbished-categories?category=${cat.id || cat._id}`)} style={{ width: '25%' }} className="items-center gap-2">
                      <View className="w-14 h-14 rounded-2xl overflow-hidden border border-gray-100 bg-gray-50 items-center justify-center">
                        {cat.image ? <Img src={cat.image} style={{ width: '100%', height: '100%' }} /> : <Text className="text-xs font-bold text-gray-400">{cat.name?.charAt(0)}</Text>}
                      </View>
                      <Text numberOfLines={1} className="text-[10px] font-bold text-center text-gray-700 dark:text-gray-300">{cat.name}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}
            <AnimatedBanner banners={promoBanners} />
            <NewArrivalsSection products={newArrivals} />
            {mostPopular.length ? (
              <View className="px-2.5 py-4">
                <SectionHeader title="Most " accent="Popular" to="/search" />
                <ProductGrid products={mostPopular} />
              </View>
            ) : null}
            <DailyDealsSection products={dailyDeals} />
            {flashSale.length ? (
              <LinearGradient colors={['#FEF2F2', '#FFF7ED']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingHorizontal: 10, paddingVertical: 16 }}>
                <SectionHeader title="Flash Sale" subtitle="Limited time offers" to="/flash-sale" />
                <ProductGrid products={flashSale} isFlashSale />
              </LinearGradient>
            ) : null}
            {trending.length ? (
              <View className="px-2.5 py-4">
                <SectionHeader title="Trending Now" to="/search" />
                <ProductGrid products={trending} />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
      <OfferModal isOpen={!!selectedOffer} onClose={() => setSelectedOffer(null)} offer={selectedOffer} />
    </View>
  );
}

export default Home;
