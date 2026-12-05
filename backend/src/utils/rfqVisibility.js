import { conversationInfo, withSenderIdentity } from '../services/rfqConversation.service.js';

/**
 * Internal notes belong to ONE side of an RFQ discussion:
 *  - a note written by the B2B buyer's team is private to that team (hidden from PLE admin)
 *  - a note written by PLE admin is private to admins (hidden from the B2B buyer)
 *  - a vendor never sees anyone's internal notes
 * `viewer` is 'admin' (platform staff), 'b2b' (the buyer's company) or 'vendor'.
 */
export const SPAM_ACTIONS = new Set(['Flagged as Spam', 'Spam Flag Cleared']);

export const filterNegotiationMessages = (messages = [], viewer) =>
    (messages || []).filter((m) => {
        if (!m?.isInternalNote) return true;
        if (viewer === 'vendor') return false;
        const fromAdmin = m.senderType === 'SuperAdmin';
        return viewer === 'admin' ? fromAdmin : !fromAdmin;
    });

export const rfqForViewer = (rfqDoc, viewer) => {
    if (!rfqDoc) return rfqDoc;
    const obj = typeof rfqDoc.toObject === 'function' ? rfqDoc.toObject() : { ...rfqDoc };
    obj.negotiationMessages = withSenderIdentity(filterNegotiationMessages(obj.negotiationMessages, viewer), obj);
    (obj.quotations || []).forEach((q) => { q.messages = withSenderIdentity(q.messages, obj); });
    obj.conversation = conversationInfo(obj);
    if (viewer !== 'admin') {
        // Admin moderation only: the flag and its audit entries (they quote the reason).
        delete obj.spamFlag;
        obj.approvalHistory = (obj.approvalHistory || []).filter((h) => !SPAM_ACTIONS.has(h.action));
    }
    return obj;
};
