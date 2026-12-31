import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import api from "../../../shared/utils/api";
import { useAuthStore } from "../../../shared/store/authStore";
import { useB2bStore } from "../../../shared/store/b2bStore";
import { useBusinessBuyer } from "../hooks/useBusinessBuyer";
import LegalPage from "../pages/LegalPage";

/**
 * The text the Admin published for a policy document. `doc` is null while the built-in text
 * applies (nothing published, or the request failed); `loading` is true until that is known.
 */
export const usePublishedPolicy = (slug) => {
  const [state, setState] = useState({ slug: null, doc: null });
  useEffect(() => {
    if (!slug) return undefined;
    let cancelled = false;
    api.get(`/policy-documents/${slug}`)
      .then((res) => { if (!cancelled) setState({ slug, doc: res?.data ?? null }); })
      .catch(() => { if (!cancelled) setState({ slug, doc: null }); });
    return () => { cancelled = true; };
  }, [slug]);
  if (!slug) return { loading: false, doc: null };
  return state.slug === slug ? { loading: false, doc: state.doc } : { loading: true, doc: null };
};

/** Document shown for an entry of the Policies Hub (/portal/policies/b2c|b2b?policy=<id>). */
export const hubPolicySlug = (portal, id) => {
  if (id === "about-us") return null;
  if (portal !== "b2b") return id;
  return {
    "user-agreement": "business-user-agreement",
    "return-policy": "business-return-policy",
    "shipping-policy": "business-shipping-policy",
    "warranty-policy": "business-warranty-policy",
  }[id] || id;
};

const LEGAL_TYPES = ["terms", "privacy", "user-agreement", "trademark", "cookie", "business-terms"];

/**
 * Wraps a policy route: shows the Admin's published text when there is one, otherwise the page
 * as it is. `slug` is the retail document, `b2bSlug` the one business users get at the same URL.
 */
const EditablePolicy = ({ slug, b2bSlug, children }) => {
  const { type, slug: routeSlug } = useParams();
  const { isBusiness } = useBusinessBuyer();
  const user = useAuthStore((state) => state.user);
  const b2bUserRole = useB2bStore((state) => state.userRole);
  const isB2BUser = isBusiness || user?.role === "b2bAdmin" || user?.role === "b2bEmployee" || user?.isEmployee || b2bUserRole === "business_buyer";

  let resolved = isB2BUser && b2bSlug ? b2bSlug : slug;
  if (!resolved && routeSlug) resolved = routeSlug;
  if (!resolved && !b2bSlug && LEGAL_TYPES.includes(type)) resolved = type;

  const { loading, doc } = usePublishedPolicy(resolved);
  if (loading) return <div className="min-h-screen" aria-busy="true" />;
  if (doc) return <LegalPage document={doc} />;
  return children;
};

export default EditablePolicy;
