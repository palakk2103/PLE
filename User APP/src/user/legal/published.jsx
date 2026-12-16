import { useEffect, useState } from 'react';
import { View } from 'react-native';
import api from '../../shared/utils/api';
import { useIsB2BUser } from './LegalDoc';

/**
 * The text the Admin published for a policy document. `doc` is null while the built-in text
 * applies (nothing published, or the request failed); `loading` is true until that is known.
 * Port of UserApp/components/EditablePolicy.jsx on the web.
 */
export function usePublishedPolicy(slug) {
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
}

/** Document shown for an entry of the Policies Hub (/portal/policies/b2c|b2b?policy=<id>). */
export function hubPolicySlug(portal, id) {
  if (id === 'about-us') return null;
  if (portal !== 'b2b') return id;
  return {
    'user-agreement': 'business-user-agreement',
    'return-policy': 'business-return-policy',
    'shipping-policy': 'business-shipping-policy',
    'warranty-policy': 'business-warranty-policy',
  }[id] || id;
}

/** Wraps a policy screen: the Admin's published text when there is one, otherwise the screen as it is. */
export function editable({ slug, b2bSlug }, Builtin) {
  function EditablePolicyScreen() {
    const b2b = useIsB2BUser();
    const { loading, doc } = usePublishedPolicy(b2b && b2bSlug ? b2bSlug : slug);
    if (loading) return <View className="flex-1 bg-gray-50 dark:bg-zinc-950" />;
    if (doc) {
      const { LegalPage } = require('./LegalPage');
      return <LegalPage document={doc} />;
    }
    return <Builtin />;
  }
  return EditablePolicyScreen;
}
