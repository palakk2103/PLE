import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, TextInput, View } from 'react-native';
import { Search, Eye, Download, Briefcase, User, Truck, Calendar, File, Printer } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';
import { VendorShell } from '../layout/VendorShell';
import { Empty, Pager, shareCsv } from '../components/ui';
import { formatPrice } from '../../shared/utils/helpers';
import api from '../../shared/utils/api';
import { printHtml, escapeHtml } from '../../services/print';
import { box } from './shared';

const PAGE = 10;
const longDate = (d, extra) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', ...extra });
const payTone = (v) => (v === 'Paid' ? ['bg-green-100', 'text-green-700'] : v === 'Pending' ? ['bg-blue-100', 'text-blue-700'] : ['bg-amber-100', 'text-amber-700']);
const Badge = ({ label, tone }) => <View className={`self-start px-2 py-0.5 rounded-full ${tone[0]}`}><Text className={`text-[10px] font-bold ${tone[1]}`}>{label}</Text></View>;

/** The PO as a printable page: the web's Print / PDF, through Android's print service (which can also save a PDF). */
const poHtml = (po) => {
  const e = escapeHtml;
  const c = po.companyDetails || {};
  const v = po.vendorDetails || {};
  const row = (k, val) => `<tr><td>${e(k)}</td><td style="text-align:right">${e(val)}</td></tr>`;
  return `<html><head><meta charset="utf-8"><style>
    body{font-family:sans-serif;color:#111;padding:8px;font-size:12px} h1{margin:4px 0;font-size:22px} .muted{color:#666}
    table{width:100%;border-collapse:collapse;margin-top:8px} td,th{padding:6px;border-bottom:1px solid #ddd;text-align:left}
    .grid{display:flex;gap:16px;margin-top:12px} .grid div{flex:1;background:#f6f6f6;padding:10px;border-radius:8px}
    .total td{font-weight:bold;font-size:14px;color:#AE020B}
  </style></head><body>
    <div class="muted">WHOLESALE PROCUREMENT PO</div><h1>${e(po.poNumber)}</h1>
    <div class="muted">Linked RFQ ID: ${e(po.rfqId?.rfqId || 'N/A')} · Date Issued: ${e(longDate(po.createdAt))}</div>
    <div>Document: ${e(po.status)} · Payment: ${e(po.paymentStatus || 'Unpaid')}</div>
    <div class="grid">
      <div><b>Sourcing Entity (Bill To)</b><br>${e(c.name)}<br>${e(c.address || '')}<br>Phone: ${e(c.phone)}<br>Email: ${e(c.email)}${c.gstin ? `<br>GSTIN: ${e(c.gstin)}` : ''}</div>
      <div><b>Sourced Vendor (Ship From)</b><br>${e(v.storeName)}<br>Representative: ${e(v.name)}<br>Phone: ${e(v.phone)}<br>Email: ${e(v.email)}</div>
    </div>
    <table><tr><th>Item</th><th>Quantity</th><th>Contract Rate</th><th>Subtotal</th></tr>
      <tr><td>${e(po.productDetails?.name)}<br><span class="muted">Ref ID: ${e(po.productId || 'Custom Catalog Item')}</span></td><td>${e(Number(po.productDetails?.qty || 0).toLocaleString())}</td><td>${e(formatPrice(po.productDetails?.unitPrice))}</td><td>${e(formatPrice(po.pricing?.subtotal))}</td></tr></table>
    <table>${row('Items subtotal', formatPrice(po.pricing?.subtotal))}${row('Estimated Sourcing Tax (GST)', formatPrice(po.pricing?.tax || 0))}
      <tr class="total"><td>Total Contract Value</td><td style="text-align:right">${e(formatPrice(po.pricing?.total))}</td></tr></table>
    <p><b>Shipment Destination:</b> ${e(po.deliveryInformation?.shippingAddress || '-')}<br>
    <b>Target Sourcing Timeline:</b> ${e(po.deliveryInformation?.expectedDeliveryDate ? longDate(po.deliveryInformation.expectedDeliveryDate, { weekday: 'long' }) : 'Flexible / Per Sourcing Bid Terms')}</p>
    <p><b>Payment net terms:</b> ${e(po.terms?.paymentTerms || 'NET 30 Days')} · <b>Fulfillment:</b> ${e(po.terms?.deliveryTerms || 'FOB Destination / Origin')} · <b>Warranty:</b> ${e(po.terms?.warranty || '1 Year Standard')}</p>
    <p class="muted">${e(po.terms?.termsConditions || 'This Order Confirmation represents a binding sourcing contract between the B2B Entity and the Vendor. Delivery timeline commitments, quality tolerances, and dispute resolution parameters default to terms agreed upon inside the RFQ selection sheet.')}</p>
  </body></html>`;
};
const printPo = (po) => printHtml(poHtml(po), po.poNumber).catch((err) => toast.error(err?.message || 'Printing is not available on this device.'));

