import { useState } from 'react';
import { FiSmartphone } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';

const input = 'w-full px-3 py-2 bg-white border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-primary-500 text-gray-800';

/** Mobile OTP on the Application Status page. Only rendered while the server has SMS switched on. */
const MobileVerification = ({ mobile, token, onChange, onExpired }) => {
  const [phone, setPhone] = useState(mobile.phone);
  const [otp, setOtp] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const headers = { 'x-application-token': token };
  const fail = (err, fallback) => {
    toast.error(err.response?.data?.message || fallback);
    if (err.response?.status === 401) onExpired();
  };

  const sendCode = async () => {
    if (!/^[6-9]\d{9}$/.test(phone)) return toast.error('Enter a valid 10-digit mobile number.');
    setBusy(true);
    try {
      await api.post('/vendor/auth/application/phone/code', { phone }, { headers, skipErrorToast: true });
      setCodeSent(true);
      setOtp('');
      toast.success('We have sent you a 6-digit code by SMS.');
    } catch (err) {
      fail(err, 'Could not send the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code from the SMS.');
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/phone/verify', { otp }, { headers, skipErrorToast: true });
      toast.success('Mobile number verified.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not verify the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`p-3 bg-white rounded-xl border space-y-3 ${mobile.verified ? '' : 'border-orange-300'}`} data-testid="application-mobile">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">Mobile number</p>
          {mobile.verified && <p className="text-[11px] text-gray-500">{mobile.phone}</p>}
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${mobile.verified ? 'bg-green-100 text-green-800' : 'bg-orange-100 text-orange-800'}`} data-testid="mobile-status">
          {mobile.verified ? 'Verified' : 'Verification needed'}
        </span>
      </div>

      {!mobile.verified && (
        <div className="space-y-2.5">
          <label className="block text-[11px] font-semibold text-gray-600">
            We will send a code to this number. Correct it first if it is wrong.
            <input name="mobile" value={phone} onChange={(e) => { setPhone(e.target.value.replace(/\D/g, '')); setCodeSent(false); }} inputMode="numeric" maxLength={10} autoComplete="tel-national" className={`${input} mt-1`} />
          </label>
          {codeSent ? (
            <>
              <label className="block text-[11px] font-semibold text-gray-600">
                Code from the SMS
                <input name="mobileOtp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={6} autoComplete="one-time-code" className={`${input} mt-1 tracking-[0.3em] font-mono`} />
              </label>
              <div className="flex items-center gap-3">
                <button type="button" onClick={verify} disabled={busy} className="flex-1 gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
                  {busy ? 'Please wait...' : 'Verify mobile number'}
                </button>
                <button type="button" onClick={sendCode} disabled={busy} className="text-xs font-semibold text-primary-600 disabled:opacity-50">Send a new code</button>
              </div>
            </>
          ) : (
            <button type="button" onClick={sendCode} disabled={busy} className="w-full gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
              {busy ? 'Please wait...' : <span className="inline-flex items-center gap-2"><FiSmartphone /> Send me the code</span>}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default MobileVerification;
