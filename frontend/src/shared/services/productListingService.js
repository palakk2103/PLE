import api from '../utils/api';

// Vendor 9-Step Listing & BAS/CAS/LOA
export const getListingMasterData = () => api.get('/vendor/listings/master-data');
export const searchCentralCatalogue = (params = {}) =>
    api.get('/vendor/listings/catalogue/search', { params });
export const createVendorCatalogueProduct = (payload) => api.post('/vendor/listings/catalogue', payload);
export const createVendorChildSku = (catalogueProductId, payload) =>
    api.post(`/vendor/listings/catalogue/${catalogueProductId}/skus`, payload);
export const getMyAllotmentsAndLoas = () => api.get('/vendor/listings/allotments');
export const requestVendorAllotment = (payload) => api.post('/vendor/listings/allotments', payload);
export const getMyVendorListings = () => api.get('/vendor/listings/offers');
export const saveVendorListingDraft = (offerId, payload) =>
    offerId
        ? api.put(`/vendor/listings/offers/${offerId}/draft`, payload)
        : api.post('/vendor/listings/offers/draft', payload);
export const submitVendorListing = (offerId) => api.post(`/vendor/listings/offers/${offerId}/submit`, {});
export const getMyListingRevisions = () => api.get('/vendor/listings/revisions');

// Admin Listing Management
export const getAdminListingDashboard = (params = {}) => api.get('/admin/listings/dashboard', { params });
export const reviewAdminAllotment = (allotmentId, payload) =>
    api.post(`/admin/listings/allotments/${allotmentId}/review`, payload);
export const verifyAdminLoaDocument = (allotmentId, loaDocId, payload) =>
    api.post(`/admin/listings/allotments/${allotmentId}/loas/${loaDocId}/verify`, payload);
export const reviewAdminListingOffer = (offerId, payload) =>
    api.post(`/admin/listings/offers/${offerId}/review`, payload);
export const runAdminListingMigration = () => api.post('/admin/listings/migrate-products', {});
