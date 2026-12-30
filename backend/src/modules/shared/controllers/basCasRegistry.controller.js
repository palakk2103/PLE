import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import BasCasApplication from '../../../models/BasCasApplication.model.js';
import Category from '../../../models/Category.model.js';
import {
    findDuplicateBrand,
    submitBasApplication,
    submitCasApplication,
    withdrawBasCasApplication,
    uploadMissingLoaToApplication,
    reviewBasCasApplicationAdmin,
    getSharedBrandBySlug,
    getSharedCategoryBySlug,
    getAdminBasCasManagementData,
    updateCentralBrandAdmin,
    updateCentralCategoryAdmin,
    seedPreloadedBasCasMasters,
} from '../../../services/basCasRegistry.service.js';

export const checkBrandDuplicateHandler = asyncHandler(async (req, res) => {
    const existingBrand = await findDuplicateBrand(req.query.name || '');
    return res.status(200).json(new ApiResponse(200, { exists: Boolean(existingBrand), existingBrand }, 'Brand duplicate check complete.'));
});

export const getApprovedParentCategoriesHandler = asyncHandler(async (req, res) => {
    const categories = await Category.find({ status: 'approved', isActive: true })
        .select('_id name slug parentId categoryLevel gstApplicable sharedUrl')
        .sort({ name: 1 })
        .lean();
    return res.status(200).json(new ApiResponse(200, { categories }, 'Approved parent categories loaded.'));
});

export const listMyBasCasApplicationsHandler = asyncHandler(async (req, res) => {
    const applications = await BasCasApplication.find({ vendorId: req.user.id })
        .populate('parentCategoryId', 'name slug')
        .populate('approvedBrandId', 'name slug sharedUrl loaRequired')
        .populate('approvedCategoryId', 'name slug sharedUrl gstApplicable')
        .sort({ createdAt: -1 })
        .lean();
    return res.status(200).json(new ApiResponse(200, { applications }, 'BAS/CAS applications loaded.'));
});

export const submitBasApplicationHandler = asyncHandler(async (req, res) => {
    const application = await submitBasApplication({ vendorId: req.user.id, ...req.body });
    return res.status(201).json(new ApiResponse(201, { application }, 'BAS application processed.'));
});

export const submitCasApplicationHandler = asyncHandler(async (req, res) => {
    const application = await submitCasApplication({ vendorId: req.user.id, ...req.body });
    return res.status(201).json(new ApiResponse(201, { application }, 'CAS application processed.'));
});

export const withdrawBasCasApplicationHandler = asyncHandler(async (req, res) => {
    const application = await withdrawBasCasApplication({ vendorId: req.user.id, applicationId: req.params.applicationId });
    return res.status(200).json(new ApiResponse(200, { application }, 'Application withdrawn.'));
});

export const uploadMissingLoaHandler = asyncHandler(async (req, res) => {
    const application = await uploadMissingLoaToApplication({
        vendorId: req.user.id,
        applicationId: req.params.applicationId,
        loaFileUrl: req.body.loaFileUrl,
        loaLabel: req.body.loaLabel,
    });
    return res.status(200).json(new ApiResponse(200, { application }, 'LOA document uploaded.'));
});

// Public Shared Registry URLs
export const getSharedBrandHandler = asyncHandler(async (req, res) => {
    const brand = await getSharedBrandBySlug(req.params.slug);
    return res.status(200).json(new ApiResponse(200, { brand }, 'Shared Brand Registry entry loaded.'));
});

export const getSharedCategoryHandler = asyncHandler(async (req, res) => {
    const category = await getSharedCategoryBySlug(req.params.slug);
    return res.status(200).json(new ApiResponse(200, { category }, 'Shared Category Registry entry loaded.'));
});

// Admin Brand & Category Management
export const getAdminBasCasManagementHandler = asyncHandler(async (req, res) => {
    const data = await getAdminBasCasManagementData();
    return res.status(200).json(new ApiResponse(200, data, 'Admin BAS & CAS Management loaded.'));
});

export const reviewBasCasApplicationAdminHandler = asyncHandler(async (req, res) => {
    const application = await reviewBasCasApplicationAdmin({
        adminId: req.user.id,
        applicationId: req.params.applicationId,
        decision: req.body.decision,
        loaRequiredByAdmin: req.body.loaRequiredByAdmin,
        adminRemarks: req.body.adminRemarks,
    });
    return res.status(200).json(new ApiResponse(200, { application }, 'Application review saved.'));
});

export const updateCentralBrandAdminHandler = asyncHandler(async (req, res) => {
    const brand = await updateCentralBrandAdmin({ adminId: req.user.id, brandId: req.params.brandId, ...req.body });
    return res.status(200).json(new ApiResponse(200, { brand }, 'Central brand registry updated.'));
});

export const updateCentralCategoryAdminHandler = asyncHandler(async (req, res) => {
    const category = await updateCentralCategoryAdmin({ adminId: req.user.id, categoryId: req.params.categoryId, ...req.body });
    return res.status(200).json(new ApiResponse(200, { category }, 'Central category registry updated.'));
});

export const preloadBasCasMastersAdminHandler = asyncHandler(async (req, res) => {
    const summary = await seedPreloadedBasCasMasters({ adminId: req.user.id });
    return res.status(200).json(new ApiResponse(200, summary, 'Preloaded CAS categories and LOA-required brands synced.'));
});
