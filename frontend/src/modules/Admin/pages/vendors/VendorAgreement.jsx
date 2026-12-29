import { useEffect, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FiFileText, FiUpload } from 'react-icons/fi';
import api from '../../../../shared/utils/api';

const URL = '/admin/vendor-agreement';
const MAX_BYTES = 10 * 1024 * 1024;

/** Where the Admin puts up the PLE Vendor Agreement that applicants have to sign. */
const VendorAgreement = () => {
  const [versions, setVersions] = useState(null);
  const [title, setTitle] = useState('PLE Vendor Agreement');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    api.get(URL, { skipErrorToast: true })
      .then((res) => setVersions(res?.data ?? res))
      .catch((err) => toast.error(err.response?.data?.message || 'Could not load the Vendor Agreement.'));
  }, []);

  const active = versions?.find((v) => v.active);

  const publish = async (e) => {
    e.preventDefault();
    if (!title.trim()) return toast.error('Enter a title for the agreement.');
    if (!file) return toast.error('Choose the agreement PDF.');
    if (file.size > MAX_BYTES) return toast.error('File size exceeds the 10MB limit.');
    if (!window.confirm(active
      ? `Publish this as the new Vendor Agreement? Vendors who have not signed yet will be asked to sign this one instead of version ${active.version}.`
      : 'Publish this Vendor Agreement? Every pending vendor will have to sign it before they can be approved.')) return;

    const form = new FormData();
    form.append('title', title.trim());
    form.append('file', file);
    setBusy(true);
    try {
      const res = await api.post(URL, form, { skipErrorToast: true });
      setVersions(res?.data ?? res);
      setFile(null);
      if (fileInput.current) fileInput.current.value = '';
      toast.success('Vendor Agreement published.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not publish the agreement.');
    } finally {
      setBusy(false);
    }
  };

  const unpublish = async () => {
    if (!window.confirm('Stop asking vendors to sign the agreement? Vendors will be approvable without signing until you publish one again.')) return;
    setBusy(true);
    try {
      const res = await api.delete(`${URL}/active`, { skipErrorToast: true });
      setVersions(res?.data ?? res);
      toast.success('Vendors are no longer asked to sign the agreement.');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update the agreement.');
    } finally {
      setBusy(false);
    }
  };

  if (!versions) return <p className="text-gray-500 py-12 text-center">Loading...</p>;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold text-gray-800">Vendor Agreement</h1>
        <p className="text-sm text-gray-500 mt-1">
          New vendors sign this from their Application Status page, online or by uploading a signed copy. You verify the signature along with their other documents.
        </p>
      </div>

      <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200" data-testid="agreement-current">
        {active ? (
          <div className="flex flex-wrap items-center gap-3">
            <FiFileText className="text-green-600 text-xl" />
            <div className="flex-1 min-w-[10rem]">
              <p className="font-semibold text-gray-800">{active.title}</p>
              <p className="text-xs text-gray-500">Version {active.version}, published {new Date(active.publishedAt).toLocaleDateString('en-IN')}. Vendors are asked to sign this.</p>
            </div>
            <a href={active.file} target="_blank" rel="noreferrer" className="text-sm text-purple-600 hover:underline font-semibold">View PDF</a>
            <button type="button" onClick={unpublish} disabled={busy} className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 disabled:opacity-50">
              Stop asking for signatures
            </button>
          </div>
        ) : (
          <p className="text-sm text-gray-600">No agreement is published. Vendors are not asked to sign anything, and approval does not wait for a signature.</p>
        )}
      </div>

      <form onSubmit={publish} className="bg-white rounded-lg p-4 shadow-sm border border-gray-200 space-y-3" noValidate>
        <h2 className="font-bold text-gray-800">{active ? 'Publish a new version' : 'Publish the agreement'}</h2>
        <label className="block text-xs font-semibold text-gray-700">
          Title
          <input name="title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-normal text-gray-800 focus:outline-none focus:ring-2 focus:ring-primary-500" />
        </label>
        <label className="block text-xs font-semibold text-gray-700">
          Agreement PDF (up to 10MB)
          <input ref={fileInput} name="file" type="file" accept=".pdf,application/pdf" onChange={(e) => setFile(e.target.files?.[0] || null)} className="mt-1 block w-full text-sm font-normal text-gray-600" />
        </label>
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 text-sm font-semibold disabled:opacity-50">
          <FiUpload /> {busy ? 'Please wait...' : 'Publish'}
        </button>
      </form>

      {versions.some((v) => !v.active) && (
        <div className="bg-white rounded-lg p-4 shadow-sm border border-gray-200">
          <h2 className="font-bold text-gray-800 mb-2">Earlier versions</h2>
          <ul className="divide-y">
            {versions.filter((v) => !v.active).map((v) => (
              <li key={v.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-gray-700">Version {v.version}: {v.title} <span className="text-gray-400">({new Date(v.publishedAt).toLocaleDateString('en-IN')})</span></span>
                <a href={v.file} target="_blank" rel="noreferrer" className="text-purple-600 hover:underline font-semibold">View PDF</a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default VendorAgreement;
