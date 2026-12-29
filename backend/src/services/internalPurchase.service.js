import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import Admin from '../models/Admin.model.js';
import Vendor from '../models/Vendor.model.js';
import InternalPurchaseRequest from '../models/InternalPurchaseRequest.model.js';
import { createNotification } from './notification.service.js';
import { sendEmail } from './email.service.js';
import { adminKycValueFromClient } from './kycFiles.service.js';

/**
 * Internal Purchase Requests and Internal POs (Procurement Requirements §13).
 *
 * Roles (PLE staff are Admin accounts):
 *   - requester      any admin-panel user. account_team → EMPLOYEE request; admin/superadmin → ADMIN request.
 *   - admin reviewer an admin or super admin who is NOT the requester.
 *   - signatory      an admin account with internalPoSignatory.enabled, NOT the requester and NOT the
 *                    admin reviewer of that request, within its delegated approval limit.
 *   - super admin    grants and revokes signatory authority.
 * Every rule is enforced here, whatever the screen shows.
 */

const GST_RATES = [0, 5, 12, 18, 28];
const MAX_ITEMS = 50;
const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const same = (a, b) => !!a && !!b && String(a) === String(b);

export const isAdminRole = (role) => ['admin', 'superadmin'].includes(role);

/** Loads the acting admin account; inactive accounts cannot act. */
export const loadActor = async (user) => {
    const id = user?._id || user?.id;
    const admin = await Admin.findById(id).select('name role identityId department designation isActive status internalPoSignatory').lean();
    if (!admin || admin.isActive === false || admin.status === 'inactive') throw new ApiError(403, 'Your account cannot use internal purchasing.');
    return admin;
};

const person = (a) => ({ adminId: a._id, name: a.name, role: a.role, employeeId: a.identityId, department: a.department, designation: a.designation });
const isSignatory = (a) => !!a.internalPoSignatory?.enabled;

/** What this person may do with this request (the screens use it; the actions re-check it). */
export const permissionsFor = (req, actor) => {
    const own = same(req.requester?.adminId, actor._id);
    const reviewer = req.approvals?.find((x) => x.stage === 'ADMIN_REVIEW' && x.decision === 'APPROVED')?.by;
    const limit = actor.internalPoSignatory?.approvalLimit;
    const total = req.po?.total ?? req.estimate?.total ?? 0;
    const withinLimit = limit == null || total <= limit;
    const signReasons = [];
    if (!isSignatory(actor)) signReasons.push('You are not an authorised signatory.');
    if (own) signReasons.push('You cannot sign your own purchase request.');
    if (reviewer && same(reviewer.adminId, actor._id)) signReasons.push('You approved this request as admin reviewer; another signatory must sign it.');
    if (!withinLimit) signReasons.push(`The amount ${inr(total)} is above your signing limit of ${inr(limit)}.`);
    const canIssue = (isAdminRole(actor.role) || isSignatory(actor)) && !own;
    return {
        review: req.status === 'Pending Admin Review' && isAdminRole(actor.role) && !own,
        reviewBlockedReason: req.status === 'Pending Admin Review' && own ? 'You cannot approve your own purchase request.' : undefined,
        sign: req.status === 'Pending Signatory' && signReasons.length === 0,
        signBlockedReasons: req.status === 'Pending Signatory' ? signReasons : [],
        issue: req.status === 'PO Generated' && canIssue,
        close: req.status === 'Issued to Supplier' && canIssue,
        cancel: (own && ['Pending Admin Review', 'Pending Signatory'].includes(req.status))
            || (isAdminRole(actor.role) && !own && ['Pending Admin Review', 'Pending Signatory', 'PO Generated'].includes(req.status)),
    };
};

/** Employees see their own requests; admins and signatories see all (they review them). */
export const canView = (req, actor) => same(req.requester?.adminId, actor._id) || isAdminRole(actor.role) || isSignatory(actor);
export const listFilterFor = (actor) => (isAdminRole(actor.role) || isSignatory(actor) ? {} : { 'requester.adminId': actor._id });

