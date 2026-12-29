import { FiShield, FiUser, FiTruck, FiUsers } from 'react-icons/fi';
import { raisedByLine, participantsLine } from '../../utils/rfqConversation';

/**
 * Shows who raised an RFQ, which vendor/shop it is for, and who is in its conversation.
 * `viewer`: 'b2b' | 'vendor' | 'admin'.
 */
const RfqRoutingBanner = ({ rfq, viewer, className = '' }) => {
  const c = rfq?.conversation;
  if (!c) return null;
  const bySuperAdmin = c.raisedBySuperAdmin;
  const monitorOnly = viewer === 'admin' && !c.adminInThread;

  return (
    <div className={`rounded-2xl border p-3.5 text-xs flex flex-col gap-2 ${bySuperAdmin ? 'bg-indigo-50 border-indigo-200' : 'bg-slate-50 border-slate-200'} ${className}`} data-testid="rfq-routing-banner">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="flex items-center gap-1.5 font-semibold text-gray-600">
          {bySuperAdmin ? <FiShield className="text-indigo-600" /> : <FiUser className="text-gray-500" />}
          Raised by:
          <b className={bySuperAdmin ? 'text-indigo-700' : 'text-gray-900'}>{raisedByLine(rfq) || '—'}</b>
          {bySuperAdmin && <span className="ml-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-black uppercase tracking-wide">From Super Admin</span>}
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-gray-600">
          <FiTruck className="text-gray-500" />
          {c.mode === 'brokered' ? 'Sourcing:' : 'For:'}
          <b className="text-gray-900">
            {c.mode === 'brokered' ? 'Vendors invited by the Super Admin' : `${c.targetName}${c.mode === 'ple' ? ' (PLE shop)' : ' (Vendor)'}`}
          </b>
        </span>
        <span className="flex items-center gap-1.5 font-semibold text-gray-600">
          Buyer: <b className="text-gray-900">{rfq.companyName}</b>
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-gray-500 font-medium">
        <FiUsers className="text-gray-400" /> Conversation: <span className="text-gray-700 font-semibold">{participantsLine(rfq)}</span>
        {monitorOnly && <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[9px] font-black uppercase">You are monitoring (read-only)</span>}
      </div>
    </div>
  );
};

export default RfqRoutingBanner;
