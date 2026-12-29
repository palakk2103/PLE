import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';

const STATUS = {
  pending: { label: 'Pending', className: 'bg-amber-100 text-amber-800' },
  verified: { label: 'Verified', className: 'bg-green-100 text-green-800' },
  rejected: { label: 'Rejected', className: 'bg-red-100 text-red-700' },
  resubmission_required: { label: 'Resubmission Required', className: 'bg-orange-100 text-orange-800' },
};

const button = 'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors disabled:opacity-50';

const DocumentRow = ({ doc, canReview, busy, onDecide }) => {
  // 'rejected' or 'resubmission_required' while the admin is writing the reason
  const [asking, setAsking] = useState(null);
  const [reason, setReason] = useState('');

  const badge = !doc.file && doc.status === 'pending'
    ? { label: 'Not uploaded', className: 'bg-gray-100 text-gray-500' }
    : STATUS[doc.status];

  const send = async () => {
    if (!reason.trim()) return toast.error('Write the reason. The vendor will see it.');
    if (await onDecide(doc, asking, reason.trim())) {
      setAsking(null);
      setReason('');
    }
  };

  return (
    <div className="bg-white p-3 rounded-lg border space-y-2" data-testid={`review-doc-${doc.key}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-gray-800 flex-1 min-w-[10rem]">{doc.label}</span>
        <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${badge.className}`} data-testid={`review-status-${doc.key}`}>{badge.label}</span>
        {doc.file && (
          <a href={doc.file.url} target="_blank" rel="noreferrer" title={doc.file.name} className="text-xs text-purple-600 hover:underline font-semibold">View File</a>
        )}
      </div>

      {doc.reason && <p className="text-xs text-red-700">Reason sent to vendor: {doc.reason}</p>}
      {doc.history.length > 0 && (
        <div className="text-[11px] text-gray-500 space-y-0.5">
          {doc.history.map((h, i) => (
            <p key={i}>
              Replaced on {new Date(h.replacedAt).toLocaleString('en-IN')}
              {h.reason ? ` (sent back: ${h.reason})` : ''}
              {h.url && <> · <a href={h.url} target="_blank" rel="noreferrer" className="text-purple-600 hover:underline">View previous file</a></>}
            </p>
          ))}
        </div>
      )}

      {canReview && (asking ? (
        <div className="space-y-2">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={2}
            maxLength={500}
            autoFocus
            placeholder={asking === 'rejected' ? 'Why is this document not acceptable? The vendor will see this.' : 'What should the vendor upload? The vendor will see this.'}
            className="w-full px-3 py-2 border rounded-lg text-xs text-gray-800 focus:outline-none focus:ring-2 focus:ring-purple-500"
            data-testid={`review-reason-${doc.key}`}
          />
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={send} className={`${button} bg-gray-800 text-white border-gray-800`}>
              {asking === 'rejected' ? 'Reject and tell the vendor' : 'Send to vendor'}
            </button>
            <button type="button" disabled={busy} onClick={() => { setAsking(null); setReason(''); }} className={`${button} bg-white text-gray-600`}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {doc.file && doc.status !== 'verified' && (
            <button type="button" disabled={busy} onClick={() => onDecide(doc, 'verified')} className={`${button} bg-green-50 text-green-700 border-green-200 hover:bg-green-100`}>Verify</button>
          )}
          {doc.status !== 'resubmission_required' && (
            <button type="button" disabled={busy} onClick={() => setAsking('resubmission_required')} className={`${button} bg-orange-50 text-orange-700 border-orange-200 hover:bg-orange-100`}>
              {doc.file ? 'Ask to re-upload' : 'Ask vendor to upload'}
            </button>
          )}
          {doc.file && doc.status !== 'rejected' && (
            <button type="button" disabled={busy} onClick={() => setAsking('rejected')} className={`${button} bg-red-50 text-red-700 border-red-200 hover:bg-red-100`}>Reject</button>
          )}
          {doc.status !== 'pending' && (
            <button type="button" disabled={busy} onClick={() => onDecide(doc, 'pending')} className={`${button} bg-white text-gray-600 hover:bg-gray-50`}>Undo</button>
          )}
        </div>
      ))}
    </div>
  );
};

