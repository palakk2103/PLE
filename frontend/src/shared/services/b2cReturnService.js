import api from '../utils/api';

// Customer B2C Returns
export const getCustomerB2cEligibility = (orderId) =>
  api.get(`/user/b2c-returns/orders/${orderId}/eligibility`);
export const submitCustomerB2cReturn = (orderId, payload) =>
  api.post(`/user/b2c-returns/orders/${orderId}`, payload);
export const getCustomerB2cReturns = () => api.get('/user/b2c-returns');

// Seller B2C Returns & Pre-Dispatch Evidence
export const uploadB2cPreDispatchEvidence = (orderId, payload) =>
  api.post(`/vendor/b2c-returns/orders/${orderId}/pre-dispatch-evidence`, payload);
export const getSellerB2cReturns = () => api.get('/vendor/b2c-returns');
export const confirmSellerB2cReturnReceipt = (requestId, payload = {}) =>
  api.post(`/vendor/b2c-returns/${requestId}/confirm-receipt`, payload);
export const submitSellerB2cDispute = (requestId, payload) =>
  api.post(`/vendor/b2c-returns/${requestId}/dispute`, payload);

// Admin / PLE Support B2C Returns
export const getAdminB2cReturns = () => api.get('/admin/b2c-returns');
export const submitPleInitialAssessment = (requestId, payload) =>
  api.post(`/admin/b2c-returns/${requestId}/initial-assessment`, payload);
export const recordAdminB2cShipmentReceipt = (requestId, payload) =>
  api.post(`/admin/b2c-returns/${requestId}/shipment-receipt`, payload);
export const submitPleInternalDetermination = (requestId, payload) =>
  api.post(`/admin/b2c-returns/${requestId}/internal-determination`, payload);
export const updateAdminB2cReturnPolicy = (payload) =>
  api.patch('/admin/b2c-returns/policy', payload);
export const runAdminB2cTimers = () => api.post('/admin/b2c-returns/process-timers', {});
