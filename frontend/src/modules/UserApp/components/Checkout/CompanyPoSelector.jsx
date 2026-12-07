import React, { useEffect, useState } from 'react';
import api from '../../../../shared/utils/api';
import { formatPrice } from '../../../../shared/utils/helpers';

/**
 * Company PO selection for a business purchase (cart, chat offer, Source Now, RFQ approval).
 * The balance check here is a preview; the server checks again when the order is placed.
 * Leave `amount` out where only the server knows the final total.
 */
const CompanyPoSelector = ({ amount, productIds, value, onChange }) => {
  const [pos, setPos] = useState(null);
  const [required, setRequired] = useState(false);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let active = true;
    api.get('/b2b-user/employee/po-settings')
      .then((res) => { if (active) setRequired(!!res?.data?.poRequired); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const ids = productIds.join(',');

  useEffect(() => {
    let active = true;
    api.get('/b2b-user/employee/checkout-pos', { params: { amount, productIds: ids } })
      .then((res) => { if (active) setPos(res?.data || []); })
      .catch(() => { if (active) setPos([]); });
    return () => { active = false; };
  }, [amount, ids, reload]);

  const selected = pos?.find((p) => p.id === value);

  // A PO that stops covering the order (cart or coupon changed) must not stay selected.
  useEffect(() => {
    if (value && pos && !selected?.eligible) onChange('');
  }, [value, pos, selected, onChange]);

  if (!pos) return null;

  return (
    <div data-testid="checkout-company-po" className="border border-gray-200 rounded-2xl p-5 mb-6 space-y-3 bg-white">
      <div>
        <h3 className="font-semibold text-gray-800 text-sm">Company Purchase Order ({required ? 'required' : 'optional'})</h3>
        <p className="text-xs text-gray-500 mt-0.5">A PO authorizes the purchase. It does not pay for the order; payment is handled separately.</p>
      </div>

      {!required && (
        <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
          <input type="radio" name="companyPo" checked={!value} onChange={() => onChange('')} />
          Do not use a PO
        </label>
      )}
      {required && !pos.some((p) => p.eligible) && (
        <p className="text-xs text-red-600">Your company requires a PO and none of yours can cover this purchase. Ask your company admin.</p>
      )}

      {pos.map((p) => (
        <label key={p.id} className={`block rounded-xl border p-3 ${value === p.id ? 'border-brand-600 bg-brand-50' : 'border-gray-200'} ${p.eligible ? 'cursor-pointer' : 'opacity-70'}`}>
          <div className="flex items-start gap-2">
            <input type="radio" name="companyPo" className="mt-1" disabled={!p.eligible} checked={value === p.id} onChange={() => onChange(p.id)} />
            <div className="min-w-0 text-xs text-gray-600 space-y-0.5">
              <p className="text-sm font-semibold text-gray-800">{p.poNumber} · {p.title}</p>
              <p>{p.plePoId} · {String(p.poType).replace(/_/g, ' ')}{p.department ? ` · ${p.department}` : ''} · Signatory: {p.signatoryName || 'Not set'}</p>
              <p>Available {formatPrice(p.availableAmount)} · {p.expiryDate ? `Valid until ${new Date(p.expiryDate).toLocaleDateString('en-IN')}` : 'No expiry'}</p>
              {p.paymentTerms && <p>Terms on PO: {p.paymentTerms} (recorded only, not credit)</p>}
              {p.scopeNotes && <p>Scope: {p.scopeNotes}</p>}
              {!p.eligible && <p className="text-red-600">{p.problems.join(' ')}</p>}
            </div>
          </div>
        </label>
      ))}

      <p className="text-xs text-gray-600">
        Need a different PO?{' '}
        <a href="/b2b-dashboard/po-requests" target="_blank" rel="noreferrer" className="font-semibold underline text-brand-600">Submit a new PO</a>
        {' '}(opens in a new tab). It can be used here after your company approves it.{' '}
        <button type="button" onClick={() => setReload((n) => n + 1)} className="font-semibold underline">Refresh list</button>
      </p>

      {selected && (
        <p data-testid="checkout-po-summary" className="text-xs text-gray-700 bg-gray-50 rounded-lg p-3">
          {amount
            ? `Reserving ${formatPrice(amount)} on ${selected.poNumber}. Balance after this order: ${formatPrice(Math.max(0, selected.availableAmount - amount))}.`
            : `The order total (including GST) will be reserved on ${selected.poNumber}.`}{' '}
          The order stays on hold until PLE verifies the PO.
        </p>
      )}
    </div>
  );
};

export default CompanyPoSelector;
