import { useCallback, useEffect, useState } from "react";
import { FiRefreshCw, FiFileText, FiCheckCircle, FiAlertTriangle, FiClock, FiLock, FiCreditCard } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../../utils/api";
import socketService from "../../utils/socket";
import CompanyPoSelector from "../../../modules/UserApp/components/Checkout/CompanyPoSelector";

/**
 * SourceNow Transaction Box (Procurement Requirements §8, §11, §12.2).
 * One component for the customer, vendor and admin web screens. What each party may do comes from
 * `actions` in the API response; the backend enforces the same rules again.
 */
const BASE = { customer: "/user/product-requests", vendor: "/vendor/product-requests", admin: "/admin/product-requests" };
const inr = (n) => (n == null ? "—" : `₹${Number(n).toLocaleString("en-IN")}`);
const when = (d) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "—");

const STATE_TONE = {
  AWAITING_CUSTOMER_CONFIRMATION: "bg-amber-50 text-amber-800 border-amber-200",
  AWAITING_VENDOR_CONFIRMATION: "bg-amber-50 text-amber-800 border-amber-200",
  PAYMENT_PENDING: "bg-blue-50 text-blue-800 border-blue-200",
  PAYMENT_COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  COMPLETED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  DISPUTED: "bg-red-50 text-red-700 border-red-200",
  CANCELLED: "bg-gray-100 text-gray-700 border-gray-200",
  EXPIRED: "bg-gray-100 text-gray-700 border-gray-200",
  REJECTED: "bg-gray-100 text-gray-700 border-gray-200",
};

const EMPTY_PROPOSAL = {
  kind: "quotation", itemName: "", specifications: "", quantity: "", unit: "units", unitPrice: "", gstRate: "18",
  deliveryCharge: "0", warranty: "", deliveryEstimate: "", deliveryTerms: "", paymentMode: "FULL_ADVANCE",
  advancePercent: "50", paymentNote: "", otherTerms: "", validUntil: "", remarks: "",
};

const loadRazorpayScript = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

