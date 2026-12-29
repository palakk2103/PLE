import { useState } from 'react';

// Business accounts and vendors must say why they are withdrawing their deletion request.
const WithdrawDeletionModal = ({ open, busy, onSubmit, onClose }) => {
  const [reason, setReason] = useState('');
  if (!open) return null;

  return (
    <div className="fixed inset-0 bg-black/60 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="withdraw-deletion-title">
      <div className="bg-white rounded-2xl p-6 shadow-2xl max-w-md w-full space-y-4">
        <div>
          <h3 id="withdraw-deletion-title" className="text-lg font-bold text-gray-900">Withdraw deletion request</h3>
          <p className="text-xs text-gray-500 mt-1">Your account will work normally again, with all its data.</p>
        </div>
        <label className="block text-xs font-bold text-gray-700">
          Why are you withdrawing it? <span className="text-red-500">*</span>
          <textarea
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. We have decided to continue our business on PLE"
            className="mt-1.5 w-full px-3.5 py-2 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm font-normal bg-white resize-none"
          />
        </label>
        <div className="flex gap-2">
          <button type="button" disabled={!reason.trim() || busy} onClick={() => onSubmit(reason.trim())}
            className="flex-1 py-3 rounded-xl bg-[#7B0A0A] text-white font-bold text-sm disabled:opacity-50">
            {busy ? 'Withdrawing...' : 'Withdraw request'}
          </button>
          <button type="button" disabled={busy} onClick={() => { setReason(''); onClose(); }}
            className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-700 font-bold text-sm">
            Keep request
          </button>
        </div>
      </div>
    </div>
  );
};

export default WithdrawDeletionModal;
