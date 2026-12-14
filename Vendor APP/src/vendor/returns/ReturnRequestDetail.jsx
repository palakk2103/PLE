import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, RefreshControl, View } from 'react-native';
import { Phone, Mail } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate, useParams } from '../../router';
import { Text } from '../../kit/Text';
import { Select } from '../../kit/form';
import { ConfirmSheet, ReasonSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Card, Pill, Thumb, money, fmtDate } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getVendorReturnRequestById, updateVendorReturnRequestStatus } from '../../modules/Vendor/services/vendorService';
import { RETURN_TONE } from './ReturnRequests';

const TRANSITIONS = { pending: ['approved', 'rejected'], approved: ['processing', 'completed'], processing: ['completed'], rejected: [], completed: [] };
const refundTone = (s) => (s === 'processed' ? 'green' : s === 'failed' ? 'red' : 'yellow');
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Port of Vendor/pages/returns/ReturnRequestDetail. */
export function VendorReturnRequestDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [req, setReq] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirm, setConfirm] = useState(null); // 'approve' | 'reject' | 'process-refund' | { status } (from the status picker)

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getVendorReturnRequestById(id);
      const data = res?.data ?? res;
      if (!data) { toast.error('Return request not found'); navigate('/vendor/return-requests', { replace: true }); return; }
      setReq(data);
    } catch {
      toast.error('Return request not found');
      navigate('/vendor/return-requests', { replace: true });
    } finally {
      setLoading(false);
    }
  }, [id, vendorId, navigate]);

  useEffect(() => { load(); }, [load]);

  const update = async (status, action = '', options = {}) => {
    const data = { status };
    if (status === 'approved' && action === 'approve') data.refundStatus = 'pending';
    else if (status === 'completed' && action === 'process-refund') data.refundStatus = 'processed';
    else if (status === 'completed' && !action) data.refundStatus = 'processed';
    else if (status === 'approved' && !action && req?.refundStatus !== 'processed') data.refundStatus = 'pending';
    if (status === 'rejected' && options.rejectionReason !== undefined) data.rejectionReason = options.rejectionReason;
    try {
      const res = await updateVendorReturnRequestStatus(id, data);
      const updated = res?.data ?? res;
      if (!updated) return;
      setReq(updated);
      // A cash refund stays pending until the company has made the transfer
      if (action === 'process-refund' && updated.refundStatus !== 'processed') toast.success('Return completed. The company will pay the customer by bank or UPI transfer.');
      else toast.success({ approve: 'Return request approved', reject: 'Return request rejected', 'process-refund': 'Refund processed successfully' }[action] || 'Status updated successfully');
    } catch { /* api.js shows the error */ }
  };

  if (!req) {
    return <VendorShell title="Return Request" back><Text className="text-center text-gray-500 py-10">{loading ? 'Loading...' : 'Return request not found'}</Text></VendorShell>;
  }

  const items = req.items || [];
  const itemsTotal = items.reduce((s, it) => s + (it.price || 0) * (it.quantity || 1), 0);
  const next = TRANSITIONS[req.status] || [];
  const statusOptions = [req.status, ...next].filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ value: v, label: cap(v) }));
  const pickStatus = (s) => {
    if (s === req.status) return;
    setConfirm(s === 'rejected' ? 'reject-edit' : { status: s });
  };

  return (
    <VendorShell title={req.returnId || req.id} back refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}>
      <View className="gap-1">
        <View className="flex-row items-center gap-2 flex-wrap">
          <Text className="text-lg font-bold text-gray-900 dark:text-white">{req.returnId || req.id}</Text>
          <Pill label={req.status} tone={RETURN_TONE[req.status] || 'yellow'} />
        </View>
        <Text className="text-xs text-gray-500">Requested on {fmtDate(req.requestDate)}</Text>
      </View>

      {next.length ? (
        <View className="gap-2">
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-300">Edit Status</Text>
          <Select value={req.status} onChange={pickStatus} options={statusOptions} title="Return status" />
        </View>
      ) : null}
      {req.status === 'pending' ? (
        <View className="flex-row gap-2">
          <Pressable onPress={() => setConfirm('reject')} className="flex-1 h-11 rounded-xl bg-red-50 border border-red-200 items-center justify-center"><Text className="font-bold text-red-600">Reject</Text></Pressable>
          <Pressable onPress={() => setConfirm('approve')} className="flex-1 h-11 rounded-xl bg-green-600 items-center justify-center"><Text className="font-bold text-white">Approve</Text></Pressable>
        </View>
      ) : null}
      {req.status === 'approved' && req.refundStatus === 'pending' ? (
        <Pressable onPress={() => setConfirm('process-refund')} className="h-11 rounded-xl bg-blue-600 items-center justify-center"><Text className="font-bold text-white">Process Refund</Text></Pressable>
      ) : null}

      <Card title="Return Overview">
        <View className="flex-row flex-wrap gap-y-3">
          <View style={{ width: '50%' }}><Text className="text-[11px] text-gray-500">Refund Amount</Text><Text className="text-base font-bold text-gray-900 dark:text-white">{money(req.refundAmount)}</Text></View>
          <View style={{ width: '50%' }}><Text className="text-[11px] text-gray-500">Items</Text><Text className="text-base font-bold text-gray-900 dark:text-white">{items.length}</Text></View>
          <View style={{ width: '50%' }}><Text className="text-[11px] text-gray-500 mb-1">Refund Status</Text><Pill label={req.refundStatus || 'pending'} tone={refundTone(req.refundStatus)} /></View>
          <View style={{ width: '50%' }}><Text className="text-[11px] text-gray-500 mb-1">Refund Destination</Text><Text className="text-xs font-semibold text-gray-800 dark:text-gray-100">{req.refundDetails?.destination || req.refundDestination || 'Original Payment Method'}</Text></View>
        </View>
      </Card>

      <Pressable onPress={() => navigate(`/vendor/orders/${req.orderId}`)} className="p-4 rounded-xl bg-white dark:bg-[#1A1A1A] border border-gray-200 dark:border-white/5">
        <Text className="text-xs text-gray-500">Original Order</Text>
        <Text className="text-sm font-bold text-blue-600">View Order: {req.orderId} →</Text>
      </Pressable>

      <Card title={`Items Being Returned (${items.length})`}>
        <View className="gap-3">
          {items.map((it, i) => (
            <View key={it.orderItemId || it.id || i} className="flex-row gap-3 items-center">
              <Thumb src={it.image} size={52} />
              <View className="flex-1 min-w-0">
                <Text className="font-semibold text-sm text-gray-800 dark:text-white" numberOfLines={2}>{it.name || 'Unknown Product'}</Text>
                <Text className="text-xs text-gray-500">{money(it.price || 0)} × {it.quantity || 1}</Text>
                {it.reason ? <Text className="text-[11px] text-orange-600">{it.reason}</Text> : null}
              </View>
              <Text className="font-semibold text-sm text-gray-800 dark:text-white">{money((it.price || 0) * (it.quantity || 1))}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card title="Return Reason">
        <Text className="text-[11px] text-gray-500">Reason</Text>
        <Text className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">{req.reason}</Text>
        {req.description ? (<><Text className="text-[11px] text-gray-500">Description</Text><Text className="text-sm text-gray-700 dark:text-gray-300 mb-2">{req.description}</Text></>) : null}
        {req.notes ? (<><Text className="text-[11px] text-gray-500">Buyer's Notes</Text><Text className="text-sm text-gray-700 dark:text-gray-300 mb-2">{req.notes}</Text></>) : null}
        {req.rejectionReason ? (<><Text className="text-[11px] text-red-500">Rejection Reason</Text><Text className="text-sm text-red-700">{req.rejectionReason}</Text></>) : null}
      </Card>

      <Card title="Customer Information">
        <Text className="text-[11px] text-gray-500">Name</Text>
        <Text className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">{req.customer?.name}</Text>
        <Pressable onPress={() => Linking.openURL(`mailto:${req.customer?.email}`)} className="flex-row items-center gap-1.5 mb-2"><Mail size={13} color="#2563EB" /><Text className="text-sm text-blue-600">{req.customer?.email}</Text></Pressable>
        {req.customer?.phone ? <Pressable onPress={() => Linking.openURL(`tel:${req.customer.phone}`)} className="flex-row items-center gap-1.5"><Phone size={13} color="#2563EB" /><Text className="text-sm text-blue-600">{req.customer.phone}</Text></Pressable> : null}
      </Card>

      <Card title="Refund Summary">
        <View className="flex-row justify-between mb-1"><Text className="text-sm text-gray-600 dark:text-gray-300">Items Total</Text><Text className="text-sm font-semibold text-gray-800 dark:text-gray-100">{money(itemsTotal)}</Text></View>
        <View className="flex-row justify-between pt-2 border-t border-gray-100 dark:border-white/10"><Text className="text-sm font-bold text-gray-800 dark:text-gray-100">Refund Amount</Text><Text className="text-base font-bold text-gray-900 dark:text-white">{money(req.refundAmount)}</Text></View>
      </Card>

      <Card title="Status Timeline">
        <View className="gap-3">
          <View className="flex-row gap-2.5"><View className="w-2.5 h-2.5 rounded-full bg-blue-500 mt-1" /><View><Text className="text-sm font-semibold text-gray-800 dark:text-gray-100">Request Submitted</Text><Text className="text-xs text-gray-500">{fmtDate(req.requestDate)}</Text></View></View>
          {['approved', 'processing', 'completed', 'rejected'].includes(req.status) ? (
            <View className="flex-row gap-2.5"><View className={`w-2.5 h-2.5 rounded-full mt-1 ${req.status === 'rejected' ? 'bg-red-500' : 'bg-green-500'}`} /><View><Text className="text-sm font-semibold text-gray-800 dark:text-gray-100">{cap(req.status)}</Text><Text className="text-xs text-gray-500">{fmtDate(req.updatedAt)}</Text></View></View>
          ) : null}
        </View>
      </Card>

      <ConfirmSheet
        open={confirm === 'approve' || confirm === 'process-refund' || (confirm && typeof confirm === 'object')}
        title={confirm === 'approve' ? 'Approve this return request?' : confirm === 'process-refund' ? 'Process refund?' : `Change status to ${cap(confirm?.status)}?`}
        message={confirm === 'approve' ? 'Are you sure you want to approve this return request?' : confirm === 'process-refund' ? 'Process refund for this return request?' : 'The customer will see the new status.'}
        confirmLabel={confirm === 'approve' ? 'Approve' : confirm === 'process-refund' ? 'Process Refund' : 'Update Status'}
        onConfirm={() => {
          const c = confirm;
          setConfirm(null);
          if (c === 'approve') update('approved', 'approve');
          else if (c === 'process-refund') update('completed', 'process-refund');
          else update(c.status);
        }}
        onCancel={() => setConfirm(null)}
      />
      <ReasonSheet
        open={confirm === 'reject' || confirm === 'reject-edit'}
        title="Reject this return request?"
        message="Optional rejection reason (visible in return details):"
        defaultValue={req.rejectionReason || ''}
        submitLabel="Reject"
        danger
        onSubmit={(reason) => { const c = confirm; setConfirm(null); update('rejected', c === 'reject' ? 'reject' : '', { rejectionReason: reason || '' }); }}
        onCancel={() => setConfirm(null)}
      />
    </VendorShell>
  );
}

export default VendorReturnRequestDetail;
