import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { ShoppingBag, Download, Plus, Copy, Trash2, UploadCloud, CheckCircle, AlertCircle, Pencil } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Chips, money } from '../components/ui';
import api from '../../shared/utils/api';
import { createBulkOrders } from '../../modules/Vendor/services/vendorService';
import { pickSheetRows, shareSheet } from '../../services/sheet';

const SAMPLE_DATA = [
  { 'Customer Name': 'Rahul Sharma', 'Customer Phone': '9876543210', 'Customer Email': 'rahul@example.com', 'Shipping Address': 'Flat 402, Sunshine Apartments, MG Road', City: 'Mumbai', State: 'Maharashtra', 'Zip Code': '400001', 'Product Name': '', Quantity: 1, 'Unit Price': 499, 'Payment Method': 'COD' },
  { 'Customer Name': 'Priya Patel', 'Customer Phone': '9123456789', 'Customer Email': 'priya@example.com', 'Shipping Address': '12/B, Park Street', City: 'Kolkata', State: 'West Bengal', 'Zip Code': '700016', 'Product Name': '', Quantity: 2, 'Unit Price': 999, 'Payment Method': 'Prepaid' },
];

const DEFAULT_ROW = { customerName: '', customerPhone: '', customerEmail: '', address: '', city: '', state: '', zipCode: '', productId: '', productName: '', quantity: 1, price: 0, paymentMethod: 'cod' };

const PAYMENT_OPTIONS = [
  { value: 'cod', label: 'COD' }, { value: 'cash', label: 'Cash' }, { value: 'bank', label: 'Bank' },
  { value: 'upi', label: 'UPI' }, { value: 'card', label: 'Card/Prepaid' },
];

/** The checks of an uploaded row (the web re-runs them on every edit). */
function rowErrors(r) {
  const e = [];
  if (!String(r.customerName).trim()) e.push('Name missing');
  if (!String(r.customerPhone).trim()) e.push('Phone missing');
  if (!String(r.address).trim()) e.push('Address missing');
  if (!String(r.city).trim()) e.push('City missing');
  if (!String(r.state).trim()) e.push('State missing');
  if (!String(r.zipCode).trim()) e.push('Pincode missing');
  if (!String(r.productName || '').trim() && !r.productId) e.push('Product name missing');
  if (!Number.isInteger(Number(r.quantity)) || Number(r.quantity) < 1) e.push('Quantity must be a whole number');
  return e;
}

/** The order the API takes for one row. */
const toOrder = (r) => ({
  customer: { name: String(r.customerName).trim(), phone: String(r.customerPhone).trim(), email: String(r.customerEmail).trim() },
  shippingAddress: {
    name: String(r.customerName).trim(), phone: String(r.customerPhone).trim(), email: String(r.customerEmail).trim(),
    address: String(r.address).trim(), city: String(r.city).trim(), state: String(r.state).trim(), zipCode: String(r.zipCode).trim(), country: 'India',
  },
  items: [{ productId: r.productId || undefined, name: r.productName || 'Product', quantity: Number(r.quantity), price: Number(r.price) }],
  paymentMethod: r.paymentMethod,
});

function Labelled({ label, children }) {
  return (
    <View className="flex-1">
      <Text className="text-[11px] font-semibold text-gray-600 dark:text-gray-300 mb-1">{label}</Text>
      {children}
    </View>
  );
}

