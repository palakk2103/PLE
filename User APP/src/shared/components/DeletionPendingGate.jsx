import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuthStore } from '../store/authStore';
import { performUserLogout } from '../utils/userLogout';
import { openUrl } from '../../router';
import { navigationRef } from '../../router/AppNavigator';
import { Text } from '../../kit/Text';

// Port of the web's shared/components/DeletionPendingGate.jsx. Pages a customer may still use while
// their deletion request is under review: past orders, returns, support and the policies.
const ALLOWED = [
  /^\/(login|forgot-password|reset-password)$/,
  /^\/(orders|track-order|returns|help-support|support|support-tickets|support-chat)(\/|$)/,
  /^\/(portal\/policies|legal|privacy|terms|user-agreement|cookie|return-policy|warranty|shipping|business-onboarding|execution)/,
];

const usePathname = () => {
  const [pathname, setPathname] = useState(window.location.pathname);
  useEffect(() => navigationRef.addListener('state', () => {
    // After AppNavigator's own onStateChange has recorded the new URL.
    setTimeout(() => setPathname(window.location.pathname), 0);
  }), []);
  return pathname;
};

export default function DeletionPendingGate() {
  const pathname = usePathname();
  const userId = useAuthStore((s) => (s.isAuthenticated && s.user?.role === 'customer' ? s.user.id || s.user._id : null));
  const [request, setRequest] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRequest(null);
    if (!userId) return undefined;
    let alive = true;
    api.get('/user/account-deletion-request/status', { silent: true, skipErrorToast: true })
      .then((res) => {
        if (alive && res?.data?.deletionStatus === 'PENDING') setRequest(res.data.request || {});
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [userId]);

  if (!userId || !request || ALLOWED.some((re) => re.test(pathname))) return null;

  const cancel = async () => {
    setBusy(true);
    try {
      await api.post('/user/account-deletion-request/cancel');
      setRequest(null);
      toast.success('Deletion request cancelled. Your account is active again.');
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to cancel the request');
    } finally {
      setBusy(false);
    }
  };

  const submitted = request.createdAt ? new Date(request.createdAt).toLocaleDateString('en-IN') : null;
  const button = 'w-full py-3 rounded-xl items-center';

  return (
    <View className="absolute inset-0 bg-gray-50" style={{ zIndex: 50 }}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 16 }}>
        <View className="bg-white rounded-2xl border border-gray-200 p-6">
          <Text className="text-xl font-bold text-gray-900 text-center mb-2">Account deletion request under review</Text>
          <Text className="text-sm text-gray-600 text-center mb-4">
            The Company is reviewing your request and will email you the decision. Shopping is paused until then. If you want to keep your account, cancel the request.
          </Text>
          <View className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-5 gap-1">
            <Text className="text-sm text-amber-900">Status: Under review</Text>
            {submitted ? <Text className="text-sm text-amber-900">Submitted on: {submitted}</Text> : null}
            {request.reason ? <Text className="text-sm text-amber-900">Reason: {request.reason}</Text> : null}
          </View>
          <View className="gap-2">
            <Pressable onPress={cancel} disabled={busy} className={`${button} bg-[#7B0A0A] ${busy ? 'opacity-50' : ''}`}>
              <Text className="font-semibold text-white">{busy ? 'Cancelling...' : 'Cancel deletion request'}</Text>
            </Pressable>
            <Pressable onPress={() => openUrl('/orders')} className={`${button} bg-gray-100`}>
              <Text className="font-semibold text-gray-800">My orders</Text>
            </Pressable>
            <Pressable onPress={() => openUrl('/help-support')} className={`${button} bg-gray-100`}>
              <Text className="font-semibold text-gray-800">Help & Support</Text>
            </Pressable>
            <Pressable onPress={() => performUserLogout('/')} className={button}>
              <Text className="font-semibold text-gray-600">Sign out</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
