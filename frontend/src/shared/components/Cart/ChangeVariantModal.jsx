import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../../utils/api";
import { useCartStore } from "../../store/useStore";
import { buildCartItemFromWishlist } from "../../utils/wishlistCart";
import VariantSelector from "../Product/VariantSelector";

/** Lets the customer pick other options for a cart line without removing it first. */
const ChangeVariantModal = ({ item, onClose }) => {
  const changeVariant = useCartStore((state) => state.changeVariant);
  const [product, setProduct] = useState(null);
  const [selected, setSelected] = useState(item.variant || {});
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .get(`/products/${item.id}`)
      .then((res) => active && setProduct(res?.data ?? res))
      .catch(() => {
        if (!active) return;
        toast.error("This product is no longer available.");
        onClose();
      });
    return () => {
      active = false;
    };
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const variants = useMemo(
    () => (product ? { ...(product.variants || {}), defaultSelection: item.variant || {} } : null),
    [product] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const save = async () => {
    setIsSaving(true);
    try {
      const result = await buildCartItemFromWishlist({ id: item.id, name: item.name, image: item.image, variant: selected });
      if (result.needsVariant) {
        toast.error("Please select all the options.");
        return;
      }
      if (changeVariant(item, result.item)) {
        toast.success("Cart updated");
        onClose();
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || "Could not change the option.");
    } finally {
      setIsSaving(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[20000] flex items-end sm:items-center justify-center bg-black/50 p-3" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Change options"
        className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-zinc-900 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-4">
          <div>
            <h3 className="text-lg font-bold text-gray-900">Change options</h3>
            <p className="text-xs text-gray-500 line-clamp-2">{item.name}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-1.5 rounded-full hover:bg-gray-100 text-gray-500">
            <FiX />
          </button>
        </div>
        {variants ? (
          <VariantSelector variants={variants} onVariantChange={setSelected} currentPrice={product.price} />
        ) : (
          <p className="text-sm text-gray-500 py-6 text-center">Loading options…</p>
        )}
        <button
          type="button"
          onClick={save}
          disabled={!variants || isSaving}
          className="mt-5 w-full rounded-xl bg-[#7B0A0A] hover:bg-[#AE020B] text-white py-3 text-sm font-bold disabled:opacity-50"
        >
          {isSaving ? "Updating…" : "Update cart"}
        </button>
      </div>
    </div>,
    document.body
  );
};

export default ChangeVariantModal;
