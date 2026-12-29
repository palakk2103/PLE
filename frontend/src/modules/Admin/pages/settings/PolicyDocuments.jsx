import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { FiExternalLink, FiFileText, FiRotateCcw, FiSave } from "react-icons/fi";
import toast from "react-hot-toast";
import api from "../../../../shared/utils/api";
import defaults from "../../data/policyDefaults.json";

const GROUPS = [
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
    label: "Everyone",
    items: [
      { slug: "execution-acceptance", name: "Execution & Acceptance", view: "/execution-acceptance-policy" },
      { slug: "trademark", name: "Trademark & IP", view: "/legal/trademark" },
      { slug: "cookie", name: "Cookie Policy", view: "/legal/cookie" },
    ],
  },
];

const ALL = GROUPS.flatMap((g) => g.items);

const PolicyDocuments = () => {
  const [saved, setSaved] = useState(null); // slug -> { edited, title, body, updatedAt }
  const [loadError, setLoadError] = useState("");
  const [slug, setSlug] = useState(ALL[0].slug);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get("/admin/policy-documents")
      .then((res) => {
        const list = res?.data ?? res;
        setSaved(Object.fromEntries(list.map((d) => [d.slug, d])));
      })
      .catch((e) => setLoadError(e?.message || "Could not load the policies."));
  }, []);

  const published = useMemo(() => {
    const doc = saved?.[slug];
    return doc?.edited ? { title: doc.title, body: doc.body } : defaults[slug];
  }, [saved, slug]);

  useEffect(() => {
    setTitle(published.title);
    setBody(published.body);
  }, [published]);

  const dirty = title !== published.title || body !== published.body;
  const current = ALL.find((d) => d.slug === slug);
  const edited = Boolean(saved?.[slug]?.edited);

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
      const res = await api.put(`/admin/policy-documents/${slug}`, { title, body });
      const doc = res?.data ?? res;
      setSaved((all) => ({ ...all, [slug]: doc }));
      toast.success("Published. Customers will see the new text.");
    } catch {
      /* the API client shows the error */
    } finally {
      setBusy(false);
    }
  };

  const restore = async () => {
    if (!window.confirm(`Remove your version of "${current.name}" and show the original text again?`)) return;
    setBusy(true);
    try {
      await api.delete(`/admin/policy-documents/${slug}`);
      setSaved((all) => ({ ...all, [slug]: { slug, edited: false } }));
      toast.success("Original text restored.");
    } catch {
      /* the API client shows the error */
    } finally {
      setBusy(false);
    }
  };

  if (loadError) return <p className="text-sm text-red-600">{loadError}</p>;
  if (!saved) return <p className="text-sm text-gray-500">Loading policies...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-gray-800 mb-2">Policies</h1>
        <p className="text-sm sm:text-base text-gray-600">
          Change the policy text shown on the website and in the customer app.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-6 items-start">
        <nav className="bg-white rounded-xl border border-gray-200 p-3 space-y-4">
          {GROUPS.map((group) => (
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
                  <span>{item.name}</span>
                  {saved[item.slug]?.edited && (
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${item.slug === slug ? "bg-white/20" : "bg-green-100 text-green-700"}`}>
                      Edited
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
                <FiFileText className="text-[#7B0A0A]" /> {current.name}
              </h2>
              <p className="text-xs text-gray-500 mt-1" data-testid="policy-status">
                {edited
                  ? `Your version, published on ${new Date(saved[slug].updatedAt).toLocaleString("en-IN")}`
                  : "Original text (not edited yet)"}
              </p>
            </div>
            <Link to={current.view} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 text-sm font-semibold text-[#7B0A0A] hover:underline">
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
                onClick={() => { setTitle(published.title); setBody(published.body); }}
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
                <FiRotateCcw /> Restore original
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PolicyDocuments;
