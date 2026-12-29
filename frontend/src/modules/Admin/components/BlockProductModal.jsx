import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import { blockProduct, unblockProduct } from "../services/adminService";

const QUICK_REASONS = [
  "Description is not clear",
  "Specifications are wrong or incomplete",
  "Images are wrong or low quality",
  "Price looks incorrect",
  "Wrong category or brand",
  "Suspected fake or prohibited item",
];

/** Block (with a reason), change the reason of, or unblock one product. Closed while `product` is null. */
const BlockProductModal = ({ product, onClose, onDone }) => {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const isBlocked = !!product?.adminBlock?.isBlocked;

  useEffect(() => {
    setReason(product?.adminBlock?.isBlocked ? product.adminBlock.reason || "" : "");
  }, [product]);

  if (!product) return null;
  const id = product._id || product.id;

  const run = async (action) => {
    if (action === "block" && reason.trim().length < 5) {
      toast.error("Please write the reason for blocking this product.");
      return;
    }
    setBusy(true);
    try {
      const res = action === "block" ? await blockProduct(id, reason.trim()) : await unblockProduct(id);
      toast.success(action === "unblock" ? "Product unblocked" : isBlocked ? "Block reason updated" : "Product blocked");
      onDone?.((res?.data ?? res)?.adminBlock);
      onClose();
    } catch {
      // The api interceptor shows the server's message.
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => { e.stopPropagation(); if (!busy) onClose(); }}>
      <div
        role="dialog"
        aria-label={isBlocked ? "Blocked product" : "Block product"}
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between p-5 border-b border-gray-100">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-gray-800">{isBlocked ? "This product is blocked" : "Block this product"}</h3>
            <p className="text-sm text-gray-500 mt-0.5 break-words">{product.name}</p>
          </div>
          <button type="button" onClick={onClose} disabled={busy} aria-label="Close" className="p-2 rounded-lg hover:bg-gray-100 text-gray-500">
            <FiX />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
            While blocked, customers cannot see or buy this product. The vendor will see the reason below
            and cannot unblock it themselves. Orders already placed are not affected.
          </p>
          {isBlocked && product.adminBlock.blockedAt && (
            <p className="text-xs text-gray-500">
              Blocked on {new Date(product.adminBlock.blockedAt).toLocaleString("en-IN")}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {QUICK_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setReason(r)}
                className="text-xs px-3 py-1.5 rounded-full border border-gray-200 bg-gray-50 hover:bg-gray-100 text-gray-700">
                {r}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="text-sm font-semibold text-gray-700">Reason (the vendor will see this) *</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={4}
              maxLength={1000}
              placeholder="Example: RAM is 8GB but the listing says 16GB. Please correct the specifications."
              className="mt-1 w-full px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
            <span className="block text-right text-[11px] text-gray-400">{reason.length}/1000</span>
          </label>
        </div>

        <div className="flex flex-wrap justify-end gap-2 p-5 pt-0">
          <button type="button" onClick={onClose} disabled={busy} className="px-4 py-2 text-sm font-semibold rounded-lg border border-gray-300 hover:bg-gray-50 disabled:opacity-50">
            Cancel
          </button>
          {isBlocked && (
            <button type="button" onClick={() => run("unblock")} disabled={busy} className="px-4 py-2 text-sm font-semibold rounded-lg bg-green-600 text-white hover:bg-green-700 disabled:opacity-50">
              Unblock product
            </button>
          )}
          <button type="button" onClick={() => run("block")} disabled={busy || reason.trim().length < 5} className="px-4 py-2 text-sm font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 disabled:opacity-50">
            {isBlocked ? "Update reason" : "Block product"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};

export default BlockProductModal;
