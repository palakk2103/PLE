/**
 * Who takes part in a B2B RFQ's main conversation (rfq.negotiationMessages).
 *
 * The conversation follows the RFQ's routing, so the Super Admin is not put into every RFQ:
 *   - 'vendor'   : RFQ for a vendor's product, or raised by the Super Admin for a vendor.
 *                  The buyer company talks straight to that vendor. The Super Admin takes part
 *                  only if they raised the RFQ; otherwise they can read it but not post in it.
 *   - 'ple'      : RFQ for a PLE product or PLE managed shop. PLE (Super Admin) is the seller.
 *   - 'brokered' : custom item with no owner. The Super Admin invites vendors and compares quotes,
 *                  so they are the buyer's counterpart. Each invited vendor has a private line
 *                  with the Super Admin on its quotation (quotation.messages).
 */
import { createNotification } from './notification.service.js';
import { getIO } from '../config/socket.js';
import ApiError from '../utils/ApiError.js';

export const ROLE_LABELS = {
    b2bAdmin: 'Company Admin',
    B2BAdmin: 'Company Admin',
    b2bEmployee: 'Company Employee',
    Employee: 'Company Employee',
    SuperAdmin: 'Super Admin',
    Vendor: 'Vendor',
};

const idOf = (v) => (v?._id || v ? String(v?._id || v) : '');

export const conversationMode = (rfq) => {
    if (rfq?.targetType === 'vendor') return 'vendor';
    if (rfq?.targetType === 'admin') return 'ple';
    return 'brokered';
};

/** Who raised the RFQ. Older RFQs have no initiatedBy, so it is worked out from the creator fields. */
export const initiatorOf = (rfq) => {
    const stored = rfq?.initiatedBy;
    if (stored?.role) return { role: stored.role, id: idOf(stored.id), name: stored.name || ROLE_LABELS[stored.role] };
    if (rfq?.createdByEmployeeId) return { role: 'b2bEmployee', id: idOf(rfq.createdByEmployeeId), name: rfq.createdByEmployeeId?.name || 'Company Employee' };
    if (rfq?.createdByAdminId) return { role: 'b2bAdmin', id: idOf(rfq.createdByAdminId), name: rfq.createdByAdminId?.name || 'Company Admin' };
    return { role: null, id: '', name: '' };
};

export const raisedBySuperAdmin = (rfq) => initiatorOf(rfq).role === 'SuperAdmin';

/** True if the Super Admin is a participant (not just a monitor) in the main conversation. */
export const adminInThread = (rfq) => conversationMode(rfq) !== 'vendor' || raisedBySuperAdmin(rfq);

/** True if this vendor is a participant in the main conversation. */
export const vendorInThread = (rfq, vendorId) =>
    conversationMode(rfq) === 'vendor' && !!vendorId && idOf(rfq.sellerId) === String(vendorId);

/** Name of the vendor or shop the RFQ is routed to. */
export const targetNameOf = (rfq) => {
    if (rfq?.targetName) return rfq.targetName;
    const mode = conversationMode(rfq);
    if (mode === 'vendor') return rfq.sellerId?.storeName || rfq.sellerId?.name || 'Vendor';
    if (mode === 'ple') return 'PLE';
    return '';
};

/** Everyone in the main conversation, for display ("Acme Ltd (Company) · Sharma Traders (Vendor)"). */
export const participantsOf = (rfq) => {
    const list = [{ side: 'company', role: 'Company', name: rfq.companyName || 'Buyer company' }];
    const mode = conversationMode(rfq);
    if (mode === 'vendor') list.push({ side: 'vendor', role: 'Vendor', name: targetNameOf(rfq) });
    if (mode === 'ple') list.push({ side: 'admin', role: 'Seller (PLE)', name: targetNameOf(rfq) });
    if (adminInThread(rfq) && mode !== 'ple') list.push({ side: 'admin', role: 'Super Admin', name: 'PLE Super Admin' });
    return list;
};

/** Older messages were saved without a role or organisation; fill them in for display. */
export const withSenderIdentity = (messages = [], rfq) =>
    (messages || []).map((raw) => {
        const m = typeof raw?.toObject === 'function' ? raw.toObject() : { ...raw };
        if (!m.senderRole) m.senderRole = ROLE_LABELS[m.senderType] || m.senderType;
        if (!m.senderOrg) {
            if (m.senderType === 'SuperAdmin') m.senderOrg = 'PLE';
            else if (m.senderType === 'Vendor') m.senderOrg = m.senderName;
            else m.senderOrg = rfq?.companyName || '';
        }
        return m;
    });

