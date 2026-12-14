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

  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    api.get('/user/account-deletion-request/status', { silent: true, skipErrorToast: true })
      .then((res) => { if (alive) setPending(res?.data?.deletionStatus === 'PENDING'); })
      .catch(() => {});
    return () => { alive = false; };
  }, [enabled]);

  if (!pending) return null;
  return (
    <View className="p-4 rounded-xl border border-amber-300 bg-amber-50 gap-2">
      <Text className="text-xs text-amber-900">Your account deletion request is under review, so you cannot place new orders.</Text>
      <Pressable onPress={() => navigate('/profile')}><Text className="text-xs font-bold text-amber-900 underline">Cancel the request in your profile</Text></Pressable>
    </View>
  );
}
