import crypto from 'crypto';
import Brand from '../models/Brand.model.js';
import Category from '../models/Category.model.js';
import Product from '../models/Product.model.js';
import CatalogueProduct from '../models/CatalogueProduct.model.js';
import ChildSku from '../models/ChildSku.model.js';
import SellerOffer from '../models/SellerOffer.model.js';
import VendorAllotmentRecord from '../models/VendorAllotmentRecord.model.js';
import ListingRevisionLog from '../models/ListingRevisionLog.model.js';
import ApiError from '../utils/ApiError.js';

const genCode = (prefix) => `${prefix}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

const recordRevision = async ({
    entityType,
    entityId,
    vendorId = null,
    previousValue = null,
    newValue = null,
    modifiedBy,
    modifiedByRole = 'vendor',
    reason = '',
    approvalStatus = 'NOT_REQUIRED',
    reviewedBy = null,
}) => {
    const count = await ListingRevisionLog.countDocuments({ entityType, entityId });
    return ListingRevisionLog.create({
        revisionNumber: count + 1,
        entityType,
        entityId,
        vendorId,
        previousValue,
        newValue,
        modifiedBy,
        modifiedByRole,
        reason,
        approvalStatus,
        reviewedBy,
        reviewedAt: reviewedBy ? new Date() : null,
    });
};

/**
 * Step 1: Search Central Catalogue (never allow blind duplicate catalogue creation)
 */
export const searchCatalogueProducts = async ({ q = '', brandId = '', categoryId = '' } = {}) => {
    const filter = { approvalStatus: { $ne: 'REJECTED' } };
    if (brandId) filter.brandId = brandId;
    if (categoryId) filter.categoryId = categoryId;
    const term = String(q || '').trim();
    if (term) {
        const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        filter.$or = [
            { name: re },
            { manufacturer: re },
            { modelNumber: re },
            { mpn: re },
            { gtin: re },
            { catalogueCode: re },
        ];
    }
    const items = await CatalogueProduct.find(filter)
        .populate('brandId', 'name slug')
        .populate('categoryId', 'name slug specFields gstRate')
        .sort({ updatedAt: -1 })
        .limit(50)
        .lean();

    const catalogueIds = items.map((i) => i._id);
    const skus = await ChildSku.find({ catalogueProductId: { $in: catalogueIds }, status: 'ACTIVE' }).lean();
    const skusByCat = new Map();
    for (const s of skus) {
        const key = String(s.catalogueProductId);
        if (!skusByCat.has(key)) skusByCat.set(key, []);
        skusByCat.get(key).push(s);
    }

    return items.map((c) => ({ ...c, childSkus: skusByCat.get(String(c._id)) || [] }));
};

/**
 * Step 2: BAS (Brand Allotment) & CAS (Category Allotment) + LOA Document Directory
 */
export const requestAllotment = async ({
    vendorId,
    allotmentType,
    brandId = null,
    categoryId = null,
    requestedBrandName = '',
    loaRequired = true,
    loaDocument = null,
}) => {
    if (!['BAS_BRAND', 'CAS_CATEGORY'].includes(allotmentType)) {
        throw new ApiError(400, 'allotmentType must be BAS_BRAND or CAS_CATEGORY.');
    }

    let resolvedBrandId = brandId || null;
    if (allotmentType === 'BAS_BRAND' && !resolvedBrandId && requestedBrandName) {
        const slug = String(requestedBrandName).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        let brand = await Brand.findOne({ slug });
        if (!brand) {
            brand = await Brand.create({
                name: String(requestedBrandName).trim(),
                slug: `${slug}-${crypto.randomBytes(2).toString('hex')}`,
                status: 'pending',
                requestedBy: vendorId,
                isActive: false,
            });
        }
        resolvedBrandId = brand._id;
    }

    const docs = [];
    if (loaRequired && loaDocument?.fileUrl) {
        docs.push({
            documentId: genCode('LOA'),
            docType: loaDocument.docType || 'BRAND_AUTHORISATION',
            label: loaDocument.label || 'Brand Authorisation Letter',
            fileUrl: loaDocument.fileUrl,
            expiryDate: loaDocument.expiryDate ? new Date(loaDocument.expiryDate) : null,
            verificationStatus: 'PENDING_VERIFICATION',
        });
    }

    const record = await VendorAllotmentRecord.create({
        allotmentType,
        vendorId,
        brandId: resolvedBrandId,
        categoryId: categoryId || null,
        requestedBrandName: String(requestedBrandName || '').trim(),
        loaRequired: Boolean(loaRequired),
        loaDocuments: docs,
        status: 'PENDING',
    });

    await recordRevision({
        entityType: 'ALLOTMENT',
        entityId: record._id,
        vendorId,
        newValue: { allotmentType, brandId: resolvedBrandId, categoryId, loaRequired },
        modifiedBy: vendorId,
        modifiedByRole: 'vendor',
        reason: 'Vendor requested brand/category allotment',
        approvalStatus: 'PENDING',
    });

    return record.toObject();
};

export const listVendorAllotmentsAndLoas = async (vendorId) => {
    return VendorAllotmentRecord.find({ vendorId })
        .populate('brandId', 'name slug status isActive')
        .populate('categoryId', 'name slug status isActive specFields')
        .sort({ createdAt: -1 })
        .lean();
};

export const reviewAllotmentAdmin = async ({
    adminId,
    allotmentId,
    status,
    loaRequired,
    adminDecisionNotes = '',
}) => {
    const record = await VendorAllotmentRecord.findById(allotmentId);
    if (!record) throw new ApiError(404, 'Allotment record not found.');
    if (!['APPROVED', 'REJECTED', 'ADDITIONAL_INFO_REQUIRED'].includes(status)) {
        throw new ApiError(400, 'Invalid allotment status.');
    }

    const prev = { status: record.status, loaRequired: record.loaRequired };
    if (loaRequired !== undefined) record.loaRequired = Boolean(loaRequired);
    record.status = status;
    record.adminDecisionNotes = String(adminDecisionNotes || '').trim();
    record.reviewedBy = adminId;
    record.reviewedAt = new Date();
    await record.save();

    // Per client audio: when a brand allotment is approved, open the brand in central Brand list
    if (status === 'APPROVED' && record.allotmentType === 'BAS_BRAND' && record.brandId) {
        await Brand.updateOne(
            { _id: record.brandId },
            { $set: { status: 'approved', isActive: true, reviewedBy: adminId, reviewedAt: new Date() } }
        );
    }

    await recordRevision({
        entityType: 'ALLOTMENT',
        entityId: record._id,
        vendorId: record.vendorId,
        previousValue: prev,
        newValue: { status: record.status, loaRequired: record.loaRequired },
        modifiedBy: adminId,
        modifiedByRole: 'admin',
        reason: record.adminDecisionNotes,
        approvalStatus: status === 'APPROVED' ? 'APPROVED' : status === 'REJECTED' ? 'REJECTED' : 'CHANGES_REQUESTED',
        reviewedBy: adminId,
    });

    return record.toObject();
};

export const verifyLoaDocumentAdmin = async ({
    adminId,
    allotmentId,
    loaDocId,
    verificationStatus,
    remarks = '',
}) => {
    const record = await VendorAllotmentRecord.findById(allotmentId);
    if (!record) throw new ApiError(404, 'Allotment record not found.');
    const doc = record.loaDocuments.id(loaDocId);
    if (!doc) throw new ApiError(404, 'LOA document not found.');

    const prevStatus = doc.verificationStatus;
    doc.verificationStatus = verificationStatus;
    doc.remarks = String(remarks || '').trim();
    doc.reviewedBy = adminId;
    doc.reviewedAt = new Date();

    if (verificationStatus === 'VERIFIED' && record.status !== 'APPROVED') {
        record.status = 'APPROVED';
        record.reviewedBy = adminId;
        record.reviewedAt = new Date();
        if (record.allotmentType === 'BAS_BRAND' && record.brandId) {
            await Brand.updateOne({ _id: record.brandId }, { $set: { status: 'approved', isActive: true } });
        }
    }
    if (['REJECTED', 'EXPIRED'].includes(verificationStatus)) {
        record.status = verificationStatus;
    }
    await record.save();

    await recordRevision({
        entityType: 'DOCUMENT',
        entityId: record._id,
        vendorId: record.vendorId,
        previousValue: { documentId: doc.documentId, verificationStatus: prevStatus },
        newValue: { documentId: doc.documentId, verificationStatus },
        modifiedBy: adminId,
        modifiedByRole: 'admin',
        reason: doc.remarks,
        approvalStatus: verificationStatus === 'VERIFIED' ? 'APPROVED' : 'REJECTED',
        reviewedBy: adminId,
    });

    return record.toObject();
};

export const checkVendorBasCasAuthorised = async ({ vendorId, brandId, categoryId }) => {
    const [bas, cas] = await Promise.all([
        VendorAllotmentRecord.findOne({ vendorId, allotmentType: 'BAS_BRAND', brandId }).lean(),
        VendorAllotmentRecord.findOne({ vendorId, allotmentType: 'CAS_CATEGORY', categoryId }).lean(),
    ]);

    const basOk = Boolean(
        bas &&
            bas.status === 'APPROVED' &&
            (!bas.loaRequired ||
                (bas.loaDocuments || []).some(
                    (d) =>
                        d.verificationStatus === 'VERIFIED' &&
                        (!d.expiryDate || new Date(d.expiryDate).getTime() > Date.now())
                ))
    );
    const casOk = Boolean(cas && cas.status === 'APPROVED');

    return { basOk, casOk, basRecord: bas, casRecord: cas };
};

/**
 * Step 3 & 4: Catalogue Product + Child SKU Creation (with duplicate flagging)
 */
export const createOrUpdateCatalogueProduct = async ({ vendorId = null, actorId, actorRole = 'vendor', payload }) => {
    if (payload.catalogueProductId) {
        const existing = await CatalogueProduct.findById(payload.catalogueProductId);
        if (!existing) throw new ApiError(404, 'Catalogue product not found.');
        return existing.toObject();
    }

    // Check suspected duplicate by GTIN or (MPN + ModelNumber + BrandId)
    let suspectedDuplicateOf = null;
    if (payload.gtin) {
        const dup = await CatalogueProduct.findOne({ gtin: String(payload.gtin).trim() }).select('_id').lean();
        if (dup) suspectedDuplicateOf = dup._id;
    } else if (payload.mpn && payload.modelNumber && payload.brandId) {
        const dup = await CatalogueProduct.findOne({
            brandId: payload.brandId,
            mpn: String(payload.mpn).trim(),
            modelNumber: String(payload.modelNumber).trim(),
        })
            .select('_id')
            .lean();
        if (dup) suspectedDuplicateOf = dup._id;
    }

    const cat = await CatalogueProduct.create({
        catalogueCode: genCode('CAT'),
        name: String(payload.name || '').trim(),
        brandId: payload.brandId,
        categoryId: payload.categoryId,
        manufacturer: String(payload.manufacturer || '').trim(),
        modelNumber: String(payload.modelNumber || '').trim(),
        mpn: String(payload.mpn || '').trim(),
        gtin: String(payload.gtin || '').trim(),
        description: String(payload.description || ''),
        shortDescription: String(payload.shortDescription || ''),
        keyFeatures: Array.isArray(payload.keyFeatures) ? payload.keyFeatures : [],
        countryOfOrigin: payload.countryOfOrigin || 'India',
        packageContents: payload.packageContents || '',
        numberOfItems: Number(payload.numberOfItems || 1),
        itemPackageQuantity: Number(payload.itemPackageQuantity || 1),
        condition: payload.condition || 'new',
        specs: Array.isArray(payload.specs) ? payload.specs : [],
        images: Array.isArray(payload.images) ? payload.images : [],
        videos: Array.isArray(payload.videos) ? payload.videos : [],
        productDocuments: Array.isArray(payload.productDocuments) ? payload.productDocuments : [],
        approvalStatus: actorRole === 'admin' ? 'APPROVED' : 'PENDING_VERIFICATION',
        suspectedDuplicateOf,
        createdByVendorId: vendorId,
        approvedByAdminId: actorRole === 'admin' ? actorId : null,
        approvedAt: actorRole === 'admin' ? new Date() : null,
    });

    await recordRevision({
        entityType: 'CATALOGUE',
        entityId: cat._id,
        vendorId,
        newValue: { catalogueCode: cat.catalogueCode, name: cat.name, suspectedDuplicateOf },
        modifiedBy: actorId,
        modifiedByRole: actorRole,
        reason: 'Catalogue product created',
        approvalStatus: actorRole === 'admin' ? 'APPROVED' : 'PENDING',
    });

    return cat.toObject();
};

export const createChildSku = async ({ vendorId = null, actorId, actorRole = 'vendor', catalogueProductId, payload }) => {
    const parent = await CatalogueProduct.findById(catalogueProductId).lean();
    if (!parent) throw new ApiError(404, 'Parent catalogue product not found.');

    const sku = await ChildSku.create({
        skuCode: payload.skuCode || genCode('SKU'),
        catalogueProductId: parent._id,
        title: String(payload.title || parent.name).trim(),
        variantAttributes: Array.isArray(payload.variantAttributes) ? payload.variantAttributes : [],
        gtin: String(payload.gtin || '').trim(),
        images: Array.isArray(payload.images) ? payload.images : parent.images || [],
        packageConfig: String(payload.packageConfig || '').trim(),
        specs: Array.isArray(payload.specs) ? payload.specs : [],
        status: 'ACTIVE',
        createdByVendorId: vendorId,
    });

    await recordRevision({
        entityType: 'CHILD_SKU',
        entityId: sku._id,
        vendorId,
        newValue: { skuCode: sku.skuCode, variantAttributes: sku.variantAttributes },
        modifiedBy: actorId,
        modifiedByRole: actorRole,
        reason: 'Child SKU created',
    });

    return sku.toObject();
};

/**
 * Steps 1–9: Save / Resume Seller Offer Draft (Synchronized across Web & Mobile App)
 */
export const saveSellerOfferDraft = async ({ vendorId, offerId = null, payload }) => {
    let offer = offerId ? await SellerOffer.findOne({ _id: offerId, vendorId }) : null;
    const prevSnapshot = offer ? offer.toObject() : null;

    if (!offer) {
        offer = new SellerOffer({
            submissionRef: genCode('LST'),
            vendorId,
            status: 'DRAFT',
        });
    }

    const fields = [
        'catalogueProductId',
        'childSkuId',
        'currentStep',
        'sellingChannel',
        'productType',
        'condition',
        'fulfilmentMethod',
        'searchKeywords',
        'b2cOffer',
        'b2bOffer',
        'inventory',
        'shipping',
        'warrantyAndCompliance',
    ];
    for (const f of fields) {
        if (payload[f] !== undefined) offer[f] = payload[f];
    }

    if (offer.inventory) {
        const phys = Number(offer.inventory.physicalStock || 0);
        const resv = Number(offer.inventory.reservedStock || 0);
        const dmg = Number(offer.inventory.damagedStock || 0);
        offer.inventory.availableStock = Math.max(0, phys - resv - dmg);
    }

    await offer.save();

    await recordRevision({
        entityType: 'SELLER_OFFER',
        entityId: offer._id,
        vendorId,
        previousValue: prevSnapshot ? { currentStep: prevSnapshot.currentStep, status: prevSnapshot.status } : null,
        newValue: { currentStep: offer.currentStep, status: offer.status },
        modifiedBy: vendorId,
        modifiedByRole: 'vendor',
        reason: 'Saved listing draft',
    });

    return offer.toObject();
};

/**
 * Step 9: Validate & Submit Seller Offer for Admin Review
 */
export const submitSellerOfferForReview = async ({ vendorId, offerId, skipAuthCheckForTest = false }) => {
    const offer = await SellerOffer.findOne({ _id: offerId, vendorId });
    if (!offer) throw new ApiError(404, 'Listing draft not found.');
    if (!offer.catalogueProductId || !offer.childSkuId) {
        throw new ApiError(400, 'Catalogue Product and Child SKU must be selected/created before submission.');
    }

    const cat = await CatalogueProduct.findById(offer.catalogueProductId).lean();
    if (!cat) throw new ApiError(404, 'Catalogue product not found.');

    if (!skipAuthCheckForTest) {
        const auth = await checkVendorBasCasAuthorised({
            vendorId,
            brandId: cat.brandId,
            categoryId: cat.categoryId,
        });
        if (!auth.basOk) {
            throw new ApiError(403, 'Brand Allotment (BAS) and verified LOA are required before submitting this listing.');
        }
        if (!auth.casOk) {
            throw new ApiError(403, 'Category Allotment (CAS) authorization is required before submitting this listing.');
        }
    }

    if (['B2C', 'BOTH'].includes(offer.sellingChannel) && !(Number(offer.b2cOffer?.sellingPrice || 0) > 0)) {
        throw new ApiError(400, 'B2C selling price must be greater than 0.');
    }
    if (['B2B', 'BOTH'].includes(offer.sellingChannel)) {
        const moq = Number(offer.b2bOffer?.moq || 0);
        if (moq < 1) throw new ApiError(400, 'B2B MOQ must be at least 1.');
    }

    offer.status = 'UNDER_REVIEW';
    offer.submittedAt = new Date();
    offer.currentStep = 9;
    await offer.save();

    await recordRevision({
        entityType: 'SELLER_OFFER',
        entityId: offer._id,
        vendorId,
        newValue: { status: 'UNDER_REVIEW', submissionRef: offer.submissionRef },
        modifiedBy: vendorId,
        modifiedByRole: 'vendor',
        reason: 'Submitted listing for PLE Admin approval',
        approvalStatus: 'PENDING',
    });

    return offer.toObject();
};

/**
 * Sync an Approved & Published SellerOffer into the live Storefront `Product` collection
 * so Cart, Checkout, Orders, RFQ, CNS, and QARPS continue working seamlessly.
 */
const syncOfferToStoreProduct = async (offer, cat, sku) => {
    const isB2B = ['B2B', 'BOTH'].includes(offer.sellingChannel);
    const price = Number(
        offer.sellingChannel === 'B2B'
            ? offer.b2bOffer?.basePrice || offer.b2cOffer?.sellingPrice || 0
            : offer.b2cOffer?.sellingPrice || offer.b2bOffer?.basePrice || 0
    );
    const stockQty = Number(offer.inventory?.availableStock ?? offer.inventory?.physicalStock ?? 0);
    const slugBase = `${cat.name}-${sku.skuCode}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');

    const productPayload = {
        name: sku.title || cat.name,
        description: cat.description || cat.shortDescription || cat.name,
        price,
        originalPrice: Number(offer.b2cOffer?.mrp || price),
        images: sku.images?.length ? sku.images : cat.images || [],
        image: sku.images?.[0] || cat.images?.[0] || '',
        categoryId: cat.categoryId,
        brandId: cat.brandId,
        vendorId: offer.vendorId,
        stockQuantity: stockQty,
        stock: stockQty > 10 ? 'in_stock' : stockQty > 0 ? 'low_stock' : 'out_of_stock',
        minimumOrderQuantity: isB2B ? Number(offer.b2bOffer?.moq || 1) : 1,
        salesChannel: offer.sellingChannel,
        b2bEnabled: isB2B,
        hsnCode: offer.b2cOffer?.hsnCode || '',
        gstRate: Number(offer.b2cOffer?.gstRate ?? 18),
        isActive: offer.status === 'PUBLISHED',
        isVisible: offer.status === 'PUBLISHED',
    };

    if (offer.linkedProductId) {
        await Product.updateOne({ _id: offer.linkedProductId }, { $set: productPayload });
        return offer.linkedProductId;
    }

    const created = await Product.create({
        ...productPayload,
        slug: `${slugBase}-${crypto.randomBytes(3).toString('hex')}`,
    });
    return created._id;
};

