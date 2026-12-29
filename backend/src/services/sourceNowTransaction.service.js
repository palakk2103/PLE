import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import ProductRequest from '../models/ProductRequest.model.js';
import PurchaseOrder from '../models/PurchaseOrder.model.js';
import Settings from '../models/Settings.model.js';
import Vendor from '../models/Vendor.model.js';
import User from '../models/User.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import Order from '../models/Order.model.js';
import Notification from '../models/Notification.model.js';
import VendorChatThread from '../models/VendorChatThread.model.js';
import VendorChatMessage from '../models/VendorChatMessage.model.js';
import { toDeliveryDate } from '../utils/deliveryEstimate.js';

/**
 * SourceNow transaction lifecycle (Procurement Requirements §8, §10, §11, §12.2, §16).
 *
 * A SourceNow ticket (ProductRequest) carries:
 *  - procurementState + stateHistory: the canonical state machine below
 *  - transactionProposals: versioned, append-only commercial proposals (the Transaction Box)
 *  - transaction: customer + vendor confirmations, locked terms, obligations, PO link,
 *    cancellation and dispute records
 *
 * A price mentioned in chat never creates a transaction: only an explicit vendor FINAL proposal,
 * explicitly confirmed by the customer and then by the vendor, does (§11).
 */

export const STATES = Object.freeze({
    TICKET_CREATED: 'TICKET_CREATED',
    AWAITING_ADMIN_REVIEW: 'AWAITING_ADMIN_REVIEW',
    VENDOR_ASSIGNED: 'VENDOR_ASSIGNED',
    VENDOR_RESPONDED: 'VENDOR_RESPONDED',
    NEGOTIATION_IN_PROGRESS: 'NEGOTIATION_IN_PROGRESS',
    FINAL_PROPOSAL_SUBMITTED: 'FINAL_PROPOSAL_SUBMITTED',
    AWAITING_CUSTOMER_CONFIRMATION: 'AWAITING_CUSTOMER_CONFIRMATION',
    AWAITING_VENDOR_CONFIRMATION: 'AWAITING_VENDOR_CONFIRMATION',
    TRANSACTION_CONFIRMED: 'TRANSACTION_CONFIRMED',
    PO_GENERATED: 'PO_GENERATED',
    PAYMENT_PENDING: 'PAYMENT_PENDING',
    PAYMENT_COMPLETED: 'PAYMENT_COMPLETED',
    FULFILMENT_IN_PROGRESS: 'FULFILMENT_IN_PROGRESS',
    COMPLETED: 'COMPLETED',
    REJECTED: 'REJECTED',
    EXPIRED: 'EXPIRED',
    DISPUTED: 'DISPUTED',
    CANCELLED: 'CANCELLED',
    REFUNDED: 'REFUNDED',
});

export const STATE_LABELS = Object.freeze({
    TICKET_CREATED: 'Ticket Created',
    AWAITING_ADMIN_REVIEW: 'Awaiting Admin Review',
    VENDOR_ASSIGNED: 'Vendor Assigned',
    VENDOR_RESPONDED: 'Vendor Responded',
    NEGOTIATION_IN_PROGRESS: 'Negotiation in Progress',
    FINAL_PROPOSAL_SUBMITTED: 'Final Proposal Submitted',
    AWAITING_CUSTOMER_CONFIRMATION: 'Awaiting Customer Confirmation',
    AWAITING_VENDOR_CONFIRMATION: 'Awaiting Vendor Confirmation',
    TRANSACTION_CONFIRMED: 'Transaction Confirmed',
    PO_GENERATED: 'PO Generated',
    PAYMENT_PENDING: 'Payment Pending',
    PAYMENT_COMPLETED: 'Payment Completed',
    FULFILMENT_IN_PROGRESS: 'Fulfilment in Progress',
    COMPLETED: 'Completed',
    REJECTED: 'Rejected',
    EXPIRED: 'Expired',
    DISPUTED: 'Disputed',
    CANCELLED: 'Cancelled',
    REFUNDED: 'Refunded',
});

/** States in which the commercial terms are locked (§11.2). */
export const BINDING_STATES = new Set([
    STATES.TRANSACTION_CONFIRMED, STATES.PO_GENERATED, STATES.PAYMENT_PENDING,
    STATES.PAYMENT_COMPLETED, STATES.FULFILMENT_IN_PROGRESS, STATES.COMPLETED,
]);
const TERMINAL_STATES = new Set([STATES.COMPLETED, STATES.REJECTED, STATES.EXPIRED, STATES.CANCELLED, STATES.REFUNDED]);
/** States in which a vendor may still put forward (new versions of) proposals. */
const PROPOSAL_OPEN_STATES = new Set([
    STATES.VENDOR_RESPONDED, STATES.NEGOTIATION_IN_PROGRESS, STATES.FINAL_PROPOSAL_SUBMITTED,
    STATES.AWAITING_CUSTOMER_CONFIRMATION, STATES.AWAITING_VENDOR_CONFIRMATION,
]);

const LEGACY_STATUS_MAP = {
    'Submitted': STATES.AWAITING_ADMIN_REVIEW,
    'Under Review': STATES.AWAITING_ADMIN_REVIEW,
    'Admin Review': STATES.AWAITING_ADMIN_REVIEW,
    'PLE Sourcing': STATES.VENDOR_ASSIGNED,
    'Vendor Sourcing': STATES.VENDOR_ASSIGNED,
    'Vendor Window Open': STATES.VENDOR_ASSIGNED,
    'Vendor Released': STATES.VENDOR_ASSIGNED,
    'Seller Responded': STATES.VENDOR_RESPONDED,
    'Vendor Accepted': STATES.VENDOR_RESPONDED,
    'Vendor Fulfillment': STATES.VENDOR_RESPONDED,
    'Quotation Submitted': STATES.NEGOTIATION_IN_PROGRESS,
    'Negotiation': STATES.NEGOTIATION_IN_PROGRESS,
    'Final Proposal': STATES.AWAITING_CUSTOMER_CONFIRMATION,
    'Customer Approved': STATES.AWAITING_CUSTOMER_CONFIRMATION,
    'Accepted': STATES.AWAITING_CUSTOMER_CONFIRMATION,
    'Transaction Confirmed': STATES.TRANSACTION_CONFIRMED,
    'Confirmed': STATES.PAYMENT_COMPLETED,
    'Completed': STATES.COMPLETED,
    'Product Added': STATES.COMPLETED,
    'Rejected': STATES.REJECTED,
    'Cancelled': STATES.CANCELLED,
    'Expired': STATES.EXPIRED,
    'Disputed': STATES.DISPUTED,
};

/** Canonical state for a legacy `status` value (or undefined). */
export const legacyStatusToState = (status) => LEGACY_STATUS_MAP[status];

/** The canonical state of a request, mapping legacy records from their old `status`. */
export const currentState = (request) => request?.procurementState || LEGACY_STATUS_MAP[request?.status] || STATES.AWAITING_ADMIN_REVIEW;

