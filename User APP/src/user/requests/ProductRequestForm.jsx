import { useEffect, useMemo, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { launchImageLibrary } from 'react-native-image-picker';
import { ArrowLeft, UploadCloud, Trash2, FileText } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useSearchParams } from '../../router';
import { Text } from '../../kit/Text';
import { Screen } from '../../kit/web';
import { TextField, Select } from '../../kit/form';
import api from '../../shared/utils/api';
import { useCategoryStore } from '../../shared/store/categoryStore';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const Label = ({ children }) => <Text className="text-sm font-bold text-gray-700 dark:text-zinc-300 mb-2">{children}</Text>;

/** Port of UserApp/pages/ProductRequestForm.jsx ("Source Now"), also under /b2b-dashboard/product-requests/new. */
export function ProductRequestForm() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const targetType = searchParams.get('targetType') || '';
  const targetId = searchParams.get('targetId') || '';
  const targetName = searchParams.get('targetName') || '';
  const isB2B = String(location.pathname || '').startsWith('/b2b-dashboard');
  const listPath = isB2B ? '/b2b-dashboard/product-requests' : '/product-requests';

  const [form, setForm] = useState({ name: searchParams.get('name') || '', category: '', quantity: '1', budget: '', description: '' });
  const [image, setImage] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const set = (k) => (v) => setForm((p) => ({ ...p, [k]: v }));

  const { initialize: initCategories, getRootCategories, categories: allCategories } = useCategoryStore();
  useEffect(() => { initCategories(); }, [initCategories]);
  const categoryOptions = useMemo(
    () => [...getRootCategories().filter((c) => c.isActive !== false).map((c) => c.name), 'Other'],
    [allCategories, getRootCategories], // eslint-disable-line react-hooks/exhaustive-deps
  );

  const pickImage = async () => {
    const res = await launchImageLibrary({ mediaType: 'photo', selectionLimit: 1, quality: 0.85, maxWidth: 2000, maxHeight: 2000 });
    const a = res?.assets?.[0];
    if (res?.didCancel || !a?.uri) return;
    const isHeic = /\.hei[cf]$/i.test(a.fileName || '');
    if (!ALLOWED.includes(a.type) && !isHeic) { toast.error('Please upload a JPG, PNG, WEBP, GIF or HEIC image.'); return; }
    if ((a.fileSize || 0) > 10 * 1024 * 1024) { toast.error('Image is too large. Please choose one under 10 MB.'); return; }
    setImage(a);
  };

  const submit = async () => {
    if (submitting) return; // a double tap used to create duplicate requests
    if (!form.name.trim()) { toast.error('Product name is required'); return; }
    if (!form.category) { toast.error('Category is required'); return; }
    if (!(Number(form.quantity) > 0)) { toast.error('Quantity must be greater than 0'); return; }
    if (!form.budget || Number(form.budget) <= 0) { toast.error('Expected budget must be greater than 0'); return; }
    setSubmitting(true);
    try {
      let uploadedImageUrl = null;
      if (image) {
        const fd = new FormData();
        fd.append('file', { uri: image.uri, name: image.fileName || 'reference.jpg', type: image.type || 'image/jpeg' });
        const uploadRes = await api.post('/user/rfq/upload', fd);
        if (uploadRes.success || uploadRes.statusCode === 200) uploadedImageUrl = uploadRes.data?.url || uploadRes.url;
        else throw new Error('Failed to upload image');
      }
      const res = await api.post('/user/product-requests', {
        productName: form.name,
        category: form.category,
        quantity: Number(form.quantity),
        expectedBudget: Number(form.budget),
        description: form.description,
        image: uploadedImageUrl,
        requestType: targetId ? 'SHOP_SPECIFIC' : 'GENERAL',
        targetEntityType: targetId ? targetType : undefined,
        targetEntityId: targetId || undefined,
      });
      if (res.success || res.statusCode === 201) {
        toast.success('Product request submitted successfully!');
        navigate(listPath, { replace: true });
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || error?.message || 'Failed to submit request.');
    } finally { setSubmitting(false); }
  };

  return (
    <Screen className="bg-gray-50 dark:bg-black" top={!isB2B}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 56 }}>
        <View className="flex-row items-center gap-4 mb-6">
          <Pressable onPress={() => navigate(-1)} className="p-2 rounded-full bg-white border border-gray-200"><ArrowLeft size={20} color="#374151" /></Pressable>
          <View className="flex-1">
            <Text className="text-2xl font-extrabold text-gray-800 dark:text-white">Source Now</Text>
            <Text className="text-sm text-gray-500 mt-0.5">Let us know what product you are looking for</Text>
          </View>
        </View>

        <View className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border border-gray-100 dark:border-zinc-800 gap-6">
          {targetName ? (
            <View className="bg-red-50 border border-red-200 rounded-2xl p-4 flex-row items-center justify-between gap-2">
              <View className="flex-1">
                <Text className="text-xs text-gray-500 font-semibold uppercase tracking-wider">Target Store</Text>
                <Text className="text-sm font-bold text-[#7B0A0A]">{targetName}</Text>
              </View>
              <View className="bg-red-100 px-2 py-0.5 rounded-full"><Text className="text-[10px] text-[#7B0A0A] font-bold">Direct Request</Text></View>
            </View>
          ) : null}
          <View><Label>Product Name *</Label><TextField value={form.name} onChangeText={set('name')} placeholder="Enter the name of the product" /></View>
          <View><Label>Category *</Label><Select value={form.category} onChange={set('category')} options={categoryOptions} placeholder="Select a category" title="Category" /></View>
          <View><Label>Quantity Required *</Label><TextField value={form.quantity} onChangeText={set('quantity')} keyboardType="number-pad" placeholder="E.g. 50" /></View>
          <View><Label>Expected Budget (₹) *</Label><TextField value={form.budget} onChangeText={set('budget')} keyboardType="number-pad" placeholder="E.g. 15000" /></View>
          <View><Label>Requirements / Specifications</Label><TextField value={form.description} onChangeText={set('description')} multiline numberOfLines={4} placeholder="Provide color, dimensions, material, model preferences..." /></View>
          <View>
            <Label>Reference Image (Optional)</Label>
            {image ? (
              <View className="rounded-2xl overflow-hidden border border-gray-200 bg-gray-50 h-56 items-center justify-center">
                <Image source={{ uri: image.uri }} style={{ width: '100%', height: '100%' }} resizeMode="contain" />
                <Pressable onPress={() => setImage(null)} className="absolute top-4 right-4 p-2 bg-red-600 rounded-full" accessibilityLabel="Remove image"><Trash2 size={18} color="#FFFFFF" /></Pressable>
              </View>
            ) : (
              <Pressable onPress={pickImage} className="border-2 border-dashed border-gray-300 rounded-2xl p-6 items-center">
                <UploadCloud size={36} color="#9CA3AF" />
                <Text className="text-sm font-bold text-gray-700 mt-3">Choose an image from your gallery</Text>
                <Text className="text-xs text-gray-500 mt-1">Supports JPG, PNG, WEBP (Max 5MB)</Text>
              </Pressable>
            )}
          </View>
          <Pressable onPress={submit} disabled={submitting} className={`py-3.5 bg-[#7B0A0A] rounded-xl flex-row items-center justify-center gap-2 ${submitting ? 'opacity-60' : ''}`}>
            <FileText size={16} color="#FFFFFF" /><Text className="text-white font-bold">{submitting ? 'Submitting…' : 'Submit Request'}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

export default ProductRequestForm;
