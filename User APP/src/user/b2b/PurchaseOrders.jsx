import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { FileText, Search, Eye, Printer, Briefcase, User, Truck, Calendar, File, Download } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import { TextField } from '../../kit/form';
import { BottomSheet } from '../../kit/BottomSheet';
import Badge from '../../shared/components/Badge';
import api from '../../shared/utils/api';
import { useNavigate } from '../../router';
import { formatPrice } from '../../shared/utils/helpers';
import { printHtml, escapeHtml as e } from '../../services/print';
import { B2BShell, CompanyLogo } from './B2BShell';
import { Card, Empty, Pager, shareCsv } from './purchaseUi';
import { BuyerQarpsPanel } from './BuyerQarpsPanel';

const PAGE = 10;
const DEFAULT_TERMS = 'This Order Confirmation represents a binding sourcing contract between the B2B Entity and the Vendor. Delivery timeline commitments, quality tolerances, and dispute resolution parameters default to terms agreed upon inside the RFQ selection sheet.';
const ref = (po) => (po.rfqId?.rfqId ? `Linked RFQ ID: ${po.rfqId.rfqId}` : `Direct Order Ref: ${po.orderNumber || 'B2B Purchase'}`);
const longDate = (d, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(d).toLocaleDateString('en-IN', o);

/** The confirmation as a printable page (the web prints the open modal). */
function poHtml(po) {
  const c = po.companyDetails || {};
  const v = po.vendorDetails || {};
  const d = po.deliveryInformation || {};
  const t = po.terms || {};
  const row = (k, val) => `<tr><td>${e(k)}</td><td style="text-align:right"><b>${e(val)}</b></td></tr>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:sans-serif;color:#111;padding:24px;font-size:12px} h1{margin:4px 0} .muted{color:#666}
    .grid{display:flex;gap:16px} .box{flex:1;background:#f7f7f7;border-radius:10px;padding:12px}
    table{width:100%;border-collapse:collapse} th,td{padding:8px;border-bottom:1px solid #eee;text-align:left}
    .total{font-size:15px;color:#C07A3D}</style></head><body>
    <div class="muted" style="text-transform:uppercase;font-weight:bold;font-size:10px">Wholesale Procurement PO</div>
    <h1>${e(po.poNumber)}</h1><div class="muted">${e(ref(po))}</div>
    <p>Date Issued: ${e(longDate(po.createdAt))} · Document: ${e(po.status)} · Payment: ${e(po.paymentStatus || 'Unpaid')}</p>
    <div class="grid">
      <div class="box"><b>Sourcing Entity (Bill To)</b><p><b>${e(c.name)}</b><br>${e(c.address)}<br>Phone: ${e(c.phone)}<br>Email: ${e(c.email)}${c.gstin ? `<br>GSTIN: ${e(c.gstin)}` : ''}</p></div>
      <div class="box"><b>Sourced Vendor (Ship From)</b><p><b>${e(v.storeName)}</b><br>Representative: ${e(v.name)}<br>Phone: ${e(v.phone)}<br>Email: ${e(v.email)}</p></div>
    </div>
    <h3>Line items</h3>
    <table><tr><th>Item Name / Reference</th><th>Quantity</th><th>Contract Rate</th><th>Subtotal</th></tr>
      <tr><td><b>${e(po.productDetails?.name)}</b><br><span class="muted">Ref ID: ${e(po.productId || 'Custom Catalog Item')}</span></td><td>${e((po.productDetails?.qty ?? 0).toLocaleString())}</td><td>${e(formatPrice(po.productDetails?.unitPrice))}</td><td>${e(formatPrice(po.pricing?.subtotal))}</td></tr></table>
    <p><b>Shipment Destination Address:</b> ${e(d.shippingAddress)}<br><b>Target Sourcing Timeline:</b> ${e(d.expectedDeliveryDate ? longDate(d.expectedDeliveryDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Flexible / Per Sourcing Bid Terms')}</p>
    <table>${row('Items subtotal:', formatPrice(po.pricing?.subtotal))}${row('Estimated Sourcing Tax (GST):', formatPrice(po.pricing?.tax || 0))}<tr><td><b>Total Contract Value:</b></td><td style="text-align:right" class="total"><b>${e(formatPrice(po.pricing?.total))}</b></td></tr></table>
    <p><b>Payment net terms:</b> ${e(t.paymentTerms || 'Full payment online')} · <b>Fulfillment Terms:</b> ${e(t.deliveryTerms || 'FOB Destination / Origin')} · <b>Vendor Warranty:</b> ${e(t.warranty || '1 Year Standard')}</p>
    <p><b>Purchase Agreement Terms</b><br>${e(t.termsConditions || DEFAULT_TERMS)}</p>
  </body></html>`;
}

const Section = ({ icon: Icon, title, children }) => (
  <View className="bg-gray-50 p-4 rounded-2xl gap-1">
    <View className="flex-row items-center gap-1.5 mb-1"><Icon size={13} color="#C07A3D" /><Text className="font-extrabold text-gray-400 uppercase text-[10px] tracking-wider">{title}</Text></View>
    {children}
  </View>
);
const P = ({ children, bold }) => <Text className={`text-xs ${bold ? 'font-black text-gray-900 text-sm' : 'font-semibold text-gray-700'}`}>{children}</Text>;

/** Port of B2BAdmin/pages/PurchaseOrders.jsx ("Order Confirmations"). Print uses Android's print service. */
export function PurchaseOrders() {
  const navigate = useNavigate();
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    (async () => {
      try { const res = await api.get('/b2b-user/admin/purchase-orders'); if (res?.data) setPos(Array.isArray(res.data) ? res.data : []); }
      catch { toast.error('Failed to load order confirmations'); } finally { setLoading(false); }
    })();
  }, []);
  const filtered = useMemo(() => {
    if (!query) return pos;
    const q = query.toLowerCase();
    return pos.filter((p) => [p.poNumber, p.vendorDetails?.storeName, p.productDetails?.name, p.rfqId?.rfqId, p.orderNumber].some((x) => String(x || '').toLowerCase().includes(q)));
  }, [pos, query]);
  useEffect(() => { setPage(1); }, [query]);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE));

  const exportCsv = async () => {
    if (!filtered.length) { toast.error('No data to export'); return; }
    try {
      await shareCsv(filtered, [
        { label: 'PO Number', accessor: (r) => r.poNumber }, { label: 'RFQ / Order Ref', accessor: (r) => r.rfqId?.rfqId || r.orderNumber || 'Direct B2B' },
        { label: 'Vendor Store', accessor: (r) => r.vendorDetails?.storeName }, { label: 'Vendor Contact', accessor: (r) => r.vendorDetails?.name },
        { label: 'Product Name', accessor: (r) => r.productDetails?.name }, { label: 'Quantity', accessor: (r) => r.productDetails?.qty },
        { label: 'Unit Rate', accessor: (r) => r.productDetails?.unitPrice }, { label: 'Subtotal', accessor: (r) => r.pricing?.subtotal },
        { label: 'Tax', accessor: (r) => r.pricing?.tax }, { label: 'Total Value', accessor: (r) => r.pricing?.total }, { label: 'Issued Date', accessor: (r) => r.createdAt },
      ], 'b2b_purchase_orders');
    } catch { toast.error('Export failed'); }
  };
  const print = async () => { try { await printHtml(poHtml(selected), `Order ${selected.poNumber}`); } catch (err) { toast.error(err?.message || 'Could not print'); } };

  const s = selected;
  return (
    <B2BShell>
      <View className="gap-2">
        <View className="flex-row items-center gap-2"><CompanyLogo size={32} rounded={8} /><Text className="text-2xl font-black text-gray-900 dark:text-white">Order Confirmations</Text></View>
        <Text className="text-sm text-gray-500">Auto-generated wholesale procurement contracts with specific vendor agreements.</Text>
      </View>
      <Card className="p-4 gap-3">
        <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by PO Number, Vendor, Item..." />
        <Pressable onPress={exportCsv} className="self-end flex-row items-center gap-1.5 px-3 py-1.5 bg-green-600 rounded-lg"><Download size={13} color="#FFFFFF" /><Text className="text-white text-xs font-semibold">Export CSV</Text></Pressable>
        {loading ? <Empty><Text className="text-gray-500 font-bold">Loading order confirmations...</Text></Empty> : !filtered.length ? (
          <View className="items-center py-14 border border-dashed border-gray-200 rounded-xl px-6">
            <File size={44} color="#D1D5DB" />
            <Text className="font-extrabold text-sm text-gray-800 mt-3">No Order Confirmations Yet</Text>
            <Text className="text-xs text-gray-400 mt-1 text-center">An order confirmation is created automatically for every purchase: a confirmed RFQ quotation, a paid Source Now proposal, or a direct order.</Text>
          </View>
        ) : filtered.slice((page - 1) * PAGE, page * PAGE).map((po) => {
          const pay = po.paymentStatus || 'Unpaid';
          return (
            <Pressable key={po._id} onPress={() => setSelected(po)} className="border border-gray-100 rounded-xl p-3 gap-2">
              <View className="flex-row justify-between gap-2">
                <View className="flex-1"><Text className="font-mono font-bold text-gray-900 dark:text-white">{po.poNumber}</Text><Text className="font-mono text-xs font-semibold text-gray-500">{po.rfqId?.rfqId || po.orderNumber || 'Direct B2B'}</Text></View>
                <Text className="font-extrabold text-[#C07A3D]">{formatPrice(po.pricing?.total)}</Text>
              </View>
              <Text className="text-xs font-bold text-gray-800 dark:text-gray-200">{po.vendorDetails?.storeName} <Text className="text-[10px] text-gray-400 font-normal">{po.vendorDetails?.name}</Text></Text>
              <Text className="text-xs text-gray-700" numberOfLines={1}>{po.productDetails?.name} · <Text className="text-[10px] text-gray-400 font-bold">{(po.productDetails?.qty ?? 0).toLocaleString()} units</Text></Text>
              <View className="flex-row items-center gap-2 flex-wrap">
                <Badge variant={po.status === 'Cancelled' ? 'danger' : 'success'} textClassName="text-[10px]">{po.status}</Badge>
                <Badge variant={pay === 'Paid' ? 'success' : pay === 'Pending' ? 'info' : 'warning'} textClassName="text-[10px]">{pay}</Badge>
                {pay === 'Paid' && po.paymentMethod ? <Text className="text-[9px] font-bold text-gray-400">via {po.paymentMethod}</Text> : null}
                <Text className="text-xs text-gray-500 ml-auto">{longDate(po.createdAt, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
              </View>
              <View className="self-start flex-row items-center gap-1.5 px-3 py-1.5 bg-primary-50 rounded-lg"><Eye size={13} color="#950A0A" /><Text className="text-xs font-bold text-primary-600">View PO</Text></View>
            </Pressable>
          );
        })}
        {filtered.length > PAGE ? <Pager page={page} pages={pages} total={filtered.length} onChange={setPage} /> : null}
      </Card>

      <BottomSheet open={!!s} onClose={() => setSelected(null)} title="Sourcing Purchase Agreement" fullScreen
        footer={s ? (
          <View className="gap-2">
            {s.paymentStatus !== 'Paid' && s.sourceType !== 'DirectPurchase' ? <Pressable onPress={() => { setSelected(null); navigate('/b2b-dashboard/rfq-payments'); }} className="py-3 bg-[#7B0A0A] rounded-xl items-center"><Text className="text-white text-sm font-bold">Pay now</Text></Pressable> : null}
            <Pressable onPress={print} className="py-3 bg-gray-900 rounded-xl flex-row items-center justify-center gap-2"><Printer size={15} color="#FFFFFF" /><Text className="text-white text-sm font-bold">Print / PDF</Text></Pressable>
          </View>
        ) : null}
      >
        {s ? (
          <View className="gap-5">
            <View className="flex-row justify-between gap-3">
              <View className="flex-1 gap-1">
                <CompanyLogo size={56} />
                <Text className="text-[10px] font-black uppercase text-gray-400 tracking-wider mt-2">Wholesale Procurement PO</Text>
                <Text className="text-2xl font-black text-gray-950">{s.poNumber}</Text>
                <Text className="text-xs text-gray-400 font-bold font-mono">{ref(s)}</Text>
              </View>
              <View className="items-end gap-1">
                <Text className="text-xs font-bold text-gray-800">Date Issued:</Text>
                <Text className="text-xs text-gray-500">{longDate(s.createdAt)}</Text>
                <Badge variant="success" textClassName="text-[10px]">Document: {s.status}</Badge>
                <Badge variant={s.paymentStatus === 'Paid' ? 'success' : 'warning'} textClassName="text-[10px]">Payment: {s.paymentStatus || 'Unpaid'}</Badge>
              </View>
            </View>
            <Section icon={Briefcase} title="Sourcing Entity (Bill To)">
              <P bold>{s.companyDetails?.name}</P><P>{s.companyDetails?.address}</P><P>Phone: {s.companyDetails?.phone}</P><P>Email: {s.companyDetails?.email}</P>
              {s.companyDetails?.gstin ? <Text className="pt-1 text-[10px] font-mono font-bold text-gray-700">GSTIN: {s.companyDetails.gstin}</Text> : null}
            </Section>
            <Section icon={User} title="Sourced Vendor (Ship From)">
              <P bold>{s.vendorDetails?.storeName}</P><P>Representative: {s.vendorDetails?.name}</P><P>Phone: {s.vendorDetails?.phone}</P><P>Email: {s.vendorDetails?.email}</P>
            </Section>
            <View className="gap-2">
              <Text className="text-[10px] font-extrabold text-gray-400 uppercase tracking-wider">Line items</Text>
              <View className="border border-gray-100 rounded-2xl p-4 gap-2">
                <Text className="font-bold text-gray-900 text-sm">{s.productDetails?.name}</Text>
                <Text className="text-[10px] text-gray-400">Ref ID: {s.productId || 'Custom Catalog Item'}</Text>
                <View className="flex-row justify-between pt-2 border-t border-gray-100">
                  {[['Quantity', (s.productDetails?.qty ?? 0).toLocaleString()], ['Contract Rate', formatPrice(s.productDetails?.unitPrice)], ['Subtotal', formatPrice(s.pricing?.subtotal)]].map(([k, v]) => (
                    <View key={k}><Text className="text-[10px] text-gray-400 uppercase">{k}</Text><Text className="text-sm font-black text-gray-900">{v}</Text></View>
                  ))}
                </View>
              </View>
            </View>
            <View className="gap-3">
              <View className="flex-row gap-2.5"><Truck size={15} color="#C07A3D" /><View className="flex-1"><Text className="text-[10px] font-extrabold text-[#C07A3D] uppercase">Shipment Destination Address</Text><Text className="text-xs font-bold text-gray-800 mt-1">{s.deliveryInformation?.shippingAddress}</Text></View></View>
              <View className="flex-row gap-2.5"><Calendar size={15} color="#C07A3D" /><View className="flex-1"><Text className="text-[10px] font-extrabold text-[#C07A3D] uppercase">Target Sourcing Timeline</Text><Text className="text-xs font-bold text-gray-800 mt-1">{s.deliveryInformation?.expectedDeliveryDate ? longDate(s.deliveryInformation.expectedDeliveryDate, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Flexible / Per Sourcing Bid Terms'}</Text></View></View>
            </View>
            <View className="bg-gray-50 rounded-2xl p-5 border border-gray-100 gap-2">
              <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-600">Items subtotal:</Text><Text className="text-xs font-bold text-gray-900">{formatPrice(s.pricing?.subtotal)}</Text></View>
              <View className="flex-row justify-between"><Text className="text-xs font-bold text-gray-600">Estimated Sourcing Tax (GST):</Text><Text className="text-xs font-bold text-gray-900">{formatPrice(s.pricing?.tax || 0)}</Text></View>
              <View className="h-px bg-gray-200" />
              <View className="flex-row justify-between"><Text className="text-base font-black text-gray-900">Total Contract Value:</Text><Text className="text-base font-black text-[#C07A3D]">{formatPrice(s.pricing?.total)}</Text></View>
              {s.paymentStatus === 'Paid' && s.paymentDetails ? (
                <View className="mt-3 p-3 bg-emerald-50 rounded-2xl border border-emerald-100 gap-0.5">
                  <Text className="font-bold uppercase text-[9px] tracking-wider text-emerald-700">Payment Details</Text>
                  <Text className="text-xs text-emerald-800">Status: Success · Method: {s.paymentMethod}</Text>
                  <Text className="text-xs text-emerald-800">Txn ID: {s.paymentDetails.transactionId}</Text>
                  <Text className="text-xs text-emerald-800">Paid On: {new Date(s.paymentDetails.paidAt).toLocaleString('en-IN')}</Text>
                </View>
              ) : null}
            </View>
            <View className="border-t border-gray-100 pt-5 gap-4">
              {[['Payment net terms', s.terms?.paymentTerms || 'Full payment online'], ['Fulfillment Terms', s.terms?.deliveryTerms || 'FOB Destination / Origin'], ['Vendor Warranty', s.terms?.warranty || '1 Year Standard']].map(([k, v]) => (
                <View key={k}><Text className="text-[10px] font-bold text-gray-700 uppercase">{k}</Text><Text className="text-xs text-gray-600 mt-1">{v}</Text></View>
              ))}
              <View className="bg-amber-50/50 p-4 rounded-xl border border-amber-100">
                <Text className="font-bold uppercase text-[9px] tracking-wider text-amber-800">Purchase Agreement Terms</Text>
                <Text className="mt-1 text-xs font-medium text-amber-900">{s.terms?.termsConditions || DEFAULT_TERMS}</Text>
              </View>
            </View>
            {s.orderId ? (
              <BuyerQarpsPanel
                order={{
                  _id: typeof s.orderId === 'object' ? s.orderId._id : s.orderId,
                  orderType: 'b2b',
                  companyId: s.companyId,
                  rfqId: s.rfqId,
                  multiRfqId: s.multiRfqId,
                  productRequestId: s.productRequestId,
                }}
              />
            ) : (
              <View className="rounded-2xl border border-slate-200 bg-slate-50 p-4 gap-1">
                <Text className="text-xs font-bold text-slate-800">QARPS (Quality Assurance, Returns &amp; Disputes)</Text>
                <Text className="text-[11px] text-slate-600">
                  QARPS tracking and return/dispute controls become available once this Purchase Order is linked to a fulfillment order.
                </Text>
              </View>
            )}
          </View>
        ) : null}
      </BottomSheet>
    </B2BShell>
  );
}

export default PurchaseOrders;
