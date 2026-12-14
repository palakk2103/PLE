import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import { Search, Download } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import { TextField, Select } from '../../kit/form';
import { ConfirmSheet, ReasonSheet } from '../../kit/VendorDialogs';
import { VendorShell } from '../layout/VendorShell';
import { Pill, Empty, money, fmtDate, shareCsv } from '../components/ui';
import { useVendorAuthStore } from '../../modules/Vendor/store/vendorAuthStore';
import { getAllVendorReturnRequests, updateVendorReturnRequestStatus } from '../../modules/Vendor/services/vendorService';

export const RETURN_TONE = { pending: 'yellow', approved: 'green', rejected: 'red', processing: 'blue', completed: 'green' };
const STATUSES = [{ value: 'all', label: 'All Status' }, 'pending', 'approved', 'processing', 'completed', 'rejected'].map((o) => (typeof o === 'string' ? { value: o, label: o[0].toUpperCase() + o.slice(1) } : o));
const DATES = [{ value: 'all', label: 'All Time' }, { value: 'today', label: 'Today' }, { value: 'week', label: 'Last 7 Days' }, { value: 'month', label: 'Last 30 Days' }];

/**
 * The web's approve / reject / process-refund status change (a confirm, and a
 * reason for rejections). Returns the updated request, or null.
 */
export async function changeReturnStatus(id, status, action, options = {}) {
  const data = { status };
  if (status === 'approved' && action === 'approve') data.refundStatus = 'pending';
  else if (status === 'completed' && action === 'process-refund') data.refundStatus = 'processed';
  if (status === 'rejected' && options.rejectionReason) data.rejectionReason = options.rejectionReason;
  try {
    const res = await updateVendorReturnRequestStatus(id, data);
    const updated = res?.data ?? res;
    // A cash refund stays pending until the company has made the transfer
    if (action === 'process-refund' && updated?.refundStatus !== 'processed') toast.success('Return completed. The company will pay the customer by bank or UPI transfer.');
    else toast.success({ approve: 'Return request approved', reject: 'Return request rejected', 'process-refund': 'Refund processed successfully' }[action] || 'Status updated successfully');
    return updated;
  } catch {
    return null;
  }
}

