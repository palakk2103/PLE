import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Pressable, Share, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft, Heart, Share2, ShoppingBag, CheckCircle, Star, Minus, Plus, Trash2, FileText, BarChart2,
  Layers,
} from 'lucide-react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useLocation, useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { TextField } from '../../kit/form';
import { useCartStore, useUIStore } from '../../shared/store/useStore';
import { useWishlistStore } from '../../shared/store/wishlistStore';
import { useReviewsStore } from '../../shared/store/reviewsStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useLoyaltyStore } from '../../shared/store/loyaltyStore';
import { useCompareStore, MAX_COMPARE } from '../../shared/store/compareStore';
import { formatPrice, unitLabel } from '../../shared/utils/helpers';
import { getVariantSignature } from '../../shared/utils/variant';
import { hasSpecContent } from '../../shared/utils/productSpecs';
import { useBusinessBuyer } from '../../modules/UserApp/hooks/useBusinessBuyer';
import { useOffers } from '../../modules/offers/hooks/useOffers';
import Badge from '../../shared/components/Badge';
import { CompareToggle } from '../../shared/components/ProductCard';
import { OfferModal, ProductGrid } from '../home/HomeSections';
import { OfferCard } from '../account/ProfileParts';
import { B2BRequestQuoteModal } from '../b2b/B2BRequestQuoteModal';
import {
  ImageGallery, VariantSelector, ProductInformationSection, ReviewForm, ReviewPhotos, B2BBulkQuantitySelector,
  B2BStockAvailability, B2BNotifyMe, B2BProductDetailSections, ConsumerRFQModal, ProductEnquiryModal,
} from './ProductParts';
import { WEB_ORIGIN } from '../../config';

const entriesOf = (v) => (!v ? [] : v instanceof Map ? Array.from(v.entries()) : Object.entries(v || {}));
const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : null; };

/** Price of the chosen variant (web: resolveVariantPrice). */
function resolveVariantPrice(product, sel) {
  const base = Number(product?.price) || 0;
  if (!sel || !product?.variants?.prices) return base;
  const entries = entriesOf(product.variants.prices);
  const key = getVariantSignature(sel || {});
  if (key) {
    const hit = entries.find(([k]) => String(k).trim() === key) || entries.find(([k]) => String(k).trim().toLowerCase() === key.toLowerCase());
    if (hit && num(hit[1]) !== null) return num(hit[1]);
  }
  const size = String(sel.size || '').trim().toLowerCase();
  const color = String(sel.color || '').trim().toLowerCase();
  const candidates = [`${size}|${color}`, `${size}-${color}`, `${size}_${color}`, `${size}:${color}`, size && !color ? size : null, color && !size ? color : null].filter(Boolean);
  for (const c of candidates) {
    const hit = entries.find(([k]) => String(k).trim() === c) || entries.find(([k]) => String(k).trim().toLowerCase() === c);
    if (hit && num(hit[1]) !== null) return num(hit[1]);
  }
  return base;
}

const isMongoId = (v) => /^[a-fA-F0-9]{24}$/.test(String(v || ''));

function normalizeProduct(raw) {
  if (!raw) return null;
  const vendorObj = raw?.vendor && typeof raw.vendor === 'object' ? raw.vendor : raw?.vendorId && typeof raw.vendorId === 'object' ? raw.vendorId : null;
  const brandObj = raw?.brand && typeof raw.brand === 'object' ? raw.brand : raw?.brandId && typeof raw.brandId === 'object' ? raw.brandId : null;
  const categoryObj = raw?.category && typeof raw.category === 'object' ? raw.category : raw?.categoryId && typeof raw.categoryId === 'object' ? raw.categoryId : null;
  const id = String(raw?.id || raw?._id || '').trim();
  if (!id) return null;
  const vendorId = String(vendorObj?._id || vendorObj?.id || raw?.vendorId || '').trim();
  const brandId = String(brandObj?._id || brandObj?.id || raw?.brandId || '').trim();
  const image = raw?.image || raw?.images?.[0] || '';
  return {
    ...raw,
    id,
    _id: id,
    vendorId,
    brandId,
    categoryId: String(categoryObj?._id || categoryObj?.id || raw?.categoryId || '').trim(),
    image,
    images: Array.isArray(raw?.images) ? raw.images.filter(Boolean) : image ? [image] : [],
    price: Number(raw?.price) || 0,
    originalPrice: raw?.originalPrice !== undefined && raw?.originalPrice !== null ? Number(raw.originalPrice) : undefined,
    rating: Number(raw?.rating) || 0,
    reviewCount: Number(raw?.reviewCount) || 0,
    stockQuantity: Number(raw?.stockQuantity) || 0,
    vendorName: raw?.vendorName || vendorObj?.storeName || vendorObj?.name || '',
    brandName: raw?.brandName || brandObj?.name || '',
    categoryName: raw?.categoryName || categoryObj?.name || '',
    vendor: vendorObj ? { ...vendorObj, id: String(vendorObj?.id || vendorObj?._id || vendorId) } : null,
    brand: brandObj ? { ...brandObj, id: String(brandObj?.id || brandObj?._id || brandId) } : null,
    stock: raw?.stock || (Number(raw?.stockQuantity) > 0 ? 'in_stock' : 'out_of_stock'),
    description: String(raw?.description || '').trim(),
  };
}