/** The routing summary every RFQ view carries, so each screen can label the conversation the same way. */
export const conversationInfo = (rfq) => {
    const initiator = initiatorOf(rfq);
    return {
        mode: conversationMode(rfq),
        initiatedBy: { role: initiator.role, roleLabel: ROLE_LABELS[initiator.role] || '', name: initiator.name },
        raisedBySuperAdmin: initiator.role === 'SuperAdmin',
        targetName: targetNameOf(rfq),
        adminInThread: adminInThread(rfq),
        participants: participantsOf(rfq),
    };
};

/** A draft has not been sent to anyone, and a rejected RFQ is closed, so neither takes messages. */
export const assertConversationOpen = (rfq) => {
    if (rfq.status === 'Draft') throw new ApiError(400, 'Submit the RFQ before starting a conversation.');
    if (rfq.status === 'Rejected') throw new ApiError(400, 'This RFQ is closed (Rejected). New messages cannot be sent.');
};

const sideOf = (senderType) => {
    if (senderType === 'Vendor') return 'vendor';
    if (senderType === 'SuperAdmin') return 'admin';
    return 'company';
};

/**
 * Adds a message to the main conversation, saves the RFQ, tells the other participants and pushes it live.
 * `sender`: { id, type: 'b2bAdmin'|'b2bEmployee'|'Vendor'|'SuperAdmin', name, org }
 */
export const postThreadMessage = async ({ rfq, sender, message, attachments = [], isInternalNote = false }) => {
    assertConversationOpen(rfq);
    rfq.negotiationMessages.push({
        senderId: sender.id,
        senderType: sender.type,
        senderName: sender.name,
        senderRole: ROLE_LABELS[sender.type] || sender.type,
        senderOrg: sender.org,
        message,
        attachments,
        isInternalNote: !!isInternalNote,
    });
    await rfq.save();
    const saved = rfq.negotiationMessages[rfq.negotiationMessages.length - 1];

    if (!isInternalNote) await notifyThreadParticipants(rfq, sender, message);

    const room = !isInternalNote ? `rfq_${rfq._id}` : sideOf(sender.type) === 'admin' ? `rfq_${rfq._id}_admin` : `rfq_${rfq._id}_b2b`;
    try {
        getIO().to(room).emit('new_internal_message', { rfqId: rfq._id, message: saved });
        // Refreshes the Super Admin's RFQ conversations inbox. A buyer team's private note is not shown there.
        if (!(isInternalNote && sideOf(sender.type) === 'company')) getIO().to('admin_room').emit('rfq_conversation_update', { rfqId: String(rfq._id) });
    } catch (err) {
        console.warn('RFQ message socket push failed:', err.message);
    }
    return saved;
};

/** Notifies every participant of the main conversation except the sender's side. */
export const notifyThreadParticipants = async (rfq, sender, message) => {
    const from = sideOf(sender.type);
    const org = sender.org && sender.org !== sender.name ? `, ${sender.org}` : '';
    const who = `${sender.name} (${ROLE_LABELS[sender.type] || sender.type}${org})`;
    const preview = String(message || '').slice(0, 80);
    const data = { rfqId: rfq.rfqId, id: String(rfq._id) };
    const title = `New message on RFQ ${rfq.rfqId}`;
    const text = `${who}: ${preview}`;
    const jobs = [];

    if (from !== 'company') {
        const companyUser = rfq.createdByEmployeeId || rfq.createdByAdminId;
        if (companyUser) jobs.push(createNotification({ recipientId: idOf(companyUser), recipientType: 'user', title, message: text, type: 'system', data }));
    }
    if (from !== 'vendor' && conversationMode(rfq) === 'vendor' && rfq.sellerId) {
        jobs.push(createNotification({ recipientId: idOf(rfq.sellerId), recipientType: 'vendor', title, message: text, type: 'system', data }));
    }
    if (from !== 'admin' && adminInThread(rfq)) {
        jobs.push(createNotification({ recipientType: 'admin', title, message: `${text} (${rfq.companyName}${targetNameOf(rfq) ? ` → ${targetNameOf(rfq)}` : ''})`, type: 'system', data }));
    }
    await Promise.all(jobs.map((j) => j.catch((err) => console.warn('RFQ message notification failed:', err.message))));
};
