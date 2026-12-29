import { useCallback, useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, RefreshControl, View } from 'react-native';
import { Package, MapPin, User, IndianRupee, Truck, ExternalLink, FileText } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { VendorShell } from '../layout/VendorShell';
import { Card, Pill, Thumb, money, fmtDate } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorOrderById, updateVendorOrderStatus, createShiprocketShipment } from '../../modules/Vendor/services/vendorService';
import { downloadAndShare } from '../../services/files';
import { vendorIdsOf, vendorItemOf, orderTypeOf, paymentOf } from './orderHelpers';
import { QarpsOrderPanel } from './QarpsOrderPanel';

const STATUS_OPTIONS = [
  { value: 'pending', label: 'Pending' },
  { value: 'processing', label: 'Processing' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'delivered', label: 'Delivered' },
  { value: 'cancelled', label: 'Cancelled' },
];

/** Which statuses a vendor may move to from each status, as on the web. */
const TRANSITIONS = {
  pending: ['pending', 'processing', 'cancelled'],
  processing: ['processing', 'shipped', 'cancelled'],
  shipped: ['shipped', 'delivered'],
  delivered: ['delivered'],
  cancelled: ['cancelled'],
};

const TYPE_BADGE = {
  b2c: { label: 'B2C Retail', tone: 'green' },
  b2b: { label: 'B2B Wholesale', tone: 'yellow' },
  product_request: { label: 'Product Request', tone: 'blue' },
  rfq: { label: 'RFQ Order', tone: 'purple' },
};

function Info({ label, value }) {
  return (
    <View className="mb-2.5">
      <Text className="text-[10px] text-gray-400 font-bold uppercase">{label}</Text>
      <Text className="text-sm font-semibold text-gray-800 dark:text-gray-100">{value}</Text>
    </View>
  );
}

