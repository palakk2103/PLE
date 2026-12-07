import React, { useEffect, useState } from 'react';
import api from '../../../../shared/utils/api';
import { formatPrice } from '../../../../shared/utils/helpers';
import { useAuthStore } from '../../../../shared/store/authStore';

export const PO_STATUS_TEXT = {
  pending_verification: { title: 'On hold: waiting for PLE to verify your PO', tone: 'amber' },
  on_hold: { title: 'On hold: PLE is checking your PO', tone: 'amber' },
  correction_requested: { title: 'On hold: PLE asked for a correction to your PO', tone: 'amber' },
  accepted: { title: 'PO accepted by PLE', tone: 'green' },
  rejected: { title: 'PLE rejected this PO. The order cannot be fulfilled, so please cancel it.', tone: 'red' },
};

const TONES = {
  amber: 'bg-amber-50 border-amber-200 text-amber-900',
  green: 'bg-emerald-50 border-emerald-200 text-emerald-900',
  red: 'bg-red-50 border-red-200 text-red-900',
};

/** The company PO on a buyer's order: review state, reason and balance. Renders nothing for other orders. */
const CompanyPoOrderStatus = ({ orderId, refreshKey }) => {
  const [info, setInfo] = useState(null);
  const role = useAuthStore((s) => s.user?.role);
  const isBusiness = ['b2bAdmin', 'b2bEmployee'].includes(role);

  useEffect(() => {
    let active = true;
    setInfo(null);
    if (!isBusiness || !orderId) return undefined;
    api.get(`/b2b-user/employee/order-po/${orderId}`)
      .then((res) => { if (active) setInfo(res?.data || null); })
      .catch(() => {});
    return () => { active = false; };
  }, [orderId, isBusiness, refreshKey]);

  if (!info) return null;
  const cancelled = info.orderStatus === 'cancelled';
  const status = cancelled
    ? { title: 'Order cancelled', tone: 'red' }
    : (PO_STATUS_TEXT[info.reviewStatus] || PO_STATUS_TEXT.pending_verification);

  return (
    <div data-testid="order-po-status" className={`border rounded-2xl p-4 mb-4 text-left text-sm ${TONES[status.tone]}`}>
      <p className="font-bold">{status.title}</p>
      {info.reason && !cancelled && info.reviewStatus !== 'accepted' && <p className="mt-1">PLE's reason: {info.reason}</p>}
      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
        <dt>Company PO</dt><dd className="font-semibold">{info.poNumber} ({info.plePoId})</dd>
        <dt>Order amount on PO</dt><dd className="font-semibold">{formatPrice(info.amount)}</dd>
        <dt>Reserved for this order</dt><dd className="font-semibold">{formatPrice(info.reservedAmount)}</dd>
        <dt>Used by this order</dt><dd className="font-semibold">{formatPrice(info.consumedAmount)}</dd>
        <dt>PO balance now</dt><dd className="font-semibold">{formatPrice(info.availableAmount)}</dd>
      </dl>
      {info.lines?.length > 1 && (
        <ul className="mt-2 text-xs border-t border-black/10 pt-2 space-y-0.5">
          {info.lines.map((line, n) => (
            <li key={n}>{line.name} × {line.quantity}: reserved {formatPrice(line.reservedAmount)}, used {formatPrice(line.consumedAmount)} ({line.state})</li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default CompanyPoOrderStatus;
