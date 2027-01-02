import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiExternalLink, FiFileText, FiPlus, FiRotateCcw, FiSave, FiTrash2, FiX } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../../../../shared/utils/api";
import defaults from "../../data/policyDefaults.json";

const BASE_GROUPS = [
  {
    label: "Retail customers",
    items: [
      { slug: "terms", name: "Terms & Conditions", view: "/legal/terms" },
      { slug: "privacy", name: "Privacy Policy (retail and business)", view: "/privacy-policy" },
      { slug: "user-agreement", name: "User Agreement", view: "/legal/user-agreement" },
      { slug: "return-policy", name: "Return, Refund & Cancellation", view: "/portal/policies/b2c?policy=return-policy" },
      { slug: "shipping-policy", name: "Shipping & Delivery", view: "/portal/policies/b2c?policy=shipping-policy" },
      { slug: "warranty-policy", name: "Warranty", view: "/portal/policies/b2c?policy=warranty-policy" },
    ],
  },
  {
    label: "Business customers",
    items: [
      { slug: "business-terms", name: "Business Terms & Conditions", view: "/legal/business-terms" },
      { slug: "business-user-agreement", name: "Business User Agreement", view: "/portal/policies/b2b?policy=user-agreement" },
      { slug: "business-onboarding", name: "Business Onboarding", view: "/business-onboarding-policy" },
      { slug: "business-return-policy", name: "Business Return & Cancellation", view: "/portal/policies/b2b?policy=return-policy" },
      { slug: "business-shipping-policy", name: "Business Shipping & Delivery", view: "/portal/policies/b2b?policy=shipping-policy" },
      { slug: "business-warranty-policy", name: "Business Warranty", view: "/portal/policies/b2b?policy=warranty-policy" },
    ],
  },
  {
    label: "Vendors",
    items: [
      { slug: "vendor-terms", name: "Vendor Terms & Conditions", view: "/legal/policy/vendor-terms" },
      { slug: "vendor-onboarding", name: "Vendor Onboarding & KYC Policy", view: "/legal/policy/vendor-onboarding" },
      { slug: "vendor-qmf-billing", name: "Vendor QMF & Billing Policy", view: "/legal/policy/vendor-qmf-billing" },
      { slug: "vendor-payout", name: "Vendor Payout Policy", view: "/legal/policy/vendor-payout" },
      { slug: "vendor-return-payout", name: "Vendor Return & Payout Policy", view: "/legal/policy/vendor-return-payout" },
    ],
  },
  {
    label: "Everyone",
    items: [
      { slug: "execution-acceptance", name: "Execution & Acceptance", view: "/execution-acceptance-policy" },
      { slug: "trademark", name: "Trademark & IP", view: "/legal/trademark" },
      { slug: "cookie", name: "Cookie Policy", view: "/legal/cookie" },
    ],
  },
];

const BUILT_IN_ITEMS = BASE_GROUPS.flatMap((g) => g.items);

const VENDOR_FALLBACK_DEFAULTS = {
  "vendor-terms": {
    title: "Vendor Terms & Conditions",
    body: "## Overview\nVendor Terms & Conditions governing sellers on Peoples League of Electronics Private Limited.",
  },
  "vendor-onboarding": {
    title: "Vendor Onboarding & KYC Policy",
    body: "## Overview\nRequirements for vendor registration, GST verification, BAS/CAS brand & category authorization, and Board of Authorisation (MX-BA) onboarding.",
  },
  "vendor-qmf-billing": {
    title: "Vendor QMF & Billing Policy",
    body: "## Overview\nQuarterly Maintenance Fee (QMF), CNS & SourceNow usage fees, ARC, e-NACH mandate, and instalment terms for vendors.",
  },
  "vendor-payout": {
    title: "Vendor Payout Policy",
    body: "## When PLE processes your payout\nThe delivery date is day one of the seven-calendar-day buyer return and refund period. It ends at the end of day seven in IST. PLE must process eligible amounts within the following 72 hours. For delivery on 1 January, the return window ends on 7 January and the processing deadline is the end of 10 January. No payout request is needed.\n\n## Your settlement\nThe breakdown shows gross value, recorded gateway charges, contractual deductions, refunds, holds and net payable. QMF is not deducted from individual payouts unless separately authorised under the applicable billing and collection framework. An approved refund reduces the relevant amount. Undisputed eligible amounts remain payable.\n\n## Confirming payment\nPLE initiation and provider processing are separate from bank credit. Paid means the credit was confirmed or reconciled. You can track the deadline, reasons for holds and settlement history in Payouts & Settlements.",
  },
  "vendor-return-payout": {
    title: "Vendor Return & Payout Policy",
    body: "## Overview\nB2C & B2B return handling, pre-dispatch evidence, 32-hour dispute window, and vendor payout settlement policy.",
  },
};

