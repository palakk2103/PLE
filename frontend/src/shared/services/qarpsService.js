import api from '../utils/api';

// Vendor QARPS
export const getVendorOrderQarps = (orderId) => api.get(`/vendor/qarps/orders/${orderId}`);
export const declareVendorQarpsCodes = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/declare-codes`, payload);
export const packVendorQarpsItem = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/pack-item`, payload);
export const packVendorQarpsCrateBulk = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/pack-crate-bulk`, payload);
export const reportVendorQarpsMissing = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/report-missing`, payload);
export const completeVendorQarpsPacking = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/complete-packing`, payload);
export const updateVendorQarpsShipping1 = (orderId, payload) =>
    api.patch(`/vendor/qarps/orders/${orderId}/shipping1`, payload);
export const approveVendorQarpsReplacement = (orderId, requestId) =>
    api.post(`/vendor/qarps/orders/${orderId}/returns/${requestId}/approve-replacement`, {});
export const recordVendorQarpsReturnReceipt = (orderId, requestId, payload = {}) =>
    api.post(`/vendor/qarps/orders/${orderId}/returns/${requestId}/physical-receipt`, payload);
export const submitVendorQarpsObjection = (orderId, requestId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/returns/${requestId}/objection`, payload);
export const openVendorQarpsDispute = (orderId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/disputes`, payload);
export const postVendorQarpsMessage = (orderId, disputeId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/disputes/${disputeId}/messages`, payload);
export const issueVendorQarpsNudge = (orderId, disputeId, payload) =>
    api.post(`/vendor/qarps/orders/${orderId}/disputes/${disputeId}/nudge`, payload);
export const payVendorQarpsDispute = (orderId, disputeId, amount) =>
    api.post(`/vendor/qarps/orders/${orderId}/disputes/${disputeId}/pay`, { party: 'SELLER', amount });

// Buyer QARPS
export const getBuyerOrderQarps = (orderId) => api.get(`/user/qarps/orders/${orderId}`);
export const submitBuyerQarpsReturn = (orderId, payload) =>
    api.post(`/user/qarps/orders/${orderId}/returns`, payload);
export const openBuyerQarpsDispute = (orderId, payload) =>
    api.post(`/user/qarps/orders/${orderId}/disputes`, payload);
export const postBuyerQarpsMessage = (orderId, disputeId, payload) =>
    api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/messages`, payload);
export const issueBuyerQarpsNudge = (orderId, disputeId, payload) =>
    api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/nudge`, payload);
export const payBuyerQarpsDispute = (orderId, disputeId, amount) =>
    api.post(`/user/qarps/orders/${orderId}/disputes/${disputeId}/pay`, { party: 'BUYER', amount });

// Admin QARPS
export const getAdminQarpsPolicy = () => api.get('/admin/qarps/policy');
export const updateAdminQarpsPolicy = (payload) => api.put('/admin/qarps/policy', payload);
export const getAdminQarpsDisputes = () => api.get('/admin/qarps/disputes');
export const getAdminOrderQarps = (orderId) => api.get(`/admin/qarps/orders/${orderId}`);
export const assignAdminQarpsPersonnel = (orderId, disputeId, payload) =>
    api.post(`/admin/qarps/orders/${orderId}/disputes/${disputeId}/assign-personnel`, payload);
export const issueAdminQarpsBindingNudge = (orderId, disputeId, proposedResolution) =>
    api.post(`/admin/qarps/orders/${orderId}/disputes/${disputeId}/nudge`, {
        nudgeType: 'PLE_BINDING_NUDGE',
        proposedResolution,
    });
export const accrueAdminQarpsBilling = (orderId, disputeId) =>
    api.post(`/admin/qarps/orders/${orderId}/disputes/${disputeId}/accrue-billing`, {});
export const closeAdminQarpsDispute = (orderId, disputeId, payload) =>
    api.post(`/admin/qarps/orders/${orderId}/disputes/${disputeId}/close`, payload);
export const evaluateAdminQarpsDeadlines = (orderId, payload = {}) =>
    api.post(`/admin/qarps/orders/${orderId}/evaluate-deadlines`, payload);
export const recordAdminQarpsFinancialAdjustment = (orderId, requestId, payload) =>
    api.post(`/admin/qarps/orders/${orderId}/returns/${requestId}/financial-adjustment`, payload);
