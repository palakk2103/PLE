import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FiArrowLeft, FiShield, FiSend, FiInfo } from "react-icons/fi";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import api from "../../../../shared/utils/api";

const field = "w-full px-3 py-2.5 rounded-xl border border-gray-200 bg-white text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-indigo-500";
const label = "block text-[11px] font-black uppercase tracking-wider text-gray-500 mb-1.5";

/**
 * The Super Admin raises an RFQ on a B2B company's behalf for one vendor or one PLE shop.
 * It shows everywhere as "raised by Super Admin", goes to that vendor/shop, and replies come back here.
 */
const AdminRaiseRFQ = () => {
  const navigate = useNavigate();
  const [options, setOptions] = useState({ companies: [], vendors: [], shops: [] });
  const [products, setProducts] = useState([]);
  const [targetKind, setTargetKind] = useState("vendor");
  const [form, setForm] = useState({ companyId: "", targetId: "", productId: "", customProductName: "", title: "", quantity: "", targetPrice: "", expectedDeliveryDate: "", priority: "Medium", requirementDetails: "", message: "" });
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    api.get("/admin/rfq/create-options").then((res) => setOptions(res?.data || { companies: [], vendors: [], shops: [] })).catch(() => null);
  }, []);

  useEffect(() => {
    setProducts([]);
    set("productId", "");
    if (!form.targetId) return;
    const params = targetKind === "vendor" ? { vendorId: form.targetId } : { shopId: form.targetId };
    api.get("/admin/rfq/create-options/products", { params }).then((res) => setProducts(res?.data || [])).catch(() => null);
  }, [form.targetId, targetKind]);

  const targets = targetKind === "vendor"
    ? options.vendors.map((v) => ({ id: v._id, name: v.storeName || v.name }))
    : options.shops.map((s) => ({ id: s._id, name: s.name }));
  const targetName = targets.find((t) => t.id === form.targetId)?.name;
  const companyName = options.companies.find((c) => c._id === form.companyId)?.companyName;

  const submit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      const res = await api.post("/admin/rfq", {
        companyId: form.companyId,
        [targetKind === "vendor" ? "vendorId" : "shopId"]: form.targetId,
        productId: form.productId || undefined,
        customProductName: form.productId ? undefined : form.customProductName,
        title: form.title || undefined,
        quantity: Number(form.quantity),
        targetPrice: Number(form.targetPrice),
        expectedDeliveryDate: form.expectedDeliveryDate || undefined,
        priority: form.priority,
        requirementDetails: form.requirementDetails || undefined,
        message: form.message || undefined,
      });
      toast.success(res?.message || "RFQ raised.");
      navigate(`/ple-ops-desk/b2b-enquiries/${res?.data?._id}`);
    } catch {
      // The API client shows the server's reason.
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="max-w-[900px] mx-auto pb-12 space-y-5">
      <button onClick={() => navigate(-1)} className="flex items-center gap-2 text-sm font-semibold text-gray-500 hover:text-gray-900">
        <FiArrowLeft /> Back
      </button>
      <div>
        <h1 className="text-2xl font-black text-gray-900 tracking-tight flex items-center gap-2">
          <FiShield className="text-indigo-600" /> Raise RFQ for a vendor or shop
        </h1>
        <p className="text-sm text-gray-500 font-semibold mt-1">
          The RFQ is marked as raised by you (Super Admin), goes straight to the vendor or shop you choose, and their replies come back to you and the buyer company.
        </p>
      </div>

      <form onSubmit={submit} className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 space-y-5" data-testid="raise-rfq-form">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Buyer company</label>
            <select required value={form.companyId} onChange={(e) => set("companyId", e.target.value)} className={field} name="companyId">
              <option value="">Choose company...</option>
              {options.companies.map((c) => <option key={c._id} value={c._id}>{c.companyName}</option>)}
            </select>
          </div>
          <div>
            <label className={label}>Send to</label>
            <div className="flex gap-2">
              {[["vendor", "Vendor"], ["shop", "PLE shop"]].map(([k, l]) => (
                <button type="button" key={k} onClick={() => { setTargetKind(k); set("targetId", ""); }}
                  className={`px-3 py-2.5 rounded-xl text-xs font-bold border ${targetKind === k ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-200"}`}>{l}</button>
              ))}
              <select required value={form.targetId} onChange={(e) => set("targetId", e.target.value)} className={field} name="targetId">
                <option value="">Choose {targetKind === "vendor" ? "vendor" : "shop"}...</option>
                {targets.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className={label}>Product (from this {targetKind === "vendor" ? "vendor" : "shop"})</label>
            <select value={form.productId} onChange={(e) => set("productId", e.target.value)} className={field} disabled={!form.targetId} name="productId">
              <option value="">Custom item (type below)</option>
              {products.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
            </select>
          </div>
          {!form.productId && (
            <div>
              <label className={label}>Item name</label>
              <input required value={form.customProductName} onChange={(e) => set("customProductName", e.target.value)} className={field} placeholder="e.g. 24-port network switch" name="customProductName" />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <label className={label}>Quantity</label>
            <input required type="number" min="1" step="1" value={form.quantity} onChange={(e) => set("quantity", e.target.value)} className={field} name="quantity" />
          </div>
          <div>
            <label className={label}>Target price / unit (₹)</label>
            <input required type="number" min="1" step="0.01" value={form.targetPrice} onChange={(e) => set("targetPrice", e.target.value)} className={field} name="targetPrice" />
          </div>
          <div>
            <label className={label}>Needed by</label>
            <input type="date" value={form.expectedDeliveryDate} onChange={(e) => set("expectedDeliveryDate", e.target.value)} className={field} name="expectedDeliveryDate" />
          </div>
          <div>
            <label className={label}>Priority</label>
            <select value={form.priority} onChange={(e) => set("priority", e.target.value)} className={field}>
              {["Low", "Medium", "High"].map((p) => <option key={p}>{p}</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className={label}>Requirements</label>
          <textarea rows={3} value={form.requirementDetails} onChange={(e) => set("requirementDetails", e.target.value)} className={field} placeholder="Specifications, quality, packaging..." name="requirementDetails" />
        </div>
        <div>
          <label className={label}>Opening message to the {targetKind === "vendor" ? "vendor" : "shop"} (optional)</label>
          <textarea rows={2} value={form.message} onChange={(e) => set("message", e.target.value)} className={field} placeholder="Shown in the RFQ conversation under your name" name="message" />
        </div>

        {companyName && targetName && (
          <div className="flex items-start gap-2 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 font-semibold">
            <FiInfo className="mt-0.5 shrink-0" />
            <span>
              This RFQ will show as <b>raised by Super Admin</b> for <b>{companyName}</b> and go to <b>{targetName}</b>.
              {targetKind === "vendor" ? ` ${targetName}, ${companyName} and you will share one conversation.` : " You will quote for the shop as PLE."}
            </span>
          </div>
        )}

        <div className="flex justify-end">
          <button disabled={saving} className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold flex items-center gap-2 disabled:opacity-60 shadow-sm">
            <FiSend /> {saving ? "Raising..." : "Raise RFQ"}
          </button>
        </div>
      </form>
    </motion.div>
  );
};

export default AdminRaiseRFQ;