const PolicyDocuments = () => {
  const [saved, setSaved] = useState(null); // slug -> { edited, isCustom, group, title, body, updatedAt }
  const [loadError, setLoadError] = useState("");
  const [slug, setSlug] = useState(BUILT_IN_ITEMS[0].slug);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  // Add Policy modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newGroup, setNewGroup] = useState("Vendors");
  const [newSlug, setNewSlug] = useState("");
  const [newBody, setNewBody] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api.get("/admin/policy-documents")
      .then((res) => {
        const list = res?.data ?? res ?? [];
        setSaved(Object.fromEntries(list.map((d) => [d.slug, d])));
      })
      .catch((e) => setLoadError(e?.message || "Could not load the policies."));
  }, []);

  const groups = useMemo(() => {
    if (!saved) return BASE_GROUPS;
    const customDocs = Object.values(saved).filter((d) => d?.isCustom);
    return BASE_GROUPS.map((g) => ({
      ...g,
      items: [
        ...g.items,
        ...customDocs
          .filter((c) => (c.group || "Vendors") === g.label)
          .map((c) => ({
            slug: c.slug,
            name: c.title || c.slug,
            view: `/legal/policy/${c.slug}`,
            isCustom: true,
          })),
      ],
    }));
  }, [saved]);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  const published = useMemo(() => {
    const doc = saved?.[slug];
    if (doc?.edited) return { title: doc.title, body: doc.body };
    return defaults[slug] || VENDOR_FALLBACK_DEFAULTS[slug] || { title: "", body: "" };
  }, [saved, slug]);

  useEffect(() => {
    setTitle(published.title || "");
    setBody(published.body || "");
  }, [published]);

  const dirty = title !== (published.title || "") || body !== (published.body || "");
  const current = allItems.find((d) => d.slug === slug) || allItems[0];
  const edited = Boolean(saved?.[slug]?.edited);
  const isCustom = Boolean(saved?.[slug]?.isCustom || current?.isCustom);

  const select = (next) => {
    if (next === slug) return;
    if (dirty && !window.confirm("You have changes that are not published. Leave them?")) return;
    setSlug(next);
  };

  const publish = async () => {
    if (!title.trim()) return toast.error("Please enter the policy title.");
    if (!body.trim()) return toast.error("Please enter the policy text.");
    setBusy(true);
    try {
      const res = await api.put(`/admin/policy-documents/${slug}`, {
        title,
        body,
        ...(saved?.[slug]?.group ? { group: saved[slug].group } : {}),
      });
      const doc = res?.data ?? res;
      setSaved((all) => ({ ...all, [slug]: doc }));
      toast.success("Published. Users and vendors will see the new text.");
    } catch {
      /* the API client shows the error */
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    const promptMsg = isCustom
      ? `Delete custom policy "${current.name}" permanently?`
      : `Remove your version of "${current.name}" and show the original text again?`;
    if (!window.confirm(promptMsg)) return;
    setBusy(true);
    try {
      await api.delete(`/admin/policy-documents/${slug}`);
      if (isCustom) {
        setSaved((all) => {
          const next = { ...all };
          delete next[slug];
          return next;
        });
        setSlug(BUILT_IN_ITEMS[0].slug);
        toast.success("Custom policy deleted.");
      } else {
        setSaved((all) => ({ ...all, [slug]: { slug, edited: false, isCustom: false } }));
        toast.success("Original text restored.");
      }
    } catch {
      /* the API client shows the error */
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePolicy = async (e) => {
    e.preventDefault();
    if (!newTitle.trim()) return toast.error("Please enter the policy title.");
    setCreating(true);
    try {
      const res = await api.post("/admin/policy-documents", {
        title: newTitle.trim(),
        group: newGroup,
        slug: newSlug.trim(),
        body: newBody,
      });
      const created = res?.data ?? res;
      setSaved((all) => ({ ...all, [created.slug]: created }));
      setSlug(created.slug);
      setShowAddModal(false);
      setNewTitle("");
      setNewSlug("");
      setNewBody("");
      toast.success(`Policy "${created.title}" added under ${created.group}.`);
    } catch {
      /* the API client shows the error */
    } finally {
      setCreating(false);
    }
  };

  if (loadError) return <p className="text-sm text-red-600">{loadError}</p>;
  if (!saved) return <p className="text-sm text-gray-500">Loading policies...</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-1">Policies</h1>
          <p className="text-sm sm:text-base text-gray-600">
            Manage retail, business, vendor, and custom policies shown on the website and apps.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          data-testid="add-policy-btn"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#7B0A0A] text-white text-sm font-semibold hover:bg-[#5e0808]"
        >
          <FiPlus /> Add Policy
        </button>
      </div>

      {showAddModal && (
        <form
          onSubmit={handleCreatePolicy}
          className="bg-white rounded-xl border border-gray-200 p-5 space-y-4 shadow-sm"
          data-testid="add-policy-form"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-gray-800">Add New Policy</h2>
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="text-gray-400 hover:text-gray-600"
            >
              <FiX className="w-5 h-5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <label className="block">
              <span className="block text-xs font-semibold text-gray-700 mb-1">Policy Title *</span>
              <input
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Vendor SLA Policy"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                required
              />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-gray-700 mb-1">Section / Group *</span>
              <select
                value={newGroup}
                onChange={(e) => setNewGroup(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              >
                <option value="Vendors">Vendors</option>
                <option value="Retail customers">Retail customers</option>
                <option value="Business customers">Business customers</option>
                <option value="Everyone">Everyone</option>
              </select>
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-gray-700 mb-1">URL Slug (optional)</span>
              <input
                value={newSlug}
                onChange={(e) => setNewSlug(e.target.value)}
                placeholder="auto-generated-from-title"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </label>
          </div>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-700 mb-1">
              Initial Policy Text (optional — you can fill or edit this later)
            </span>
            <textarea
              value={newBody}
              onChange={(e) => setNewBody(e.target.value)}
              rows={4}
              placeholder="## Overview&#10;Enter policy details or leave blank to fill later..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddModal(false)}
              className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-[#7B0A0A] text-white text-sm font-semibold disabled:opacity-50"
            >
              {creating ? "Creating..." : "Create Policy"}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
        <nav className="bg-white rounded-xl border border-gray-200 p-3 space-y-4">
          {groups.map((group) => (
            <div key={group.label}>
              <p className="px-2 mb-1 text-[11px] font-bold uppercase tracking-wider text-gray-400">{group.label}</p>
              {group.items.map((item) => (
                <button
                  key={item.slug}
                  type="button"
                  disabled={busy}
                  onClick={() => select(item.slug)}
                  data-testid={`policy-item-${item.slug}`}
                  className={`w-full flex items-center justify-between gap-2 text-left px-3 py-2 rounded-lg text-sm font-medium ${
                    item.slug === slug ? "bg-[#7B0A0A] text-white" : "text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  <span className="truncate">{item.name}</span>
                  {saved[item.slug]?.edited && (
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${item.slug === slug ? "bg-white/20" : "bg-green-100 text-green-700"}`}>
                      {saved[item.slug]?.isCustom ? "Custom" : "Edited"}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <div className="bg-white rounded-xl border border-gray-200 p-4 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2">
                <FiFileText className="text-[#7B0A0A]" /> {current?.name || title}
              </h2>
              <p className="text-xs text-gray-500 mt-1" data-testid="policy-status">
                {edited
                  ? `Published on ${new Date(saved[slug].updatedAt).toLocaleString("en-IN")}`
                  : "Original / starter text (not edited yet)"}
              </p>
            </div>
            <Link to={current?.view || `/legal/policy/${slug}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold text-[#7B0A0A] hover:underline">
              View on website <FiExternalLink />
            </Link>
          </div>

          <label className="block">
            <span className="block text-sm font-semibold text-gray-700 mb-1">Title</span>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={200}
              data-testid="policy-title"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#7B0A0A]/30"
            />
          </label>

          <label className="block">
            <span className="block text-sm font-semibold text-gray-700 mb-1">Policy text</span>
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value)}
              data-testid="policy-body"
              className="w-full h-[55vh] min-h-[280px] px-3 py-2 border border-gray-300 rounded-lg text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#7B0A0A]/30"
            />
            <span className="block text-xs text-gray-500 mt-1">
              Start a line with <b>##</b> and a space to make it a section heading. Start a line with <b>-</b> or <b>•</b> to make it a bullet point. Text above the first heading is shown as the introduction.
            </span>
          </label>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              onClick={publish}
              disabled={busy || (!dirty && edited)}
              data-testid="policy-publish"
              className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#7B0A0A] text-white text-sm font-semibold disabled:opacity-50"
            >
              <FiSave /> {busy ? "Saving..." : "Save & Publish"}
            </button>
            {dirty && (
              <button
                type="button"
                disabled={busy}
                onClick={() => { setTitle(published.title || ""); setBody(published.body || ""); }}
                className="px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700"
              >
                Discard changes
              </button>
            )}
            {edited && (
              <button
                type="button"
                onClick={restore}
                disabled={busy}
                data-testid="policy-restore"
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 sm:ml-auto"
              >
                {isCustom ? <><FiTrash2 /> Delete policy</> : <><FiRotateCcw /> Restore original</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PolicyDocuments;
