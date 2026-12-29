import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';

// The server refuses new orders while a deletion request is under review; say so before the customer
// reaches the pay button.
const PendingDeletionNotice = ({ enabled = true }) => {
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
      <div role="alert" className="mb-4 p-4 rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-900">
        Your company has requested to delete its account, so new purchases are paused. Please contact your company admin.
      </div>
    );
  }
  if (!pending) return null;
  return (
    <div role="alert" className="mb-4 p-4 rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-900">
      You have requested to delete your account, so you cannot place new orders.{' '}
      <Link to="/profile" className="font-bold underline">Cancel the request in your profile</Link> to order again.
    </div>
  );
};

export default PendingDeletionNotice;
