/**
 * An employee submits a new company PO and the company approves it.
 *
 *   draft -> pending_company_approval -> (awaiting_signature) -> active
 *   A rejection sends it back to draft with the reason, so it can be corrected and resubmitted.
 *
 * Approvers: the company admin and employees given the "procurement_admin" permission. Nobody
 * approves a PO they submitted. A "department_admin" can only view their own department's POs.
 * A PO can be chosen at checkout only once it is active.
 */
import { readPoItems } from '../../../services/companyPoMatch.service.js';
import path from 'path';
import mongoose from 'mongoose';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import POSignatory from '../../../models/POSignatory.model.js';
import CompanyPO, { PO_TYPES, USAGE_POLICIES } from '../../../models/CompanyPO.model.js';
import { uploadPrivateDocumentAndCleanup, privateDocumentLink, cleanupLocalFiles } from '../../../services/upload.service.js';
import { createNotification } from '../../../services/notification.service.js';
import {
    newPlePoId, sha256OfFile, pushHistory, parseDate, parseMoney, cleanText, activationProblems, assertPoDocumentType,
} from '../../../services/companyPO.service.js';

export const PROCUREMENT_ROLES = ['', 'procurement_admin', 'department_admin'];
const EDITABLE = ['draft'];
const AWAITING_DECISION = ['pending_company_approval', 'awaiting_signature'];

/** The signed-in business user, read fresh so a removed permission stops working at once. */
const actorOf = async (req) => {
    const user = await User.findById(req.user.id).select('name companyId role department procurementRole');
    if (!user?.companyId) throw new ApiError(400, 'User must belong to a B2B company.');
    return user;
};

const canApprove = (user) => user.role === 'b2bAdmin' || user.procurementRole === 'procurement_admin';
const isDepartmentAdmin = (user) => user.procurementRole === 'department_admin' && !!user.department;

const requireApprover = async (req) => {
    const user = await actorOf(req);
    if (!canApprove(user)) throw new ApiError(403, 'Only a company admin or procurement admin can do this.');
    return user;
};

const view = (po) => ({
    id: String(po._id),
    plePoId: po.plePoId,
    poNumber: po.poNumber,
    title: po.title,
    poType: po.poType,
    usagePolicy: po.usagePolicy,
    department: po.department,
    issueDate: po.issueDate,
    expiryDate: po.expiryDate,
    originalValue: po.originalValue,
    availableAmount: po.availableAmount,
    reservedAmount: po.reservedAmount,
    consumedAmount: po.consumedAmount,
    usageStatus: po.usageStatus,
    lifecycleStatus: po.effectiveLifecycleStatus,
    paymentTerms: po.paymentTerms,
    items: po.items,
    scopeNotes: po.purchaseScope?.notes,
    rejectionReason: po.lifecycleStatus === 'draft' ? po.rejection?.reason : undefined,
    submittedBy: po.createdBy?.name,
    documents: po.documents.map((d) => ({ version: d.version, fileName: d.fileName, uploadedAt: d.uploadedAt })),
});

const findOwnRequest = async (req) => {
    const user = await actorOf(req);
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'PO request not found.');
    const po = await CompanyPO.findOne({ _id: req.params.id, companyId: user.companyId, createdBy: user._id, submittedByEmployee: true });
    if (!po) throw new ApiError(404, 'PO request not found.');
    return { user, po };
};

const readFields = (b, user) => {
    if (!PO_TYPES.includes(b.poType)) throw new ApiError(400, 'Choose a valid PO type.');
    if (!USAGE_POLICIES.includes(b.usagePolicy)) throw new ApiError(400, 'Choose a valid usage policy.');
    const issueDate = parseDate(b.issueDate, 'Issue date');
    if (issueDate > new Date()) throw new ApiError(400, 'Issue date cannot be in the future.');
    const expiryDate = b.expiryDate ? parseDate(b.expiryDate, 'Expiry date') : null;
    if (expiryDate && expiryDate <= issueDate) throw new ApiError(400, 'Expiry date must be after the issue date.');
    const originalValue = parseMoney(b.originalValue, 'PO value');
    return {
        items: readPoItems(b.items, originalValue),
        poNumber: cleanText(b.poNumber, { min: 1, max: 80, label: 'PO number' }),
        title: cleanText(b.title, { min: 2, max: 200, label: 'PO title' }),
        poType: b.poType,
        usagePolicy: b.usagePolicy,
        // An employee cannot file a PO under another department.
        department: user.department || cleanText(b.department, { max: 120, label: 'Department' }),
        issueDate,
        expiryDate,
        originalValue,
        paymentTerms: cleanText(b.paymentTerms, { max: 300, label: 'Payment terms' }),
        'purchaseScope.notes': cleanText(b.scopeNotes, { max: 1000, label: 'Purchase scope notes' }),
    };
};

