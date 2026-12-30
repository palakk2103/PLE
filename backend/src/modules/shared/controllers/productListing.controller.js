import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import {
    searchCatalogueProducts,
    requestAllotment,
    listVendorAllotmentsAndLoas,
    reviewAllotmentAdmin,
    verifyLoaDocumentAdmin,
    createOrUpdateCatalogueProduct,
    createChildSku,
    saveSellerOfferDraft,
    submitSellerOfferForReview,
    reviewListingAdmin,
    getVendorListings,
    getAdminListingDashboard,
    migrateExistingProductsToCatalogue,
} from '../../../services/productListing.service.js';
import ListingRevisionLog from '../../../models/ListingRevisionLog.model.js';
import Brand from '../../../models/Brand.model.js';
import Category from '../../../models/Category.model.js';

export const searchCatalogueHandler = asyncHandler(async (req, res) => {
    const catalogues = await searchCatalogueProducts(req.query);
    return res.status(200).json(new ApiResponse(200, { catalogues }, 'Central catalogue search results.'));
});

export const getListingMasterDataHandler = asyncHandler(async (req, res) => {
    const [brands, categories] = await Promise.all([
        Brand.find({ isActive: true, status: 'approved' }).select('name slug').sort({ name: 1 }).lean(),
        Category.find({ isActive: true, status: 'approved' }).select('name slug specFields gstRate isRefurbishedCategory').sort({ name: 1 }).lean(),
    ]);
    return res.status(200).json(new ApiResponse(200, { brands, categories }, 'Brands & categories loaded.'));
});

export const requestAllotmentHandler = asyncHandler(async (req, res) => {
    const allotment = await requestAllotment({
        vendorId: req.user.id,
        ...req.body,
    });
    return res.status(201).json(new ApiResponse(201, { allotment }, 'Brand/Category allotment requested.'));
});

export const listMyAllotmentsHandler = asyncHandler(async (req, res) => {
    const allotments = await listVendorAllotmentsAndLoas(req.user.id);
    return res.status(200).json(new ApiResponse(200, { allotments }, 'Vendor allotments & LOA directory loaded.'));
});

export const createCatalogueProductHandler = asyncHandler(async (req, res) => {
    const catalogue = await createOrUpdateCatalogueProduct({
        vendorId: req.user.role === 'vendor' ? req.user.id : null,
        actorId: req.user.id,
        actorRole: req.user.role === 'vendor' ? 'vendor' : 'admin',
        payload: req.body,
    });
    return res.status(201).json(new ApiResponse(201, { catalogue }, 'Catalogue product saved.'));
});

export const createChildSkuHandler = asyncHandler(async (req, res) => {
    const childSku = await createChildSku({
        vendorId: req.user.role === 'vendor' ? req.user.id : null,
        actorId: req.user.id,
        actorRole: req.user.role === 'vendor' ? 'vendor' : 'admin',
        catalogueProductId: req.params.catalogueProductId,
        payload: req.body,
    });
    return res.status(201).json(new ApiResponse(201, { childSku }, 'Child SKU created.'));
});

export const listMyListingsHandler = asyncHandler(async (req, res) => {
    const listings = await getVendorListings(req.user.id);
    return res.status(200).json(new ApiResponse(200, { listings }, 'Vendor listings & drafts loaded.'));
});

export const saveListingDraftHandler = asyncHandler(async (req, res) => {
    const offer = await saveSellerOfferDraft({
        vendorId: req.user.id,
        offerId: req.params.offerId || req.body.offerId || null,
        payload: req.body,
    });
    return res.status(200).json(new ApiResponse(200, { offer }, 'Listing draft saved.'));
});

export const submitListingHandler = asyncHandler(async (req, res) => {
    const offer = await submitSellerOfferForReview({
        vendorId: req.user.id,
        offerId: req.params.offerId,
        skipAuthCheckForTest: Boolean(req.body?.skipAuthCheckForTest && process.env.NODE_ENV === 'test'),
    });
    return res.status(200).json(new ApiResponse(200, { offer }, 'Listing submitted for PLE Admin approval.'));
});

export const getMyListingRevisionsHandler = asyncHandler(async (req, res) => {
    const revisions = await ListingRevisionLog.find({ vendorId: req.user.id })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
    return res.status(200).json(new ApiResponse(200, { revisions }, 'Revision history loaded.'));
});

// Admin Handlers
export const getAdminListingDashboardHandler = asyncHandler(async (req, res) => {
    const data = await getAdminListingDashboard(req.query);
    return res.status(200).json(new ApiResponse(200, data, 'Admin product listing console loaded.'));
});

export const reviewAllotmentAdminHandler = asyncHandler(async (req, res) => {
    const allotment = await reviewAllotmentAdmin({
        adminId: req.user.id,
        allotmentId: req.params.allotmentId,
        status: req.body.status,
        loaRequired: req.body.loaRequired,
        adminDecisionNotes: req.body.adminDecisionNotes,
    });
    return res.status(200).json(new ApiResponse(200, { allotment }, 'Allotment review saved.'));
});

export const verifyLoaDocumentAdminHandler = asyncHandler(async (req, res) => {
    const allotment = await verifyLoaDocumentAdmin({
        adminId: req.user.id,
        allotmentId: req.params.allotmentId,
        loaDocId: req.params.loaDocId,
        verificationStatus: req.body.verificationStatus,
        remarks: req.body.remarks,
    });
    return res.status(200).json(new ApiResponse(200, { allotment }, 'LOA document verification updated.'));
});

export const reviewListingAdminHandler = asyncHandler(async (req, res) => {
    const offer = await reviewListingAdmin({
        adminId: req.user.id,
        offerId: req.params.offerId,
        decision: req.body.decision,
        adminRemarks: req.body.adminRemarks,
        changeRequestFields: req.body.changeRequestFields,
    });
    return res.status(200).json(new ApiResponse(200, { offer }, 'Listing review decision recorded.'));
});

export const runListingMigrationAdminHandler = asyncHandler(async (req, res) => {
    const result = await migrateExistingProductsToCatalogue();
    return res.status(200).json(new ApiResponse(200, result, 'Existing products migrated to Catalogue -> Child SKU -> Seller Offer.'));
});
