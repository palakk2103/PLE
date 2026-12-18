import { useState } from 'react';
import { FiEdit3, FiFileText, FiUpload } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';

const STATUS = {
  not_signed: { label: 'Signature needed', className: 'bg-orange-100 text-orange-800' },
  pending: { label: 'Signed, under review', className: 'bg-amber-100 text-amber-800' },
  verified: { label: 'Verified', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rejected', className: 'bg-red-100 text-red-700' },
  resubmission_required: { label: 'Sign again', className: 'bg-orange-100 text-orange-800' },
};

const MAX_BYTES = 10 * 1024 * 1024;
const input = 'w-full px-3 py-2 bg-white border-2 border-gray-200 rounded-xl text-sm focus:outline-none focus:border-primary-500 text-gray-800';

/** The PLE Vendor Agreement on the Application Status page: read it, then sign online or upload a signed copy. */
const AgreementSigning = ({ agreement, token, onChange, onExpired }) => {
  const [signerName, setSignerName] = useState(agreement.signers.length === 1 ? agreement.signers[0].name : '');
  const [designation, setDesignation] = useState('');
  const [signature, setSignature] = useState('');
  const [agree, setAgree] = useState(false);
  const [otp, setOtp] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const headers = { 'x-application-token': token };
  const fail = (err, fallback) => {
    toast.error(err.response?.data?.message || fallback);
    if (err.response?.status === 401) onExpired();
  };

  const listed = agreement.signers.length > 0;
  const problem = () => {
    if (!signerName.trim()) return listed ? 'Choose who is signing.' : 'Enter the full name of the person signing.';
    if (!listed && !designation.trim()) return 'Enter the designation of the person signing.';
    if (!agree) return 'Tick the box to confirm that you have read and accept the agreement.';
    if (!signature.trim()) return 'Type your full name as your signature.';
    return null;
  };

  const sendCode = async () => {
    const wrong = problem();
    if (wrong) return toast.error(wrong);
    setBusy(true);
    try {
      await api.post('/vendor/auth/application/agreement/code', { agreementId: agreement.id }, { headers, skipErrorToast: true });
      setCodeSent(true);
      setOtp('');
      toast.success('We have emailed you a 6-digit code.');
    } catch (err) {
      fail(err, 'Could not send the code. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const sign = async () => {
    const wrong = problem();
    if (wrong) return toast.error(wrong);
    if (!/^\d{6}$/.test(otp)) return toast.error('Enter the 6-digit code we emailed you.');
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/agreement/sign',
        { agreementId: agreement.id, signerName, designation, signature, agree, otp },
        { headers, skipErrorToast: true });
      toast.success('Agreement signed. We will review it.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not sign the agreement. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const uploadCopy = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
    if (file.size > MAX_BYTES) return toast.error('File size exceeds the 10MB limit.');
    const form = new FormData();
    form.append('document', 'vendorAgreement');
    form.append('agreementId', agreement.id);
    form.append('file', file);
    setBusy(true);
    try {
      const res = await api.post('/vendor/auth/application/upload', form, { headers, skipErrorToast: true });
      toast.success('Signed agreement uploaded. We will review it.');
      onChange(res?.data ?? res);
    } catch (err) {
      fail(err, 'Could not upload the file. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const badge = STATUS[agreement.status];
  return (
    <div className={`p-3 bg-white rounded-xl border space-y-3 ${agreement.canSign ? 'border-orange-300' : ''}`} data-testid="application-agreement">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-gray-800">{agreement.title}</p>
          <p className="text-[11px] text-gray-500">Vendor Agreement, version {agreement.version}</p>
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${badge.className}`} data-testid="agreement-status">{badge.label}</span>
      </div>

      {agreement.reason && <p className="text-xs text-red-700 bg-red-50 rounded-lg p-2 break-words">{agreement.reason}</p>}

      <a href={agreement.url} target="_blank" rel="noreferrer" className="flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-gray-200 text-xs font-semibold text-primary-600 hover:bg-gray-50">
        <FiFileText /> Read the agreement (PDF)
      </a>

      {agreement.canSign && (
        <>
          <div className="space-y-2.5 pt-1">
            <p className="text-xs font-bold text-gray-800 flex items-center gap-1.5"><FiEdit3 /> Sign online</p>
            {listed ? (
              <label className="block text-[11px] font-semibold text-gray-600">
                Who is signing?
                <select name="signerName" value={signerName} onChange={(e) => setSignerName(e.target.value)} className={`${input} mt-1`}>
                  <option value="">Select a representative</option>
                  {agreement.signers.map((s, i) => <option key={i} value={s.name}>{s.name} ({s.designation})</option>)}
                </select>
              </label>
            ) : (
              <>
                <input name="signerName" value={signerName} onChange={(e) => setSignerName(e.target.value)} placeholder="Full name of the person signing" maxLength={100} className={input} />
                <input name="designation" value={designation} onChange={(e) => setDesignation(e.target.value)} placeholder="Designation, e.g. Proprietor" maxLength={100} className={input} />
              </>
            )}
            <label className="flex items-start gap-2 text-xs text-gray-700">
              <input type="checkbox" name="agree" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
              <span>I have read the {agreement.title} and accept it on behalf of the business. I am authorised to sign it.</span>
            </label>
            <label className="block text-[11px] font-semibold text-gray-600">
              Signature (type your full name)
              <input name="signature" value={signature} onChange={(e) => setSignature(e.target.value)} maxLength={100} className={`${input} mt-1 italic`} />
            </label>
            {codeSent && (
              <label className="block text-[11px] font-semibold text-gray-600">
                Code from your email
                <input name="otp" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={6} autoComplete="one-time-code" className={`${input} mt-1 tracking-[0.3em] font-mono`} />
              </label>
            )}
            {codeSent ? (
              <div className="flex items-center gap-3">
                <button type="button" onClick={sign} disabled={busy} className="flex-1 gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
                  {busy ? 'Please wait...' : 'Sign agreement'}
                </button>
                <button type="button" onClick={sendCode} disabled={busy} className="text-xs font-semibold text-primary-600 disabled:opacity-50">Send a new code</button>
              </div>
            ) : (
              <button type="button" onClick={sendCode} disabled={busy} className="w-full gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
                {busy ? 'Please wait...' : 'Email me the signing code'}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 text-[11px] text-gray-400"><span className="flex-1 h-px bg-gray-200" /> or <span className="flex-1 h-px bg-gray-200" /></div>

          <label className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-dashed border-gray-300 text-xs font-semibold text-gray-600 ${busy ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}>
            <FiUpload /> Upload a signed copy (PDF, JPG, PNG, up to 10MB)
            <input type="file" name="signedCopy" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={busy} onChange={uploadCopy} />
          </label>
        </>
      )}
    </div>
  );
};

export default AgreementSigning;