const duplicateError = (poNumber) => new ApiError(409, `PO number "${poNumber}" is already registered in your company.`);

const notify = (recipientId, title, message) => createNotification({
    recipientId, recipientType: 'user', title, message, type: 'system', data: { kind: 'company_po' },
}).catch((e) => console.warn('PO request notification failed:', e.message));

/* ───────────────────────────── what this user may do ───────────────────────────── */

export const getPoAccess = asyncHandler(async (req, res) => {
    const user = await actorOf(req);
    res.status(200).json(new ApiResponse(200, {
        canApprove: canApprove(user),
        canViewDepartment: isDepartmentAdmin(user),
        isCompanyAdmin: user.role === 'b2bAdmin',
        department: user.department || '',
        userId: String(user._id),
    }, 'PO access fetched.'));
});

export const setProcurementRole = asyncHandler(async (req, res) => {
    const admin = await actorOf(req);
    const role = String(req.body?.procurementRole ?? '');
    if (!PROCUREMENT_ROLES.includes(role)) throw new ApiError(400, 'Choose a valid procurement permission.');
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'Employee not found.');
    const employee = await User.findOne({ _id: req.params.id, companyId: admin.companyId, role: 'b2bEmployee' });
    if (!employee) throw new ApiError(404, 'Employee not found.');
    if (role === 'department_admin' && !employee.department) {
        throw new ApiError(400, 'Set the employee\'s department before making them a department admin.');
    }
    await User.updateOne({ _id: employee._id }, { $set: { procurementRole: role } });
    res.status(200).json(new ApiResponse(200, { id: String(employee._id), procurementRole: role }, 'Permission saved.'));
});

/* ───────────────────────────── submitter ───────────────────────────── */

export const listMyRequests = asyncHandler(async (req, res) => {
    const user = await actorOf(req);
    const list = await CompanyPO.find({ companyId: user.companyId, createdBy: user._id, submittedByEmployee: true })
        .sort({ createdAt: -1 }).limit(200);
    res.status(200).json(new ApiResponse(200, list.map(view), 'Your PO requests.'));
});

export const createRequest = asyncHandler(async (req, res) => {
    const user = await actorOf(req);
    const { 'purchaseScope.notes': notes, ...fields } = readFields(req.body || {}, user);
    if (await CompanyPO.exists({ companyId: user.companyId, poNumber: fields.poNumber })) throw duplicateError(fields.poNumber);
    const po = new CompanyPO({
        ...fields,
        purchaseScope: { notes },
        companyId: user.companyId,
        plePoId: newPlePoId(),
        ownerUserId: user._id,
        createdBy: user._id,
        submittedByEmployee: true,
        // Only the submitter may use it unless the approver widens this.
        allocation: { mode: 'users', userIds: [user._id] },
        lifecycleStatus: 'draft',
    });
    pushHistory(po, 'PO_CREATED', req, { after: { poNumber: po.poNumber, originalValue: po.originalValue } });
    try {
        await po.save();
    } catch (err) {
        if (err?.code === 11000) throw duplicateError(fields.poNumber);
        throw err;
    }
    res.status(201).json(new ApiResponse(201, view(po), 'Saved. Upload the signed PO, then submit it for approval.'));
});

export const updateRequest = asyncHandler(async (req, res) => {
    const { user, po } = await findOwnRequest(req);
    if (!EDITABLE.includes(po.lifecycleStatus)) throw new ApiError(400, 'This PO can no longer be edited.');
    const fields = readFields(req.body || {}, user);
    Object.entries(fields).forEach(([key, value]) => po.set(key, value));
    pushHistory(po, 'PO_UPDATED', req);
    try {
        await po.save();
    } catch (err) {
        if (err?.code === 11000) throw duplicateError(fields.poNumber);
        throw err;
    }
    res.status(200).json(new ApiResponse(200, view(po), 'PO updated.'));
});

