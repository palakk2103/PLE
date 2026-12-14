import { useEffect, useState } from 'react';
import { Pressable } from 'react-native';
import { useNavigate } from '../../router';
import { Text } from '../../kit/Text';
import api from '../utils/api';

/** "Verified" or a link to verify, under the phone number. Nothing while SMS is not configured. */
export default function PhoneVerifyStatus() {
  const navigate = useNavigate();
  const [status, setStatus] = useState(null);
  useEffect(() => {
    api.get('/user/auth/phone/status').then((res) => setStatus(res?.data ?? res)).catch(() => {});
  }, []);
  if (!status?.enabled) return null;
  return status.verified
    ? <Text className="text-xs font-bold text-green-600">Phone number verified</Text>
    : <Pressable onPress={() => navigate('/verify-phone')}><Text className="text-xs font-bold text-[#7B0A0A] underline">Verify phone number</Text></Pressable>;
}
