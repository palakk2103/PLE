import mongoose from 'mongoose';
import asyncHandler from '../utils/asyncHandler.js';
import ApiError from '../utils/ApiError.js';
import ApiResponse from '../utils/ApiResponse.js';
import InternalPurchaseRequest from '../models/InternalPurchaseRequest.model.js';
import Vendor from '../models/Vendor.model.js';
import * as svc from '../services/internalPurchase.service.js';
import { cleanupLocalFiles } from '../services/upload.service.js';
import { uploadAdminKycFile } from '../services/kycFiles.service.js';

/** Internal Purchase Requests / Internal POs (§13), admin panel only. */

const escapeRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const view = (doc, actor) => ({ ...(doc.toObject ? doc.toObject() : doc), submissionKey: undefined, permissions: svc.permissionsFor(doc, actor) });

const loadVisible = async (id, actor) => {
    if (!mongoose.isValidObjectId(id)) throw new ApiError(404, 'Purchase request not found.');
    const doc = await InternalPurchaseRequest.findById(id);
    if (!doc || !svc.canView(doc, actor)) throw new ApiError(404, 'Purchase request not found.');
    return doc;
};

export const me = asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    res.status(200).json(new ApiResponse(200, {
        id: actor._id, name: actor.name, role: actor.role,
        isAdmin: svc.isAdminRole(actor.role),
        isSuperAdmin: actor.role === 'superadmin',
        signatory: { enabled: !!actor.internalPoSignatory?.enabled, approvalLimit: actor.internalPoSignatory?.approvalLimit ?? null },
    }, 'OK'));
});

/** ?view=mine|review|sign|all  &status=  &q= */
export const list = asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    const and = [svc.listFilterFor(actor)];
    const v = req.query.view;
    if (v === 'mine') and.push({ 'requester.adminId': actor._id });
    if (v === 'review') and.push({ status: 'Pending Admin Review', 'requester.adminId': { $ne: actor._id } });
    if (v === 'sign') and.push({ status: 'Pending Signatory', 'requester.adminId': { $ne: actor._id } });
    if (req.query.status) and.push({ status: String(req.query.status) });
    if (req.query.q) {
        const re = new RegExp(escapeRe(String(req.query.q).slice(0, 80)), 'i');
        and.push({ $or: [{ requestNumber: re }, { 'po.poNumber': re }, { 'supplier.name': re }, { 'requester.name': re }, { 'items.description': re }] });
    }
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const filter = { $and: and };
    const [rows, total] = await Promise.all([
        InternalPurchaseRequest.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
            .select('requestNumber origin requester supplier.name estimate status po.poNumber po.total requiredBy approvals createdAt updatedAt'),
        InternalPurchaseRequest.countDocuments(filter),
    ]);
    res.status(200).json(new ApiResponse(200, { items: rows.map((r) => view(r, actor)), total, page, pages: Math.ceil(total / limit) }, 'OK'));
});

export const detail = asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    const doc = await loadVisible(req.params.id, actor);
    res.status(200).json(new ApiResponse(200, view(doc, actor), 'OK'));
});

export const create = asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    const { request, duplicate } = await svc.createRequest(req.user, req.body);
    res.status(duplicate ? 200 : 201).json(new ApiResponse(duplicate ? 200 : 201, { ...view(request, actor), duplicate }, duplicate ? 'Already submitted' : 'Purchase request submitted'));
});

const action = (fn, message) => asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    const doc = await loadVisible(req.params.id, actor);
    const out = await fn(doc, req.user, req.body || {});
    const fresh = await svc.loadActor(req.user);
    res.status(200).json(new ApiResponse(200, view(out, fresh), message));
});

export const review = action(svc.adminReview, 'Review recorded');
export const sign = action(svc.signatoryDecision, 'Signatory decision recorded');
export const issue = action(svc.issueToSupplier, 'PO issued to supplier');
export const close = action(svc.closeRequest, 'PO closed');
export const cancel = action(svc.cancelRequest, 'Request cancelled');

export const uploadAttachment = asyncHandler(async (req, res) => {
    if (!req.file) throw new ApiError(400, 'Choose a file to upload.');
    try {
        // Private storage: the stored value is a reference; the admin panel receives a short-lived link for it
        const out = await uploadAdminKycFile(req.file.path, 'internal-purchases');
        res.status(201).json(new ApiResponse(201, { url: out.url || out.secure_url, name: req.file.originalname }, 'Uploaded'));
    } catch (err) {
        await cleanupLocalFiles([req.file.path]);
        throw err;
    }
});

export const suppliers = asyncHandler(async (req, res) => {
    const q = String(req.query.q || '').slice(0, 80);
    const filter = { status: 'approved' };
    if (q) filter.$or = [{ storeName: new RegExp(escapeRe(q), 'i') }, { name: new RegExp(escapeRe(q), 'i') }];
    const rows = await Vendor.find(filter).select('storeName name email phone gstNumber').sort({ storeName: 1 }).limit(20).lean();
    res.status(200).json(new ApiResponse(200, rows, 'OK'));
});

export const listSignatories = asyncHandler(async (req, res) => {
    const actor = await svc.loadActor(req.user);
    if (actor.role !== 'superadmin') throw new ApiError(403, 'Only a super admin can manage signatories.');
    res.status(200).json(new ApiResponse(200, await svc.listSignatories(), 'OK'));
});

export const setSignatory = asyncHandler(async (req, res) => {
    const out = await svc.setSignatory(req.user, req.params.adminId, req.body || {});
    res.status(200).json(new ApiResponse(200, out, out.internalPoSignatory?.enabled ? 'Signatory authority granted' : 'Signatory authority revoked'));
});
