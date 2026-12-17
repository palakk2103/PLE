import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import { FileText, RefreshCw, Lock, Clock, AlertTriangle, CheckSquare, Square, CheckCircle, CreditCard } from 'lucide-react-native';
import toast from 'react-hot-toast';
import { Text } from '../../../kit/Text';
import { TextField, Select } from '../../../kit/form';
import { Spinner } from '../../../kit/Spinner';
import api from '../../utils/api';
import socketService from '../../utils/socket';
import { openRazorpayCheckout } from '../../../services/payments';

/**
 * SourceNow Transaction Box (Procurement Requirements §8, §11, §12.2): native port of
 * frontend/src/shared/components/sourceNow/TransactionBox.jsx. The same file is used by
 * the User APP (role "customer") and the Vendor APP (role "vendor"); keep both copies identical.
 * What each party may do comes from `actions` in the API response; the backend enforces it again.
 */
const BASE = { customer: '/user/product-requests', vendor: '/vendor/product-requests' };
const inr = (n) => (n == null ? '—' : `₹${Number(n).toLocaleString('en-IN')}`);
const when = (d) => (d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '—');

const STATE_TONE = {
  AWAITING_CUSTOMER_CONFIRMATION: ['bg-amber-50 border-amber-200', 'text-amber-800'],
  AWAITING_VENDOR_CONFIRMATION: ['bg-amber-50 border-amber-200', 'text-amber-800'],
  PAYMENT_PENDING: ['bg-blue-50 border-blue-200', 'text-blue-800'],
  PAYMENT_COMPLETED: ['bg-emerald-50 border-emerald-200', 'text-emerald-800'],
  COMPLETED: ['bg-emerald-50 border-emerald-200', 'text-emerald-800'],
  DISPUTED: ['bg-red-50 border-red-200', 'text-red-700'],
  CANCELLED: ['bg-gray-100 border-gray-200', 'text-gray-700'],
};

const INSTALMENT_LABEL = { FULL: 'Full payment', ADVANCE: 'Advance', BALANCE: 'Balance (before dispatch)' };
const REFUND_LABEL = { PROCESSING: 'refund processing', PROCESSED: 'refunded', WALLET: 'refunded to PLE Wallet', FAILED: 'refund failed: PLE is resolving it' };
const ATTEMPT_LABEL = { captured: 'Successful', failed: 'Failed', created: 'Started, not completed' };

/** §10.2 receipt for one verified payment, shared as text (save, print or send from the share sheet). */
const shareReceipt = (tx, s) => {
  const t = tx.lockedTerms || {};
  const lines = [
    'PLE eStore: payment receipt',
    `Receipt for: ${INSTALMENT_LABEL[s.instalment] || s.instalment}`,
    `Amount received: ${inr(s.amount)}`,
    `Payment reference: ${s.razorpayPaymentId || '—'}`,
    `Paid on: ${when(s.paidAt)}`,
    `SourceNow ticket: ${tx.ticket?.requestId}`,
    `Purchase Order: ${tx.purchaseOrder?.poNumber || '—'}`,
    `Order: ${tx.payment?.orderId || '—'}`,
    `Customer: ${tx.parties?.customer?.name || '—'}`,
    `Vendor: ${tx.parties?.vendor?.name || '—'}`,
    `Item: ${t.itemName || '—'} × ${t.quantity ?? '—'} ${t.unit || ''}`,
    `Confirmed total: ${inr(t.totalAmount)}`,
    `Paid so far: ${inr(tx.payment?.amountPaid)} · Remaining: ${inr(tx.payment?.amountDue)}`,
  ];
  if (s.refund) lines.push(`Refund: ${REFUND_LABEL[s.refund.status] || s.refund.status}`);
  lines.push('Payment verified by PLE with Razorpay. The GST tax invoice is issued with the order.');
  Share.share({ title: `Payment receipt ${s.razorpayPaymentId || ''}`, message: lines.join('\n') }).catch(() => {});
};

const CANCEL_CATEGORIES = [
  { value: 'OTHER', label: 'Other' },
  { value: 'VENDOR_UNABLE_TO_SUPPLY', label: 'Vendor unable to supply' },
  { value: 'MUTUAL_AGREEMENT', label: 'Mutual agreement' },
  { value: 'LEGAL_EXCEPTION', label: 'Legal / contractual ground' },
  { value: 'PAYMENT_NOT_MADE', label: 'Payment not made' },
];

const EMPTY_PROPOSAL = {
  kind: 'quotation', itemName: '', specifications: '', quantity: '', unit: 'units', unitPrice: '', gstRate: '18',
  deliveryCharge: '0', warranty: '', deliveryEstimate: '', deliveryTerms: '', paymentMode: 'FULL_ADVANCE',
  advancePercent: '50', otherTerms: '', remarks: '',
};