/**
 * Admin Listing Approval Workflow: Approve, Publish, Request Changes, Reject, Inactivate
 */
export const reviewListingAdmin = async ({
    adminId,
    offerId,
    decision, // APPROVE | PUBLISH | REQUEST_CHANGES | REJECT | INACTIVE
    adminRemarks = '',
    changeRequestFields = [],
}) => {
    const offer = await SellerOffer.findById(offerId);
    if (!offer) throw new ApiError(404, 'Seller offer listing not found.');

    const prevStatus = offer.status;
    const dec = String(decision || '').toUpperCase();
    const statusMap = {
        APPROVE: 'APPROVED',
        PUBLISH: 'PUBLISHED',
        REQUEST_CHANGES: 'CHANGES_REQUESTED',
        REJECT: 'REJECTED',
        INACTIVE: 'INACTIVE',
    };
    const nextStatus = statusMap[dec];
    if (!nextStatus) throw new ApiError(400, 'Invalid listing review decision.');

    if (dec === 'PUBLISH' && !['APPROVED', 'UNDER_REVIEW', 'PUBLISHED'].includes(prevStatus)) {
        throw new ApiError(400, 'Only approved or reviewed listings can be published.');
    }

    offer.status = nextStatus;
    offer.reviewedBy = adminId;
    offer.reviewedAt = new Date();
    offer.adminRemarks = String(adminRemarks || '').trim();
    if (Array.isArray(changeRequestFields)) offer.changeRequestFields = changeRequestFields;

    if (['APPROVE', 'PUBLISH'].includes(dec)) {
        await CatalogueProduct.updateOne(
            { _id: offer.catalogueProductId },
            { $set: { approvalStatus: 'APPROVED', approvedByAdminId: adminId, approvedAt: new Date() } }
        );
    }
    if (dec === 'PUBLISH') {
        offer.publishedAt = new Date();
        const [cat, sku] = await Promise.all([
            CatalogueProduct.findById(offer.catalogueProductId).lean(),
            ChildSku.findById(offer.childSkuId).lean(),
        ]);
        if (cat && sku) {
            offer.linkedProductId = await syncOfferToStoreProduct(offer, cat, sku);
        }
    } else if (dec === 'INACTIVE' && offer.linkedProductId) {
        await Product.updateOne({ _id: offer.linkedProductId }, { $set: { isActive: false, isVisible: false } });
    }

    await offer.save();

    await recordRevision({
        entityType: 'SELLER_OFFER',
        entityId: offer._id,
        vendorId: offer.vendorId,
        previousValue: { status: prevStatus },
        newValue: { status: nextStatus, linkedProductId: offer.linkedProductId },
        modifiedBy: adminId,
        modifiedByRole: 'admin',
        reason: offer.adminRemarks,
        approvalStatus: ['APPROVE', 'PUBLISH'].includes(dec) ? 'APPROVED' : dec === 'REJECT' ? 'REJECTED' : 'CHANGES_REQUESTED',
        reviewedBy: adminId,
    });

    return offer.toObject();
};

