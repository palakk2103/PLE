import api from '../utils/api';

// Vendor Payouts & Settlements
export const getVendorPayoutsDashboard = () => api.get('/vendor/payouts');

// Admin Vendor Payout Management
export const getAdminVendorPayouts = (params = {}) => api.get('/admin/vendor-payouts', { params });
export const runAdminPayoutLifecycle = () => api.post('/admin/vendor-payouts/process-lifecycle', {});
export const initiateAdminVendorPayout = (payoutId, payload = {}) =>
  api.post(`/admin/vendor-payouts/${payoutId}/initiate`, payload);
export const confirmAdminVendorPayoutSettled = (payoutId, payload) =>
  api.post(`/admin/vendor-payouts/${payoutId}/confirm-settled`, payload);
export const markAdminVendorPayoutFailed = (payoutId, payload) =>
  api.post(`/admin/vendor-payouts/${payoutId}/fail`, payload);
export const retryAdminVendorPayout = (payoutId, payload = {}) =>
  api.post(`/admin/vendor-payouts/${payoutId}/retry`, payload);
export const holdAdminVendorPayout = (payoutId, payload) =>
  api.post(`/admin/vendor-payouts/${payoutId}/hold`, payload);
export const releaseAdminVendorPayoutHold = (payoutId, payload) =>
  api.post(`/admin/vendor-payouts/${payoutId}/release-hold`, payload);
export const adjustAdminVendorPayout = (payoutId, payload) =>
  api.post(`/admin/vendor-payouts/${payoutId}/adjust`, payload);
