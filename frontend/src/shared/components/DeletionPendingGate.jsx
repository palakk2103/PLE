import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../utils/api';
import { useAuthStore } from '../store/authStore';
import { performUserLogout } from '../utils/userLogout';

// Pages a customer may still use while their account is waiting to be deleted: past orders,
// returns, support and the policies. Everything else shows the status screen.
const ALLOWED = [
  /^\/(login|forgot-password|reset-password)$/,
  /^\/(orders|track-order|returns|help-support|support|support-tickets|support-chat)(\/|$)/,
  /^\/(portal\/policies|legal|privacy|terms|user-agreement|cookie|return-policy|warranty|shipping|business-onboarding|execution)/,
];

const DeletionPendingGate = () => {
  const { pathname } = useLocation();
  const navigate = useNavigate();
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
      toast.success('Your account has been restored.');
    } catch (e) {
      toast.error(e?.response?.data?.message || e?.message || 'Failed to restore your account');
    } finally {
      setBusy(false);
    }
  };

  const format = (d) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
  const submitted = request.createdAt ? format(request.createdAt) : null;
  // Requests made before the 30-day flow have no date and are still decided by the Company.
  const deletionDate = request.scheduledFor ? format(request.scheduledFor) : null;

  return (
    <div role="dialog" aria-modal="true" aria-labelledby="deletion-pending-title" data-testid="deletion-pending"
      className="fixed inset-0 z-[20000] bg-gray-50 dark:bg-zinc-950 flex items-center justify-center p-4 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl border border-gray-200 dark:border-zinc-800 shadow-sm p-6 text-center">
        <h1 id="deletion-pending-title" className="text-xl font-bold text-gray-900 dark:text-white mb-2">{deletionDate ? `Your account will be deleted on ${deletionDate}` : 'Account deletion request under review'}</h1>
        <p className="text-sm text-gray-600 dark:text-zinc-300 mb-4">
          {deletionDate
            ? 'Changed your mind? Restore your account and your details, addresses and order history will all still be here. After this date it cannot be restored.'
            : 'The Company is reviewing your request and will email you the decision. Shopping is paused until then. If you want to keep your account, cancel the request.'}
        </p>
        <div className="text-left text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl p-3 mb-5 space-y-1">
          <p><strong>Status:</strong> {deletionDate ? 'Scheduled for deletion' : 'Under review'}</p>
          {submitted && <p><strong>Submitted on:</strong> {submitted}</p>}
          {request.reason && <p className="break-words"><strong>Reason:</strong> {request.reason}</p>}
        </div>
        <div className="space-y-2">
          <button type="button" onClick={cancel} disabled={busy} className="w-full py-3 rounded-xl font-semibold bg-[#7B0A0A] text-white disabled:opacity-50">
            {busy ? 'Please wait...' : 'Restore my account'}
          </button>
          <button type="button" onClick={() => navigate('/orders')} className="w-full py-3 rounded-xl font-semibold bg-gray-100 text-gray-800 dark:bg-zinc-800 dark:text-zinc-100">My orders</button>
          <button type="button" onClick={() => navigate('/help-support')} className="w-full py-3 rounded-xl font-semibold bg-gray-100 text-gray-800 dark:bg-zinc-800 dark:text-zinc-100">Help &amp; Support</button>
          <button type="button" onClick={() => performUserLogout('/')} className="w-full py-3 rounded-xl font-semibold text-gray-600 dark:text-zinc-300">Sign out</button>
        </div>
      </div>
    </div>
  );
};

export default DeletionPendingGate;
