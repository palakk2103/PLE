import { useEffect, useState } from 'react';
import { View } from 'react-native';
import api from '../../shared/utils/api';
import { Text } from '../../kit/Text';
import { useAuthStore } from '../../shared/store/authStore';
import { formatPrice } from '../../shared/utils/helpers';

export const PO_STATUS_TEXT = {
  pending_verification: { title: 'On hold: waiting for PLE to verify your PO', tone: 'amber' },
  on_hold: { title: 'On hold: PLE is checking your PO', tone: 'amber' },
  correction_requested: { title: 'On hold: PLE asked for a correction to your PO', tone: 'amber' },
  accepted: { title: 'PO accepted by PLE', tone: 'green' },
  rejected: { title: 'PLE rejected this PO. The order cannot be fulfilled, so please cancel it.', tone: 'red' },
};
const TONES = {
  amber: ['bg-amber-50 border-amber-200', 'text-amber-900'],
  green: ['bg-emerald-50 border-emerald-200', 'text-emerald-900'],
  red: ['bg-red-50 border-red-200', 'text-red-900'],
};

/** Checkout/CompanyPoOrderStatus: the company PO behind a business order (review state, amounts). */
export function CompanyPoOrderStatus({ orderId, refreshKey }) {
  const [info, setInfo] = useState(null);
  const role = useAuthStore((s) => s.user?.role);
  const isBusiness = ['b2bAdmin', 'b2bEmployee'].includes(role);
  useEffect(() => {
    let active = true;
    setInfo(null);
    if (!isBusiness || !orderId) return undefined;
    api.get(`/b2b-user/employee/order-po/${orderId}`, { skipErrorToast: true }).then((res) => { if (active) setInfo(res?.data || null); }).catch(() => {});
    return () => { active = false; };
  }, [orderId, isBusiness, refreshKey]);
  if (!info) return null;
  const cancelled = info.orderStatus === 'cancelled';
  const status = cancelled ? { title: 'Order cancelled', tone: 'red' } : (PO_STATUS_TEXT[info.reviewStatus] || PO_STATUS_TEXT.pending_verification);
  const [box, text] = TONES[status.tone];
  return (
    <View className={`rounded-2xl border p-4 gap-2 ${box}`}>
      <Text className={`font-bold text-sm ${text}`}>{status.title}</Text>
      {info.reason && !cancelled && info.reviewStatus !== 'accepted' ? <Text className={`text-xs ${text}`}>PLE&apos;s reason: {info.reason}</Text> : null}
      {[['Company PO', `${info.poNumber} (${info.plePoId})`], ['Order amount on PO', formatPrice(info.amount)], ['Reserved for this order', formatPrice(info.reservedAmount)],
        ['Used by this order', formatPrice(info.consumedAmount)], ['PO balance now', formatPrice(info.availableAmount)]].map(([l, v]) => (
        <View key={l} className="flex-row justify-between"><Text className={`text-xs ${text}`}>{l}</Text><Text className={`text-xs font-bold ${text}`}>{v}</Text></View>
      ))}
      {info.lines?.length > 1 ? info.lines.map((line, n) => (
        // eslint-disable-next-line react/no-array-index-key
        <Text key={n} className={`text-[11px] ${text}`}>• {line.name} × {line.quantity}: reserved {formatPrice(line.reservedAmount)}, used {formatPrice(line.consumedAmount)} ({line.state})</Text>
      )) : null}
    </View>
  );
}
