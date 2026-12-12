import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { ArrowLeft, Filter, CheckCircle, Star, Clock, MapPin, MessageSquare, ShoppingBag, Search } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { useSafeBack } from '../../shared/hooks/useSafeBack';
import { Text } from '../../kit/Text';
import { Screen, imageUri } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';
import { useAuthStore } from '../../shared/store/authStore';
import { useB2bStore } from '../../shared/store/b2bStore';
import { normalizeProduct, normalizeVendor } from '../home/catalog';
import { ProductFeed, ViewToggle, PriceRatingFilters, applyPriceRating } from './ProductFeed';

const NO_FILTERS = { minPrice: '', maxPrice: '', minRating: '' };

/**
 * Port of Vendor/components/settings/StorefrontPreview.jsx: the seller header
 * customers see (theme colours, banner, logo, tagline, business details).
 */
export function StorefrontPreview({ vendor, rating = 0, productCount = null, children }) {
  const sp = vendor?.storeProfile || {};
  const theme = sp.theme || {};
  const primary = theme.primaryColor || '#7B0A0A';
  const accent = theme.accentColor || '#F59E0B';
  const b = sp.business || {};
  const name = vendor?.storeName || vendor?.name || '';
  const Row = ({ k, children: v, icon }) => (
    <View className="flex-row justify-between gap-3">
      <View className="flex-row items-center gap-1">{icon}<Text className="text-sm text-gray-500">{k}</Text></View>
      <View className="flex-1 items-end">{v}</View>
    </View>
  );
  return (
    <View className="rounded-2xl overflow-hidden border border-gray-200 bg-white">
      {sp.bannerUrl
        ? <Image source={{ uri: imageUri(sp.bannerUrl) }} style={{ width: '100%', height: 112 }} resizeMode="cover" />
        : <LinearGradient colors={[primary, accent]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: '100%', height: 112 }} />}
      <View className="px-4 pb-4">
        <View style={{ marginTop: -40 }}>
          <View className="w-20 h-20 rounded-full bg-white p-1 overflow-hidden" style={{ borderWidth: 3, borderColor: accent }}>
            {vendor?.storeLogo ? <Image source={{ uri: imageUri(vendor.storeLogo) }} style={{ width: '100%', height: '100%', borderRadius: 999 }} /> : (
              <View className="w-full h-full rounded-full items-center justify-center" style={{ backgroundColor: primary }}><Text className="text-2xl font-bold text-white">{name.charAt(0).toUpperCase()}</Text></View>
            )}
          </View>
        </View>
        <View className="mt-2 flex-row items-center gap-1.5">
          <Text className="text-lg font-bold" style={{ color: primary }}>{name}</Text>
          {vendor?.isVerified ? <CheckCircle size={14} color="#3B82F6" /> : null}
        </View>
        {sp.tagline ? <Text className="text-sm text-gray-600">{sp.tagline}</Text> : null}
        <View className="mt-2 flex-row flex-wrap items-center gap-x-4 gap-y-1">
          {rating > 0 ? <View className="flex-row items-center gap-1"><Star size={13} color="#EAB308" fill="#EAB308" /><Text className="text-sm text-gray-600">{rating} Ratings</Text></View> : null}
          {productCount !== null ? <Text className="text-sm text-gray-600">{productCount} Products</Text> : null}
          {sp.businessHours ? <View className="flex-row items-center gap-1"><Clock size={13} color="#9CA3AF" /><Text className="text-sm text-gray-600">{sp.businessHours}</Text></View> : null}
        </View>
        {sp.about ? <Text className="mt-3 text-sm text-gray-700">{sp.about}</Text> : null}
        {b.businessName || b.gstNumber || b.address?.text || b.ownerName ? (
          <View className="mt-4 rounded-xl p-3 gap-1.5" style={{ backgroundColor: `${primary}0F` }}>
            {b.businessName ? <Row k="Business"><Text className="text-sm font-medium text-right text-gray-800">{b.businessName}{b.tradeName && b.tradeName !== b.businessName ? ` (${b.tradeName})` : ''}</Text></Row> : null}
            {b.ownerName ? <Row k="Owner"><Text className="text-sm font-medium text-right text-gray-800">{b.ownerName}</Text></Row> : null}
            {b.businessType ? <Row k="Type"><Text className="text-sm text-right text-gray-800">{b.businessType}</Text></Row> : null}
            {b.gstNumber ? <Row k="GST No."><View className="flex-row items-center gap-1"><Text className="text-sm font-mono font-medium text-gray-800">{b.gstNumber}</Text>{b.gstVerified ? <CheckCircle size={13} color="#16A34A" /> : null}</View></Row> : null}
            {b.address?.text ? <Row k="Address" icon={<MapPin size={12} color="#6B7280" />}><Text className="text-sm text-right text-gray-800">{b.address.text}</Text></Row> : null}
          </View>
        ) : null}
        {children}
      </View>
    </View>
  );
}

