import api from '../../../shared/utils/api';

// ─── Auth ───────────────────────────────────────────────────────────────────
export const loginB2BAdmin = (data) => api.post('/b2b-user/auth/login', data);
export const registerB2BAdmin = (data) => api.post('/b2b-user/auth/register', data);
export const verifyB2B2FA = (data) => api.post('/b2b-user/auth/2fa/verify-login', data);
export const resendB2B2FA = (data) => api.post('/b2b-user/auth/2fa/resend', data);

// ─── Dashboard ──────────────────────────────────────────────────────────────
export const getDashboardOverview = () => api.get('/b2b-user/admin/dashboard');

// ─── Employees ──────────────────────────────────────────────────────────────
export const getEmployees = () => api.get('/b2b-user/admin/employees');
export const createEmployee = (data) => api.post('/b2b-user/admin/employees', data);
export const updateEmployee = (id, data) => api.put(`/b2b-user/admin/employees/${id}`, data);
export const deleteEmployee = (id) => api.delete(`/b2b-user/admin/employees/${id}`);

// ─── Employee purchase visibility ───────────────────────────────────────────
export const getEmployeePurchaseSummary = (params) => api.get('/b2b-user/admin/employees/purchases/summary', { params });
export const getEmployeePurchaseOverview = (id, params) => api.get(`/b2b-user/admin/employees/${id}/overview`, { params });
export const getEmployeeOrders = (id, params) => api.get(`/b2b-user/admin/employees/${id}/orders`, { params });
export const getEmployeeOrderDetail = (id, orderId) => api.get(`/b2b-user/admin/employees/${id}/orders/${encodeURIComponent(orderId)}`);
export const getEmployeeReturns = (id, params) => api.get(`/b2b-user/admin/employees/${id}/returns`, { params });
export const getEmployeeWalletTransactions = (id, params) => api.get(`/b2b-user/admin/employees/${id}/wallet-transactions`, { params });

// ─── Employee wallet requests ───────────────────────────────────────────────
export const getWalletRequests = (params) => api.get('/b2b-user/admin/wallet-requests', { params });
export const approveWalletRequest = (id, data) => api.post(`/b2b-user/admin/wallet-requests/${id}/approve`, data);
export const rejectWalletRequest = (id, data) => api.post(`/b2b-user/admin/wallet-requests/${id}/reject`, data);

// ─── Profiles ───────────────────────────────────────────────────────────────
export const getCompanyProfile = () => api.get('/b2b-user/admin/company');
export const updateCompanyProfile = (data) => api.put('/b2b-user/admin/company', data);
export const uploadCompanyLegalDocument = (file, docType = 'acceptanceExecutionDocument') => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('docType', docType);
  return api.put('/b2b-user/admin/company/legal-document', formData, {
    headers: {
      'Content-Type': 'multipart/form-data',
    },
  });
};

export const submitCompanyDocumentResubmission = () => api.post('/b2b-user/admin/company/submit-resubmission');

export const getAdminProfile = () => api.get('/b2b-user/admin/profile');
export const updateAdminProfile = (data) => api.put('/b2b-user/admin/profile', data);

// ─── Notifications ──────────────────────────────────────────────────────────
export const getNotifications = (page = 1) => api.get('/b2b-user/admin/notifications', { params: { page, limit: 10 } });
export const markNotificationAsRead = (id) => api.put(`/b2b-user/admin/notifications/${id}/read`);
export const markAllNotificationsAsRead = () => api.put('/b2b-user/admin/notifications/read-all');
export const deleteNotification = (id) => api.delete(`/b2b-user/admin/notifications/${id}`);

// ─── Purchase Orders ──────────────────────────────────────────────────────────
export const payPurchaseOrder = (id, data) => api.patch(`/b2b-user/admin/purchase-orders/${id}/pay`, data);

// ─── Wallet Allotment ────────────────────────────────────────────────────────
export const allotEmployeeWallet = (id, amount) => api.post(`/b2b-user/admin/employees/${id}/allot-wallet`, { amount });

// ─── Admin Profile OTP ───────────────────────────────────────────────────────
export const verifyAdminProfileOTP = (data) => api.post('/b2b-user/admin/profile/verify-otp', data);
export const resendAdminProfileOTP = (data) => api.post('/b2b-user/admin/profile/resend-otp', data);

export { api };
export default api;



// ─── Company PO registry (buyer-side PO management) ─────────────────────────
export const getPOSignatories = () => api.get('/b2b-user/admin/po-signatories');
export const createPOSignatory = (data) => api.post('/b2b-user/admin/po-signatories', data);
export const updatePOSignatory = (id, data) => api.put(`/b2b-user/admin/po-signatories/${id}`, data);
export const setPOSignatoryVerification = (id, data) => api.patch(`/b2b-user/admin/po-signatories/${id}/verification`, data);
export const revokePOSignatory = (id, data) => api.post(`/b2b-user/admin/po-signatories/${id}/revoke`, data);
export const uploadPOSignatoryEvidence = (id, file) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post(`/b2b-user/admin/po-signatories/${id}/evidence`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
};

export const getCompanyPODocumentLink = (id, version) => api.get(`/b2b-user/admin/company-pos/${id}/documents/${version}/link`);
export const getPOSignatoryEvidenceLink = (id) => api.get(`/b2b-user/admin/po-signatories/${id}/evidence/link`);
export const getPoSettings = () => api.get('/b2b-user/employee/po-settings');
export const updatePoSettings = (data) => api.put('/b2b-user/admin/po-settings', data);
export const getCompanyPOs = (params) => api.get('/b2b-user/admin/company-pos', { params });
export const getCompanyPOStats = () => api.get('/b2b-user/admin/company-pos/stats');
export const getCompanyPO = (id) => api.get(`/b2b-user/admin/company-pos/${id}`);
export const createCompanyPO = (data) => api.post('/b2b-user/admin/company-pos', data);
export const updateCompanyPO = (id, data) => api.put(`/b2b-user/admin/company-pos/${id}`, data);
export const activateCompanyPO = (id) => api.post(`/b2b-user/admin/company-pos/${id}/activate`);
export const revokeCompanyPO = (id, data) => api.post(`/b2b-user/admin/company-pos/${id}/revoke`, data);
export const closeCompanyPO = (id, data) => api.post(`/b2b-user/admin/company-pos/${id}/close`, data);
export const uploadCompanyPODocument = (id, file) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post(`/b2b-user/admin/company-pos/${id}/document`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
};
