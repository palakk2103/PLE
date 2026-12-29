import { useEffect, useState } from 'react';
import { FiFileText, FiRefreshCw, FiShoppingBag, FiUserPlus, FiCreditCard, FiDollarSign } from 'react-icons/fi';
import api from '../../../shared/utils/api';

const ICONS = { order: FiShoppingBag, rfq: FiFileText, wallet: FiCreditCard, wallet_request: FiDollarSign, employee: FiUserPlus };
const when = (value) => new Date(value).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

const ActivityLogs = () => {
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ logs: [], pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    api.get('/b2b-user/admin/activity-logs', { params: { page }, skipErrorToast: true })
      .then((res) => { if (alive) setData(res?.data || { logs: [], pages: 1 }); })
      .catch((e) => { if (alive) setError(e?.response?.data?.message || 'Could not load the activity logs.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [page, attempt]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Activity Logs</h1>
          <p className="text-sm text-gray-500 mt-1">Orders, RFQs and wallet activity of your company and its employees.</p>
        </div>
        <button type="button" onClick={() => setAttempt((n) => n + 1)} disabled={loading} className="flex items-center gap-2 px-3 py-2 text-sm font-medium border border-gray-200 rounded-lg bg-white hover:bg-gray-50 disabled:opacity-50">
          <FiRefreshCw className={loading ? 'animate-spin' : ''} /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-100">
        {error ? (
          <p className="p-6 text-sm text-red-600">{error}</p>
        ) : loading && !data.logs.length ? (
          <p className="p-6 text-sm text-gray-500">Loading…</p>
        ) : !data.logs.length ? (
          <p className="p-6 text-sm text-gray-500">No activity yet.</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {data.logs.map((log, i) => {
              const Icon = ICONS[log.type] || FiFileText;
              return (
                <li key={`${log.at}-${i}`} className="flex items-start gap-3 p-4">
                  <span className="w-9 h-9 rounded-lg bg-red-50 text-[#D71920] flex items-center justify-center shrink-0"><Icon /></span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-gray-800 break-words">{log.message}</p>
                    <p className="text-xs text-gray-500 mt-0.5">{log.actor} · {when(log.at)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <button type="button" disabled={loading || page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1.5 border border-gray-200 rounded-lg bg-white disabled:opacity-40">Previous</button>
          <span className="text-gray-600">Page {page} of {data.pages}</span>
          <button type="button" disabled={loading || page >= data.pages} onClick={() => setPage(page + 1)} className="px-3 py-1.5 border border-gray-200 rounded-lg bg-white disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
};

export default ActivityLogs;
