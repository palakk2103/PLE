import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import api from '../../../../shared/utils/api';
import socketService from '../../../../shared/utils/socket';
import TransactionBox from '../../../../shared/components/TransactionBox';
import SourceNowTransactionBox from '../../../../shared/components/sourceNow/TransactionBox';

/** The in-chat deal (price proposal) for a normal store conversation, buyer side. */
const DealBox = ({ threadId, onClose }) => {
  const navigate = useNavigate();
  const [proposal, setProposal] = useState(null);
  const [busy, setBusy] = useState(false);
  const base = `/user/chat/vendor/threads/${threadId}/proposal`;

  useEffect(() => {
    let active = true;
    api.get(base)
      .then((res) => { if (active) setProposal(res?.data?.data || res?.data || null); })
      .catch(() => {});

    // The chat page has already joined this thread's room
    const socket = socketService.getSocket();
    const onUpdate = (p) => {
      if (p?.threadId && String(p.threadId) !== String(threadId)) return;
      setProposal(p);
    };
    socket?.on('transaction_proposal_updated', onUpdate);
    return () => {
      active = false;
      socket?.off('transaction_proposal_updated', onUpdate);
    };
  }, [base, threadId]);

  const respond = async (proposalId, body, success, failure) => {
    try {
      setBusy(true);
      const res = await api.post(`${base}/${proposalId}/respond`, body);
      setProposal(res?.data?.data || res?.data);
      toast.success(success);
    } catch (err) {
      toast.error(err?.response?.data?.message || failure);
    } finally {
      setBusy(false);
    }
  };

  const checkout = async (p) => {
    try {
      setBusy(true);
      const res = await api.post(`${base}/${p._id}/checkout`);
      navigate('/checkout', { state: { proposalCheckout: res?.data?.data || res?.data } });
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Failed to prepare official checkout.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <TransactionBox
      proposal={proposal}
      isVendor={false}
      onAccept={(id) => respond(id, { action: 'ACCEPT' }, 'Proposal accepted! You can proceed to official checkout.', 'Failed to accept proposal.')}
      onDecline={(reason) => proposal?._id && respond(proposal._id, { action: 'REJECT', rejectionReason: reason }, 'Proposal declined.', 'Failed to decline proposal.')}
      onCheckout={checkout}
      isSubmitting={busy}
      onCloseMobile={onClose}
      className="h-full rounded-none border-0"
    />
  );
};

/** Transaction Box beside a B2B Shop Chat: the Source Now ticket's box, or the chat's price proposal. */
const ShopChatTransactionBox = ({ thread, onClose }) => (
  <div data-testid="shop-chat-transaction-box" className="h-full w-full">
    {thread.productRequestId ? (
      <div className="h-full w-full overflow-y-auto bg-gray-50">
        <div className="flex justify-end p-2 pb-0">
          <button type="button" onClick={onClose} className="px-3 py-1 text-xs font-bold text-gray-600 rounded-lg hover:bg-gray-100">Close</button>
        </div>
        <div className="p-3">
          <SourceNowTransactionBox key={thread.productRequestId} role="customer" requestId={thread.productRequestId} />
        </div>
      </div>
    ) : (
      <DealBox key={thread._id} threadId={thread._id} onClose={onClose} />
    )}
  </div>
);

export default ShopChatTransactionBox;
