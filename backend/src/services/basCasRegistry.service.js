import crypto from 'crypto';
import Brand from '../models/Brand.model.js';
import Category from '../models/Category.model.js';
import BasCasApplication from '../models/BasCasApplication.model.js';
import VendorAllotmentRecord from '../models/VendorAllotmentRecord.model.js';
import RegistryAuditLog from '../models/RegistryAuditLog.model.js';
import Notification from '../models/Notification.model.js';
import ApiError from '../utils/ApiError.js';
import { PRELOADED_CAS_TREE, PRELOADED_LOA_BRANDS } from '../data/preloadedBasCasMasters.js';

export const normaliseRegistryName = (name) =>
    String(name || '')
        .normalize('NFKC')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();

const slugifyName = (name) =>
    normaliseRegistryName(name)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'item';

const uniqueBrandSlug = async (name) => {
    const base = slugifyName(name);
    let slug = base;
    let i = 2;
    while (await Brand.exists({ slug })) {
        slug = `${base}-${i++}`;
    }
    return slug;
};

const uniqueCategorySlug = async (name) => {
    const base = slugifyName(name);
    let slug = base;
    let i = 2;
    while (await Category.exists({ slug })) {
        slug = `${base}-${i++}`;
    }
    return slug;
};

const logRegistryAudit = async ({
    entityType,
    entityId,
    action,
    actorId,
    actorRole = 'vendor',
    previousValue = null,
    newValue = null,
    remarks = '',
}) => {
    return RegistryAuditLog.create({
        entityType,
        entityId,
        action,
        actorId,
        actorRole,
        previousValue,
        newValue,
        remarks,
    });
};

/**
 * BAS Duplicate Check (Unicode + whitespace + case-insensitive)
 */
export const findDuplicateBrand = async (brandName) => {
    const norm = normaliseRegistryName(brandName);
    if (!norm) return null;
    const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await Brand.findOne({
        $or: [
            { normalisedName: norm },
            { name: new RegExp(`^${escaped}$`, 'i') },
        ],
    })
        .select('_id name slug sharedUrl countryOfOrigin loaRequired status isActive')
        .lean();
    if (!existing) return null;
    return {
        ...existing,
        sharedUrl: existing.sharedUrl || `/brands/${existing.slug}`,
    };
};

/**
 * Submit or Save BAS Application (Brand Registration)
 */