/** Port of UserApp/pages/ProductDetail.jsx (/product/:id). */
export function ProductDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const insets = useSafeAreaInsets();
  const passed = useMemo(() => normalizeProduct(location.state?.product), [location.state?.product]);
  const [product, setProduct] = useState(passed);
  const [similar, setSimilar] = useState([]);
  const [loading, setLoading] = useState(!passed);
  const [quantity, setQuantity] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [selectedOffer, setSelectedOffer] = useState(null);
  const { offers: productOffers } = useOffers({ productId: product?.id, categoryId: product?.categoryId });
  const { isBusiness: rawIsBusiness, getWholesaleSpecs, getWholesalePriceForQty } = useBusinessBuyer();
  const isBusiness = useMemo(() => {
    if (!product) return rawIsBusiness;
    const channel = product.salesChannel || (product.b2bEnabled ? 'BOTH' : 'B2C');
    if (channel === 'B2C') return false;
    if (channel === 'B2B') return true;
    return rawIsBusiness;
  }, [product, rawIsBusiness]);
  const { rules: loyaltyConfig, fetchConfig } = useLoyaltyStore();
  useEffect(() => { fetchConfig(); }, [fetchConfig]);

  const [quoteOpen, setQuoteOpen] = useState(false);
  // Multi-item RFQ (§3): collect catalogue products in the server-side RFQ cart shared with the web app.
  const [addingToRfqCart, setAddingToRfqCart] = useState(false);
  const addToRfqCart = async () => {
    if (!isMongoId(product?.id)) { toast.error('This product cannot be added to an RFQ.'); return; }
    setAddingToRfqCart(true);
    try {
      const res = await api.post('/b2b-user/admin/rfq-cart/items', { productId: product.id, quantity: Math.max(1, Number(quantity) || 1) });
      const count = res?.data?.count;
      toast.success(`Added to RFQ cart${count ? ` (${count} product${count === 1 ? '' : 's'})` : ''}. Open B2B Dashboard → Multi-item RFQs to submit.`);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not add to the RFQ cart.');
    } finally {
      setAddingToRfqCart(false);
    }
  };
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const [consumerRfqOpen, setConsumerRfqOpen] = useState(false);
  const [pincode, setPincode] = useState('');
  const [estDelivery, setEstDelivery] = useState(null);
  const [checkedPincode, setCheckedPincode] = useState(false);
  const [checkingPincode, setCheckingPincode] = useState(false);
  const [showAllReviews, setShowAllReviews] = useState(false);
  const [startingEnquiry, setStartingEnquiry] = useState(false);

  const { items, addItem, removeItem } = useCartStore();
  const triggerCartAnimation = useUIStore((s) => s.triggerCartAnimation);
  const { addItem: addToWishlist, removeItem: removeFromWishlist, isInWishlist } = useWishlistStore();
  const { fetchReviews, sortReviews, addReview } = useReviewsStore();
  const { user, isAuthenticated } = useAuthStore();
  const compareSelected = useCompareStore((s) => s.items.some((i) => i.id === String(product?.id || '')));
  const compareAdd = useCompareStore((s) => s.add);
  const compareRemove = useCompareStore((s) => s.remove);

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.allSettled([api.get(`/products/${id}`), api.get(`/similar/${id}`)]).then(([d, s]) => {
      if (!active) return;
      const resolved = normalizeProduct(d.status === 'fulfilled' ? (d.value?.data ?? d.value) : null) || passed;
      const simPayload = s.status === 'fulfilled' ? (s.value?.data ?? s.value) : null;
      setProduct(resolved);
      setSimilar(Array.isArray(simPayload) ? simPayload.map(normalizeProduct).filter((p) => p?.id && String(p.id) !== String(resolved?.id || '')).slice(0, 5) : []);
      setLoading(false);
    });
    return () => { active = false; };
  }, [id, passed]);

  useEffect(() => {
    if (product?.variants?.defaultSelection && typeof product.variants.defaultSelection === 'object') setSelectedVariant(product.variants.defaultSelection);
    else if (product?.variants?.defaultVariant) setSelectedVariant(product.variants.defaultVariant);
    else setSelectedVariant({});
  }, [product]);

  useEffect(() => { if (product?.id) fetchReviews(product.id, { sort: 'newest', limit: 50 }); }, [product?.id, fetchReviews]);

  useEffect(() => {
    if (product?.id && isBusiness) setQuantity(getWholesaleSpecs(product.id, product.price).moq);
    else setQuantity(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product?.id, isBusiness]);

  const [eligibility, setEligibility] = useState(null);
  const loadEligibility = useCallback(async () => {
    if (!isAuthenticated || !user?.id || !isMongoId(product?.id)) { setEligibility(null); return; }
    try {
      const res = await api.get(`/user/reviews/eligibility/${product.id}`);
      setEligibility(res?.data ?? res ?? null);
    } catch { setEligibility(null); }
  }, [isAuthenticated, user?.id, product?.id]);
  useEffect(() => { loadEligibility(); }, [loadEligibility]);
  const eligibleOrderId = eligibility?.eligible ? eligibility.orderId : null;

  const productImages = useMemo(() => {
    if (!product) return [];
    const key = getVariantSignature(selectedVariant || {});
    const variantImage = String(product?.variants?.imageMap?.[key] || '').trim();
    const imgs = product.images?.length ? product.images.filter(Boolean) : product.image ? [product.image] : [];
    return variantImage ? [variantImage, ...imgs.filter((i) => i !== variantImage)] : imgs;
  }, [product, selectedVariant]);
  const currentPrice = useMemo(() => resolveVariantPrice(product, selectedVariant), [product, selectedVariant]);
  const activePrice = useMemo(() => (isBusiness && product?.id ? getWholesalePriceForQty(product.id, currentPrice, quantity) : currentPrice),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [product?.id, currentPrice, quantity, isBusiness]);
  const variantStock = useMemo(() => {
    const v = Number(product?.variants?.stockMap?.[getVariantSignature(selectedVariant || {})]);
    return Number.isFinite(v) ? Math.max(0, v) : Number(product?.stockQuantity || 0);
  }, [product, selectedVariant]);
  const faqs = useMemo(() => (Array.isArray(product?.faqs) ? product.faqs.map((f) => ({ question: String(f?.question || '').trim(), answer: String(f?.answer || '').trim() })).filter((f) => f.question && f.answer) : []), [product?.faqs]);
  const reviews = product ? sortReviews(product.id, 'newest') : [];

  const isFavorite = product ? isInWishlist(product.id) : false;
  const sig = getVariantSignature(selectedVariant || {});
  const isInCart = product ? items.some((i) => String(i.id) === String(product.id) && getVariantSignature(i.variant || {}) === sig) : false;
  const vendor = product?.vendor?.id ? product.vendor : null;
  const brand = product?.brand?.id ? product.brand : null;
  const outOfStock = product?.stock === 'out_of_stock';

  const checkDelivery = async () => {
    const pin = pincode.trim();
    if (!/^\d{6}$/.test(pin)) { toast.error('Please enter a valid 6-digit pincode'); return; }
    if (!isMongoId(product?.id)) { toast.error('Delivery check is not available for this product.'); return; }
    setCheckingPincode(true);
    try {
      const res = await api.get(`/products/${product.id}/delivery-check`, { params: { pincode: pin, quantity: Math.max(1, Number(quantity) || 1) } });
      setEstDelivery(res?.data || null);
      setCheckedPincode(true);
    } catch {
      setEstDelivery(null);
      setCheckedPincode(false);
    } finally {
      setCheckingPincode(false);
    }
  };

  const handleEnquiry = async () => {
    if (!isAuthenticated) { toast.error('Please sign in or create an account to send inquiries.'); return; }
    if (!isMongoId(product?.id)) { setEnquiryOpen(true); return; }
    if (startingEnquiry) return;
    setStartingEnquiry(true);
    try {
      const res = await api.post('/user/chat/vendor/enquire', { productId: product.id, variant: selectedVariant && Object.keys(selectedVariant).length ? selectedVariant : undefined });
      const threadId = res?.data?.thread?._id;
      if (!threadId) throw new Error('Could not open the chat.');
      navigate(`/chat/vendor/${threadId}`);
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Could not start the chat. Please try again.');
    } finally {
      setStartingEnquiry(false);
    }
  };

  const handleAddToCart = () => {
    if (!product) return;
    if (!isAuthenticated) { toast.error('Please sign in or create an account to purchase items.'); return; }
    if (outOfStock) { toast.error('Product is out of stock'); return; }
    const v = product.variants || {};
    const hasVariants = v.sizes?.length || v.colors?.length || v.attributes?.length;
    if (hasVariants && (!selectedVariant || !Object.keys(selectedVariant).length)) { toast.error('Please select a variant option (size, color, etc.) first!'); return; }
    const axes = Array.isArray(v.attributes) ? v.attributes.filter((a) => a?.values?.length) : [];
    const missingAxis = axes.some((a) => !String(selectedVariant?.[a.name] || selectedVariant?.[String(a.name || '').toLowerCase().replace(/\s+/g, '_')] || '').trim());
    if (missingAxis || (v.sizes?.length && !String(selectedVariant?.size || '').trim()) || (v.colors?.length && !String(selectedVariant?.color || '').trim())) {
      toast.error('Please select required variant options');
      return;
    }
    const base = resolveVariantPrice(product, selectedVariant);
    const finalPrice = isBusiness ? getWholesalePriceForQty(product.id, base, quantity) : base;
    if (variantStock <= 0) { toast.error('Selected variant is out of stock'); return; }
    if (quantity > variantStock) { toast.error(`Only ${variantStock} item(s) available for selected variant`); return; }
    if (isBusiness) {
      const { moq } = getWholesaleSpecs(product.id, product.price);
      if (quantity < moq) { toast.error(`Minimum order quantity is ${moq} ${unitLabel(product.unit, true)}`); setQuantity(moq); return; }
    }
    const gst = product.gstRate !== undefined ? Number(product.gstRate) : (product.taxRate !== undefined ? Number(product.taxRate) : 18);
    const added = addItem({
      id: product.id, name: product.name, price: finalPrice, b2bBasePrice: isBusiness ? base : undefined, image: product.image, unit: product.unit,
      quantity, variant: selectedVariant, stockQuantity: variantStock, vendorId: product.vendorId, vendorName: vendor?.storeName || vendor?.name || product.vendorName,
      gstRate: gst, taxRate: gst, taxIncluded: Boolean(product.taxIncluded),
    });
    if (!added) return;
    triggerCartAnimation?.();
    toast.success('Added to cart!');
  };

  const handleFavorite = () => {
    if (!product) return;
    if (!isAuthenticated) { toast.error('Please sign in or create an account to use the wishlist.'); return; }
    if (isFavorite) { removeFromWishlist(product.id); toast.success('Removed from wishlist'); return; }
    if (addToWishlist({ id: product.id, name: product.name, price: product.price, image: product.image })) toast.success('Added to wishlist');
  };

  const changeQty = (d) => {
    const next = quantity + d;
    if (next >= 1 && next <= (variantStock || 10)) setQuantity(next);
  };

  const submitReview = async (data) => {
    if (!eligibleOrderId) { toast.error('You can review only after this product is delivered'); return false; }
    const ok = await addReview(product.id, { ...data, orderId: eligibleOrderId });
    if (!ok) { toast.error('Unable to submit review'); return false; }
    await fetchReviews(product.id, { sort: 'newest', limit: 50 });
    setEligibility((p) => ({ ...(p || {}), eligible: false, alreadyReviewed: true, reviewStatus: 'pending' }));
    return true;
  };

  const toggleCompare = () => {
    const pid = String(product.id);
    if (compareSelected) { compareRemove(pid); toast.success('Removed from compare'); return; }
    const res = compareAdd(product);
    if (res.ok) toast.success('Added to compare');
    else if (res.reason === 'full') toast.error(`You can compare up to ${MAX_COMPARE} products. Remove one first.`);
    else toast.error('This product cannot be compared.');
  };

  if (loading && !product) {
    return <Screen><View className="flex-1 items-center justify-center"><Spinner size={36} color="#7B0A0A" /></View></Screen>;
  }
  if (!product) {
    return (
      <Screen>
        <View className="flex-1 items-center justify-center px-6">
          <Text className="text-xl font-bold text-gray-800 mb-2">Product not found</Text>
          <Text className="text-gray-500 text-center mb-6">This product may have been removed or is no longer available.</Text>
          <Pressable onPress={() => navigate('/home', { reset: true })} className="px-6 py-3 rounded-xl bg-[#7B0A0A]"><Text className="text-white font-bold">Go Home</Text></Pressable>
        </View>
      </Screen>
    );
  }

  const discountPct = product.originalPrice ? Math.round(((product.originalPrice - currentPrice) / product.originalPrice) * 100) : 0;
  const gradient = outOfStock ? ['#D1D5DB', '#D1D5DB'] : ['#9B1C1C', '#7B0A0A', '#4C0505'];

  return (
    <Screen>
      <KeyboardAwareScrollView bottomOffset={90} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}>
        <View className="px-4 pt-2 mb-2 flex-row items-center">
          <Pressable onPress={() => navigate(-1)} className="flex-row items-center gap-2 py-1">
            <View className="p-2 rounded-full"><ArrowLeft size={20} color="#4B5563" /></View>
            <Text className="font-medium text-gray-600">Back</Text>
          </Pressable>
        </View>

        <View className="px-4 py-2">
          <ImageGallery images={productImages} productName={product.name} />
          <View className="absolute top-4 right-6 gap-2.5 z-30">
            <View className="w-10 h-10 rounded-full bg-white/90 border border-gray-200 items-center justify-center"><CompareToggle product={product} /></View>
            <Pressable onPress={handleFavorite} className={`w-10 h-10 rounded-full items-center justify-center border ${isFavorite ? 'bg-red-50 border-red-200' : 'bg-white/90 border-gray-200'}`}>
              <Heart size={18} color={isFavorite ? '#DC2626' : '#374151'} fill={isFavorite ? '#DC2626' : 'transparent'} />
            </Pressable>
            <Pressable onPress={() => Share.share({ title: product.name, message: `Check out ${product.name}\n${WEB_ORIGIN}/product/${product.id}` }).catch(() => {})} className="w-10 h-10 rounded-full bg-white/90 border border-gray-200 items-center justify-center">
              <Share2 size={17} color="#374151" />
            </Pressable>
          </View>
          {isMongoId(product.id) ? (
            <Pressable onPress={toggleCompare} className={`mt-3 flex-row items-center justify-center gap-2 px-4 py-2 rounded-xl border ${compareSelected ? 'bg-[#7B0A0A] border-[#7B0A0A]' : 'bg-white border-gray-300'}`}>
              <BarChart2 size={15} color={compareSelected ? '#FFFFFF' : '#374151'} />
              <Text className={`text-sm font-semibold ${compareSelected ? 'text-white' : 'text-gray-700'}`}>{compareSelected ? 'Added to compare' : 'Compare'}</Text>
            </Pressable>
          ) : null}
          {product.flashSale ? <View className="mt-3 items-center"><Badge variant="flash">Flash Sale - Limited Time Offer</Badge></View> : null}
        </View>

        <View className="px-4 py-4 gap-6">
          <View>
            {vendor ? (
              <Pressable onPress={() => navigate(`/seller/${vendor.id}`)} className="self-start flex-row items-center gap-3 px-4 py-2 bg-gray-50 rounded-full border border-gray-100 mb-4">
                {vendor.storeLogo ? <Image source={{ uri: imageUri(vendor.storeLogo) }} className="w-6 h-6 rounded-full" /> : (
                  <View className="w-6 h-6 rounded-full bg-primary-500 items-center justify-center"><ShoppingBag size={11} color="#FFFFFF" /></View>
                )}
                <Text className="font-medium text-sm text-gray-800">{vendor.storeName || vendor.name}</Text>
                {vendor.isVerified ? <CheckCircle size={13} color="#10B981" /> : null}
                <Text className="text-gray-400">-&gt;</Text>
              </Pressable>
            ) : null}
            {brand ? (
              <Pressable onPress={() => navigate(`/brand/${brand.id}`)} className="self-start flex-row items-center gap-3 px-4 py-2 bg-gray-50 rounded-full border border-gray-100 mb-4">
                {brand.logo ? <Image source={{ uri: imageUri(brand.logo) }} className="w-6 h-6 rounded-full" /> : null}
                <Text className="font-medium text-sm text-gray-800">{brand.name}</Text>
                <Text className="text-gray-400">-&gt;</Text>
              </Pressable>
            ) : null}
            {product.condition && product.condition !== 'brand_new' ? (
              <View className="mb-4"><Badge variant={product.condition === 'open_box' ? 'open-box' : product.condition} textClassName="uppercase font-extrabold tracking-wider">Certified {product.condition.replace('_', ' ')}</Badge></View>
            ) : null}
            <Text className="text-2xl font-extrabold text-gray-900 dark:text-white mb-1">{product.name}</Text>
            {product.unit ? <Text className="text-sm font-semibold text-gray-500 mb-3">{product.unit}</Text> : null}
            {product.rating ? (
              <View className="flex-row items-center gap-3 mb-6">
                <View className="flex-row items-center gap-1 bg-yellow-50 px-2 py-1 rounded-lg border border-yellow-100"><Text className="font-bold text-yellow-700">{product.rating}</Text><Star size={13} color="#EAB308" fill="#EAB308" /></View>
                <Text className="text-gray-500 text-sm font-medium">{product.reviewCount || 0} Reviews</Text>
                <Text className="text-gray-300">|</Text>
                <View className="bg-green-50 px-2 py-1 rounded-lg"><Text className="text-green-600 text-sm font-medium">{product.stock === 'in_stock' ? 'In Stock' : product.stock === 'low_stock' ? 'Low Stock' : 'Out of Stock'}</Text></View>
              </View>
            ) : null}

            <View className="bg-gray-50 dark:bg-zinc-900 rounded-2xl p-5 mb-6 border border-gray-100 dark:border-zinc-800">
              <View className="flex-row items-end flex-wrap gap-2 mb-2">
                <Text className="text-3xl font-extrabold text-gray-900 dark:text-white">{formatPrice(activePrice)}</Text>
                {product.unit ? <Text className="text-base text-gray-500 font-medium mb-1">/ {product.unit}</Text> : null}
                {product.originalPrice || (isBusiness && currentPrice !== activePrice) ? (
                  <Text className="text-lg text-gray-400 line-through font-medium mb-1">{formatPrice(isBusiness ? currentPrice : product.originalPrice)}</Text>
                ) : null}
              </View>
              {isBusiness ? (
                <View className="flex-row items-center gap-2 flex-wrap">
                  <View className="bg-primary-100 px-3 py-1 rounded-full"><Text className="text-primary-700 font-bold">Wholesale Price</Text></View>
                  {currentPrice > activePrice ? <Text className="text-sm text-gray-500 font-medium">(Saved {Math.round(((currentPrice - activePrice) / currentPrice) * 100)}% based on quantity)</Text> : null}
                </View>
              ) : product.originalPrice ? (
                <View className="flex-row items-center gap-2">
                  <View className="bg-accent-50 px-3 py-1 rounded-full"><Text className="text-accent-600 font-bold">{discountPct}% OFF</Text></View>
                  <Text className="text-sm text-gray-500">Best price guaranteed</Text>
                </View>
              ) : null}
              {!isBusiness && loyaltyConfig?.enabled ? (
                <View className="mt-4 pt-3 border-t border-gray-200/60 flex-row items-center gap-2">
                  <View className="w-2 h-2 rounded-full bg-emerald-500" />
                  <Text className="text-sm text-gray-600">Buy this product & earn <Text className="font-extrabold text-emerald-700">{Math.floor((activePrice / (loyaltyConfig.purchaseAmountUnit || 100)) * (loyaltyConfig.purchaseToPointsRatio || 5))}</Text> Loyalty Points</Text>
                </View>
              ) : null}
            </View>

            {isBusiness ? <B2BStockAvailability product={product} stockQuantity={variantStock} /> : null}
            {outOfStock && isBusiness ? <B2BNotifyMe product={product} isBusiness={isBusiness} /> : null}

            {product.condition && product.condition !== 'brand_new' ? (
              <View className="bg-white dark:bg-zinc-900 rounded-2xl p-5 mb-6 border border-gray-100 gap-4">
                <Text className="text-lg font-bold text-gray-900 dark:text-white border-b border-gray-100 pb-3">Product Condition & Inspection Report</Text>
                <View className="flex-row gap-3">
                  {[['Cosmetic Grade', `Grade ${product.refurbishedGrade}`], ['Warranty', product.refurbishedWarrantyDuration || '3 Months'], ['Prior Usage', product.refurbishedUsedDuration || 'N/A']].map(([l, v]) => (
                    <View key={l} className="flex-1 bg-gray-50 rounded-xl p-3 border border-gray-100 items-center">
                      <Text className="text-xs text-gray-500 font-medium mb-1 text-center">{l}</Text>
                      <Text className="text-sm font-bold text-gray-800 text-center">{v}</Text>
                    </View>
                  ))}
                </View>
                {product.refurbishedBatteryHealth ? (
                  <View className="gap-2">
                    <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-700">Battery Capacity Health</Text><Text className="text-xs font-bold text-cyan-600">{product.refurbishedBatteryHealth}%</Text></View>
                    <View className="h-2 w-full bg-gray-100 rounded-full overflow-hidden"><View className="h-full bg-cyan-500" style={{ width: `${product.refurbishedBatteryHealth}%` }} /></View>
                    <Text className="text-[10px] text-gray-400 font-medium">Battery capacity is guaranteed to exceed 80% of original brand-new specification.</Text>
                  </View>
                ) : null}
                <View className="gap-2">
                  <Text className="text-xs font-bold text-gray-700 uppercase tracking-wider">Quality Vetting & Testing Checks</Text>
                  {[product.refurbishedTestingPassed ? 'Diagnostic Testing Passed' : 'Fully Functional', 'Sanitized & Cleaned', product.refurbishedCertified ? 'Certified Refurbished Seals' : 'Quality Inspected', 'Accessories Included'].map((c) => (
                    <Text key={c} className="text-xs text-gray-700"><Text className="text-green-500">✓ </Text>{c}</Text>
                  ))}
                </View>
                {product.refurbishedAccessories?.length ? (
                  <View className="bg-cyan-50/50 rounded-xl p-3 border border-cyan-100">
                    <Text className="text-xs font-bold text-cyan-800 mb-2">Included Accessories:</Text>
                    <View className="flex-row flex-wrap gap-2">{product.refurbishedAccessories.map((a, i) => <View key={`${a}-${i}`} className="bg-white px-2 py-1 rounded-lg"><Text className="text-[10px] text-cyan-700">{a}</Text></View>)}</View>
                  </View>
                ) : null}
                {product.refurbishedCosmeticNotes ? (
                  <View className="bg-orange-50/50 rounded-xl p-3 border border-orange-100">
                    <Text className="text-xs font-bold text-orange-800 mb-1">Cosmetic Assessment Notes:</Text>
                    <Text className="text-xs text-gray-600">{product.refurbishedCosmeticNotes}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>

          <View className="gap-6 border-b border-gray-100 pb-8">
            {product.variants ? <VariantSelector variants={product.variants} onVariantChange={setSelectedVariant} currentPrice={product.price} /> : null}
            {isBusiness ? <B2BBulkQuantitySelector product={product} quantity={quantity} onChange={setQuantity} /> : (
              <View>
                <Text className="text-sm font-bold text-gray-700 mb-3">Quantity</Text>
                <View className="flex-row items-center gap-4">
                  <View className="flex-row items-center bg-gray-100 rounded-xl p-1 border border-gray-200">
                    <Pressable onPress={() => changeQty(-1)} disabled={quantity <= 1} className={`w-10 h-10 items-center justify-center rounded-lg bg-white ${quantity <= 1 ? 'opacity-50' : ''}`}><Minus size={16} color="#374151" /></Pressable>
                    <Text className="w-12 text-center font-bold text-gray-900 text-lg">{quantity}</Text>
                    <Pressable onPress={() => changeQty(1)} disabled={quantity >= (variantStock || 10)} className={`w-10 h-10 items-center justify-center rounded-lg bg-white ${quantity >= (variantStock || 10) ? 'opacity-50' : ''}`}><Plus size={16} color="#374151" /></Pressable>
                  </View>
                  <Text className="text-sm text-gray-500 flex-1">{variantStock} {unitLabel(product.unit, true)} available</Text>
                </View>
              </View>
            )}
          </View>

          <View className="bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 rounded-2xl p-5 gap-3">
            <Text className="text-sm font-extrabold text-gray-800 dark:text-white uppercase tracking-wide">🚚 Check Delivery by Pincode</Text>
            <View className="flex-row gap-2">
              <TextField className="flex-1" value={pincode} onChangeText={(t) => { setPincode(t.replace(/\D/g, '')); setCheckedPincode(false); }} placeholder="Enter 6-digit pincode" keyboardType="number-pad" maxLength={6} onSubmitEditing={checkDelivery} />
              <Pressable onPress={checkDelivery} disabled={checkingPincode} className="px-4 justify-center rounded-xl bg-gray-900"><Text className="text-white text-xs font-bold">{checkingPincode ? 'Checking…' : 'Check'}</Text></Pressable>
            </View>
            {checkedPincode && estDelivery ? (estDelivery.serviceable ? (
              <View className="bg-white rounded-xl p-3 border border-gray-100 gap-1">
                <Text className="font-bold text-green-700 text-xs">✓ Delivery available to {estDelivery.pincode}</Text>
                <Text className="text-xs text-gray-700">Estimated delivery: <Text className="font-semibold text-xs">{estDelivery.estimatedDelivery}</Text></Text>
                <Text className="text-xs text-gray-700">Delivery charge: <Text className="font-semibold text-xs">{Number(estDelivery.shippingCharge) > 0 ? `₹${Number(estDelivery.shippingCharge).toLocaleString('en-IN')}` : 'Free'}</Text></Text>
                <Text className="text-xs text-gray-700">Cash on Delivery: <Text className="font-semibold text-xs">{estDelivery.codAvailable ? 'Available' : 'Not available'}</Text></Text>
                <Text className="text-[10px] text-gray-400">Final charge is confirmed at checkout.</Text>
              </View>
            ) : (
              <View className="bg-red-50 rounded-xl p-3 border border-red-100"><Text className="font-bold text-red-700 text-xs">✗ Sorry, this item cannot be delivered to {estDelivery.pincode} right now.</Text></View>
            )) : (
              <Text className="text-[10.5px] text-gray-400 font-medium">Enter your pincode to see if this item can be delivered to you, the delivery charge and the expected delivery time.</Text>
            )}
          </View>

          {productOffers?.length ? (
            <View className="bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 p-5 gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-extrabold text-gray-800 dark:text-white uppercase tracking-wide">🏷️ Available Offers</Text>
                <Text onPress={() => setSelectedOffer(productOffers[0])} className="text-xs text-primary-600 font-bold">View All Offers</Text>
              </View>
              {productOffers.slice(0, 2).map((o) => <OfferCard key={o.id} offer={o} onViewDetails={setSelectedOffer} />)}
            </View>
          ) : null}

          <View>
            {hasSpecContent(product.specifications) ? (
              <ProductInformationSection specifications={product.specifications} description={product.description} />
            ) : (
              <View>
                <Text className="text-lg font-bold text-gray-900 dark:text-white mb-3">Product Description</Text>
                <Text className="text-sm text-gray-600 leading-relaxed">
                  {product.description || `High-quality ${product.name.toLowerCase()} available in ${String(product.unit || 'piece').toLowerCase()}. This product is carefully selected to ensure the best quality and freshness.`}
                </Text>
              </View>
            )}
            <B2BProductDetailSections product={product} />
            {faqs.length ? (
              <View className="pt-6 gap-3">
                <Text className="text-lg font-bold text-gray-900 dark:text-white">Product FAQs</Text>
                {faqs.map((f, i) => (
                  <View key={`${f.question}-${i}`} className="bg-white dark:bg-zinc-900 border border-gray-100 rounded-xl p-4">
                    <Text className="text-sm font-bold text-gray-800 dark:text-white mb-2">{f.question}</Text>
                    <Text className="text-sm text-gray-600 leading-relaxed">{f.answer}</Text>
                  </View>
                ))}
              </View>
            ) : null}
            {isAuthenticated && isMongoId(product.id) ? (
              <View className="pt-6">
                {eligibleOrderId ? <ReviewForm productId={product.id} onSubmit={submitReview} /> : eligibility?.alreadyReviewed ? (
                  <View className="bg-green-50 border border-green-100 rounded-2xl p-4"><Text className="text-sm text-green-800">{eligibility.reviewStatus === 'approved' ? 'Thanks! You have already reviewed this product.' : 'Thanks! Your review has been submitted and will appear after approval.'}</Text></View>
                ) : (
                  <View className="bg-gray-50 border border-gray-100 rounded-2xl p-4"><Text className="text-sm text-gray-600">Reviews are available after product delivery.</Text></View>
                )}
              </View>
            ) : null}
            {reviews.length ? (
              <View className="pt-6 gap-4">
                <Text className="text-lg font-bold text-gray-900 dark:text-white">Product Reviews ({reviews.length})</Text>
                {(showAllReviews ? reviews : reviews.slice(0, 3)).map((r) => (
                  <View key={r.id} className="bg-white dark:bg-zinc-900 border border-gray-100 rounded-2xl p-5">
                    <View className="flex-row items-start justify-between gap-2">
                      <View className="flex-row items-start gap-3 flex-1">
                        <View className="w-10 h-10 rounded-xl bg-gray-100 items-center justify-center"><Text className="font-bold text-gray-600">{String(r.user || '?').charAt(0)}</Text></View>
                        <View className="flex-1">
                          <View className="flex-row flex-wrap items-center gap-2">
                            <Text className="text-sm font-bold text-gray-900 dark:text-white">{r.user}</Text>
                            <View className={`px-2.5 py-0.5 rounded-full border ${r.reviewerType === 'B2B' ? 'bg-blue-50 border-blue-100' : 'bg-green-50 border-green-100'}`}>
                              <Text className={`text-[10px] font-extrabold uppercase ${r.reviewerType === 'B2B' ? 'text-blue-700' : 'text-green-700'}`}>{r.reviewerType === 'B2B' ? 'Business Buyer Review' : 'Customer Review'}</Text>
                            </View>
                          </View>
                          {r.reviewerType === 'B2B' && r.companyName ? (
                            <Text className="text-xs font-semibold text-gray-600 mt-1">🏢 {r.companyName}{r.verificationStatus === 'Approved' ? '  ✓ Verified Business' : ''}</Text>
                          ) : null}
                          <Text className="text-[11px] text-gray-400 mt-1">{new Date(r.date || r.createdAt).toLocaleDateString()}</Text>
                        </View>
                      </View>
                      <View className="flex-row items-center gap-1 bg-yellow-50 border border-yellow-100 px-2 py-1 rounded-lg"><Text className="font-extrabold text-xs text-yellow-800">{r.rating}</Text><Star size={11} color="#EAB308" fill="#EAB308" /></View>
                    </View>
                    <Text className="text-sm text-gray-700 dark:text-zinc-300 leading-relaxed pl-12 mt-2">{r.comment}</Text>
                    <ReviewPhotos images={r.images} />
                    {r.vendorResponse ? (
                      <View className="mt-3 ml-12 bg-primary-50/50 border border-primary-100 rounded-xl p-3">
                        <Text className="text-xs font-bold text-primary-800 mb-1">Vendor Response</Text>
                        <Text className="text-sm text-primary-900/90 leading-relaxed">{r.vendorResponse}</Text>
                      </View>
                    ) : null}
                  </View>
                ))}
                {reviews.length > 3 ? (
                  <Pressable onPress={() => setShowAllReviews((v) => !v)} className="py-2.5 rounded-xl border border-gray-200 items-center">
                    <Text className="text-sm font-bold text-gray-700">{showAllReviews ? 'Show fewer reviews' : `See all ${reviews.length} reviews`}</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        </View>

        {similar.length ? (
          <View className="px-4 py-8 mt-4 border-t border-gray-100">
            <Text className="text-xl font-bold text-gray-900 dark:text-white mb-6">You May Also Like</Text>
            <ProductGrid products={similar} />
          </View>
        ) : null}
      </KeyboardAwareScrollView>

      <View className="absolute bottom-0 left-0 right-0 bg-white dark:bg-zinc-950 border-t border-gray-100 dark:border-zinc-800 px-4 pt-3" style={{ paddingBottom: 12 + insets.bottom, elevation: 12 }}>
        <View className="flex-row items-center gap-2.5">
          {rawIsBusiness ? (
            <>
              <Pressable onPress={handleEnquiry} disabled={startingEnquiry} className={`h-12 w-12 rounded-xl bg-[#7B0A0A]/10 border border-[#7B0A0A]/20 items-center justify-center ${startingEnquiry ? 'opacity-60' : ''}`} accessibilityLabel="Enquire Now"><FileText size={20} color="#7B0A0A" /></Pressable>
              {isMongoId(product.id) ? (
                <Pressable onPress={addToRfqCart} disabled={addingToRfqCart} className={`h-12 w-12 rounded-xl bg-white border border-dashed border-[#7B0A0A]/40 items-center justify-center ${addingToRfqCart ? 'opacity-60' : ''}`} accessibilityLabel="Add to RFQ cart"><Layers size={20} color="#7B0A0A" /></Pressable>
              ) : null}
              <Pressable onPress={() => setQuoteOpen(true)} className="flex-1 h-12 bg-[#7B0A0A] rounded-xl flex-row items-center justify-center gap-1.5"><FileText size={16} color="#FFFFFF" /><Text className="text-white font-bold text-xs uppercase">Request RFQ</Text></Pressable>
            </>
          ) : null}
          {!rawIsBusiness && isMongoId(product.id) && !outOfStock ? (
            <Pressable onPress={() => { if (!isAuthenticated) { toast.error('Please sign in or create an account to request a quotation.'); return; } setConsumerRfqOpen(true); }}
              className="h-12 w-12 rounded-xl bg-[#7B0A0A]/5 border border-[#7B0A0A]/20 items-center justify-center" accessibilityLabel="Request Quote"><FileText size={20} color="#7B0A0A" /></Pressable>
          ) : null}
          {isInCart ? (
            <View className="flex-1 flex-row items-center gap-2">
              <Pressable onPress={() => navigate('/cart')} className="flex-1 h-12 rounded-xl bg-[#7B0A0A] flex-row items-center justify-center gap-1.5"><ShoppingBag size={16} color="#FFFFFF" /><Text className="text-white font-bold text-xs uppercase">Go to Cart</Text></Pressable>
              <Pressable onPress={() => { removeItem(product.id, selectedVariant || {}); toast.success('Removed from cart!'); }} className="w-12 h-12 rounded-xl bg-red-50 border border-red-100 items-center justify-center" accessibilityLabel="Remove from Cart"><Trash2 size={18} color="#DC2626" /></Pressable>
            </View>
          ) : (
            <Pressable onPress={handleAddToCart} disabled={outOfStock} className="flex-1 h-12 rounded-xl overflow-hidden">
              <LinearGradient colors={gradient} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                <ShoppingBag size={16} color={outOfStock ? '#6B7280' : '#FFFFFF'} />
                <Text className={`font-bold text-xs uppercase ${outOfStock ? 'text-gray-500' : 'text-white'}`}>{outOfStock ? 'Out of Stock' : isBusiness ? 'Add Bulk' : 'Add to Cart'}</Text>
              </LinearGradient>
            </Pressable>
          )}
        </View>
      </View>

      <B2BRequestQuoteModal isOpen={quoteOpen} onClose={() => setQuoteOpen(false)} product={product} />
      {!rawIsBusiness ? <ConsumerRFQModal isOpen={consumerRfqOpen} onClose={() => setConsumerRfqOpen(false)} product={product} /> : null}
      <ProductEnquiryModal isOpen={enquiryOpen} onClose={() => setEnquiryOpen(false)} product={product} />
      <OfferModal isOpen={!!selectedOffer} onClose={() => setSelectedOffer(null)} offer={selectedOffer} />
    </Screen>
  );
}

export default ProductDetail;