const INSTALMENT_LABEL = { FULL: "Full payment", ADVANCE: "Advance", BALANCE: "Balance (before dispatch)" };
const REFUND_LABEL = { PROCESSING: "refund processing", PROCESSED: "refunded", WALLET: "refunded to PLE Wallet", FAILED: "refund failed: PLE is resolving it" };
const ATTEMPT_LABEL = { captured: "Successful", failed: "Failed", created: "Started, not completed" };

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** §10.2 receipt for one verified payment, opened as a printable page (Save as PDF from the print dialog). */
const openReceipt = (tx, s) => {
  const t = tx.lockedTerms || {};
  const rows = [
    ["Receipt for", INSTALMENT_LABEL[s.instalment] || s.instalment],
    ["Amount received", inr(s.amount)],
    ["Payment reference", s.razorpayPaymentId || "—"],
    ["Paid on", when(s.paidAt)],
    ["SourceNow ticket", tx.ticket?.requestId],
    ["Purchase Order", tx.purchaseOrder?.poNumber || "—"],
    ["Order", tx.payment?.orderId || "—"],
    ["Customer", tx.parties?.customer?.name],
    ["Vendor", tx.parties?.vendor?.name || "—"],
    ["Item", `${t.itemName || "—"} × ${t.quantity ?? "—"} ${t.unit || ""}`],
    ["Confirmed total (incl. GST and delivery)", inr(t.totalAmount)],
    ["Paid so far", inr(tx.payment?.amountPaid)],
    ["Remaining", inr(tx.payment?.amountDue)],
  ];
  if (s.refund) rows.push(["Refund", `${REFUND_LABEL[s.refund.status] || s.refund.status}${s.refund.amount ? ` · ${inr(s.refund.amount)}` : ""}`]);
  const w = window.open("", "_blank", "width=720,height=900");
  if (!w) { toast.error("Allow pop-ups to view the receipt."); return; }
  w.document.write(`<!doctype html><html><head><title>Payment receipt ${esc(s.razorpayPaymentId || "")}</title><style>
    body{font-family:Arial,Helvetica,sans-serif;color:#111;margin:32px}h1{font-size:20px;margin:0}p.sub{color:#555;font-size:12px;margin:4px 0 20px}
    table{width:100%;border-collapse:collapse;font-size:13px}td{padding:8px;border-bottom:1px solid #eee;vertical-align:top}td:first-child{color:#555;width:45%}
    .note{margin-top:20px;font-size:11px;color:#666}@media print{button{display:none}}</style></head><body>
    <h1>PLE eStore: payment receipt</h1><p class="sub">Generated ${esc(when(new Date()))}. Payment verified by PLE with Razorpay.</p>
    <table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td><b>${esc(v)}</b></td></tr>`).join("")}</table>
    <p class="note">This receipt confirms a payment made through PLE eStore for the SourceNow transaction above. The GST tax invoice is issued with the order.</p>
    <button onclick="window.print()" style="margin-top:20px;padding:8px 16px">Print / Save as PDF</button></body></html>`);
  w.document.close();
};

const Row = ({ label, children }) => (
  <div className="flex justify-between gap-3 py-1.5 border-b border-gray-50 last:border-0 text-sm">
    <span className="text-gray-500 font-semibold">{label}</span>
    <span className="text-gray-900 font-bold text-right">{children}</span>
  </div>
);

const Field = ({ label, children }) => (
  <label className="block text-xs font-bold text-gray-600 space-y-1">
    <span>{label}</span>
    {children}
  </label>
);
const inputCls = "w-full border border-gray-200 rounded-xl px-3 py-2 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-indigo-200";

const ProposalTerms = ({ p }) => (
  <div data-testid="tx-proposal-terms">
    <Row label="Item">{p.itemName}</Row>
    {p.specifications && <Row label="Specifications">{p.specifications}</Row>}
    <Row label="Quantity">{p.quantity} {p.unit}</Row>
    <Row label="Unit price">{inr(p.unitPrice)}</Row>
    <Row label="Subtotal">{inr(p.subtotal)}</Row>
    <Row label={`GST (${p.gstRate}%)`}>{inr(p.taxAmount)}</Row>
    <Row label="Delivery charge">{inr(p.deliveryCharge)}</Row>
    <Row label="Total payable"><span className="text-indigo-700 text-base" data-testid="tx-total">{inr(p.totalAmount)}</span></Row>
    {p.warranty && <Row label="Warranty">{p.warranty}</Row>}
    {p.deliveryEstimate && <Row label="Delivery time">{p.deliveryEstimate}</Row>}
    {p.deliveryTerms && <Row label="Delivery terms">{p.deliveryTerms}</Row>}
    <Row label="Payment terms">{p.paymentTermsText}</Row>
    {p.otherTerms && <Row label="Other terms">{p.otherTerms}</Row>}
    {p.validUntil && <Row label="Valid until">{when(p.validUntil)}</Row>}
    {p.remarks && <Row label="Remarks">{p.remarks}</Row>}
  </div>
);

const TransactionBox = ({ role, requestId, onChanged, readOnlyTx = null }) => {
  const base = `${BASE[role]}/${requestId}`;
  const [tx, setTx] = useState(readOnlyTx);
  const [loading, setLoading] = useState(!readOnlyTx);
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState(""); // proposal | changes | cancel | dispute | decide | resolve
  const [text, setText] = useState("");
  const [category, setCategory] = useState("OTHER");
  const [desiredPrice, setDesiredPrice] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [showPayHistory, setShowPayHistory] = useState(false);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState("");
  const [form, setForm] = useState(EMPTY_PROPOSAL);
  const [showHistory, setShowHistory] = useState(false);
  const [companyPoId, setCompanyPoId] = useState("");

  const load = useCallback(async () => {
    if (readOnlyTx) return;
    try {
      const res = await api.get(`${base}/transaction`);
      setTx(res.data);
    } catch (err) {
      toast.error(err?.message || "Could not load the Transaction Box.");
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
    socket.on("sourcenow_transaction_updated", onUpdate);
    return () => socket.off("sourcenow_transaction_updated", onUpdate);
  }, [requestId, load]);

  useEffect(() => {
    if (role !== "customer" || !tx?.actions?.confirm || addresses.length) return;
    api.get("/user/addresses").then((res) => {
      const list = res.data || [];
      setAddresses(list);
      const def = list.find((a) => a.isDefault) || list[0];
      if (def) setAddressId(def._id);
    }).catch(() => {});
  }, [role, tx?.actions?.confirm, addresses.length]);

  const run = async (fn, success) => {
    setBusy(true);
    try {
      const res = await fn();
      if (res?.data?.state) setTx(res.data); else await load();
      toast.success(res?.message || success);
      setPanel(""); setText(""); setAgreed(false);
      onChanged?.();
    } catch (err) {
      toast.error(err?.message || "Action failed.");
      await load();
    } finally {
      setBusy(false);
    }
  };

  const openProposalForm = () => {
    const p = tx.currentProposal || tx.proposals?.[0];
    setForm(p ? {
      ...EMPTY_PROPOSAL, kind: p.kind, itemName: p.itemName || "", specifications: p.specifications || "", quantity: String(p.quantity || ""),
      unit: p.unit || "units", unitPrice: String(p.unitPrice || ""), gstRate: String(p.gstRate ?? 18), deliveryCharge: String(p.deliveryCharge ?? 0),
      warranty: p.warranty || "", deliveryEstimate: p.deliveryEstimate || "", deliveryTerms: p.deliveryTerms || "",
      paymentMode: p.paymentTerms?.mode || "FULL_ADVANCE", advancePercent: String(p.paymentTerms?.advancePercent || 50),
      paymentNote: p.paymentTerms?.note || "", otherTerms: p.otherTerms || "", remarks: "",
    } : { ...EMPTY_PROPOSAL, itemName: tx.ticket.productName || "", quantity: String(tx.ticket.quantity || "") });
    setPanel("proposal");
  };

  // Pay the next instalment: the server decides the amount from the locked terms.
  const pay = async () => {
    setBusy(true);
    try {
      const res = await api.post(`${base}/transaction/pay`, companyPoId ? { companyPoId } : {});
      const { razorpayOrder, instalment, orderNumber } = res.data || {};
      if (!razorpayOrder?.id) throw new Error("Could not start payment.");
      if (!(await loadRazorpayScript())) throw new Error("Could not load the payment window. Check your connection and try again.");
      new window.Razorpay({
        key: razorpayOrder.key,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency || "INR",
        order_id: razorpayOrder.id,
        name: "PLE Marketplace",
        description: `SourceNow ${tx.ticket.requestId} · ${INSTALMENT_LABEL[instalment]} · Order ${orderNumber}`,
        prefill: { name: tx.deliveryAddress?.name, contact: tx.deliveryAddress?.phone },
        theme: { color: "#7B0A0A" },
        handler: async (resp) => {
          const t = toast.loading("Verifying payment…");
          try {
            const v = await api.post(`${base}/transaction/pay/verify`, {
              razorpay_payment_id: resp.razorpay_payment_id,
              razorpay_order_id: resp.razorpay_order_id,
              razorpay_signature: resp.razorpay_signature,
            });
            if (v?.data?.state) setTx(v.data);
            toast.success(v?.message || "Payment received.", { id: t });
            onChanged?.();
          } catch (err) {
            toast.error(err?.message || "Payment verification failed. If money was deducted it will be confirmed automatically.", { id: t });
            load();
          }
        },
        modal: { ondismiss: () => { toast("Payment not completed. You can pay from here anytime."); load(); } },
      }).open();
    } catch (err) {
      toast.error(err?.message || "Could not start payment.");
    } finally {
      setBusy(false);
    }
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const previewTotal = (() => {
    const sub = (Number(form.unitPrice) || 0) * (Number(form.quantity) || 0);
    return Math.round((sub + sub * (Number(form.gstRate) || 0) / 100 + (Number(form.deliveryCharge) || 0)) * 100) / 100;
  })();

  const submitProposal = () => {
    if (!form.itemName.trim() || !(Number(form.quantity) > 0) || !(Number(form.unitPrice) > 0)) {
      toast.error("Item, quantity and unit price are required.");
      return;
    }
    run(() => api.post(`${base}/proposals`, {
      kind: form.kind, itemName: form.itemName, specifications: form.specifications, quantity: Number(form.quantity), unit: form.unit,
      unitPrice: Number(form.unitPrice), gstRate: Number(form.gstRate), deliveryCharge: Number(form.deliveryCharge) || 0,
      warranty: form.warranty, deliveryEstimate: form.deliveryEstimate, deliveryTerms: form.deliveryTerms,
      paymentTerms: { mode: form.paymentMode, advancePercent: form.paymentMode === "PARTIAL_ADVANCE" ? Number(form.advancePercent) : undefined, note: form.paymentNote },
      otherTerms: form.otherTerms, validUntil: form.validUntil || undefined, remarks: form.remarks,
    }), form.kind === "final" ? "Final proposal sent to the customer." : "Quotation sent.");
  };

  if (loading) return <div className="bg-white rounded-3xl p-6 border border-gray-100 text-sm text-gray-500">Loading Transaction Box…</div>;
  if (!tx) return null;

  const a = tx.actions || {};
  const p = tx.currentProposal;
  const locked = tx.binding ? tx.lockedTerms : null;
  const shownTerms = locked || p;
  const otherParty = role === "customer" ? "vendor" : "customer";

  return (
    <div className="bg-white rounded-3xl p-5 sm:p-6 border-2 border-indigo-200 shadow-md space-y-4" data-testid="transaction-box">
      {/* header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 pb-3">
        <div className="min-w-0">
          <h3 className="font-black text-gray-900 text-base flex items-center gap-2"><FiFileText className="text-indigo-600" /> Transaction Box</h3>
          <p className="text-xs text-gray-500 font-semibold mt-0.5">
            Ticket {tx.ticket.requestId} · {tx.parties.customer.name}{tx.parties.vendor ? ` ↔ ${tx.parties.vendor.name}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-2 max-w-full">
          <span data-testid="tx-state" className={`px-2.5 py-1 rounded-full border text-[11px] font-black whitespace-nowrap ${STATE_TONE[tx.state] || "bg-indigo-50 text-indigo-700 border-indigo-200"}`}>{tx.stateLabel}</span>
          {!readOnlyTx && <button onClick={() => { setLoading(true); load(); }} title="Refresh" className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500"><FiRefreshCw /></button>}
        </div>
      </div>

      {/* status banners */}
      {tx.binding && (
        <div className="flex gap-2 p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          <FiLock className="mt-0.5 shrink-0" />
          <span>Confirmed by both parties on {when(tx.confirmation.confirmedAt)}. These terms are locked and binding. Cancellation needs the other party's agreement or PLE approval.</span>
        </div>
      )}
      {tx.state === "AWAITING_VENDOR_CONFIRMATION" && (
        <div className="flex gap-2 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold">
          <FiClock className="mt-0.5 shrink-0" />
          <span>{role === "vendor" ? `The customer confirmed v${tx.confirmation.proposalVersion} on ${when(tx.confirmation.customer?.at)}. Confirm to make it binding and issue the Purchase Order.` : `Customer confirmed v${tx.confirmation.proposalVersion}. Waiting for the vendor's confirmation.`}</span>
        </div>
      )}
      {tx.changeRequest && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 space-y-1" data-testid="tx-change-request">
          <p className="font-black">{role === "vendor" ? "The customer asked for changes. Send a revised proposal." : "You asked for changes. Waiting for the vendor's revised proposal."}</p>
          <p className="font-semibold whitespace-pre-wrap">{tx.changeRequest.message}</p>
          {tx.changeRequest.desiredPrice && <p>Price asked for: <strong>{inr(tx.changeRequest.desiredPrice)} per unit</strong></p>}
          {tx.changeRequest.desiredDelivery && <p>Delivery asked for: <strong>{tx.changeRequest.desiredDelivery}</strong></p>}
        </div>
      )}
      {!p && tx.previousProposal && (
        <div className="rounded-2xl border border-gray-100 p-4" data-testid="tx-previous-proposal">
          <div className="text-xs font-black text-gray-500 uppercase tracking-wide mb-2">
            Previous {tx.previousProposal.kind === "final" ? "final proposal" : "quotation"} v{tx.previousProposal.version} (changes requested)
          </div>
          <ProposalTerms p={tx.previousProposal} />
        </div>
      )}
      {!p && !tx.changeRequest && !tx.binding && !["CANCELLED", "EXPIRED", "REJECTED"].includes(tx.state) && (
        <p className="text-sm text-gray-500 font-medium" data-testid="tx-empty">
          {role === "vendor" ? "No proposal yet. Send a quotation, or a final proposal the customer can confirm." : "Waiting for the vendor's quotation."}
        </p>
      )}

      {/* current or locked terms */}
      {shownTerms && (
        <div className="rounded-2xl border border-gray-100 p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-black text-gray-700 uppercase tracking-wide">
              {locked ? `Locked terms (v${locked.proposalVersion})` : `${p.kind === "final" ? "Final proposal" : "Quotation"} v${p.version}`}
            </span>
            {!locked && p.kind !== "final" && <span className="text-[11px] font-bold text-gray-500">Quotation only: not a purchase</span>}
          </div>
          <ProposalTerms p={shownTerms} />
        </div>
      )}

      {/* PO + payment */}
      {tx.purchaseOrder && (
        <div className="rounded-2xl bg-indigo-50 border border-indigo-100 p-4 text-sm" data-testid="tx-po">
          <Row label="Purchase Order">{tx.purchaseOrder.poNumber}</Row>
          <Row label="PO status">{tx.purchaseOrder.status}</Row>
          {tx.payment?.orderId && <Row label="Order">{tx.payment.orderId}</Row>}
        </div>
      )}

      {/* payment of the locked terms (§12.3) */}
      {tx.payment?.schedule?.length > 0 && (
        <div className="rounded-2xl border border-gray-100 p-4 space-y-2" data-testid="tx-payment">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black text-gray-700 uppercase tracking-wide">Payment</span>
            <span className="text-xs font-bold text-gray-600" data-testid="tx-paid">Paid {inr(tx.payment.amountPaid)} of {inr(tx.payment.total)}</span>
          </div>
          {tx.payment.schedule.map((s) => (
            <div key={s.instalment} className="flex flex-wrap justify-between gap-x-2 text-sm">
              <span className="text-gray-600 font-semibold">{INSTALMENT_LABEL[s.instalment]}</span>
              <span className={`font-bold ${s.status === "paid" ? "text-emerald-700" : "text-gray-900"}`}>
                {inr(s.amount)} · {s.status === "paid" ? `paid ${when(s.paidAt)}` : "due"}{s.refund ? ` · ${REFUND_LABEL[s.refund.status] || s.refund.status}` : ""}
              </span>
              {s.status === "paid" && (
                <span className="w-full flex items-center justify-between gap-2 text-[11px] text-gray-500 font-semibold" data-testid="tx-payment-ref">
                  <span className="truncate">Ref {s.razorpayPaymentId || "—"}</span>
                  <button type="button" onClick={() => openReceipt(tx, s)} className="shrink-0 text-indigo-700 font-black hover:underline" data-testid="tx-receipt">Receipt</button>
                </span>
              )}
            </div>
          ))}
          {tx.payment.refunds?.length > 0 && (
            <div className="rounded-xl bg-amber-50 border border-amber-100 p-2 text-xs space-y-1" data-testid="tx-refunds">
              <p className="font-black text-amber-900">Refunds</p>
              {tx.payment.refunds.map((r, i) => (
                <p key={i} className="text-amber-900 font-semibold">{INSTALMENT_LABEL[r.instalment] || r.instalment}: {inr(r.amount)} · {REFUND_LABEL[r.status] || r.status}{r.at ? ` · ${when(r.at)}` : ""}{r.refundId ? ` · Ref ${r.refundId}` : ""}</p>
              ))}
            </div>
          )}
          {tx.payment.history?.length > 0 && (
            <div>
              <button type="button" onClick={() => setShowPayHistory((v) => !v)} className="text-xs font-black text-indigo-700" data-testid="tx-pay-history-toggle">
                {showPayHistory ? "Hide payment history" : `Payment history (${tx.payment.history.length})`}
              </button>
              {showPayHistory && (
                <ul className="mt-2 space-y-1.5 text-xs" data-testid="tx-pay-history">
                  {tx.payment.history.map((h) => (
                    <li key={h.id} className="border-l-2 border-gray-200 pl-2">
                      <span className={`font-black ${h.status === "captured" ? "text-emerald-700" : h.status === "failed" ? "text-red-700" : "text-gray-600"}`}>{ATTEMPT_LABEL[h.status] || h.status}</span>
                      {" · "}{INSTALMENT_LABEL[h.instalment] || h.instalment} {inr(h.amount)}{h.method ? ` · ${h.method}` : ""}
                      <span className="block text-gray-500">{when(h.at)}{h.razorpayPaymentId ? ` · Ref ${h.razorpayPaymentId}` : ""}</span>
                      {h.failureReason && <span className="block text-red-600">{h.failureReason}</span>}
                      {h.refund && <span className="block text-amber-700">{REFUND_LABEL[h.refund.status] || h.refund.status}{h.refund.refundId ? ` · Ref ${h.refund.refundId}` : ""}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {role === "customer" && tx.payment.companyPo?.poNumber && (
            <p className="text-xs text-gray-600 font-semibold" data-testid="tx-company-po">Company PO: {tx.payment.companyPo.poNumber}</p>
          )}
          {role === "customer" && a.pay && tx.payment.companyPo?.canChoose && (
            <CompanyPoSelector amount={tx.payment.total} productIds={[]} value={companyPoId} onChange={setCompanyPoId} />
          )}
          {a.pay && tx.payment.nextDue && (
            <button
              data-testid="tx-pay"
              disabled={busy}
              onClick={pay}
              className="w-full mt-2 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-sm disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <FiCreditCard /> {busy ? "Opening payment…" : `Pay ${INSTALMENT_LABEL[tx.payment.nextDue.instalment].toLowerCase()} ${inr(tx.payment.nextDue.amount)}`}
            </button>
          )}
          {role === "customer" && tx.payment.nextDue && !a.pay && !readOnlyTx && ["PAYMENT_PENDING", "FULFILMENT_IN_PROGRESS"].includes(tx.state) && (
            <p className="text-xs text-orange-700 font-semibold">Payment is paused while the cancellation request is decided.</p>
          )}
          {role === "vendor" && tx.payment.nextDue?.instalment === "BALANCE" && <p className="text-xs text-gray-600 font-semibold">Advance received: you can prepare the order. The balance is due before dispatch.</p>}
          {role === "customer" && <p className="text-[11px] text-gray-500 flex items-center gap-1"><FiLock /> Secured by Razorpay. The amount comes from the confirmed terms.</p>}
        </div>
      )}
      {tx.obligations?.customer && (
        <div className="text-xs text-gray-600 space-y-1">
          <p><strong>Customer obligation:</strong> {tx.obligations.customer}</p>
          <p><strong>Vendor obligation:</strong> {tx.obligations.vendor}</p>
        </div>
      )}
      {tx.deliveryAddress && (
        <p className="text-xs text-gray-600"><strong>Delivery address:</strong> {[tx.deliveryAddress.name, tx.deliveryAddress.address, tx.deliveryAddress.city, tx.deliveryAddress.state, tx.deliveryAddress.zipCode].filter(Boolean).join(", ")}</p>
      )}

      {/* cancellation / dispute */}
      {tx.cancellation && (
        <div className="p-3 rounded-2xl bg-orange-50 border border-orange-200 text-xs text-orange-900 font-semibold" data-testid="tx-cancellation">
          Cancellation {tx.cancellation.status.toLowerCase()} · requested by {tx.cancellation.requestedByRole} ({tx.cancellation.category}): {tx.cancellation.reason}
          {tx.cancellation.decisionNote ? ` · PLE: ${tx.cancellation.decisionNote}` : ""}
        </div>
      )}
      {tx.dispute && (
        <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-xs text-red-800 font-semibold flex gap-2" data-testid="tx-dispute">
          <FiAlertTriangle className="mt-0.5 shrink-0" />
          <span>Dispute {tx.dispute.status.toLowerCase()} · raised by {tx.dispute.raisedByRole}: {tx.dispute.reason}{tx.dispute.resolutionNote ? ` · PLE: ${tx.dispute.resolutionNote}` : ""}</span>
        </div>
      )}

      {/* disclosure + confirm */}
      {(a.confirm) && (
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50/50 p-4 space-y-3" data-testid="tx-disclosure">
          <p className="text-xs font-black text-amber-900 uppercase">Before you confirm (terms v{tx.disclosure.version})</p>
          <p className="text-xs text-gray-800">{tx.disclosure.text}</p>
          <p className="text-xs text-gray-800"><strong>Cancellation:</strong> {tx.disclosure.cancellationPolicy}</p>
          {tx.disclosure.legalReviewNote && <p className="text-[11px] text-gray-500 italic">{tx.disclosure.legalReviewNote}</p>}
          {role === "customer" && (
            <Field label="Deliver to">
              <select className={inputCls} value={addressId} onChange={(e) => setAddressId(e.target.value)} data-testid="tx-address">
                {!addresses.length && <option value="">No saved address: add one in your profile first</option>}
                {addresses.map((ad) => <option key={ad._id} value={ad._id}>{[ad.name || ad.fullName, ad.address, ad.city, ad.zipCode].filter(Boolean).join(", ")}</option>)}
              </select>
            </Field>
          )}
          <label className="flex items-start gap-2 text-xs font-semibold text-gray-800">
            <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5" data-testid="tx-agree" />
            <span>I have read the final amount, taxes, delivery charges, payment terms and the cancellation conditions, and I agree to them.</span>
          </label>
          <button
            data-testid="tx-confirm"
            disabled={!agreed || busy || (role === "customer" && !addressId)}
            onClick={() => run(() => api.post(`${base}/transaction/confirm`, {
              proposalVersion: role === "customer" ? p.version : tx.confirmation.proposalVersion,
              disclosureVersion: tx.disclosure.version,
              ...(role === "customer" ? { addressId } : {}),
            }), "Confirmed.")}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-sm disabled:opacity-50 flex items-center justify-center gap-2"
          >
            <FiCheckCircle /> {role === "customer" ? `Confirm final proposal v${p.version}` : "Confirm & issue Purchase Order"}
          </button>
        </div>
      )}

      {/* action buttons */}
      <div className="flex flex-wrap gap-2">
        {a.submitProposal && <button data-testid="tx-open-proposal" onClick={openProposalForm} className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black">{p || tx.previousProposal ? "Revise proposal" : "Send quotation / final proposal"}</button>}
        {a.requestChanges && <button data-testid="tx-request-changes" onClick={() => setPanel("changes")} className="px-3 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 text-xs font-black">Request changes</button>}
        {a.withdraw && <button data-testid="tx-withdraw" onClick={() => setPanel("cancel")} className="px-3 py-2 rounded-xl bg-gray-50 text-gray-700 border border-gray-200 text-xs font-black">Withdraw request</button>}
        {a.requestCancellation && <button data-testid="tx-request-cancel" onClick={() => setPanel("cancel")} className="px-3 py-2 rounded-xl bg-orange-50 text-orange-700 border border-orange-200 text-xs font-black">Request cancellation</button>}
        {a.respondToCancellation && (
          <>
            <button data-testid="tx-cancel-agree" disabled={busy} onClick={() => run(() => api.post(`${base}/transaction/cancellation-response`, { agree: true }), "Cancellation agreed.")} className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-black">Agree to cancel</button>
            <button data-testid="tx-cancel-decline" disabled={busy} onClick={() => run(() => api.post(`${base}/transaction/cancellation-response`, { agree: false }), "Cancellation declined.")} className="px-3 py-2 rounded-xl bg-gray-50 border border-gray-200 text-gray-700 text-xs font-black">Decline</button>
          </>
        )}
        {a.raiseDispute && <button data-testid="tx-dispute-open" onClick={() => setPanel("dispute")} className="px-3 py-2 rounded-xl bg-red-50 text-red-700 border border-red-200 text-xs font-black">Raise dispute</button>}
        {a.decideCancellation && <button data-testid="tx-admin-decide" onClick={() => setPanel("decide")} className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-black">Decide cancellation</button>}
        {a.resolveDispute && <button data-testid="tx-admin-resolve" onClick={() => setPanel("resolve")} className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-black">Resolve dispute</button>}
      </div>

      {/* panels */}
      {panel === "changes" && (
        <div className="rounded-2xl border border-blue-200 p-4 space-y-2">
          <Field label="What should the vendor change?"><textarea className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="tx-changes-text" /></Field>
          <Field label="Price you are looking for (optional, per unit)"><input className={inputCls} type="number" value={desiredPrice} onChange={(e) => setDesiredPrice(e.target.value)} /></Field>
          <div className="flex gap-2">
            <button disabled={busy || !text.trim()} data-testid="tx-changes-send" onClick={() => run(() => api.post(`${BASE.customer}/${requestId}/request-changes`, { message: text, desiredPrice: desiredPrice ? Number(desiredPrice) : undefined }), "Change request sent.")} className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-black disabled:opacity-50">Send</button>
            <button onClick={() => setPanel("")} className="px-3 py-2 rounded-xl border text-xs font-bold">Close</button>
          </div>
        </div>
      )}
      {(panel === "cancel" || panel === "dispute") && (
        <div className="rounded-2xl border border-orange-200 p-4 space-y-2">
          {panel === "cancel" && tx.binding && (
            <Field label="Reason category">
              <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="OTHER">Other</option>
                <option value="VENDOR_UNABLE_TO_SUPPLY">Vendor unable to supply</option>
                <option value="MUTUAL_AGREEMENT">Mutual agreement</option>
                <option value="LEGAL_EXCEPTION">Legal / contractual ground</option>
                <option value="PAYMENT_NOT_MADE">Payment not made</option>
              </select>
            </Field>
          )}
          <p className="text-[11px] text-gray-600 font-semibold">
            {panel === "dispute" ? "PLE Admin will review the dispute. The transaction is paused until then."
              : tx.binding ? `The transaction stays binding until the ${otherParty} agrees or PLE approves.` : "Before confirmation you can withdraw at any time."}
          </p>
          <Field label="Reason"><textarea className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="tx-reason" /></Field>
          <div className="flex gap-2">
            <button disabled={busy || !text.trim()} data-testid="tx-reason-send" onClick={() => run(() => api.post(`${base}/transaction/${panel === "dispute" ? "dispute" : "cancel"}`, { reason: text, category }), "Submitted.")} className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-black disabled:opacity-50">Submit</button>
            <button onClick={() => setPanel("")} className="px-3 py-2 rounded-xl border text-xs font-bold">Close</button>
          </div>
        </div>
      )}
      {(panel === "decide" || panel === "resolve") && (
        <div className="rounded-2xl border border-red-200 p-4 space-y-2">
          <Field label="Decision note (shared with both parties)"><textarea className={inputCls} rows={3} value={text} onChange={(e) => setText(e.target.value)} data-testid="tx-admin-note" /></Field>
          <div className="flex flex-wrap gap-2">
            {panel === "decide" ? (
              <>
                <button disabled={busy} data-testid="tx-admin-approve" onClick={() => run(() => api.post(`${base}/transaction/cancellation-decision`, { approve: true, note: text }), "Cancellation approved.")} className="px-3 py-2 rounded-xl bg-orange-600 text-white text-xs font-black">Approve cancellation</button>
                <button disabled={busy} data-testid="tx-admin-reject" onClick={() => run(() => api.post(`${base}/transaction/cancellation-decision`, { approve: false, note: text }), "Cancellation rejected.")} className="px-3 py-2 rounded-xl border text-xs font-black">Reject (stays binding)</button>
              </>
            ) : (
              <>
                <button disabled={busy} data-testid="tx-admin-resume" onClick={() => run(() => api.post(`${base}/transaction/dispute-resolution`, { resolution: "RESUME", note: text }), "Dispute resolved.")} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black">Resume transaction</button>
                <button disabled={busy} data-testid="tx-admin-cancel" onClick={() => run(() => api.post(`${base}/transaction/dispute-resolution`, { resolution: "CANCEL", note: text }), "Dispute resolved.")} className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-black">Cancel transaction</button>
              </>
            )}
            <button onClick={() => setPanel("")} className="px-3 py-2 rounded-xl border text-xs font-bold">Close</button>
          </div>
        </div>
      )}
      {panel === "proposal" && (
        <div className="rounded-2xl border border-indigo-200 p-4 space-y-3" data-testid="tx-proposal-form">
          <div className="flex gap-2">
            {["quotation", "final"].map((k) => (
              <button key={k} data-testid={`tx-kind-${k}`} onClick={() => setForm((f) => ({ ...f, kind: k }))} className={`flex-1 py-2 rounded-xl text-xs font-black border ${form.kind === k ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-700 border-gray-200"}`}>
                {k === "final" ? "Final proposal (customer can confirm)" : "Quotation (for negotiation)"}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2"><Field label="Item / service *"><input className={inputCls} value={form.itemName} onChange={set("itemName")} data-testid="tx-f-item" /></Field></div>
            <div className="col-span-2"><Field label="Specifications"><textarea className={inputCls} rows={2} value={form.specifications} onChange={set("specifications")} /></Field></div>
            <Field label="Quantity *"><input className={inputCls} type="number" value={form.quantity} onChange={set("quantity")} data-testid="tx-f-qty" /></Field>
            <Field label="Unit"><input className={inputCls} value={form.unit} onChange={set("unit")} /></Field>
            <Field label="Unit price (₹, before GST) *"><input className={inputCls} type="number" value={form.unitPrice} onChange={set("unitPrice")} data-testid="tx-f-price" /></Field>
            <Field label="GST %">
              <select className={inputCls} value={form.gstRate} onChange={set("gstRate")}>{[0, 5, 12, 18, 28].map((g) => <option key={g} value={g}>{g}%</option>)}</select>
            </Field>
            <Field label="Delivery charge (₹)"><input className={inputCls} type="number" value={form.deliveryCharge} onChange={set("deliveryCharge")} /></Field>
            <Field label="Delivery time"><input className={inputCls} value={form.deliveryEstimate} onChange={set("deliveryEstimate")} placeholder="e.g. 7-10 days" /></Field>
            <Field label="Warranty"><input className={inputCls} value={form.warranty} onChange={set("warranty")} /></Field>
            <Field label="Delivery terms"><input className={inputCls} value={form.deliveryTerms} onChange={set("deliveryTerms")} /></Field>
            <Field label="Payment terms">
              <select className={inputCls} value={form.paymentMode} onChange={set("paymentMode")}>
                <option value="FULL_ADVANCE">100% advance</option>
                <option value="PARTIAL_ADVANCE">Partial advance</option>
              </select>
            </Field>
            {form.paymentMode === "PARTIAL_ADVANCE" && <Field label="Advance %"><input className={inputCls} type="number" value={form.advancePercent} onChange={set("advancePercent")} /></Field>}
            <Field label="Valid until"><input className={inputCls} type="date" value={form.validUntil} onChange={set("validUntil")} /></Field>
            <div className="col-span-2"><Field label="Other terms"><textarea className={inputCls} rows={2} value={form.otherTerms} onChange={set("otherTerms")} /></Field></div>
            <div className="col-span-2"><Field label="Remarks"><input className={inputCls} value={form.remarks} onChange={set("remarks")} /></Field></div>
          </div>
          <p className="text-sm font-black text-indigo-700">Estimated total: {inr(previewTotal)} <span className="text-[11px] text-gray-500 font-semibold">(the server recalculates it)</span></p>
          {form.kind === "final" && <p className="text-[11px] text-amber-800 font-semibold">A final proposal becomes binding only after the customer confirms it and you confirm it.</p>}
          <div className="flex gap-2">
            <button disabled={busy} data-testid="tx-f-submit" onClick={submitProposal} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black disabled:opacity-50">{busy ? "Sending…" : form.kind === "final" ? "Send final proposal" : "Send quotation"}</button>
            <button onClick={() => setPanel("")} className="px-3 py-2 rounded-xl border text-xs font-bold">Close</button>
          </div>
        </div>
      )}

      {/* history */}
      {(tx.proposals?.length > 0 || tx.stateHistory?.length > 0 || (role === "vendor" && tx.allocationHistory?.length > 0)) && (
        <div>
          <button onClick={() => setShowHistory((s) => !s)} className="text-xs font-black text-indigo-700" data-testid="tx-history-toggle">{showHistory ? "Hide history" : `Show history (${tx.proposals.length} proposal${tx.proposals.length === 1 ? "" : "s"})`}</button>
          {showHistory && (
            <div className="mt-2 space-y-2 text-xs">
              {tx.proposals.map((h) => (
                <div key={h.version} className="flex justify-between border-b border-gray-50 py-1">
                  <span className="font-bold">v{h.version} · {h.kind === "final" ? "Final" : "Quotation"} · {inr(h.totalAmount)}</span>
                  <span className="text-gray-500">{h.status} · {when(h.createdAt)}</span>
                </div>
              ))}
              <div className="pt-2 space-y-1">
                {tx.stateHistory.map((h, i) => (
                  <p key={i} className="text-gray-600"><strong>{h.label}</strong> · {when(h.at)}{h.byRole ? ` · ${h.byRole}` : ""}{h.note ? ` · ${h.note}` : ""}</p>
                ))}
              </div>
              {role === "vendor" && tx.allocationHistory?.length > 0 && (
                <div className="pt-2 space-y-1" data-testid="tx-allocation-history">
                  <p className="font-black text-gray-700 uppercase tracking-wide">Allocation</p>
                  {tx.allocationHistory.map((h, i) => (
                    <p key={i} className="text-gray-600"><strong>{h.label}</strong> · {when(h.at)}{h.vendorNames?.length ? ` · ${h.vendorNames.join(", ")}` : ""}</p>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TransactionBox;