/** Moves the request to `state` (in memory; caller saves) and records it in stateHistory. */
export const setState = (request, state, { by, byRole = 'system', note } = {}) => {
    if (!STATES[state]) throw new Error(`Unknown SourceNow state ${state}`);
    if (request.procurementState === state) return;
    request.procurementState = state;
    request.stateHistory = request.stateHistory || [];
    request.stateHistory.push({ state, at: new Date(), by, byRole, note });
};

/** Advances to `state` only from one of `fromStates` (used by hooks in existing flows). */
export const advanceIfIn = (request, fromStates, state, meta) => {
    if (fromStates.includes(currentState(request))) setState(request, state, meta);
};

// ─── Disclosure / legal wording (editable by PLE, versioned) ──────────────────

export const TERMS_SETTINGS_KEY = 'sourceNowTerms';
export const DEFAULT_TERMS = Object.freeze({
    version: 1,
    disclosureText: 'By confirming, you agree to the final amount, taxes, delivery charges and payment terms shown above. Once both the customer and the vendor confirm, this becomes a binding purchase: the price, quantity and terms are locked and a Purchase Order is issued.',
    cancellationPolicy: 'After both parties confirm, neither party can cancel simply because they changed their mind. Cancellation is possible only by mutual agreement, or where PLE approves a cancellation under the applicable contract or law (for example, the vendor cannot supply). Refunds, disputes and breaches are handled by PLE under the applicable contracts and laws.',
    customerObligation: 'The customer must pay the confirmed amount according to the agreed payment terms.',
    vendorObligation: 'The vendor must supply the confirmed product/service, quantity and quality on the agreed delivery and warranty terms.',
    legalReviewNote: 'Wording pending review by PLE legal under the applicable contracts and laws.',
});

export const getTerms = async () => {
    const row = await Settings.findOne({ key: TERMS_SETTINGS_KEY }).lean();
    return { ...DEFAULT_TERMS, ...(row?.value || {}) };
};

/** Saves new wording; every change gets a new version so each confirmation records exactly what was shown. */
export const saveTerms = async (input, adminId) => {
    const current = await getTerms();
    const pick = (k) => (typeof input?.[k] === 'string' && input[k].trim() ? input[k].trim() : current[k]);
    const next = {
        disclosureText: pick('disclosureText'),
        cancellationPolicy: pick('cancellationPolicy'),
        customerObligation: pick('customerObligation'),
        vendorObligation: pick('vendorObligation'),
        legalReviewNote: typeof input?.legalReviewNote === 'string' ? input.legalReviewNote.trim() : current.legalReviewNote,
    };
    const changed = ['disclosureText', 'cancellationPolicy', 'customerObligation', 'vendorObligation', 'legalReviewNote'].some((k) => next[k] !== current[k]);
    const value = { ...next, version: changed ? Number(current.version || 1) + 1 : Number(current.version || 1), updatedBy: adminId ? String(adminId) : undefined, updatedAt: new Date() };
    await Settings.findOneAndUpdate({ key: TERMS_SETTINGS_KEY }, { $set: { value } }, { upsert: true });
    return value;
};