const audit = (req, action, actor, note) => req.auditLog.push({ action, by: person(actor), note, at: new Date() });

const save = async (doc) => {
    try {
        await doc.save();
    } catch (err) {
        if (err?.name === 'VersionError') throw new ApiError(409, 'This request was just updated by someone else. Refresh and try again.');
        throw err;
    }
};

const cleanItems = (input) => {
    const items = Array.isArray(input) ? input : [];
    if (!items.length) throw new ApiError(400, 'Add at least one product or service.');
    if (items.length > MAX_ITEMS) throw new ApiError(400, `At most ${MAX_ITEMS} items per request.`);
    return items.map((it, i) => {
        const description = str(it?.description, 500);
        if (!description) throw new ApiError(400, `Item ${i + 1}: describe the product or service.`);
        const quantity = Number(it?.quantity);
        if (!(quantity > 0)) throw new ApiError(400, `Item ${i + 1}: quantity must be more than 0.`);
        const unitPrice = Number(it?.unitPrice);
        if (!(unitPrice >= 0) || !Number.isFinite(unitPrice)) throw new ApiError(400, `Item ${i + 1}: enter the unit price.`);
        const gstRate = Number(it?.gstRate ?? 18);
        if (!GST_RATES.includes(gstRate)) throw new ApiError(400, `Item ${i + 1}: GST rate must be 0, 5, 12, 18 or 28%.`);
        const subtotal = round2(quantity * unitPrice);
        const tax = round2(subtotal * gstRate / 100);
        return { description, quantity, unit: str(it?.unit, 30) || 'units', unitPrice: round2(unitPrice), gstRate, subtotal, tax, total: round2(subtotal + tax) };
    });
};
const totalsOf = (items) => {
    const subtotal = round2(items.reduce((s, i) => s + i.subtotal, 0));
    const tax = round2(items.reduce((s, i) => s + i.tax, 0));
    return { subtotal, tax, total: round2(subtotal + tax) };
};
const newNumber = (prefix) => `${prefix}-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;

const notifyAdmin = (recipientId, title, message, req) => createNotification({
    recipientId, recipientType: 'admin', title, message, type: 'system',
    data: { internalPurchaseId: String(req._id), requestNumber: req.requestNumber },
}).catch((e) => console.warn('[InternalPO] notification failed:', e.message));

const notifySignatories = async (req, title, message, exclude = []) => {
    const signatories = await Admin.find({ 'internalPoSignatory.enabled': true, isActive: { $ne: false }, status: { $ne: 'inactive' } }).select('_id internalPoSignatory').lean();
    const total = req.estimate?.total || 0;
    for (const s of signatories) {
        if (exclude.some((x) => same(x, s._id))) continue;
        if (s.internalPoSignatory?.approvalLimit != null && total > s.internalPoSignatory.approvalLimit) continue;
        await notifyAdmin(s._id, title, message, req);
    }
};

// ─── requester ───────────────────────────────────────────────────────────────

export const createRequest = async (actorUser, body) => {
    const actor = await loadActor(actorUser);
    const submissionKey = str(body?.submissionKey, 100);
    if (submissionKey) {
        const dup = await InternalPurchaseRequest.findOne({ 'requester.adminId': actor._id, submissionKey });
        if (dup) return { request: dup, duplicate: true };
    }
    const items = cleanItems(body?.items);
    const justification = str(body?.justification, 3000);
    if (!justification) throw new ApiError(400, 'Give the business justification for this purchase.');
    const s = body?.supplier || {};
    let supplier;
    if (s.vendorId) {
        if (!mongoose.isValidObjectId(s.vendorId)) throw new ApiError(400, 'Choose a valid supplier.');
        const v = await Vendor.findById(s.vendorId).select('storeName name email phone gstNumber status').lean();
        if (!v || v.status !== 'approved') throw new ApiError(400, 'That vendor is not an approved supplier.');
        supplier = { vendorId: v._id, name: v.storeName || v.name, email: str(s.email, 200) || v.email, phone: str(s.phone, 30) || v.phone, gstin: str(s.gstin, 20) || v.gstNumber, contactPerson: str(s.contactPerson, 120) || v.name, address: str(s.address, 500) };
    } else {
        supplier = { name: str(s.name, 200), contactPerson: str(s.contactPerson, 120), email: str(s.email, 200), phone: str(s.phone, 30), address: str(s.address, 500), gstin: str(s.gstin, 20) };
        if (!supplier.name) throw new ApiError(400, 'Enter the supplier name, or choose a PLE vendor.');
    }
    if (supplier.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supplier.email)) throw new ApiError(400, 'Supplier email is not valid.');
    let requiredBy;
    if (body?.requiredBy) {
        requiredBy = new Date(body.requiredBy);
        if (Number.isNaN(requiredBy.getTime())) throw new ApiError(400, 'Invalid required delivery date.');
        if (requiredBy < new Date(Date.now() - 86400000)) throw new ApiError(400, 'The required delivery date is in the past.');
    }
    const attachments = (Array.isArray(body?.attachments) ? body.attachments : [])
        .map((a) => (typeof a === 'string' ? { url: a } : a))
        .map((a) => (a?.url ? { ...a, url: adminKycValueFromClient(a.url) } : a))
        .filter((a) => a?.url && (/^https?:\/\//.test(a.url) || String(a.url).startsWith('kyc-private:')))
        .slice(0, 10)
        .map((a) => ({ url: a.url, name: str(a.name, 200) }));

    const origin = isAdminRole(actor.role) ? 'ADMIN' : 'EMPLOYEE';
    const doc = new InternalPurchaseRequest({
        requestNumber: newNumber('IPR'),
        origin,
        requester: person(actor),
        department: str(body?.department, 120) || actor.department,
        costCentre: str(body?.costCentre, 120),
        supplier,
        items,
        estimate: totalsOf(items),
        justification,
        requiredBy,
        paymentTerms: str(body?.paymentTerms, 500),
        deliveryTerms: str(body?.deliveryTerms, 500),
        attachments,
        submissionKey,
    });
    audit(doc, 'SUBMITTED', actor, `${origin === 'ADMIN' ? 'Admin' : 'Employee'} request, ${items.length} item(s), estimated ${inr(doc.estimate.total)}.`);
    try {
        await doc.save();
    } catch (err) {
        if (err?.code === 11000 && submissionKey) {
            const dup = await InternalPurchaseRequest.findOne({ 'requester.adminId': actor._id, submissionKey });
            if (dup) return { request: dup, duplicate: true };
        }
        throw err;
    }
    // Admins review it (never the requester).
    const reviewers = await Admin.find({ role: { $in: ['admin', 'superadmin'] }, _id: { $ne: actor._id }, isActive: { $ne: false }, status: { $ne: 'inactive' } }).select('_id').lean();
    for (const r of reviewers) await notifyAdmin(r._id, 'Internal purchase request to review', `${actor.name} requested ${inr(doc.estimate.total)} from ${supplier.name} (${doc.requestNumber}).`, doc);
    return { request: doc, duplicate: false };
};

// ─── admin review ────────────────────────────────────────────────────────────

export const adminReview = async (req, actorUser, { decision, note }) => {
    const actor = await loadActor(actorUser);
    if (!['APPROVED', 'REJECTED'].includes(decision)) throw new ApiError(400, 'Decision must be APPROVED or REJECTED.');
    if (req.status !== 'Pending Admin Review') throw new ApiError(409, `This request is “${req.status}”; it is not awaiting admin review.`);
    if (!isAdminRole(actor.role)) throw new ApiError(403, 'Only an admin can review purchase requests.');
    if (same(req.requester.adminId, actor._id)) throw new ApiError(403, 'You cannot approve or reject your own purchase request. Another admin must review it.');
    const reason = str(note, 2000);
    if (decision === 'REJECTED' && !reason) throw new ApiError(400, 'Give a reason for rejecting the request.');
    req.approvals.push({ stage: 'ADMIN_REVIEW', decision, by: person(actor), note: reason, amount: req.estimate.total, at: new Date() });
    req.status = decision === 'APPROVED' ? 'Pending Signatory' : 'Rejected';
    audit(req, decision === 'APPROVED' ? 'ADMIN_APPROVED' : 'ADMIN_REJECTED', actor, reason);
    await save(req);
    await notifyAdmin(req.requester.adminId, decision === 'APPROVED' ? 'Purchase request approved by admin' : 'Purchase request rejected',
        decision === 'APPROVED' ? `${req.requestNumber} was approved by ${actor.name} and is with the authorised signatory.` : `${req.requestNumber} was rejected by ${actor.name}: ${reason}`, req);
    if (decision === 'APPROVED') await notifySignatories(req, 'Internal PO awaiting your signature', `${req.requestNumber}: ${inr(req.estimate.total)} from ${req.supplier.name}.`, [req.requester.adminId, actor._id]);
    return req;
};

// ─── authorised signatory ────────────────────────────────────────────────────

const assertCanSign = (req, actor, amount) => {
    if (!isSignatory(actor)) throw new ApiError(403, 'Only an authorised signatory can approve and generate Internal POs.');
    if (same(req.requester.adminId, actor._id)) throw new ApiError(403, 'You cannot sign your own purchase request.');
    const reviewer = req.approvals.find((x) => x.stage === 'ADMIN_REVIEW' && x.decision === 'APPROVED')?.by;
    if (reviewer && same(reviewer.adminId, actor._id)) throw new ApiError(403, 'You approved this request as admin reviewer; a different authorised signatory must sign it.');
    const limit = actor.internalPoSignatory?.approvalLimit;
    if (limit != null && amount > limit) throw new ApiError(403, `The PO total ${inr(amount)} is above your delegated signing limit of ${inr(limit)}.`);
};

/**
 * The signatory rejects, or approves the final PO details (prices, taxes, terms) and generates the
 * official Internal PO in one step.
 */
export const signatoryDecision = async (req, actorUser, body) => {
    const actor = await loadActor(actorUser);
    const decision = body?.decision;
    if (!['APPROVED', 'REJECTED'].includes(decision)) throw new ApiError(400, 'Decision must be APPROVED or REJECTED.');
    if (req.status !== 'Pending Signatory') throw new ApiError(409, `This request is “${req.status}”; it is not awaiting the signatory.`);
    const note = str(body?.note, 2000);
    if (decision === 'REJECTED') {
        assertCanSign(req, actor, 0);
        if (!note) throw new ApiError(400, 'Give a reason for rejecting the request.');
        req.approvals.push({ stage: 'SIGNATORY', decision, by: person(actor), note, authorityLimit: actor.internalPoSignatory?.approvalLimit ?? null, at: new Date() });
        req.status = 'Rejected';
        audit(req, 'SIGNATORY_REJECTED', actor, note);
        await save(req);
        await notifyAdmin(req.requester.adminId, 'Purchase request rejected by signatory', `${req.requestNumber} was rejected by ${actor.name}: ${note}`, req);
        return req;
    }
    // Final PO details: as estimated unless the signatory sets the approved pricing.
    const items = body?.items ? cleanItems(body.items) : req.items.map((i) => (i.toObject ? i.toObject() : i));
    const totals = totalsOf(items);
    assertCanSign(req, actor, totals.total);
    let poNumber;
    for (let attempt = 0; attempt < 5; attempt++) {
        poNumber = newNumber('PLE-IPO');
        // eslint-disable-next-line no-await-in-loop
        if (!(await InternalPurchaseRequest.exists({ 'po.poNumber': poNumber }))) break;
    }
    req.po = {
        poNumber,
        issueDate: new Date(),
        items,
        ...totals,
        paymentTerms: str(body?.paymentTerms, 500) || req.paymentTerms || 'As agreed with the supplier',
        deliveryTerms: str(body?.deliveryTerms, 500) || req.deliveryTerms || (req.requiredBy ? `Deliver by ${req.requiredBy.toISOString().slice(0, 10)}` : 'As agreed with the supplier'),
        deliveryAddress: str(body?.deliveryAddress, 500),
        signatory: person(actor),
    };
    req.approvals.push({ stage: 'SIGNATORY', decision, by: person(actor), note, amount: totals.total, authorityLimit: actor.internalPoSignatory?.approvalLimit ?? null, at: new Date() });
    req.status = 'PO Generated';
    const changed = totals.total !== req.estimate.total ? ` (estimate was ${inr(req.estimate.total)})` : '';
    audit(req, 'PO_GENERATED', actor, `${poNumber} for ${inr(totals.total)}${changed}.`);
    await save(req);
    await notifyAdmin(req.requester.adminId, 'Internal PO generated', `${req.requestNumber} was approved by ${actor.name}. PO ${poNumber} for ${inr(totals.total)}.`, req);
    return req;
};

// ─── issue, close, cancel ────────────────────────────────────────────────────

const poEmailHtml = (req) => {
    const rows = req.po.items.map((i) => `<tr><td>${i.description}</td><td>${i.quantity} ${i.unit}</td><td>${inr(i.unitPrice)}</td><td>${i.gstRate}%</td><td>${inr(i.total)}</td></tr>`).join('');
    return `<p>Dear ${req.supplier.contactPerson || req.supplier.name},</p>