const Row = ({ label, value, strong }) => (
  <View className="flex-row justify-between gap-3 py-1.5 border-b border-gray-50 dark:border-zinc-800">
    <Text className="text-xs text-gray-500 font-semibold">{label}</Text>
    <Text className={`text-xs text-right flex-1 ${strong ? 'text-indigo-700 font-black text-sm' : 'text-gray-900 dark:text-white font-bold'}`}>{value}</Text>
  </View>
);

const Btn = ({ label, onPress, tone = 'indigo', disabled, testID }) => {
  const tones = {
    indigo: ['bg-indigo-600', 'text-white'], green: ['bg-emerald-600', 'text-white'], orange: ['bg-orange-600', 'text-white'],
    red: ['bg-red-600', 'text-white'], soft: ['bg-gray-100 dark:bg-white/10', 'text-gray-700 dark:text-gray-200'],
    softRed: ['bg-red-50 border border-red-200', 'text-red-700'], softBlue: ['bg-blue-50 border border-blue-200', 'text-blue-700'],
    softOrange: ['bg-orange-50 border border-orange-200', 'text-orange-700'],
  }[tone];
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} className={`px-3 py-2.5 rounded-xl items-center justify-center ${tones[0]} ${disabled ? 'opacity-50' : ''}`}>
      <Text className={`text-xs font-black ${tones[1]}`}>{label}</Text>
    </Pressable>
  );
};

const Label = ({ children }) => <Text className="text-[11px] font-bold text-gray-600 dark:text-gray-300 mb-1">{children}</Text>;

const Terms = ({ p }) => (
  <View>
    <Row label="Item" value={p.itemName} />
    {p.specifications ? <Row label="Specifications" value={p.specifications} /> : null}
    <Row label="Quantity" value={`${p.quantity} ${p.unit || ''}`} />
    <Row label="Unit price" value={inr(p.unitPrice)} />
    <Row label="Subtotal" value={inr(p.subtotal)} />
    <Row label={`GST (${p.gstRate}%)`} value={inr(p.taxAmount)} />
    <Row label="Delivery charge" value={inr(p.deliveryCharge)} />
    <Row label="Total payable" value={inr(p.totalAmount)} strong />
    {p.warranty ? <Row label="Warranty" value={p.warranty} /> : null}
    {p.deliveryEstimate ? <Row label="Delivery time" value={p.deliveryEstimate} /> : null}
    {p.deliveryTerms ? <Row label="Delivery terms" value={p.deliveryTerms} /> : null}
    <Row label="Payment terms" value={p.paymentTermsText} />
    {p.otherTerms ? <Row label="Other terms" value={p.otherTerms} /> : null}
    {p.validUntil ? <Row label="Valid until" value={when(p.validUntil)} /> : null}
  </View>
);

/**
 * `renderCompanyPo({ amount, value, onChange })`: optional company-PO picker supplied by the User app
 * (business buyers); kept as a prop so this file stays identical in the User and Vendor apps.
 */