// ─── Proposals ────────────────────────────────────────────────────────────────

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const str = (v, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

/** Validates proposal input and computes amounts on the server (the client total is never trusted). */
export const buildProposalTerms = (input, request) => {
    const quantity = Number(input?.quantity ?? request.quantity);
    const unitPrice = Number(input?.unitPrice);
    const gstRate = Number(input?.gstRate ?? 0);
    const deliveryCharge = Number(input?.deliveryCharge ?? 0);
    if (!Number.isInteger(quantity) || quantity < 1) throw new ApiError(400, 'Quantity must be a whole number of at least 1.');
    if (!(unitPrice > 0)) throw new ApiError(400, 'Unit price must be greater than 0.');
    if (!(gstRate >= 0 && gstRate <= 28)) throw new ApiError(400, 'GST rate must be between 0% and 28%.');
    if (!(deliveryCharge >= 0)) throw new ApiError(400, 'Delivery charge cannot be negative.');
    const mode = input?.paymentTerms?.mode === 'PARTIAL_ADVANCE' ? 'PARTIAL_ADVANCE' : 'FULL_ADVANCE';
    const advancePercent = mode === 'PARTIAL_ADVANCE' ? Number(input?.paymentTerms?.advancePercent) : 100;
    if (mode === 'PARTIAL_ADVANCE' && !(advancePercent >= 1 && advancePercent <= 99)) {
        throw new ApiError(400, 'For a partial advance, the advance must be between 1% and 99%.');
    }
    let validUntil;
    if (input?.validUntil) {
        validUntil = new Date(input.validUntil);
        if (Number.isNaN(validUntil.getTime())) throw new ApiError(400, 'Invalid "valid until" date.');
        if (validUntil < new Date()) throw new ApiError(400, 'The "valid until" date must be in the future.');
    }
    const subtotal = round2(quantity * unitPrice);
    const taxAmount = round2(subtotal * gstRate / 100);
    return {
        itemName: str(input?.itemName, 200) || request.productName,
        specifications: str(input?.specifications) ?? request.description ?? '',
        quantity,
        unit: str(input?.unit, 30) || 'units',
        unitPrice: round2(unitPrice),
        subtotal,
        gstRate,
        taxAmount,
        deliveryCharge: round2(deliveryCharge),
        totalAmount: round2(subtotal + taxAmount + deliveryCharge),
        warranty: str(input?.warranty, 500) || '',
        deliveryEstimate: str(input?.deliveryEstimate, 200) || '',
        deliveryTerms: str(input?.deliveryTerms, 500) || '',
        paymentTerms: { mode, advancePercent, note: str(input?.paymentTerms?.note, 300) || '' },
        otherTerms: str(input?.otherTerms) || '',
        validUntil,
        remarks: str(input?.remarks) || '',
    };
};

export const activeProposal = (request) =>
    [...(request.transactionProposals || [])].reverse().find((p) => p.status === 'active') || null;

const proposalByVersion = (request, version) =>
    (request.transactionProposals || []).find((p) => p.version === Number(version)) || null;

// ─── Chat events (keep the ticket chat, Transaction Box and records in sync, §7) ───

export const postTransactionEvent = async (request, text) => {
    try {
        const threadId = request.chatThreadId?._id || request.chatThreadId;
        const thread = threadId
            ? await VendorChatThread.findById(threadId)
            : await VendorChatThread.findOne({ productRequestRef: request._id });
        if (!thread) return;
        const msg = await VendorChatMessage.create({ threadId: thread._id, senderType: 'system', senderId: null, message: `[Transaction] ${text}` });
        thread.lastActivity = new Date();
        thread.lastMessage = '[Transaction update]';
        await thread.save();
        try {
            const { getIO } = await import('../config/socket.js');
            getIO().to(`chat_${thread._id}`).emit('new_message', { id: msg._id, sender: 'system', message: msg.message, time: msg.createdAt });
            getIO().to(`chat_${thread._id}`).emit('sourcenow_transaction_updated', { requestId: request.requestId });
        } catch { /* socket not initialised (tests / scripts) */ }
    } catch (err) {
        console.warn('[SourceNowTransaction] could not post chat event:', err.message);
    }
};

export const notify = (recipientType, recipientId, title, message, request) =>
    Notification.create({
        ...(recipientId ? { recipientId } : {}),
        recipientType,
        type: 'system',
        title,
        message,
        data: { relatedId: String(request._id), onModel: 'ProductRequest', requestId: request.requestId },
    }).catch((err) => console.warn('[SourceNowTransaction] notification failed:', err.message));

/**
 * Vendor submits a quotation or FINAL proposal. Previous active versions are superseded (kept, not edited).
 * A new version voids a pending customer confirmation of an older version.
 */
export const submitProposal = async (request, vendorId, input) => {
    if (String(request.acceptedVendorId || '') !== String(vendorId)) {
        throw new ApiError(403, 'Only the vendor working on this SourceNow request can submit proposals.');
    }
    const state = currentState(request);
    if (BINDING_STATES.has(state)) throw new ApiError(409, 'The transaction is already confirmed; its terms are locked.');
    if (TERMINAL_STATES.has(state) || state === STATES.DISPUTED) throw new ApiError(400, `Proposals cannot be submitted while the request is ${STATE_LABELS[state]}.`);
    if (!PROPOSAL_OPEN_STATES.has(state)) throw new ApiError(400, 'Accept the request before submitting a proposal.');

    const kind = input?.kind === 'final' ? 'final' : 'quotation';
    const terms = buildProposalTerms(input, request);
    const vendor = await Vendor.findById(vendorId).select('storeName name').lean();
    const version = (request.transactionProposals || []).reduce((m, p) => Math.max(m, p.version), 0) + 1;

    for (const p of request.transactionProposals || []) {
        if (p.status === 'active') p.status = 'superseded';
    }
    request.transactionProposals.push({ ...terms, version, kind, vendorId, vendorName: vendor?.storeName || vendor?.name, status: 'active', createdBy: vendorId, createdAt: new Date() });

    // A new version replaces anything the customer had confirmed.
    if (request.transaction?.customerConfirmation?.at) {
        request.transaction.customerConfirmation = undefined;
        request.transaction.proposalVersion = undefined;
    }

    const by = { by: vendorId, byRole: 'vendor' };
    if (kind === 'final') {
        setState(request, STATES.FINAL_PROPOSAL_SUBMITTED, { ...by, note: `Final proposal v${version}: ₹${terms.totalAmount}` });
        setState(request, STATES.AWAITING_CUSTOMER_CONFIRMATION, { byRole: 'system' });
    } else {
        setState(request, STATES.NEGOTIATION_IN_PROGRESS, { ...by, note: `Quotation v${version}: ₹${terms.totalAmount}` });
    }
    // Legacy status keeps older screens consistent.
    request.status = 'Quotation Submitted';
    request.timeline.push({ status: 'Quotation Submitted', comment: `Vendor submitted ${kind === 'final' ? 'FINAL proposal' : 'quotation'} v${version}: ${terms.quantity} × ₹${terms.unitPrice} + GST ₹${terms.taxAmount} + delivery ₹${terms.deliveryCharge} = ₹${terms.totalAmount}.` });
    request.auditLog.push({ action: kind === 'final' ? 'FINAL_PROPOSAL_SUBMITTED' : 'QUOTATION_SUBMITTED', performedBy: vendorId, performerType: 'Vendor', reason: `v${version} total ₹${terms.totalAmount}` });

    // Legacy mirror so existing quotation screens keep working.
    const legacy = { vendorId, unitPrice: terms.unitPrice, totalPrice: terms.totalAmount, deliveryEstimate: terms.deliveryEstimate, additionalTerms: terms.otherTerms, notes: terms.remarks, status: 'Pending', submittedAt: new Date() };
    const idx = (request.vendorQuotations || []).findIndex((q) => String(q.vendorId) === String(vendorId));
    if (idx === -1) request.vendorQuotations.push(legacy); else request.vendorQuotations[idx] = legacy;

    await request.save();

    const label = kind === 'final' ? 'final proposal' : 'quotation';
    await postTransactionEvent(request, `Vendor submitted ${label} v${version}: ₹${terms.totalAmount.toLocaleString('en-IN')} total (${terms.quantity} ${terms.unit} × ₹${terms.unitPrice}, GST ${terms.gstRate}%, delivery ₹${terms.deliveryCharge}).${kind === 'final' ? ' Awaiting customer confirmation.' : ''}`);
    await notify('user', request.userId, kind === 'final' ? 'Final Proposal Received' : 'New Quotation Received', `The vendor sent a ${label} (v${version}) of ₹${terms.totalAmount} for "${request.productName}".${kind === 'final' ? ' Review and confirm it in the Transaction Box.' : ''}`, request);
    return request;
};

// ─── Mutual confirmation (§11.1) ─────────────────────────────────────────────

const resolveDeliveryAddress = async (userId, body) => {
    const { default: Address } = await import('../models/Address.model.js');
    const user = await User.findById(userId).select('name email phone').lean();
    if (body?.addressId) {
        if (!mongoose.isValidObjectId(body.addressId)) throw new ApiError(400, 'Invalid delivery address.');
        const a = await Address.findOne({ _id: body.addressId, userId }).lean();
        if (!a) throw new ApiError(400, 'Delivery address not found.');
        return { name: a.fullName || a.name || user?.name, email: user?.email, phone: a.phone || user?.phone, address: a.address, city: a.city, state: a.state, zipCode: a.zipCode, country: a.country || 'India' };
    }
    const s = body?.shippingAddress;
    if (s && s.address && s.city && s.state && s.zipCode) {
        return { name: s.name || user?.name, email: s.email || user?.email, phone: s.phone || user?.phone, address: s.address, city: s.city, state: s.state, zipCode: String(s.zipCode), country: s.country || 'India' };
    }
    throw new ApiError(400, 'Please choose the delivery address for this purchase.');
};

const assertDisclosureSeen = async (disclosureVersion) => {
    const terms = await getTerms();
    if (Number(disclosureVersion) !== Number(terms.version)) {
        throw new ApiError(409, 'The terms and cancellation conditions have been updated. Please review them again before confirming.');
    }
    return terms;
};

/** Step 1: the customer explicitly accepts the vendor's FINAL proposal (after seeing the disclosure). */
export const customerConfirm = async (request, user, body) => {
    if (String(request.userId) !== String(user.id || user._id)) throw new ApiError(403, 'Only the customer who raised this request can confirm it.');
    const state = currentState(request);
    if (state !== STATES.AWAITING_CUSTOMER_CONFIRMATION) {
        throw new ApiError(409, BINDING_STATES.has(state) ? 'This transaction is already confirmed.' : `There is no final proposal awaiting your confirmation (status: ${STATE_LABELS[state]}).`);
    }
    const proposal = activeProposal(request);
    if (!proposal || proposal.kind !== 'final') throw new ApiError(409, 'There is no final proposal to confirm.');
    if (Number(body?.proposalVersion) !== proposal.version) {
        throw new ApiError(409, `The vendor has revised the proposal (now v${proposal.version}). Please review the latest version before confirming.`);
    }
    if (proposal.validUntil && new Date(proposal.validUntil) < new Date()) throw new ApiError(409, 'This proposal has expired. Ask the vendor for a new one.');
    const terms = await assertDisclosureSeen(body?.disclosureVersion);
    const deliveryAddress = await resolveDeliveryAddress(request.userId, body);
    const userDoc = await User.findById(request.userId).select('name').lean();

    request.transaction = request.transaction || {};
    request.transaction.proposalVersion = proposal.version;
    request.transaction.customerConfirmation = { at: new Date(), by: request.userId, name: userDoc?.name, disclosureVersion: terms.version };
    request.transaction.deliveryAddress = deliveryAddress;
    setState(request, STATES.AWAITING_VENDOR_CONFIRMATION, { by: request.userId, byRole: 'customer', note: `Customer accepted final proposal v${proposal.version}.` });
    request.status = 'Customer Approved';
    request.timeline.push({ status: 'Customer Approved', comment: `Customer confirmed final proposal v${proposal.version} (₹${proposal.totalAmount}). Awaiting vendor confirmation.` });
    request.auditLog.push({ action: 'CUSTOMER_CONFIRMED_FINAL_PROPOSAL', performedBy: request.userId, performerType: 'User', reason: `v${proposal.version}, disclosure v${terms.version}` });
    await request.save();

    await postTransactionEvent(request, `Customer confirmed final proposal v${proposal.version} (₹${proposal.totalAmount.toLocaleString('en-IN')}). Awaiting vendor confirmation.`);
    await notify('vendor', request.acceptedVendorId, 'Customer Confirmed Your Final Proposal', `The customer confirmed v${proposal.version} for "${request.productName}". Confirm it to make the purchase binding.`, request);
    return request;
};

const formatAddress = (a) => (a ? [a.address, a.city, a.state].filter(Boolean).join(', ') + (a.zipCode ? ` - ${a.zipCode}` : '') : '');
export const PAYMENT_TERMS_TEXT = (pt) => (pt?.mode === 'PARTIAL_ADVANCE'
    ? `${pt.advancePercent}% advance, balance before dispatch${pt.note ? ` (${pt.note})` : ''}`
    : `100% advance payment${pt?.note ? ` (${pt.note})` : ''}`);

/**
 * Step 2: the vendor explicitly confirms. Records mutual confirmation, locks the terms and issues
 * exactly one PO linked to the ticket, all in one database transaction (§11.1, §12.2).
 */
export const vendorConfirm = async (requestId, vendorId, body) => {
    const terms = await assertDisclosureSeen(body?.disclosureVersion);
    const session = await mongoose.startSession();
    let result;
    try {
        await session.withTransaction(async () => {
            const request = await ProductRequest.findOne({ requestId }).session(session);
            if (!request) throw new ApiError(404, 'SourceNow request not found.');
            if (String(request.acceptedVendorId || '') !== String(vendorId)) throw new ApiError(403, 'Only the vendor working on this request can confirm it.');
            const state = currentState(request);
            if (state !== STATES.AWAITING_VENDOR_CONFIRMATION) {
                throw new ApiError(409, BINDING_STATES.has(state) ? 'This transaction is already confirmed.' : `The customer has not confirmed a final proposal yet (status: ${STATE_LABELS[state]}).`);
            }
            const proposal = proposalByVersion(request, request.transaction?.proposalVersion);
            if (!proposal || proposal.status !== 'active' || Number(body?.proposalVersion) !== proposal.version) {
                throw new ApiError(409, 'The proposal you are confirming is not the one the customer accepted. Refresh and review it again.');
            }

            const [vendor, buyer] = await Promise.all([
                Vendor.findById(vendorId).select('storeName name email phone').session(session).lean(),
                User.findById(request.userId).select('name email phone companyId').session(session).lean(),
            ]);
            const company = buyer?.companyId ? await B2BCompany.findById(buyer.companyId).session(session).lean() : null;
            const now = new Date();

            proposal.status = 'accepted';
            request.transaction.vendorConfirmation = { at: now, by: vendorId, name: vendor?.storeName || vendor?.name, disclosureVersion: terms.version };
            request.transaction.confirmedAt = now;
            // The vendor is now bound by the confirmed terms: no fulfillment-deadline auto-release.
            request.vendorFulfillmentExpiresAt = null;
            request.transaction.lockedTerms = {
                proposalVersion: proposal.version,
                itemName: proposal.itemName, specifications: proposal.specifications, quantity: proposal.quantity, unit: proposal.unit,
                unitPrice: proposal.unitPrice, subtotal: proposal.subtotal, gstRate: proposal.gstRate, taxAmount: proposal.taxAmount,
                deliveryCharge: proposal.deliveryCharge, totalAmount: proposal.totalAmount, warranty: proposal.warranty,
                deliveryEstimate: proposal.deliveryEstimate, deliveryTerms: proposal.deliveryTerms,
                paymentTerms: { mode: proposal.paymentTerms?.mode, advancePercent: proposal.paymentTerms?.advancePercent, note: proposal.paymentTerms?.note },
                otherTerms: proposal.otherTerms, vendorId, vendorName: proposal.vendorName,
                customerConfirmedAt: request.transaction.customerConfirmation?.at, vendorConfirmedAt: now,
            };
            request.transaction.disclosure = { version: terms.version, text: terms.disclosureText, cancellationPolicy: terms.cancellationPolicy };
            request.transaction.obligations = {
                customer: `${terms.customerObligation} Amount: ₹${proposal.totalAmount} (${PAYMENT_TERMS_TEXT(proposal.paymentTerms)}).`,
                vendor: `${terms.vendorObligation} ${proposal.quantity} ${proposal.unit} of "${proposal.itemName}"${proposal.deliveryEstimate ? `, delivery: ${proposal.deliveryEstimate}` : ''}${proposal.warranty ? `, warranty: ${proposal.warranty}` : ''}.`,
            };
            setState(request, STATES.TRANSACTION_CONFIRMED, { by: vendorId, byRole: 'vendor', note: `Mutually confirmed v${proposal.version}.` });

            const addr = request.transaction.deliveryAddress || {};
            const poNumber = `PO-SN-${request.requestId}`;
            let po;
            try {
                [po] = await PurchaseOrder.create([{
                    poNumber,
                    sourceType: 'SourceNow',
                    productRequestId: request._id,
                    productRequestRef: request.requestId,
                    proposalVersion: proposal.version,
                    buyerUserId: request.userId,
                    companyId: company?._id,
                    companyDetails: {
                        name: company?.companyName || buyer?.name || addr.name || 'Customer',
                        email: company?.businessEmail || buyer?.email || addr.email || 'Not available',
                        phone: company?.businessPhone || buyer?.phone || addr.phone || 'Not available',
                        address: company?.companyAddress || formatAddress(addr) || 'Not available',
                        gstin: company?.gstNumber || '',
                    },
                    sellerType: 'vendor',
                    vendorId,
                    vendorDetails: {
                        storeName: vendor?.storeName || vendor?.name || 'Vendor',
                        name: vendor?.name || vendor?.storeName || 'Vendor',
                        email: vendor?.email || 'Not available',
                        phone: vendor?.phone || 'Not available',
                    },
                    productDetails: { name: proposal.itemName, qty: proposal.quantity, unitPrice: proposal.unitPrice, totalPrice: proposal.subtotal },
                    terms: {
                        warranty: proposal.warranty || 'As agreed',
                        paymentTerms: PAYMENT_TERMS_TEXT(proposal.paymentTerms),
                        deliveryTerms: [proposal.deliveryEstimate, proposal.deliveryTerms].filter(Boolean).join(' — ') || 'As agreed',
                        termsConditions: [proposal.specifications && `Specifications: ${proposal.specifications}`, proposal.otherTerms, `Cancellation: ${terms.cancellationPolicy}`].filter(Boolean).join('\n'),
                    },
                    pricing: { subtotal: proposal.subtotal, tax: proposal.taxAmount, deliveryCharge: proposal.deliveryCharge, total: proposal.totalAmount },
                    deliveryInformation: { expectedDeliveryDate: toDeliveryDate(proposal.deliveryEstimate) || undefined, shippingAddress: formatAddress(addr) || 'Not available' },
                    status: 'Approved',
                    paymentStatus: 'Unpaid',
                }], { session });
            } catch (err) {
                if (err?.code === 11000) throw new ApiError(409, 'A Purchase Order has already been issued for this SourceNow request.');
                throw err;
            }

            request.transaction.purchaseOrderId = po._id;
            request.transaction.poNumber = po.poNumber;
            setState(request, STATES.PO_GENERATED, { byRole: 'system', note: `PO ${po.poNumber} issued.` });
            setState(request, STATES.PAYMENT_PENDING, { byRole: 'system', note: PAYMENT_TERMS_TEXT(proposal.paymentTerms) });
            request.status = 'Transaction Confirmed';
            request.timeline.push({ status: 'Transaction Confirmed', comment: `Both parties confirmed v${proposal.version} (₹${proposal.totalAmount}). Purchase Order ${po.poNumber} issued. Payment is now due.` });
            request.auditLog.push({ action: 'TRANSACTION_CONFIRMED', performedBy: vendorId, performerType: 'Vendor', reason: `Mutual confirmation of v${proposal.version}; PO ${po.poNumber}` });
            await request.save({ session });
            result = request;
        });
    } finally {
        await session.endSession();
    }

    await postTransactionEvent(result, `Transaction confirmed by both parties. Terms are now locked. Purchase Order ${result.transaction.poNumber} issued. Payment pending.`);
    await notify('user', result.userId, 'Purchase Confirmed', `Both parties confirmed "${result.productName}". PO ${result.transaction.poNumber} has been issued; payment is now due.`, result);
    await notify('admin', null, 'SourceNow Transaction Confirmed', `${result.requestId}: "${result.productName}" confirmed by both parties for ₹${result.transaction.lockedTerms.totalAmount}. PO ${result.transaction.poNumber}.`, result);
    return result;
};

// ─── Cancellation & disputes (§11.2) ─────────────────────────────────────────

const CANCEL_CATEGORIES = ['MUTUAL_AGREEMENT', 'LEGAL_EXCEPTION', 'VENDOR_UNABLE_TO_SUPPLY', 'PAYMENT_NOT_MADE', 'OTHER'];

/**
 * Before mutual confirmation the customer may withdraw the request (no obligation yet).
 * After it, nobody can cancel unilaterally: a party can only REQUEST cancellation; it takes
 * effect when the other party agrees (mutual) or PLE Admin approves it (legal/contractual exception).
 */
export const requestCancellation = async (request, { role, actorId, reason, category }) => {
    const state = currentState(request);
    if (TERMINAL_STATES.has(state)) throw new ApiError(400, `This request is already ${STATE_LABELS[state]}.`);
    const text = str(reason, 1000);
    if (!text) throw new ApiError(400, 'Please give a reason.');

    if (!BINDING_STATES.has(state)) {
        if (role !== 'customer') throw new ApiError(403, 'Before confirmation, a vendor withdraws by releasing the request instead.');
        for (const p of request.transactionProposals || []) if (p.status === 'active') p.status = 'withdrawn';
        setState(request, STATES.CANCELLED, { by: actorId, byRole: 'customer', note: `Withdrawn by customer before confirmation: ${text}` });
        request.status = 'Cancelled';
        request.windowStatus = request.windowStatus && request.windowStatus !== 'NONE' ? 'CLOSED' : request.windowStatus;
        request.vendorFulfillmentStatus = request.vendorFulfillmentStatus === 'IN_PROGRESS' ? 'RELEASED' : request.vendorFulfillmentStatus;
        request.timeline.push({ status: 'Cancelled', comment: `Customer withdrew the request before any binding confirmation. Reason: ${text}` });
        request.auditLog.push({ action: 'CUSTOMER_WITHDREW', performedBy: actorId, performerType: 'User', reason: text });
        await request.save();
        await postTransactionEvent(request, `Customer withdrew the request before confirmation. Reason: ${text}`);
        if (request.acceptedVendorId) await notify('vendor', request.acceptedVendorId, 'SourceNow Request Withdrawn', `The customer withdrew "${request.productName}" before confirmation.`, request);
        return { request, effect: 'CANCELLED' };
    }

    if (request.transaction?.cancellation?.status === 'REQUESTED') throw new ApiError(409, 'A cancellation request is already pending.');
    const cat = CANCEL_CATEGORIES.includes(category) ? category : 'OTHER';
    request.transaction.cancellation = { status: 'REQUESTED', requestedByRole: role, requestedBy: actorId, category: cat, reason: text, requestedAt: new Date() };
    request.timeline.push({ status: request.status, comment: `${role === 'customer' ? 'Customer' : 'Vendor'} requested cancellation (${cat}). The transaction stays binding unless the other party agrees or PLE approves it.` });
    request.auditLog.push({ action: 'CANCELLATION_REQUESTED', performedBy: actorId, performerType: role === 'customer' ? 'User' : 'Vendor', reason: `${cat}: ${text}` });
    await request.save();
    await postTransactionEvent(request, `${role === 'customer' ? 'Customer' : 'Vendor'} requested cancellation (${cat}): ${text}. It needs the other party's agreement or PLE approval.`);
    await notify(role === 'customer' ? 'vendor' : 'user', role === 'customer' ? request.acceptedVendorId : request.userId, 'Cancellation Requested', `A cancellation was requested for "${request.productName}". Review it in the Transaction Box.`, request);
    await notify('admin', null, 'SourceNow Cancellation Requested', `${request.requestId}: ${role} requested cancellation (${cat}).`, request);
    return { request, effect: 'REQUESTED' };
};

const applyBindingCancellation = (request, { by, byRole, note }) => {
    setState(request, STATES.CANCELLED, { by, byRole, note });
    request.status = 'Cancelled';
};

/** Once a binding cancellation is saved: cancel the PO and order and refund what was paid. Returns the fresh request. */
const settleAfterCancellation = async (request, meta) => {
    const { settleCancelledTransaction } = await import('./sourceNowPayment.service.js');
    return settleCancelledTransaction(request, meta);
};

/** The other party agrees to or declines a pending cancellation request. */
export const respondToCancellation = async (request, { role, actorId, agree }) => {
    const c = request.transaction?.cancellation;
    if (c?.status !== 'REQUESTED') throw new ApiError(400, 'There is no pending cancellation request.');
    if (c.requestedByRole === role) throw new ApiError(403, 'The other party must respond to your cancellation request.');
    c.counterpartyResponse = agree ? 'AGREED' : 'DECLINED';
    c.counterpartyRespondedAt = new Date();
    if (agree) {
        c.status = 'AGREED';
        applyBindingCancellation(request, { by: actorId, byRole: role, note: 'Cancelled by mutual agreement.' });
        request.timeline.push({ status: 'Cancelled', comment: 'Both parties agreed to cancel the transaction.' });
    } else {
        request.timeline.push({ status: request.status, comment: `${role === 'customer' ? 'Customer' : 'Vendor'} declined the cancellation request. It can be referred to PLE Admin.` });
    }
    request.auditLog.push({ action: agree ? 'CANCELLATION_AGREED' : 'CANCELLATION_DECLINED', performedBy: actorId, performerType: role === 'customer' ? 'User' : 'Vendor', reason: agree ? 'Mutual cancellation' : 'Declined' });
    await request.save();
    await postTransactionEvent(request, agree ? 'Both parties agreed to cancel. The transaction and its PO are cancelled.' : 'The cancellation request was declined. The transaction remains binding.');
    return agree ? settleAfterCancellation(request, { reason: `Mutual cancellation: ${c.reason}`, by: actorId, byRole: role }) : request;
};

/** PLE Admin decides a cancellation request that was not agreed (legal / contractual exceptions). */
export const adminDecideCancellation = async (request, { adminId, approve, note }) => {
    const c = request.transaction?.cancellation;
    if (c?.status !== 'REQUESTED') throw new ApiError(400, 'There is no pending cancellation request.');
    c.status = approve ? 'APPROVED' : 'REJECTED';
    c.decidedBy = adminId;
    c.decidedAt = new Date();
    c.decisionNote = str(note, 1000) || '';
    if (approve) {
        applyBindingCancellation(request, { by: adminId, byRole: 'admin', note: `Cancellation approved by PLE Admin (${c.category}). ${c.decisionNote}` });
        request.timeline.push({ status: 'Cancelled', comment: `PLE Admin approved the cancellation (${c.category}). ${c.decisionNote}` });
    } else {
        request.timeline.push({ status: request.status, comment: `PLE Admin rejected the cancellation request. The transaction remains binding. ${c.decisionNote}` });
    }
    request.auditLog.push({ action: approve ? 'CANCELLATION_APPROVED_BY_ADMIN' : 'CANCELLATION_REJECTED_BY_ADMIN', performedBy: adminId, performerType: 'Admin', reason: c.decisionNote || c.category });
    await request.save();
    await postTransactionEvent(request, approve ? `PLE Admin approved the cancellation. ${c.decisionNote}` : `PLE Admin rejected the cancellation request. The transaction remains binding. ${c.decisionNote}`);
    await notify('user', request.userId, approve ? 'Cancellation Approved' : 'Cancellation Rejected', `PLE Admin ${approve ? 'approved' : 'rejected'} the cancellation for "${request.productName}".`, request);
    await notify('vendor', request.acceptedVendorId, approve ? 'Cancellation Approved' : 'Cancellation Rejected', `PLE Admin ${approve ? 'approved' : 'rejected'} the cancellation for "${request.productName}".`, request);
    return approve ? settleAfterCancellation(request, { reason: `Cancellation approved by PLE (${c.category})`, by: adminId, byRole: 'admin' }) : request;
};

/** Either party raises a dispute on a binding transaction; PLE Admin resolves it. */
export const raiseDispute = async (request, { role, actorId, reason }) => {
    const state = currentState(request);
    if (!BINDING_STATES.has(state)) throw new ApiError(400, 'A dispute can only be raised on a confirmed transaction.');
    const text = str(reason, 1000);
    if (!text) throw new ApiError(400, 'Please describe the dispute.');
    request.transaction.dispute = { status: 'OPEN', raisedByRole: role, raisedBy: actorId, reason: text, raisedAt: new Date(), stateBeforeDispute: state };
    setState(request, STATES.DISPUTED, { by: actorId, byRole: role, note: text });
    request.status = 'Disputed';
    request.timeline.push({ status: 'Disputed', comment: `${role === 'customer' ? 'Customer' : 'Vendor'} raised a dispute: ${text}` });
    request.auditLog.push({ action: 'DISPUTE_RAISED', performedBy: actorId, performerType: role === 'customer' ? 'User' : 'Vendor', reason: text });
    await request.save();
    await postTransactionEvent(request, `${role === 'customer' ? 'Customer' : 'Vendor'} raised a dispute: ${text}. PLE Admin will review it.`);
    await notify('admin', null, 'SourceNow Dispute Raised', `${request.requestId}: ${role} raised a dispute.`, request);
    return request;
};

export const resolveDispute = async (request, { adminId, resolution, note }) => {
    const d = request.transaction?.dispute;
    if (d?.status !== 'OPEN' || currentState(request) !== STATES.DISPUTED) throw new ApiError(400, 'There is no open dispute.');
    if (!['RESUME', 'CANCEL'].includes(resolution)) throw new ApiError(400, 'Resolution must be RESUME or CANCEL.');
    d.status = 'RESOLVED';
    d.resolution = resolution;
    d.resolutionNote = str(note, 1000) || '';
    d.resolvedBy = adminId;
    d.resolvedAt = new Date();
    if (resolution === 'RESUME') {
        setState(request, d.stateBeforeDispute || STATES.PAYMENT_PENDING, { by: adminId, byRole: 'admin', note: `Dispute resolved, transaction resumed. ${d.resolutionNote}` });
        request.status = 'Transaction Confirmed';
    } else {
        applyBindingCancellation(request, { by: adminId, byRole: 'admin', note: `Dispute resolved by cancellation. ${d.resolutionNote}` });
    }
    request.timeline.push({ status: request.status, comment: `PLE Admin resolved the dispute (${resolution}). ${d.resolutionNote}` });
    request.auditLog.push({ action: 'DISPUTE_RESOLVED', performedBy: adminId, performerType: 'Admin', reason: `${resolution}: ${d.resolutionNote}` });
    await request.save();
    await postTransactionEvent(request, `PLE Admin resolved the dispute: ${resolution === 'RESUME' ? 'the transaction continues' : 'the transaction is cancelled'}. ${d.resolutionNote}`);
    return resolution === 'CANCEL' ? settleAfterCancellation(request, { reason: `Dispute resolved by cancellation: ${d.reason}`, by: adminId, byRole: 'admin' }) : request;
};

// ─── Transaction Box view (§8, §9.3) ──────────────────────────────────────────

const pickProposal = (p) => (p ? {
    version: p.version, kind: p.kind, status: p.status, vendorName: p.vendorName, itemName: p.itemName, specifications: p.specifications,
    quantity: p.quantity, unit: p.unit, unitPrice: p.unitPrice, subtotal: p.subtotal, gstRate: p.gstRate, taxAmount: p.taxAmount,
    deliveryCharge: p.deliveryCharge, totalAmount: p.totalAmount, warranty: p.warranty, deliveryEstimate: p.deliveryEstimate,
    deliveryTerms: p.deliveryTerms, paymentTerms: p.paymentTerms, paymentTermsText: PAYMENT_TERMS_TEXT(p.paymentTerms),
    otherTerms: p.otherTerms, validUntil: p.validUntil, remarks: p.remarks, createdAt: p.createdAt,
} : null);

/**
 * Everything the Transaction Box and ticket screens show, for `viewer` ('customer' | 'vendor' | 'admin').
 * Contact details of the other party are not included (communication stays on-platform).
 */
/**
 * §9.3 allocation history for each party. Admin: everything. Customer: who the request went to and when,
 * without internal admin notes. Vendor: only the entries that concern that vendor, never competitors' names.
 */
const ALLOCATION_LABEL = { ALLOCATED: 'Allocated by PLE', REASSIGNED: 'Reassigned by PLE', CONFIRMED: 'Vendor confirmed', REVOKED: 'Allocation withdrawn' };
export const allocationHistoryFor = (request, viewer, vendorIds) => {
    const all = request.allocationHistory || [];
    if (viewer === 'admin') return all;
    if (viewer === 'customer') {
        return all.map((h) => ({ action: h.action, label: ALLOCATION_LABEL[h.action] || h.action, vendorNames: h.vendorNames || [], at: h.at }));
    }
    if (viewer === 'vendor') {
        const mine = new Set((vendorIds?.length ? vendorIds : [request.acceptedVendorId?._id || request.acceptedVendorId]).filter(Boolean).map(String));
        if (!mine.size) return [];
        const has = (list) => (list || []).some((v) => mine.has(String(v)));
        return all
            .filter((h) => has(h.vendorIds) || has(h.addedVendorIds) || has(h.removedVendorIds))
            .map((h) => ({
                action: h.action,
                label: has(h.removedVendorIds) ? 'Removed from this request' : (ALLOCATION_LABEL[h.action] || h.action),
                at: h.at,
            }));
    }
    return undefined;
};

// A vendor reads their own state notes, plus the customer's and the system's once the request is
// theirs. Admin notes (which can name other vendors) never go to a vendor.
const vendorStateHistory = (request, mine) => {
    const isAccepted = mine.has(String(request.acceptedVendorId?._id || request.acceptedVendorId || ''));
    const since = new Date(request.vendorAcceptedAt || 0);
    return (request.stateHistory || []).map((h) => {
        const visible = mine.has(String(h.by)) || (isAccepted && ['customer', 'system'].includes(h.byRole) && new Date(h.at) >= since);
        return { state: h.state, at: h.at, byRole: h.byRole, note: visible ? h.note : undefined };
    });
};

/**
 * The only shape of a SourceNow request a vendor receives (§9.3, §15): their own allocation,
 * responses, quotations and counter-offers; nothing about other vendors and no admin notes.
 */
export const vendorRequestView = (requestDoc, vendorIds) => {
    const data = requestDoc.toObject ? requestDoc.toObject() : { ...requestDoc };
    const mine = new Set(vendorIds.filter(Boolean).map(String));
    const isMine = (v) => mine.has(String(v?._id || v || ''));
    const isAccepted = isMine(data.acceptedVendorId);
    const own = (list, key = 'vendorId') => (list || []).filter((x) => isMine(x[key]));

    data.allocationHistory = allocationHistoryFor(data, 'vendor', [...mine]);
    data.stateHistory = vendorStateHistory(data, mine);
    data.assignedVendors = own(data.assignedVendors);
    data.vendorQuotations = own(data.vendorQuotations);
    data.transactionProposals = own(data.transactionProposals);
    data.changeRequests = own(data.changeRequests);
    data.releasedVendors = own(data.releasedVendors);
    data.sellerResponses = own(data.sellerResponses, 'sellerId');
    // Kept only for counter-offers saved before changeRequests existed.
    data.auditLog = isAccepted ? (data.auditLog || []).filter((a) => a.action === 'CUSTOMER_REQUESTED_CHANGES') : [];
    delete data.timeline;
    delete data.transaction; // served, filtered, by the Transaction Box endpoint
    if (data.selectedFulfillment) data.selectedFulfillment.vendors = own(data.selectedFulfillment.vendors);
    if (!isAccepted) {
        // Another vendor holds it: say that it is taken, not who took it or on what terms.
        if (data.acceptedVendorId) data.acceptedVendorId = data.acceptedVendorId._id || data.acceptedVendorId;
        for (const key of ['selectedFulfillment', 'extensionRequest', 'chatThreadId', 'associatedOrderId']) delete data[key];
    }
    return data;
};

export const transactionView = async (requestDoc, viewer) => {
    const request = requestDoc;
    const state = currentState(request);
    const terms = await getTerms();
    const mine = new Set([request.acceptedVendorId?._id || request.acceptedVendorId].filter(Boolean).map(String));
    const ownProposal = (p) => viewer !== 'vendor' || mine.has(String(p?.vendorId));
    const activeAny = activeProposal(request);
    const active = activeAny && ownProposal(activeAny) ? activeAny : null;
    const tx = request.transaction || {};
    // While the vendor owes a revised proposal: what the customer asked for, and the version they answered.
    const awaitingRevision = state === STATES.NEGOTIATION_IN_PROGRESS && !activeAny;
    const change = awaitingRevision
        ? [...(request.changeRequests || [])].reverse().find((c) => mine.has(String(c.vendorId)))
        : null;
    const answered = change
        ? [...(request.transactionProposals || [])].reverse().find((p) => p.status === 'rejected' && ownProposal(p))
        : null;
    const [vendor, customer, po, order] = await Promise.all([
        request.acceptedVendorId ? Vendor.findById(request.acceptedVendorId?._id || request.acceptedVendorId).select('storeName name').lean() : null,
        User.findById(request.userId?._id || request.userId).select('name companyName role companyId').lean(),
        tx.purchaseOrderId ? PurchaseOrder.findById(tx.purchaseOrderId).select('poNumber status paymentStatus pricing createdAt sourceType').lean() : null,
        request.associatedOrderId ? Order.findById(request.associatedOrderId).select('orderId paymentStatus status total companyPo.poNumber companyPo.reviewStatus').lean() : null,
    ]);

    const { paymentSummary } = await import('./sourceNowPayment.service.js');
    const pay = paymentSummary(request);
    const awaitingCustomer = state === STATES.AWAITING_CUSTOMER_CONFIRMATION;
    const awaitingVendor = state === STATES.AWAITING_VENDOR_CONFIRMATION;
    const binding = BINDING_STATES.has(state);
    const cancellationPending = tx.cancellation?.status === 'REQUESTED';

    const actions = {
        customer: {
            confirm: viewer === 'customer' && awaitingCustomer && active?.kind === 'final',
            requestChanges: viewer === 'customer' && [STATES.NEGOTIATION_IN_PROGRESS, STATES.AWAITING_CUSTOMER_CONFIRMATION].includes(state),
            withdraw: viewer === 'customer' && !binding && !TERMINAL_STATES.has(state) && state !== STATES.DISPUTED,
            requestCancellation: viewer === 'customer' && binding && !cancellationPending,
            respondToCancellation: viewer === 'customer' && cancellationPending && tx.cancellation.requestedByRole === 'vendor',
            raiseDispute: viewer === 'customer' && binding,
            pay: viewer === 'customer' && [STATES.PAYMENT_PENDING, STATES.FULFILMENT_IN_PROGRESS].includes(state) && !!pay.nextDue && !cancellationPending,
        },
        vendor: {
            submitProposal: viewer === 'vendor' && PROPOSAL_OPEN_STATES.has(state),
            confirm: viewer === 'vendor' && awaitingVendor,
            requestCancellation: viewer === 'vendor' && binding && !cancellationPending,
            respondToCancellation: viewer === 'vendor' && cancellationPending && tx.cancellation.requestedByRole === 'customer',
            raiseDispute: viewer === 'vendor' && binding,
        },
        admin: {
            decideCancellation: viewer === 'admin' && cancellationPending,
            resolveDispute: viewer === 'admin' && state === STATES.DISPUTED,
        },
    };

    return {
        ticket: {
            requestId: request.requestId,
            requestType: request.requestType,
            createdAt: request.createdAt,
            productName: request.productName,
            category: request.category,
            quantity: request.quantity,
            expectedBudget: request.expectedBudget,
            description: request.description,
        },
        parties: {
            customer: { name: customer?.name || 'Customer', company: customer?.companyName || undefined },
            vendor: vendor ? { id: String(vendor._id), name: vendor.storeName || vendor.name } : null,
        },
        state,
        stateLabel: STATE_LABELS[state],
        stateHistory: (viewer === 'vendor' ? vendorStateHistory(request, mine) : request.stateHistory || []).map((h) => ({ state: h.state, label: STATE_LABELS[h.state] || h.state, at: h.at, byRole: h.byRole, note: h.note })),
        binding,
        currentProposal: pickProposal(active),
        changeRequest: change ? { message: change.message, desiredPrice: change.desiredPrice, desiredDelivery: change.desiredDelivery, requestedAt: change.requestedAt } : null,
        previousProposal: pickProposal(answered),
        proposals: (request.transactionProposals || []).filter(ownProposal).map(pickProposal).reverse(),
        confirmation: {
            proposalVersion: tx.proposalVersion || null,
            customer: tx.customerConfirmation?.at ? { at: tx.customerConfirmation.at, name: tx.customerConfirmation.name } : null,
            vendor: tx.vendorConfirmation?.at ? { at: tx.vendorConfirmation.at, name: tx.vendorConfirmation.name } : null,
            confirmedAt: tx.confirmedAt || null,
        },
        lockedTerms: tx.lockedTerms ? { ...tx.lockedTerms, paymentTermsText: PAYMENT_TERMS_TEXT(tx.lockedTerms.paymentTerms) } : null,
        obligations: tx.obligations?.customer ? tx.obligations : null,
        deliveryAddress: viewer === 'vendor' && !binding ? undefined : (tx.deliveryAddress?.city ? tx.deliveryAddress : undefined),
        purchaseOrder: po ? { id: String(po._id), poNumber: po.poNumber, status: po.status, paymentStatus: po.paymentStatus, total: po.pricing?.total, issuedAt: po.createdAt } : null,
        payment: binding || tx.payments?.length ? {
            ...pay,
            status: pay.fullyPaid ? 'paid' : pay.amountPaid > 0 ? 'partially_paid' : 'pending',
            orderId: tx.orderNumber || order?.orderId || null,
            // A business buyer chooses (or must choose) a company PO before the first payment creates the order.
            companyPo: ['b2bAdmin', 'b2bEmployee'].includes(customer?.role) && customer?.companyId
                ? { applicable: true, canChoose: !order, poNumber: order?.companyPo?.poNumber || null, reviewStatus: order?.companyPo?.reviewStatus || null }
                : null,
            refunds: (tx.payments || []).filter((p) => p.refund?.status && p.refund.status !== 'NONE').map((p) => ({ instalment: p.instalment, amount: p.refund.amount ?? p.amount, status: p.refund.status, at: p.refund.at, refundId: p.refund.refundId, razorpayPaymentId: p.razorpayPaymentId })),
            // §10.2 payment history: every attempt, with its gateway reference, outcome and any refund.
            history: (tx.payments || []).filter((p) => p.status !== 'created' || p.razorpayPaymentId).map((p) => ({
                id: String(p._id), instalment: p.instalment, amount: p.amount, status: p.status, method: p.method,
                razorpayPaymentId: p.razorpayPaymentId || null, razorpayOrderId: p.razorpayOrderId || null,
                at: p.capturedAt || p.failedAt || p.createdAt, failureReason: p.status === 'failed' ? p.failureReason : undefined,
                refund: p.refund?.status && p.refund.status !== 'NONE' ? { status: p.refund.status, amount: p.refund.amount ?? p.amount, refundId: p.refund.refundId, at: p.refund.at } : undefined,
            })).reverse(),
        } : null,
        cancellation: tx.cancellation?.status && tx.cancellation.status !== 'NONE' ? tx.cancellation : null,
        dispute: tx.dispute?.status && tx.dispute.status !== 'NONE' ? tx.dispute : null,
        disclosure: binding && tx.disclosure?.version
            ? { version: tx.disclosure.version, text: tx.disclosure.text, cancellationPolicy: tx.disclosure.cancellationPolicy }
            : { version: terms.version, text: terms.disclosureText, cancellationPolicy: terms.cancellationPolicy, legalReviewNote: terms.legalReviewNote },
        allocationHistory: allocationHistoryFor(request, viewer),
        actions: actions[viewer] || {},
    };
};