<p>Please find below Purchase Order <b>${req.po.poNumber}</b> issued by PLE on ${req.po.issueDate.toISOString().slice(0, 10)}.</p>
<table border="1" cellpadding="6" cellspacing="0"><tr><th>Item</th><th>Qty</th><th>Unit price</th><th>GST</th><th>Total</th></tr>${rows}</table>
<p>Subtotal ${inr(req.po.subtotal)} · GST ${inr(req.po.tax)} · <b>Total ${inr(req.po.total)}</b></p>
<p>Payment terms: ${req.po.paymentTerms}<br/>Delivery terms: ${req.po.deliveryTerms}${req.po.deliveryAddress ? `<br/>Deliver to: ${req.po.deliveryAddress}` : ''}</p>
<p>Authorised by ${req.po.signatory?.name}${req.po.signatory?.designation ? `, ${req.po.signatory.designation}` : ''}.</p>`;
};

export const issueToSupplier = async (req, actorUser, { note } = {}) => {
    const actor = await loadActor(actorUser);
    if (req.status !== 'PO Generated') throw new ApiError(409, `This request is “${req.status}”; only a generated PO can be issued.`);
    if (!(isAdminRole(actor.role) || isSignatory(actor))) throw new ApiError(403, 'Only an admin or an authorised signatory can issue the PO.');
    if (same(req.requester.adminId, actor._id)) throw new ApiError(403, 'The requester cannot issue their own PO to the supplier.');
    let supplierEmailStatus = 'no_email';
    if (req.supplier.email) {
        const r = await sendEmail({
            to: req.supplier.email,
            subject: `Purchase Order ${req.po.poNumber} from PLE`,
            html: poEmailHtml(req),
            recipientType: 'vendor',
            template: 'internal_po',
            idempotencyKey: `internal_po_${req.po.poNumber}`,
            metadata: { internalPurchaseId: String(req._id) },
        }).catch((e) => ({ success: false, error: e.message }));
        supplierEmailStatus = r?.success ? 'sent' : 'failed';
    }
    req.po.issuedToSupplierAt = new Date();
    req.po.issuedBy = person(actor);
    req.po.supplierEmailStatus = supplierEmailStatus;
    req.status = 'Issued to Supplier';
    audit(req, 'ISSUED_TO_SUPPLIER', actor, `${req.po.poNumber} issued to ${req.supplier.name}${supplierEmailStatus === 'sent' ? ` (emailed to ${req.supplier.email})` : supplierEmailStatus === 'failed' ? ' (email failed; send the PO manually)' : ' (no supplier email; send the PO manually)'}.${str(note, 500) ? ` ${str(note, 500)}` : ''}`);
    await save(req);
    await notifyAdmin(req.requester.adminId, 'Internal PO issued to supplier', `${req.po.poNumber} was issued to ${req.supplier.name}.`, req);
    return req;
};

export const closeRequest = async (req, actorUser, { note } = {}) => {
    const actor = await loadActor(actorUser);
    if (req.status !== 'Issued to Supplier') throw new ApiError(409, 'Only an issued PO can be closed.');
    if (!(isAdminRole(actor.role) || isSignatory(actor)) || same(req.requester.adminId, actor._id)) throw new ApiError(403, 'Only an admin or signatory other than the requester can close this PO.');
    req.status = 'Closed';
    req.closure = { by: person(actor), note: str(note, 1000), at: new Date() };
    audit(req, 'CLOSED', actor, str(note, 1000));
    await save(req);
    return req;
};

export const cancelRequest = async (req, actorUser, { reason } = {}) => {
    const actor = await loadActor(actorUser);
    const p = permissionsFor(req, actor);
    if (!p.cancel) {
        if (['Issued to Supplier', 'Closed'].includes(req.status)) throw new ApiError(409, 'This PO has already been issued to the supplier and cannot be cancelled here.');
        if (['Rejected', 'Cancelled'].includes(req.status)) throw new ApiError(409, `This request is already ${req.status.toLowerCase()}.`);
        throw new ApiError(403, 'You cannot cancel this request.');
    }
    const why = str(reason, 1000);
    if (!why) throw new ApiError(400, 'Give a reason for cancelling.');
    const hadPo = req.status === 'PO Generated';
    req.status = 'Cancelled';
    req.cancellation = { by: person(actor), reason: why, at: new Date() };
    audit(req, hadPo ? 'PO_CANCELLED' : 'CANCELLED', actor, why);
    await save(req);
    if (!same(req.requester.adminId, actor._id)) await notifyAdmin(req.requester.adminId, 'Purchase request cancelled', `${req.requestNumber} was cancelled by ${actor.name}: ${why}`, req);
    return req;
};

// ─── signatory authority (super admin) ───────────────────────────────────────

export const listSignatories = async () => Admin.find({ isActive: { $ne: false } })
    .select('name email role designation department identityId internalPoSignatory status')
    .sort({ 'internalPoSignatory.enabled': -1, name: 1 })
    .lean();

export const setSignatory = async (actorUser, adminId, { enabled, approvalLimit }) => {
    const actor = await loadActor(actorUser);
    if (actor.role !== 'superadmin') throw new ApiError(403, 'Only a super admin can grant or revoke signatory authority.');
    if (!mongoose.isValidObjectId(adminId)) throw new ApiError(400, 'Choose a valid account.');
    const target = await Admin.findById(adminId).select('name isActive status');
    if (!target) throw new ApiError(404, 'Account not found.');
    let limit = null;
    if (approvalLimit !== undefined && approvalLimit !== null && approvalLimit !== '') {
        limit = Number(approvalLimit);
        if (!(limit > 0)) throw new ApiError(400, 'The approval limit must be a positive amount, or blank for no limit.');
    }
    if (enabled && (target.isActive === false || target.status === 'inactive')) throw new ApiError(400, 'An inactive account cannot be a signatory.');
    target.internalPoSignatory = enabled
        ? { enabled: true, approvalLimit: limit, grantedBy: actor._id, grantedAt: new Date() }
        : { enabled: false, approvalLimit: null, grantedBy: actor._id, grantedAt: new Date() };
    await target.save();
    return Admin.findById(adminId).select('name email role designation department identityId internalPoSignatory').lean();
};
