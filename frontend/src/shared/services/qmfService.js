import api from '../utils/api';

// ─── Vendor QMF, e-NACH & Director APIs ─────────────────────────────────────
export const getVendorTurnover = () => api.get('/vendor/qmf/turnover');
export const declareVendorTurnover = (payload) => api.put('/vendor/qmf/turnover', payload);

export const getVendorEnachMandate = () => api.get('/vendor/enach/mandate');
export const setupVendorEnachMandate = (payload) => api.post('/vendor/enach/mandate/setup', payload);
export const verifyVendorEnachMandate = (payload) => api.post('/vendor/enach/mandate/verify', payload);

export const getVendorDirectors = (includeInactive = true) =>
    api.get(`/vendor/directors?includeInactive=${includeInactive}`);
export const getVerifiedPrincipals = () => api.get('/vendor/directors/principals');
export const getDirectorAuditLog = () => api.get('/vendor/directors/audit-log');
export const addLinkedDirector = (payload) => api.post('/vendor/directors/add', payload);
export const verifyDirectorOtp = (recordId, otp) => api.post(`/vendor/directors/${recordId}/verify-otp`, { otp });
export const replaceDirector = (outgoingRecordId, payload) =>
    api.post(`/vendor/directors/${outgoingRecordId}/replace`, payload);
export const completeDirectorReplacement = (replacementRecordId) =>
    api.post(`/vendor/directors/${replacementRecordId}/complete-replacement`, {});
export const deactivateVendorDirector = (recordId, payload) =>
    api.post(`/vendor/directors/${recordId}/deactivate`, payload);

export const getVendorQmfos = () => api.get('/vendor/qmf/orders');
export const getVendorQmfoDetail = (qmfoId) => api.get(`/vendor/qmf/orders/${qmfoId}`);
export const downloadVendorQmfoPdf = (qmfoId) =>
    api.get(`/vendor/qmf/orders/${qmfoId}/pdf`, { responseType: 'blob' });
export const uploadDisputeSupportingDoc = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/rfq/upload', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};
export const raiseVendorQmfoDispute = (qmfoId, payload) => api.post(`/vendor/qmf/orders/${qmfoId}/dispute`, payload);
export const optInVendorInstalments = (qmfoId, acceptTerms) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/instalments/opt-in`, { acceptTerms });

// ─── Admin QMF Policy, Vendor Oversight & QMFO APIs ─────────────────────────
export const getAdminQmfPolicy = () => api.get('/admin/qmf/policy');
export const updateAdminQmfPolicy = (payload) => api.put('/admin/qmf/policy', payload);
export const getAdminVendors = (params = {}) => api.get('/admin/vendors', { params });
export const verifyAdminVendorTurnover = (vendorId, payload) =>
    api.patch(`/admin/qmf/vendors/${vendorId}/turnover`, payload);
export const getAdminVendorDirectors = (vendorId) => api.get(`/admin/qmf/vendors/${vendorId}/directors`);
export const updateAdminDirectorPermissions = (vendorId, recordId, permissions) =>
    api.patch(`/admin/qmf/vendors/${vendorId}/directors/${recordId}/permissions`, { permissions });
export const getAdminVendorEnach = (vendorId) => api.get(`/admin/qmf/vendors/${vendorId}/enach`);
export const updateAdminVendorEnach = (vendorId, payload) =>
    api.patch(`/admin/qmf/vendors/${vendorId}/enach`, payload);
export const getAdminVendorQmfRates = (vendorId) => api.get(`/admin/qmf/vendors/${vendorId}/rates`);
export const updateAdminVendorQmfRates = (vendorId, payload) =>
    api.put(`/admin/qmf/vendors/${vendorId}/rates`, payload);
export const getAdminVendorQmfSalesSummary = (vendorId, params = {}) =>
    api.get(`/admin/qmf/vendors/${vendorId}/sales-summary`, { params });
export const triggerMonthlyTurnoverReview = (payload = {}) =>
    api.post('/admin/qmf/turnover/run-monthly-review', payload);

export const getAdminQmfos = (params = {}) => api.get('/admin/qmf/orders', { params });
export const generateAdminQmfo = (payload) => api.post('/admin/qmf/orders', payload);
export const issueAdminQmfo = (qmfoId) => api.post(`/admin/qmf/orders/${qmfoId}/issue`, {});
export const cancelAdminQmfo = (qmfoId, reason) => api.post(`/admin/qmf/orders/${qmfoId}/cancel`, { reason });
export const reviewAdminQmfoDispute = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/review-dispute`, payload);
export const triggerAdminQmfoCollection = (qmfoId, payload = {}) =>
    api.post(`/admin/qmf/orders/${qmfoId}/collect`, payload);
export const applyAdminSlabRelief = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/slab-relief`, payload);
export const reviewAdminSlabRelief = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/slab-relief/review`, payload);
