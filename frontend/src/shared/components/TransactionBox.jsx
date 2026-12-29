import React, { useState, useEffect } from "react";
import api from "../utils/api";
import {
  FiFileText,
  FiCheckCircle,
  FiXCircle,
  FiClock,
  FiShoppingBag,
  FiDollarSign,
  FiShield,
  FiPlus,
  FiChevronRight,
  FiAlertCircle,
  FiX,
  FiExternalLink,
  FiLock,
  FiTag,
  FiTruck,
} from "react-icons/fi";
import { motion, AnimatePresence } from "framer-motion";

const inr = (n) =>
  Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const TransactionBox = ({
  proposal,
  isVendor = false,
  readOnly = false,
  defaultVariant = "",
  onPropose,
  onCancel,
  onAccept,
  onDecline,
  onCheckout,
  isSubmitting = false,
  onCloseMobile,
  className = "",
}) => {
  const [showProposeModal, setShowProposeModal] = useState(false);
  const [showDeclineModal, setShowDeclineModal] = useState(false);
  const [declineReason, setDeclineReason] = useState("");

  // Proposal creation form state (for seller)
  const [formName, setFormName] = useState("");
  // The offer must be tied to a real catalogue product, otherwise the buyer cannot check it out.
  const [formProductId, setFormProductId] = useState("");
  const [vendorProducts, setVendorProducts] = useState([]);

  useEffect(() => {
    if (!isVendor || !showProposeModal) return undefined;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.get("/vendor/products?limit=100");
        const body = res?.data?.data ?? res?.data ?? res;
        const list = Array.isArray(body) ? body : body?.products || [];
        if (!cancelled) setVendorProducts(list);
      } catch {
        if (!cancelled) setVendorProducts([]);
      }
    })();
    return () => { cancelled = true; };
  }, [isVendor, showProposeModal]);
  const [formVariant, setFormVariant] = useState("");
  const [formQty, setFormQty] = useState(1);
  const [formUnitPrice, setFormUnitPrice] = useState("");
  const [formDiscount, setFormDiscount] = useState("");
  const [formDelivery, setFormDelivery] = useState("");
  const [formNotes, setFormNotes] = useState("");

  const handleOpenPropose = () => {
    if (proposal) {
      setFormProductId(proposal.productId || "");
      setFormName(proposal.productName || "");
      setFormVariant(proposal.productVariant || "");
      setFormQty(proposal.quantity || 1);
      setFormUnitPrice(proposal.unitPrice || "");
      setFormDiscount(proposal.discount || "");
      setFormDelivery(proposal.deliveryCharge || "");
      setFormNotes(proposal.notes || "");
    } else {
      setFormProductId("");
      setFormName("");
      setFormVariant(defaultVariant || "");
      setFormQty(1);
      setFormUnitPrice("");
      setFormDiscount("");
      setFormDelivery("");
      setFormNotes("");
    }
    setShowProposeModal(true);
  };

  const handleProposeSubmit = (e) => {
    e.preventDefault();
    if (!formProductId || !formName.trim() || !formUnitPrice || Number(formUnitPrice) <= 0) return;
    if (Number(formDiscount || 0) > Math.round(Number(formQty || 1) * Number(formUnitPrice || 0) * 100) / 100) return;

    if (onPropose) {
      onPropose({
        productId: formProductId,
        productName: formName.trim(),
        productVariant: formVariant.trim(),
        quantity: Math.max(1, parseInt(formQty, 10) || 1),
        unitPrice: Math.max(0, parseFloat(formUnitPrice) || 0),
        discount: Math.max(0, parseFloat(formDiscount) || 0),
        deliveryCharge: Math.max(0, parseFloat(formDelivery) || 0),
        notes: formNotes.trim(),
      });
    }
    setShowProposeModal(false);
  };

  const handleConfirmDecline = (e) => {
    e.preventDefault();
    if (onDecline) {
      onDecline(declineReason.trim() || "Declined by customer");
    }
    setShowDeclineModal(false);
    setDeclineReason("");
  };

  // Status mapping badge helper
  const getStatusBadge = (status) => {
    switch (status) {
      case "pending_customer_confirmation":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-700 border border-amber-200">
            <FiClock className="text-xs" /> Awaiting Confirmation
          </span>
        );
      case "accepted":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
            <FiCheckCircle className="text-xs" /> Confirmed & Agreed
          </span>
        );
      case "rejected":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-200">
            <FiXCircle className="text-xs" /> Declined
          </span>
        );
      case "cancelled":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-gray-50 text-gray-500 border border-gray-200">
            <FiXCircle className="text-xs" /> Cancelled
          </span>
        );
      case "superseded":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-purple-50 text-purple-700 border border-purple-200">
            <FiTag className="text-xs" /> Revised (Superseded)
          </span>
        );
      case "converted_to_order":
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
            <FiShoppingBag className="text-xs" /> Order Placed
          </span>
        );
      default:
        return null;
    }
  };

  const calculatedSubtotal = Math.round((Number(formQty || 1) * Number(formUnitPrice || 0)) * 100) / 100;
  // GST is calculated by the server from the product's GST rate; this is the same sum as a preview.
  const pickedProduct = vendorProducts.find((pr) => String(pr._id || pr.id) === String(formProductId));
  const previewGstRate = Number.isFinite(Number(pickedProduct?.gstRate ?? pickedProduct?.taxRate))
    ? Number(pickedProduct?.gstRate ?? pickedProduct?.taxRate)
    : 18;
  const discountTooHigh = Number(formDiscount || 0) > calculatedSubtotal;
  const calculatedTax = discountTooHigh
    ? 0
    : Math.round((calculatedSubtotal - Number(formDiscount || 0)) * previewGstRate) / 100;
  const calculatedTotal =
    Math.round(
      (calculatedSubtotal - Number(formDiscount || 0) + calculatedTax + Number(formDelivery || 0)) * 100
    ) / 100;

  return (
    <div
      className={`flex flex-col bg-white text-gray-900 border border-gray-200 rounded-2xl shadow-sm overflow-hidden ${className}`}
    >
      {/* Transaction Box Header */}
      <div className="px-4 py-3 bg-white border-b border-gray-200 flex items-center justify-between gap-2 flex-shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-red-50 border border-red-100 flex items-center justify-center text-[#7B0A0A]">
            <FiShield className="text-sm" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900">
              Transaction Box
            </h2>
            <p className="text-[11px] text-gray-500">Official In-Chat Order Agreement</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="p-1.5 text-gray-500 hover:text-gray-900 rounded-lg hover:bg-gray-100 transition-colors"
              title="Close Panel"
            >
              <FiX className="text-sm" />
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-gray-50">
        {proposal ? (
          <>
            {/* Proposal ID & Status */}
            <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-mono text-gray-500">
                  Ref: <strong className="text-gray-900">{proposal.proposalReference}</strong>
                </span>
                {proposal.version > 1 && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-700 font-semibold">
                    v{proposal.version}
                  </span>
                )}
              </div>
              <div className="pt-0.5">{getStatusBadge(proposal.status)}</div>
            </div>

            {/* Product Card */}
            <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-gray-900 truncate">
                    {proposal.productName}
                  </h3>
                  {proposal.productVariant && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      Variant: <span className="text-gray-700">{proposal.productVariant}</span>
                    </p>
                  )}
                </div>
                <div className="text-right flex-shrink-0">
                  <span className="text-xs font-bold text-gray-900">
                    ₹{inr(proposal.unitPrice)}
                  </span>
                  <span className="text-[11px] text-gray-500 block">per unit</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-1 border-t border-gray-100 text-gray-500">
                <span>Quantity:</span>
                <span className="font-semibold text-gray-900">{proposal.quantity} unit(s)</span>
              </div>
            </div>

            {/* Price Breakdown */}
            <div className="bg-white p-3 rounded-xl border border-gray-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-gray-500">
                <span>Agreed Subtotal:</span>
                <span className="font-medium text-gray-900">
                  ₹{inr(proposal.agreedAmount)}
                </span>
              </div>

              {proposal.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Special Discount:</span>
                  <span>-₹{inr(proposal.discount)}</span>
                </div>
              )}

              {proposal.tax > 0 && (
                <div className="flex justify-between text-gray-500">
                  <span>GST{proposal.gstRate != null ? ` (${proposal.gstRate}%)` : " / Taxes"}:</span>
                  <span className="text-gray-700">
                    +₹{inr(proposal.tax)}
                  </span>
                </div>
              )}

              {proposal.deliveryCharge > 0 && (
                <div className="flex justify-between text-gray-500">
                  <span>Delivery Charges:</span>
                  <span className="text-gray-700">
                    +₹{inr(proposal.deliveryCharge)}
                  </span>
                </div>
              )}

              <div className="!mt-3 px-3 py-2.5 rounded-lg bg-red-50 border border-red-100 flex justify-between items-center text-sm">
                <span className="font-bold text-gray-900">Agreed Total:</span>
                <span className="text-lg font-extrabold text-[#7B0A0A]">
                  ₹{inr(proposal.finalAmount)}
                </span>
              </div>
            </div>

            {/* Notes / Terms if available */}
            {proposal.notes && (
              <div className="bg-amber-50/60 p-2.5 rounded-xl border border-gray-100 text-xs text-gray-500">
                <span className="font-semibold text-gray-700 block mb-0.5">Agreement Note:</span>
                <p className="italic leading-relaxed">{proposal.notes}</p>
              </div>
            )}

            {/* Rejection notice if declined */}
            {proposal.status === "rejected" && proposal.rejectionReason && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-700">
                <span className="font-bold block text-[11px] uppercase tracking-wider text-rose-600">
                  Declined Reason:
                </span>
                <p className="mt-0.5">{proposal.rejectionReason}</p>
              </div>
            )}

            {/* Audit Timestamps */}
            <div className="text-[11px] text-gray-500 space-y-0.5 px-1">
              <div>
                Proposed: {new Date(proposal.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </div>
              {proposal.status === "accepted" && (
                <div className="text-emerald-700 font-medium">
                  Confirmed by buyer at {new Date(proposal.updatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </div>
              )}
            </div>
          </>
        ) : (
          /* Empty State */
          <div className="py-8 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-100 mx-auto flex items-center justify-center text-gray-500">
              <FiShoppingBag className="text-xl text-[#7B0A0A]" />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-gray-900">
                No Active Proposal
              </h3>
              <p className="text-xs text-gray-500 max-w-xs mx-auto leading-relaxed">
                {readOnly
                  ? "The seller has not sent a price proposal in this chat."
                  : isVendor
                  ? "Agree on custom pricing with the buyer and register an official proposal here."
                  : "Discuss product requirements with the store. The seller will register an agreed proposal here."}
              </p>
            </div>
            {!readOnly && (
              <ol className="max-w-xs mx-auto text-left space-y-2.5 p-3 bg-white border border-gray-200 rounded-xl">
                {(isVendor
                  ? ["Agree the product, quantity and price in the chat", "Send your price proposal from here", "The buyer accepts or declines it", "The buyer pays through the official checkout"]
                  : ["Agree the product, quantity and price in the chat", "The seller sends a proposal here", "You accept or decline it", "Pay through the official checkout"]
                ).map((step, index) => (
                  <li key={step} className="flex items-start gap-2 text-xs text-gray-700">
                    <span className="w-5 h-5 rounded-full bg-red-50 text-[#7B0A0A] flex items-center justify-center text-[11px] font-bold flex-shrink-0">{index + 1}</span>
                    {step}
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>

      {/* Action Footer */}
      <div className="p-3 bg-white border-t border-gray-200 flex-shrink-0 space-y-2">
        {/* Vendor Actions */}
        {isVendor && (
          <div className="flex gap-2">
            {proposal?.status === "pending_customer_confirmation" ? (
              <>
                <button
                  type="button"
                  onClick={() => onCancel && onCancel(proposal._id)}
                  disabled={isSubmitting}
                  className="flex-1 py-2 px-3 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-100 transition-colors disabled:opacity-50"
                >
                  Cancel Proposal
                </button>
                <button
                  type="button"
                  onClick={handleOpenPropose}
                  disabled={isSubmitting}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#7B0A0A] hover:bg-[#AE020B] text-xs font-semibold text-white transition-colors disabled:opacity-50"
                >
                  Edit / Revise
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={handleOpenPropose}
                disabled={isSubmitting}
                className="w-full py-2.5 px-4 bg-[#7B0A0A] hover:bg-[#AE020B] text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5 shadow-md transition-colors disabled:opacity-50"
              >
                <FiPlus /> {proposal ? "Propose New Revision" : "Propose Price & Amount"}
              </button>
            )}
          </div>
        )}

        {/* Customer Actions */}
        {!isVendor && !readOnly && proposal && (
          <div>
            {proposal.status === "pending_customer_confirmation" && (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeclineModal(true)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1"
                >
                  <FiXCircle /> Decline
                </button>
                <button
                  type="button"
                  onClick={() => onAccept && onAccept(proposal._id)}
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors disabled:opacity-50 flex items-center justify-center gap-1 shadow-lg"
                >
                  <FiCheckCircle /> Accept Amount
                </button>
              </div>
            )}

            {proposal.status === "accepted" && (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => onCheckout && onCheckout(proposal)}
                  disabled={isSubmitting}
                  className="w-full py-2.5 px-4 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white text-xs font-extrabold rounded-xl shadow-lg transition-all flex items-center justify-center gap-1.5"
                >
                  <FiExternalLink /> Proceed to Official Checkout
                </button>
                <p className="text-[11px] text-gray-500 text-center flex items-center justify-center gap-1">
                  <FiLock className="text-emerald-700" /> Platform Protected Payment Gateway
                </p>
              </div>
            )}
          </div>
        )}

        {/* Platform Compliance Shield Note */}
        <div className="text-[11px] text-gray-500 pt-1 flex items-center justify-center gap-1 border-t border-gray-100">
          <FiShield className="text-gray-500 flex-shrink-0" />
          <span>Official transaction recorded for buyer & seller safety.</span>
        </div>
      </div>

      {/* Modal: Seller Proposes Amount */}
      <AnimatePresence>
        {showProposeModal && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white border border-gray-200 rounded-2xl max-w-md w-full p-5 shadow-2xl text-gray-900 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                <div className="flex items-center gap-2">
                  <FiFileText className="text-red-500" />
                  <h3 className="text-sm font-bold">Propose Transaction Amount</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowProposeModal(false)}
                  className="text-gray-500 hover:text-gray-900"
                >
                  <FiX />
                </button>
              </div>

              <form onSubmit={handleProposeSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Product from your catalogue *
                  </label>
                  <select
                    required
                    value={formProductId}
                    onChange={(e) => {
                      const picked = vendorProducts.find((pr) => String(pr._id || pr.id) === e.target.value);
                      setFormProductId(e.target.value);
                      if (picked) {
                        setFormName(picked.name || "");
                        if (!formUnitPrice && picked.price) setFormUnitPrice(String(picked.price));
                      }
                    }}
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                  >
                    <option value="">Select the product this offer is for…</option>
                    {vendorProducts.map((pr) => (
                      <option key={pr._id || pr.id} value={pr._id || pr.id}>{pr.name}</option>
                    ))}
                  </select>
                  <p className="text-[11px] text-gray-500 mt-1">
                    The buyer pays through the platform at exactly the amount you agree here.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Variant / SKU (Optional)
                    </label>
                    <input
                      type="text"
                      value={formVariant}
                      onChange={(e) => setFormVariant(e.target.value)}
                      placeholder="e.g. Size M, Navy"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Quantity *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      value={formQty}
                      onChange={(e) => setFormQty(e.target.value)}
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Unit Price (₹) *
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      step="any"
                      value={formUnitPrice}
                      onChange={(e) => setFormUnitPrice(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Discount (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formDiscount}
                      onChange={(e) => setFormDiscount(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      GST ({previewGstRate}%)
                    </label>
                    <div
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-700"
                      title="Calculated automatically from the product's GST rate"
                    >
                      ₹{calculatedTax.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </div>
                    <p className="text-[11px] text-gray-500 mt-1">Auto-calculated from the product's GST rate.</p>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">
                      Delivery Charge (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step="any"
                      value={formDelivery}
                      onChange={(e) => setFormDelivery(e.target.value)}
                      placeholder="0.00"
                      className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Special Notes / Inclusions (Optional)
                  </label>
                  <input
                    type="text"
                    value={formNotes}
                    onChange={(e) => setFormNotes(e.target.value)}
                    placeholder="e.g. Includes premium gift packaging"
                    className="w-full bg-white border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>

                {discountTooHigh && (
                  <p className="text-xs text-rose-600">
                    Discount cannot be more than the product amount (₹{calculatedSubtotal.toLocaleString("en-IN")}).
                  </p>
                )}

                {/* Calculation summary */}
                <div className="p-3 bg-white rounded-xl border border-gray-200 text-xs flex justify-between items-center">
                  <span className="text-gray-500">Calculated Final Amount:</span>
                  <span className="text-lg font-extrabold text-[#7B0A0A]">
                    ₹{inr(Math.max(0, calculatedTotal))}
                  </span>
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowProposeModal(false)}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold border border-gray-200 text-gray-700 hover:bg-gray-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || calculatedTotal <= 0 || discountTooHigh}
                    className="flex-1 py-2 rounded-xl text-xs font-bold bg-[#7B0A0A] hover:bg-[#AE020B] text-white shadow-md disabled:opacity-50"
                  >
                    Send Proposal
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal: Customer Declines Proposal */}
      <AnimatePresence>
        {showDeclineModal && (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white border border-gray-200 rounded-2xl max-w-sm w-full p-5 shadow-2xl text-gray-900 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-gray-200 pb-3">
                <div className="flex items-center gap-2">
                  <FiAlertCircle className="text-rose-500" />
                  <h3 className="text-sm font-bold">Decline Proposed Amount</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDeclineModal(false)}
                  className="text-gray-500 hover:text-gray-900"
                >
                  <FiX />
                </button>
              </div>

              <form onSubmit={handleConfirmDecline} className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">
                    Reason for declining (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={declineReason}
                    onChange={(e) => setDeclineReason(e.target.value)}
                    placeholder="e.g. Price is higher than expected, requested ₹1200 instead..."
                    className="w-full bg-white border border-gray-200 rounded-xl p-2.5 text-xs text-gray-900 focus:outline-none focus:ring-2 focus:ring-rose-500 resize-none"
                  />
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowDeclineModal(false)}
                    className="flex-1 py-2 rounded-xl text-xs font-semibold border border-gray-200 text-gray-700 hover:bg-gray-100"
                  >
                    Back
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex-1 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-md disabled:opacity-50"
                  >
                    Confirm Decline
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default TransactionBox;