/** One order row's fields, in a sheet (module level so inputs keep focus). */
function RowEditor({ row, products, onChange, onClose, title }) {
  if (!row) return null;
  const set = (k) => (v) => onChange({ ...row, [k]: v });
  const productOptions = [{ value: '', label: '-- Select Product --' }, ...products.map((p) => ({ value: String(p._id), label: `${p.name} (${money(p.price)})` }))];
  return (
    <BottomSheet open onClose={onClose} title={title} footer={(
      <Pressable onPress={onClose} className="h-12 rounded-xl bg-[#AE020B] items-center justify-center"><Text className="text-white font-bold">Done</Text></Pressable>
    )}>
      <View className="gap-3 pb-2">
        <Labelled label="Customer Name *"><TextField value={row.customerName} onChangeText={set('customerName')} placeholder="Full Name" autoCapitalize="words" /></Labelled>
        <View className="flex-row gap-2">
          <Labelled label="Phone *"><TextField value={row.customerPhone} onChangeText={set('customerPhone')} placeholder="Phone Number" keyboardType="phone-pad" /></Labelled>
          <Labelled label="Email"><TextField value={row.customerEmail} onChangeText={set('customerEmail')} placeholder="Email" keyboardType="email-address" autoCapitalize="none" /></Labelled>
        </View>
        <Labelled label="Address *"><TextField value={row.address} onChangeText={set('address')} placeholder="Street / House No." /></Labelled>
        <View className="flex-row gap-2">
          <Labelled label="City *"><TextField value={row.city} onChangeText={set('city')} placeholder="City" /></Labelled>
          <Labelled label="State *"><TextField value={row.state} onChangeText={set('state')} placeholder="State" /></Labelled>
        </View>
        <Labelled label="Zip Code *"><TextField value={row.zipCode} onChangeText={set('zipCode')} placeholder="Pincode" keyboardType="number-pad" maxLength={6} /></Labelled>
        {products.length ? (
          <Labelled label="Product *">
            <Select
              value={row.productId}
              title="Product"
              options={productOptions}
              onChange={(v) => {
                const p = products.find((x) => String(x._id) === String(v));
                onChange({ ...row, productId: v, ...(p ? { productName: p.name, price: p.price || 0 } : {}) });
              }}
            />
          </Labelled>
        ) : null}
        {!row.productId ? <Labelled label={products.length ? 'Or enter product name...' : 'Product Name *'}><TextField value={row.productName} onChangeText={set('productName')} placeholder="Product name" /></Labelled> : null}
        <View className="flex-row gap-2">
          <Labelled label="Qty"><TextField value={String(row.quantity)} onChangeText={set('quantity')} keyboardType="number-pad" /></Labelled>
          <Labelled label="Price (₹)"><TextField value={String(row.price)} onChangeText={set('price')} keyboardType="decimal-pad" /></Labelled>
        </View>
        <Labelled label="Payment"><Select value={row.paymentMethod} onChange={set('paymentMethod')} options={PAYMENT_OPTIONS} title="Payment" /></Labelled>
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
        <Text className="flex-1 text-sm font-bold text-gray-900 dark:text-white" numberOfLines={1}>{row.customerName || 'New order'}</Text>
        {ok ? <CheckCircle size={16} color="#16A34A" /> : <AlertCircle size={16} color="#DC2626" />}
        {onClone ? <Pressable onPress={onClone} hitSlop={8} className="p-1" accessibilityLabel="Duplicate row"><Copy size={15} color="#6B7280" /></Pressable> : null}
        {onRemove ? <Pressable onPress={onRemove} hitSlop={8} className="p-1" accessibilityLabel="Remove row"><Trash2 size={15} color="#DC2626" /></Pressable> : null}
        <Pencil size={14} color="#9CA3AF" />
      </View>
      <Text className="text-xs text-gray-600 dark:text-gray-300" numberOfLines={1}>{[row.customerPhone, row.address, row.city, row.state, row.zipCode].filter(Boolean).join(', ') || 'Tap to fill in the customer and address'}</Text>
      <Text className="text-xs text-gray-600 dark:text-gray-300">{row.productName || 'No product'} · Qty {row.quantity} · {money(row.price)} · {String(row.paymentMethod).toUpperCase()}</Text>
      {!ok ? <Text className="text-[11px] text-red-600">{errors.join(', ')}</Text> : null}
    </Pressable>
  );
}

