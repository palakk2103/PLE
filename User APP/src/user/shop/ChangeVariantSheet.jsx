import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import toast from 'react-hot-toast';
import api from '../../shared/utils/api';
import { useCartStore } from '../../shared/store/useStore';
import { buildCartItemFromWishlist } from '../../shared/utils/wishlistCart';
import { BottomSheet } from '../../kit/BottomSheet';
import { Spinner } from '../../kit/Spinner';
import { Text } from '../../kit/Text';
import { VariantSelector } from '../catalog/ProductParts';

/** Lets the customer pick other options for a cart line without removing it first. */
export function ChangeVariantSheet({ item, onClose }) {
  const changeVariant = useCartStore((state) => state.changeVariant);
  const [product, setProduct] = useState(null);
  const [selected, setSelected] = useState(item.variant || {});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api.get(`/products/${item.id}`)
      .then((res) => active && setProduct(res?.data ?? res))
      .catch(() => { if (active) { toast.error('This product is no longer available.'); onClose(); } });
    return () => { active = false; };
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const variants = useMemo(
    () => (product ? { ...(product.variants || {}), defaultSelection: item.variant || {} } : null),
    [product], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const save = async () => {
    setSaving(true);
    try {
      const result = await buildCartItemFromWishlist({ id: item.id, name: item.name, image: item.image, variant: selected });
      if (result.needsVariant) { toast.error('Please select all the options.'); return; }
      if (changeVariant(item, result.item)) { toast.success('Cart updated'); onClose(); }
    } catch (error) {
      toast.error(error?.response?.data?.message || 'Could not change the option.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open
      onClose={onClose}
      title="Change options"
      subtitle={item.name}
      footer={(
        <Pressable onPress={save} disabled={!variants || saving} className={`py-3.5 rounded-xl bg-[#7B0A0A] items-center ${!variants || saving ? 'opacity-50' : ''}`}>
          <Text className="text-white font-bold">{saving ? 'Updating…' : 'Update cart'}</Text>
        </Pressable>
      )}
    >
      {variants
        ? <VariantSelector variants={variants} onVariantChange={setSelected} currentPrice={product.price} />
        : <View className="items-center py-8"><Spinner size={28} color="#7B0A0A" /></View>}
    </BottomSheet>
  );
}

export default ChangeVariantSheet;
