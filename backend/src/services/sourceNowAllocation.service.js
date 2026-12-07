import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import Vendor from '../models/Vendor.model.js';
import ManagedShop from '../models/ManagedShop.model.js';

/**
 * SourceNow allocation rules (Procurement Requirements §5, §6, §15).
 *
 *  - Every SourceNow request reaches PLE Admin first. No vendor sees or acts on it until
 *    Admin explicitly allocates it to that vendor.
 *  - General request: Admin may allocate it to any suitable, approved vendor(s).
 *  - Vendor-specific request (requestType SHOP_SPECIFIC): Admin may allocate it ONLY to the
 *    vendor/shop the customer selected (targetEntityId). That id stays on the request for
 *    its whole life, and any other vendor id is refused here, at the API level.
 */

const idStr = (v) => String(v?._id || v || '');

export const isVendorSpecific = (request) => request?.requestType === 'SHOP_SPECIFIC';

/** True when Admin has allocated the request to this vendor (or managed shop) id. */
export const isAllocatedTo = (request, vendorOrShopId) => {
    const id = idStr(vendorOrShopId);
    if (!id) return false;
    return (request?.assignedVendors || []).some((a) => idStr(a.vendorId) === id);
};

/**
 * MongoDB filter for the SourceNow requests a vendor may see: those allocated to them,
 * plus legacy records the vendor was already working on (accepted, responded or quoted
 * before allocation was enforced) so existing work is not lost.
 */
export const vendorVisibilityFilter = (ids) => {
    const list = (Array.isArray(ids) ? ids : [ids]).filter(Boolean);
    return {
        $or: [
            { 'assignedVendors.vendorId': { $in: list } },
            { acceptedVendorId: { $in: list } },
            { 'sellerResponses.sellerId': { $in: list } },
            { 'vendorQuotations.vendorId': { $in: list } },
        ],
    };
};

/**
 * Validates the vendor ids Admin wants to allocate. Returns the vendor/shop documents
 * ({ _id, name }) in the order given. Throws 400/403 on any rule breach.
 */
export const validateAllocation = async (request, rawIds) => {
    const ids = [...new Set((Array.isArray(rawIds) ? rawIds : []).map(idStr).filter(Boolean))];
    if (ids.length === 0) {
        throw new ApiError(400, 'Select at least one vendor to allocate this SourceNow request to.');
    }
    if (ids.some((id) => !mongoose.Types.ObjectId.isValid(id))) {
        throw new ApiError(400, 'Invalid vendor id in allocation.');
    }

    if (isVendorSpecific(request)) {
        const target = idStr(request.targetEntityId);
        if (ids.length !== 1 || ids[0] !== target) {
            throw new ApiError(403, 'This is a vendor-specific SourceNow request. It can only be allocated to the vendor the customer selected.');
        }
        if (request.targetEntityType === 'ManagedShop') {
            const shop = await ManagedShop.findById(target).select('name').lean();
            if (!shop) throw new ApiError(404, 'The selected shop no longer exists.');
            return [{ _id: shop._id, name: shop.name, kind: 'ManagedShop' }];
        }
    }

    const vendors = await Vendor.find({ _id: { $in: ids } }).select('storeName name status').lean();
    if (vendors.length !== ids.length) {
        throw new ApiError(404, 'One or more selected vendors were not found.');
    }
    const notApproved = vendors.filter((v) => v.status !== 'approved');
    if (notApproved.length) {
        throw new ApiError(400, `Only approved vendors can be allocated. Not approved: ${notApproved.map((v) => v.storeName || v.name).join(', ')}`);
    }
    const byId = new Map(vendors.map((v) => [idStr(v._id), v]));
    return ids.map((id) => {
        const v = byId.get(id);
        return { _id: v._id, name: v.storeName || v.name, kind: 'Vendor' };
    });
};

/**
 * Applies a validated allocation to the request document (not saved):
 * keeps existing assignment entries (and their responses) for vendors that stay, adds new
 * ones, removes the rest, and appends one allocationHistory entry describing the change.
 */
export const applyAllocation = (request, allocated, { adminId, adminName, note } = {}) => {
    const before = (request.assignedVendors || []).map((a) => idStr(a.vendorId));
    const after = allocated.map((a) => idStr(a._id));
    const kept = new Map((request.assignedVendors || []).map((a) => [idStr(a.vendorId), a]));

    request.assignedVendors = allocated.map((a) => kept.get(idStr(a._id)) || {
        vendorId: a._id,
        status: 'ASSIGNED',
        assignedAt: new Date(),
    });

    const added = after.filter((id) => !before.includes(id));
    const removed = before.filter((id) => !after.includes(id));
    const names = new Map(allocated.map((a) => [idStr(a._id), a.name]));

    request.allocationHistory = request.allocationHistory || [];
    request.allocationHistory.push({
        action: before.length === 0 ? 'ALLOCATED' : (added.length || removed.length ? 'REASSIGNED' : 'CONFIRMED'),
        vendorIds: allocated.map((a) => a._id),
        vendorNames: allocated.map((a) => a.name),
        addedVendorIds: added,
        removedVendorIds: removed,
        performedBy: adminId,
        performedByName: adminName,
        note: note || '',
        at: new Date(),
    });

    return { added, removed, names };
};
