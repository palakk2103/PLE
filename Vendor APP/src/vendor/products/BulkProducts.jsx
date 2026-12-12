import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';
import { Box, Download, Plus, Copy, Trash2, UploadCloud, CheckCircle, AlertCircle, Pencil, Upload } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Checkbox } from '../../kit/web';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Chips, money } from '../components/ui';
import { createBulkProducts, uploadVendorImage } from '../../modules/Vendor/services/vendorService';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { useCategoryStore } from '../../shared/store/categoryStore';
import { useBrandStore } from '../../shared/store/brandStore';
import { pickSheetRows, shareSheet } from '../../services/sheet';
import { pickImageFiles } from '../../services/imagePick';

const SAMPLE_PRODUCT_DATA = [
  { 'Product Name': 'Premium Cotton T-Shirt', 'Category Name': 'Apparel', 'Subcategory Name': 'Men T-Shirts', 'Brand Name': 'Puma', 'Product Image URL': 'https://images.unsplash.com/photo-1521572267360-ee0c2909d518?w=500', 'Selling Price (₹)': 499, 'Original MRP (₹)': 999, 'Stock Quantity': 50, Unit: 'Piece', 'HSN Code': '610910', 'Min Order Qty': 1, 'Max Allowed Qty': 100, 'Warranty Period': '6 Months', 'Guarantee Period': '', 'Sales Channel (B2C/B2B/BOTH)': 'BOTH', 'B2B Wholesale Price (₹)': 350, 'B2B Min Order Qty': 5, 'B2B Units Per Carton': 24, 'B2B GST Rate (%)': 18, 'B2B Lead Time (Days)': 3, 'Condition (brand_new/open_box/refurbished)': 'brand_new', 'Refurbished Grade (A/B/C)': '', 'COD Allowed (Yes/No)': 'Yes', 'Returnable (Yes/No)': 'Yes', 'Cancelable (Yes/No)': 'Yes', 'Tax Included (Yes/No)': 'No', Description: 'High quality 100% cotton breathable fabric.' },
  { 'Product Name': 'Wireless Headphones (Refurbished Grade A)', 'Category Name': 'Electronics', 'Subcategory Name': 'Audio', 'Brand Name': 'Sony', 'Product Image URL': 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500', 'Selling Price (₹)': 2999, 'Original MRP (₹)': 4999, 'Stock Quantity': 15, Unit: 'Piece', 'HSN Code': '851830', 'Min Order Qty': 1, 'Max Allowed Qty': 10, 'Warranty Period': '1 Year', 'Guarantee Period': '1 Year', 'Sales Channel (B2C/B2B/BOTH)': 'B2C', 'B2B Wholesale Price (₹)': '', 'B2B Min Order Qty': 1, 'B2B Units Per Carton': '', 'B2B GST Rate (%)': 18, 'B2B Lead Time (Days)': '', 'Condition (brand_new/open_box/refurbished)': 'refurbished', 'Refurbished Grade (A/B/C)': 'A', 'COD Allowed (Yes/No)': 'Yes', 'Returnable (Yes/No)': 'Yes', 'Cancelable (Yes/No)': 'Yes', 'Tax Included (Yes/No)': 'Yes', Description: 'Certified refurbished noise cancelling headphones with 1 year seller warranty.' },
];

const DEFAULT_ROW = {
  name: '', image: '', categoryName: '', subcategoryName: '', brandName: '', price: '', originalPrice: '', stockQuantity: 10, unit: 'Piece',
  hsnCode: '', minimumOrderQuantity: 1, totalAllowedQuantity: '', warrantyPeriod: '', guaranteePeriod: '', salesChannel: 'B2C',
  b2bWholesalePrice: '', b2bMinOrderQty: 1, b2bUnitsPerCarton: '', b2bGstRate: '18', b2bLeadTimeDays: '', condition: 'brand_new',
  refurbishedGrade: '', codAllowed: true, returnable: true, cancelable: true, taxIncluded: false, gstMode: 'category', gstRate: 18, description: '',
};

const parseBool = (val, def = true) => {
  if (val === undefined || val === null || val === '') return def;
  if (typeof val === 'boolean') return val;
  const s = String(val).trim().toLowerCase();
  if (['yes', 'true', '1'].includes(s)) return true;
  if (['no', 'false', '0'].includes(s)) return false;
  return def;
};

/** The web's checks: grid rows (`strictPrice` false) allow a 0 price, file rows need more than 0. */
function rowErrors(r, managed, b2bApproved, strictPrice) {
  const e = [];
  if (!String(r.name).trim()) e.push('Missing Product Name');
  if (r.price === '' || Number.isNaN(Number(r.price)) || (strictPrice ? Number(r.price) <= 0 : Number(r.price) < 0)) e.push('Invalid Price');
  if (Number(r.stockQuantity) < 0) e.push('Invalid Stock Quantity');
  const channel = managed ? 'B2C' : (r.salesChannel || 'B2C');
  if (!b2bApproved && (channel === 'B2B' || channel === 'BOTH')) e.push('B2B selling is locked. GST verification & Admin approval required.');
  if (!managed && (channel === 'B2B' || channel === 'BOTH') && (r.b2bWholesalePrice === '' || Number.isNaN(Number(r.b2bWholesalePrice)) || Number(r.b2bWholesalePrice) <= 0)) {
    e.push(`Missing B2B Wholesale Price for ${channel} product`);
  }
  return e;
}

const toPayload = (r, managed) => ({
  name: String(r.name).trim(),
  image: r.image ? String(r.image).trim() : undefined,
  categoryName: String(r.categoryName || '').trim(),
  subcategoryName: String(r.subcategoryName || '').trim(),
  brandName: String(r.brandName || '').trim(),
  price: Number(r.price),
  originalPrice: Number(r.originalPrice || r.price),
  stockQuantity: Number(r.stockQuantity || 0),
  unit: r.unit || 'Piece',
  hsnCode: r.hsnCode || '',
  minimumOrderQuantity: Number(r.minimumOrderQuantity || 1),
  totalAllowedQuantity: r.totalAllowedQuantity ? Number(r.totalAllowedQuantity) : undefined,
  warrantyPeriod: r.warrantyPeriod || '',
  guaranteePeriod: r.guaranteePeriod || '',
  salesChannel: managed ? 'B2C' : (r.salesChannel || 'B2C'),
  b2bWholesalePrice: !managed && r.b2bWholesalePrice ? Number(r.b2bWholesalePrice) : undefined,
  b2bMinOrderQty: !managed && r.b2bMinOrderQty ? Number(r.b2bMinOrderQty) : 1,
  b2bUnitsPerCarton: r.b2bUnitsPerCarton ? Number(r.b2bUnitsPerCarton) : undefined,
  b2bGstRate: r.b2bGstRate || '18',
  b2bLeadTimeDays: r.b2bLeadTimeDays ? Number(r.b2bLeadTimeDays) : undefined,
  condition: r.condition || 'brand_new',
  refurbishedGrade: r.refurbishedGrade || '',
  codAllowed: Boolean(r.codAllowed),
  returnable: Boolean(r.returnable),
  cancelable: Boolean(r.cancelable),
  taxIncluded: Boolean(r.taxIncluded),
  description: r.description || '',
});

function L({ label, children }) {
  return (
    <View className="flex-1">
      <Text className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">{label}</Text>
      {children}
    </View>
  );
}

function Flag({ label, checked, onChange }) {
  return (
    <Pressable onPress={() => onChange(!checked)} className="flex-row items-center gap-2 py-1.5" style={{ width: '50%' }}>
      <Checkbox checked={checked} onChange={onChange} accessibilityLabel={label} />
      <Text className="text-xs text-gray-700 dark:text-gray-300">{label}</Text>
    </Pressable>
  );
}

/** Every column of a product row, in a sheet (module level so inputs keep focus). */
function ProductRowEditor({ row, managed, categories, brands, onChange, onClose, title, onPickImage }) {
  if (!row) return null;
  const set = (k) => (v) => onChange({ ...row, [k]: v });
  const mains = categories.filter((c) => !c.parentId);
  const parent = mains.find((c) => c.name === row.categoryName);
  const subs = parent ? categories.filter((c) => String(c.parentId?._id ?? c.parentId) === String(parent._id ?? parent.id)) : [];
  return (
    <BottomSheet open onClose={onClose} title={title} fullScreen footer={(
      <Pressable onPress={onClose} className="h-12 rounded-xl bg-[#AE020B] items-center justify-center"><Text className="text-white font-bold">Done</Text></Pressable>
    )}>
      <View className="gap-3 pb-4">
        <L label="Product Name *"><TextField value={row.name} onChangeText={set('name')} placeholder="Product name" /></L>
        <View className="flex-row items-center gap-3">
          {row.image ? <Image source={{ uri: row.image }} style={{ width: 56, height: 56, borderRadius: 8 }} /> : null}
          <Pressable onPress={onPickImage} className="flex-1 h-11 rounded-xl border-2 border-dashed border-gray-300 dark:border-zinc-700 flex-row items-center justify-center gap-2"><Upload size={14} color="#6B7280" /><Text className="text-xs font-semibold text-gray-600 dark:text-gray-300">{row.image ? 'Change Image' : 'Upload Image'}</Text></Pressable>
        </View>
        <L label="Or image URL"><TextField value={row.image} onChangeText={set('image')} placeholder="https://..." autoCapitalize="none" /></L>
        <View className="flex-row gap-2">
          <L label="Category"><Select value={row.categoryName} onChange={(v) => onChange({ ...row, categoryName: v, subcategoryName: '' })} options={[{ value: '', label: '-- Main Category --' }, ...mains.map((c) => c.name)]} title="Category" /></L>
          <L label="Subcategory"><Select value={row.subcategoryName} onChange={set('subcategoryName')} options={[{ value: '', label: '-- Subcategory --' }, ...subs.map((c) => c.name)]} title="Subcategory" disabled={!subs.length} /></L>
        </View>
        <L label="Brand"><Select value={row.brandName} onChange={set('brandName')} options={[{ value: '', label: '-- Brand --' }, ...brands.map((b) => b.name)]} title="Brand" /></L>
        <View className="flex-row gap-2">
          <L label="Price (₹) *"><TextField value={String(row.price)} onChangeText={set('price')} keyboardType="decimal-pad" /></L>
          <L label="Original MRP (₹)"><TextField value={String(row.originalPrice)} onChangeText={set('originalPrice')} keyboardType="decimal-pad" /></L>
        </View>
        <View className="flex-row gap-2">
          <L label="Stock Qty"><TextField value={String(row.stockQuantity)} onChangeText={set('stockQuantity')} keyboardType="number-pad" /></L>
          <L label="Unit"><TextField value={row.unit} onChangeText={set('unit')} /></L>
          <L label="HSN Code"><TextField value={row.hsnCode} onChangeText={set('hsnCode')} keyboardType="number-pad" /></L>
        </View>
        <View className="flex-row gap-2">
          <L label="Min Qty"><TextField value={String(row.minimumOrderQuantity)} onChangeText={set('minimumOrderQuantity')} keyboardType="number-pad" /></L>
          <L label="Max Qty"><TextField value={String(row.totalAllowedQuantity)} onChangeText={set('totalAllowedQuantity')} keyboardType="number-pad" /></L>
        </View>
        <View className="flex-row gap-2">
          <L label="Warranty"><TextField value={row.warrantyPeriod} onChangeText={set('warrantyPeriod')} placeholder="e.g. 1 Year" /></L>
          <L label="Guarantee"><TextField value={row.guaranteePeriod} onChangeText={set('guaranteePeriod')} placeholder="e.g. 6 Months" /></L>
        </View>
        {!managed ? (
          <>
            <L label="Sales Channel"><Select value={row.salesChannel} onChange={set('salesChannel')} options={['B2C', 'B2B', 'BOTH']} title="Sales Channel" /></L>
            {row.salesChannel !== 'B2C' ? (
              <>
                <View className="flex-row gap-2">
                  <L label="B2B Price (₹) *"><TextField value={String(row.b2bWholesalePrice)} onChangeText={set('b2bWholesalePrice')} keyboardType="decimal-pad" /></L>
                  <L label="B2B Min Qty"><TextField value={String(row.b2bMinOrderQty)} onChangeText={set('b2bMinOrderQty')} keyboardType="number-pad" /></L>
                </View>
                <View className="flex-row gap-2">
                  <L label="Units/Carton"><TextField value={String(row.b2bUnitsPerCarton)} onChangeText={set('b2bUnitsPerCarton')} keyboardType="number-pad" /></L>
                  <L label="GST Rate (%)"><Select value={String(row.b2bGstRate)} onChange={set('b2bGstRate')} options={['0', '5', '12', '18', '28']} title="GST Rate" /></L>
                  <L label="Lead Days"><TextField value={String(row.b2bLeadTimeDays)} onChangeText={set('b2bLeadTimeDays')} keyboardType="number-pad" /></L>
                </View>
              </>
            ) : null}
          </>
        ) : null}
        <View className="flex-row gap-2">
          <L label="Condition"><Select value={row.condition} onChange={set('condition')} options={[{ value: 'brand_new', label: 'Brand New' }, { value: 'open_box', label: 'Open Box' }, { value: 'refurbished', label: 'Refurbished' }, { value: 'renewed', label: 'Renewed' }]} title="Condition" /></L>
          {row.condition !== 'brand_new' ? <L label="Refurb Grade"><Select value={row.refurbishedGrade} onChange={set('refurbishedGrade')} options={[{ value: '', label: '--' }, 'A', 'B', 'C']} title="Refurbished grade" /></L> : null}
        </View>
        <View className="flex-row flex-wrap">
          <Flag label="COD Allowed" checked={row.codAllowed} onChange={set('codAllowed')} />
          <Flag label="Returnable" checked={row.returnable} onChange={set('returnable')} />
          <Flag label="Cancelable" checked={row.cancelable} onChange={set('cancelable')} />
          <Flag label="Tax Included" checked={row.taxIncluded} onChange={set('taxIncluded')} />
        </View>
        <L label="Description"><TextField multiline value={row.description} onChangeText={set('description')} placeholder="Short description" /></L>
      </View>
    </BottomSheet>
  );
}

function RowCard({ row, index, errors, onEdit, onClone, onRemove }) {
  const ok = !errors?.length;
  return (
    <Pressable onPress={onEdit} className={`bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border ${ok ? 'border-gray-200 dark:border-white/5' : 'border-red-200 dark:border-red-900/50'} gap-1.5`}>
      <View className="flex-row items-center gap-2">
        <Text className="text-xs font-bold text-gray-400">#{index + 1}</Text>
        {row.image ? <Image source={{ uri: row.image }} style={{ width: 28, height: 28, borderRadius: 6 }} /> : null}
        <Text className="flex-1 text-sm font-bold text-gray-900 dark:text-white" numberOfLines={1}>{row.name || 'New product'}</Text>
        {ok ? <CheckCircle size={16} color="#16A34A" /> : <AlertCircle size={16} color="#DC2626" />}
        {onClone ? <Pressable onPress={onClone} hitSlop={8} className="p-1" accessibilityLabel="Duplicate row"><Copy size={15} color="#6B7280" /></Pressable> : null}
        {onRemove ? <Pressable onPress={onRemove} hitSlop={8} className="p-1" accessibilityLabel="Remove row"><Trash2 size={15} color="#DC2626" /></Pressable> : null}
        <Pencil size={14} color="#9CA3AF" />
      </View>
      <Text className="text-xs text-gray-600 dark:text-gray-300" numberOfLines={1}>{[row.categoryName, row.subcategoryName, row.brandName].filter(Boolean).join(' › ') || 'No category'}</Text>
      <Text className="text-xs text-gray-600 dark:text-gray-300">{row.price !== '' ? money(row.price) : 'No price'} · Stock {row.stockQuantity} · {row.salesChannel}{row.condition !== 'brand_new' ? ` · ${row.condition}` : ''}</Text>
      {!ok ? <Text className="text-[11px] text-red-600">{errors.join(', ')}</Text> : null}
    </Pressable>
  );
}

/** Port of Vendor/pages/products/BulkProducts: rows in a grid or from an Excel/CSV sheet, sent to /vendor/products/bulk. */
export function VendorBulkProducts() {
  const navigate = useNavigate();
  const { vendor, refreshProfile } = useVendorAuthStore();
  const managed = vendor?.role === 'managed_vendor';
  const b2bApproved = managed || vendor?.b2bSellingStatus === 'approved';
  const { categories, initialize: initCategories } = useCategoryStore();
  const { brands, initialize: initBrands } = useBrandStore();
  const [tab, setTab] = useState('grid');
  const [busy, setBusy] = useState(false);
  const [gridRows, setGridRows] = useState([{ ...DEFAULT_ROW, id: Date.now() }]);
  const [parsedRows, setParsedRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [result, setResult] = useState(null);

  useEffect(() => { initCategories(); initBrands(); refreshProfile?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const gridErrors = (r) => rowErrors(r, managed, b2bApproved, false);
  const fileErrors = (r) => rowErrors(r, managed, b2bApproved, true);

  const submit = async (products) => {
    setBusy(true);
    try {
      const res = await createBulkProducts(products);
      setResult(res?.data?.data || res?.data || res);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to upload products.');
    } finally {
      setBusy(false);
    }
  };

  const submitGrid = () => {
    const bad = gridRows.map((r, i) => ({ row: i + 1, errors: gridErrors(r) })).filter((r) => r.errors.length);
    if (bad.length) return toast.error(`Please fix: ${bad.map((b) => `Row #${b.row}: ${b.errors.join(', ')}`).join('; ')}`, { duration: 6000 });
    return submit(gridRows.map((r) => toPayload(r, managed)));
  };

  const upload = async () => {
    try {
      const sheet = await pickSheetRows();
      if (!sheet) return;
      if (!sheet.rows.length) return toast.error('The uploaded file is empty or formatted incorrectly.');
      setFileName(sheet.name);
      setParsedRows(sheet.rows.map((row, index) => {
        const price = Number(row['Selling Price (₹)'] || row['Price (₹)'] || row.Price || 0);
        const channelRaw = String(row['Sales Channel (B2C/B2B/BOTH)'] || row['Sales Channel'] || 'B2C').toUpperCase();
        const conditionRaw = String(row['Condition (brand_new/open_box/refurbished)'] || row.Condition || 'brand_new').toLowerCase();
        const gstModeRaw = String(row['GST Mode (category/custom)'] || row['GST Mode'] || 'category').toLowerCase();
        const r = {
          id: index + 1,
          name: String(row['Product Name'] || row.Name || row.Title || '').trim(),
          image: String(row['Product Image URL'] || row['Image URL'] || row.Image || row['Primary Image'] || '').trim(),
          categoryName: String(row['Category Name'] || row.Category || '').trim(),
          subcategoryName: String(row['Subcategory Name'] || row.Subcategory || '').trim(),
          brandName: String(row['Brand Name'] || row.Brand || '').trim(),
          price,
          originalPrice: Number(row['Original MRP (₹)'] || row['Original Price (₹)'] || row['Original Price'] || price),
          stockQuantity: Math.max(0, Number(row['Stock Quantity'] || row.Stock || row.Qty || 0)),
          unit: String(row.Unit || 'Piece').trim(),
          hsnCode: String(row['HSN Code'] || row.HSN || '').trim(),
          minimumOrderQuantity: Number(row['Min Order Qty'] || row['Minimum Order Quantity'] || 1),
          totalAllowedQuantity: row['Max Allowed Qty'] || row['Total Allowed Quantity'] ? Number(row['Max Allowed Qty'] || row['Total Allowed Quantity']) : '',
          warrantyPeriod: String(row['Warranty Period'] || row.Warranty || '').trim(),
          guaranteePeriod: String(row['Guarantee Period'] || row.Guarantee || '').trim(),
          salesChannel: managed ? 'B2C' : (['B2C', 'B2B', 'BOTH'].includes(channelRaw) ? channelRaw : 'B2C'),
          b2bWholesalePrice: managed ? '' : (row['B2B Wholesale Price (₹)'] || row['B2B Price'] ? Number(row['B2B Wholesale Price (₹)'] || row['B2B Price']) : ''),
          b2bMinOrderQty: Number(row['B2B Min Order Qty'] || row['B2B Min Qty'] || 1),
          b2bUnitsPerCarton: row['B2B Units Per Carton'] || row['Units Per Carton'] ? Number(row['B2B Units Per Carton'] || row['Units Per Carton']) : '',
          b2bGstRate: String(row['B2B GST Rate (%)'] || row['GST Rate'] || '18').trim(),
          b2bLeadTimeDays: row['B2B Lead Time (Days)'] || row['Lead Time'] ? Number(row['B2B Lead Time (Days)'] || row['Lead Time']) : '',
          condition: ['brand_new', 'open_box', 'refurbished', 'renewed'].includes(conditionRaw) ? conditionRaw : 'brand_new',
          refurbishedGrade: String(row['Refurbished Grade (A/B/C)'] || row['Refurbished Grade'] || '').trim().toUpperCase(),
          codAllowed: parseBool(row['COD Allowed (Yes/No)'] ?? row['COD Allowed'], true),
          returnable: parseBool(row['Returnable (Yes/No)'] ?? row.Returnable, true),
          cancelable: parseBool(row['Cancelable (Yes/No)'] ?? row.Cancelable, true),
          taxIncluded: parseBool(row['Tax Included (Yes/No)'] ?? row['Tax Included'], false),
          gstMode: ['category', 'custom'].includes(gstModeRaw) ? gstModeRaw : 'category',
          gstRate: Number(row['GST Rate (%)'] || row['GST Rate'] || row['Tax Rate'] || 18),
          description: String(row.Description || '').trim(),
        };
        return { ...r, errors: fileErrors(r) };
      }));
    } catch {
      toast.error('Failed to parse file. Please check file format.');
    }
  };

  const submitFile = () => {
    const valid = parsedRows.filter((r) => !r.errors.length);
    if (!valid.length) return toast.error('There are no valid product rows to upload.');
    return submit(valid.map((r) => toPayload(r, managed)));
  };

  const list = editing?.list === 'grid' ? gridRows : parsedRows;
  const editingRow = editing ? list.find((r) => r.id === editing.id) : null;
  const updateRow = (next) => {
    if (editing.list === 'grid') setGridRows((rows) => rows.map((r) => (r.id === next.id ? next : r)));
    else setParsedRows((rows) => rows.map((r) => (r.id === next.id ? { ...next, errors: fileErrors(next) } : r)));
  };
  const pickRowImage = async () => {
    const [file] = await pickImageFiles();
    if (!file || !editingRow) return;
    try {
      const res = await uploadVendorImage(file, 'vendors/products');
      const url = res?.data?.url || res?.url || res?.data;
      if (url) updateRow({ ...editingRow, image: url });
    } catch {
      toast.error('Failed to upload image.');
    }
  };

  const validCount = parsedRows.filter((r) => !r.errors.length).length;
  const shown = parsedRows.filter((r) => (filter === 'valid' ? !r.errors.length : filter === 'errors' ? r.errors.length : true));

  return (
    <VendorShell title="Bulk Upload Products" back>
      <View className="flex-row items-center gap-3">
        <View className="p-2.5 bg-amber-50 rounded-xl border border-amber-100"><Box size={20} color="#D97706" /></View>
        <View className="flex-1">
          <Text className="text-lg font-bold text-gray-900 dark:text-white">Bulk Product Upload</Text>
          <Text className="text-xs text-gray-500">Add many products at once via the manual grid or an Excel/CSV sheet.</Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        <Pressable onPress={() => shareSheet(SAMPLE_PRODUCT_DATA, 'Sample_Bulk_Products.xlsx', 'Bulk_Products_Template', 'xlsx').catch(() => toast.error('Could not create the sample file.'))} className="flex-1 h-10 rounded-xl border border-gray-300 dark:border-white/10 flex-row items-center justify-center gap-1.5"><Download size={14} color="#059669" /><Text className="text-xs font-medium text-gray-700 dark:text-gray-200">Sample Excel</Text></Pressable>
        <Pressable onPress={() => shareSheet(SAMPLE_PRODUCT_DATA, 'Sample_Bulk_Products.csv', 'Bulk_Products_Template', 'csv').catch(() => toast.error('Could not create the sample file.'))} className="flex-1 h-10 rounded-xl border border-gray-300 dark:border-white/10 flex-row items-center justify-center gap-1.5"><Download size={14} color="#4F46E5" /><Text className="text-xs font-medium text-gray-700 dark:text-gray-200">Sample CSV</Text></Pressable>
      </View>

      <Chips options={[{ value: 'grid', label: 'Manual Grid' }, { value: 'file', label: 'Upload Excel / CSV' }]} value={tab} onChange={setTab} />

      {tab === 'grid' ? (
        <View className="gap-2.5">
          {gridRows.map((r, i) => (
            <RowCard
              key={r.id}
              row={r}
              index={i}
              errors={gridErrors(r)}
              onEdit={() => setEditing({ list: 'grid', id: r.id })}
              onClone={() => setGridRows((rows) => [...rows, { ...r, id: Date.now() + Math.random() }])}
              onRemove={() => (gridRows.length === 1 ? toast.error('At least one row is required.') : setGridRows((rows) => rows.filter((x) => x.id !== r.id)))}
            />
          ))}
          <View className="flex-row gap-2">
            <Pressable onPress={() => setGridRows((rows) => [...rows, { ...DEFAULT_ROW, id: Date.now() + Math.random() }])} className="flex-1 h-11 rounded-xl border border-dashed border-gray-400 flex-row items-center justify-center gap-1.5"><Plus size={15} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Add Row</Text></Pressable>
            <Pressable onPress={() => setGridRows([{ ...DEFAULT_ROW, id: Date.now() }])} className="h-11 px-4 rounded-xl border border-gray-300 dark:border-white/10 items-center justify-center"><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Clear</Text></Pressable>
          </View>
          <Pressable onPress={submitGrid} disabled={busy} className={`h-12 rounded-xl bg-amber-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
            {busy ? <Spinner size={16} /> : null}
            <Text className="text-white font-bold">{busy ? 'Uploading Products...' : `Upload ${gridRows.length} Products`}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-3">
          <Pressable onPress={upload} className="items-center gap-2 p-6 rounded-2xl border-2 border-dashed border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900">
            <UploadCloud size={30} color="#D97706" />
            <Text className="text-sm font-bold text-gray-800 dark:text-white">{fileName || 'Choose an Excel or CSV file'}</Text>
            <Text className="text-[11px] text-gray-500 text-center">Use the sample template's columns. Category, subcategory and brand are matched by name.</Text>
          </Pressable>
          {parsedRows.length ? (
            <>
              <Chips options={[{ value: 'all', label: `All (${parsedRows.length})` }, { value: 'valid', label: `Valid (${validCount})` }, { value: 'errors', label: `Errors (${parsedRows.length - validCount})` }]} value={filter} onChange={setFilter} />
              {shown.map((r) => <RowCard key={r.id} row={r} index={r.id - 1} errors={r.errors} onEdit={() => setEditing({ list: 'file', id: r.id })} />)}
              <Pressable onPress={submitFile} disabled={busy || !validCount} className={`h-12 rounded-xl bg-amber-600 flex-row items-center justify-center gap-2 ${busy || !validCount ? 'opacity-60' : ''}`}>
                {busy ? <Spinner size={16} /> : null}
                <Text className="text-white font-bold">{busy ? 'Importing...' : `Import ${validCount} Valid Products`}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      )}

      <ProductRowEditor
        row={editingRow}
        managed={managed}
        categories={categories}
        brands={brands}
        title={editingRow ? `Product row #${editing.list === 'grid' ? gridRows.indexOf(editingRow) + 1 : editingRow.id}` : ''}
        onChange={updateRow}
        onClose={() => setEditing(null)}
        onPickImage={pickRowImage}
      />

      <BottomSheet open={!!result} onClose={() => setResult(null)} title="Bulk Upload Results" footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => { setResult(null); setGridRows([{ ...DEFAULT_ROW, id: Date.now() }]); setParsedRows([]); setFileName(''); }} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-800 dark:text-gray-100">New Batch</Text></Pressable>
          <Pressable onPress={() => { setResult(null); navigate('/vendor/products/manage-products'); }} className="flex-1 h-12 rounded-xl bg-amber-600 items-center justify-center"><Text className="font-bold text-white">View Products</Text></Pressable>
        </View>
      )}>
        {result ? (
          <View className="gap-3 pb-2">
            <View className="flex-row gap-2">
              <View className="flex-1 p-3 rounded-xl bg-green-50 border border-green-200 items-center"><Text className="text-2xl font-bold text-emerald-600">{result.successCount || 0}</Text><Text className="text-xs text-emerald-700">Created</Text></View>
              <View className="flex-1 p-3 rounded-xl bg-red-50 border border-red-200 items-center"><Text className="text-2xl font-bold text-red-600">{result.failedCount || 0}</Text><Text className="text-xs text-red-700">Failed</Text></View>
            </View>
            {result.errors?.length ? (
              <View className="bg-red-50 border border-red-200 p-3 rounded-xl gap-1">
                <Text className="font-semibold text-xs text-red-800">Errors encountered:</Text>
                {result.errors.map((e, i) => <Text key={i} className="text-xs text-red-800">• Row #{e.row}: {e.message}</Text>)}
              </View>
            ) : null}
          </View>
        ) : null}
      </BottomSheet>
    </VendorShell>
  );
}

export default VendorBulkProducts;
