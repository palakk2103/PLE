import { useEffect, useMemo, useState } from 'react';
import { ImageBackground, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import LinearGradient from 'react-native-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ShoppingBag, FileText, Clock, ChevronRight, Plus, Search, Menu, User, Sun, Moon, FileCheck } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { Img } from '../../kit/web';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useThemeStore } from '../../shared/store/themeStore';
import { useAuthStore } from '../../shared/store/authStore';
import { useCartStore } from '../../shared/store/useStore';
import { performUserLogout } from '../../shared/utils/userLogout';
import { categories as fallbackCategories } from '../../data/categories';
import { B2BRequestQuoteModal } from '../b2b/B2BRequestQuoteModal';
import { Sidebar } from '../components/Sidebar';
import {
  BrandLogosScroll, OfferCarousel, FeaturedVendorsSection, AnimatedBanner, NewArrivalsSection, DailyDealsSection, ProductGrid, SectionHeader,
} from './HomeSections';

const HERO = { uri: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?auto=format&fit=crop&w=800&q=80' };

/**
 * Port of UserApp/components/B2B/B2BHome.jsx (its phone layout): the business
 * buyer's home with the Official Store / Marketplace switch, the procurement
 * hero, quick actions, popular categories and the shared catalogue sections.
 */
export function B2BHome({
  computedBrands, computedVendors, computedNewArrivals, computedMostPopular, computedDailyDeals,
  computedRefurbished, computedFlashSale, computedTrending, offers, promoBanners, setSelectedHomeOffer,
  refreshing, onRefresh,
}) {
  const navigate = useNavigate();
  const { search } = useLocation();
  const insets = useSafeAreaInsets();
  const [rfqOpen, setRfqOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [categoryTab, setCategoryTab] = useState('All');
  const [marketTab, setMarketTab] = useState(new URLSearchParams(search).get('tab') === 'marketplace' ? 'Marketplace' : 'Official Store');
  useEffect(() => {
    setMarketTab(new URLSearchParams(search).get('tab') === 'marketplace' ? 'Marketplace' : 'Official Store');
  }, [search]);
  const { theme, toggleTheme } = useThemeStore();
  const isDark = theme === 'dark';
  const { user, isAuthenticated } = useAuthStore();
  const itemCount = useCartStore((s) => s.getItemCount());
  const { categories: allCategories, initialize, getRootCategories } = useCategoryStore();
  useEffect(() => { initialize(); }, [initialize]);

  const displayCategories = useMemo(() => {
    const roots = getRootCategories().filter((c) => c.isActive !== false);
    if (!roots.length) return [];
    return roots.map((cat) => {
      const fb = fallbackCategories.find((fc) => String(fc.id ?? '').trim() === String(cat.id ?? '').trim() || fc.name?.toLowerCase() === cat.name?.toLowerCase());
      return { ...(fb || {}), ...cat, image: cat.image || fb?.image || '' };
    });
  }, [allCategories, getRootCategories]);

  const handleRfq = () => {
    if (!isAuthenticated) {
      toast.error('Please sign in or create a business account to request quotes.');
      return;
    }
    setRfqOpen(true);
  };

  const gradient = isDark ? ['#1A0A0A', '#140808', '#0D0D0D'] : ['#9B1C1C', '#7B0A0A', '#4C0505'];
  const card = isDark ? 'bg-zinc-950 border-zinc-900' : 'bg-white border-gray-200';
  const QUICK = [
    { icon: FileText, title: 'Request Quote', text: 'Get best quotes for your needs', tint: ['bg-red-50', '#DC2626'], onPress: handleRfq },
    { icon: Plus, title: 'Source Now', text: 'Request custom or unlisted items', tint: ['bg-blue-50', '#2563EB'], onPress: () => navigate('/product-request/new') },
    { icon: Clock, title: 'Track Orders', text: 'Real-time status of your orders', tint: ['bg-green-50', '#16A34A'], onPress: () => navigate('/orders') },
    { icon: FileCheck, title: 'GST Invoices', text: '100% GST compliant invoicing', tint: ['bg-amber-50', '#D97706'], onPress: () => navigate('/orders') },
  ];

  return (
    <View className={`flex-1 ${isDark ? 'bg-black' : 'bg-gray-50'}`}>
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ paddingTop: insets.top }}>
        <View className="flex-row items-center justify-between px-3 pt-1 pb-1.5">
          <View className="flex-row items-center gap-1.5 flex-1">
            <Pressable onPress={() => setSidebarOpen(true)} className="p-2 rounded-lg"><Menu size={22} color="#FFFFFF" /></Pressable>
            <Text numberOfLines={1} className="text-white font-black text-sm flex-1">{user?.companyName || 'PLE Business'}</Text>
          </View>
          <View className="flex-row items-center gap-1.5">
            <Pressable onPress={toggleTheme} className="p-2 rounded-full">{isDark ? <Sun size={20} color="#EAB308" /> : <Moon size={20} color="#FFFFFF" />}</Pressable>
            <Pressable onPress={() => navigate(isAuthenticated ? '/profile' : '/login')} className="p-2 rounded-full border border-white/20"><User size={20} color="#FFFFFF" /></Pressable>
            <Pressable onPress={() => navigate('/cart')} className="p-2 rounded-full">
              <ShoppingBag size={20} color="#FFFFFF" />
              {itemCount > 0 ? (
                <View className="absolute -top-0.5 -right-0.5 bg-[#AE020B] rounded-full w-3.5 h-3.5 items-center justify-center"><Text className="text-white text-[7px] font-bold">{itemCount}</Text></View>
              ) : null}
            </Pressable>
          </View>
        </View>
        <View className="px-3 pb-1.5 gap-1.5">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }}>
            {[['Official Store', 'BRANDS BY PLE'], ['Marketplace', 'OTHER SHOPS']].map(([tab, sub]) => (
              <Pressable key={tab} onPress={() => setMarketTab(tab)} className={`w-[96px] h-[36px] items-center justify-center rounded-md ${marketTab === tab ? 'bg-white' : 'border border-white/20 bg-white/10'}`}>
                <Text className={`text-[7px] ${marketTab === tab ? 'text-zinc-500' : 'text-white/80'}`}>{sub}</Text>
                <Text className={`text-[9px] ${marketTab === tab ? 'text-[#AE020B] font-extrabold' : 'text-white font-medium'}`}>{tab}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => navigate('/categories')} className="w-[96px] h-[36px] items-center justify-center border border-white/20 bg-white/10 rounded-md"><Text className="text-white font-semibold text-[9px] uppercase">Categories</Text></Pressable>
            <Pressable onPress={() => navigate('/offers')} className="w-[96px] h-[36px] items-center justify-center border border-white/20 bg-white/10 rounded-md"><Text className="text-white font-semibold text-[9px] uppercase">Offer</Text></Pressable>
          </ScrollView>
          <Pressable onPress={() => navigate('/search')} className="flex-row items-center bg-[#1A1A1A] rounded-full border border-white/10 px-4 py-2 gap-2">
            <Search size={15} color="#A1A1AA" />
            <Text className="text-xs text-zinc-400 font-semibold">Search products, brands and more</Text>
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingHorizontal: 12, paddingVertical: 6 }} className="border-t border-white/10">
          <Pressable onPress={() => { setCategoryTab('All'); navigate('/home'); }} className="items-center gap-0.5 min-w-[48px] pb-1">
            <View className={`w-8 h-8 rounded-full items-center justify-center border ${categoryTab === 'All' ? 'border-white bg-white' : 'border-white/20 bg-white/10'}`}>
              <ShoppingBag size={12} color={categoryTab === 'All' ? '#AE020B' : '#FFFFFF'} />
            </View>
            <Text className={`text-[9px] ${categoryTab === 'All' ? 'text-white font-extrabold' : 'text-white/70 font-bold'}`}>All</Text>
          </Pressable>
          {displayCategories.map((c) => {
            const on = categoryTab === c.name;
            return (
              <Pressable key={c.id} onPress={() => { setCategoryTab(c.name); navigate(`/category/${c.id}`); }} className="items-center gap-0.5 min-w-[48px] pb-1">
                <View className={`w-8 h-8 rounded-full items-center justify-center border overflow-hidden ${on ? 'border-white bg-white' : 'border-white/20 bg-white/10'}`}>
                  {c.image ? <Img src={c.image} resizeMode="contain" style={{ width: '100%', height: '100%' }} /> : <Text className="text-xs font-bold text-white">{c.name?.charAt(0)}</Text>}
                </View>
                <Text numberOfLines={1} className={`text-[9px] max-w-[56px] ${on ? 'text-white font-extrabold' : 'text-white/70 font-semibold'}`}>{c.name}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </LinearGradient>

      <ScrollView refreshControl={<RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} colors={['#7B0A0A']} />} contentContainerStyle={{ paddingBottom: 24 }}>
        <View className="px-4 py-3 gap-4">
          {marketTab === 'Official Store' ? (
            <>
              <ImageBackground source={HERO} imageStyle={{ borderRadius: 16 }} className="rounded-2xl overflow-hidden min-h-[220px] border border-zinc-800/50">
                <LinearGradient colors={['rgba(0,0,0,0.85)', 'rgba(0,0,0,0.4)']} start={{ x: 0.4, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={{ flex: 1, padding: 24, justifyContent: 'space-between' }}>
                  <View className="gap-2">
                    <Text className="text-[10px] font-extrabold uppercase tracking-wider text-[#FF3E46]">BUSINESS PROCUREMENT</Text>
                    <Text className="text-2xl font-black leading-tight text-white">Smart Sourcing.{'\n'}Reliable Supply.</Text>
                    <Text className="text-xs font-medium mt-1 leading-relaxed text-zinc-300">GST-compliant sourcing, bulk quotes and business purchasing made easy.</Text>
                  </View>
                  <View className="flex-row gap-2 mt-4">
                    <Pressable onPress={handleRfq} className="flex-1 flex-row items-center justify-center gap-1 px-2.5 py-2 bg-[#AE020B] rounded-lg">
                      <FileText size={12} color="#FFFFFF" />
                      <Text className="text-white font-extrabold text-[10px] uppercase">Request Quote</Text>
                    </Pressable>
                    <Pressable onPress={() => navigate('/product-request/new')} className="flex-1 flex-row items-center justify-center gap-1 px-2.5 py-2 border border-white/20 bg-white/10 rounded-lg">
                      <Plus size={12} color="#FFFFFF" />
                      <Text className="text-white font-extrabold text-[10px] uppercase">Source Now</Text>
                    </Pressable>
                  </View>
                </LinearGradient>
              </ImageBackground>

              <View className="flex-row flex-wrap" style={{ gap: 12 }}>
                {QUICK.map((q) => {
                  const Icon = q.icon;
                  return (
                    <Pressable key={q.title} onPress={q.onPress} style={{ width: '47.5%' }} className={`flex-row items-start gap-3 p-3 border rounded-xl ${card}`}>
                      <View className={`w-9 h-9 rounded-lg items-center justify-center ${isDark ? 'bg-zinc-900' : q.tint[0]}`}><Icon size={18} color={q.tint[1]} /></View>
                      <View className="flex-1">
                        <Text className={`text-xs font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>{q.title}</Text>
                        <Text className={`text-[10px] mt-0.5 leading-tight ${isDark ? 'text-zinc-500' : 'text-gray-500'}`}>{q.text}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              {displayCategories.length ? (
                <View className="gap-3 pt-2">
                  <View className="flex-row items-center justify-between">
                    <Text className={`text-sm font-bold uppercase tracking-wide ${isDark ? 'text-white' : 'text-gray-900'}`}>Popular Categories</Text>
                    <Pressable onPress={() => navigate('/categories')} className="flex-row items-center gap-0.5">
                      <Text className="text-xs font-bold text-[#AE020B]">View All</Text>
                      <ChevronRight size={12} color="#AE020B" />
                    </Pressable>
                  </View>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
                    {displayCategories.map((c) => (
                      <Pressable key={c.id} onPress={() => navigate(`/category/${c.id}`)} className="items-center gap-1.5 w-20">
                        <View className={`w-14 h-14 rounded-full border items-center justify-center p-1.5 overflow-hidden ${isDark ? 'border-red-900/60 bg-zinc-950' : 'border-gray-200 bg-white'}`}>
                          {c.image ? <Img src={c.image} resizeMode="contain" style={{ width: '100%', height: '100%', borderRadius: 999 }} /> : <Text className="text-lg font-black text-gray-400">{String(c.name || '?').charAt(0).toUpperCase()}</Text>}
                        </View>
                        <Text numberOfLines={1} className="text-[10px] text-zinc-500 text-center">{c.name}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              ) : null}
            </>
          ) : (
            <View className="gap-4 pt-2">
              <Text className={`text-sm font-bold uppercase tracking-wide ${isDark ? 'text-white' : 'text-gray-900'}`}>Featured Marketplace Shops</Text>
              <FeaturedVendorsSection vendors={computedVendors || []} />
            </View>
          )}
        </View>

        <BrandLogosScroll brands={computedBrands || []} />
        <View className="px-4 py-2"><OfferCarousel offers={offers || []} onOfferClick={setSelectedHomeOffer} /></View>
        <FeaturedVendorsSection vendors={computedVendors || []} />
        <AnimatedBanner banners={promoBanners || []} />
        <NewArrivalsSection products={computedNewArrivals || []} />
        {computedMostPopular?.length ? (
          <View className="px-4 py-4"><SectionHeader title="Most " accent="Popular" to="/search" /><ProductGrid products={computedMostPopular} /></View>
        ) : null}
        <DailyDealsSection products={computedDailyDeals || []} />
        {computedRefurbished?.length ? (
          <View className="px-4 py-6 my-4 border-t border-b border-zinc-900">
            <SectionHeader title="Refurbished & Renewed Deals" subtitle="Certified products in like-new condition with full warranty" to="/refurbished-categories" label="View All" />
            <ProductGrid products={computedRefurbished} showCondition />
          </View>
        ) : null}
        {computedFlashSale?.length ? (
          <View className="px-4 py-4"><SectionHeader title="Flash Sale" subtitle="Limited time offers" to="/flash-sale" /><ProductGrid products={computedFlashSale} isFlashSale /></View>
        ) : null}
        {computedTrending?.length ? (
          <View className="px-4 py-4"><SectionHeader title="Trending Now" to="/search" /><ProductGrid products={computedTrending} /></View>
        ) : null}
      </ScrollView>

      <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} user={user} onLogout={() => performUserLogout('/')} />
      <B2BRequestQuoteModal isOpen={rfqOpen} onClose={() => setRfqOpen(false)} product={null} />
    </View>
  );
}

export default B2BHome;
