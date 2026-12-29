import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FiArrowLeft, FiFileText, FiUpload } from 'react-icons/fi';
import toast from 'react-hot-toast';
import api from '../../../shared/utils/api';
import AgreementSigning from '../components/AgreementSigning';
import MobileVerification from '../components/MobileVerification';

const STATUS = {
  pending: { label: 'Under review', className: 'bg-amber-100 text-amber-800' },
  verified: { label: 'Verified', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rejected', className: 'bg-red-100 text-red-700' },
  resubmission_required: { label: 'Upload again', className: 'bg-orange-100 text-orange-800' },
};

const MAX_BYTES = 10 * 1024 * 1024;
const input = 'w-full px-4 py-3 bg-white border-2 border-gray-200 rounded-xl focus:outline-none focus:border-primary-500 text-gray-800 placeholder:text-gray-400';

/**
 * For vendors who have registered but are not approved yet (they cannot sign in):
 * shows how far the review is and takes new copies of documents an admin sent back.
 */
const VendorApplicationStatus = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [application, setApplication] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(null);
  const [appealReason, setAppealReason] = useState('');
  const [appealing, setAppealing] = useState(false);

  const check = async (e) => {
    e.preventDefault();
    if (!email.trim() || !password) return toast.error('Enter your email and password.');
    setLoading(true);
    try {
      const res = await api.post('/vendor/auth/application/status', { email: email.trim(), password }, { skipErrorToast: true });
      const data = res?.data ?? res;
      setApplication(data);
      setToken(data.token);
      setPassword('');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load your application. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const upload = async (doc, event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!/\.(pdf|jpe?g|png)$/i.test(file.name)) return toast.error('Invalid file type. Only PDF, JPG, JPEG, and PNG are allowed.');
    if (file.size > MAX_BYTES) return toast.error('File size exceeds the 10MB limit.');

    const form = new FormData();
    form.append('document', doc.key);
    form.append('file', file);
    setUploading(doc.key);
    try {
      const res = await api.post('/vendor/auth/application/upload', form, {
        headers: { 'x-application-token': token },
        skipErrorToast: true,
      });
      setApplication(res?.data ?? res);
      toast.success('Document uploaded. We will review it again.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not upload the document. Please try again.');
      if (err.response?.status === 401) {
        setApplication(null);
        setToken(null);
      }
    } finally {
      setUploading(null);
    }
  };

  const docs = application?.documents || [];
  const toFix = docs.filter((d) => d.canUpload);
  const rest = docs.filter((d) => !d.canUpload);

  const agreement = application?.agreement;
  const needsSignature = Boolean(agreement?.canSign);
  const signOut = () => {
    setApplication(null);
    setToken(null);
  };

  const submitAppeal = async (e) => {
    e.preventDefault();
    if (!appealReason.trim()) return toast.error('Please enter your appeal reason.');
    setAppealing(true);
    try {
      const res = await api.post(
        '/vendor/auth/application/appeal',
        { reason: appealReason.trim() },
        { headers: { 'x-application-token': token }, skipErrorToast: true }
      );
      setApplication(res?.data ?? res);
      setAppealReason('');
      toast.success('Appeal submitted. Our team will review it.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not submit appeal.');
    } finally {
      setAppealing(false);
    }
  };
  // signing and uploading return the fresh application, without the token
  const refresh = (data) => setApplication(data);

  const summary = () => {
    if (application.applicationStatus === 'approved') return 'Your application is approved. You can log in to your vendor account.';
    if (application.applicationStatus === 'rejected') return 'Your application was not approved.';
    const todo = [
      toFix.length === 1 && 'One document needs a new copy from you.',
      toFix.length > 1 && `${toFix.length} documents need a new copy from you.`,
      application.mobile?.verified === false && 'Please verify your mobile number below.',
      needsSignature && 'Please sign the Vendor Agreement below.',
    ].filter(Boolean);
    if (todo.length) return todo.join(' ');
    return 'Your application is with our team for review. There is nothing you need to do right now.';
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-900 via-primary-800 to-primary-900 flex items-center justify-center p-4">
      <div className="glass-card rounded-3xl p-6 sm:p-8 w-full max-w-lg shadow-2xl">
        <div className="text-center mb-6">
          <div className="w-16 h-16 gradient-green rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-glow-green">
            <FiFileText className="text-white text-2xl" />
          </div>
          <h1 className="text-2xl font-extrabold text-gray-800 mb-2">Application Status</h1>
          {!application && <p className="text-sm text-gray-600">Enter the email and password you registered with.</p>}
        </div>

        {!application ? (
          <form onSubmit={check} className="space-y-4" noValidate>
            <input type="email" name="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email address" autoComplete="email" className={input} />
            <input type="password" name="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" autoComplete="current-password" className={input} />
            <button type="submit" disabled={loading} className="w-full gradient-green text-white py-3 rounded-xl font-semibold disabled:opacity-50">
              {loading ? 'Checking...' : 'Check status'}
            </button>
            <div className="text-center">
              <Link to="/vendor/forgot-password" className="text-sm text-primary-600 font-medium">Forgot password?</Link>
            </div>
          </form>
        ) : (
          <div className="space-y-4" data-testid="application-status">
            <div className="p-4 bg-white rounded-xl border space-y-1">
              <p className="text-xs text-gray-500">Reference number</p>
              <p className="font-mono font-bold text-gray-800" data-testid="application-reference">{application.referenceNumber}</p>
              <p className="text-sm text-gray-700 pt-1" data-testid="application-summary">{summary()}</p>
              {application.remark && <p className="text-sm text-red-700">Reason: {application.remark}</p>}
              {application.kycDocumentsDeletedAt && (
                <p className="text-xs text-red-600">Documents for this rejected application have been deleted after the retention period.</p>
              )}
              {application.applicationStatus === 'pending' && !application.emailVerified && (
                <p className="text-xs text-orange-700">Your email address is not verified yet. Your application can only be approved after you verify it.</p>
              )}
            </div>

            {application.applicationStatus === 'rejected' && !application.kycDocumentsDeletedAt && (
              <div className="p-4 bg-white rounded-xl border border-red-200 space-y-3" data-testid="rejection-appeal-box">
                <p className="text-sm font-bold text-gray-800">Appeal Rejection</p>
                {application.rejectionAppeal?.status === 'PENDING' ? (
                  <p className="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg">
                    Your appeal is under review: <em>"{application.rejectionAppeal.reason}"</em>
                  </p>
                ) : application.rejectionAppeal?.status === 'REJECTED' ? (
                  <div className="space-y-2">
                    <p className="text-xs text-red-700 bg-red-50 p-2.5 rounded-lg">
                      Previous appeal declined: {application.rejectionAppeal.adminRemarks || 'No remarks'}
                    </p>
                    <form onSubmit={submitAppeal} className="space-y-2">
                      <textarea
                        value={appealReason}
                        onChange={(e) => setAppealReason(e.target.value)}
                        rows={2}
                        placeholder="Explain why your application should be unrejected..."
                        className={input}
                      />
                      <button type="submit" disabled={appealing} className="w-full gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
                        {appealing ? 'Submitting...' : 'Submit New Appeal'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <form onSubmit={submitAppeal} className="space-y-2">
                    <textarea
                      value={appealReason}
                      onChange={(e) => setAppealReason(e.target.value)}
                      rows={2}
                      placeholder="Explain why your application should be unrejected..."
                      className={input}
                    />
                    <button type="submit" disabled={appealing} className="w-full gradient-green text-white py-2.5 rounded-xl text-sm font-semibold disabled:opacity-50">
                      {appealing ? 'Submitting...' : 'Submit Appeal to Unreject'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {application.mobile && (
              <MobileVerification mobile={application.mobile} token={token} onChange={refresh} onExpired={signOut} />
            )}

            {agreement && (
              <AgreementSigning key={`${agreement.id}-${agreement.status}`} agreement={agreement} token={token} onChange={refresh} onExpired={signOut} />
            )}

            {[...toFix, ...rest].map((doc) => (
              <div key={doc.key} className={`p-3 bg-white rounded-xl border space-y-2 ${doc.canUpload ? 'border-orange-300' : ''}`} data-testid={`application-doc-${doc.key}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-800">{doc.label}</p>
                    <p className="text-[11px] text-gray-500">{doc.group}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold shrink-0 ${STATUS[doc.status].className}`}>{STATUS[doc.status].label}</span>
                </div>
                {doc.reason && <p className="text-xs text-red-700 bg-red-50 rounded-lg p-2 break-words">{doc.reason}</p>}
                {doc.canUpload && (
                  <label className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-dashed border-gray-300 text-xs font-semibold text-gray-600 ${uploading ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}>
                    <FiUpload />
                    {uploading === doc.key ? 'Uploading...' : 'Upload new file (PDF, JPG, PNG, up to 10MB)'}
                    <input type="file" name={doc.key} accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={Boolean(uploading)} onChange={(e) => upload(doc, e)} />
                  </label>
                )}
              </div>
            ))}
          </div>
        )}

        <div className="text-center mt-6">
          <Link to="/vendor/login" className="inline-flex items-center gap-2 text-sm text-gray-600 hover:text-gray-800 font-medium">
            <FiArrowLeft /> Back to Login
          </Link>
        </div>
      </div>
    </div>
  );
};

export default VendorApplicationStatus;
