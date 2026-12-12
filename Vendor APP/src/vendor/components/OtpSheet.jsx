import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Shield, CheckCircle } from 'lucide-react-native';
import { Text } from '../../kit/Text';
import { OtpInput } from '../../kit/form';
import { Spinner } from '../../kit/Spinner';
import { BottomSheet } from '../../kit/BottomSheet';

/** Port of shared/components/OTPVerificationModal: the emailed code that confirms a profile change. */
export function OtpSheet({ open, onClose, email, onVerify, onResend }) {
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (open) { setOtp(''); setError(''); setDone(false); setCooldown(30); }
  }, [open]);

  useEffect(() => {
    if (!open || cooldown <= 0) return undefined;
    const t = setInterval(() => setCooldown((c) => c - 1), 1000);
    return () => clearInterval(t);
  }, [open, cooldown]);

  const verify = async () => {
    if (otp.length < 6) return setError('Please enter all 6 digits.');
    setBusy(true);
    setError('');
    try {
      await onVerify(otp);
      setDone(true);
      setTimeout(onClose, 1200);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Verification failed. Please try again.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const resend = async () => {
    if (cooldown > 0) return;
    setBusy(true);
    setError('');
    try {
      await onResend?.();
      setCooldown(30);
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not resend the code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet open={open} onClose={onClose} title="Verify it's you" footer={done ? null : (
      <Pressable onPress={verify} disabled={busy} className={`h-12 rounded-xl bg-[#AE020B] flex-row items-center justify-center gap-2 ${busy ? 'opacity-60' : ''}`}>
        {busy ? <Spinner size={15} /> : null}<Text className="font-bold text-white">Verify & Save</Text>
      </Pressable>
    )}>
      {done ? (
        <View className="items-center py-6 gap-2"><CheckCircle size={40} color="#16A34A" /><Text className="font-bold text-gray-900 dark:text-white">Verified</Text></View>
      ) : (
        <View className="gap-4 pb-2">
          <View className="flex-row gap-2.5 items-center">
            <Shield size={20} color="#AE020B" />
            <Text className="flex-1 text-sm text-gray-700 dark:text-gray-300">We sent a 6-digit code to <Text className="font-bold">{email}</Text>. Enter it to save your changes.</Text>
          </View>
          <OtpInput value={otp} onChange={setOtp} length={6} />
          {error ? <Text className="text-xs text-red-600 text-center">{error}</Text> : null}
          <Pressable onPress={resend} disabled={cooldown > 0} className="items-center">
            <Text className={`text-sm font-semibold ${cooldown > 0 ? 'text-gray-400' : 'text-[#AE020B]'}`}>{cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}</Text>
          </Pressable>
        </View>
      )}
    </BottomSheet>
  );
}

export default OtpSheet;
