import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import Clipboard from '@react-native-clipboard/clipboard';
import { ArrowLeft, Filter, Award, Gift } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Screen, Img } from '../../kit/web';
import ProductCard from '../../shared/components/ProductCard';
import { useCampaignStore } from '../../shared/store/campaignStore';
import { useProductStore } from '../../shared/store/productStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useWalletStore } from '../../shared/store/walletStore';
import { formatPrice } from '../../shared/utils/helpers';
import { ProductFeed, ViewToggle } from '../catalog/ProductFeed';

const FALLBACK_BANNER = 'https://images.unsplash.com/photo-1605152276897-4f618f831968?w=1200&auto=format&fit=crop&q=80';

/** Port of UserApp/pages/FestivalLandingPage.jsx (/festival-campaign): the running festival campaign. */
export function FestivalLandingPage() {
  const navigate = useNavigate();
  const { campaigns, initialize: initCampaigns } = useCampaignStore();
  const { products, fetchProducts } = useProductStore();
  const { categories, initialize: initCategories } = useCategoryStore();
  const { isAuthenticated, user } = useAuthStore();
  const { balance: walletBalance, fetchWallet } = useWalletStore();
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [viewMode, setViewMode] = useState('grid');
  const [copied, setCopied] = useState(null);

  useEffect(() => { if (isAuthenticated) fetchWallet().catch(() => null); }, [isAuthenticated, fetchWallet]);
  const userWallet = user?.role === 'b2bEmployee' ? (user?.b2bWalletBalance || 0) : (walletBalance || 0);
  const isWalletZero = isAuthenticated && userWallet <= 0;
  useEffect(() => { initCampaigns(); fetchProducts(); initCategories(); }, [initCampaigns, fetchProducts, initCategories]);

  const campaign = useMemo(() => campaigns.find((c) => {
    if (c.type !== 'festival' || !c.isActive) return false;
    const now = new Date();
    return new Date(c.startDate) <= now && new Date(c.endDate) >= now;
  }), [campaigns]);
  const campaignProducts = useMemo(() => {
    if (!campaign?.productIds) return [];
    const ids = campaign.productIds.map(String);
    return products.filter((p) => ids.includes(String(p.id || p._id)));
  }, [campaign, products]);
  const campaignCategories = useMemo(() => {
    const catIds = [...new Set(campaignProducts.map((p) => String(p.categoryId)))].filter(Boolean);
    return categories.filter((c) => catIds.includes(String(c.id || c._id)));
  }, [campaignProducts, categories]);
  const filtered = useMemo(() => (selectedCategory === 'all' ? campaignProducts : campaignProducts.filter((p) => String(p.categoryId) === String(selectedCategory))), [campaignProducts, selectedCategory]);
  const trending = campaignProducts.slice(0, 4);
  // The web shows these two codes for the running festival (FestivalLandingPage.jsx).
  const coupons = useMemo(() => {
    if (!campaign) return [];
    const d = campaign.discountValue || 15;
    return [
      { code: `${campaign.name.toUpperCase().replace(/\s+/g, '')}${d}`, desc: `Flat ${d}% off on all items`, minOrder: 999 },
      { code: 'FESTIVE500', desc: 'Flat ₹500 off on orders above ₹2999', minOrder: 2999 },
    ];
  }, [campaign]);
  const copy = (code) => { Clipboard.setString(code); setCopied(code); toast.success(`Coupon "${code}" copied!`); setTimeout(() => setCopied(null), 2000); };

  if (!campaign) {
    return (
      <Screen className="bg-gray-50 dark:bg-neutral-900 items-center justify-center px-4">
        <Text className="text-6xl mb-4">🎉</Text>
        <Text className="text-2xl font-bold text-gray-800 dark:text-gray-200 mb-2 text-center">No Active Festival Sale</Text>
        <Text className="text-gray-600 dark:text-gray-400 mb-6 text-center">Stay tuned! Our next festive campaign will launch soon.</Text>
        <Pressable onPress={() => navigate('/home')} className="px-6 py-2.5 bg-primary-600 rounded-xl"><Text className="text-white font-semibold">Go to Homepage</Text></Pressable>
      </Screen>
    );
  }
  const discountText = campaign.discountType === 'percentage' ? `Flat ${campaign.discountValue}% OFF` : `Flat ₹${campaign.discountValue} OFF`;

  const Chip = ({ id, label }) => {
    const on = String(selectedCategory) === String(id);
    return (
      <Pressable onPress={() => setSelectedCategory(id)} className={`px-4 py-2 rounded-xl ${on ? 'bg-red-600' : 'bg-white dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700'}`}>
        <Text className={`text-xs font-bold ${on ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>{label}</Text>
      </Pressable>
    );
  };

  const header = (
    <View className="gap-6 pb-4">
      <View className="px-4 py-4 bg-white dark:bg-neutral-800 border border-gray-100 dark:border-neutral-700 rounded-2xl flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-3 flex-1">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-xl font-black text-gray-800 dark:text-white tracking-tight uppercase" numberOfLines={1}>{campaign.name}</Text>
            <Text className="text-xs font-semibold text-red-600 dark:text-red-400">{campaignProducts.length} Exclusive Deals Live Now</Text>
          </View>
        </View>
        <ViewToggle viewMode={viewMode} onChange={setViewMode} />
      </View>

      <View className="rounded-2xl overflow-hidden h-48">
        <Img src={campaign.bannerConfig?.image || FALLBACK_BANNER} className="w-full h-full" />
        <LinearGradient colors={['rgba(220,38,38,0.9)', 'rgba(217,119,6,0.9)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, opacity: 0.85 }} />
        <View className="absolute inset-0 justify-center px-6">
          <View className="self-start bg-yellow-400 px-2.5 py-1 rounded-full mb-2"><Text className="text-red-950 text-xs font-black uppercase">{discountText}</Text></View>
          <Text className="text-3xl font-extrabold tracking-tight mb-2 uppercase text-white">{campaign.bannerConfig?.title || campaign.name}</Text>
          <Text className="text-sm text-white/90 font-medium">{campaign.bannerConfig?.subtitle || campaign.description}</Text>
        </View>
      </View>

      {!isWalletZero && coupons.length ? (
        <View>
          <View className="flex-row items-center gap-2 mb-3"><Gift size={18} color="#EF4444" /><Text className="text-base font-bold text-gray-800 dark:text-white">Special Festival Coupons</Text></View>
          <View className="gap-3">
            {coupons.map((c) => (
              <View key={c.code} className="border border-dashed border-red-300 bg-red-50/50 rounded-xl p-3 flex-row items-center justify-between gap-3">
                <View className="flex-1">
                  <Text className="text-sm font-bold text-red-700">{c.code}</Text>
                  <Text className="text-xs text-gray-600 mt-0.5">{c.desc}</Text>
                  <Text className="text-[10px] text-gray-400 mt-1">Min Order: {formatPrice(c.minOrder)}</Text>
                </View>
                <Pressable onPress={() => copy(c.code)} className="px-3.5 py-1.5 bg-red-600 rounded-lg"><Text className="text-white text-xs font-bold">{copied === c.code ? 'Copied!' : 'COPY'}</Text></Pressable>
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {campaignCategories.length ? (
        <View>
          <View className="flex-row items-center gap-2 mb-3"><Filter size={18} color="#EF4444" /><Text className="text-base font-bold text-gray-800 dark:text-white">Browse by Category</Text></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            <Chip id="all" label="All Items" />
            {campaignCategories.map((c) => <Chip key={c.id || c._id} id={c.id || c._id} label={c.name} />)}
          </ScrollView>
        </View>
      ) : null}

      {trending.length && selectedCategory === 'all' ? (
        <View>
          <View className="flex-row items-center gap-2 mb-3"><Award size={18} color="#EAB308" /><Text className="text-base font-bold text-gray-800 dark:text-white">Trending Festival Deals</Text></View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16 }}>
            {trending.map((p) => <View key={p.id || p._id} style={{ width: 176 }}><ProductCard product={p} isFlashSale /></View>)}
          </ScrollView>
        </View>
      ) : null}

      <Text className="text-base font-bold text-gray-800 dark:text-white">All Festival Offers</Text>
    </View>
  );

  return (
    <Screen className="bg-gray-50 dark:bg-neutral-900">
      <ProductFeed
        products={filtered}
        viewMode={viewMode}
        header={header}
        pageSize={filtered.length || 10}
        cardProps={{ isFlashSale: true }}
        empty={<View className="items-center py-12 bg-white dark:bg-neutral-800 border border-gray-200 rounded-2xl"><Text className="text-gray-500">No products found in this category.</Text></View>}
      />
    </Screen>
  );
}

export default FestivalLandingPage;
