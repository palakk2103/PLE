import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Plus, Trash2, Tag, ShoppingBag, Info } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { Img } from '../../kit/web';
import { VendorShell } from '../layout/VendorShell';
import { Card, Thumb, money, fmtDate } from '../components/ui';
import { useCampaignStore } from '../../shared/store/campaignStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';

const FALLBACK_BANNER = 'https://images.unsplash.com/photo-1605152276897-4f618f831968?w=500&auto=format&fit=crop&q=80';

/** Port of Vendor/pages/FestivalCampaigns: add or remove your products from an admin festival sale. */
export function VendorFestivalCampaigns() {
  const { campaigns, initialize: initCampaigns, updateCampaign } = useCampaignStore();
  const { products, fetchProducts, isLoading } = useVendorProductStore();
  const [selectedId, setSelectedId] = useState('');

  useEffect(() => { initCampaigns(); fetchProducts({ fetchAll: true, limit: 200 }); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const festival = useMemo(() => campaigns.filter((c) => {
    if (!['festival', 'special_offer', 'flash_sale'].includes(c.type)) return false;
    if (!c.endDate) return true;
    const end = new Date(c.endDate);
    return Number.isNaN(end.getTime()) || end >= new Date();
  }), [campaigns]);

  useEffect(() => {
    if (festival.length && !selectedId) setSelectedId((festival.find((c) => c.isActive) || festival[0])._id);
  }, [festival, selectedId]);

  const selected = useMemo(() => campaigns.find((c) => String(c._id) === String(selectedId)), [campaigns, selectedId]);
  const inCampaign = useMemo(() => new Set((selected?.productIds || []).map(String)), [selected]);
  const added = products.filter((p) => inCampaign.has(String(p.id || p._id)));
  const available = products.filter((p) => !inCampaign.has(String(p.id || p._id)));

  const setProducts = async (productIds, msg, fail) => {
    try {
      await updateCampaign(selected._id, { ...selected, productIds });
      toast.success(msg);
    } catch {
      toast.error(fail);
    }
  };

  return (
    <VendorShell title="Festival Campaigns" back>
      <View>
        <View className="flex-row items-center gap-2"><Tag size={20} color="#AE020B" /><Text className="text-xl font-bold text-gray-900 dark:text-white">Festival Campaign Products</Text></View>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Participate in active festival sales and list your products to boost visibility and sales.</Text>
      </View>

      {!festival.length ? (
        <View className="items-center py-10 gap-2">
          <Info size={32} color="#9CA3AF" />
          <Text className="font-bold text-gray-700 dark:text-gray-200">No Active Campaigns</Text>
          <Text className="text-xs text-gray-500 text-center">There are currently no active or upcoming festival campaigns from the admin.</Text>
        </View>
      ) : (
        <>
          <Card title="Select Campaign">
            <Select value={selectedId} onChange={setSelectedId} options={festival.map((c) => ({ value: c._id, label: `${c.name} ${c.isActive ? '(Active)' : '(Upcoming)'}` }))} title="Campaign" />
            {selected ? (
              <View className="mt-3 gap-2">
                <View>
                  <Img src={selected.bannerConfig?.image || FALLBACK_BANNER} style={{ width: '100%', height: 140, borderRadius: 12 }} />
                  <View className="absolute top-2 left-2 px-2.5 py-1 rounded-full bg-[#AE020B]"><Text className="text-xs font-bold text-white">Flat {selected.discountValue}% OFF</Text></View>
                </View>
                <Text className="text-base font-bold text-gray-900 dark:text-white">{selected.name}</Text>
                {selected.description ? <Text className="text-xs text-gray-600 dark:text-gray-300">{selected.description}</Text> : null}
                <Text className="text-xs text-gray-500"><Text className="font-bold">Start:</Text> {fmtDate(selected.startDate)}  ·  <Text className="font-bold">End:</Text> {fmtDate(selected.endDate)}</Text>
              </View>
            ) : null}
          </Card>

          <Card title={`Products In Campaign (${added.length})`}>
            {added.length ? (
              <View className="gap-2.5">
                {added.map((p) => (
                  <View key={p.id || p._id} className="flex-row items-center gap-3">
                    <Thumb src={p.image} size={44} />
                    <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{p.name}</Text><Text className="text-xs text-gray-500">{money(p.price)}</Text></View>
                    <Pressable onPress={() => setProducts((selected.productIds || []).filter((id) => String(id) !== String(p.id || p._id)), 'Product removed from campaign', 'Failed to remove product')} hitSlop={8} className="p-2 rounded-lg bg-red-50" accessibilityLabel="Remove from campaign">
                      <Trash2 size={15} color="#DC2626" />
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : <View className="flex-row items-center gap-2"><ShoppingBag size={14} color="#9CA3AF" /><Text className="text-xs text-gray-500">No products added yet. Choose from available products below.</Text></View>}
          </Card>

          <Card title={`Available Products (${available.length})`}>
            {isLoading ? <Text className="text-xs text-gray-500">Loading products...</Text> : available.length ? (
              <View className="gap-2.5">
                {available.map((p) => (
                  <View key={p.id || p._id} className="flex-row items-center gap-3">
                    <Thumb src={p.image} size={44} />
                    <View className="flex-1"><Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{p.name}</Text><Text className="text-xs text-gray-500">{money(p.price)}</Text></View>
                    <Pressable onPress={() => setProducts([...(selected.productIds || []), String(p.id || p._id)], 'Product added to campaign', 'Failed to add product')} className="flex-row items-center gap-1 px-3 h-8 rounded-lg bg-[#AE020B]">
                      <Plus size={13} color="#FFFFFF" /><Text className="text-xs font-bold text-white">Add</Text>
                    </Pressable>
                  </View>
                ))}
              </View>
            ) : <Text className="text-xs text-gray-500">All your products are already in the campaign.</Text>}
          </Card>
        </>
      )}
    </VendorShell>
  );
}

export default VendorFestivalCampaigns;