export default function TransactionBox({ role, requestId, onChanged, renderCompanyPo, readOnlyTx = null }) {
  const base = `${BASE[role]}/${requestId}`;
  const [tx, setTx] = useState(readOnlyTx);
  const [loading, setLoading] = useState(!readOnlyTx);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState('');
  const [text, setText] = useState('');
  const [category, setCategory] = useState('OTHER');
  const [desiredPrice, setDesiredPrice] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [form, setForm] = useState(EMPTY_PROPOSAL);
  const [showHistory, setShowHistory] = useState(false);
  const [showPayHistory, setShowPayHistory] = useState(false);
  const [companyPoId, setCompanyPoId] = useState('');

  const load = useCallback(async () => {
    if (readOnlyTx) return;
    try {
      const res = await api.get(`${base}/transaction`, { skipErrorToast: true });
      setTx(res?.data || null);
    } catch (err) {
      toast.error(err?.message || 'Could not load the Transaction Box.');
    } finally {
      setLoading(false);
    }
  }, [base, readOnlyTx]);

  useEffect(() => { load(); }, [load]);

  // The other party's proposal, confirmation or change request shows up without a refresh.
  useEffect(() => {
    const socket = socketService.getSocket();
    if (!socket) return undefined;
    const onUpdate = (e) => { if (e?.requestId === requestId) load(); };
    socket.on('sourcenow_transaction_updated', onUpdate);
    return () => socket.off('sourcenow_transaction_updated', onUpdate);
  }, [requestId, load]);

  useEffect(() => {
    if (role !== 'customer' || !tx?.actions?.confirm || addresses.length) return;
    api.get('/user/addresses', { skipErrorToast: true }).then((res) => {
      const list = Array.isArray(res?.data) ? res.data : [];
      setAddresses(list);
      const def = list.find((a) => a.isDefault) || list[0];
      if (def) setAddressId(String(def._id));
    }).catch(() => {});
  }, [role, tx?.actions?.confirm, addresses.length]);

  const run = async (fn, success) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.data?.state) setTx(res.data); else await load();
      toast.success(res?.message || success);
      setPanel(''); setText(''); setAgreed(false);
      onChanged?.();
    } catch (err) {
      toast.error(err?.message || 'Action failed.');
      await load();
    } finally {
      setBusy(false);
    }
  };

  // Pay the next instalment: the server decides the amount from the locked terms.
  const pay = async () => {
    setBusy(true);
    let started;
    try {
      const res = await api.post(`${base}/transaction/pay`, companyPoId ? { companyPoId } : {});
      started = res?.data;
      if (!started?.razorpayOrder?.id) throw new Error('Could not start payment.');
    } catch (err) {
      toast.error(err?.message || 'Could not start payment.');
      setBusy(false);
      return;
    }
    let resp;
    try {
      const r = started.razorpayOrder;
      resp = await openRazorpayCheckout({
        key: r.key, amount: r.amount, currency: r.currency || 'INR', order_id: r.id,
        name: 'PLE Marketplace',
        description: `SourceNow ${tx.ticket.requestId} · ${INSTALMENT_LABEL[started.instalment]} · Order ${started.orderNumber}`,
        prefill: { name: tx.deliveryAddress?.name, contact: tx.deliveryAddress?.phone },
      });
    } catch (err) {
      if (err?.cancelled) toast('Payment not completed. You can pay from here anytime.');
      else toast.error(err?.message || 'Payment failed');
      setBusy(false);
      load();
      return;
    }
    const t = toast.loading('Verifying payment...');
    try {
      const v = await api.post(`${base}/transaction/pay/verify`, {
        razorpay_payment_id: resp.razorpay_payment_id,
        razorpay_order_id: resp.razorpay_order_id,
        razorpay_signature: resp.razorpay_signature,
      });
      if (v?.data?.state) setTx(v.data);
      toast.success(v?.message || 'Payment received.', { id: t });
      onChanged?.();
    } catch (err) {
      toast.error(err?.message || 'Payment verification failed. If money was deducted it will be confirmed automatically.', { id: t });
      load();
    } finally {
      setBusy(false);
    }
  };

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }));

  const openProposalForm = () => {
    const p = tx.currentProposal || tx.proposals?.[0];
    setForm(p ? {
      ...EMPTY_PROPOSAL, kind: p.kind, itemName: p.itemName || '', specifications: p.specifications || '', quantity: String(p.quantity || ''),
      unit: p.unit || 'units', unitPrice: String(p.unitPrice || ''), gstRate: String(p.gstRate ?? 18), deliveryCharge: String(p.deliveryCharge ?? 0),
      warranty: p.warranty || '', deliveryEstimate: p.deliveryEstimate || '', deliveryTerms: p.deliveryTerms || '',
      paymentMode: p.paymentTerms?.mode || 'FULL_ADVANCE', advancePercent: String(p.paymentTerms?.advancePercent || 50), otherTerms: p.otherTerms || '',
    } : { ...EMPTY_PROPOSAL, itemName: tx.ticket.productName || '', quantity: String(tx.ticket.quantity || '') });
    setPanel('proposal');
  };

  const previewTotal = (() => {
    const sub = (Number(form.unitPrice) || 0) * (Number(form.quantity) || 0);
    return Math.round((sub + sub * (Number(form.gstRate) || 0) / 100 + (Number(form.deliveryCharge) || 0)) * 100) / 100;
  })();

  const submitProposal = () => {
    if (!form.itemName.trim() || !(Number(form.quantity) > 0) || !(Number(form.unitPrice) > 0)) {
      toast.error('Item, quantity and unit price are required.');
      return;
    }
    run(() => api.post(`${base}/proposals`, {
      kind: form.kind, itemName: form.itemName, specifications: form.specifications, quantity: Number(form.quantity), unit: form.unit,
      unitPrice: Number(form.unitPrice), gstRate: Number(form.gstRate), deliveryCharge: Number(form.deliveryCharge) || 0,
      warranty: form.warranty, deliveryEstimate: form.deliveryEstimate, deliveryTerms: form.deliveryTerms,
      paymentTerms: { mode: form.paymentMode, advancePercent: form.paymentMode === 'PARTIAL_ADVANCE' ? Number(form.advancePercent) : undefined },
      otherTerms: form.otherTerms, remarks: form.remarks,
    }), form.kind === 'final' ? 'Final proposal sent to the customer.' : 'Quotation sent.');
  };

  if (loading) return <View className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border border-gray-100 items-center"><Spinner size={18} /></View>;
  if (!tx) return null;

  const a = tx.actions || {};
  const p = tx.currentProposal;
  const shown = tx.binding ? tx.lockedTerms : p;
  const tone = STATE_TONE[tx.state] || ['bg-indigo-50 border-indigo-200', 'text-indigo-700'];
  const otherParty = role === 'customer' ? 'vendor' : 'customer';

  return (
    <View testID="transaction-box" className="bg-white dark:bg-zinc-900 rounded-3xl p-5 border-2 border-indigo-200 gap-4">
      <View className="flex-row items-start justify-between gap-2 border-b border-gray-100 dark:border-zinc-800 pb-3">
        <View className="flex-1">
          <View className="flex-row items-center gap-2"><FileText size={16} color="#4F46E5" /><Text className="font-black text-gray-900 dark:text-white text-base">Transaction Box</Text></View>
          <Text className="text-[11px] text-gray-500 font-semibold mt-0.5">Ticket {tx.ticket.requestId} · {tx.parties.customer.name}{tx.parties.vendor ? ` ↔ ${tx.parties.vendor.name}` : ''}</Text>
        </View>
        <View className="items-end gap-1.5">
          <View className={`px-2.5 py-1 rounded-full border ${tone[0]}`}><Text testID="tx-state" className={`text-[10px] font-black ${tone[1]}`}>{tx.stateLabel}</Text></View>
          <Pressable onPress={() => { setLoading(true); load(); }} hitSlop={8}><RefreshCw size={15} color="#6B7280" /></Pressable>
        </View>
      </View>

      {tx.binding ? (
        <View className="flex-row gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200">
          <Lock size={14} color="#065F46" />
          <Text className="flex-1 text-xs text-emerald-900 font-semibold">Confirmed by both parties on {when(tx.confirmation.confirmedAt)}. These terms are locked and binding. Cancellation needs the other party's agreement or PLE approval.</Text>
        </View>
      ) : null}
      {tx.state === 'AWAITING_VENDOR_CONFIRMATION' ? (
        <View className="flex-row gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200">
          <Clock size={14} color="#92400E" />
          <Text className="flex-1 text-xs text-amber-900 font-semibold">{role === 'vendor' ? `The customer confirmed v${tx.confirmation.proposalVersion}. Confirm to make it binding and issue the Purchase Order.` : `You confirmed v${tx.confirmation.proposalVersion}. Waiting for the vendor's confirmation.`}</Text>
        </View>
      ) : null}
      {tx.changeRequest ? (
        <View testID="tx-change-request" className="rounded-2xl bg-amber-50 border border-amber-200 p-3 gap-1">
          <Text className="text-xs font-black text-amber-900">{role === 'vendor' ? 'The customer asked for changes. Send a revised proposal.' : "You asked for changes. Waiting for the vendor's revised proposal."}</Text>
          <Text className="text-xs font-semibold text-amber-900">{tx.changeRequest.message}</Text>
          {tx.changeRequest.desiredPrice ? <Text className="text-xs text-amber-900">Price asked for: {inr(tx.changeRequest.desiredPrice)} per unit</Text> : null}
          {tx.changeRequest.desiredDelivery ? <Text className="text-xs text-amber-900">Delivery asked for: {tx.changeRequest.desiredDelivery}</Text> : null}
        </View>
      ) : null}
      {!p && tx.previousProposal ? (
        <View testID="tx-previous-proposal" className="rounded-2xl border border-gray-100 dark:border-zinc-800 p-3">
          <Text className="text-[11px] font-black text-gray-500 uppercase mb-1">{`Previous ${tx.previousProposal.kind === 'final' ? 'final proposal' : 'quotation'} v${tx.previousProposal.version} (changes requested)`}</Text>
          <Terms p={tx.previousProposal} />
        </View>
      ) : null}
      {!p && !tx.changeRequest && !tx.binding && !['CANCELLED', 'EXPIRED', 'REJECTED'].includes(tx.state) ? (
        <Text className="text-sm text-gray-500">{role === 'vendor' ? 'No proposal yet. Send a quotation, or a final proposal the customer can confirm.' : "Waiting for the vendor's quotation."}</Text>
      ) : null}

      {shown ? (
        <View className="rounded-2xl border border-gray-100 dark:border-zinc-800 p-3">
          <View className="flex-row justify-between mb-1">
            <Text className="text-[11px] font-black text-gray-700 dark:text-gray-200 uppercase">{tx.binding ? `Locked terms (v${shown.proposalVersion})` : `${p.kind === 'final' ? 'Final proposal' : 'Quotation'} v${p.version}`}</Text>
            {!tx.binding && p.kind !== 'final' ? <Text className="text-[10px] font-bold text-gray-500">Quotation only: not a purchase</Text> : null}
          </View>
          <Terms p={shown} />
        </View>
      ) : null}

      {tx.purchaseOrder ? (
        <View className="rounded-2xl bg-indigo-50 border border-indigo-100 p-3">
          <Row label="Purchase Order" value={tx.purchaseOrder.poNumber} />
          <Row label="PO status" value={tx.purchaseOrder.status} />
          <Row label="Payment" value={`${tx.purchaseOrder.paymentStatus}${tx.payment.amountDue != null ? ` · ${inr(tx.payment.amountDue)}` : ''}`} />
          {tx.payment?.orderId ? <Row label="Order" value={tx.payment.orderId} /> : null}
        </View>
      ) : null}

      {tx.payment?.schedule?.length ? (
        <View testID="tx-payment" className="rounded-2xl border border-gray-100 dark:border-zinc-800 p-3 gap-2">
          <View className="flex-row justify-between">
            <Text className="text-[11px] font-black text-gray-700 dark:text-gray-200 uppercase">Payment</Text>
            <Text className="text-[11px] font-bold text-gray-600">Paid {inr(tx.payment.amountPaid)} of {inr(tx.payment.total)}</Text>
          </View>
          {tx.payment.schedule.map((s) => (
            <View key={s.instalment} className="gap-0.5">
              <View className="flex-row justify-between gap-2">
                <Text className="text-xs text-gray-600 font-semibold">{INSTALMENT_LABEL[s.instalment]}</Text>
                <Text className={`text-xs font-bold text-right flex-1 ${s.status === 'paid' ? 'text-emerald-700' : 'text-gray-900 dark:text-white'}`}>
                  {inr(s.amount)} · {s.status === 'paid' ? `paid ${when(s.paidAt)}` : 'due'}{s.refund ? ` · ${REFUND_LABEL[s.refund.status] || s.refund.status}` : ''}
                </Text>
              </View>
              {s.status === 'paid' ? (
                <View testID="tx-payment-ref" className="flex-row justify-between gap-2">
                  <Text className="text-[11px] text-gray-500 flex-1" numberOfLines={1}>Ref {s.razorpayPaymentId || '—'}</Text>
                  <Pressable testID="tx-receipt" onPress={() => shareReceipt(tx, s)} hitSlop={8}><Text className="text-[11px] font-black text-indigo-700">Receipt</Text></Pressable>
                </View>
              ) : null}
            </View>
          ))}
          {tx.payment.refunds?.length ? (
            <View testID="tx-refunds" className="rounded-xl bg-amber-50 border border-amber-100 p-2 gap-1">
              <Text className="text-[11px] font-black text-amber-900">Refunds</Text>
              {tx.payment.refunds.map((r, i) => (
                <Text key={i} className="text-[11px] font-semibold text-amber-900">{INSTALMENT_LABEL[r.instalment] || r.instalment}: {inr(r.amount)} · {REFUND_LABEL[r.status] || r.status}{r.at ? ` · ${when(r.at)}` : ''}{r.refundId ? ` · Ref ${r.refundId}` : ''}</Text>
              ))}
            </View>
          ) : null}
          {tx.payment.history?.length ? (
            <View>
              <Pressable testID="tx-pay-history-toggle" onPress={() => setShowPayHistory((v) => !v)}><Text className="text-xs font-black text-indigo-700">{showPayHistory ? 'Hide payment history' : `Payment history (${tx.payment.history.length})`}</Text></Pressable>
              {showPayHistory ? (
                <View className="mt-1 gap-1.5">
                  {tx.payment.history.map((h) => (
                    <View key={h.id} className="border-l-2 border-gray-200 pl-2">
                      <Text className="text-[11px] text-gray-700"><Text className={`text-[11px] font-black ${h.status === 'captured' ? 'text-emerald-700' : h.status === 'failed' ? 'text-red-700' : 'text-gray-600'}`}>{ATTEMPT_LABEL[h.status] || h.status}</Text> · {INSTALMENT_LABEL[h.instalment] || h.instalment} {inr(h.amount)}{h.method ? ` · ${h.method}` : ''}</Text>
                      <Text className="text-[11px] text-gray-500">{when(h.at)}{h.razorpayPaymentId ? ` · Ref ${h.razorpayPaymentId}` : ''}</Text>
                      {h.failureReason ? <Text className="text-[11px] text-red-600">{h.failureReason}</Text> : null}
                      {h.refund ? <Text className="text-[11px] text-amber-700">{REFUND_LABEL[h.refund.status] || h.refund.status}{h.refund.refundId ? ` · Ref ${h.refund.refundId}` : ''}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
          {role === 'customer' && tx.payment.companyPo?.poNumber ? (
            <Text className="text-xs text-gray-600 font-semibold">Company PO: {tx.payment.companyPo.poNumber}</Text>
          ) : null}
          {role === 'customer' && a.pay && tx.payment.companyPo?.canChoose && renderCompanyPo
            ? renderCompanyPo({ amount: tx.payment.total, value: companyPoId, onChange: setCompanyPoId })
            : null}
          {a.pay && tx.payment.nextDue ? (
            <Pressable testID="tx-pay" onPress={pay} disabled={busy} className={`mt-1 py-3 bg-indigo-600 rounded-xl flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
              {busy ? <Spinner size={14} /> : <CreditCard size={15} color="#FFFFFF" />}
              <Text className="text-white font-black text-sm">{`Pay ${INSTALMENT_LABEL[tx.payment.nextDue.instalment].toLowerCase()} ${inr(tx.payment.nextDue.amount)}`}</Text>
            </Pressable>
          ) : null}
          {role === 'customer' && tx.payment.nextDue && !a.pay && !readOnlyTx && ['PAYMENT_PENDING', 'FULFILMENT_IN_PROGRESS'].includes(tx.state) ? (
            <Text className="text-[11px] text-orange-700 font-semibold">Payment is paused while the cancellation request is decided.</Text>
          ) : null}
          {role === 'vendor' && tx.payment.nextDue?.instalment === 'BALANCE' ? <Text className="text-[11px] text-gray-600 font-semibold">Advance received: you can prepare the order. The balance is due before dispatch.</Text> : null}
          {role === 'customer' ? <View className="flex-row items-center gap-1"><Lock size={11} color="#6B7280" /><Text className="text-[10px] text-gray-500">Secured by Razorpay. The amount comes from the confirmed terms.</Text></View> : null}
        </View>
      ) : null}
      {tx.obligations?.customer ? (
        <View className="gap-1">
          <Text className="text-[11px] text-gray-600"><Text className="text-[11px] font-bold text-gray-800">Customer obligation: </Text>{tx.obligations.customer}</Text>
          <Text className="text-[11px] text-gray-600"><Text className="text-[11px] font-bold text-gray-800">Vendor obligation: </Text>{tx.obligations.vendor}</Text>
        </View>
      ) : null}
      {tx.deliveryAddress ? (
        <Text className="text-[11px] text-gray-600"><Text className="text-[11px] font-bold text-gray-800">Delivery address: </Text>{[tx.deliveryAddress.name, tx.deliveryAddress.address, tx.deliveryAddress.city, tx.deliveryAddress.state, tx.deliveryAddress.zipCode].filter(Boolean).join(', ')}</Text>
      ) : null}

      {tx.cancellation ? (
        <View className="p-3 rounded-2xl bg-orange-50 border border-orange-200">
          <Text className="text-xs text-orange-900 font-semibold">Cancellation {tx.cancellation.status.toLowerCase()} · requested by {tx.cancellation.requestedByRole} ({tx.cancellation.category}): {tx.cancellation.reason}{tx.cancellation.decisionNote ? ` · PLE: ${tx.cancellation.decisionNote}` : ''}</Text>
        </View>
      ) : null}
      {tx.dispute ? (
        <View className="flex-row gap-2 p-3 rounded-2xl bg-red-50 border border-red-200">
          <AlertTriangle size={14} color="#B91C1C" />
          <Text className="flex-1 text-xs text-red-800 font-semibold">Dispute {tx.dispute.status.toLowerCase()} · raised by {tx.dispute.raisedByRole}: {tx.dispute.reason}{tx.dispute.resolutionNote ? ` · PLE: ${tx.dispute.resolutionNote}` : ''}</Text>
        </View>
      ) : null}

      {a.confirm ? (
        <View className="rounded-2xl border-2 border-amber-200 bg-amber-50/50 p-3 gap-2.5">
          <Text className="text-[11px] font-black text-amber-900 uppercase">Before you confirm (terms v{tx.disclosure.version})</Text>
          <Text className="text-xs text-gray-800">{tx.disclosure.text}</Text>
          <Text className="text-xs text-gray-800"><Text className="text-xs font-bold">Cancellation: </Text>{tx.disclosure.cancellationPolicy}</Text>
          {tx.disclosure.legalReviewNote ? <Text className="text-[10px] text-gray-500 italic">{tx.disclosure.legalReviewNote}</Text> : null}
          {role === 'customer' ? (
            <View>
              <Label>Deliver to</Label>
              <Select
                value={addressId}
                onChange={setAddressId}
                title="Delivery address"
                placeholder={addresses.length ? 'Choose an address' : 'No saved address: add one in your profile first'}
                options={addresses.map((ad) => ({ value: String(ad._id), label: [ad.name || ad.fullName, ad.address, ad.city, ad.zipCode].filter(Boolean).join(', ') }))}
              />
            </View>
          ) : null}
          <Pressable testID="tx-agree" onPress={() => setAgreed((v) => !v)} className="flex-row gap-2 items-start">
            {agreed ? <CheckSquare size={18} color="#059669" /> : <Square size={18} color="#6B7280" />}
            <Text className="flex-1 text-xs font-semibold text-gray-800">I have read the final amount, taxes, delivery charges, payment terms and the cancellation conditions, and I agree to them.</Text>
          </Pressable>
          <Pressable
            testID="tx-confirm"
            disabled={!agreed || busy || (role === 'customer' && !addressId)}
            onPress={() => run(() => api.post(`${base}/transaction/confirm`, {
              proposalVersion: role === 'customer' ? p.version : tx.confirmation.proposalVersion,
              disclosureVersion: tx.disclosure.version,
              ...(role === 'customer' ? { addressId } : {}),
            }), 'Confirmed.')}
            className={`py-3 bg-emerald-600 rounded-xl flex-row items-center justify-center gap-2 ${(!agreed || busy || (role === 'customer' && !addressId)) ? 'opacity-50' : ''}`}
          >
            {busy ? <Spinner size={14} /> : <CheckCircle size={15} color="#FFFFFF" />}
            <Text className="text-white font-black text-sm">{role === 'customer' ? `Confirm final proposal v${p.version}` : 'Confirm & issue Purchase Order'}</Text>
          </Pressable>
        </View>
      ) : null}

      <View className="flex-row flex-wrap gap-2">
        {a.submitProposal ? <Btn testID="tx-open-proposal" label={p || tx.previousProposal ? 'Revise proposal' : 'Send quotation / final proposal'} onPress={openProposalForm} /> : null}
        {a.requestChanges ? <Btn label="Request changes" tone="softBlue" onPress={() => setPanel('changes')} /> : null}
        {a.withdraw ? <Btn label="Withdraw request" tone="soft" onPress={() => setPanel('cancel')} /> : null}
        {a.requestCancellation ? <Btn label="Request cancellation" tone="softOrange" onPress={() => setPanel('cancel')} /> : null}
        {a.respondToCancellation ? (
          <>
            <Btn label="Agree to cancel" tone="orange" disabled={busy} onPress={() => run(() => api.post(`${base}/transaction/cancellation-response`, { agree: true }), 'Cancellation agreed.')} />
            <Btn label="Decline" tone="soft" disabled={busy} onPress={() => run(() => api.post(`${base}/transaction/cancellation-response`, { agree: false }), 'Cancellation declined.')} />
          </>
        ) : null}
        {a.raiseDispute ? <Btn label="Raise dispute" tone="softRed" onPress={() => setPanel('dispute')} /> : null}
      </View>

      {panel === 'changes' ? (
        <View className="rounded-2xl border border-blue-200 p-3 gap-2">
          <Label>What should the vendor change?</Label>
          <TextField value={text} onChangeText={setText} multiline placeholder="Describe the change" />
          <Label>Price you are looking for (optional, per unit)</Label>
          <TextField value={desiredPrice} onChangeText={setDesiredPrice} keyboardType="decimal-pad" placeholder="₹ per unit" />
          <View className="flex-row gap-2">
            <Btn label="Send" tone="indigo" disabled={busy || !text.trim()} onPress={() => run(() => api.post(`${BASE.customer}/${requestId}/request-changes`, { message: text, desiredPrice: desiredPrice ? Number(desiredPrice) : undefined }), 'Change request sent.')} />
            <Btn label="Close" tone="soft" onPress={() => setPanel('')} />
          </View>
        </View>
      ) : null}
      {panel === 'cancel' || panel === 'dispute' ? (
        <View className="rounded-2xl border border-orange-200 p-3 gap-2">
          {panel === 'cancel' && tx.binding ? (<View><Label>Reason category</Label><Select value={category} onChange={setCategory} options={CANCEL_CATEGORIES} title="Reason category" /></View>) : null}
          <Text className="text-[11px] text-gray-600 font-semibold">
            {panel === 'dispute' ? 'PLE Admin will review the dispute. The transaction is paused until then.'
              : tx.binding ? `The transaction stays binding until the ${otherParty} agrees or PLE approves.` : 'Before confirmation you can withdraw at any time.'}
          </Text>
          <Label>Reason</Label>
          <TextField value={text} onChangeText={setText} multiline placeholder="Reason" />
          <View className="flex-row gap-2">
            <Btn label="Submit" tone="orange" disabled={busy || !text.trim()} onPress={() => run(() => api.post(`${base}/transaction/${panel === 'dispute' ? 'dispute' : 'cancel'}`, { reason: text, category }), 'Submitted.')} />
            <Btn label="Close" tone="soft" onPress={() => setPanel('')} />
          </View>
        </View>
      ) : null}
      {panel === 'proposal' ? (
        <View className="rounded-2xl border border-indigo-200 p-3 gap-2.5">
          <View className="flex-row gap-2">
            {['quotation', 'final'].map((k) => (
              <Pressable key={k} onPress={() => set('kind')(k)} className={`flex-1 py-2.5 rounded-xl border items-center ${form.kind === k ? 'bg-indigo-600 border-indigo-600' : 'border-gray-200'}`}>
                <Text className={`text-[11px] font-black text-center ${form.kind === k ? 'text-white' : 'text-gray-700'}`}>{k === 'final' ? 'Final proposal\n(customer can confirm)' : 'Quotation\n(for negotiation)'}</Text>
              </Pressable>
            ))}
          </View>
          <View><Label>Item / service *</Label><TextField value={form.itemName} onChangeText={set('itemName')} /></View>
          <View><Label>Specifications</Label><TextField value={form.specifications} onChangeText={set('specifications')} multiline /></View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Label>Quantity *</Label><TextField value={form.quantity} onChangeText={set('quantity')} keyboardType="number-pad" /></View>
            <View className="flex-1"><Label>Unit</Label><TextField value={form.unit} onChangeText={set('unit')} /></View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Label>Unit price (₹, before GST) *</Label><TextField value={form.unitPrice} onChangeText={set('unitPrice')} keyboardType="decimal-pad" /></View>
            <View className="flex-1"><Label>GST %</Label><Select value={form.gstRate} onChange={set('gstRate')} options={['0', '5', '12', '18', '28'].map((g) => ({ value: g, label: `${g}%` }))} title="GST rate" /></View>
          </View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Label>Delivery charge (₹)</Label><TextField value={form.deliveryCharge} onChangeText={set('deliveryCharge')} keyboardType="decimal-pad" /></View>
            <View className="flex-1"><Label>Delivery time</Label><TextField value={form.deliveryEstimate} onChangeText={set('deliveryEstimate')} placeholder="e.g. 7-10 days" /></View>
          </View>
          <View><Label>Warranty</Label><TextField value={form.warranty} onChangeText={set('warranty')} /></View>
          <View><Label>Delivery terms</Label><TextField value={form.deliveryTerms} onChangeText={set('deliveryTerms')} /></View>
          <View className="flex-row gap-2">
            <View className="flex-1"><Label>Payment terms</Label><Select value={form.paymentMode} onChange={set('paymentMode')} options={[{ value: 'FULL_ADVANCE', label: '100% advance' }, { value: 'PARTIAL_ADVANCE', label: 'Partial advance' }]} title="Payment terms" /></View>
            {form.paymentMode === 'PARTIAL_ADVANCE' ? <View className="flex-1"><Label>Advance %</Label><TextField value={form.advancePercent} onChangeText={set('advancePercent')} keyboardType="number-pad" /></View> : null}
          </View>
          <View><Label>Other terms</Label><TextField value={form.otherTerms} onChangeText={set('otherTerms')} multiline /></View>
          <View><Label>Remarks</Label><TextField value={form.remarks} onChangeText={set('remarks')} /></View>
          <Text className="text-sm font-black text-indigo-700">Estimated total: {inr(previewTotal)} <Text className="text-[10px] text-gray-500 font-semibold">(the server recalculates it)</Text></Text>
          {form.kind === 'final' ? <Text className="text-[11px] text-amber-800 font-semibold">A final proposal becomes binding only after the customer confirms it and you confirm it.</Text> : null}
          <View className="flex-row gap-2">
            <Btn label={busy ? 'Sending…' : form.kind === 'final' ? 'Send final proposal' : 'Send quotation'} disabled={busy} onPress={submitProposal} />
            <Btn label="Close" tone="soft" onPress={() => setPanel('')} />
          </View>
        </View>
      ) : null}

      {tx.proposals?.length || tx.stateHistory?.length || (role === 'vendor' && tx.allocationHistory?.length) ? (
        <View>
          <Pressable onPress={() => setShowHistory((s) => !s)}><Text className="text-xs font-black text-indigo-700">{showHistory ? 'Hide history' : `Show history (${tx.proposals.length} proposal${tx.proposals.length === 1 ? '' : 's'})`}</Text></Pressable>
          {showHistory ? (
            <View className="mt-2 gap-1">
              {tx.proposals.map((h) => (
                <View key={h.version} className="flex-row justify-between border-b border-gray-50 py-1">
                  <Text className="text-[11px] font-bold text-gray-800">v{h.version} · {h.kind === 'final' ? 'Final' : 'Quotation'} · {inr(h.totalAmount)}</Text>
                  <Text className="text-[11px] text-gray-500">{h.status}</Text>
                </View>
              ))}
              {tx.stateHistory.map((h, i) => (
                <Text key={i} className="text-[11px] text-gray-600"><Text className="text-[11px] font-bold">{h.label}</Text> · {when(h.at)}{h.byRole ? ` · ${h.byRole}` : ''}{h.note ? ` · ${h.note}` : ''}</Text>
              ))}
              {role === 'vendor' && tx.allocationHistory?.length ? (
                <View testID="tx-allocation-history" className="pt-2 gap-1">
                  <Text className="text-[11px] font-black text-gray-700 uppercase">Allocation</Text>
                  {tx.allocationHistory.map((h, i) => (
                    <Text key={i} className="text-[11px] text-gray-600"><Text className="text-[11px] font-bold">{h.label}</Text> · {when(h.at)}{h.vendorNames?.length ? ` · ${h.vendorNames.join(', ')}` : ''}</Text>
                  ))}
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
