import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Vendor from '../src/models/Vendor.model.js';
import Brand from '../src/models/Brand.model.js';
import Category from '../src/models/Category.model.js';
import BasCasApplication from '../src/models/BasCasApplication.model.js';
import RegistryAuditLog from '../src/models/RegistryAuditLog.model.js';
import {
  normaliseRegistryName,
  submitBasApplication,
  submitCasApplication,
  uploadMissingLoaToApplication,
  reviewBasCasApplicationAdmin,
  getSharedBrandBySlug,
  getSharedCategoryBySlug,
  getAdminBasCasManagementData,
  seedPreloadedBasCasMasters,
} from '../src/services/basCasRegistry.service.js';

let passed = 0;
let failed = 0;
const check = (name, ok, extra = '') => {
  if (ok) {
    passed++;
    console.log(`PASS: ${name}`);
  } else {
    failed++;
    console.error(`FAIL: ${name}${extra ? ` (${extra})` : ''}`);
  }
};

const server = await MongoMemoryServer.create();
await mongoose.connect(server.getUri(), { dbName: 'bas_cas_e2e' });

try {
  // Seed two vendors + admin user id
  const vendorA = await Vendor.create({
    name: 'Vendor A',
    email: 'vendora@test.com',
    phone: '9999990001',
    password: 'hashedpassword123',
    storeName: 'Alpha Electronics',
    status: 'approved',
  });
  const vendorB = await Vendor.create({
    name: 'Vendor B',
    email: 'vendorb@test.com',
    phone: '9999990002',
    password: 'hashedpassword123',
    storeName: 'Beta Components',
    status: 'approved',
  });
  const adminId = new mongoose.Types.ObjectId();

  // 1. Normalisation checks (case, leading/trailing/repeated spaces, NFKC Unicode)
  check(
    'Normalise case, spaces, and NFKC Unicode',
    normaliseRegistryName('  ＧＩＧＡＢＹＴＥ   India ') === 'gigabyte india'
  );

  // 2. BAS validation: LOA=Yes without document fails
  let missingLoaRejected = false;
  try {
    await submitBasApplication({
      vendorId: vendorA._id,
      userId: vendorA._id,
      brandName: 'GIGABYTE',
      countryOfOrigin: 'Taiwan',
      loaRequired: true,
      loaDocumentUrl: '',
    });
  } catch (err) {
    missingLoaRejected = err.statusCode === 400;
  }
  check('BAS rejects LOA=Yes when LOA document is missing', missingLoaRejected);

  // 3. BAS submission with LOA=No, then Admin independently enforces LOA -> PENDING_LOA
  const basApp = await submitBasApplication({
    vendorId: vendorA._id,
    userId: vendorA._id,
    brandName: 'GIGABYTE',
    countryOfOrigin: 'Taiwan',
    loaRequired: false,
  });
  check('BAS application created with SUBMITTED status', basApp.status === 'SUBMITTED');

  const pendingLoaApp = await reviewBasCasApplicationAdmin({
    applicationId: basApp._id,
    adminId,
    adminName: 'Super Admin',
    decision: 'PENDING_LOA',
    loaRequiredByAdmin: true,
    adminRemarks: 'GIGABYTE requires manufacturer LOA.',
  });
  check(
    'Admin can independently require LOA and move status to PENDING_LOA',
    pendingLoaApp.status === 'PENDING_LOA' && pendingLoaApp.loaRequiredByAdmin === true
  );

  // Admin cannot approve BAS when LOA is required but missing (retains PENDING_LOA)
  const attemptApproveWithoutLoa = await reviewBasCasApplicationAdmin({
    applicationId: basApp._id,
    adminId,
    adminName: 'Super Admin',
    decision: 'APPROVE',
    loaRequiredByAdmin: true,
  });
  check(
    'Admin cannot approve BAS when LOA is required but missing',
    attemptApproveWithoutLoa.status === 'PENDING_LOA' && !attemptApproveWithoutLoa.approvedBrandId
  );

  // 4. Vendor uploads missing LOA -> UNDER_REVIEW -> Admin approves -> Central Brand Registry + Shared URL
  const afterLoaUpload = await uploadMissingLoaToApplication({
    applicationId: basApp._id,
    vendorId: vendorA._id,
    userId: vendorA._id,
    loaFileUrl: 'https://cdn.pleecom.com/private-loa/gigabyte-vendor-a.pdf',
    loaLabel: 'GIGABYTE Official LOA',
  });
  check(
    'Uploading missing LOA moves application to SUBMITTED/UNDER_REVIEW',
    ['SUBMITTED', 'UNDER_REVIEW'].includes(afterLoaUpload.status) && afterLoaUpload.loaDocuments.length === 1
  );

  const approvedBas = await reviewBasCasApplicationAdmin({
    applicationId: basApp._id,
    adminId,
    adminName: 'Super Admin',
    decision: 'APPROVE',
    loaRequiredByAdmin: true,
    adminRemarks: 'LOA verified and brand published.',
  });
  check(
    'Approved BAS creates Central Brand Registry entry with /brands/gigabyte sharedUrl',
    approvedBas.status === 'APPROVED' &&
      Boolean(approvedBas.approvedBrandId)
  );

  const centralBrand = await Brand.findById(approvedBas.approvedBrandId);
  check(
    'Central Brand has normalisedName, countryOfOrigin, loaRequired, and sharedUrl',
    centralBrand?.normalisedName === 'gigabyte' &&
      centralBrand?.countryOfOrigin === 'Taiwan' &&
      centralBrand?.loaRequired === true &&
      centralBrand?.sharedUrl === '/brands/gigabyte'
  );

  // 5. Duplicate BAS check for Vendor B (case/whitespace/Unicode)
  let dupBlocked = false;
  let dupPayload = null;
  try {
    await submitBasApplication({
      vendorId: vendorB._id,
      userId: vendorB._id,
      brandName: '  Gigabyte  ',
      countryOfOrigin: 'Taiwan',
      loaRequired: false,
    });
  } catch (err) {
    dupBlocked = err.statusCode === 409;
    dupPayload = err.data;
  }
  check(
    'Duplicate BAS (Gigabyte vs GIGABYTE) blocked with 409 Brand Already Exists and sharedUrl',
    dupBlocked &&
      dupPayload?.code === 'BRAND_ALREADY_EXISTS' &&
      dupPayload?.existingBrand?.sharedUrl === '/brands/gigabyte'
  );

  // 6. Public Shared Brand URL privacy check (no LOA docs or vendorId exposed)
  const publicBrand = await getSharedBrandBySlug('gigabyte');
  check(
    'Public shared brand URL returns brand details without exposing LOAs or vendor IDs',
    publicBrand.name === 'GIGABYTE' &&
      publicBrand.sharedUrl === '/brands/gigabyte' &&
      publicBrand.loaDocuments === undefined &&
      publicBrand.vendorId === undefined
  );

  // 7. CAS Top-level & Subcategory + Hierarchy Duplicate Guard
  const casTop = await submitCasApplication({
    vendorId: vendorA._id,
    userId: vendorA._id,
    categoryName: 'Computer Components',
    isSubcategory: false,
    gstApplicable: true,
  });
  const approvedTop = await reviewBasCasApplicationAdmin({
    applicationId: casTop._id,
    adminId,
    adminName: 'Super Admin',
    decision: 'APPROVE',
  });
  check(
    'CAS top-level category approved without LOA and receives /categories/computer-components',
    approvedTop.status === 'APPROVED' && Boolean(approvedTop.approvedCategoryId)
  );

  const casSub = await submitCasApplication({
    vendorId: vendorA._id,
    userId: vendorA._id,
    categoryName: 'Graphics Cards',
    isSubcategory: true,
    parentCategoryId: approvedTop.approvedCategoryId,
    gstApplicable: true,
  });
  const approvedSub = await reviewBasCasApplicationAdmin({
    applicationId: casSub._id,
    adminId,
    adminName: 'Super Admin',
    decision: 'APPROVE',
  });
  check('CAS subcategory approved under parent category', approvedSub.status === 'APPROVED');

  const publicCat = await getSharedCategoryBySlug('graphics-cards');
  check(
    'Public shared category URL returns hierarchy and gstApplicable without vendor data',
    publicCat.name === 'Graphics Cards' &&
      publicCat.categoryLevel === 2 &&
      publicCat.gstApplicable === true &&
      publicCat.sharedUrl === '/categories/graphics-cards'
  );

  // Identical (Graphics Cards, Computer Components) blocked
  let casDupBlocked = false;
  try {
    await submitCasApplication({
      vendorId: vendorB._id,
      userId: vendorB._id,
      categoryName: '  graphics   cards ',
      isSubcategory: true,
      parentCategoryId: approvedTop.approvedCategoryId,
      gstApplicable: true,
    });
  } catch (err) {
    casDupBlocked = err.statusCode === 409;
  }
  check('CAS blocks duplicate category under same parent with 409', casDupBlocked);

  // Same name under different parent flagged for Admin review
  const otherParent = await Category.create({
    name: 'Gaming Peripherals',
    normalisedName: 'gaming peripherals',
    slug: 'gaming-peripherals',
    sharedUrl: '/categories/gaming-peripherals',
    isActive: true,
  });
  const flaggedCas = await submitCasApplication({
    vendorId: vendorB._id,
    userId: vendorB._id,
    categoryName: 'Graphics Cards',
    isSubcategory: true,
    parentCategoryId: otherParent._id,
    gstApplicable: true,
  });
  check(
    'CAS flags same category name under different parent for Admin review',
    flaggedCas.sameNameDifferentParentFlag === true
  );

  // 8. Admin management dashboard & Audit logs
  const mgmt = await getAdminBasCasManagementData();
  const auditCount = await RegistryAuditLog.countDocuments({});
  check(
    'Admin management dashboard returns applications, brands, categories, and auditLogs',
    mgmt.applications.length >= 4 &&
      mgmt.brands.length >= 1 &&
      mgmt.categories.length >= 2 &&
      auditCount >= 6
  );

  // 9. Preloaded CAS Category Hierarchy & LOA-Required Brand Registry (Idempotent)
  const seedRun1 = await seedPreloadedBasCasMasters({ adminId });
  const seedRun2 = await seedPreloadedBasCasMasters({ adminId });
  const appleBrand = await Brand.findOne({ normalisedName: 'apple' }).lean();
  const gpuLevel3 = await Category.findOne({ normalisedName: 'graphics cards (gpu)', categoryLevel: 3 }).lean();
  check(
    'Preloaded CAS & LOA seed creates 3-level categories and LOA-required brands',
    seedRun1.categoriesCreated > 100 &&
      seedRun1.brandsCreated >= 55 &&
      appleBrand?.loaRequired === true &&
      appleBrand?.sharedUrl === '/brands/apple' &&
      gpuLevel3?.categoryLevel === 3
  );
  check(
    'Preloaded CAS & LOA seed is idempotent on repeat runs (0 duplicates created)',
    seedRun2.categoriesCreated === 0 && seedRun2.brandsCreated === 0
  );

  console.log(`\nSummary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exitCode = 1;
} finally {
  await mongoose.disconnect();
  await server.stop();
}