/** Port of Vendor/pages/ReturnRequests. */
export function VendorReturnRequests() {
  const navigate = useNavigate();
  const { vendor } = useVendorAuthStore();
  const vendorId = vendor?.id || vendor?._id;
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [date, setDate] = useState('all');
  const [confirm, setConfirm] = useState(null); // { row, action }

  const load = useCallback(async () => {
    if (!vendorId) return;
    setLoading(true);
    try {
      const res = await getAllVendorReturnRequests({ limit: 100 });
      setItems((res?.data ?? res)?.returnRequests ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [vendorId]);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let list = items;
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((r) => String(r.returnId || r.id).toLowerCase().includes(q) || String(r.orderId || '').toLowerCase().includes(q)
        || String(r.customer?.name || '').toLowerCase().includes(q) || String(r.customer?.email || '').toLowerCase().includes(q));
    }
    if (status !== 'all') list = list.filter((r) => r.status === status);
    if (date !== 'all') {
      const from = new Date();
      if (date === 'today') from.setHours(0, 0, 0, 0);
      if (date === 'week') from.setDate(from.getDate() - 7);
      if (date === 'month') from.setMonth(from.getMonth() - 1);
      list = list.filter((r) => new Date(r.requestDate) >= from);
    }
    return list;
  }, [items, query, status, date]);

  const counts = useMemo(() => ({
    all: items.length,
    pending: items.filter((r) => r.status === 'pending').length,
    approved: items.filter((r) => r.status === 'approved').length,
    completed: items.filter((r) => r.status === 'completed').length,
    rejected: items.filter((r) => r.status === 'rejected').length,
  }), [items]);

  const apply = async (row, newStatus, action, options) => {
    const updated = await changeReturnStatus(row.id, newStatus, action, options);
    if (updated) setItems((prev) => prev.map((r) => (r.id === row.id ? updated : r)));
  };

  const header = (
    <View className="gap-3 pb-3">
      <View>
        <Text className="text-xl font-bold text-gray-900 dark:text-white">Return Requests</Text>
        <Text className="text-xs text-gray-500 dark:text-gray-400">Manage and process customer return requests</Text>
      </View>
      <View className="flex-row gap-1.5">
        {[['All', counts.all, 'bg-gray-50'], ['Pending', counts.pending, 'bg-yellow-50'], ['Approved', counts.approved, 'bg-green-50'], ['Done', counts.completed, 'bg-blue-50'], ['Rejected', counts.rejected, 'bg-red-50']].map(([l, v, box]) => (
          <View key={l} className={`flex-1 rounded-xl p-2 items-center ${box} dark:bg-white/5`}>
            <Text className="text-[10px] text-gray-600 dark:text-gray-300">{l}</Text>
            <Text className="text-base font-bold text-gray-900 dark:text-white">{v}</Text>
          </View>
        ))}
      </View>
      <TextField icon={Search} value={query} onChangeText={setQuery} placeholder="Search by return ID, order ID, customer..." />
      <View className="flex-row gap-2">
        <View className="flex-1"><Select value={status} onChange={setStatus} options={STATUSES} title="Status" /></View>
        <View className="flex-1"><Select value={date} onChange={setDate} options={DATES} title="Date" /></View>
        <Pressable
          onPress={() => shareCsv(filtered, [
            { label: 'Return ID', accessor: (r) => r.returnId || r.id },
            { label: 'Order ID', accessor: (r) => r.orderId },
            { label: 'Customer', accessor: (r) => r.customer?.name },
            { label: 'Email', accessor: (r) => r.customer?.email },
            { label: 'Request Date', accessor: (r) => new Date(r.requestDate).toLocaleDateString() },
            { label: 'Reason', accessor: (r) => r.reason },
            { label: 'Refund Amount', accessor: (r) => money(r.refundAmount) },
            { label: 'Status', accessor: (r) => r.status },
          ], 'vendor-return-requests')}
          className="w-12 rounded-xl border-2 border-gray-200 dark:border-zinc-800 items-center justify-center"
          accessibilityLabel="Export"
        >
          <Download size={16} color="#374151" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <VendorShell title="Return Requests" back scroll={false}>
      <FlatList
        data={filtered}
        keyExtractor={(r) => String(r.id)}
        contentContainerClassName="p-4 pb-10"
        ListHeaderComponent={header}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        ItemSeparatorComponent={() => <View className="h-2.5" />}
        ListEmptyComponent={loading ? <Text className="text-center text-gray-400 text-xs py-10">Loading return requests...</Text> : <Empty title="No return requests found" />}
        renderItem={({ item: r }) => {
          const count = Array.isArray(r.items) ? r.items.length : 0;
          return (
            <Pressable onPress={() => navigate(`/vendor/return-requests/${r.id}`)} className="bg-white dark:bg-[#1A1A1A] rounded-xl p-3.5 border border-gray-200 dark:border-white/5 gap-1.5">
              <View className="flex-row items-center justify-between gap-2">
                <Text className="font-bold text-sm text-gray-900 dark:text-white" numberOfLines={1}>{r.returnId}</Text>
                <Pill label={r.status} tone={RETURN_TONE[r.status] || 'yellow'} />
              </View>
              <Pressable onPress={() => navigate(`/vendor/orders/${r.orderId}`)} hitSlop={4}><Text className="text-xs text-blue-600">Order {r.orderId}</Text></Pressable>
              <Text className="text-xs text-gray-600 dark:text-gray-300">{r.customer?.name} · {r.customer?.email}</Text>
              <Text className="text-xs text-gray-500">{fmtDate(r.requestDate)} · {count} item{count !== 1 ? 's' : ''} · Refund <Text className="font-bold text-gray-800 dark:text-gray-100">{money(r.refundAmount)}</Text></Text>
              {r.reason ? <Text className="text-xs text-gray-700 dark:text-gray-300" numberOfLines={2}>Reason: {r.reason}</Text> : null}
              {r.status === 'pending' || (r.status === 'approved' && r.refundStatus === 'pending') ? (
                <View className="flex-row gap-2 justify-end mt-1">
                  {r.status === 'pending' ? (
                    <>
                      <Pressable onPress={() => setConfirm({ row: r, action: 'reject' })} className="px-3 h-8 rounded-lg bg-red-50 border border-red-200 justify-center"><Text className="text-xs font-semibold text-red-600">Reject</Text></Pressable>
                      <Pressable onPress={() => setConfirm({ row: r, action: 'approve' })} className="px-3 h-8 rounded-lg bg-green-600 justify-center"><Text className="text-xs font-semibold text-white">Approve</Text></Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => setConfirm({ row: r, action: 'process-refund' })} className="px-3 h-8 rounded-lg bg-blue-600 justify-center"><Text className="text-xs font-semibold text-white">Process Refund</Text></Pressable>
                  )}
                </View>
              ) : null}
            </Pressable>
          );
        }}
      />
      <ConfirmSheet
        open={confirm?.action === 'approve' || confirm?.action === 'process-refund'}
        title={confirm?.action === 'approve' ? 'Approve this return request?' : 'Process refund?'}
        message={confirm?.action === 'approve' ? 'Are you sure you want to approve this return request?' : 'Process refund for this return request?'}
        confirmLabel={confirm?.action === 'approve' ? 'Approve' : 'Process Refund'}
        onConfirm={() => { const c = confirm; setConfirm(null); apply(c.row, c.action === 'approve' ? 'approved' : 'completed', c.action); }}
        onCancel={() => setConfirm(null)}
      />
      <ReasonSheet
        open={confirm?.action === 'reject'}
        title="Reject this return request?"
        message="Optional rejection reason (visible in return details):"
        submitLabel="Reject"
        danger
        onSubmit={(reason) => { const c = confirm; setConfirm(null); apply(c.row, 'rejected', 'reject', { rejectionReason: reason || '' }); }}
        onCancel={() => setConfirm(null)}
      />
    </VendorShell>
  );
}

export default VendorReturnRequests;
