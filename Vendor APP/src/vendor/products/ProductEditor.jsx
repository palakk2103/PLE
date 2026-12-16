import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, View } from 'react-native';
import { Save, Upload, X, Info, Lock, Plus } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useLocation, useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select, RadioChip } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { CategoryPicker } from './CategoryPicker';
import { SpecificationsForm } from './SpecificationsForm';
import { RefurbishedFields } from './RefurbishedFields';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useVendorProductStore } from '../../modules/Vendor/store/vendorProductStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useBrandStore } from '../../shared/store/brandStore';
import { uploadVendorImage, uploadVendorImages } from '../../modules/Vendor/services/vendorService';
import { emptySpecifications, normalizeSpecifications, cleanSpecificationsForSubmit, validateSpecifications } from '../../shared/utils/productSpecs';
import { parseVariantAxis, buildVariantCombinations, syncVariantPricesWithAxes, buildVariantPayload, normalizeVariantStateForForm } from '../../modules/Vendor/utils/variantHelpers';
import { DEFAULT_REFURBISHED_STATE } from '../../modules/Vendor/utils/refurbishedConstants';
import { pickImageFiles } from '../../services/imagePick';
import api from '../../shared/utils/api';

const UNITS = ['Piece', 'Kilogram', 'Gram', 'Litre', 'Millilitre', 'Pack', 'Box', 'Pair', 'Dozen', 'Meter', 'Set'];
const GST_SLABS = [0, 5, 12, 18, 28];

const EMPTY_FORM = {
  name: '', unit: '', price: '', originalPrice: '', image: '', images: [],
  categoryId: null, subcategoryId: null, isCustomCategory: false, customCategoryName: '', customParentCategoryId: '',
  brandId: null, isCustomBrand: false, customBrandName: '',
  stock: 'in_stock', stockQuantity: '', totalAllowedQuantity: '', minimumOrderQuantity: '',
  warrantyPeriod: '', guaranteePeriod: '', hsnCode: '',
  flashSale: false, isNewArrival: false, isFeatured: false, isVisible: true,
  codAllowed: true, returnable: true, cancelable: true, taxIncluded: false,
  gstMode: 'category', gstRate: 18, description: '', tags: [],
  variants: { sizes: [], colors: [], materials: [], attributes: [], prices: {}, stockMap: {}, imageMap: {}, defaultVariant: {}, defaultSelection: {} },
  seoTitle: '', seoDescription: '', relatedProducts: [], faqs: [], specifications: emptySpecifications(),
  b2bEnabled: false, salesChannel: 'B2C', b2bWholesalePrice: '', b2bMinOrderQty: '', b2bUnitsPerCarton: '', b2bGstRate: '18',
  b2bBulkPricingSlabs: [], b2bGstInvoice: true, b2bPackagingType: 'standard', b2bLeadTimeDays: '', b2bCreditTerms: 'prepaid',
  ...DEFAULT_REFURBISHED_STATE,
};

const normalizeId = (v) => (!v ? null : typeof v === 'object' ? v._id ?? v.id ?? null : v);

/** The web ProductForm's populateForm: a saved product as form state. */
function formFromProduct(product, cats) {
  const categoryId = normalizeId(product.categoryId);
  const category = cats.find((c) => String(c._id ?? c.id) === String(categoryId));
  const parentId = normalizeId(category?.parentId);
  const isSub = Boolean(parentId);
  const brandPending = product.brandApprovalStatus === 'pending' || Boolean(product.customBrandName) || (typeof product.brandId === 'object' && product.brandId?.status === 'pending');
  const categoryPending = product.categoryApprovalStatus === 'pending' || Boolean(product.customCategoryName) || (typeof product.categoryId === 'object' && product.categoryId?.status === 'pending');
  return {
    ...EMPTY_FORM,
    name: product.name || '', unit: product.unit || '', price: product.price || '', originalPrice: product.originalPrice || product.price || '',
    image: product.image || '', images: product.images || [],
    categoryId: categoryPending ? '__custom__' : (isSub ? parentId : (categoryId || null)),
    subcategoryId: categoryPending ? null : (isSub ? categoryId : (normalizeId(product.subcategoryId) || null)),
    isCustomCategory: categoryPending,
    customCategoryName: product.customCategoryName || (typeof product.categoryId === 'object' ? product.categoryId?.name : '') || '',
    customParentCategoryId: product.customParentCategoryId || (isSub ? parentId : ''),
    brandId: brandPending ? '__custom__' : (normalizeId(product.brandId) || null),
    isCustomBrand: brandPending,
    customBrandName: product.customBrandName || (typeof product.brandId === 'object' ? product.brandId?.name : '') || '',
    stock: product.stock || 'in_stock', stockQuantity: product.stockQuantity ?? '',
    totalAllowedQuantity: product.totalAllowedQuantity || '', minimumOrderQuantity: product.minimumOrderQuantity || '',
    warrantyPeriod: product.warrantyPeriod || '', guaranteePeriod: product.guaranteePeriod || '', hsnCode: product.hsnCode || '',
    flashSale: product.flashSale || false, isNewArrival: product.isNewArrival || false, isFeatured: product.isFeatured || false,
    isVisible: product.isVisible !== undefined ? product.isVisible : true,
    codAllowed: product.codAllowed !== undefined ? product.codAllowed : true,
    returnable: product.returnable !== undefined ? product.returnable : true,
    cancelable: product.cancelable !== undefined ? product.cancelable : true,
    taxIncluded: product.taxIncluded || false,
    gstMode: product.gstMode || 'category',
    gstRate: product.gstRate !== undefined ? Number(product.gstRate) : (product.taxRate ? Number(product.taxRate) : 18),
    description: product.description || '', tags: product.tags || [],
    variants: normalizeVariantStateForForm(product.variants || {}, product.price),
    seoTitle: product.seoTitle || '', seoDescription: product.seoDescription || '', relatedProducts: product.relatedProducts || [],
    faqs: Array.isArray(product.faqs) ? product.faqs : [],
    specifications: normalizeSpecifications(product.specifications),
    b2bEnabled: product.b2bEnabled || false,
    salesChannel: product.salesChannel || (product.b2bEnabled ? 'BOTH' : 'B2C'),
    b2bWholesalePrice: product.b2bWholesalePrice || '', b2bMinOrderQty: product.b2bMinOrderQty || '', b2bUnitsPerCarton: product.b2bUnitsPerCarton || '',
    b2bGstRate: product.b2bGstRate || '18', b2bBulkPricingSlabs: Array.isArray(product.b2bBulkPricingSlabs) ? product.b2bBulkPricingSlabs : [],
    b2bGstInvoice: product.b2bGstInvoice !== undefined ? product.b2bGstInvoice : true,
    b2bPackagingType: product.b2bPackagingType || 'standard', b2bLeadTimeDays: product.b2bLeadTimeDays || '', b2bCreditTerms: product.b2bCreditTerms || 'prepaid',
    condition: product.condition || 'brand_new', refurbishedGrade: product.refurbishedGrade || '',
    refurbishedWarrantyDuration: product.refurbishedWarrantyDuration || 'none',
    deviceHealthBattery: product.deviceHealthBattery !== undefined ? product.deviceHealthBattery : 100,
    deviceHealthCosmetic: product.deviceHealthCosmetic || 'excellent', deviceHealthFunctional: product.deviceHealthFunctional || 'fully_working',
    isTested: product.isTested || false, isFullyFunctional: product.isFullyFunctional || false, isCertified: product.isCertified || false,
    refurbishedOriginalMrp: product.refurbishedOriginalMrp || '', refurbishedSellingPrice: product.refurbishedSellingPrice || '',
    accessoryCharger: product.accessoryCharger || false, accessoryBox: product.accessoryBox || false, accessoryOthers: product.accessoryOthers || false,
    cosmeticDamageNotes: product.cosmeticDamageNotes || '', productAgeMonths: product.productAgeMonths || '', purchaseYear: product.purchaseYear || '',
    repairHistory: product.repairHistory || '', refurbishedApprovalStatus: product.refurbishedApprovalStatus || 'approved',
  };
}

