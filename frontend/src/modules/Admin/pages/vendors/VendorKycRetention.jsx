import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';

const URL = '/admin/vendor-kyc-retention';

/** How long the KYC files of rejected vendor applications are kept. Super Admin only. */
const VendorKycRetention = () => {
  const [policy, setPolicy] = useState(null);
  const [error, setError] = useState('');
  const [days, setDays] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.get(URL, { skipErrorToast: true })
      .then((res) => {
        const data = res?.data ?? res;
        setPolicy(data);
        setDays(String(data.days));
      })
      .catch((err) => setError(err.response?.data?.message || 'Could not load the retention setting.'));
  }, []);

  const save = async (enabled) => {
    const period = Number(days);
    if (!Number.isInteger(period) || period < 30 || period > 3650) return toast.error('Enter a whole number of days, from 30 to 3650.');
    setBusy(true);
    try {
      if (enabled) {
        const preview = await api.get(URL, { params: { days: period }, skipErrorToast: true });
        const due = (preview?.data ?? preview).dueNow;
        const now = due
          ? `${due} rejected application${due === 1 ? ' is' : 's are'} already older than that, and ${due === 1 ? 'its' : 'their'} files will be deleted within 6 hours.`
          : 'No application is older than that today.';
        if (!window.confirm(`The KYC files of an application will be deleted for good ${period} days after it is rejected. This cannot be undone.\n\n${now}\n\nContinue?`)) return;
      }
      const res = await api.put(URL, { enabled, days: period }, { skipErrorToast: true });
      setPolicy(res?.data ?? res);
      toast.success(enabled ? 'Automatic deletion is on.' : 'Automatic deletion is off.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const deleteDueNow = async () => {
    const period = Number(days || policy?.days || 30);
    if (!Number.isInteger(period) || period < 30 || period > 3650) return toast.error('Enter a whole number of days, from 30 to 3650.');
    if (!window.confirm(`Delete KYC documents now for all rejected applications older than ${period} days? This cannot be undone.`)) return;
    setBusy(true);
    try {
      const res = await api.post(`${URL}/run`, { days: period }, { skipErrorToast: true });
      const data = res?.data ?? res;
      setPolicy((prev) => (prev ? { ...prev, dueNow: data.dueNow ?? 0 } : prev));
      toast.success(`Deleted ${data.files || 0} file(s) across ${data.applications || 0} rejected application(s).`);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete due documents.');
    } finally {
      setBusy(false);
    }
  };

  if (error) return <p className="text-gray-600 py-12 text-center">{error}</p>;
  if (!policy) return <p className="text-gray-500 py-12 text-center">Loading...</p>;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">KYC Document Retention</h1>
        <p className="text-sm text-gray-500 mt-1">
          Decide how long to keep the PAN cards, ID proofs, bank proofs and company documents of vendor applications that you reject.
        </p>
      </div>

      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="font-semibold text-gray-800">Automatic deletion</p>
          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${policy.enabled ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`} data-testid="retention-state">
            {policy.enabled ? `On: ${policy.days} days after rejection` : 'Off: files are kept'}
          </span>
        </div>

        <label className="block text-xs font-semibold text-gray-700">
          Delete the files this many days after the application is rejected
          <input name="days" type="number" min={30} max={3650} value={days} onChange={(e) => setDays(e.target.value)}
            className="mt-1 w-40 block px-3 py-2 border border-gray-300 rounded-lg text-sm font-normal text-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </label>

        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => save(true)} className="px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-semibold disabled:opacity-50">
            {policy.enabled ? 'Save period' : 'Turn on automatic deletion'}
          </button>
          {policy.enabled && (
            <button type="button" disabled={busy} onClick={() => save(false)} className="px-4 py-2 bg-white border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 text-sm font-semibold disabled:opacity-50">
              Turn off
            </button>
          )}
          <button type="button" disabled={busy} onClick={deleteDueNow} className="px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 text-sm font-semibold disabled:opacity-50">
            Delete Due Documents Now ({policy.dueNow ?? 0})
          </button>
        </div>
      </div>

      <ul className="text-xs text-gray-500 space-y-1 list-disc pl-5">
        <li>Approved and suspended vendors are never affected.</li>
        <li>Applications that were rejected before this setting was added are not affected.</li>
        <li>If a rejected application is approved before the period ends, its files are kept.</li>
        <li>The vendor's record and the rejection stay. Only the uploaded files are deleted.</li>
      </ul>
    </div>
  );
};

export default VendorKycRetention;
