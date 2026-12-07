import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import api from '../../shared/utils/api';
import { normalizeProduct } from '../home/catalog';
import { ProductFeed } from '../catalog/ProductFeed';

/** Port of UserApp/pages/CampaignSale.jsx (/sale/:slug). */
export function CampaignSale() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [campaign, setCampaign] = useState(null);
  const [products, setProducts] = useState([]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        const res = await api.get(`/campaigns/${slug}`);
        const payload = res?.data ?? res;
        if (cancelled) return;
        setCampaign(payload || null);
        setProducts(Array.isArray(payload?.products) ? payload.products.map(normalizeProduct) : []);
      } catch { if (!cancelled) { setCampaign(null); setProducts([]); } } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [slug]);

  const title = campaign?.name || 'Special Offer';
  const discount = useMemo(() => (!campaign ? '' : campaign.discountType === 'percentage' ? `${campaign.discountValue || 0}% OFF` : `Save ${campaign.discountValue || 0}`), [campaign]);

  return (
    <Screen className="bg-gray-50 dark:bg-black">
      <View className="px-4 py-4 bg-white dark:bg-zinc-950 border-b border-gray-200 dark:border-zinc-800 flex-row items-center gap-3">
        <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full"><ArrowLeft size={20} color="#374151" /></Pressable>
        <View className="flex-1">
          <Text className="text-xl font-bold text-gray-800 dark:text-white">{title}</Text>
          <Text className="text-xs text-gray-500">{discount}{products.length ? ` • ${products.length} products` : ''}</Text>
        </View>
      </View>
      {!loading && !campaign ? (
        <View className="items-center py-12 px-6">
          <Text className="text-lg font-semibold text-gray-800 dark:text-white mb-2">Campaign unavailable</Text>
          <Text className="text-gray-500">This offer is not active right now.</Text>
        </View>
      ) : (
        <ProductFeed
          products={products}
          loading={loading}
          pageSize={products.length || 10}
          empty={(
            <View className="items-center py-12">
              <Text className="text-lg font-semibold text-gray-800 dark:text-white mb-2">No products in this campaign</Text>
              <Text className="text-gray-500">Please check back later.</Text>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

export default CampaignSale;
