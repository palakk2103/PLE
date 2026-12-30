import api from '../utils/api';

// Public Central Registry (Shared URLs)
export const getPublicSharedBrand = (slug) => api.get(`/registry/brands/${encodeURIComponent(slug)}`);
export const getPublicSharedCategory = (slug) => api.get(`/registry/categories/${encodeURIComponent(slug)}`);

// Vendor BAS & CAS Applications
export const checkBrandDuplicate = (name) =>
    api.get('/vendor/bas-cas/check-brand', { params: { name } });
export const getApprovedParentCategories = () =>
    api.get('/vendor/bas-cas/parent-categories');
export const getMyBasCasApplications = () =>
    api.get('/vendor/bas-cas/applications');
export const submitBasApplication = (payload) =>
    api.post('/vendor/bas-cas/applications/bas', payload);
export const submitCasApplication = (payload) =>
    api.post('/vendor/bas-cas/applications/cas', payload);
export const withdrawBasCasApplication = (applicationId) =>
    api.post(`/vendor/bas-cas/applications/${applicationId}/withdraw`, {});
export const uploadMissingLoaToApplication = (applicationId, payload) =>
    api.post(`/vendor/bas-cas/applications/${applicationId}/loa`, payload);

// Admin Brand & Category Management
export const getAdminBasCasManagement = () =>
    api.get('/admin/bas-cas/management');
export const reviewBasCasApplication = (applicationId, payload) =>
    api.post(`/admin/bas-cas/applications/${applicationId}/review`, payload);
export const updateCentralBrand = (brandId, payload) =>
    api.patch(`/admin/bas-cas/brands/${brandId}`, payload);
export const updateCentralCategory = (categoryId, payload) =>
    api.patch(`/admin/bas-cas/categories/${categoryId}`, payload);
export const preloadBasCasMasters = () =>
    api.post('/admin/bas-cas/preload-masters', {});