export const getVendorListings = async (vendorId) => {
    return SellerOffer.find({ vendorId })
        .populate('catalogueProductId', 'catalogueCode name brandId categoryId modelNumber mpn gtin approvalStatus')
        .populate('childSkuId', 'skuCode title variantAttributes images')
        .sort({ updatedAt: -1 })
        .lean();
};

export const getAdminListingDashboard = async ({ status = '' } = {}) => {
    const filter = status ? { status } : {};
    const [offers, countsAgg, catalogues, allotments, revisions] = await Promise.all([
        SellerOffer.find(filter)
            .populate('vendorId', 'storeName businessName email')
            .populate('catalogueProductId', 'catalogueCode name brandId categoryId suspectedDuplicateOf approvalStatus')
            .populate('childSkuId', 'skuCode title variantAttributes')
            .sort({ updatedAt: -1 })
            .limit(100)
            .lean(),
        SellerOffer.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
        CatalogueProduct.find().populate('brandId', 'name').populate('categoryId', 'name').sort({ createdAt: -1 }).limit(100).lean(),
        VendorAllotmentRecord.find()
            .populate('vendorId', 'storeName businessName')
            .populate('brandId', 'name status')
            .populate('categoryId', 'name status')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean(),
        ListingRevisionLog.find().sort({ createdAt: -1 }).limit(100).lean(),
    ]);

    const summary = {
        total: 0,
        DRAFT: 0,
        UNDER_REVIEW: 0,
        CHANGES_REQUESTED: 0,
        APPROVED: 0,
        PUBLISHED: 0,
        REJECTED: 0,
        INACTIVE: 0,
    };
    for (const c of countsAgg) {
        summary[c._id] = c.count;
        summary.total += c.count;
    }

    return { summary, offers, catalogues, allotments, revisions };
};