/** Port of UserApp/pages/Seller.jsx (/seller/:id). */
export function Seller() {
  const { id } = useParams();
  const navigate = useNavigate();
  const back = useSafeBack('/home');
  const { isAuthenticated, user } = useAuthStore();
  const b2bUserRole = useB2bStore((s) => s.userRole);
  const isB2BUser = user?.role === 'b2bAdmin' || user?.role === 'b2bEmployee' || user?.isEmployee || b2bUserRole === 'business_buyer';
  const vendorId = String(id ?? '').trim();
  const [vendor, setVendor] = useState(null);
  const [all, setAll] = useState([]);
  const [resolving, setResolving] = useState(true);
  const [chatting, setChatting] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [viewMode, setViewMode] = useState('grid');
  const [filters, setFilters] = useState(NO_FILTERS);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!vendorId) { setVendor(null); setAll([]); setResolving(false); return; }
      setResolving(true);
      try {
        const [vRes, pRes] = await Promise.all([api.get(`/vendors/${vendorId}`), api.get(`/vendors/${vendorId}/products`, { params: { page: 1, limit: 100 } })]);
        if (!active) return;
        const vPayload = vRes?.data ?? vRes;
        const pPayload = pRes?.data ?? pRes;
        const items = Array.isArray(pPayload?.products) ? [...pPayload.products] : [];
        const pages = Math.max(1, Number(pPayload?.pages || 1));
        for (let page = 2; page <= pages; page += 1) {
          const next = await api.get(`/vendors/${vendorId}/products`, { params: { page, limit: 100 } });
          const np = next?.data ?? next;
          if (Array.isArray(np?.products)) items.push(...np.products);
        }
        if (!active) return;
        setVendor(vPayload ? normalizeVendor(vPayload) : null);
        setAll(items.map(normalizeProduct));
      } catch { if (active) { setVendor(null); setAll([]); } } finally { if (active) setResolving(false); }
    })();
    return () => { active = false; };
  }, [vendorId]);

  const products = useMemo(() => applyPriceRating(all, filters), [all, filters]);
  const active = filters.minPrice || filters.maxPrice || filters.minRating;

  const chat = async () => {
    if (!isB2BUser || chatting) return;
    if (!isAuthenticated) { toast.error('Please login to chat with the store.'); navigate('/login'); return; }
    try {
      setChatting(true);
      const res = await api.post('/user/chat/vendor/initiate', { vendorId });
      const doc = res?.data?.data || res?.data || res;
      const threadId = doc?._id || doc?.id;
      if (threadId) navigate(`/chat/vendor/${threadId}`); else toast.error('Could not initiate chat. Please try again.');
    } catch (error) { toast.error(error?.response?.data?.message || 'Failed to initiate chat.'); } finally { setChatting(false); }
  };

  if (resolving && !vendor) return <Screen className="bg-gray-50 dark:bg-black items-center justify-center"><Spinner size={30} color="#7B0A0A" /><Text className="text-gray-600 mt-3">Loading seller...</Text></Screen>;
  if (!vendor) {
    return (
      <Screen className="bg-gray-50 dark:bg-black items-center justify-center px-4">
        <Text className="text-xl font-bold text-gray-800 dark:text-white mb-4">Seller Not Found</Text>
        <Pressable onPress={() => navigate('/home')} className="bg-green-600 px-6 py-3 rounded-xl"><Text className="text-white font-semibold">Go Back Home</Text></Pressable>
      </Screen>
    );
  }

  const header = (
    <View className="pb-3">
      <StorefrontPreview vendor={vendor} rating={vendor.rating} productCount={products.length}>
        {isB2BUser ? (
          <Pressable onPress={chat} disabled={chatting} className="mt-3 flex-row items-center justify-center gap-2 px-4 py-2.5 rounded-xl" style={{ backgroundColor: vendor?.storeProfile?.theme?.primaryColor || '#7B0A0A' }}>
            <MessageSquare size={14} color="#FFFFFF" /><Text className="text-white font-bold text-sm">{chatting ? 'Connecting...' : 'Chat with Store'}</Text>
          </Pressable>
        ) : null}
        {/* Vendor-specific SourceNow (same as web Seller.jsx): the request goes to PLE Admin first,
            keeps this vendor's id, and Admin can only allocate it to this vendor. */}
        <View className="mt-3 rounded-xl border border-gray-200 bg-white p-3">
          <Text className="text-sm font-bold text-gray-800">Can't find the product you're looking for?</Text>
          <Text className="text-xs text-gray-500 mt-0.5">Request it from this store. PLE reviews your request and passes it to this vendor.</Text>
          <Pressable
            onPress={() => navigate(`/product-request/new?targetType=Vendor&targetId=${vendorId}&targetName=${encodeURIComponent(vendor.storeName || vendor.name || '')}`)}
            className="mt-2 flex-row items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#7B0A0A]"
            accessibilityLabel="Source Now from this vendor"
            testID="seller-source-now"
          >
            <Search size={14} color="#FFFFFF" /><Text className="text-white font-bold text-sm">Source Now</Text>
          </Pressable>
        </View>
      </StorefrontPreview>
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-3 py-3 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={back} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <Text className="flex-1 text-xl font-bold text-gray-800 dark:text-white" numberOfLines={1}>{vendor.storeName || vendor.name}</Text>
        <ViewToggle viewMode={viewMode} onChange={setViewMode} />
        <Pressable onPress={() => setShowFilters(true)} className="p-2.5 rounded-xl border border-gray-200" accessibilityLabel="Filters"><Filter size={18} color={active ? '#2563EB' : '#4B5563'} /></Pressable>
      </View>
      <ProductFeed
        products={products}
        viewMode={viewMode}
        header={header}
        empty={(
          <View className="items-center py-12">
            <ShoppingBag size={56} color="#D1D5DB" />
            <Text className="text-xl font-bold text-gray-800 dark:text-white mb-2 mt-4">No products found</Text>
            <Text className="text-gray-600 text-center">This seller has no products available at the moment.</Text>
          </View>
        )}
      />
      <PriceRatingFilters open={showFilters} onClose={() => setShowFilters(false)} filters={filters} onChange={(k, v) => setFilters((f) => ({ ...f, [k]: v }))} onClear={() => setFilters(NO_FILTERS)} />
    </Screen>
  );
}

export default Seller;