export const uploadRequestDocument = asyncHandler(async (req, res) => {
    if (!req.file?.path) throw new ApiError(400, 'The signed PO document is required.');
    try {
        const { user, po } = await findOwnRequest(req);
        if (!EDITABLE.includes(po.lifecycleStatus)) throw new ApiError(400, 'Documents can only be added before submitting.');
        assertPoDocumentType(req.file);
        const sha256 = await sha256OfFile(req.file.path);
        const uploaded = await uploadPrivateDocumentAndCleanup(req.file.path, 'b2b/po/documents');
        const version = (po.documents.at(-1)?.version || 0) + 1;
        po.documents.push({
            version, ...uploaded, fileName: path.basename(req.file.originalname), mimeType: req.file.mimetype,
            size: req.file.size, sha256, uploadedAt: new Date(), uploadedBy: user._id,
        });
        pushHistory(po, version === 1 ? 'PO_DOCUMENT_UPLOADED' : 'PO_DOCUMENT_VERSIONED', req, { after: { version, sha256 } });
        await po.save();
        res.status(200).json(new ApiResponse(200, view(po), `Document uploaded (version ${version}).`));
    } catch (err) {
        await cleanupLocalFiles([req.file?.path]).catch(() => null);
        throw err;
    }
});

export const submitRequest = asyncHandler(async (req, res) => {
    const { user, po } = await findOwnRequest(req);
    if (!EDITABLE.includes(po.lifecycleStatus)) throw new ApiError(400, 'This PO has already been submitted.');
    if (!po.documents.length) throw new ApiError(400, 'Upload the signed PO document before submitting.');
    // After a rejection something must actually be resubmitted, with the same checks.
    if (po.expiryDate && po.expiryDate < new Date()) throw new ApiError(400, 'This PO has already expired.');
    po.lifecycleStatus = 'pending_company_approval';
    po.rejection = undefined;
    pushHistory(po, 'PO_SUBMITTED_FOR_APPROVAL', req);
    await po.save();

    const approvers = await User.find({
        companyId: user.companyId, _id: { $ne: user._id },
        $or: [{ role: 'b2bAdmin' }, { role: 'b2bEmployee', procurementRole: 'procurement_admin' }],
    }).select('_id');
    await Promise.all(approvers.map((a) => notify(a._id, 'PO approval requested', `${user.name} submitted PO ${po.poNumber} for approval.`)));
    res.status(200).json(new ApiResponse(200, view(po), 'Submitted for approval.'));
});

/* ───────────────────────────── approvers ───────────────────────────── */

const findForApproval = async (req) => {
    const user = await requireApprover(req);
    if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, 'PO request not found.');
    const po = await CompanyPO.findOne({ _id: req.params.id, companyId: user.companyId, submittedByEmployee: true });
    if (!po) throw new ApiError(404, 'PO request not found.');
    return { user, po };
};

export const listApprovals = asyncHandler(async (req, res) => {
    const user = await requireApprover(req);
    const [list, signatories] = await Promise.all([
        CompanyPO.find({ companyId: user.companyId, submittedByEmployee: true, lifecycleStatus: { $in: AWAITING_DECISION } })
            .populate('createdBy', 'name').sort({ updatedAt: 1 }).limit(200),
        POSignatory.find({ companyId: user.companyId }).sort({ fullName: 1 }),
    ]);
    res.status(200).json(new ApiResponse(200, {
        items: list.map((po) => ({ ...view(po), isMine: String(po.createdBy?._id || po.createdBy) === String(user._id) })),
        signatories: signatories.filter((s) => s.effectiveStatus() === 'verified')
            .map((s) => ({ id: String(s._id), fullName: s.fullName, designation: s.designation, approvalLimit: s.approvalLimit })),
    }, 'PO requests awaiting approval.'));
});

export const getApprovalDocumentLink = asyncHandler(async (req, res) => {
    const { po } = await findForApproval(req);
    const doc = po.documents.find((d) => String(d.version) === String(req.params.version));
    if (!doc) throw new ApiError(404, 'Document not found.');
    res.status(200).json(new ApiResponse(200, privateDocumentLink(doc), 'Document link created.'));
});

