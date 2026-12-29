import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';
import { formatPrice } from '../../../shared/utils/helpers';

/** Checkout for confirmed / awarded RFQ orders: pay several at once, online or from the company wallet. */

const URL = '/b2b-user/admin/rfq-payments';

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const RfqPayments = () => {
  const [data, setData] = useState(null);
  const [skipped, setSkipped] = useState([]);
  const [method, setMethod] = useState('razorpay');
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () => api.get(URL).then((r) => setData(r.data)).catch(() => setData({ orders: [], walletBalance: 0 })),
    [],
  );
  useEffect(() => { load(); }, [load]);

  const orders = data?.orders || [];
  const chosen = orders.filter((o) => !skipped.includes(o._id));
  const total = Math.round(chosen.reduce((s, o) => s + o.total, 0) * 100) / 100;
  const walletShort = method === 'wallet' && total > (data?.walletBalance || 0);

  const done = (message) => { toast.success(message || 'Payment successful.'); setSkipped([]); load(); };

  const pay = async () => {
    setBusy(true);
    try {
      const res = await api.post(URL, { orderIds: chosen.map((o) => o._id), method });
      if (res.data.paid) { done(res.message); return; }
      if (!(await loadRazorpayScript())) { toast.error('Could not load the payment window. Check your connection.'); return; }
      const rzp = res.data.razorpayOrder;
      new window.Razorpay({
        key: rzp.key,
        amount: rzp.amount,
        currency: rzp.currency,
        order_id: rzp.id,
        name: 'PLE',
        description: `${chosen.length} RFQ order(s)`,
        handler: async (response) => {
          try {
            const verified = await api.post(`${URL}/verify`, response);
            done(verified.message);
          } catch {
            // The API client shows the server's reason.
          }
        },
      }).open();
    } catch {
      // The API client shows the server's reason.
    } finally {
      setBusy(false);
    }
  };

  if (!data) return <div className="p-10 text-center text-gray-500">Loading…</div>;

  return (
    <div className="p-4 md:p-6 max-w-3xl mx-auto space-y-4" data-testid="rfq-payments">
      <div>
        <h1 className="text-xl md:text-2xl font-extrabold text-gray-900">Pay for RFQ orders</h1>
        <p className="text-sm text-gray-500">An order goes to the seller only after it is paid.</p>
      </div>

      {!orders.length && (
        <div className="bg-white border border-gray-200 rounded-2xl p-8 text-center text-sm text-gray-500">
          Nothing to pay. <Link to="/b2b-dashboard/purchase-orders" className="font-bold underline text-[#7B0A0A]">View your orders</Link>
        </div>
      )}

      {orders.map((o) => (
        <label key={o._id} className="flex gap-3 bg-white border border-gray-200 rounded-2xl p-4 cursor-pointer">
          <input
            type="checkbox" aria-label={`Pay ${o.orderId}`} checked={!skipped.includes(o._id)}
            onChange={(e) => setSkipped((s) => (e.target.checked ? s.filter((id) => id !== o._id) : [...s, o._id]))}
          />
          <div className="flex-1 min-w-0">
            <div className="font-bold text-gray-900">{o.vendorItems?.[0]?.vendorName}</div>
            <div className="text-xs text-gray-600">{o.items.map((i) => `${i.name} × ${i.quantity}`).join(' · ')}</div>
            <div className="text-xs text-gray-400">
              {o.orderId} · deliver to {[o.shippingAddress?.address, o.shippingAddress?.city].filter(Boolean).join(', ')}
              {o.companyPo?.poNumber ? ` · PO ${o.companyPo.poNumber}` : ''}
            </div>
          </div>
          <div className="font-bold text-gray-900">{formatPrice(o.total)}</div>
        </label>
      ))}

      {orders.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-2xl p-4 space-y-3">
          {[['razorpay', 'Pay online (card, UPI, netbanking)'], ['wallet', `Company wallet (balance ${formatPrice(data.walletBalance)})`]].map(([key, label]) => (
            <label key={key} className="flex items-center gap-2 text-sm font-semibold text-gray-700">
              <input type="radio" name="method" checked={method === key} onChange={() => setMethod(key)} /> {label}
            </label>
          ))}
          {walletShort && <p className="text-xs font-semibold text-red-700">The wallet balance is not enough for this amount.</p>}
          <button
            onClick={pay} disabled={busy || !chosen.length || walletShort} data-testid="rfq-pay"
            className="w-full py-3 rounded-xl bg-[#7B0A0A] text-white text-sm font-bold disabled:opacity-50"
          >
            {busy ? 'Please wait…' : `Pay ${formatPrice(total)}`}
          </button>
        </div>
      )}
    </div>
  );
};

export default RfqPayments;