export const submitBasApplication = async ({
    vendorId,
    applicationId = null,
    brandName,
    countryOfOrigin,
    loaRequiredByApplicant,
    loaRequired,
    loaFileUrl = '',
    loaDocumentUrl = '',
    loaLabel = 'Letter of Authorisation',
    loaDocumentName = '',
    saveAsDraft = false,
}) => {
    const resolvedLoaRequired =
        loaRequiredByApplicant !== undefined ? loaRequiredByApplicant : loaRequired;
    const resolvedLoaFileUrl = String(loaFileUrl || loaDocumentUrl || '').trim();
    const resolvedLoaLabel = String(loaDocumentName || loaLabel || 'Letter of Authorisation').trim();
    const cleanName = String(brandName || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
    const norm = normaliseRegistryName(cleanName);
    if (!cleanName) throw new ApiError(400, 'Brand Name is mandatory.');
    if (!String(countryOfOrigin || '').trim()) throw new ApiError(400, 'Country of Origin is mandatory.');

    const dupBrand = await findDuplicateBrand(cleanName);
    if (dupBrand) {
        const err = new ApiError(
            409,
            'This brand is already registered in the PLE Central Brand Registry. You cannot submit another BAS application for this brand.'
        );
        err.data = {
            code: 'BRAND_ALREADY_EXISTS',
            title: 'Brand Already Exists',
            existingBrand: dupBrand,
        };
        throw err;
    }

    // Prevent concurrent/duplicate open BAS applications for same normalised name
    const existingOpen = await BasCasApplication.findOne({
        applicationType: 'BAS',
        normalisedBrandName: norm,
        status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED', 'PENDING_LOA'] },
        ...(applicationId ? { _id: { $ne: applicationId } } : {}),
    }).lean();
    if (existingOpen && !saveAsDraft) {
        throw new ApiError(
            409,
            'A BAS application for this brand is already under review in PLE.'
        );
    }

    const loaReq = Boolean(resolvedLoaRequired);
    if (!saveAsDraft && loaReq && !resolvedLoaFileUrl) {
        throw new ApiError(400, 'LOA Document upload is required when LOA is declared as Yes.');
    }

    let appDoc = applicationId
        ? await BasCasApplication.findOne({ _id: applicationId, vendorId, applicationType: 'BAS' })
        : null;
    if (!appDoc) {
        appDoc = new BasCasApplication({
            applicationNumber: `BAS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            applicationType: 'BAS',
            vendorId,
        });
    }

    appDoc.brandName = cleanName;
    appDoc.normalisedBrandName = norm;
    appDoc.countryOfOrigin = String(countryOfOrigin).trim();
    appDoc.loaRequiredByApplicant = loaReq;
    if (resolvedLoaFileUrl) {
        appDoc.loaDocuments.push({
            documentId: `LOA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            fileUrl: resolvedLoaFileUrl,
            label: resolvedLoaLabel,
            uploadedAt: new Date(),
            verificationStatus: 'PENDING_VERIFICATION',
        });
    }
    appDoc.status = saveAsDraft ? 'DRAFT' : 'SUBMITTED';
    if (!saveAsDraft) appDoc.submittedAt = new Date();
    await appDoc.save();

    await logRegistryAudit({
        entityType: 'BAS_APPLICATION',
        entityId: appDoc._id,
        action: saveAsDraft ? 'BAS_DRAFT_SAVED' : 'BAS_SUBMITTED',
        actorId: vendorId,
        actorRole: 'vendor',
        newValue: { brandName: cleanName, countryOfOrigin, loaRequiredByApplicant: loaReq, status: appDoc.status },
    });

    return appDoc.toObject();
};

/**
 * Submit or Save CAS Application (Category / Subcategory Registration, zero LOA)
 */
export const submitCasApplication = async ({
    vendorId,
    applicationId = null,
    categoryName,
    isSubcategory,
    parentCategoryId = null,
    gstApplicable,
    saveAsDraft = false,
}) => {
    const cleanName = String(categoryName || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
    const norm = normaliseRegistryName(cleanName);
    if (!cleanName) throw new ApiError(400, 'Category Name is mandatory.');

    const isSub = Boolean(isSubcategory);
    let resolvedParentId = null;
    if (isSub) {
        if (!parentCategoryId) throw new ApiError(400, 'Parent Category is mandatory for a subcategory.');
        const parentCat = await Category.findOne({ _id: parentCategoryId, status: 'approved', isActive: true }).lean();
        if (!parentCat) {
            throw new ApiError(400, 'Selected Parent Category must be an approved category in the Central Registry.');
        }
        resolvedParentId = parentCat._id;
    }

    // Hierarchy-aware duplicate check
    const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const identicalInSameParent = await Category.findOne({
        parentId: resolvedParentId,
        $or: [{ normalisedName: norm }, { name: new RegExp(`^${escaped}$`, 'i') }],
    })
        .select('_id name slug sharedUrl')
        .lean();

    if (identicalInSameParent) {
        const err = new ApiError(
            409,
            'This category already exists under the same hierarchy in the PLE Central Category Registry.'
        );
        err.data = { code: 'CATEGORY_ALREADY_EXISTS', existingCategory: identicalInSameParent };
        throw err;
    }

    const sameNameDifferentParent = await Category.exists({
        parentId: { $ne: resolvedParentId },
        $or: [{ normalisedName: norm }, { name: new RegExp(`^${escaped}$`, 'i') }],
    });

    let appDoc = applicationId
        ? await BasCasApplication.findOne({ _id: applicationId, vendorId, applicationType: 'CAS' })
        : null;
    if (!appDoc) {
        appDoc = new BasCasApplication({
            applicationNumber: `CAS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            applicationType: 'CAS',
            vendorId,
        });
    }

    appDoc.categoryName = cleanName;
    appDoc.normalisedCategoryName = norm;
    appDoc.isSubcategory = isSub;
    appDoc.parentCategoryId = resolvedParentId;
    appDoc.gstApplicable = gstApplicable !== false;
    appDoc.sameNameDifferentParentFlag = Boolean(sameNameDifferentParent);
    appDoc.status = saveAsDraft ? 'DRAFT' : 'SUBMITTED';
    if (!saveAsDraft) appDoc.submittedAt = new Date();
    await appDoc.save();

    await logRegistryAudit({
        entityType: 'CAS_APPLICATION',
        entityId: appDoc._id,
        action: saveAsDraft ? 'CAS_DRAFT_SAVED' : 'CAS_SUBMITTED',
        actorId: vendorId,
        actorRole: 'vendor',
        newValue: { categoryName: cleanName, isSubcategory: isSub, parentCategoryId: resolvedParentId, gstApplicable: appDoc.gstApplicable },
    });

    return appDoc.toObject();
};

export const withdrawBasCasApplication = async ({ vendorId, applicationId }) => {
    const appDoc = await BasCasApplication.findOne({ _id: applicationId, vendorId });
    if (!appDoc) throw new ApiError(404, 'Application not found.');
    if (['APPROVED', 'REJECTED', 'WITHDRAWN'].includes(appDoc.status)) {
        throw new ApiError(400, `Cannot withdraw an application with status ${appDoc.status}.`);
    }
    const prev = appDoc.status;
    appDoc.status = 'WITHDRAWN';
    await appDoc.save();

    await logRegistryAudit({
        entityType: appDoc.applicationType === 'BAS' ? 'BAS_APPLICATION' : 'CAS_APPLICATION',
        entityId: appDoc._id,
        action: 'APPLICATION_WITHDRAWN',
        actorId: vendorId,
        actorRole: 'vendor',
        previousValue: { status: prev },
        newValue: { status: 'WITHDRAWN' },
    });

    return appDoc.toObject();
};

export const uploadMissingLoaToApplication = async ({ vendorId, applicationId, loaFileUrl, loaLabel = 'LOA Document' }) => {
    const appDoc = await BasCasApplication.findOne({ _id: applicationId, vendorId, applicationType: 'BAS' });
    if (!appDoc) throw new ApiError(404, 'BAS application not found.');
    if (!String(loaFileUrl || '').trim()) throw new ApiError(400, 'LOA Document URL is required.');

    appDoc.loaDocuments.push({
        documentId: `LOA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
        fileUrl: String(loaFileUrl).trim(),
        label: String(loaLabel).trim(),
        uploadedAt: new Date(),
        verificationStatus: 'PENDING_VERIFICATION',
    });
    if (['PENDING_LOA', 'ADDITIONAL_INFO_REQUIRED', 'DRAFT'].includes(appDoc.status)) {
        appDoc.status = 'SUBMITTED';
    }
    await appDoc.save();

    await logRegistryAudit({
        entityType: 'LOA_DOCUMENT',
        entityId: appDoc._id,
        action: 'LOA_UPLOADED',
        actorId: vendorId,
        actorRole: 'vendor',
        newValue: { fileUrl: loaFileUrl, status: appDoc.status },
    });

    return appDoc.toObject();
};

/**
 * Admin Review Engine for BAS & CAS Applications
 */
export const reviewBasCasApplicationAdmin = async ({
    adminId,
    applicationId,
    decision, // UNDER_REVIEW | ADDITIONAL_INFO_REQUIRED | PENDING_LOA | APPROVE | REJECT
    loaRequiredByAdmin,
    adminRemarks = '',
}) => {
    const appDoc = await BasCasApplication.findById(applicationId);
    if (!appDoc) throw new ApiError(404, 'Application not found.');
    const prevStatus = appDoc.status;
    const dec = String(decision || '').toUpperCase();

    if (loaRequiredByAdmin !== undefined && appDoc.applicationType === 'BAS') {
        appDoc.loaRequiredByAdmin = Boolean(loaRequiredByAdmin);
    }

    const effectiveLoaRequired =
        appDoc.applicationType === 'BAS'
            ? appDoc.loaRequiredByAdmin !== null
                ? appDoc.loaRequiredByAdmin
                : appDoc.loaRequiredByApplicant
            : false;

    if (dec === 'APPROVE') {
        // Admin cannot approve BAS if LOA is required and no LOA document is uploaded/verified
        if (appDoc.applicationType === 'BAS' && effectiveLoaRequired && appDoc.loaDocuments.length === 0) {
            appDoc.status = 'PENDING_LOA';
            appDoc.adminRemarks = String(adminRemarks || 'PLE requires an LOA for this brand. Please upload LOA.').trim();
            appDoc.reviewedBy = adminId;
            appDoc.reviewedAt = new Date();
            await appDoc.save();
            return appDoc.toObject();
        }

        if (appDoc.applicationType === 'BAS') {
            const existing = await findDuplicateBrand(appDoc.brandName);
            if (existing) {
                throw new ApiError(409, `Brand "${existing.name}" already exists in the Central Brand Registry.`);
            }
            const slug = await uniqueBrandSlug(appDoc.brandName);
            const sharedUrl = `/brands/${slug}`;
            const brand = await Brand.create({
                name: appDoc.brandName,
                normalisedName: appDoc.normalisedBrandName,
                slug,
                countryOfOrigin: appDoc.countryOfOrigin,
                loaRequired: effectiveLoaRequired,
                sharedUrl,
                status: 'approved',
                isActive: true,
                requestedBy: appDoc.vendorId,
                reviewedBy: adminId,
                reviewedAt: new Date(),
                createdByApplicationId: appDoc._id,
            });
            appDoc.approvedBrandId = brand._id;
            appDoc.approvedSharedUrl = sharedUrl;

            // Mark latest LOA verified if provided, and create vendor's own authorisation record
            const latestLoa = appDoc.loaDocuments[appDoc.loaDocuments.length - 1];
            if (latestLoa) {
                latestLoa.verificationStatus = 'VERIFIED';
                latestLoa.reviewedBy = adminId;
                latestLoa.reviewedAt = new Date();
            }
            await VendorAllotmentRecord.findOneAndUpdate(
                { vendorId: appDoc.vendorId, allotmentType: 'BAS_BRAND', brandId: brand._id },
                {
                    $set: {
                        loaRequired: effectiveLoaRequired,
                        status: 'APPROVED',
                        reviewedBy: adminId,
                        reviewedAt: new Date(),
                        ...(latestLoa
                            ? {
                                  loaDocuments: [
                                      {
                                          documentId: latestLoa.documentId,
                                          fileUrl: latestLoa.fileUrl,
                                          label: latestLoa.label,
                                          verificationStatus: 'VERIFIED',
                                          reviewedBy: adminId,
                                          reviewedAt: new Date(),
                                      },
                                  ],
                              }
                            : {}),
                    },
                },
                { upsert: true }
            );
        } else {
            const slug = await uniqueCategorySlug(appDoc.categoryName);
            const sharedUrl = `/categories/${slug}`;
            let level = 1;
            if (appDoc.parentCategoryId) {
                const parent = await Category.findById(appDoc.parentCategoryId).select('categoryLevel').lean();
                level = Number(parent?.categoryLevel || 1) + 1;
            }
            const category = await Category.create({
                name: appDoc.categoryName,
                normalisedName: appDoc.normalisedCategoryName,
                slug,
                parentId: appDoc.parentCategoryId || null,
                categoryLevel: level,
                gstApplicable: appDoc.gstApplicable,
                sharedUrl,
                status: 'approved',
                isActive: true,
                requestedBy: appDoc.vendorId,
                reviewedBy: adminId,
                reviewedAt: new Date(),
                createdByApplicationId: appDoc._id,
            });
            appDoc.approvedCategoryId = category._id;
            appDoc.approvedSharedUrl = sharedUrl;

            await VendorAllotmentRecord.findOneAndUpdate(
                { vendorId: appDoc.vendorId, allotmentType: 'CAS_CATEGORY', categoryId: category._id },
                { $set: { loaRequired: false, status: 'APPROVED', reviewedBy: adminId, reviewedAt: new Date() } },
                { upsert: true }
            );
        }
        appDoc.status = 'APPROVED';
    } else if (['UNDER_REVIEW', 'ADDITIONAL_INFO_REQUIRED', 'PENDING_LOA', 'REJECTED'].includes(dec) || dec === 'REJECT') {
        appDoc.status = dec === 'REJECT' ? 'REJECTED' : dec;
    } else {
        throw new ApiError(400, 'Invalid review decision.');
    }

    appDoc.adminRemarks = String(adminRemarks || '').trim();
    appDoc.reviewedBy = adminId;
    appDoc.reviewedAt = new Date();
    await appDoc.save();

    await logRegistryAudit({
        entityType: appDoc.applicationType === 'BAS' ? 'BAS_APPLICATION' : 'CAS_APPLICATION',
        entityId: appDoc._id,
        action: `APPLICATION_${appDoc.status}`,
        actorId: adminId,
        actorRole: 'admin',
        previousValue: { status: prevStatus },
        newValue: { status: appDoc.status, approvedSharedUrl: appDoc.approvedSharedUrl },
        remarks: appDoc.adminRemarks,
    });

    if (appDoc.vendorId) {
        const subjectName = appDoc.applicationType === 'BAS' ? appDoc.brandName : appDoc.categoryName;
        await Notification.create({
            recipientId: appDoc.vendorId,
            recipientType: 'vendor',
            title: `${appDoc.applicationType} Application ${appDoc.status}`,
            message: `Your ${appDoc.applicationType} application for "${subjectName}" (${appDoc.applicationNumber}) is now ${appDoc.status}.${appDoc.adminRemarks ? ` Remarks: ${appDoc.adminRemarks}` : ''}`,
            type: 'system',
            data: {
                applicationId: String(appDoc._id),
                applicationType: appDoc.applicationType,
                status: appDoc.status,
            },
        }).catch(() => {});
    }

    return appDoc.toObject();
};

export const getSharedBrandBySlug = async (slug) => {
    const brand = await Brand.findOne({ slug: String(slug || '').trim().toLowerCase(), status: 'approved' })
        .select('_id name normalisedName slug countryOfOrigin loaRequired sharedUrl status isActive createdAt updatedAt')
        .lean();
    if (!brand) throw new ApiError(404, 'Brand not found in PLE Central Brand Registry.');
    // Strictly never expose LOA documents or private vendor info on shared URL
    return { ...brand, sharedUrl: brand.sharedUrl || `/brands/${brand.slug}` };
};

export const getSharedCategoryBySlug = async (slug) => {
    const category = await Category.findOne({ slug: String(slug || '').trim().toLowerCase(), status: 'approved' })
        .populate('parentId', 'name slug sharedUrl')
        .select('_id name normalisedName slug parentId categoryLevel gstApplicable sharedUrl status isActive createdAt updatedAt')
        .lean();
    if (!category) throw new ApiError(404, 'Category not found in PLE Central Category Registry.');
    return { ...category, sharedUrl: category.sharedUrl || `/categories/${category.slug}` };
};

export const getAdminBasCasManagementData = async () => {
    const [applications, brands, categories, auditLogs] = await Promise.all([
        BasCasApplication.find()
            .populate('vendorId', 'storeName businessName email')
            .populate('parentCategoryId', 'name slug')
            .sort({ createdAt: -1 })
            .limit(150)
            .lean(),
        Brand.find().sort({ name: 1 }).lean(),
        Category.find().populate('parentId', 'name slug').sort({ name: 1 }).lean(),
        RegistryAuditLog.find().sort({ createdAt: -1 }).limit(150).lean(),
    ]);
    return { applications, brands, categories, auditLogs };
};

export const updateCentralBrandAdmin = async ({ adminId, brandId, loaRequired, isActive, countryOfOrigin }) => {
    const brand = await Brand.findById(brandId);
    if (!brand) throw new ApiError(404, 'Brand not found.');
    const prev = { loaRequired: brand.loaRequired, isActive: brand.isActive, countryOfOrigin: brand.countryOfOrigin };
    if (loaRequired !== undefined) brand.loaRequired = Boolean(loaRequired);
    if (isActive !== undefined) brand.isActive = Boolean(isActive);
    if (countryOfOrigin !== undefined) brand.countryOfOrigin = String(countryOfOrigin).trim();
    brand.modificationHistory.push({
        field: 'ADMIN_UPDATE',
        previousValue: prev,
        newValue: { loaRequired: brand.loaRequired, isActive: brand.isActive, countryOfOrigin: brand.countryOfOrigin },
        modifiedBy: adminId,
    });
    await brand.save();
    await logRegistryAudit({
        entityType: 'BRAND_REGISTRY',
        entityId: brand._id,
        action: 'BRAND_REGISTRY_UPDATED',
        actorId: adminId,
        actorRole: 'admin',
        previousValue: prev,
        newValue: { loaRequired: brand.loaRequired, isActive: brand.isActive },
    });
    return brand.toObject();
};

export const updateCentralCategoryAdmin = async ({ adminId, categoryId, gstApplicable, isActive }) => {
    const category = await Category.findById(categoryId);
    if (!category) throw new ApiError(404, 'Category not found.');
    const prev = { gstApplicable: category.gstApplicable, isActive: category.isActive };
    if (gstApplicable !== undefined) category.gstApplicable = Boolean(gstApplicable);
    if (isActive !== undefined) category.isActive = Boolean(isActive);
    await category.save();
    await logRegistryAudit({
        entityType: 'CATEGORY_REGISTRY',
        entityId: category._id,
        action: 'CATEGORY_REGISTRY_UPDATED',
        actorId: adminId,
        actorRole: 'admin',
        previousValue: prev,
        newValue: { gstApplicable: category.gstApplicable, isActive: category.isActive },
    });
    return category.toObject();
};

const ensurePreloadedCategory = async ({ name, parentId = null, categoryLevel = 1, adminId = null }) => {
    const cleanName = String(name || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
    const norm = normaliseRegistryName(cleanName);
    const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    let existing = await Category.findOne({
        parentId: parentId || null,
        $or: [{ normalisedName: norm }, { name: new RegExp(`^${escaped}$`, 'i') }],
    });
    if (existing) {
        let changed = false;
        if (!existing.normalisedName) { existing.normalisedName = norm; changed = true; }
        if (!existing.categoryLevel || existing.categoryLevel !== categoryLevel) { existing.categoryLevel = categoryLevel; changed = true; }
        if (!existing.sharedUrl && existing.slug) { existing.sharedUrl = `/categories/${existing.slug}`; changed = true; }
        if (existing.status !== 'approved') { existing.status = 'approved'; changed = true; }
        if (changed) await existing.save();
        return { doc: existing, created: false };
    }
    const slug = await uniqueCategorySlug(cleanName);
    const createdDoc = await Category.create({
        name: cleanName,
        normalisedName: norm,
        slug,
        parentId: parentId || null,
        categoryLevel,
        gstApplicable: true,
        sharedUrl: `/categories/${slug}`,
        status: 'approved',
        isActive: true,
        reviewedBy: adminId || undefined,
        reviewedAt: new Date(),
    });
    return { doc: createdDoc, created: true };
};

/**
 * Idempotent Preload of PLE CAS Category Hierarchy & LOA-Required Brand Registry
 */
export const seedPreloadedBasCasMasters = async ({ adminId = null } = {}) => {
    let categoriesCreated = 0;
    let categoriesExisting = 0;
    let brandsCreated = 0;
    let brandsExisting = 0;

    for (const l1 of PRELOADED_CAS_TREE) {
        const resL1 = await ensurePreloadedCategory({ name: l1.name, parentId: null, categoryLevel: 1, adminId });
        if (resL1.created) categoriesCreated++; else categoriesExisting++;

        for (const l2 of l1.children || []) {
            const resL2 = await ensurePreloadedCategory({
                name: l2.name,
                parentId: resL1.doc._id,
                categoryLevel: 2,
                adminId,
            });
            if (resL2.created) categoriesCreated++; else categoriesExisting++;

            for (const l3Name of l2.children || []) {
                const resL3 = await ensurePreloadedCategory({
                    name: l3Name,
                    parentId: resL2.doc._id,
                    categoryLevel: 3,
                    adminId,
                });
                if (resL3.created) categoriesCreated++; else categoriesExisting++;
            }
        }
    }

    for (const b of PRELOADED_LOA_BRANDS) {
        const cleanName = String(b.name || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
        const norm = normaliseRegistryName(cleanName);
        const escaped = norm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const existing = await Brand.findOne({
            $or: [{ normalisedName: norm }, { name: new RegExp(`^${escaped}$`, 'i') }],
        });
        if (existing) {
            let changed = false;
            if (!existing.normalisedName) { existing.normalisedName = norm; changed = true; }
            if (!existing.loaRequired) { existing.loaRequired = true; changed = true; }
            if (!existing.sharedUrl && existing.slug) { existing.sharedUrl = `/brands/${existing.slug}`; changed = true; }
            if (!existing.countryOfOrigin && b.countryOfOrigin) { existing.countryOfOrigin = b.countryOfOrigin; changed = true; }
            if (existing.status !== 'approved') { existing.status = 'approved'; changed = true; }
            if (changed) await existing.save();
            brandsExisting++;
        } else {
            const slug = await uniqueBrandSlug(cleanName);
            await Brand.create({
                name: cleanName,
                normalisedName: norm,
                slug,
                countryOfOrigin: b.countryOfOrigin || 'India',
                loaRequired: true,
                sharedUrl: `/brands/${slug}`,
                status: 'approved',
                isActive: true,
                reviewedBy: adminId || undefined,
                reviewedAt: new Date(),
            });
            brandsCreated++;
        }
    }

    if (adminId) {
        await logRegistryAudit({
            entityType: 'CATEGORY_REGISTRY',
            entityId: adminId,
            action: 'PRELOADED_MASTERS_SEEDED',
            actorId: adminId,
            actorRole: 'admin',
            newValue: { categoriesCreated, categoriesExisting, brandsCreated, brandsExisting },
            remarks: 'Preloaded PLE CAS Category Hierarchy and LOA-Required Brand Registry',
        });
    }

    return { categoriesCreated, categoriesExisting, brandsCreated, brandsExisting };
};