export const decideRequest = asyncHandler(async (req, res) => {
    const { user, po } = await findForApproval(req);
    const { decision, signatoryId, reason, allocationMode } = req.body || {};
    if (!['approve', 'reject'].includes(decision)) throw new ApiError(400, 'Choose approve or reject.');
    if (!AWAITING_DECISION.includes(po.lifecycleStatus)) throw new ApiError(409, 'This PO is not waiting for approval.');
    if (String(po.createdBy) === String(user._id)) throw new ApiError(403, 'You cannot approve or reject a PO you submitted yourself.');

    // Only one decision wins when two approvers act at the same moment.
    const claim = (update) => CompanyPO.findOneAndUpdate(
        { _id: po._id, lifecycleStatus: po.lifecycleStatus, __v: po.__v },
        { ...update, $inc: { __v: 1 } },
        { new: true }
    );
    const entry = (action, note) => ({ action, actorId: user._id, actorRole: user.procurementRole || user.role, at: new Date(), note });

    if (decision === 'reject') {
        const why = cleanText(reason, { min: 3, max: 300, label: 'Reason' });
        const updated = await claim({
            $set: { lifecycleStatus: 'draft', rejection: { reason: why, by: user._id, at: new Date() } },
            $push: { history: entry('PO_APPROVAL_REJECTED', why) },
        });
        if (!updated) throw new ApiError(409, 'Someone else has just decided this PO. Please refresh.');
        await notify(po.createdBy, 'PO request rejected', `PO ${po.poNumber} was rejected: ${why}`);
        return res.status(200).json(new ApiResponse(200, view(updated), 'PO sent back to the submitter.'));
    }

    if (!signatoryId) {
        if (po.lifecycleStatus === 'pending_company_approval') {
            await claim({ $set: { lifecycleStatus: 'awaiting_signature' }, $push: { history: entry('PO_AWAITING_SIGNATURE', 'No authorized signatory selected.') } });
        }
        throw new ApiError(400, 'Select the authorized signatory who signed this PO. It is waiting for a signature.');
    }
    if (!mongoose.isValidObjectId(signatoryId)) throw new ApiError(400, 'Selected signatory is invalid.');
    const signatory = await POSignatory.findOne({ _id: signatoryId, companyId: user.companyId });
    if (!signatory) throw new ApiError(400, 'Selected signatory does not belong to your company.');
    const problems = activationProblems(po, signatory);
    if (problems.length) throw new ApiError(400, `PO cannot be approved. ${problems.join(' ')}`);

    const mode = allocationMode || 'users';
    const allocations = {
        users: { mode: 'users', userIds: [po.createdBy], departments: [] },
        departments: po.department ? { mode: 'departments', departments: [po.department], userIds: [] } : null,
        company: { mode: 'company', userIds: [], departments: [] },
    };
    if (!allocations[mode]) throw new ApiError(400, 'Choose who can use this PO. A department PO needs a department.');

    const updated = await claim({
        $set: { lifecycleStatus: 'active', signatoryId: signatory._id, allocation: allocations[mode], activatedAt: new Date() },
        $push: { history: { $each: [entry('PO_APPROVED', `Signatory: ${signatory.fullName}`), entry('PO_ACTIVATED')] } },
    });
    if (!updated) throw new ApiError(409, 'Someone else has just decided this PO. Please refresh.');
    await notify(po.createdBy, 'PO approved', `PO ${po.poNumber} is approved and can now be used at checkout.`);
    return res.status(200).json(new ApiResponse(200, view(updated), 'PO approved. It is now active.'));
});

/* ───────────────────────────── department view ───────────────────────────── */

export const listDepartmentPOs = asyncHandler(async (req, res) => {
    const user = await actorOf(req);
    if (!isDepartmentAdmin(user)) throw new ApiError(403, 'Only a department admin can view department POs.');
    const list = await CompanyPO.find({ companyId: user.companyId, department: user.department, lifecycleStatus: { $ne: 'draft' } })
        .populate('createdBy', 'name').sort({ createdAt: -1 }).limit(200);
    res.status(200).json(new ApiResponse(200, list.map((po) => ({ ...view(po), documents: [] })), 'Department POs.'));
});
