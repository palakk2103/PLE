import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import api from '../utils/api';

// The server refuses new orders while a deletion request is under review; say so before the customer
// reaches the pay button.
const PendingDeletionNotice = ({ enabled = true }) => {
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
    <div role="alert" className="mb-4 p-4 rounded-xl border border-amber-300 bg-amber-50 text-sm text-amber-900">
      Your account deletion request is under review, so you cannot place new orders.{' '}
      <Link to="/profile" className="font-bold underline">Cancel the request in your profile</Link> to order again.
    </div>
  );
};

export default PendingDeletionNotice;
