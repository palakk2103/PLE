import api from '../../../shared/utils/api';

// Turnover & Policy
export const getVendorTurnover = () => api.get('/vendor/turnover');
export const declareVendorTurnover = (declaredMonthlyTurnoverBand) =>
    api.post('/vendor/turnover/declare', { declaredMonthlyTurnoverBand });

// e-NACH Mandate
export const getVendorEnachMandate = () => api.get('/vendor/enach/mandate');
export const setupVendorEnachMandate = (payload) => api.post('/vendor/enach/mandate/setup', payload);
export const verifyVendorEnachMandate = (payload) => api.post('/vendor/enach/mandate/verify', payload);

// Board of Authorisation (MX-BA) & Directors
export const getVendorDirectors = (includeInactive = true) =>
    api.get('/vendor/directors', { params: { includeInactive } });
export const getVerifiedPrincipals = () => api.get('/vendor/directors/principals');
export const getDirectorAuditLog = () => api.get('/vendor/directors/audit-log');
export const addLinkedDirector = (payload) => api.post('/vendor/directors', payload);
export const verifyDirectorOtp = (recordId, otp) =>
    api.post(`/vendor/directors/${recordId}/verify-otp`, { otp });
export const replaceDirector = (recordId, payload) =>
    api.post(`/vendor/directors/${recordId}/replace`, payload);
export const completeDirectorReplacement = (newRecordId) =>
    api.post(`/vendor/directors/replacements/${newRecordId}/complete`, {});
export const deactivateVendorDirector = (recordId, payload) =>
    api.patch(`/vendor/directors/${recordId}/deactivate`, payload);

// QMFO, Dynamic Sales, Appeals, EMI, NIL QMF & Payments
export const getVendorQmfos = (params = {}) => api.get('/vendor/qmf/orders', { params });
export const getMyDynamicBillingDashboard = (params = {}) =>
    api.get('/vendor/qmf/sales-dashboard', { params });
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
export const raiseVendorQmfoDispute = (qmfoId, payload) =>
    api.post(`/vendor/qmf/orders/${qmfoId}/dispute`, payload);
export const getMyQmfPayments = (params = {}) => api.get('/vendor/qmf/payments', { params });
export const recordMyQmfPayment = (payload) => api.post('/vendor/qmf/payments', payload);