/** Admin checks each document of a vendor application, and sends back the ones that need a new copy. */
const VendorDocumentReviewPanel = ({ vendorId }) => {
  const [review, setReview] = useState(null);
  const [busy, setBusy] = useState(false);
  const url = `/admin/vendors/${vendorId}/kyc-review`;

  const load = useCallback(
    () => api.get(url, { skipErrorToast: true }).then((res) => setReview(res?.data ?? res)).catch(() => {}),
    [url],
  );

  useEffect(() => {
    load();
    // The vendor may have uploaded a new file while this tab was in the background
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const decide = async (doc, status, reason) => {
    setBusy(true);
    try {
      const res = await api.patch(`${url}/${doc.key}`, { status, reason, version: doc.version }, { skipErrorToast: true });
      setReview(res?.data ?? res);
      toast.success(status === 'verified' ? `${doc.label} verified` : status === 'pending' ? 'Back to pending' : 'Sent to the vendor');
      return true;
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save. Please try again.');
      if (err.response?.status === 409) load();
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!review) return null;

  const uploaded = review.documents.filter((d) => d.file);
  const verified = uploaded.filter((d) => d.status === 'verified').length;
  const groups = [...new Set(review.documents.map((d) => d.group))];

  return (
    <div className="mt-6 space-y-4" data-testid="vendor-document-review">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-bold text-gray-800">Document verification</h3>
          <p className="text-xs text-gray-500">
            Reference number: <span className="font-mono font-semibold text-gray-700" data-testid="review-reference">{review.referenceNumber}</span>
          </p>
        </div>
        <span className="text-xs font-semibold text-gray-600" data-testid="review-progress">{verified} of {uploaded.length} documents verified</span>
      </div>

      {review.mobile && (
        <p className="text-xs text-gray-600" data-testid="review-mobile">
          Mobile number {review.mobile.phone}:{' '}
          <span className={review.mobile.verified ? 'font-semibold text-green-700' : 'font-semibold text-orange-700'}>
            {review.mobile.verified ? 'verified by SMS' : 'not verified yet'}
          </span>
        </p>
      )}

      {review.documentsDeletedAt && (
        <p className="text-xs text-gray-700 bg-gray-100 rounded-lg p-2" data-testid="review-documents-deleted">
          The KYC files of this rejected application were deleted on {new Date(review.documentsDeletedAt).toLocaleDateString('en-IN')}, at the end of the retention period.
        </p>
      )}

      {review.canReview && (
        <p className="text-xs text-gray-500">
          Open each file and verify it. If one is wrong, ask for a re-upload or reject it: the vendor gets your reason by email and can upload a new copy. The vendor can be approved once every document is verified.
        </p>
      )}

      {groups.map((group) => (
        <div key={group} className="p-4 bg-gray-50 rounded-xl border space-y-2">
          <h4 className="font-bold text-gray-800 text-sm">{group}</h4>
          {group === 'Agreement' && review.agreement && (
            <div className="text-xs text-gray-600 space-y-1" data-testid="review-agreement-details">
              <p>
                {review.agreement.method === 'online'
                  ? <>Signed online by <span className="font-semibold text-gray-800">{review.agreement.signer?.name}</span> ({review.agreement.signer?.designation}), confirmed with a code sent to their email.</>
                  : <>Signed copy uploaded by the vendor. Check that it is signed by someone who may sign for the business.</>}
                {' '}{new Date(review.agreement.signedAt).toLocaleString('en-IN')}
              </p>
              <p>
                Agreement version {review.agreement.version}
                {review.agreement.file && <> · <a href={review.agreement.file} target="_blank" rel="noreferrer" className="text-purple-600 hover:underline font-semibold">View the agreement they signed</a></>}
              </p>
              {review.agreement.currentVersion && review.agreement.currentVersion !== review.agreement.version && (
                <p className="text-orange-700">A newer version ({review.agreement.currentVersion}) has been published since. Ask to re-upload if they should sign that one.</p>
              )}
            </div>
          )}
          {review.documents.filter((d) => d.group === group && (review.canReview || d.file)).map((doc) => (
            <DocumentRow key={doc.key} doc={doc} canReview={review.canReview} busy={busy} onDecide={decide} />
          ))}
        </div>
      ))}
    </div>
  );
};

export default VendorDocumentReviewPanel;
