import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FiCopy, FiTag } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../../../shared/utils/api";
import { formatPrice } from "../../../shared/utils/helpers";

const discountLabel = (c) => {
  if (c.type === "percentage") return `${c.value}% OFF`;
  if (c.type === "fixed") return `${formatPrice(c.value)} OFF`;
  return "Free Shipping";
};

const formatDay = (date) =>
  new Date(date).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

// The promo codes this customer can use right now, straight from the server.
const MyCoupons = () => {
  const [coupons, setCoupons] = useState([]);
  const [status, setStatus] = useState("loading");

  const load = useCallback(async () => {
    setStatus("loading");
    try {
      const response = await api.get("/coupons/available", { skipErrorToast: true });
      const payload = response?.data ?? response;
      setCoupons(Array.isArray(payload) ? payload : []);
      setStatus("ready");
    } catch {
      setStatus("error");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const copy = async (code) => {
    try {
      await navigator.clipboard.writeText(code);
      toast.success(`Coupon ${code} copied`);
    } catch {
      toast.success(`Coupon: ${code}`);
    }
  };

  if (status === "loading") {
    return <p className="text-sm text-gray-500 text-center py-12">Loading your coupons...</p>;
  }

  if (status === "error") {
    return (
      <div className="text-center py-12 rounded-2xl border border-gray-200 p-6">
        <p className="text-sm text-gray-500 mb-3">Could not load your coupons.</p>
        <button type="button" onClick={load} className="text-sm font-bold text-[#7B0A0A] hover:underline">
          Try again
        </button>
      </div>
    );
  }

  if (!coupons.length) {
    return (
      <div className="text-center py-12 rounded-2xl border border-gray-200 p-6">
        <p className="text-sm text-gray-500 mb-3">No coupons are available right now.</p>
        <Link to="/offers" className="text-sm font-bold text-[#7B0A0A] hover:underline">
          See products on offer
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {coupons.map((coupon) => (
          <div key={coupon._id || coupon.code} className="rounded-2xl border border-gray-200 bg-white p-4 shadow-xs">
            <div className="flex items-center gap-2 text-[#7B0A0A]">
              <FiTag />
              <span className="text-base font-black">{discountLabel(coupon)}</span>
            </div>
            {coupon.name && <p className="text-sm font-bold text-gray-800 mt-1">{coupon.name}</p>}
            <div className="text-xs text-gray-500 mt-1 space-y-0.5">
              {coupon.minOrderValue > 0 && <p>Minimum order: {formatPrice(coupon.minOrderValue)}</p>}
              {coupon.type === "percentage" && coupon.maxDiscount > 0 && (
                <p>Maximum discount: {formatPrice(coupon.maxDiscount)}</p>
              )}
              <p>{coupon.expiresAt ? `Valid till ${formatDay(coupon.expiresAt)}` : "No expiry date"}</p>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-2">
              <span className="text-sm font-bold text-gray-800 tracking-wider">{coupon.code}</span>
              <button
                type="button"
                onClick={() => copy(coupon.code)}
                className="flex items-center gap-1 text-xs font-bold text-[#7B0A0A] hover:underline"
              >
                <FiCopy /> Copy
              </button>
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-gray-500">Enter the code at checkout to get the discount.</p>
    </div>
  );
};

export default MyCoupons;
