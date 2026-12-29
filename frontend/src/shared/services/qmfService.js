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

// ─── v2 Extended Vendor QMF / EMI / Appeals / NIL / Payments / MX-BA ──────────
export const getMyDynamicBillingDashboard = (params = {}) => api.get('/vendor/qmf/sales-dashboard', { params });
export const acceptMyQmfo = (qmfoId, representativeRecordId) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/accept`, { representativeRecordId });
export const submitMyNilQmfDeclaration = (qmfoId, representativeRecordId) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/nil-declaration`, { representativeRecordId });
export const applyMyQmfoEmi = (qmfoId, payload) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/emi/apply`, payload);
export const acceptMyApprovedEmi = (qmfoId, representativeRecordId) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/emi/accept`, { representativeRecordId });
export const submitMyBillAppeal = (qmfoId, payload) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/appeal`, payload);
export const respondToMyCounteroffer = (qmfoId, payload) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/counteroffer/respond`, payload);
export const getMyQmfPayments = (params = {}) => api.get('/vendor/qmf/payments', { params });
export const recordMyQmfPayment = (payload) => api.post('/vendor/qmf/payments', payload);

// ─── v2 Extended Admin QMF / Dynamic Billing / EMI / Appeals / ARC / BA / Payments ─
export const getAdminVendorDynamicDashboard = (vendorId, params = {}) =>
    api.get(`/admin/qmf/vendors/${vendorId}/dynamic-dashboard`, { params });
export const previewAdminAutoSlabRelief = (eligibleSales) =>
    api.post('/admin/qmf/auto-slab-relief-preview', { eligibleSales });
export const generateAdminDynamicQmfo = (payload) => api.post('/admin/qmf/orders/dynamic', payload);
export const reviewAdminNilDeclaration = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/nil-declaration/review`, payload);
export const reviewAdminEmiApplication = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/emi/review`, payload);
export const reviewAdminBillAppeal = (qmfoId, payload) =>
    api.post(`/admin/qmf/orders/${qmfoId}/appeal/review`, payload);
export const getAdminQmfPayments = (params = {}) => api.get('/admin/qmf/payments', { params });
export const recordAdminQmfPayment = (payload) => api.post('/admin/qmf/payments', payload);
export const reconcileAdminQmfPayment = (paymentId) =>
    api.post(`/admin/qmf/payments/${paymentId}/reconcile`, {});
export const getAdminArcCarryForwardLedger = (params = {}) =>
    api.get('/admin/qmf/arc/carry-forward', { params });
export const createAdminArcCarryForwardEntry = (payload) =>
    api.post('/admin/qmf/arc/carry-forward', payload);
export const searchAdminAuthorisationRegistry = (params = {}) =>
    api.get('/admin/qmf/authorisation-registry', { params });
export const updateAdminRepresentativeStatus = (vendorId, recordId, payload) =>
    api.patch(`/admin/qmf/vendors/${vendorId}/directors/${recordId}/status`, payload);
export const getAdminVendorQmfCoverage = (params = {}) =>
    api.get('/admin/qmf/vendor-coverage', { params });
