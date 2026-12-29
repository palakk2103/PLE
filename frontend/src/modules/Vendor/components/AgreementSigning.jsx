import { useState } from 'react';
import { FiDownload, FiUpload } from 'react-icons/fi';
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

/** The PLE Vendor Agreement on the Application Status page: download it, sign it, upload the signed copy. */
const AgreementSigning = ({ agreement, token, onChange, onExpired }) => {
  const [busy, setBusy] = useState(false);
  const headers = { 'x-application-token': token };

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
      toast.error(err.response?.data?.message || 'Could not upload the file. Please try again.');
      if (err.response?.status === 401) onExpired();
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

      {agreement.canSign && (
        <p className="text-xs text-gray-600">Download the agreement, sign it (with your company stamp), and upload the signed copy.</p>
      )}

      <a href={agreement.url} target="_blank" rel="noreferrer" download className="flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-gray-200 text-xs font-semibold text-primary-600 hover:bg-gray-50">
        <FiDownload /> Download the agreement (PDF)
      </a>

      {agreement.canSign && (
        <label className={`flex items-center justify-center gap-2 p-2.5 rounded-xl border-2 border-dashed border-gray-300 text-xs font-semibold text-gray-600 ${busy ? 'opacity-50' : 'cursor-pointer hover:bg-gray-50'}`}>
          <FiUpload /> {busy ? 'Uploading...' : 'Upload the signed copy (PDF, JPG, PNG, up to 10MB)'}
          <input type="file" name="signedCopy" accept=".pdf,.jpg,.jpeg,.png" className="hidden" disabled={busy} onChange={uploadCopy} />
        </label>
      )}
    </div>
  );
};

export default AgreementSigning;