/** Port of Vendor/pages/orders/BulkOrders: a row-by-row grid, or an Excel/CSV sheet, sent to /vendor/orders/bulk. */
export function VendorBulkOrders() {
  const navigate = useNavigate();
  const [tab, setTab] = useState('grid');
  const [products, setProducts] = useState([]);
  const [busy, setBusy] = useState(false);
  const [gridRows, setGridRows] = useState([{ ...DEFAULT_ROW, id: Date.now() }]);
  const [parsedRows, setParsedRows] = useState([]);
  const [fileName, setFileName] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null); // { list: 'grid' | 'file', id }
  const [result, setResult] = useState(null);

  useEffect(() => {
    api.get('/vendor/products?limit=100')
      .then((res) => setProducts(res?.data?.products || (Array.isArray(res?.data) ? res.data : [])))
      .catch(() => {});
  }, []);

  const sample = (format) => shareSheet(
    SAMPLE_DATA.map((r) => ({ ...r, 'Product Name': products[0]?.name || 'Sample Product' })),
    format === 'csv' ? 'Sample_Bulk_Orders.csv' : 'Sample_Bulk_Orders.xlsx',
    'Bulk_Orders_Template',
    format,
  ).catch(() => toast.error('Could not create the sample file.'));

  const submit = async (orders) => {
    setBusy(true);
    try {
      const res = await createBulkOrders(orders);
      setResult(res?.data?.data || res?.data || res);
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to submit bulk orders.');
    } finally {
      setBusy(false);
    }
  };

  const submitGrid = () => {
    const bad = gridRows.map((r, i) => ({ row: i + 1, errors: rowErrors(r) })).filter((r) => r.errors.length);
    if (bad.length) {
      toast.error(`Please fix: ${bad.map((b) => `Row #${b.row}: ${b.errors.join(', ')}`).join('; ')}`, { duration: 6000 });
      return;
    }
    submit(gridRows.map(toOrder));
  };

  const upload = async () => {
    try {
      const sheet = await pickSheetRows();
      if (!sheet) return;
      if (!sheet.rows.length) return toast.error('The uploaded file is empty or formatted incorrectly.');
      setFileName(sheet.name);
      setParsedRows(sheet.rows.map((row, index) => {
        const r = {
          id: index + 1,
          customerName: String(row['Customer Name'] || row.Customer || row.Name || '').trim(),
          customerPhone: String(row['Customer Phone'] || row.Phone || row.Mobile || '').trim(),
          customerEmail: String(row['Customer Email'] || row.Email || '').trim(),
          address: String(row['Shipping Address'] || row.Address || row.Street || '').trim(),
          city: String(row.City || '').trim(),
          state: String(row.State || '').trim(),
          zipCode: String(row['Zip Code'] || row.Pincode || row.Zip || '').trim(),
          productId: '',
          productName: String(row['Product Name'] || row.Product || row.Item || '').trim(),
          quantity: Number(row.Quantity || row.Qty || 1),
          price: Number(row['Unit Price'] || row.Price || 0),
          paymentMethod: String(row['Payment Method'] || row.Payment || 'COD').toLowerCase() === 'prepaid' ? 'card' : 'cod',
        };
        return { ...r, errors: rowErrors(r) };
      }));
    } catch {
      toast.error('Failed to parse file. Please check file format.');
    }
  };

  const submitFile = () => {
    const valid = parsedRows.filter((r) => !r.errors.length);
    if (!valid.length) return toast.error('There are no valid order rows to upload.');
    submit(valid.map((r) => ({ ...toOrder(r), items: [{ name: r.productName, quantity: Number(r.quantity), price: Number(r.price) }] })));
  };

  const editingRow = editing ? (editing.list === 'grid' ? gridRows : parsedRows).find((r) => r.id === editing.id) : null;
  const updateRow = (next) => {
    if (editing.list === 'grid') setGridRows((rows) => rows.map((r) => (r.id === next.id ? next : r)));
    else setParsedRows((rows) => rows.map((r) => (r.id === next.id ? { ...next, errors: rowErrors(next) } : r)));
  };

  const shownParsed = parsedRows.filter((r) => (filter === 'valid' ? !r.errors.length : filter === 'errors' ? r.errors.length : true));
  const gridTotal = gridRows.reduce((s, r) => s + (Number(r.price) || 0) * (Number(r.quantity) || 1), 0);
  const validCount = parsedRows.filter((r) => !r.errors.length).length;

  return (
    <VendorShell title="Bulk Orders" back>
      <View className="flex-row items-center gap-3">
        <View className="p-2.5 bg-indigo-50 rounded-xl border border-indigo-100"><ShoppingBag size={20} color="#4F46E5" /></View>
        <View className="flex-1">
          <Text className="text-lg font-bold text-gray-900 dark:text-white">Vendor Bulk Orders</Text>
          <Text className="text-xs text-gray-500">Manage and process multiple orders quickly via manual grid or sheet upload.</Text>
        </View>
      </View>
      <View className="flex-row gap-2">
        <Pressable onPress={() => sample('xlsx')} className="flex-1 h-10 rounded-xl border border-gray-300 dark:border-white/10 flex-row items-center justify-center gap-1.5"><Download size={14} color="#059669" /><Text className="text-xs font-medium text-gray-700 dark:text-gray-200">Sample Excel</Text></Pressable>
        <Pressable onPress={() => sample('csv')} className="flex-1 h-10 rounded-xl border border-gray-300 dark:border-white/10 flex-row items-center justify-center gap-1.5"><Download size={14} color="#4F46E5" /><Text className="text-xs font-medium text-gray-700 dark:text-gray-200">Sample CSV</Text></Pressable>
      </View>

      <Chips options={[{ value: 'grid', label: 'Manual Grid' }, { value: 'file', label: 'Upload Excel / CSV' }]} value={tab} onChange={setTab} />

      {tab === 'grid' ? (
        <View className="gap-2.5">
          {gridRows.map((r, i) => (
            <RowCard
              key={r.id}
              row={r}
              index={i}
              errors={rowErrors(r)}
              onEdit={() => setEditing({ list: 'grid', id: r.id })}
              onClone={() => setGridRows((rows) => [...rows, { ...r, id: Date.now() + Math.random() }])}
              onRemove={() => (gridRows.length === 1 ? toast.error('At least one row is required.') : setGridRows((rows) => rows.filter((x) => x.id !== r.id)))}
            />
          ))}
          <View className="flex-row gap-2">
            <Pressable onPress={() => setGridRows((rows) => [...rows, { ...DEFAULT_ROW, id: Date.now() + Math.random() }])} className="flex-1 h-11 rounded-xl border border-dashed border-gray-400 flex-row items-center justify-center gap-1.5"><Plus size={15} color="#374151" /><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Add Row</Text></Pressable>
            <Pressable onPress={() => setGridRows([{ ...DEFAULT_ROW, id: Date.now() }])} className="h-11 px-4 rounded-xl border border-gray-300 dark:border-white/10 items-center justify-center"><Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Clear</Text></Pressable>
          </View>
          <Text className="text-xs text-gray-500 text-right">Total: <Text className="font-bold text-gray-900 dark:text-white">{money(gridTotal)}</Text></Text>
          <Pressable onPress={submitGrid} disabled={busy} className={`h-12 rounded-xl bg-indigo-600 flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
            {busy ? <Spinner size={16} /> : null}
            <Text className="text-white font-bold">{busy ? 'Processing Orders...' : `Submit ${gridRows.length} Bulk Orders`}</Text>
          </Pressable>
        </View>
      ) : (
        <View className="gap-3">
          <Pressable onPress={upload} className="items-center gap-2 p-6 rounded-2xl border-2 border-dashed border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-900">
            <UploadCloud size={30} color="#4F46E5" />
            <Text className="text-sm font-bold text-gray-800 dark:text-white">{fileName || 'Choose an Excel or CSV file'}</Text>
            <Text className="text-[11px] text-gray-500 text-center">Columns: Customer Name, Customer Phone, Customer Email, Shipping Address, City, State, Zip Code, Product Name, Quantity, Unit Price, Payment Method</Text>
          </Pressable>
          {parsedRows.length ? (
            <>
              <Chips
                options={[{ value: 'all', label: `All (${parsedRows.length})` }, { value: 'valid', label: `Valid (${validCount})` }, { value: 'errors', label: `Errors (${parsedRows.length - validCount})` }]}
                value={filter}
                onChange={setFilter}
              />
              {shownParsed.map((r) => (
                <RowCard key={r.id} row={r} index={r.id - 1} errors={r.errors} onEdit={() => setEditing({ list: 'file', id: r.id })} />
              ))}
              <Pressable onPress={submitFile} disabled={busy || !validCount} className={`h-12 rounded-xl bg-indigo-600 flex-row items-center justify-center gap-2 ${busy || !validCount ? 'opacity-60' : ''}`}>
                {busy ? <Spinner size={16} /> : null}
                <Text className="text-white font-bold">{busy ? 'Importing...' : `Import ${validCount} Valid Orders`}</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      )}

      <RowEditor
        row={editingRow}
        products={editing?.list === 'grid' ? products : []}
        title={editingRow ? `Order row #${editing.list === 'grid' ? gridRows.indexOf(editingRow) + 1 : editingRow.id}` : ''}
        onChange={updateRow}
        onClose={() => setEditing(null)}
      />

      <BottomSheet open={!!result} onClose={() => setResult(null)} title="Bulk Order Results" footer={(
        <View className="flex-row gap-2">
          <Pressable onPress={() => { setResult(null); setGridRows([{ ...DEFAULT_ROW, id: Date.now() }]); setParsedRows([]); setFileName(''); }} className="flex-1 h-12 rounded-xl bg-gray-100 dark:bg-white/10 items-center justify-center"><Text className="font-semibold text-gray-800 dark:text-gray-100">New Batch</Text></Pressable>
          <Pressable onPress={() => { setResult(null); navigate('/vendor/orders/all-orders'); }} className="flex-1 h-12 rounded-xl bg-indigo-600 items-center justify-center"><Text className="font-bold text-white">View Orders</Text></Pressable>
        </View>
      )}>
        {result ? (
          <View className="gap-3 pb-2">
            <View className="flex-row gap-2">
              <View className="flex-1 p-3 rounded-xl bg-green-50 border border-green-200 items-center"><Text className="text-2xl font-bold text-green-700">{result.successCount || 0}</Text><Text className="text-xs text-green-700">Created</Text></View>
              <View className="flex-1 p-3 rounded-xl bg-red-50 border border-red-200 items-center"><Text className="text-2xl font-bold text-red-700">{result.failedCount || 0}</Text><Text className="text-xs text-red-700">Failed</Text></View>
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

export default VendorBulkOrders;