/** Port of Vendor/pages/orders/OrderDetail: items, status changes, Shiprocket shipment, invoice PDF. */
export function VendorOrderDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const ids = useMemo(() => vendorIdsOf(vendor), [vendor]);
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [shipping, setShipping] = useState(false);
  const [shipment, setShipment] = useState(null);
  const [invoiceBusy, setInvoiceBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id || !vendor) return;
    setLoading(true);
    try {
      const res = await getVendorOrderById(id);
      setOrder((res?.data ?? res) ?? null);
      setShipment((res?.data ?? res)?.shipment ?? null);
    } catch {
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [id, vendor]);

  useEffect(() => { load(); }, [load]);

  const vi = order ? vendorItemOf(order, ids) : null;
  const currentStatus = String(vi?.status ?? order?.status ?? 'pending').toLowerCase();
  const options = STATUS_OPTIONS.filter((o) => (TRANSITIONS[currentStatus] || [currentStatus]).includes(o.value));
  const items = vi?.items?.length ? vi.items : (order?.items ?? []);
  const subtotal = vi?.subtotal ?? order?.subtotal ?? order?.total ?? 0;
  const poBlocked = order?.companyPo?.reviewStatus === 'rejected';
  const address = order?.shippingAddress ?? order?.address ?? null;
  const customerName = (typeof order?.userId === 'object' && order?.userId?.name) || order?.shippingAddress?.name || order?.shippingAddress?.fullName || order?.guestInfo?.name || order?.customer?.name || 'Guest';
  const customerEmail = (typeof order?.userId === 'object' && order?.userId?.email) || order?.shippingAddress?.email || order?.guestInfo?.email || order?.customer?.email || 'N/A';
  const orderKey = order?.orderId ?? order?._id ?? id;

  const changeStatus = async (next) => {
    if (!order || next === currentStatus) return;
    setUpdating(true);
    try {
      await updateVendorOrderStatus(orderKey, next);
      setOrder((prev) => ({
        ...prev,
        vendorItems: prev.vendorItems?.map((v) => (ids.includes((v.vendorId?._id || v.vendorId)?.toString()) ? { ...v, status: next } : v)),
        status: next,
      }));
      toast.success(`Order status updated to ${next}`);
    } catch { /* api.js shows the error */ } finally {
      setUpdating(false);
    }
  };

  const ship = async () => {
    setShipping(true);
    try {
      const res = await createShiprocketShipment(orderKey);
      const data = res?.data ?? res;
      setShipment(data);
      setOrder((prev) => ({ ...prev, trackingNumber: data?.trackingNumber || data?.awbCode || prev?.trackingNumber }));
      toast.success('Shiprocket shipment created successfully!');
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.message || 'Failed to create shipment');
    } finally {
      setShipping(false);
    }
  };

  const invoice = async () => {
    setInvoiceBusy(true);
    try {
      await downloadAndShare(`/vendor/orders/${orderKey}/invoice/pdf`, `Vendor-Invoice-${orderKey}.pdf`);
    } catch {
      toast.error('Failed to download invoice PDF.');
    } finally {
      setInvoiceBusy(false);
    }
  };

  if (loading && !order) {
    return <VendorShell title="Order" back><Text className="text-center text-gray-500 py-10">Loading order details...</Text></VendorShell>;
  }

  if (!order) {
    return (
      <VendorShell title="Order" back>
        <View className="items-center py-10 gap-2">
          <Text className="font-semibold text-gray-700 dark:text-gray-200">Order not found</Text>
          <Text className="text-sm text-gray-500">Order #{id} may not belong to your store.</Text>
          <Pressable onPress={() => navigate('/vendor/orders')}><Text className="text-sm text-blue-600">← Back to Orders</Text></Pressable>
        </View>
      </VendorShell>
    );
  }

  const badge = TYPE_BADGE[orderTypeOf(order)] || TYPE_BADGE.b2c;
  const isB2b = order.isB2b || order.orderType === 'b2b';

  return (
    <VendorShell title={`Order #${orderKey}`} back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View className="gap-2">
        <View className="flex-row items-center gap-2 flex-wrap">
          <Text className="text-lg font-bold text-gray-800 dark:text-white">Order #{orderKey}</Text>
          <Pill label={badge.label} tone={badge.tone} />
        </View>
        {poBlocked && order.status !== 'cancelled' ? (
          <Text className="text-xs font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            Do not ship: PLE rejected the buyer&apos;s Purchase Order. This order cannot be fulfilled.
          </Text>
        ) : null}
        <Text className="text-xs text-gray-500 dark:text-gray-400">Placed on {fmtDate(order.createdAt)}</Text>
      </View>

      <View className="flex-row gap-2 items-center">
        <Pressable onPress={invoice} disabled={invoiceBusy} className="h-11 px-3.5 rounded-xl bg-gray-100 dark:bg-white/10 flex-row items-center gap-1.5">
          {invoiceBusy ? <Spinner size={14} color="#374151" /> : <FileText size={15} color="#374151" />}
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Invoice PDF</Text>
        </Pressable>
        <View className="flex-1">
          <Select value={currentStatus} onChange={changeStatus} options={options} title="Update status" disabled={updating} />
        </View>
      </View>

      {['pending', 'processing', 'shipped'].includes(currentStatus) && !poBlocked ? (
        <Pressable onPress={ship} disabled={shipping} className={`h-11 rounded-xl bg-violet-600 flex-row items-center justify-center gap-2 ${shipping ? 'opacity-60' : ''}`}>
          {shipping ? <Spinner size={15} /> : <Truck size={16} color="#FFFFFF" />}
          <Text className="text-sm font-semibold text-white">{shipping ? 'Creating...' : shipment ? 'Re-ship Shiprocket' : 'Ship via Shiprocket'}</Text>
        </Pressable>
      ) : null}

      <Card title="Your Items in this Order">
        {items.length ? (
          <View className="gap-3">
            {items.map((item, i) => (
              <View key={`${item.name}-${i}`} className="flex-row gap-3 items-center">
                <Thumb src={item.image} size={56} />
                <View className="flex-1 min-w-0">
                  <Text className="font-semibold text-sm text-gray-800 dark:text-white" numberOfLines={2}>{item.name}</Text>
                  <Text className="text-xs text-gray-500 mt-0.5">{money(item.price)} × {item.quantity}</Text>
                </View>
                <Text className="font-semibold text-sm text-gray-800 dark:text-white">{money((item.price ?? 0) * (item.quantity ?? 1))}</Text>
              </View>
            ))}
          </View>
        ) : <Text className="text-center text-gray-500 text-sm py-4">No item details available for this order.</Text>}
        {subtotal > 0 ? (
          <View className="mt-3 pt-3 border-t border-gray-200 dark:border-white/10 items-end">
            <Text className="text-xs text-gray-500">Your subtotal</Text>
            <Text className="text-lg font-bold text-gray-800 dark:text-white">{money(subtotal)}</Text>
          </View>
        ) : null}
      </Card>

      <Card title="Order Summary">
        <View className="flex-row items-center justify-between"><Text className="text-sm text-gray-600 dark:text-gray-300">Your items status</Text><Pill label={currentStatus} /></View>
        <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-gray-100 dark:border-white/10"><Text className="text-sm text-gray-600 dark:text-gray-300">Payment Method</Text><Pill label={paymentOf(order).label} tone={paymentOf(order).isCod ? 'yellow' : 'blue'} /></View>
        <View className="flex-row items-center justify-between mt-2"><Text className="text-sm text-gray-600 dark:text-gray-300">Payment Status</Text><Pill label={paymentOf(order).status} tone={paymentOf(order).status === 'paid' ? 'green' : 'orange'} /></View>
        <View className="flex-row items-center justify-between mt-3 pt-3 border-t border-gray-100 dark:border-white/10"><Text className="text-sm text-gray-600 dark:text-gray-300">Loyalty Points Earned</Text><Text className="font-bold text-emerald-600">+{order.loyaltyPointsEarned ?? 0} Pts</Text></View>
        <View className="flex-row items-center justify-between mt-2"><Text className="text-sm text-gray-600 dark:text-gray-300">Loyalty Points Redeemed</Text><Text className="font-bold text-rose-600">-{order.loyaltyPointsRedeemed ?? 0} Pts</Text></View>
      </Card>

      <Card title="Customer Details">
        {isB2b ? (
          <>
            <Info label="Company Name" value={order.companyName || order.customer?.companyName || '—'} />
            <Info label="Requested By" value={customerName} />
          </>
        ) : <Info label="Name" value={customerName} />}
        <Info label="Email" value={customerEmail} />
      </Card>

      <Card title="Shipping Address">
        {address ? (
          <Text className="text-sm text-gray-600 dark:text-gray-400 leading-5">
            {address.address ?? address.street ?? 'N/A'}{'\n'}
            {address.city}, {address.state} {address.zipCode}{'\n'}
            {address.country}
          </Text>
        ) : <Text className="text-sm text-gray-400">No address available</Text>}
      </Card>

      {!shipment && order.trackingNumber ? (
        <View className="rounded-xl p-4 bg-white dark:bg-zinc-900 border border-gray-200 dark:border-white/10 flex-row justify-between gap-2">
          <Text className="text-xs text-gray-500">PLE Tracking Number</Text>
          <Text className="text-sm font-bold text-gray-900 dark:text-gray-100" selectable>{order.trackingNumber}</Text>
        </View>
      ) : null}

      {shipment ? (
        <View className="rounded-xl p-4 bg-violet-50 dark:bg-violet-950/40 border border-violet-200 dark:border-violet-800/40 gap-2">
          <View className="flex-row items-center gap-2"><Truck size={16} color="#7C3AED" /><Text className="font-semibold text-violet-900 dark:text-violet-200 text-sm">Shiprocket Shipment</Text></View>
          {shipment.awbCode ? (
            <View className="flex-row justify-between"><Text className="text-xs text-violet-600">AWB Code</Text><Text className="text-sm font-bold text-violet-900 dark:text-violet-100">{shipment.awbCode}</Text></View>
          ) : null}
          {shipment?.courierName ? <View className="flex-row justify-between"><Text className="text-xs text-violet-600">Courier</Text><Text className="text-sm font-semibold text-violet-900 dark:text-violet-100">{shipment.courierName}</Text></View> : null}
          {shipment?.status ? <View className="flex-row justify-between"><Text className="text-xs text-violet-600">Status</Text><Pill label={shipment.status} tone="blue" /></View> : null}
          {shipment?.trackingUrl ? (
            <Pressable onPress={() => Linking.openURL(shipment.trackingUrl)} className="flex-row items-center gap-1.5 mt-1">
              <ExternalLink size={14} color="#4F46E5" /><Text className="text-xs font-semibold text-indigo-600">Track on Shiprocket</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <QarpsOrderPanel order={order} />
    </VendorShell>
  );
}

export default VendorOrderDetail;