/**
 * Migration helper: maps existing `Product` docs into CatalogueProduct -> ChildSku -> SellerOffer
 */
export const migrateExistingProductsToCatalogue = async () => {
    const products = await Product.find({ isDeleted: { $ne: true } }).limit(500).lean();
    let migrated = 0;
    for (const p of products) {
        const existingOffer = await SellerOffer.findOne({ linkedProductId: p._id }).lean();
        if (existingOffer) continue;
        if (!p.brandId || !p.categoryId || !p.vendorId) continue;

        const cat = await CatalogueProduct.create({
            catalogueCode: genCode('CAT'),
            name: p.name,
            brandId: p.brandId,
            categoryId: p.categoryId,
            description: p.description || '',
            images: p.images || (p.image ? [p.image] : []),
            approvalStatus: 'APPROVED',
            createdByVendorId: p.vendorId,
        });
        const sku = await ChildSku.create({
            skuCode: genCode('SKU'),
            catalogueProductId: cat._id,
            title: p.name,
            images: cat.images,
            status: 'ACTIVE',
            createdByVendorId: p.vendorId,
        });
        await SellerOffer.create({
            submissionRef: genCode('LST'),
            vendorId: p.vendorId,
            catalogueProductId: cat._id,
            childSkuId: sku._id,
            linkedProductId: p._id,
            currentStep: 9,
            sellingChannel: p.salesChannel || 'B2C',
            b2cOffer: {
                enabled: p.salesChannel !== 'B2B',
                mrp: p.originalPrice || p.price,
                sellingPrice: p.price,
                gstRate: p.gstRate ?? 18,
                hsnCode: p.hsnCode || '',
                taxIncluded: Boolean(p.taxIncluded),
            },
            b2bOffer: {
                enabled: Boolean(p.b2bEnabled || p.salesChannel !== 'B2C'),
                basePrice: p.price,
                moq: p.minimumOrderQuantity || 1,
            },
            inventory: {
                physicalStock: p.stockQuantity || 0,
                availableStock: p.stockQuantity || 0,
                sharedChannelInventory: true,
            },
            status: p.isActive ? 'PUBLISHED' : 'INACTIVE',
            publishedAt: p.createdAt || new Date(),
        });
        migrated++;
    }
    return { scanned: products.length, migrated };
};
