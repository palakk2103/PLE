import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "../../utils/api";

/**
 * SourceNow legal wording (Procurement Requirements §12.2): the disclosure, cancellation policy and
 * obligations shown before confirmation. Saved as a new version; confirmed transactions keep the
 * wording that was shown to them. Only a super admin can save (enforced by the API).
 */
const FIELDS = [
  ["disclosureText", "Disclosure shown before confirming", 4],
  ["cancellationPolicy", "Cancellation policy", 4],
  ["customerObligation", "Customer obligation", 2],
  ["vendorObligation", "Vendor obligation", 2],
  ["legalReviewNote", "Legal review note (shown in small print)", 2],
];

const TermsEditor = ({ onClose }) => {
  const [terms, setTerms] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api.get("/admin/sourcenow/terms").then((res) => setTerms(res.data)).catch((err) => toast.error(err?.message || "Could not load the terms."));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await api.put("/admin/sourcenow/terms", Object.fromEntries(FIELDS.map(([k]) => [k, terms[k]])));
      setTerms(res.data);
      toast.success(`Saved as version ${res.data.version}.`);
    } catch (err) {
      toast.error(err?.message || "Could not save the terms.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-white rounded-3xl p-6 shadow-2xl max-w-2xl w-full space-y-4" data-testid="terms-editor">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-black text-gray-800">SourceNow terms &amp; legal wording</h2>
          <p className="text-xs text-gray-500 font-medium">
            {terms ? `Current version ${terms.version}${terms.updatedAt ? ` · updated ${new Date(terms.updatedAt).toLocaleString("en-IN")}` : ""}` : "Loading…"}.
            {" "}Changes apply to transactions confirmed from now on; confirmed ones keep their wording.
          </p>
        </div>
        <button onClick={onClose} className="px-3 py-1.5 rounded-xl border text-xs font-bold">Close</button>
      </div>
      {terms && FIELDS.map(([k, label, rows]) => (
        <label key={k} className="block space-y-1">
          <span className="text-xs font-bold text-gray-600">{label}</span>
          <textarea data-testid={`terms-${k}`} rows={rows} value={terms[k] || ""} onChange={(e) => setTerms((t) => ({ ...t, [k]: e.target.value }))}
            className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-200" />
        </label>
      ))}
      <button data-testid="terms-save" disabled={!terms || saving} onClick={save} className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-sm font-black disabled:opacity-50">
        {saving ? "Saving…" : "Save new version"}
      </button>
    </div>
  );
};

export default TermsEditor;
