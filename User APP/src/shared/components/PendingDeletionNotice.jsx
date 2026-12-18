import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../../kit/Text';
import api from '../utils/api';
import { useNavigate } from '../../router';

// The server refuses new orders while a deletion request is under review; say so before the customer
// reaches the pay button.
export default function PendingDeletionNotice({ enabled = true }) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [companyLocked, setCompanyLocked] = useState(false);

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    api.get('/user/account-deletion-request/status', { silent: true, skipErrorToast: true })
      .then((res) => {
        if (!alive) return;
        setPending(res?.data?.deletionStatus === 'PENDING');
        setCompanyLocked(Boolean(res?.data?.companyLocked));
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [enabled]);

  if (companyLocked) {
    return (
      <View className="p-4 rounded-xl border border-amber-300 bg-amber-50">
        <Text className="text-xs text-amber-900">Your company has requested to delete its account, so new purchases are paused. Please contact your company admin.</Text>
      </View>
    );
  }
  if (!pending) return null;
  return (
    <View className="p-4 rounded-xl border border-amber-300 bg-amber-50 gap-2">
      <Text className="text-xs text-amber-900">You have requested to delete your account, so you cannot place new orders.</Text>
      <Pressable onPress={() => navigate('/profile')}><Text className="text-xs font-bold text-amber-900 underline">Cancel the request in your profile</Text></Pressable>
    </View>
  );
}
