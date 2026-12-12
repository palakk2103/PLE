import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import toast from 'react-hot-toast';
import { Text } from '../../kit/Text';
import api from '../../shared/utils/api';

const SESSION_KEY = 'vendorDraftSession';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Forget this phone's saved draft (once the registration has been submitted). */
export const clearVendorDraftSession = () => {
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
};

const INPUT = 'h-11 px-3 rounded-xl border border-gray-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm text-gray-900 dark:text-white';

/**
 * Port of Vendor/components/VendorDraftBar: save the registration as a draft
 * (never passwords, bank account numbers or files) and resume it with the
 * emailed link (?resume=…&email=…, which opens this screen), a 6-digit code,
 * or automatically on this phone.
 */
export function VendorDraftBar({ formData, onRestore, linkToken, linkEmail }) {
  const [draftToken, setDraftToken] = useState('');
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState(null);
  const [resume, setResume] = useState({ open: false, email: '', otp: '', sent: false, busy: false, msg: '' });
  const linkHandled = useRef(false);

  const apply = (draft, token) => {
    onRestore(draft.data?.form || {});
    setDraftToken(token);
    setLastSaved(draft.updatedAt);
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({ email: draft.email, token })); } catch { /* ignore */ }
  };

  const restoreSession = () => {
    let session = null;
    try { session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { /* ignore */ }
    if (!session?.email || !session?.token) return false;
    api.post('/vendor/auth/draft/load', { email: session.email, draftToken: session.token })
      .then((res) => { apply(res.data, session.token); toast.success('Your saved registration was restored. Re-enter your password and bank account number.'); })
      .catch(() => clearVendorDraftSession());
    return true;
  };

  useEffect(() => {
    if (linkToken && linkEmail) {
      if (linkHandled.current) return;
      linkHandled.current = true;
      api.post('/vendor/auth/draft/resume-link', { email: linkEmail, token: linkToken })
        .then((res) => {
          apply(res.data, res.data.draftToken);
          toast.success('Welcome back! Your saved details are back. Re-enter your password, bank account number and upload your documents again.', { duration: 7000 });
        })
        .catch((err) => {
          if (restoreSession()) return; // link already used: this phone may still hold the draft
          toast.error(err?.response?.data?.message || 'This link is invalid or has expired.');
          setResume((r) => ({ ...r, open: true, email: linkEmail }));
        });
      return;
    }
    restoreSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = async () => {
    const email = String(formData.email || '').trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) return toast.error('Enter your email first so we know where to send the link.');
    setSaving(true);
    try {
      const res = await api.post('/vendor/auth/draft/save', {
        email, draftToken: draftToken || undefined, currentStep: 1, completedSteps: [], data: { form: formData },
      });
      const d = res?.data || {};
      const token = d.draftToken || draftToken;
      setDraftToken(token);
      setLastSaved(d.updatedAt);
      try { localStorage.setItem(SESSION_KEY, JSON.stringify({ email, token })); } catch { /* ignore */ }
      toast.success(d.resumeLinkSent
        ? `Draft saved. We emailed a link to ${email} so you can continue later from any device. Passwords, bank account numbers and documents are not stored.`
        : 'Draft saved. Passwords, bank account numbers and documents are not stored: re-enter them when you resume.', { duration: 6000 });
    } catch (err) {
      const msg = err?.response?.data?.message || err?.message || 'Could not save draft.';
      toast.error(msg);
      if (err?.response?.status === 409 && /draft already exists/i.test(msg)) setResume((r) => ({ ...r, open: true, email }));
    } finally {
      setSaving(false);
    }
  };

  const call = async (path, body, onOk) => {
    setResume((r) => ({ ...r, busy: true, msg: '' }));
    try {
      onOk(await api.post(path, body));
    } catch (err) {
      setResume((r) => ({ ...r, busy: false, msg: err?.response?.data?.message || 'Something went wrong. Please try again.' }));
    }
  };
  const requestOtp = () => call('/vendor/auth/draft/request-otp', { email: resume.email },
    (res) => setResume((r) => ({ ...r, sent: true, busy: false, msg: res?.message || 'Code sent if a draft exists.' })));
  const requestLink = () => call('/vendor/auth/draft/send-link', { email: resume.email },
    (res) => setResume((r) => ({ ...r, busy: false, msg: res?.message || 'If a saved registration exists, we emailed you a link.' })));
  const verifyOtp = () => call('/vendor/auth/draft/verify-otp', { email: resume.email, otp: resume.otp }, (res) => {
    apply(res.data, res.data.draftToken);
    setResume({ open: false, email: '', otp: '', sent: false, busy: false, msg: '' });
    toast.success('Draft restored. Continue where you left off.');
  });
  const emailOk = EMAIL_REGEX.test(resume.email);

  return (
    <View className="mb-5 p-3 rounded-xl bg-gray-50 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 gap-2.5">
      <View className="flex-row gap-2">
        <Pressable onPress={save} disabled={saving} className={`flex-1 h-10 rounded-lg border border-red-300 items-center justify-center ${saving ? 'opacity-50' : ''}`}>
          <Text className="text-xs font-semibold text-[#AE020B]">{saving ? 'Saving...' : 'Save as draft'}</Text>
        </Pressable>
        <Pressable onPress={() => setResume((r) => ({ ...r, open: !r.open, email: r.email || String(formData.email || '') }))} className="flex-1 h-10 rounded-lg border border-gray-300 dark:border-zinc-700 items-center justify-center">
          <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Resume a saved one</Text>
        </Pressable>
      </View>
      {lastSaved ? <Text className="text-[11px] text-gray-500">Draft saved {new Date(lastSaved).toLocaleTimeString()}</Text> : null}
      {resume.open ? (
        <View className="gap-2">
          <TextInput value={resume.email} onChangeText={(v) => setResume((r) => ({ ...r, email: v }))} placeholder="Email used for the draft" placeholderTextColor="#9CA3AF" keyboardType="email-address" autoCapitalize="none" className={INPUT} />
          {!resume.sent ? (
            <View className="flex-row gap-2">
              <Pressable disabled={resume.busy || !emailOk} onPress={requestOtp} className={`flex-1 h-10 rounded-lg bg-[#AE020B] items-center justify-center ${resume.busy || !emailOk ? 'opacity-50' : ''}`}>
                <Text className="text-xs font-semibold text-white">{resume.busy ? 'Sending...' : 'Send code'}</Text>
              </Pressable>
              <Pressable disabled={resume.busy || !emailOk} onPress={requestLink} className={`flex-1 h-10 rounded-lg border border-gray-300 dark:border-zinc-700 items-center justify-center ${resume.busy || !emailOk ? 'opacity-50' : ''}`}>
                <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Email me a link</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <TextInput value={resume.otp} onChangeText={(v) => setResume((r) => ({ ...r, otp: v.replace(/\D/g, '').slice(0, 6) }))} placeholder="6-digit code" placeholderTextColor="#9CA3AF" keyboardType="number-pad" maxLength={6} className={INPUT} />
              <View className="flex-row gap-2">
                <Pressable disabled={resume.busy || resume.otp.length !== 6} onPress={verifyOtp} className={`flex-1 h-10 rounded-lg bg-[#AE020B] items-center justify-center ${resume.busy || resume.otp.length !== 6 ? 'opacity-50' : ''}`}>
                  <Text className="text-xs font-semibold text-white">{resume.busy ? 'Verifying...' : 'Verify & resume'}</Text>
                </Pressable>
                <Pressable disabled={resume.busy} onPress={requestOtp} className="flex-1 h-10 rounded-lg border border-gray-300 dark:border-zinc-700 items-center justify-center">
                  <Text className="text-xs font-semibold text-gray-700 dark:text-gray-200">Resend code</Text>
                </Pressable>
              </View>
            </>
          )}
          {resume.msg ? <Text className="text-xs text-gray-600 dark:text-gray-300">{resume.msg}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

export default VendorDraftBar;