function Section({ title, subtitle, children, right }) {
  return (
    <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5 gap-3">
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-[15px] font-bold text-gray-900 dark:text-white">{title}</Text>
          {subtitle ? <Text className="text-xs text-gray-500 mt-0.5">{subtitle}</Text> : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

function Field({ label, required, children, hint }) {
  return (
    <View>
      {label ? <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">{label}{required ? <Text className="text-red-500"> *</Text> : null}</Text> : null}
      {children}
      {hint ? <Text className="text-[11px] text-gray-400 mt-1">{hint}</Text> : null}
    </View>
  );
}

function Toggle({ label, checked, onChange }) {
  return (
    <Pressable onPress={() => onChange(!checked)} className="flex-row items-center gap-2.5 py-2" style={{ width: '50%' }}>
      <Checkbox checked={checked} onChange={onChange} accessibilityLabel={label} />
      <Text className="text-[13px] text-gray-700 dark:text-gray-300 flex-1">{label}</Text>
    </Pressable>
  );
}

/** Sizes / Colors: chips with a remove ×, and an input that adds comma-separated values. */
function AxisEditor({ label, values, input, onInput, onAdd, onRemove, placeholder }) {
  return (
    <Field label={label}>
      {values.length ? (
        <View className="flex-row flex-wrap gap-1.5 mb-2">
          {values.map((v) => (
            <View key={v} className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-white/10">
              <Text className="text-xs text-gray-800 dark:text-gray-100">{v}</Text>
              <Pressable onPress={() => onRemove(v)} hitSlop={6} accessibilityLabel={`Remove ${v}`}><X size={12} color="#6B7280" /></Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <View className="flex-row gap-2">
        <View className="flex-1"><TextField value={input} onChangeText={onInput} placeholder={placeholder} onSubmitEditing={onAdd} returnKeyType="done" blurOnSubmit={false} /></View>
        <Pressable onPress={onAdd} className="px-4 rounded-xl bg-gray-800 dark:bg-white/20 items-center justify-center"><Text className="text-xs font-bold text-white">Add</Text></Pressable>
      </View>
    </Field>
  );
}

/** One size/colour/attribute combination's price, stock and image. */
function VariantRow({ combo, price, stock, image, onPrice, onStock, onImage }) {
  return (
    <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 border border-gray-200 dark:border-white/10 gap-2">
      <Text className="text-xs font-bold text-gray-800 dark:text-gray-100">{combo.label || `${combo.size || 'Any Size'} / ${combo.color || 'Any Color'}`}</Text>
      <View className="flex-row gap-2 items-center">
        <View className="flex-1"><TextField value={price === undefined || price === null ? '' : String(price)} onChangeText={onPrice} keyboardType="decimal-pad" placeholder="Use base price" /></View>
        <View className="flex-1"><TextField value={stock === undefined || stock === null ? '' : String(stock)} onChangeText={onStock} keyboardType="number-pad" placeholder="Variant stock" /></View>
        <Pressable onPress={onImage} className="w-12 h-12 rounded-xl border border-gray-300 dark:border-white/20 items-center justify-center overflow-hidden">
          {image ? <Image source={{ uri: image }} style={{ width: 48, height: 48 }} /> : <Upload size={16} color="#6B7280" />}
        </Pressable>
      </View>
    </View>
  );
}

/**
 * Port of Vendor/pages/products/AddProduct and ProductForm (one form; the
 * route decides add or edit). Step 1 is the product, step 2 its
 * specifications, as on the web.
 */
export function ProductEditor() {
  const navigate = useNavigate();
  const { id } = useParams();
  const { search } = useLocation();
  const isEdit = Boolean(id && id !== 'new');
  const { vendor, refreshProfile } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const managed = vendor?.role === 'managed_vendor';
  const b2bApproved = managed || String(vendor?.b2bSellingStatus || '').toLowerCase() === 'approved';
  const { addProduct, editProduct, fetchProductById, getById, isSaving } = useVendorProductStore();
  const { categories, initialize: initCategories } = useCategoryStore();
  const { brands, initialize: initBrands } = useBrandStore();

  const [form, setForm] = useState(EMPTY_FORM);
  const [b2bSettings, setB2bSettings] = useState(null);
  const [gstData, setGstData] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [step, setStep] = useState(1);
  const [specTemplate, setSpecTemplate] = useState([]);
  const [specErrors, setSpecErrors] = useState({});
  const [axisInput, setAxisInput] = useState({ sizes: '', colors: '' });
  const [savedCategory, setSavedCategory] = useState({ id: '', name: '' });
  const [loadingProduct, setLoadingProduct] = useState(isEdit);
  const [adminBlock, setAdminBlock] = useState(null);
  const scroll = useRef(null);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const patch = (p) => setForm((f) => ({ ...f, ...p }));

  // ?condition=refurbished from "Add Refurbished Product"
  useEffect(() => {
    if (isEdit) return;
    const cond = new URLSearchParams(search || '').get('condition');
    if (cond && ['refurbished', 'renewed', 'open_box', 'brand_new'].includes(cond)) set('condition', cond);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, isEdit]);

  useEffect(() => {
    initCategories();
    initBrands();
    if (isEdit) refreshProfile?.();
    api.get('/settings/b2b').then((res) => { const s = res?.data?.data || res?.data || res; if (s) setB2bSettings(s); }).catch(() => {});
    api.get('/vendor/gst-settings').then((res) => { const p = res?.data?.data || res?.data || res; if (p) setGstData(p); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isEdit || !vendorId) return;
    const apply = (p) => {
      setAdminBlock(p.adminBlock?.isBlocked ? p.adminBlock : null);
      setForm(formFromProduct(p, categories));
      setSavedCategory({ id: normalizeId(p.categoryId) || '', name: String(p.customCategoryName || (typeof p.categoryId === 'object' ? p.categoryId?.name : '') || '').trim().toLowerCase() });
    };
    const cached = getById(id);
    if (cached) { apply(cached); setLoadingProduct(false); }
    fetchProductById(id).then((p) => {
      setLoadingProduct(false);
      if (!p && !cached) {
        toast.error('Product not found');
        navigate('/vendor/products/manage-products', { replace: true });
        return;
      }
      if (p) apply(p);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEdit, id, vendorId, categories.length]);

  const combos = useMemo(
    () => buildVariantCombinations(form.variants?.sizes || [], form.variants?.colors || [], form.variants?.attributes || []),
    [form.variants?.sizes, form.variants?.colors, form.variants?.attributes],
  );

  /* ── GST: the category's rate (vendor rule, else platform) ── */
  const selectedCatId = form.subcategoryId || form.categoryId;
  const vendorRule = (gstData?.categoryGstRates || []).find((r) => String(r.categoryId) === String(selectedCatId));
  const matchedCategory = (categories || []).find((c) => String(c.id || c._id) === String(selectedCatId));
  const vendorCategoryRate = vendorRule ? vendorRule.gstRate : null;
  const platformCategoryRate = matchedCategory?.gstRate ?? 18;
  const hasVendorRate = vendorCategoryRate !== null && vendorCategoryRate !== undefined;
  const storeGstRate = gstData?.storeDefaultGstRate ?? null;
  const effectiveRate = hasVendorRate ? vendorCategoryRate : (storeGstRate ?? platformCategoryRate);

  /* ── variants ── */
  const updateAxes = (axis, list) => {
    const sizes = axis === 'sizes' ? list : (form.variants?.sizes || []);
    const colors = axis === 'colors' ? list : (form.variants?.colors || []);
    const synced = syncVariantPricesWithAxes(form.variants?.prices || {}, form.variants?.stockMap || {}, form.variants?.imageMap || {}, sizes, colors, form.variants?.attributes || [], form.price);
    setForm((prev) => ({
      ...prev,
      variants: {
        ...prev.variants, sizes, colors, prices: synced.prices, stockMap: synced.stockMap, imageMap: synced.imageMap,
        defaultVariant: { size: String(prev.variants?.defaultVariant?.size || ''), color: String(prev.variants?.defaultVariant?.color || '') },
      },
    }));
  };
  const addAxis = (axis) => {
    const parsed = parseVariantAxis(axisInput[axis]);
    if (!parsed.length) return;
    updateAxes(axis, parseVariantAxis([...(form.variants?.[axis] || []), ...parsed].join(', ')));
    setAxisInput((p) => ({ ...p, [axis]: '' }));
  };
  const removeAxis = (axis, v) => updateAxes(axis, (form.variants?.[axis] || []).filter((x) => String(x) !== String(v)));
  const updateAttributes = (attrs) => {
    const synced = syncVariantPricesWithAxes(form.variants?.prices || {}, form.variants?.stockMap || {}, form.variants?.imageMap || {}, form.variants?.sizes || [], form.variants?.colors || [], attrs, form.price);
    setForm((prev) => ({ ...prev, variants: { ...prev.variants, attributes: attrs, prices: synced.prices, stockMap: synced.stockMap, imageMap: synced.imageMap } }));
  };
  const attrs = Array.isArray(form.variants?.attributes) ? form.variants.attributes : [];
  const setVariantMap = (map, key, value, num) => setForm((prev) => ({
    ...prev,
    variants: { ...prev.variants, [map]: { ...(prev.variants?.[map] || {}), [key]: value === '' ? '' : num(value) } },
  }));

  /* ── media ── */
  const upload = async (multiple, folder, onDone) => {
    const files = await pickImageFiles({ multiple });
    if (!files.length) return;
    setUploading(true);
    try {
      if (multiple) {
        const res = await uploadVendorImages(files, folder);
        const up = res?.data ?? res;
        const urls = Array.isArray(up) ? up.map((u) => u?.url).filter(Boolean) : [];
        onDone(urls);
        toast.success(`${urls.length} image(s) added to gallery`);
      } else {
        const res = await uploadVendorImage(files[0], folder);
        const url = (res?.data ?? res)?.url || '';
        if (url) onDone(url);
      }
    } catch { /* api.js shows the error */ } finally {
      setUploading(false);
    }
  };

  /* ── steps and save ── */
  const next = () => {
    const b2cOnly = managed ? true : form.salesChannel === 'B2C';
    const hasCategory = form.isCustomCategory ? !!form.customCategoryName?.trim() : !!(form.subcategoryId || form.categoryId);
    if (!form.name?.trim()) return toast.error('Please enter the product name');
    if (!hasCategory || form.categoryId === '') return toast.error('Please select a category');
    if (form.stockQuantity === '' || form.stockQuantity === undefined) return toast.error('Please enter stock quantity');
    if (b2cOnly && !form.price) return toast.error('Please enter retail price');
    if (b2cOnly && !(Number(form.price) > 0)) return toast.error('Price must be greater than 0');
    if (b2cOnly && Number(form.price) > 10000000) return toast.error('Price cannot be more than Rs 1,00,00,000');
    if (b2cOnly && Number(form.originalPrice) > 0 && Number(form.originalPrice) < Number(form.price)) return toast.error('Original price cannot be lower than the selling price');
    setStep(2);
    scroll.current?.scrollTo?.({ y: 0, animated: true });
    return null;
  };

  const save = async () => {
    if (isSaving) return;
    const problems = validateSpecifications(form.specifications, specTemplate);
    setSpecErrors(problems);
    if (Object.keys(problems).length) return toast.error(Object.values(problems)[0]);
    const isB2c = managed ? true : form.salesChannel === 'B2C' || form.salesChannel === 'BOTH';
    const isB2b = managed ? false : form.salesChannel === 'B2B' || form.salesChannel === 'BOTH';
    if (!form.name || form.stockQuantity === '' || !form.categoryId) return toast.error('Please fill in all required fields');
    if (isB2c && !form.price) return toast.error('Please enter retail price');
    const finalCategoryId = form.subcategoryId || form.categoryId || null;
    const price = parseFloat(isB2c ? form.price : (form.b2bWholesalePrice || 0));
    const stockQuantity = parseInt(form.stockQuantity, 10);
    if (!Number.isFinite(price) || !Number.isFinite(stockQuantity)) return toast.error('Please enter valid numeric values');
    if ((form.faqs || []).some((f) => { const q = String(f?.question || '').trim(); const a = String(f?.answer || '').trim(); return (q && !a) || (!q && a); })) {
      return toast.error('Each FAQ must have both question and answer');
    }
    const wholesale = form.b2bWholesalePrice ? parseFloat(form.b2bWholesalePrice) : null;
    const moq = form.b2bMinOrderQty ? parseInt(form.b2bMinOrderQty, 10) : null;
    if (isB2b) {
      if (form.b2bWholesalePrice === '' || form.b2bMinOrderQty === '') return toast.error('Please fill in all required B2B wholesale fields');
      if (Number.isNaN(wholesale) || Number.isNaN(moq)) return toast.error('Please enter valid numeric values for B2B fields');
      if (isB2c && b2bSettings?.minWholesaleDiscount) {
        const required = b2bSettings.minWholesaleDiscount;
        if (((price - wholesale) / price) * 100 < required) return toast.error(`B2B Wholesale Price must be at least ${required}% lower than retail price.`);
      }
    }
    const customCategory = form.isCustomCategory || form.categoryId === '__custom__';
    if (customCategory && !form.customCategoryName?.trim()) return toast.error('Please enter a custom category name');
    if (!customCategory && !finalCategoryId) return toast.error('Please select a category');
    const customBrand = form.isCustomBrand || form.brandId === '__custom__';
    if (customBrand && !form.customBrandName?.trim()) return toast.error('Please enter a custom brand name');

    const gst = form.gstMode === 'custom' && form.gstRate !== undefined ? Number(form.gstRate) : effectiveRate;
    const payload = {
      ...form,
      unit: form.unit?.trim() || 'Piece',
      price,
      originalPrice: form.originalPrice ? parseFloat(form.originalPrice) : null,
      stockQuantity,
      totalAllowedQuantity: form.totalAllowedQuantity ? parseInt(form.totalAllowedQuantity, 10) : null,
      minimumOrderQuantity: form.minimumOrderQuantity ? parseInt(form.minimumOrderQuantity, 10) : null,
      warrantyPeriod: form.warrantyPeriod || null,
      guaranteePeriod: form.guaranteePeriod || null,
      hsnCode: form.hsnCode || null,
      categoryId: customCategory ? null : finalCategoryId,
      subcategoryId: customCategory ? null : (form.subcategoryId || null),
      isCustomCategory: customCategory,
      customCategoryName: customCategory ? form.customCategoryName.trim() : null,
      customParentCategoryId: customCategory && form.customParentCategoryId ? form.customParentCategoryId : null,
      brandId: customBrand ? null : (form.brandId || null),
      isCustomBrand: customBrand,
      customBrandName: customBrand ? form.customBrandName.trim() : null,
      faqs: (form.faqs || []).map((f) => ({ question: String(f?.question || '').trim(), answer: String(f?.answer || '').trim() })).filter((f) => f.question && f.answer),
      variants: buildVariantPayload(form.variants || {}),
      specifications: cleanSpecificationsForSubmit(form.specifications),
      gstMode: form.gstMode || 'category',
      gstRate: gst,
      taxRate: gst,
      b2bEnabled: isB2b,
      salesChannel: managed ? 'B2C' : form.salesChannel,
      b2bWholesalePrice: managed ? null : wholesale,
      b2bMinOrderQty: managed ? 1 : moq,
      b2bUnitsPerCarton: form.b2bUnitsPerCarton ? parseInt(form.b2bUnitsPerCarton, 10) : 1,
      b2bGstRate: form.b2bGstRate || '18',
      b2bBulkPricingSlabs: managed ? [] : (form.b2bBulkPricingSlabs || []),
      b2bGstInvoice: form.b2bGstInvoice !== undefined ? form.b2bGstInvoice : true,
      b2bPackagingType: form.b2bPackagingType || 'standard',
      b2bLeadTimeDays: form.b2bLeadTimeDays ? parseInt(form.b2bLeadTimeDays, 10) : 1,
      b2bCreditTerms: form.b2bCreditTerms || 'prepaid',
    };
    const result = isEdit ? await editProduct(id, payload) : await addProduct(payload);
    if (result) navigate('/vendor/products/manage-products', { replace: true });
    return null;
  };

  if (isEdit && loadingProduct && !form.name) {
    return <VendorShell title="Edit Product" back><Text className="text-center text-gray-500 py-10">Loading product...</Text></VendorShell>;
  }

  const showRetail = form.salesChannel === 'B2C' || form.salesChannel === 'BOTH' || managed;
  const brandOptions = [
    { value: '', label: 'Select Brand' },
    { value: '__custom__', label: '✨ + Add Custom Brand (Not Listed)' },
    ...brands.filter((b) => b.isActive !== false && b.status !== 'rejected').map((b) => ({ value: String(b.id || b._id), label: b.name })),
  ];
  const specCategoryId = form.isCustomCategory
    ? (isEdit && String(form.customCategoryName || '').trim().toLowerCase() === savedCategory.name ? savedCategory.id : '')
    : (form.subcategoryId || form.categoryId);

  return (
    <VendorShell title={isEdit ? 'Edit Product' : 'Add Product'} back scroll={false}>
      <ScrollView ref={scroll} contentContainerClassName="p-4 gap-4 pb-28" keyboardShouldPersistTaps="handled">
        {isEdit && adminBlock ? (
          <View className="rounded-xl bg-red-50 border border-red-200 p-3 gap-1">
            <Text className="text-xs font-bold text-red-700">This product is blocked by the Admin and is hidden from customers.</Text>
            <Text className="text-xs text-red-700">Reason: {adminBlock.reason}</Text>
            <Text className="text-[11px] text-red-600">You can fix the issue and save. It will go live again once the Admin unblocks it.</Text>
          </View>
        ) : null}
        <View className="flex-row gap-2">
          {[{ n: 1, label: 'Product Details' }, { n: 2, label: 'Specifications' }].map((s) => (
            <Pressable key={s.n} onPress={() => (s.n === 1 ? setStep(1) : next())} className={`flex-1 flex-row items-center gap-2 p-2.5 rounded-xl border ${step === s.n ? 'border-[#AE020B] bg-red-50 dark:bg-red-950/20' : 'border-gray-200 dark:border-white/10'}`}>
              <View className={`w-6 h-6 rounded-full items-center justify-center ${step >= s.n ? 'bg-[#AE020B]' : 'bg-gray-300'}`}><Text className="text-xs font-bold text-white">{s.n}</Text></View>
              <Text className={`text-xs font-semibold ${step === s.n ? 'text-[#AE020B]' : 'text-gray-500'}`}>{s.label}</Text>
            </Pressable>
          ))}
        </View>

        {step === 1 ? (
          <>
            {managed ? (
              <View className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex-row gap-2.5">
                <Info size={18} color="#2563EB" />
                <View className="flex-1">
                  <Text className="text-sm font-bold text-blue-900">Admin-Moderated Listing & Channel Placement</Text>
                  <Text className="text-xs text-blue-800 mt-0.5">As a managed vendor, you only need to enter the standard product information and pricing. The admin will review your listing and assign where it should be published (B2C Marketplace, B2B Wholesale, or Both).</Text>
                </View>
              </View>
            ) : (
              <Section title="Sales Channel" right={!b2bApproved ? <View className="flex-row items-center gap-1"><Lock size={11} color="#B45309" /><Text className="text-[10px] font-bold text-amber-700">B2B Locked</Text></View> : null}>
                <View className="flex-row gap-2">
                  {['B2C', 'B2B', 'BOTH'].map((ch) => {
                    const locked = ch !== 'B2C' && !b2bApproved;
                    const on = form.salesChannel === ch;
                    return (
                      <Pressable
                        key={ch}
                        onPress={() => (locked ? toast.error('B2B selling requires GST verification and Admin approval.') : set('salesChannel', ch))}
                        className={`flex-1 h-10 rounded-lg border flex-row items-center justify-center gap-1 ${locked ? 'bg-gray-100 border-gray-200 opacity-70' : on ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-300 dark:border-white/20'}`}
                      >
                        {locked ? <Lock size={12} color="#9CA3AF" /> : null}
                        <Text className={`text-sm font-semibold ${locked ? 'text-gray-400' : on ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{ch}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                {!b2bApproved ? (
                  <View className="p-3 rounded-lg bg-amber-50 border border-amber-200 gap-2">
                    <Text className="text-xs text-amber-800">Wholesale B2B selling is locked. Submit your GST certificate to unlock B2B sales.</Text>
                    <Pressable onPress={() => navigate('/vendor/b2b-application')} className="self-start"><Text className="text-xs font-bold text-amber-700">Apply for B2B Selling →</Text></Pressable>
                  </View>
                ) : null}
              </Section>
            )}

            <Section title="Basic Information">
              <Field label="Product Name" required><TextField value={form.name} onChangeText={(v) => set('name', v)} placeholder="Enter product name" /></Field>
              <Field label="Unit">
                <TextField value={form.unit} onChangeText={(v) => set('unit', v)} placeholder="e.g., Piece, Kilogram, Gram, Litre, Pair" />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1.5 pt-2">
                  {UNITS.map((u) => (
                    <Pressable key={u} onPress={() => set('unit', u)} className={`px-2.5 py-1 rounded-full border ${form.unit === u ? 'bg-[#AE020B] border-[#AE020B]' : 'border-gray-300 dark:border-white/20'}`}>
                      <Text className={`text-[11px] ${form.unit === u ? 'text-white' : 'text-gray-600 dark:text-gray-300'}`}>{u}</Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </Field>
              <CategoryPicker
                value={form.categoryId}
                subcategoryId={form.subcategoryId}
                isCustomCategory={form.isCustomCategory}
                customCategoryName={form.customCategoryName}
                customParentCategoryId={form.customParentCategoryId}
                isRefurbished={form.condition && form.condition !== 'brand_new'}
                onPatch={patch}
              />
              <View>
                <View className="flex-row items-center justify-between mb-1.5">
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">Brand</Text>
                  {form.brandId !== '__custom__' ? <Pressable onPress={() => patch({ brandId: '__custom__', isCustomBrand: true })} hitSlop={6}><Text className="text-[11px] font-bold text-[#AE020B]">+ Brand not listed?</Text></Pressable> : null}
                </View>
                <Select
                  value={form.brandId || ''}
                  options={brandOptions}
                  title="Brand"
                  onChange={(v) => setForm((f) => ({ ...f, brandId: v, isCustomBrand: v === '__custom__', customBrandName: v === '__custom__' ? f.customBrandName : '' }))}
                />
                {form.isCustomBrand || form.brandId === '__custom__' ? (
                  <View className="mt-2 p-3 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 gap-2">
                    <View className="flex-row items-center justify-between">
                      <Text className="text-xs font-bold text-amber-900 dark:text-amber-200">Custom Brand Name * · Requires Admin Approval</Text>
                      <Pressable onPress={() => patch({ brandId: '', isCustomBrand: false, customBrandName: '' })} hitSlop={6}><Text className="text-[11px] font-bold text-gray-600">Cancel</Text></Pressable>
                    </View>
                    <TextField value={form.customBrandName} onChangeText={(v) => set('customBrandName', v)} placeholder="e.g. Apex Electronics, Organic Glow" />
                    <Text className="text-[11px] text-amber-800 dark:text-amber-300">This brand and product will be reviewed by the admin. Once approved, the product goes live and the brand will be saved in your dropdown permanently!</Text>
                  </View>
                ) : null}
              </View>
              <Field label="Description"><TextField multiline value={form.description} onChangeText={(v) => set('description', v)} placeholder="Enter product description..." /></Field>
            </Section>

            {showRetail ? (
              <Section title="Pricing">
                <View className="flex-row gap-2">
                  <View className="flex-1"><Field label="Price" required><TextField value={String(form.price)} onChangeText={(v) => set('price', v)} keyboardType="decimal-pad" placeholder="0.00" /></Field></View>
                  <View className="flex-1"><Field label="Original Price (for discount)"><TextField value={String(form.originalPrice)} onChangeText={(v) => set('originalPrice', v)} keyboardType="decimal-pad" placeholder="0.00" /></Field></View>
                </View>
              </Section>
            ) : null}

            <Section title="GST Configuration" subtitle="Set GST rate manually according to your billing setup or use category default.">
              <View className="gap-2">
                <RadioChip
                  label={hasVendorRate ? `Use My Category GST (${vendorCategoryRate}%)` : storeGstRate !== null ? `Use My Store GST (${storeGstRate}%)` : `Use Category GST (${platformCategoryRate}%)`}
                  checked={(form.gstMode || 'category') === 'category'}
                  onPress={() => set('gstMode', 'category')}
                />
                <RadioChip label="Custom GST (per your invoice/billing setup)" checked={form.gstMode === 'custom'} onPress={() => set('gstMode', 'custom')} />
              </View>
              {form.gstMode === 'custom' ? (
                <View className="gap-2">
                  <View className="flex-row flex-wrap gap-2">
                    {GST_SLABS.map((r) => (
                      <Pressable key={r} onPress={() => patch({ gstRate: r, taxRate: r })} className={`px-3 py-1.5 rounded-lg border ${Number(form.gstRate) === r ? 'bg-emerald-600 border-emerald-600' : 'border-gray-200 dark:border-white/20'}`}>
                        <Text className={`text-xs font-bold ${Number(form.gstRate) === r ? 'text-white' : 'text-gray-700 dark:text-gray-200'}`}>{r}%</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Field label="Custom GST Rate (%)" required>
                    <TextField value={String(form.gstRate ?? '')} onChangeText={(v) => { const n = Math.max(0, Math.min(100, Number(v) || 0)); patch({ gstRate: v === '' ? '' : n, taxRate: n }); }} keyboardType="decimal-pad" placeholder="e.g. 18" />
                  </Field>
                </View>
              ) : (
                <View className="p-2.5 rounded-lg bg-gray-50 dark:bg-white/5 flex-row gap-2">
                  <Info size={14} color="#6B7280" />
                  <Text className="text-xs text-gray-600 dark:text-gray-300 flex-1">Active effective GST: <Text className="font-bold">{effectiveRate}%</Text> {hasVendorRate ? '(Store Category Rule)' : storeGstRate !== null ? '(Store Global Rate)' : '(Platform Category Default)'}. You can customize category rates in GST Settings.</Text>
                </View>
              )}
            </Section>

            <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5">
              <RefurbishedFields form={form} set={set} />
            </View>

            {!managed && (form.salesChannel === 'B2B' || form.salesChannel === 'BOTH') ? (
              <Section title="B2B / Wholesale Settings" subtitle="Configure wholesale pricing, bulk packaging, and volume discount tiers for business buyers.">
                <View className="flex-row gap-2">
                  <View className="flex-1">
                    <Field label="Wholesale Price (₹)" required>
                      <TextField
                        value={String(form.b2bWholesalePrice)}
                        onChangeText={(v) => setForm((f) => ({ ...f, b2bWholesalePrice: v, ...(f.salesChannel === 'B2B' ? { price: v } : {}) }))}
                        keyboardType="decimal-pad"
                        placeholder="0.00"
                      />
                    </Field>
                  </View>
                  <View className="flex-1"><Field label="Minimum Order Qty (MOQ)" required><TextField value={String(form.b2bMinOrderQty)} onChangeText={(v) => set('b2bMinOrderQty', v)} keyboardType="number-pad" placeholder="e.g., 50" /></Field></View>
                </View>
              </Section>
            ) : null}

            <Section title="Product Media">
              <Field label="Main Image">
                {form.image ? (
                  <View className="flex-row items-center gap-3 mb-2">
                    <Image source={{ uri: form.image }} style={{ width: 80, height: 80, borderRadius: 10 }} />
                    <Pressable onPress={() => set('image', '')}><Text className="text-xs font-semibold text-red-600">Remove Image</Text></Pressable>
                  </View>
                ) : null}
                <Pressable onPress={() => upload(false, 'vendors/products', (url) => { set('image', url); toast.success('Main image uploaded'); })} className="h-11 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 flex-row items-center justify-center gap-2">
                  <Upload size={15} color="#6B7280" /><Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">{form.image ? 'Change Main Image' : 'Choose Main Image'}</Text>
                </Pressable>
              </Field>
              <Field label="Product Gallery (multiple)">
                {form.images?.length ? (
                  <View className="flex-row flex-wrap gap-2 mb-2">
                    {form.images.map((img, i) => (
                      <View key={`${img}-${i}`}>
                        <Image source={{ uri: img }} style={{ width: 70, height: 70, borderRadius: 8 }} />
                        <Pressable onPress={() => set('images', form.images.filter((_, j) => j !== i))} className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-red-600 items-center justify-center" accessibilityLabel="Remove image">
                          <X size={11} color="#FFFFFF" />
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
                <Pressable onPress={() => upload(true, 'vendors/products', (urls) => setForm((f) => ({ ...f, images: [...(f.images || []), ...urls] })))} className="h-11 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 flex-row items-center justify-center gap-2">
                  <Upload size={15} color="#6B7280" /><Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">Choose Gallery Images</Text>
                </Pressable>
                {form.images?.length ? <Text className="text-[11px] text-gray-400 mt-1">{form.images.length} image(s) in gallery</Text> : null}
              </Field>
            </Section>

            <Section title="Inventory">
              <View className="flex-row gap-2">
                <View className="flex-1"><Field label="Stock Quantity" required><TextField value={String(form.stockQuantity)} onChangeText={(v) => set('stockQuantity', v)} keyboardType="number-pad" placeholder="0" /></Field></View>
                <View className="flex-1"><Field label="Stock Status"><Select value={form.stock} onChange={(v) => set('stock', v)} options={[{ value: 'in_stock', label: 'In Stock' }, { value: 'low_stock', label: 'Low Stock' }, { value: 'out_of_stock', label: 'Out of Stock' }]} title="Stock Status" /></Field></View>
              </View>
            </Section>

            <Section title="Product Variants">
              <AxisEditor label="Sizes" values={form.variants?.sizes || []} input={axisInput.sizes} onInput={(v) => setAxisInput((p) => ({ ...p, sizes: v }))} onAdd={() => addAxis('sizes')} onRemove={(v) => removeAxis('sizes', v)} placeholder="e.g. S, M, L" />
              <AxisEditor label="Colors" values={form.variants?.colors || []} input={axisInput.colors} onInput={(v) => setAxisInput((p) => ({ ...p, colors: v }))} onAdd={() => addAxis('colors')} onRemove={(v) => removeAxis('colors', v)} placeholder="e.g. Red, Blue" />
              <View className="gap-2">
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">Dynamic Attributes (optional)</Text>
                  <Pressable onPress={() => updateAttributes([...attrs, { name: '', values: [] }])} hitSlop={6}><Text className="text-xs font-bold text-[#AE020B]">Add Attribute</Text></Pressable>
                </View>
                <Text className="text-[11px] text-gray-400">Example: RAM → 8GB, 16GB | Storage → 128GB, 256GB</Text>
                {attrs.map((a, i) => (
                  <View key={i} className="flex-row gap-2 items-center">
                    <View className="flex-1"><TextField value={a?.name || ''} onChangeText={(v) => updateAttributes(attrs.map((x, j) => (j === i ? { ...x, name: v } : x)))} placeholder="Attribute name" /></View>
                    <View className="flex-[1.4]"><TextField value={(a?.values || []).join(', ')} onChangeText={(v) => updateAttributes(attrs.map((x, j) => (j === i ? { ...x, values: parseVariantAxis(v) } : x)))} placeholder="Values (comma separated)" /></View>
                    <Pressable onPress={() => updateAttributes(attrs.filter((_, j) => j !== i))} hitSlop={8} accessibilityLabel="Remove attribute"><X size={16} color="#DC2626" /></Pressable>
                  </View>
                ))}
              </View>
              {combos.length ? (
                <View className="gap-2">
                  <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">Variant Prices</Text>
                  {combos.map((c) => (
                    <VariantRow
                      key={c.key}
                      combo={c}
                      price={form.variants?.prices?.[c.key]}
                      stock={form.variants?.stockMap?.[c.key]}
                      image={form.variants?.imageMap?.[c.key]}
                      onPrice={(v) => setVariantMap('prices', c.key, v, Number)}
                      onStock={(v) => setVariantMap('stockMap', c.key, v, Number)}
                      onImage={() => upload(false, 'vendors/products/variants', (url) => { setForm((f) => ({ ...f, variants: { ...f.variants, imageMap: { ...(f.variants?.imageMap || {}), [c.key]: url } } })); toast.success('Variant image uploaded'); })}
                    />
                  ))}
                  <View className="flex-row gap-2">
                    <View className="flex-1"><Select value={form.variants?.defaultVariant?.size || ''} onChange={(v) => setForm((f) => ({ ...f, variants: { ...f.variants, defaultVariant: { ...(f.variants?.defaultVariant || {}), size: v } } }))} options={[{ value: '', label: 'Default size (optional)' }, ...(form.variants?.sizes || [])]} title="Default size" /></View>
                    <View className="flex-1"><Select value={form.variants?.defaultVariant?.color || ''} onChange={(v) => setForm((f) => ({ ...f, variants: { ...f.variants, defaultVariant: { ...(f.variants?.defaultVariant || {}), color: v } } }))} options={[{ value: '', label: 'Default color (optional)' }, ...(form.variants?.colors || [])]} title="Default color" /></View>
                  </View>
                </View>
              ) : null}
            </Section>

            <Section title="Tags">
              <TagsInput tags={form.tags || []} onChange={(tags) => set('tags', tags)} />
            </Section>

            <Section title="Product Options">
              <View className="flex-row flex-wrap">
                <Toggle label="Flash Sale" checked={form.flashSale} onChange={(v) => set('flashSale', v)} />
                <Toggle label="New Arrival" checked={form.isNewArrival} onChange={(v) => set('isNewArrival', v)} />
                <Toggle label="Featured Product" checked={form.isFeatured} onChange={(v) => set('isFeatured', v)} />
                <Toggle label="Visible to Customers" checked={form.isVisible} onChange={(v) => set('isVisible', v)} />
              </View>
            </Section>

            <Section title="Product FAQs" right={<Pressable onPress={() => set('faqs', [...(form.faqs || []), { question: '', answer: '' }])} className="flex-row items-center gap-1"><Plus size={13} color="#AE020B" /><Text className="text-xs font-bold text-[#AE020B]">Add FAQ</Text></Pressable>}>
              {(form.faqs || []).map((f, i) => (
                <View key={i} className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-2">
                  <View className="flex-row justify-between">
                    <Text className="text-xs font-bold text-gray-700 dark:text-gray-300">FAQ #{i + 1}</Text>
                    <Pressable onPress={() => set('faqs', form.faqs.filter((_, j) => j !== i))} hitSlop={6}><Text className="text-xs font-semibold text-red-600">Remove</Text></Pressable>
                  </View>
                  <TextField value={f.question || ''} onChangeText={(v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, question: v } : x)))} placeholder="Question" />
                  <TextField multiline value={f.answer || ''} onChangeText={(v) => set('faqs', form.faqs.map((x, j) => (j === i ? { ...x, answer: v } : x)))} placeholder="Answer" />
                </View>
              ))}
              {!(form.faqs || []).length ? <Text className="text-xs text-gray-400">No FAQs added yet.</Text> : null}
            </Section>
          </>
        ) : (
          <View className="bg-white dark:bg-[#1A1A1A] rounded-xl p-4 border border-gray-200 dark:border-white/5">
            <SpecificationsForm
              categoryId={specCategoryId}
              value={form.specifications}
              onChange={(specifications) => set('specifications', specifications)}
              onTemplateLoaded={setSpecTemplate}
              errors={specErrors}
            />
          </View>
        )}
      </ScrollView>

      <View className="absolute left-0 right-0 bottom-0 flex-row gap-2 p-3 bg-white dark:bg-[#121212] border-t border-gray-200 dark:border-white/10">
        <Pressable onPress={() => (step === 2 ? setStep(1) : navigate('/vendor/products/manage-products'))} className="h-12 px-5 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center">
          <Text className="font-semibold text-gray-700 dark:text-gray-200">{step === 2 ? 'Back' : 'Cancel'}</Text>
        </Pressable>
        {step === 1 ? (
          <Pressable onPress={next} className="flex-1 h-12 rounded-xl bg-[#AE020B] items-center justify-center">
            <Text className="font-bold text-white">Next: Specifications & Details</Text>
          </Pressable>
        ) : (
          <Pressable onPress={save} disabled={isSaving || uploading} className={`flex-1 h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${isSaving || uploading ? 'opacity-60' : ''}`}>
            {isSaving || uploading ? <Spinner size={16} /> : <Save size={16} color="#FFFFFF" />}
            <Text className="font-bold text-white">{uploading ? 'Uploading Media...' : isSaving ? (isEdit ? 'Saving...' : 'Creating...') : (isEdit ? 'Save Product' : 'Create Product')}</Text>
          </Pressable>
        )}
      </View>
      {uploading ? (
        <View className="absolute top-16 self-center px-3 py-1.5 rounded-full bg-black/70 flex-row items-center gap-2">
          <Spinner size={12} /><Text className="text-xs text-white">Uploading...</Text>
        </View>
      ) : null}
    </VendorShell>
  );
}

const parseTags = (text) => text.split(',').map((t) => t.trim()).filter(Boolean);

/**
 * Tags as comma-separated text. The list updates on every key, as on the
 * web, but the text keeps what was typed (a trailing comma, spaces) until the
 * tags change from outside (a product loaded).
 */
function TagsInput({ tags, onChange }) {
  const [text, setText] = useState(tags.join(', '));
  useEffect(() => {
    setText((t) => (parseTags(t).join('|') === tags.join('|') ? t : tags.join(', ')));
  }, [tags]);
  return (
    <Field hint="Separate tags with commas">
      <TextField value={text} onChangeText={(t) => { setText(t); onChange(parseTags(t)); }} placeholder="tag1, tag2, tag3" />
    </Field>
  );
}

export function VendorAddProduct() {
  return <ProductEditor />;
}

export function VendorProductForm() {
  return <ProductEditor />;
}

export default ProductEditor;