function PoSheet({ po, onClose }) {
  if (!po) return null;
  const c = po.companyDetails || {};
  const v = po.vendorDetails || {};
  const d = po.deliveryInformation || {};
  const Line = ({ k, val, strong }) => <View className="flex-row justify-between py-1"><Text className={`text-xs ${strong ? 'font-bold text-gray-900 dark:text-white' : 'text-gray-500'}`}>{k}</Text><Text className={`text-xs ${strong ? 'font-extrabold text-[#AE020B]' : 'font-semibold text-gray-900 dark:text-white'}`}>{val}</Text></View>;
  return (
    <BottomSheet open={!!po} onClose={onClose} title="Sourcing Purchase Agreement" fullScreen
      footer={<Pressable onPress={() => printPo(po)} className="h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2"><Printer size={16} color="#FFFFFF" /><Text className="font-bold text-white">Print / PDF</Text></Pressable>}>
      <View className="gap-4">
        <View className="gap-1">
          <Text className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Wholesale Procurement PO</Text>
          <Text className="text-xl font-extrabold text-gray-900 dark:text-white">{po.poNumber}</Text>
          <Text className="text-xs text-gray-500">Linked RFQ ID: {po.rfqId?.rfqId}</Text>
          <Text className="text-xs text-gray-500">Date Issued: {longDate(po.createdAt)}</Text>
          <View className="flex-row gap-2 mt-1">
            <Badge label={`Document: ${po.status}`} tone={po.status === 'Cancelled' ? ['bg-red-100', 'text-red-700'] : ['bg-green-100', 'text-green-700']} />
            <Badge label={`Payment: ${po.paymentStatus || 'Unpaid'}`} tone={payTone(po.paymentStatus)} />
          </View>
        </View>
        <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-0.5">
          <View className="flex-row items-center gap-1.5 mb-1"><Briefcase size={13} color="#AE020B" /><Text className="text-xs font-bold text-gray-900 dark:text-white">Sourcing Entity (Bill To)</Text></View>
          <Text className="text-sm font-semibold text-gray-900 dark:text-white">{c.name}</Text>
          {c.address ? <Text className="text-xs text-gray-600 dark:text-gray-400">{c.address}</Text> : null}
          <Text className="text-xs text-gray-600 dark:text-gray-400">Phone: {c.phone}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-400">Email: {c.email}</Text>
          {c.gstin ? <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">GSTIN: {c.gstin}</Text> : null}
        </View>
        <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-0.5">
          <View className="flex-row items-center gap-1.5 mb-1"><User size={13} color="#AE020B" /><Text className="text-xs font-bold text-gray-900 dark:text-white">Sourced Vendor (Ship From)</Text></View>
          <Text className="text-sm font-semibold text-gray-900 dark:text-white">{v.storeName}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-400">Representative: {v.name}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-400">Phone: {v.phone}</Text>
          <Text className="text-xs text-gray-600 dark:text-gray-400">Email: {v.email}</Text>
        </View>
        <View>
          <Text className="text-xs font-bold uppercase text-gray-400 mb-1">Line items</Text>
          <Text className="text-sm font-semibold text-gray-900 dark:text-white">{po.productDetails?.name}</Text>
          <Text className="text-[11px] text-gray-400">Ref ID: {po.productId || 'Custom Catalog Item'}</Text>
          <Line k="Quantity" val={Number(po.productDetails?.qty || 0).toLocaleString()} />
          <Line k="Contract Rate" val={formatPrice(po.productDetails?.unitPrice)} />
        </View>
        <View className="p-3 rounded-xl border border-gray-200 dark:border-white/10">
          <Line k="Items subtotal:" val={formatPrice(po.pricing?.subtotal)} />
          <Line k="Estimated Sourcing Tax (GST):" val={formatPrice(po.pricing?.tax || 0)} />
          <View className="h-px bg-gray-200 dark:bg-white/10 my-1" />
          <Line k="Total Contract Value:" val={formatPrice(po.pricing?.total)} strong />
          {po.paymentStatus === 'Paid' && po.paymentDetails ? (
            <View className="mt-2 p-2 rounded-lg bg-green-50">
              <Text className="text-[10px] font-bold uppercase text-green-800">Payment Details</Text>
              <Text className="text-[11px] text-green-900">Method: {po.paymentMethod} · Txn ID: {po.paymentDetails.transactionId}</Text>
              <Text className="text-[11px] text-green-900">Paid On: {new Date(po.paymentDetails.paidAt).toLocaleString('en-IN')}</Text>
            </View>
          ) : null}
        </View>
        <View className="gap-2">
          <View className="flex-row gap-2"><Truck size={14} color="#6B7280" /><View className="flex-1"><Text className="text-[10px] font-bold uppercase text-gray-400">Shipment Destination Address</Text><Text className="text-xs text-gray-800 dark:text-gray-200">{d.shippingAddress || '-'}</Text></View></View>
          <View className="flex-row gap-2"><Calendar size={14} color="#6B7280" /><View className="flex-1"><Text className="text-[10px] font-bold uppercase text-gray-400">Target Sourcing Timeline</Text><Text className="text-xs text-gray-800 dark:text-gray-200">{d.expectedDeliveryDate ? longDate(d.expectedDeliveryDate, { weekday: 'long' }) : 'Flexible / Per Sourcing Bid Terms'}</Text></View></View>
        </View>
        <View className="p-3 rounded-xl bg-gray-50 dark:bg-white/5 gap-2">
          {[['Payment net terms', po.terms?.paymentTerms || 'NET 30 Days'], ['Fulfillment Terms', po.terms?.deliveryTerms || 'FOB Destination / Origin'], ['Vendor Warranty', po.terms?.warranty || '1 Year Standard']].map(([k, val]) => (
            <View key={k}><Text className="text-[10px] font-bold uppercase text-gray-400">{k}</Text><Text className="text-xs font-semibold text-gray-900 dark:text-white">{val}</Text></View>
          ))}
          <View><Text className="text-[10px] font-bold uppercase text-gray-400">Purchase Agreement Terms</Text>
            <Text className="text-[11px] text-gray-600 dark:text-gray-400 leading-4">{po.terms?.termsConditions || 'This Order Confirmation represents a binding sourcing contract between the B2B Entity and the Vendor. Delivery timeline commitments, quality tolerances, and dispute resolution parameters default to terms agreed upon inside the RFQ selection sheet.'}</Text>
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}

/** Port of Vendor/pages/b2b/VendorB2BOrders: the purchase orders (order confirmations) issued to this seller. */
export function VendorB2BOrders() {
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [page, setPage] = useState(1);

  const load = async () => {
    try {
      const res = await api.get('/vendor/b2b/purchase-orders');
      if (Array.isArray(res?.data)) setPos(res.data);
    } catch {
      toast.error('Failed to load order confirmations');
    }
  };
  useEffect(() => { load().finally(() => setLoading(false)); }, []);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    if (!q) return pos;
    return pos.filter((po) => [po.poNumber, po.vendorDetails?.storeName, po.productDetails?.name, po.rfqId?.rfqId].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [pos, search]);
  useEffect(() => setPage(1), [search]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));
  const shown = filtered.slice((page - 1) * PAGE, page * PAGE);

  const exportCsv = () => shareCsv(filtered, [
    { label: 'PO Number', accessor: (r) => r.poNumber },
    { label: 'RFQ Ref', accessor: (r) => r.rfqId?.rfqId },
    { label: 'Buyer Company', accessor: (r) => r.companyDetails?.name },
    { label: 'Buyer Contact', accessor: (r) => r.companyDetails?.email },
    { label: 'Product Name', accessor: (r) => r.productDetails?.name },
    { label: 'Quantity', accessor: (r) => r.productDetails?.qty },
    { label: 'Unit Rate', accessor: (r) => r.productDetails?.unitPrice },
    { label: 'Subtotal', accessor: (r) => r.pricing?.subtotal },
    { label: 'Tax', accessor: (r) => r.pricing?.tax },
    { label: 'Total Value', accessor: (r) => r.pricing?.total },
    { label: 'Issued Date', accessor: (r) => r.createdAt },
  ], 'b2b_purchase_orders');
  const onRefresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  return (
    <VendorShell title="Order Confirmations" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      right={<Pressable onPress={exportCsv} hitSlop={8} className="p-2 rounded-full" accessibilityLabel="Export"><Download size={18} color="#6B7280" /></Pressable>}>
      <Text className="text-xs text-gray-500">Auto-generated wholesale procurement contracts with specific vendor agreements.</Text>
      <View className="flex-row items-center gap-2 px-3 h-11 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/10">
        <Search size={16} color="#9CA3AF" />
        <TextInput value={search} onChangeText={setSearch} placeholder="Search by PO Number, Vendor, Item..." placeholderTextColor="#9CA3AF" className="flex-1 text-sm text-gray-800 dark:text-white" />
      </View>
      {loading ? (
        <View className="py-10 items-center"><Spinner size={22} color="#AE020B" /><Text className="text-xs text-gray-500 mt-2">Loading order confirmations...</Text></View>
      ) : !filtered.length ? (
        <Empty title="No Order Confirmations Yet" body="Confirming a vendor quotation inside the RFQ details page will automatically generate formal PO sheets here."><View className="mt-3"><File size={34} color="#D1D5DB" /></View></Empty>
      ) : (
        <>
          {shown.map((po) => {
            const pay = po.paymentStatus || 'Unpaid';
            return (
              <Pressable key={po._id} onPress={() => setSelected(po)} className={`${box} gap-2`}>
                <View className="flex-row items-start justify-between gap-2">
                  <View className="flex-1 min-w-0">
                    <Text className="text-[11px] font-mono font-bold text-[#AE020B]">{po.poNumber}</Text>
                    <Text className="text-[11px] text-gray-400">RFQ {po.rfqId?.rfqId || 'N/A'}</Text>
                  </View>
                  <View className="items-end gap-1">
                    <Badge label={po.status} tone={po.status === 'Cancelled' ? ['bg-red-100', 'text-red-700'] : ['bg-green-100', 'text-green-700']} />
                    <Badge label={pay === 'Paid' && po.paymentMethod ? `${pay} via ${po.paymentMethod}` : pay} tone={payTone(pay)} />
                  </View>
                </View>
                <Text className="text-sm font-semibold text-gray-900 dark:text-white" numberOfLines={1}>{po.productDetails?.name}</Text>
                <Text className="text-[11px] text-gray-500">{Number(po.productDetails?.qty || 0).toLocaleString()} units · {po.companyDetails?.name}</Text>
                <View className="flex-row justify-between items-center">
                  <Text className="text-sm font-extrabold text-gray-900 dark:text-white">{formatPrice(po.pricing?.total)}</Text>
                  <Text className="text-[11px] text-gray-400">{new Date(po.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
                </View>
                <View className="flex-row items-center gap-1"><Eye size={13} color="#AE020B" /><Text className="text-[11px] font-bold text-[#AE020B]">View PO</Text></View>
              </Pressable>
            );
          })}
          <Pager page={page} pages={pages} onChange={setPage} />
        </>
      )}
      <PoSheet po={selected} onClose={() => setSelected(null)} />
    </VendorShell>
  );
}

export default VendorB2BOrders;
