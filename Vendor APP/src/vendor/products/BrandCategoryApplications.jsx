import { useEffect, useState } from 'react';
import { Pressable, ScrollView, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { VendorShell } from '../layout/VendorShell';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import api from '../../shared/utils/api';

const COUNTRIES = ['India', 'China', 'Taiwan', 'United States', 'South Korea', 'Japan', 'Germany', 'Other'];

export function BrandCategoryApplications() {
  const [appType, setAppType] = useState('BAS'); // 'BAS' | 'CAS'
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [applications, setApplications] = useState([]);
  const [parentCategories, setParentCategories] = useState([]);

  // BAS form
  const [brandName, setBrandName] = useState('');
  const [countryOfOrigin, setCountryOfOrigin] = useState('India');
  const [loaRequired, setLoaRequired] = useState(true);
  const [loaDocumentUrl, setLoaDocumentUrl] = useState('');
  const [duplicateBrand, setDuplicateBrand] = useState(null);

  // CAS form
  const [categoryName, setCategoryName] = useState('');
  const [isSubcategory, setIsSubcategory] = useState(false);
  const [parentCategoryId, setParentCategoryId] = useState('');
  const [gstApplicable, setGstApplicable] = useState(true);

  // Missing LOA inline upload
  const [loaTargetId, setLoaTargetId] = useState(null);
  const [missingLoaUrl, setMissingLoaUrl] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const [appsRes, catsRes] = await Promise.all([
        api.get('/vendor/bas-cas/applications'),
        api.get('/vendor/bas-cas/parent-categories'),
      ]);
      const appsData = appsRes?.data?.data || appsRes?.data || {};
      const catsData = catsRes?.data?.data || catsRes?.data || {};
      setApplications(appsData.applications || []);
      setParentCategories(catsData.categories || []);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to load BAS/CAS applications');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCheckBrand = async () => {
    if (!brandName.trim()) return;
    try {
      const res = await api.get('/vendor/bas-cas/check-brand', { params: { name: brandName.trim() } });
      const checkData = res?.data?.data || res?.data || {};
      setDuplicateBrand(checkData.exists ? checkData.existingBrand : null);
    } catch {
      setDuplicateBrand(null);
    }
  };

  const handleSubmitBas = async () => {
    if (!brandName.trim()) return toast.error('Brand Name is mandatory');
    if (loaRequired && !loaDocumentUrl.trim()) return toast.error('LOA Document URL is required');
    setSubmitting(true);
    try {
      await api.post('/vendor/bas-cas/applications/bas', {
        brandName: brandName.trim(),
        countryOfOrigin,
        loaRequired,
        loaDocumentUrl: loaRequired ? loaDocumentUrl.trim() : '',
      });
      toast.success('BAS application submitted');
      setBrandName('');
      setLoaDocumentUrl('');
      setDuplicateBrand(null);
      await loadData();
    } catch (err) {
      const dup = err?.response?.data?.data?.existingBrand;
      if (err?.response?.status === 409 && dup) {
        setDuplicateBrand(dup);
        toast.error('Brand Already Exists');
      } else {
        toast.error(err?.response?.data?.message || 'Failed to submit BAS application');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCas = async () => {
    if (!categoryName.trim()) return toast.error('Category Name is mandatory');
    if (isSubcategory && !parentCategoryId) return toast.error('Please select a Parent Category');
    setSubmitting(true);
    try {
      await api.post('/vendor/bas-cas/applications/cas', {
        categoryName: categoryName.trim(),
        isSubcategory,
        parentCategoryId: isSubcategory ? parentCategoryId : null,
        gstApplicable,
      });
      toast.success('CAS application submitted');
      setCategoryName('');
      setIsSubcategory(false);
      setParentCategoryId('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit CAS application');
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (id) => {
    try {
      await api.post(`/vendor/bas-cas/applications/${id}/withdraw`, {});
      toast.success('Application withdrawn');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to withdraw');
    }
  };

  const handleUploadMissingLoa = async (id) => {
    if (!missingLoaUrl.trim()) return toast.error('Please enter LOA URL');
    try {
      await api.post(`/vendor/bas-cas/applications/${id}/loa`, {
        loaFileUrl: missingLoaUrl.trim(),
        loaLabel: 'LOA Document',
      });
      toast.success('LOA uploaded');
      setLoaTargetId(null);
      setMissingLoaUrl('');
      await loadData();
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload LOA');
    }
  };

  return (
    <VendorShell title="Brand & Category Applications">
      <ScrollView className="flex-1 p-4 space-y-4">
        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <Text className="text-base font-bold text-slate-900">What would you like to apply for?</Text>
          <View className="flex-row gap-2">
            <Pressable
              onPress={() => setAppType('BAS')}
              className={`flex-1 p-3 rounded-lg border ${appType === 'BAS' ? 'border-indigo-600 bg-indigo-50' : 'border-slate-300'}`}
            >
              <Text className="text-xs font-bold text-slate-900">1. BAS — Brand Application</Text>
            </Pressable>
            <Pressable
              onPress={() => setAppType('CAS')}
              className={`flex-1 p-3 rounded-lg border ${appType === 'CAS' ? 'border-emerald-600 bg-emerald-50' : 'border-slate-300'}`}
            >
              <Text className="text-xs font-bold text-slate-900">2. CAS — Category Application</Text>
            </Pressable>
          </View>
        </View>

        {appType === 'BAS' ? (
          <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
            <Text className="text-sm font-bold text-slate-900">BAS — Brand Application</Text>
            <TextInput
              value={brandName}
              onChangeText={(t) => {
                setBrandName(t);
                if (duplicateBrand) setDuplicateBrand(null);
              }}
              onBlur={handleCheckBrand}
              placeholder="Brand Name (Mandatory)"
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            {duplicateBrand && (
              <View className="bg-red-50 border border-red-200 rounded-lg p-3">
                <Text className="text-xs font-bold text-red-900">Brand Already Exists</Text>
                <Text className="text-xs text-red-800 mt-1">
                  This brand is already registered in the PLE Central Brand Registry ({duplicateBrand.sharedUrl}).
                  {duplicateBrand.loaRequired ? ' Per-vendor LOA is required — upload your own LOA in Add Product → Step 2.' : ''}
                </Text>
              </View>
            )}
            <Text className="text-xs font-semibold text-slate-700">Country of Origin</Text>
            <View className="flex-row flex-wrap gap-2">
              {COUNTRIES.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setCountryOfOrigin(c)}
                  className={`px-3 py-1.5 rounded-full border ${countryOfOrigin === c ? 'bg-indigo-600 border-indigo-600' : 'border-slate-300'}`}
                >
                  <Text className={`text-xs ${countryOfOrigin === c ? 'text-white font-semibold' : 'text-slate-700'}`}>{c}</Text>
                </Pressable>
              ))}
            </View>
            <Text className="text-xs font-semibold text-slate-700">Does this brand require an LOA?</Text>
            <View className="flex-row gap-2">
              {[true, false].map((val) => (
                <Pressable
                  key={String(val)}
                  onPress={() => setLoaRequired(val)}
                  className={`px-4 py-2 rounded-lg border ${loaRequired === val ? 'bg-indigo-50 border-indigo-600' : 'border-slate-300'}`}
                >
                  <Text className="text-xs font-semibold">{val ? 'Yes' : 'No'}</Text>
                </Pressable>
              ))}
            </View>
            {loaRequired && (
              <TextInput
                value={loaDocumentUrl}
                onChangeText={setLoaDocumentUrl}
                placeholder="LOA Document URL (Required)"
                className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            )}
            <Pressable
              onPress={handleSubmitBas}
              disabled={submitting || Boolean(duplicateBrand)}
              className="bg-indigo-600 rounded-lg py-2.5 items-center"
            >
              <Text className="text-white text-sm font-semibold">
                {submitting ? 'Submitting...' : 'Submit BAS Application'}
              </Text>
            </Pressable>
          </View>
        ) : (
          <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
            <Text className="text-sm font-bold text-slate-900">CAS — Category Application</Text>
            <TextInput
              value={categoryName}
              onChangeText={setCategoryName}
              placeholder="Category Name (Mandatory)"
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm"
            />
            <Text className="text-xs font-semibold text-slate-700">Is this a subcategory?</Text>
            <View className="flex-row gap-2">
              {[true, false].map((val) => (
                <Pressable
                  key={String(val)}
                  onPress={() => {
                    setIsSubcategory(val);
                    if (!val) setParentCategoryId('');
                  }}
                  className={`px-4 py-2 rounded-lg border ${isSubcategory === val ? 'bg-emerald-50 border-emerald-600' : 'border-slate-300'}`}
                >
                  <Text className="text-xs font-semibold">{val ? 'Yes' : 'No'}</Text>
                </Pressable>
              ))}
            </View>
            {isSubcategory && (
              <View className="space-y-1">
                <Text className="text-xs font-semibold text-slate-700">Select Approved Parent Category</Text>
                <View className="flex-row flex-wrap gap-2">
                  {parentCategories.map((cat) => (
                    <Pressable
                      key={cat._id}
                      onPress={() => setParentCategoryId(cat._id)}
                      className={`px-3 py-1.5 rounded-full border ${parentCategoryId === cat._id ? 'bg-emerald-600 border-emerald-600' : 'border-slate-300'}`}
                    >
                      <Text className={`text-xs ${parentCategoryId === cat._id ? 'text-white font-semibold' : 'text-slate-700'}`}>
                        {cat.name} (L{cat.categoryLevel || 1})
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
            <Text className="text-xs font-semibold text-slate-700">Does GST apply to this category?</Text>
            <View className="flex-row gap-2">
              {[true, false].map((val) => (
                <Pressable
                  key={String(val)}
                  onPress={() => setGstApplicable(val)}
                  className={`px-4 py-2 rounded-lg border ${gstApplicable === val ? 'bg-emerald-50 border-emerald-600' : 'border-slate-300'}`}
                >
                  <Text className="text-xs font-semibold">{val ? 'Yes' : 'No'}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={handleSubmitCas}
              disabled={submitting}
              className="bg-emerald-600 rounded-lg py-2.5 items-center"
            >
              <Text className="text-white text-sm font-semibold">
                {submitting ? 'Submitting...' : 'Submit CAS Application'}
              </Text>
            </Pressable>
          </View>
        )}

        <View className="bg-white rounded-xl p-4 border border-slate-200 space-y-3">
          <Text className="text-sm font-bold text-slate-900">My BAS & CAS Applications</Text>
          {loading ? (
            <Spinner />
          ) : applications.length === 0 ? (
            <Text className="text-xs text-slate-500">No applications submitted yet.</Text>
          ) : (
            applications.map((app) => (
              <View key={app._id} className="border border-slate-200 rounded-lg p-3 space-y-1.5">
                <View className="flex-row justify-between items-center">
                  <Text className="text-xs font-bold text-slate-900">
                    [{app.applicationType}] {app.applicationType === 'BAS' ? app.brandName : app.categoryName}
                  </Text>
                  <Text className="text-xs font-semibold text-indigo-700">{app.status}</Text>
                </View>
                {app.adminRemarks ? (
                  <Text className="text-xs text-slate-600">Remarks: {app.adminRemarks}</Text>
                ) : null}
                <View className="flex-row gap-2 pt-1">
                  {app.applicationType === 'BAS' &&
                    ['PENDING_LOA', 'ADDITIONAL_INFO_REQUIRED'].includes(app.status) && (
                      <Pressable
                        onPress={() => setLoaTargetId(loaTargetId === app._id ? null : app._id)}
                        className="px-2.5 py-1 rounded bg-orange-100"
                      >
                        <Text className="text-xs font-semibold text-orange-800">Upload Missing LOA</Text>
                      </Pressable>
                    )}
                  {!['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(app.status) && (
                    <Pressable
                      onPress={() => handleWithdraw(app._id)}
                      className="px-2.5 py-1 rounded border border-slate-300"
                    >
                      <Text className="text-xs text-slate-700">Withdraw</Text>
                    </Pressable>
                  )}
                </View>
                {loaTargetId === app._id && (
                  <View className="mt-2 space-y-2">
                    <TextInput
                      value={missingLoaUrl}
                      onChangeText={setMissingLoaUrl}
                      placeholder="Enter LOA Document URL"
                      className="border border-orange-300 rounded px-2.5 py-1.5 text-xs"
                    />
                    <Pressable
                      onPress={() => handleUploadMissingLoa(app._id)}
                      className="bg-orange-600 rounded py-1.5 items-center"
                    >
                      <Text className="text-white text-xs font-semibold">Submit LOA</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            ))
          )}
        </View>
      </ScrollView>
    </VendorShell>
  );
}

export default BrandCategoryApplications;
