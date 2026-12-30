import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { VendorShell } from '../layout/VendorShell';
import { Chips } from '../components/ui';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

const MODES = [
  { value: 'wizard', label: '9-Step Wizard' },
  { value: 'drafts', label: 'Drafts & Listings' },
  { value: 'loa', label: 'LOA & BAS/CAS' },
];

export function VendorListingWizard() {
  const [mode, setMode] = useState('wizard');
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [brands, setBrands] = useState([]);
  const [categories, setCategories] = useState([]);
  const [allotments, setAllotments] = useState([]);
  const [listings, setListings] = useState([]);

  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selectedCatalogue, setSelectedCatalogue] = useState(null);
  const [selectedSku, setSelectedSku] = useState(null);
  const [activeOfferId, setActiveOfferId] = useState(null);

  const [offerForm, setOfferForm] = useState({
    sellingChannel: 'BOTH',
    condition: 'new',
    b2cPrice: '',
    b2bPrice: '',
    moq: '5',
    stock: '25',
    pinCode: '',
  });
  const [catForm, setCatForm] = useState({ name: '', brandId: '', categoryId: '', mpn: '', gtin: '' });
  const [skuTitle, setSkuTitle] = useState('');
  const [allotBrandName, setAllotBrandName] = useState('');
  const [allotLoaUrl, setAllotLoaUrl] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [mRes, aRes, lRes] = await Promise.all([
        api.get('/vendor/listings/master-data'),
        api.get('/vendor/listings/allotments'),
        api.get('/vendor/listings/offers'),
      ]);
      setBrands(mRes?.data?.brands || []);
      setCategories(mRes?.data?.categories || []);
      setAllotments(aRes?.data?.allotments || []);
      setListings(lRes?.data?.listings || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load listing data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSearch = async () => {
    try {
      const res = await api.get('/vendor/listings/catalogue/search', { params: { q: searchQ } });
      setSearchResults(res?.data?.catalogues || []);
    } catch {
      toast.error('Search failed.');
    }
  };

  const handleCreateCatalogue = async () => {
    try {
      const res = await api.post('/vendor/listings/catalogue', {
        ...catForm,
        brandId: catForm.brandId || brands[0]?._id,
        categoryId: catForm.categoryId || categories[0]?._id,
      });
      setSelectedCatalogue(res?.data?.catalogue);
      toast.success('Catalogue product saved.');
      setStep(4);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create catalogue.');
    }
  };

  const handleCreateSku = async () => {
    if (!selectedCatalogue?._id) return toast.error('Select a catalogue product first.');
    try {
      const res = await api.post(`/vendor/listings/catalogue/${selectedCatalogue._id}/skus`, {
        title: skuTitle || selectedCatalogue.name,
      });
      setSelectedSku(res?.data?.childSku);
      toast.success('Child SKU created.');
      setStep(6);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to create SKU.');
    }
  };

  const handleSaveDraft = async (nextStep = step) => {
    try {
      const payload = {
        currentStep: nextStep,
        catalogueProductId: selectedCatalogue?._id,
        childSkuId: selectedSku?._id,
        sellingChannel: offerForm.sellingChannel,
        condition: offerForm.condition,
        b2cOffer: { enabled: true, sellingPrice: Number(offerForm.b2cPrice || 0), mrp: Number(offerForm.b2cPrice || 0) },
        b2bOffer: { enabled: true, basePrice: Number(offerForm.b2bPrice || 0), moq: Number(offerForm.moq || 1) },
        inventory: { physicalStock: Number(offerForm.stock || 0), sharedChannelInventory: true },
        shipping: { pinCode: offerForm.pinCode },
      };
      const res = activeOfferId
        ? await api.put(`/vendor/listings/offers/${activeOfferId}/draft`, payload)
        : await api.post('/vendor/listings/offers/draft', payload);
      const saved = res?.data?.offer;
      if (saved?._id) setActiveOfferId(saved._id);
      setStep(nextStep);
      toast.success(`Draft saved (${saved?.submissionRef}). Synced with Web.`);
      loadAll();
      return saved;
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to save draft.');
      return null;
    }
  };

  const handleSubmit = async () => {
    const saved = await handleSaveDraft(9);
    const id = saved?._id || activeOfferId;
    if (!id) return;
    try {
      await api.post(`/vendor/listings/offers/${id}/submit`, {});
      toast.success('Listing submitted for Admin approval!');
      setMode('drafts');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'BAS/CAS or validation check failed.');
    }
  };

  const handleRequestAllotment = async () => {
    try {
      await api.post('/vendor/listings/allotments', {
        allotmentType: 'BAS_BRAND',
        requestedBrandName: allotBrandName,
        loaRequired: Boolean(allotLoaUrl),
        loaDocument: allotLoaUrl ? { fileUrl: allotLoaUrl } : null,
      });
      toast.success('Brand allotment requested.');
      setAllotBrandName('');
      setAllotLoaUrl('');
      loadAll();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Request failed.');
    }
  };

  return (
    <VendorShell title="Product Listing System" back>
      <Chips options={MODES} value={mode} onChange={setMode} />
      {loading ? (
        <View className="py-10 items-center"><Spinner /></View>
      ) : (
        <View className="space-y-4 pb-8">
          {mode === 'wizard' && (
            <View className="bg-white rounded-xl p-4 border border-gray-200 space-y-3">
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View className="flex-row gap-1.5">
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                    <Pressable key={n} onPress={() => setStep(n)} className={`px-3 py-1.5 rounded-lg ${step === n ? 'bg-indigo-600' : 'bg-slate-100'}`}>
                      <Text className={`text-xs font-semibold ${step === n ? 'text-white' : 'text-slate-700'}`}>Step {n}</Text>
                    </Pressable>
                  ))}
                </View>
              </ScrollView>

              {step === 1 && (
                <View className="space-y-2">
                  <Text className="text-sm font-bold">Step 1: Search Central Catalogue</Text>
                  <TextInput placeholder="Search Name / MPN / GTIN..." value={searchQ} onChangeText={setSearchQ} className="border rounded-lg px-3 py-2 text-xs" />
                  <View className="flex-row gap-2">
                    <Pressable onPress={handleSearch} className="px-3 py-2 rounded-lg bg-slate-900"><Text className="text-xs text-white font-semibold">Search</Text></Pressable>
                    <Pressable onPress={() => setStep(3)} className="px-3 py-2 rounded-lg bg-indigo-600"><Text className="text-xs text-white font-semibold">New Catalogue →</Text></Pressable>
                  </View>
                  {searchResults.map((c) => (
                    <Pressable key={c._id} onPress={() => { setSelectedCatalogue(c); setStep(4); }} className="p-2.5 rounded border bg-slate-50">
                      <Text className="text-xs font-bold">{c.name} ({c.catalogueCode})</Text>
                    </Pressable>
                  ))}
                </View>
              )}

              {(step === 2 || step === 3) && (
                <View className="space-y-2">
                  <Text className="text-sm font-bold">Step 3: Catalogue Product Info</Text>
                  <TextInput placeholder="Product Name" value={catForm.name} onChangeText={(v) => setCatForm({ ...catForm, name: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <TextInput placeholder="MPN" value={catForm.mpn} onChangeText={(v) => setCatForm({ ...catForm, mpn: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <TextInput placeholder="GTIN / EAN" value={catForm.gtin} onChangeText={(v) => setCatForm({ ...catForm, gtin: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <Pressable onPress={handleCreateCatalogue} className="px-4 py-2 rounded-lg bg-slate-900 items-center"><Text className="text-xs font-semibold text-white">Save Catalogue & Next →</Text></Pressable>
                </View>
              )}

              {(step === 4 || step === 5) && (
                <View className="space-y-2">
                  <Text className="text-sm font-bold">Step 4: Child SKU ({selectedCatalogue?.name || 'None'})</Text>
                  <TextInput placeholder="SKU Variant Title" value={skuTitle} onChangeText={setSkuTitle} className="border rounded-lg px-3 py-2 text-xs" />
                  <Pressable onPress={handleCreateSku} className="px-4 py-2 rounded-lg bg-slate-900 items-center"><Text className="text-xs font-semibold text-white">Create Child SKU →</Text></Pressable>
                </View>
              )}

              {(step === 6 || step === 7 || step === 8) && (
                <View className="space-y-2">
                  <Text className="text-sm font-bold">Steps 6–8: B2C, B2B & Shared Stock</Text>
                  <TextInput placeholder="B2C Selling Price (₹)" keyboardType="numeric" value={offerForm.b2cPrice} onChangeText={(v) => setOfferForm({ ...offerForm, b2cPrice: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <TextInput placeholder="B2B Base Price (₹)" keyboardType="numeric" value={offerForm.b2bPrice} onChangeText={(v) => setOfferForm({ ...offerForm, b2bPrice: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <TextInput placeholder="B2B MOQ" keyboardType="numeric" value={offerForm.moq} onChangeText={(v) => setOfferForm({ ...offerForm, moq: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <TextInput placeholder="Shared Stock Qty" keyboardType="numeric" value={offerForm.stock} onChangeText={(v) => setOfferForm({ ...offerForm, stock: v })} className="border rounded-lg px-3 py-2 text-xs" />
                  <Pressable onPress={() => handleSaveDraft(9)} className="px-4 py-2 rounded-lg bg-indigo-600 items-center"><Text className="text-xs font-semibold text-white">Save Draft & Preview →</Text></Pressable>
                </View>
              )}

              {step === 9 && (
                <View className="space-y-2">
                  <Text className="text-sm font-bold">Step 9: Preview & Submit</Text>
                  <Text className="text-xs text-gray-600">Catalogue: {selectedCatalogue?.name || '—'} · SKU: {selectedSku?.skuCode || '—'} · Stock: {offerForm.stock}</Text>
                  <Pressable onPress={handleSubmit} className="px-4 py-2.5 rounded-lg bg-emerald-600 items-center"><Text className="text-xs font-semibold text-white">Submit for Admin Approval</Text></Pressable>
                </View>
              )}
            </View>
          )}

          {mode === 'drafts' && (
            <View className="space-y-2">
              {listings.map((l) => (
                <View key={l._id} className="bg-white rounded-xl p-3 border border-gray-200 flex-row justify-between items-center">
                  <View>
                    <Text className="text-xs font-bold">{l.submissionRef} · {l.catalogueProductId?.name || 'Draft'}</Text>
                    <Text className="text-[11px] text-gray-500">Step {l.currentStep}/9 · {l.status}</Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setActiveOfferId(l._id);
                      setSelectedCatalogue(l.catalogueProductId);
                      setSelectedSku(l.childSkuId);
                      setStep(l.currentStep || 1);
                      setMode('wizard');
                    }}
                    className="px-3 py-1.5 rounded bg-slate-900"
                  >
                    <Text className="text-xs text-white font-semibold">Resume</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          )}

          {mode === 'loa' && (
            <View className="bg-white rounded-xl p-4 border border-gray-200 space-y-2">
              <Text className="text-sm font-bold">Request BAS Brand Allotment & LOA</Text>
              <TextInput placeholder="Brand Name" value={allotBrandName} onChangeText={setAllotBrandName} className="border rounded-lg px-3 py-2 text-xs" />
              <TextInput placeholder="LOA Document URL (optional if LOA not required)" value={allotLoaUrl} onChangeText={setAllotLoaUrl} className="border rounded-lg px-3 py-2 text-xs" />
              <Pressable onPress={handleRequestAllotment} className="px-4 py-2 rounded-lg bg-slate-900 items-center"><Text className="text-xs text-white font-semibold">Request Allotment</Text></Pressable>
              {allotments.map((a) => (
                <View key={a._id} className="border-t pt-2">
                  <Text className="text-xs font-bold">{a.allotmentType} · {a.brandId?.name || a.requestedBrandName} ({a.status})</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}
    </VendorShell>
  );
}

export default VendorListingWizard;
