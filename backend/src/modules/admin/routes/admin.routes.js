import * as companyPoAdmin from '../controllers/companyPoAdmin.controller.js';
import * as companyPoReview from '../controllers/companyPoReview.controller.js';
import * as vendorBankAccounts from '../controllers/vendorBankAccounts.controller.js';
import { getVendorMonitoringSummary, getVendorsAnalyticsSummary, getVendorConversations } from '../controllers/vendorMonitoring.controller.js';
import * as directRfqMonitor from '../controllers/directRfq.controller.js';
import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import * as twoFactorController from '../../../controllers/twoFactor.controller.js';
import * as vendorController from '../controllers/vendor.controller.js';
import * as vendorKycReview from '../controllers/vendorKycReview.controller.js';
import * as vendorAgreement from '../controllers/vendorAgreement.controller.js';
import { uploadPDFSingle as uploadAgreementPdf } from '../../../middlewares/upload.js';
import * as orderController from '../controllers/order.controller.js';
import * as catalogController from '../controllers/catalog.controller.js';
import * as customerController from '../controllers/customer.controller.js';
import * as deliveryController from '../controllers/delivery.controller.js';
import * as returnController from '../controllers/return.controller.js';
import * as supportController from '../controllers/support.controller.js';
import * as reviewController from '../controllers/review.controller.js';
import * as analyticsController from '../controllers/analytics.controller.js';
import * as reportController from '../controllers/report.controller.js';
import * as marketingController from '../controllers/marketing.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import * as uploadController from '../controllers/upload.controller.js';
import * as refurbishedController from '../controllers/refurbished.controller.js';
import * as loyaltyController from '../controllers/loyalty.controller.js';
import * as settingsController from '../controllers/settings.controller.js';
import * as vendorKycRetention from '../controllers/vendorKycRetention.controller.js';
import * as policyController from '../controllers/policy.controller.js';
import * as walletController from '../controllers/wallet.controller.js';
import b2bUserRoutes from './b2bUser.routes.js';
import cmsRoutes from './cms.routes.js';
import * as managedShopController from '../controllers/managedShop.controller.js';
import * as productRequestController from '../controllers/productRequest.controller.js';
import * as sourceNowTx from '../../../controllers/sourceNowTransaction.controller.js';
import * as productEnquiryController from '../controllers/productEnquiry.controller.js';
import * as accountTeamController from '../controllers/accountTeam.controller.js';
import * as auditLogController from '../controllers/auditLog.controller.js';
import * as productNegotiationController from '../controllers/productNegotiation.controller.js';
import * as accountDeletionController from '../controllers/accountDeletion.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { authLimiter } from '../../../middlewares/rateLimiter.js';
import { validate } from '../../../middlewares/validate.js';
import { uploadSingle, uploadMediaSingle } from '../../../middlewares/upload.js';
import { refreshTokenSchema, logoutSchema } from '../validators/auth.validator.js';
import {
    createProductSchema,
    updateProductSchema,
    taxPricingRulesSchema,
    categoryIdParamSchema,
    createCategorySchema,
    updateCategorySchema,
    reorderCategoriesSchema,
    brandIdParamSchema,
    createBrandSchema,
    updateBrandSchema,
} from '../validators/catalog.validator.js';
import {
    customerListQuerySchema,
    customerIdParamSchema,
    customerUpdateSchema,
    customerStatusUpdateSchema,
    customerAddressParamsSchema,
    customerOrdersQuerySchema,
    customerTransactionsQuerySchema,
    customerAddressesQuerySchema,
} from '../validators/customer.validator.js';
import {
    deliveryListQuerySchema,
    deliveryBoyIdParamSchema,
    createDeliveryBoySchema,
    updateDeliveryBoySchema,
    updateDeliveryStatusSchema,
    updateDeliveryApplicationStatusSchema,
    settleCashSchema,
} from '../validators/delivery.validator.js';
import {
    vendorListQuerySchema,
    vendorIdParamSchema,
    vendorStatusUpdateSchema,
    vendorCommissionUpdateSchema,
    vendorCommissionsQuerySchema,
    vendorRejectBusinessSchema,
} from '../validators/vendor.validator.js';
import {
    marketingIdParamSchema,
    campaignListQuerySchema,
} from '../validators/marketing.validator.js';
import { auditAdminMutation } from '../../../middlewares/auditLogger.middleware.js';

const router = Router();
const superAdminAuth = [authenticate, authorize('admin', 'superadmin'), enforceAccountStatus, auditAdminMutation];
const adminAuth = [authenticate, authorize('admin', 'superadmin', 'account_team'), enforceAccountStatus, auditAdminMutation];
// Multi-item RFQs: monitor all; quote the PLE-owned lines.
// Seller sales report (§14.5): every seller by category, PLE in-house sales, internal purchases apart.
router.get('/sales-report', ...adminAuth, sellerSales.adminReport);
router.get('/sales-report/transactions', ...adminAuth, sellerSales.adminTransactions);
// Internal Purchase Requests / Internal POs (§13). Role rules live in the service.
router.get('/internal-purchases/me', ...adminAuth, internalPurchase.me);
router.get('/internal-purchases/suppliers', ...adminAuth, internalPurchase.suppliers);
router.get('/internal-purchases/signatories', ...superAdminAuth, internalPurchase.listSignatories);
router.put('/internal-purchases/signatories/:adminId', ...superAdminAuth, internalPurchase.setSignatory);
router.post('/internal-purchases/attachments', ...adminAuth, uploadDocumentSingle('file'), internalPurchase.uploadAttachment);
router.get('/internal-purchases', ...adminAuth, internalPurchase.list);
router.post('/internal-purchases', ...adminAuth, internalPurchase.create);
router.get('/internal-purchases/:id', ...adminAuth, internalPurchase.detail);
router.post('/internal-purchases/:id/review', ...adminAuth, internalPurchase.review);
router.post('/internal-purchases/:id/sign', ...adminAuth, internalPurchase.sign);
router.post('/internal-purchases/:id/issue', ...adminAuth, internalPurchase.issue);
router.post('/internal-purchases/:id/close', ...adminAuth, internalPurchase.close);
router.post('/internal-purchases/:id/cancel', ...adminAuth, internalPurchase.cancel);
router.get('/multi-rfq', ...adminAuth, multiRfqController.adminList);
router.get('/multi-rfq/:id', ...adminAuth, multiRfqController.adminDetail);
router.post('/multi-rfq/:id/quotations', ...adminAuth, multiRfqController.adminQuote);
router.post('/multi-rfq/:id/quotations/:quotationId/withdraw', ...adminAuth, multiRfqController.adminWithdraw);
router.post('/multi-rfq/:id/quotations/:quotationId/requote/decline', ...adminAuth, multiRfqController.adminDeclineRequote);

router.put('/products/tax-pricing-rules', ...adminAuth, validate(taxPricingRulesSchema), catalogController.updateTaxPricingRules);

router.put('/products/:id', ...adminAuth, validate(updateProductSchema), catalogController.updateProduct);
router.delete('/products/:id', ...adminAuth, catalogController.deleteProduct);
router.patch('/products/:id/review', ...adminAuth, catalogController.reviewProduct);
router.patch('/products/:id/block', ...adminAuth, catalogController.blockProduct);
router.patch('/products/:id/unblock', ...adminAuth, catalogController.unblockProduct);

// Managed Vendor Negotiation & Customer Listing Routes
router.get('/products/:productId/negotiation', ...adminAuth, productNegotiationController.getAdminNegotiation);
router.post('/products/:productId/negotiation/offer', ...adminAuth, productNegotiationController.submitAdminOffer);
router.post('/products/:productId/negotiation/accept', ...adminAuth, productNegotiationController.acceptVendorOffer);
router.post('/products/:productId/negotiation/reject', ...adminAuth, productNegotiationController.rejectAdminNegotiation);
router.post('/products/:productId/customer-listing', ...adminAuth, productNegotiationController.createAdminCustomerListing);
router.put('/customer-listings/:listingId', ...adminAuth, productNegotiationController.updateAdminCustomerListing);

// ─── Categories ───────────────────────────────────────────────────────────────
router.get('/categories', ...adminAuth, catalogController.getAllCategories);
router.post('/categories', ...adminAuth, validate(createCategorySchema), catalogController.createCategory);
router.patch('/categories/reorder', ...adminAuth, validate(reorderCategoriesSchema), catalogController.reorderCategories);
router.patch('/categories/:id/review', ...adminAuth, validate(categoryIdParamSchema, 'params'), catalogController.reviewCategory);
router.put('/categories/:id', ...adminAuth, validate(categoryIdParamSchema, 'params'), validate(updateCategorySchema), catalogController.updateCategory);
router.delete('/categories/:id', ...adminAuth, validate(categoryIdParamSchema, 'params'), catalogController.deleteCategory);

// ─── Brands ───────────────────────────────────────────────────────────────────
router.get('/brands', ...adminAuth, catalogController.getAllBrands);
router.post('/brands', ...adminAuth, validate(createBrandSchema), catalogController.createBrand);
router.patch('/brands/:id/review', ...adminAuth, validate(brandIdParamSchema, 'params'), catalogController.reviewBrand);
router.put('/brands/:id', ...adminAuth, validate(brandIdParamSchema, 'params'), validate(updateBrandSchema), catalogController.updateBrand);
router.delete('/brands/:id', ...adminAuth, validate(brandIdParamSchema, 'params'), catalogController.deleteBrand);

// ─── Vendors ──────────────────────────────────────────────────────────────────
router.get('/vendors', ...adminAuth, validate(vendorListQuerySchema, 'query'), vendorController.getAllVendors);
router.get('/vendors/pending', ...adminAuth, (req, res, next) => { req.query.status = 'pending'; next(); }, validate(vendorListQuerySchema, 'query'), vendorController.getAllVendors);
router.get('/vendors/b2b-applications', ...adminAuth, vendorController.getB2BApplications);
router.get('/vendors/b2b-applications/:id', ...adminAuth, vendorController.getB2BApplicationDetail);
router.patch('/vendors/b2b-applications/:id/approve', ...adminAuth, vendorController.approveB2BApplication);
router.patch('/vendors/b2b-applications/:id/reject', ...adminAuth, vendorController.rejectB2BApplication);
router.get('/vendors/:id', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.getVendorDetail);
router.get('/vendors/:id/commissions', ...adminAuth, validate(vendorIdParamSchema, 'params'), validate(vendorCommissionsQuerySchema, 'query'), vendorController.getVendorCommissions);
router.get('/vendors/:id/documents', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.getVendorDocuments);
router.get('/vendors/:id/monitoring', ...adminAuth, validate(vendorIdParamSchema, 'params'), getVendorMonitoringSummary);
router.get('/vendors/:id/conversations', ...adminAuth, validate(vendorIdParamSchema, 'params'), getVendorConversations);
router.get('/vendors/:id/bank-accounts', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorBankAccounts.getVendorBankAccounts);
router.patch('/vendors/:id/bank-accounts/:accountId/verify', ...adminAuth, vendorBankAccounts.verifyVendorBankAccount);
router.patch('/vendors/documents/:docId/status', ...adminAuth, vendorController.updateDocumentStatus);
router.patch('/vendors/:id/status', ...adminAuth, validate(vendorIdParamSchema, 'params'), validate(vendorStatusUpdateSchema), vendorController.updateVendorStatus);
router.patch('/vendors/:id/active', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.toggleVendorActive);
router.patch('/vendors/:id/reject-application-appeal', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.rejectApplicationAppeal);
router.patch('/vendors/:id/commission', ...adminAuth, validate(vendorIdParamSchema, 'params'), validate(vendorCommissionUpdateSchema), vendorController.updateCommissionRate);
router.get('/vendor-agreement', ...adminAuth, vendorAgreement.list);
router.post('/vendor-agreement', ...superAdminAuth, uploadAgreementPdf('file'), vendorAgreement.publish);
router.delete('/vendor-agreement/active', ...superAdminAuth, vendorAgreement.unpublish);
router.get('/vendor-kyc-retention', ...superAdminAuth, vendorKycRetention.get);
router.put('/vendor-kyc-retention', ...superAdminAuth, vendorKycRetention.update);
router.post('/vendor-kyc-retention/run', ...superAdminAuth, vendorKycRetention.runNow);
router.get('/vendors/:id/kyc-review', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorKycReview.getReview);
router.patch('/vendors/:id/kyc-review/:key', ...adminAuth, vendorKycReview.decide);
router.patch('/vendors/:id/verify-business', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.verifyVendorBusiness);
router.patch('/vendors/:id/reject-business', ...adminAuth, validate(vendorIdParamSchema, 'params'), validate(vendorRejectBusinessSchema), vendorController.rejectVendorBusiness);
router.patch('/vendors/:id/unflag', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.unflagVendor);
router.patch('/vendors/:id/reject-unflag-appeal', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.rejectUnflagAppeal);
router.patch('/vendors/:id/flag', ...adminAuth, validate(vendorIdParamSchema, 'params'), vendorController.flagVendor);

// ─── Managed Shops & Vendors ───────────────────────────────────────────────
router.post('/managed-shops', ...adminAuth, managedShopController.createShop);
router.get('/managed-shops', ...adminAuth, managedShopController.getAllShops);
router.get('/managed-shops/:id', ...adminAuth, managedShopController.getShopById);
router.put('/managed-shops/:id', ...adminAuth, managedShopController.updateShop);
router.patch('/managed-shops/:id/status', ...adminAuth, managedShopController.updateShopStatus);
router.delete('/managed-shops/:id', ...adminAuth, managedShopController.deleteShop);

router.post('/managed-vendors', ...adminAuth, managedShopController.createVendorUser);
router.get('/managed-vendors', ...adminAuth, managedShopController.getVendorUsers);
router.put('/managed-vendors/:id', ...adminAuth, managedShopController.updateVendorUser);
router.delete('/managed-vendors/:id', ...adminAuth, managedShopController.deleteVendorUser);

// ─── Customers ────────────────────────────────────────────────────────────────
router.use('/b2b-users', b2bUserRoutes);
router.use('/cms', ...adminAuth, cmsRoutes);
router.get('/b2b/users', ...adminAuth, customerController.getB2BUsers);
router.patch('/b2b/users/:id/verify', ...adminAuth, customerController.verifyB2BUser);
router.get('/customers', ...adminAuth, validate(customerListQuerySchema, 'query'), customerController.getAllCustomers);
router.get('/customers/addresses', ...adminAuth, validate(customerAddressesQuerySchema, 'query'), customerController.getCustomerAddresses);
router.get('/customers/transactions', ...adminAuth, validate(customerTransactionsQuerySchema, 'query'), customerController.getCustomerTransactions);
router.get('/customers/:id/orders', ...adminAuth, validate(customerIdParamSchema, 'params'), validate(customerOrdersQuerySchema, 'query'), customerController.getCustomerOrders);
router.get('/customers/:id', ...adminAuth, validate(customerIdParamSchema, 'params'), customerController.getCustomerById);
router.put('/customers/:id', ...adminAuth, validate(customerIdParamSchema, 'params'), validate(customerUpdateSchema), customerController.updateCustomerDetail);
router.patch('/customers/:id/status', ...adminAuth, validate(customerIdParamSchema, 'params'), validate(customerStatusUpdateSchema), customerController.updateCustomerStatus);
router.delete('/customers/:customerId/addresses/:addressId', ...adminAuth, validate(customerAddressParamsSchema, 'params'), customerController.deleteCustomerAddress);

// ─── Delivery ─────────────────────────────────────────────────────────────────
router.get('/delivery-control/stats', ...adminAuth, deliveryController.getDeliveryControlStats);
router.get('/delivery-boys', ...adminAuth, validate(deliveryListQuerySchema, 'query'), deliveryController.getAllDeliveryBoys);
router.post('/delivery-boys', ...adminAuth, validate(createDeliveryBoySchema), deliveryController.createDeliveryBoy);
router.get('/delivery-boys/:id', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), deliveryController.getDeliveryBoyById);
router.put('/delivery-boys/:id', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), validate(updateDeliveryBoySchema), deliveryController.updateDeliveryBoy);
router.delete('/delivery-boys/:id', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), deliveryController.deleteDeliveryBoy);
router.patch('/delivery-boys/:id/status', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), validate(updateDeliveryStatusSchema), deliveryController.updateDeliveryBoyStatus);
router.patch('/delivery-boys/:id/application-status', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), validate(updateDeliveryApplicationStatusSchema), deliveryController.updateDeliveryBoyApplicationStatus);
router.post('/delivery-boys/:id/settle-cash', ...adminAuth, validate(deliveryBoyIdParamSchema, 'params'), validate(settleCashSchema), deliveryController.settleCash);

// ─── Return Requests ──────────────────────────────────────────────────────────
router.get('/return-requests', ...adminAuth, returnController.getAllReturnRequests);
router.get('/return-requests/:id', ...adminAuth, returnController.getReturnRequestById);
router.patch('/return-requests/:id/status', ...adminAuth, returnController.updateReturnRequestStatus);

// ─── Refurbished Complaints & Returns ─────────────────────────────────────────
router.get('/refurbished-returns', ...adminAuth, returnController.getRefurbishedReturns);
router.patch('/refurbished-returns/:id/status', ...adminAuth, returnController.updateRefurbishedReturn);

// ─── Support Tickets ──────────────────────────────────────────────────────────
router.get('/support/tickets', ...adminAuth, supportController.getAllTickets);
router.get('/support/tickets/:id', ...adminAuth, supportController.getTicketById);
router.patch('/support/tickets/:id/status', ...adminAuth, supportController.updateTicketStatus);
router.post('/support/tickets/:id/messages', ...adminAuth, supportController.addTicketMessage);
router.get('/support/ticket-types', ...adminAuth, supportController.getAllTicketTypes);
router.post('/support/ticket-types', ...adminAuth, supportController.createTicketType);
router.put('/support/ticket-types/:id', ...adminAuth, supportController.updateTicketType);
router.delete('/support/ticket-types/:id', ...adminAuth, supportController.deleteTicketType);

// ─── Product Reviews ──────────────────────────────────────────────────────────
router.get('/reviews', ...adminAuth, reviewController.getAllReviews);
router.patch('/reviews/:id/status', ...adminAuth, reviewController.updateReviewStatus);
router.delete('/reviews/:id', ...adminAuth, reviewController.deleteReview);
router.post('/uploads/image', ...adminAuth, uploadSingle('image'), uploadController.uploadImage);
router.post('/uploads/media', ...adminAuth, uploadMediaSingle('media'), uploadController.uploadMedia);

// ─── Marketing & Promotions ──────────────────────────────────────────────────
// Coupons
router.get('/marketing/coupons', ...adminAuth, marketingController.getAllCoupons);
router.post('/marketing/coupons', ...adminAuth, marketingController.createCoupon);
router.put('/marketing/coupons/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.updateCoupon);
router.delete('/marketing/coupons/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.deleteCoupon);

// Banners
router.get('/marketing/banners', ...adminAuth, marketingController.getAllBanners);
router.post('/marketing/banners', ...adminAuth, marketingController.createBanner);
router.patch('/marketing/banners/reorder', ...adminAuth, marketingController.reorderBanners);
router.put('/marketing/banners/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.updateBanner);
router.delete('/marketing/banners/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.deleteBanner);

// Campaigns
router.get('/marketing/campaigns', ...adminAuth, validate(campaignListQuerySchema, 'query'), marketingController.getAllCampaigns);
router.post('/marketing/campaigns', ...adminAuth, marketingController.createCampaign);
router.put('/marketing/campaigns/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.updateCampaign);
router.delete('/marketing/campaigns/:id', ...adminAuth, validate(marketingIdParamSchema, 'params'), marketingController.deleteCampaign);

// ─── Reports ──────────────────────────────────────────────────────────────────
router.get('/reports/sales', ...adminAuth, reportController.getSalesReport);
router.get('/reports/inventory', ...adminAuth, reportController.getInventoryReport);

// ─── Notifications ─────────────────────────────────────────────────────────────
router.get('/notifications', ...adminAuth, notificationController.getAdminNotifications);
router.put('/notifications/:id/read', ...adminAuth, notificationController.markAsRead);
router.put('/notifications/read-all', ...adminAuth, notificationController.markAllAsRead);

// RFQ routes (protected Admin)
import * as adminRfqController from '../controllers/adminRfq.controller.js';

// Consumer RFQ: full control on admin-owned, read-only monitoring on seller-owned (enforced in service)
import * as adminConsumerRfq from '../controllers/consumerRfq.controller.js';
import * as crv from '../../user/validators/consumerRfq.validator.js';
const crfqId = validate(crv.idParamSchema, 'params');
router.get('/consumer-rfq', ...adminAuth, validate(crv.listQuerySchema, 'query'), adminConsumerRfq.list);
router.get('/consumer-rfq/:id', ...adminAuth, crfqId, adminConsumerRfq.detail);
router.post('/consumer-rfq/:id/quote', ...adminAuth, crfqId, validate(crv.quoteSchema), adminConsumerRfq.quote);
router.post('/consumer-rfq/:id/accept-offer', ...adminAuth, crfqId, validate(crv.noteSchema), adminConsumerRfq.acceptOffer);
router.post('/consumer-rfq/:id/reject', ...adminAuth, crfqId, validate(crv.noteSchema), adminConsumerRfq.reject);
router.post('/consumer-rfq/:id/message', ...adminAuth, crfqId, validate(crv.messageSchema), adminConsumerRfq.message);
// Direct employee -> vendor RFQs: monitoring only. Every method except GET is refused (405).
router.use('/direct-rfqs', ...adminAuth, (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
    res.set('Allow', 'GET, HEAD, OPTIONS');
    return res.status(405).json({ success: false, message: 'Direct RFQs are read-only for admins. Only the employee and the vendor can change them.' });
});
router.get('/direct-rfqs', directRfqMonitor.listDirectRFQs);
router.get('/direct-rfqs/stats', directRfqMonitor.getDirectRFQStats);
router.get('/direct-rfqs/:id', directRfqMonitor.getDirectRFQDetail);
router.get('/rfq', ...adminAuth, adminRfqController.getAdminRFQs);
router.post('/rfq', ...adminAuth, adminRfqController.createAdminRFQ);
router.get('/rfq/conversations', ...adminAuth, adminRfqController.getRFQConversations);
router.get('/rfq/create-options', ...adminAuth, adminRfqController.getAdminRFQCreateOptions);
router.get('/rfq/create-options/products', ...adminAuth, adminRfqController.getAdminRFQTargetProducts);
router.get('/rfq/stats', ...adminAuth, adminRfqController.getRFQStats);
router.get('/rfq/:id', ...adminAuth, adminRfqController.getAdminRFQDetail);
router.post('/rfq/:id/status', ...adminAuth, adminRfqController.updateRFQStatus);
router.post('/rfq/:id/quote', ...adminAuth, adminRfqController.sendAdminQuote);
router.post('/rfq/:id/assign-vendors', ...adminAuth, adminRfqController.assignVendors);
router.post('/rfq/:id/select-vendor', ...adminAuth, adminRfqController.selectVendorQuote);
router.post('/rfq/:id/submit-b2b-approval', ...adminAuth, adminRfqController.submitB2BApproval);
router.post('/rfq/:id/message', ...adminAuth, adminRfqController.sendAdminDiscussionMessage);
router.post('/rfq/:id/flag', ...adminAuth, adminRfqController.flagRFQ);
router.post('/rfq/:id/vendor/:vendorId/message', ...adminAuth, adminRfqController.sendAdminToVendorMessage);
router.get('/purchase-orders', ...adminAuth, adminRfqController.getAdminPurchaseOrders);
router.get('/purchase-orders/:id', ...adminAuth, adminRfqController.getAdminPurchaseOrderDetail);

// Refurbished Products
router.get('/refurbished-products', ...adminAuth, refurbishedController.getRefurbishedProducts);
router.put('/refurbished-products/:id/status', ...adminAuth, refurbishedController.updateRefurbishedStatus);
router.get('/refurbished-stats', ...adminAuth, refurbishedController.getRefurbishedStats);

// Loyalty Program
router.get('/loyalty/stats', ...adminAuth, loyaltyController.getLoyaltyStats);
router.get('/loyalty/transactions', ...adminAuth, loyaltyController.getLoyaltyTransactions);
router.get('/loyalty/users', ...adminAuth, loyaltyController.getLoyaltyUsers);
router.get('/loyalty/users/:userId', ...adminAuth, loyaltyController.getUserLoyalty);
router.post('/loyalty/users/:userId/credit', ...adminAuth, loyaltyController.creditUserPoints);
router.post('/loyalty/users/:userId/debit', ...adminAuth, loyaltyController.debitUserPoints);
router.post('/loyalty/users/:userId/reset', ...adminAuth, loyaltyController.resetUserPoints);
router.get('/loyalty/users/:userId/history', ...adminAuth, loyaltyController.getUserLoyaltyHistory);
router.get('/loyalty/config', ...adminAuth, loyaltyController.getLoyaltyConfig);
router.put('/loyalty/config', ...adminAuth, loyaltyController.updateLoyaltyConfig);

// ─── Wallet Management ──────────────────────────────────────────────────────────
router.get('/wallet/dashboard', ...adminAuth, walletController.getWalletDashboard);
router.get('/wallet/users', ...adminAuth, walletController.searchWalletUsers);
router.get('/wallet/users/:userId', ...adminAuth, walletController.getUserWallet);
router.get('/wallet/users/:userId/transactions', ...adminAuth, walletController.getUserTransactions);
router.post('/wallet/users/:userId/credit', ...adminAuth, walletController.creditUserWallet);
router.post('/wallet/users/:userId/debit', ...adminAuth, walletController.debitUserWallet);
router.post('/wallet/users/:userId/freeze', ...adminAuth, walletController.freezeUserWallet);
router.post('/wallet/users/:userId/unfreeze', ...adminAuth, walletController.unfreezeUserWallet);
router.get('/wallet/settings', ...adminAuth, walletController.getWalletSettings);
router.put('/wallet/settings', ...adminAuth, walletController.updateWalletSettings);

// Settings (Logistics, etc) - Super Admin only
router.post('/settings/email/test', ...superAdminAuth, settingsController.testEmailSettings);
router.get('/settings/:key', ...superAdminAuth, settingsController.getSettings);
router.put('/settings/:key', ...superAdminAuth, settingsController.updateSettings);
router.get('/policy-documents', ...superAdminAuth, policyController.listPolicies);
router.post('/policy-documents', ...superAdminAuth, policyController.createPolicy);
router.put('/policy-documents/:slug', ...superAdminAuth, policyController.savePolicy);
router.delete('/policy-documents/:slug', ...superAdminAuth, policyController.resetPolicy);

// ─── Account Team Management (Super Admin only) ─────────────────────────────
router.get('/account-team/next-id', ...superAdminAuth, accountTeamController.getNextId);
router.post('/account-team/provision', ...superAdminAuth, accountTeamController.provisionMember);
router.get('/account-team', ...superAdminAuth, accountTeamController.getTeamMembers);
router.get('/account-team/:id', ...superAdminAuth, accountTeamController.getMemberById);
router.patch('/account-team/:id', ...superAdminAuth, accountTeamController.updateMember);
router.patch('/account-team/:id/status', ...superAdminAuth, accountTeamController.toggleMemberStatus);
router.post('/account-team/:id/reset-credentials', ...superAdminAuth, accountTeamController.resetCredentials);

// ─── Activity & Audit Logs (Super Admin only) ──────────────────────────────
router.get('/audit-logs/filters', ...superAdminAuth, auditLogController.getAuditLogFilters);
router.get('/audit-logs', ...superAdminAuth, auditLogController.getAuditLogs);
router.get('/audit-logs/:id', ...superAdminAuth, auditLogController.getAuditLogById);

// Product Requests
router.get('/product-requests', ...adminAuth, productRequestController.getAllProductRequests);
router.put('/product-requests/:id/status', ...adminAuth, productRequestController.updateProductRequestStatus);
router.delete('/product-requests/:id', ...adminAuth, productRequestController.deleteProductRequest);
router.get('/product-requests/:id/sourcing-check', ...adminAuth, productRequestController.sourcingCheck);
router.post('/product-requests/:id/assign-sourcing', ...adminAuth, productRequestController.assignSourcing);
router.post('/product-requests/:id/select-fulfillment', ...adminAuth, productRequestController.selectFulfillment);
// --- Vendor Window routes (new) ---
router.get('/product-requests/:id', ...adminAuth, productRequestController.getProductRequestById);
router.get('/product-requests/:id/chat-thread/:threadId', ...adminAuth, productRequestController.getProductRequestChatMessages);
router.post('/product-requests/:id/open-vendor-window', ...adminAuth, productRequestController.openVendorWindow);
router.post('/product-requests/:id/close-vendor-window', ...adminAuth, productRequestController.closeVendorWindow);
router.post('/product-requests/:id/select-vendor-quotation', ...adminAuth, productRequestController.selectVendorQuotation);
// --- SourceNow Transaction Box (admin view, cancellation decisions, disputes, legal wording) ---
router.get('/product-requests/:id/transaction', ...adminAuth, sourceNowTx.adminGetTransaction);
router.post('/product-requests/:id/transaction/cancellation-decision', ...adminAuth, sourceNowTx.adminCancellationDecision);
router.post('/product-requests/:id/transaction/dispute-resolution', ...adminAuth, sourceNowTx.adminDisputeResolution);
router.get('/sourcenow/terms', ...adminAuth, sourceNowTx.adminGetTerms);
router.put('/sourcenow/terms', ...superAdminAuth, sourceNowTx.adminUpdateTerms);

// Product Enquiries
router.get('/enquiries', ...adminAuth, productEnquiryController.getAdminEnquiries);
router.put('/enquiries/:id/reply', ...adminAuth, productEnquiryController.replyToEnquiry);

// ─── Auth ─────────────────────────────────────────────────────────────────────
router.post('/auth/login', authLimiter, authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...adminAuth, authController.getProfile);

// 2FA routes
router.get('/auth/2fa/status', ...adminAuth, twoFactorController.get2FAStatus);
router.post('/auth/2fa/enable', ...adminAuth, twoFactorController.initiateEnable2FA);
router.post('/auth/2fa/verify-enable', ...adminAuth, twoFactorController.verifyEnable2FA);
router.post('/auth/2fa/disable', ...adminAuth, twoFactorController.disable2FA);
router.post('/auth/2fa/verify-login', twoFactorController.verifyLogin2FA);
router.post('/auth/2fa/resend', twoFactorController.resendLogin2FAOtp);

// ─── Analytics ────────────────────────────────────────────────────────────────
router.get('/analytics/dashboard', ...adminAuth, analyticsController.getDashboardStats);
router.get('/analytics/b2b-overview', ...adminAuth, analyticsController.getB2bOverviewStats);
router.get('/analytics/revenue', ...adminAuth, analyticsController.getRevenueData);
router.get('/analytics/vendors', ...adminAuth, getVendorsAnalyticsSummary);
router.get('/analytics/returns-summary', ...adminAuth, analyticsController.getReturnsSummary);
router.get('/analytics/order-status', ...adminAuth, analyticsController.getOrderStatusBreakdown);
router.get('/analytics/top-products', ...adminAuth, analyticsController.getTopProducts);
router.get('/analytics/customer-growth', ...adminAuth, analyticsController.getCustomerGrowth);
router.get('/analytics/recent-orders', ...adminAuth, analyticsController.getRecentOrders);
router.get('/analytics/sales', ...adminAuth, analyticsController.getSalesData);
router.get('/analytics/finance-summary', ...adminAuth, analyticsController.getFinancialSummary);
router.get('/analytics/inventory-stats', ...adminAuth, analyticsController.getInventoryStats);

// ─── Orders ───────────────────────────────────────────────────────────────────
import * as invoiceController from '../../../controllers/invoice.controller.js';
router.get('/orders', ...adminAuth, orderController.getAllOrders);
router.get('/orders/:id/invoice', ...adminAuth, invoiceController.getAdminInvoice);
router.get('/orders/:id/invoice/pdf', ...adminAuth, invoiceController.downloadAdminInvoicePdf);
router.post('/orders/:id/invoice/regenerate', ...adminAuth, invoiceController.regenerateAdminInvoice);
router.post('/orders/:id/invoice/resend-email', ...adminAuth, invoiceController.resendAdminInvoiceEmail);
router.get('/invoices', ...adminAuth, invoiceController.getAllInvoices);
router.get('/invoices/:id', ...adminAuth, invoiceController.getAdminInvoice);
router.get('/invoices/:id/pdf', ...adminAuth, invoiceController.downloadAdminInvoicePdf);
router.post('/invoices/:id/resend-email', ...adminAuth, invoiceController.resendAdminInvoiceEmail);
router.get('/orders/:id', ...adminAuth, orderController.getOrderById);
router.patch('/orders/:id/status', ...adminAuth, orderController.updateOrderStatus);
router.patch('/orders/:id/assign-delivery', ...adminAuth, orderController.assignDeliveryBoy);
router.delete('/orders/:id', ...adminAuth, orderController.deleteOrder);

// ---- Purchase Orders --------
// Company PO (PLE side): admins always; account team members only with the PO Reviewer permission.
const poReviewAuth = [...adminAuth, companyPoAdmin.requirePoReviewer];
router.get('/company-po-access', ...poReviewAuth, companyPoAdmin.getMyReviewAccess);
router.get('/company-po-reviewers', ...superAdminAuth, companyPoAdmin.listReviewers);
router.put('/company-po-reviewers/:id', ...superAdminAuth, companyPoAdmin.setReviewerPermission);
router.get('/company-po-analytics', ...superAdminAuth, companyPoAdmin.getPoAnalytics);
router.get('/company-pos', ...poReviewAuth, companyPoAdmin.listAllPOs);
router.get('/company-pos/:id', ...poReviewAuth, companyPoAdmin.getAnyPO);
router.get('/company-pos/:id/audit-check', ...poReviewAuth, companyPoAdmin.checkPoAudit);
router.get('/company-pos/:id/documents/:version/link', ...poReviewAuth, companyPoAdmin.getAnyPoDocumentLink);
router.get('/company-po-orders', ...poReviewAuth, companyPoReview.listPoOrders);
router.get('/company-po-orders/:id', ...poReviewAuth, companyPoReview.getPoOrder);
router.get('/company-po-orders/:id/documents/:version/link', ...poReviewAuth, companyPoReview.getPoOrderDocumentLink);
router.get('/company-po-orders/:id/evidence/link', ...poReviewAuth, companyPoReview.getPoOrderEvidenceLink);
router.get('/purchase-orders', ...adminAuth, orderController.getAllPurchaseOrders);

// ─── Products ─────────────────────────────────────────────────────────────────
router.get('/products', ...adminAuth, catalogController.getAllProducts);
router.get('/products/tax-pricing-rules', ...adminAuth, catalogController.getTaxPricingRules);
router.get('/products/:id', ...adminAuth, catalogController.getProductById);
router.post('/products', ...adminAuth, validate(createProductSchema), catalogController.createProduct);

// ─── PLE Shop Chat Routes ──────────────────────────────────────────────────────
import * as pleShopChatController from '../controllers/pleShopChat.controller.js';
router.get('/ple-shop/my-shops', ...adminAuth, pleShopChatController.getAdminShops);
router.get('/ple-shop/threads', ...adminAuth, pleShopChatController.getPLEShopThreads);
router.get('/ple-shop/threads/:id/messages', ...adminAuth, pleShopChatController.getPLEShopMessages);
router.post('/ple-shop/threads/:id/messages', ...adminAuth, pleShopChatController.sendPLEShopMessage);
router.patch('/ple-shop/threads/:id/read', ...adminAuth, pleShopChatController.markPLEShopRead);

// ─── Unified Admin Chat Hub (Role-Based) Routes ───────────────────────────────
import * as adminChatHubController from '../controllers/adminChatHub.controller.js';
router.get('/chat-hub/stats', ...adminAuth, adminChatHubController.getAdminChatStats);
router.get('/chat-hub/threads', ...adminAuth, adminChatHubController.getAdminChatThreads);
router.get('/chat-hub/threads/:threadId/messages', ...adminAuth, adminChatHubController.getAdminChatMessages);
router.post('/chat-hub/threads/:threadId/messages', ...adminAuth, adminChatHubController.sendAdminChatMessage);
router.patch('/chat-hub/threads/:threadId/read', ...adminAuth, adminChatHubController.markAdminChatRead);

// ─── Admin Managed Vendor Chat Routes ──────────────────────────────────────────
import * as adminManagedVendorChatController from '../controllers/adminManagedVendorChat.controller.js';
router.get('/managed-vendor-chat/threads', ...adminAuth, adminManagedVendorChatController.getAdminManagedVendorThreads);
router.post('/managed-vendor-chat/threads/initiate', ...adminAuth, adminManagedVendorChatController.initiateOrGetThread);
router.get('/managed-vendor-chat/threads/:threadId/messages', ...adminAuth, adminManagedVendorChatController.getAdminManagedVendorMessages);
router.post('/managed-vendor-chat/threads/:threadId/messages', ...adminAuth, adminManagedVendorChatController.sendAdminManagedVendorMessage);
router.patch('/managed-vendor-chat/threads/:threadId/read', ...adminAuth, adminManagedVendorChatController.markAdminManagedVendorThreadRead);

// ─── Admin Chat Moderation Routes ──────────────────────────────────────────────
import * as chatModerationController from '../controllers/chatModeration.controller.js';
router.get('/chat-moderation/violations', ...adminAuth, chatModerationController.getChatViolations);
router.post('/chat-moderation/violations/:id/action', ...adminAuth, chatModerationController.takeViolationAction);
router.get('/chat-moderation/stats', ...adminAuth, chatModerationController.getChatViolationStats);
router.get('/chat-moderation/reports', ...adminAuth, chatModerationController.getChatReports);
router.post('/chat-moderation/reports/:id/action', ...adminAuth, chatModerationController.takeReportAction);
router.get('/chat-moderation/routing', ...adminAuth, chatModerationController.getModerationRouting);
router.put('/chat-moderation/routing', ...adminAuth, chatModerationController.updateModerationRouting);
// ─── Admin Support & Ticket Routes ───────────────────────────────────────────
router.get('/support/tickets', ...adminAuth, supportController.getAllTickets);
router.get('/support/tickets/:id', ...adminAuth, supportController.getTicketById);
router.patch('/support/tickets/:id/status', ...adminAuth, supportController.updateTicketStatus);
router.post('/support/tickets/:id/messages', ...adminAuth, supportController.addTicketMessage);
router.delete('/support/tickets/:id', ...adminAuth, supportController.deleteTicket);

router.get('/support/ticket-types', ...adminAuth, supportController.getAllTicketTypes);
router.post('/support/ticket-types', ...adminAuth, supportController.createTicketType);
router.put('/support/ticket-types/:id', ...adminAuth, supportController.updateTicketType);
router.delete('/support/ticket-types/:id', ...adminAuth, supportController.deleteTicketType);

// ─── Finance, Withdrawals, Settlements & Settings ───────────────────────────
import * as financeController from '../controllers/finance.controller.js';
import * as multiRfqController from '../../../controllers/multiRfq.controller.js';
import * as internalPurchase from '../../../controllers/internalPurchase.controller.js';
import * as sellerSales from '../../../controllers/sellerSales.controller.js';
import { uploadDocumentSingle } from '../../../middlewares/upload.js';
router.get('/finance/overview', ...adminAuth, financeController.getFinanceOverview);
router.get('/finance/withdrawals', ...adminAuth, financeController.getWithdrawals);
router.get('/finance/withdrawals/:id', ...adminAuth, financeController.getWithdrawalById);
router.patch('/finance/withdrawals/:id/approve', ...adminAuth, financeController.approveWithdrawal);
router.patch('/finance/withdrawals/:id/reject', ...adminAuth, financeController.rejectWithdrawal);
router.post('/finance/withdrawals/:id/record-payout', ...adminAuth, financeController.recordManualPayout);
router.get('/finance/settlements', ...adminAuth, financeController.getSettlements);
router.get('/finance/settlements/:id', ...adminAuth, financeController.getSettlementById);
router.get('/finance/transactions', ...adminAuth, financeController.getAllTransactions);
router.get('/finance/settings', ...adminAuth, financeController.getSettings);
router.put('/finance/settings', ...adminAuth, financeController.updateSettings);
router.get('/finance/vendor/:vendorId/wallet', ...adminAuth, financeController.getVendorWalletAdmin);

// ─── Notifications & Broadcast Routes ────────────────────────────────────────
router.get('/notifications', ...adminAuth, notificationController.getAdminNotifications);
router.put('/notifications/read-all', ...adminAuth, notificationController.markAllAsRead);
router.put('/notifications/:id/read', ...adminAuth, notificationController.markAsRead);
router.post('/notifications/broadcast', ...adminAuth, notificationController.sendBroadcastNotification);
router.get('/notifications/broadcast-history', ...adminAuth, notificationController.getBroadcastHistory);

// ─── Account Deletion Requests ───────────────────────────────────────────────
router.get('/account-deletion-requests', ...adminAuth, accountDeletionController.getAllDeletionRequests);
router.post('/account-deletion-requests/:id/approve', ...adminAuth, accountDeletionController.approveDeletionRequest);
router.post('/account-deletion-requests/:id/reject', ...adminAuth, accountDeletionController.rejectDeletionRequest);

// ─── QMF Policy, Turnover & Director Controls (Phase 1) ───────────────────────
import * as qmfPolicyController from '../controllers/qmfPolicy.controller.js';
router.get('/qmf/policy', ...adminAuth, qmfPolicyController.getQmfPolicy);
router.put('/qmf/policy', ...superAdminAuth, qmfPolicyController.updateQmfPolicy);
router.patch('/qmf/vendors/:vendorId/turnover', ...adminAuth, qmfPolicyController.verifyOrReclassifyVendorTurnover);
router.get('/qmf/vendors/:vendorId/directors', ...adminAuth, qmfPolicyController.getVendorDirectorsAdmin);
router.patch('/qmf/vendors/:vendorId/directors/:recordId/permissions', ...adminAuth, qmfPolicyController.updateVendorDirectorPermissionsAdmin);
router.get('/qmf/vendors/:vendorId/enach', ...adminAuth, qmfPolicyController.getVendorEnachAdmin);
router.patch('/qmf/vendors/:vendorId/enach', ...adminAuth, qmfPolicyController.updateVendorEnachStatusAdmin);
router.get('/qmf/vendors/:vendorId/rates', ...adminAuth, qmfPolicyController.getVendorQmfRatesAdmin);
router.put('/qmf/vendors/:vendorId/rates', ...superAdminAuth, qmfPolicyController.updateVendorQmfRatesAdmin);
router.get('/qmf/vendors/:vendorId/sales-summary', ...adminAuth, qmfPolicyController.getVendorQmfSalesSummaryAdmin);
router.post('/qmf/turnover/run-monthly-review', ...adminAuth, qmfPolicyController.triggerMonthlyTurnoverReviewAdmin);
router.get('/qmf/authorisation-registry', ...adminAuth, qmfPolicyController.searchAuthorisationRegistryAdmin);
router.patch('/qmf/vendors/:vendorId/directors/:recordId/status', ...adminAuth, qmfPolicyController.updateRepresentativeStatusAdminHandler);

// ─── Consolidated QMFO Billing, Dispute Review & Collection (Phases 3-5) ────
import * as qmfoAdminController from '../controllers/qmfoAdmin.controller.js';
router.get('/qmf/orders', ...adminAuth, qmfoAdminController.listAllQmfosAdmin);
router.get('/qmf/vendor-coverage', ...adminAuth, qmfoAdminController.getVendorQmfCoverageListAdmin);
router.post('/qmf/orders', ...adminAuth, qmfoAdminController.generateQmfoAdmin);
router.post('/qmf/orders/dynamic', ...adminAuth, qmfoAdminController.generateDynamicQmfoAdmin);
router.get('/qmf/vendors/:vendorId/dynamic-dashboard', ...adminAuth, qmfoAdminController.getVendorDynamicBillingDashboardAdmin);
router.post('/qmf/auto-slab-relief-preview', ...adminAuth, qmfoAdminController.previewAutoSlabReliefAdmin);
router.get('/qmf/orders/:qmfoId', ...adminAuth, qmfoAdminController.getQmfoDetailAdmin);
router.post('/qmf/orders/:qmfoId/issue', ...adminAuth, qmfoAdminController.issueQmfoAdmin);
router.post('/qmf/orders/:qmfoId/cancel', ...adminAuth, qmfoAdminController.cancelQmfoAdmin);
router.post('/qmf/orders/:qmfoId/review-dispute', ...adminAuth, qmfoAdminController.reviewQmfoDisputeAdmin);
router.post('/qmf/orders/:qmfoId/collect', ...adminAuth, qmfoAdminController.triggerQmfoCollectionAdmin);
router.post('/qmf/orders/:qmfoId/slab-relief', ...adminAuth, qmfoAdminController.applySlabReliefAdmin);
router.post('/qmf/orders/:qmfoId/slab-relief/review', ...adminAuth, qmfoAdminController.reviewSlabReliefAdmin);
router.post('/qmf/orders/:qmfoId/nil-declaration/review', ...adminAuth, qmfoAdminController.reviewNilDeclarationAdmin);
router.post('/qmf/orders/:qmfoId/emi/review', ...adminAuth, qmfoAdminController.reviewEmiApplicationAdmin);
router.post('/qmf/orders/:qmfoId/appeal/review', ...adminAuth, qmfoAdminController.reviewBillAppealAdmin);
router.get('/qmf/payments', ...adminAuth, qmfoAdminController.listQmfPaymentsAdmin);
router.post('/qmf/payments', ...adminAuth, qmfoAdminController.recordQmfPaymentAdmin);
router.post('/qmf/payments/:paymentId/reconcile', ...adminAuth, qmfoAdminController.reconcileQmfPaymentAdmin);
router.get('/qmf/arc/carry-forward', ...adminAuth, qmfoAdminController.listArcCarryForwardLedgerAdmin);
router.post('/qmf/arc/carry-forward', ...adminAuth, qmfoAdminController.createArcCarryForwardEntryAdmin);

// ─── QARPS Admin Oversight, Policy, Personnel Colour Pill & Billing ─────────
import * as qarpsController from '../../shared/controllers/qarps.controller.js';
router.get('/qarps/policy', ...adminAuth, qarpsController.getQarpsPolicyHandler);
router.put('/qarps/policy', ...superAdminAuth, qarpsController.updateQarpsPolicyHandler);
router.get('/qarps/disputes', ...adminAuth, qarpsController.listAdminQarpsDisputesHandler);
router.get('/qarps/orders/:orderId', ...adminAuth, qarpsController.getOrActivateOrderQarps);
router.post('/qarps/orders/:orderId/returns/:requestId/approve-replacement', ...adminAuth, qarpsController.approveReplacementHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/assign-personnel', ...adminAuth, qarpsController.assignPersonnelHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/messages', ...adminAuth, qarpsController.postDisputeMessageHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/nudge', ...adminAuth, qarpsController.issueNudgeHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/accrue-billing', ...adminAuth, qarpsController.accrueBillingHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/close', ...adminAuth, qarpsController.closeDisputeHandler);
router.post('/qarps/orders/:orderId/evaluate-deadlines', ...adminAuth, qarpsController.evaluateDeadlinesHandler);
router.post('/qarps/orders/:orderId/returns/:requestId/financial-adjustment', ...adminAuth, qarpsController.recordFinancialAdjustmentHandler);

// ─── Unified Product Listing Management (Catalogue, SKUs, BAS/CAS, LOA) ────
import * as listingController from '../../shared/controllers/productListing.controller.js';
router.get('/listings/dashboard', ...adminAuth, listingController.getAdminListingDashboardHandler);
router.post('/listings/catalogue', ...adminAuth, listingController.createCatalogueProductHandler);
router.post('/listings/allotments/:allotmentId/review', ...adminAuth, listingController.reviewAllotmentAdminHandler);
router.post('/listings/allotments/:allotmentId/loas/:loaDocId/verify', ...adminAuth, listingController.verifyLoaDocumentAdminHandler);
router.post('/listings/offers/:offerId/review', ...adminAuth, listingController.reviewListingAdminHandler);
router.post('/listings/migrate-products', ...superAdminAuth, listingController.runListingMigrationAdminHandler);

// ─── Admin Brand & Category Management (BAS/CAS & Central Registries) ────────
import * as basCasController from '../../shared/controllers/basCasRegistry.controller.js';
router.get('/bas-cas/management', ...adminAuth, basCasController.getAdminBasCasManagementHandler);
router.post('/bas-cas/applications/:applicationId/review', ...adminAuth, basCasController.reviewBasCasApplicationAdminHandler);
router.patch('/bas-cas/brands/:brandId', ...adminAuth, basCasController.updateCentralBrandAdminHandler);
router.patch('/bas-cas/categories/:categoryId', ...adminAuth, basCasController.updateCentralCategoryAdminHandler);
router.post('/bas-cas/preload-masters', ...adminAuth, basCasController.preloadBasCasMastersAdminHandler);

// ─── Dedicated B2C Return, Refund & Replacement System ──────────────────────
import * as b2cReturnController from '../../shared/controllers/b2cReturn.controller.js';
router.get('/b2c-returns', ...adminAuth, b2cReturnController.listAdminB2cReturnsHandler);
router.post('/b2c-returns/:requestId/initial-assessment', ...adminAuth, b2cReturnController.submitPleInitialAssessmentHandler);
router.post('/b2c-returns/:requestId/shipment-receipt', ...adminAuth, b2cReturnController.recordAdminReturnShipmentReceiptHandler);
router.post('/b2c-returns/:requestId/internal-determination', ...adminAuth, b2cReturnController.submitPleInternalDeterminationHandler);
router.patch('/b2c-returns/policy', ...adminAuth, b2cReturnController.updateB2cReturnPolicyHandler);
router.post('/b2c-returns/process-timers', ...adminAuth, b2cReturnController.runB2cReturnTimersHandler);

// ─── Vendor Payout & Settlement Management (7-Day + 72-Hour IST) ───────────
import * as vendorPayoutController from '../../shared/controllers/vendorPayout.controller.js';
const payoutAuth = [...adminAuth, vendorPayoutController.requirePayoutAccess];
router.get('/vendor-payouts', ...payoutAuth, vendorPayoutController.getAdminPayoutsHandler);
router.post('/vendor-payouts/process-lifecycle', ...payoutAuth, vendorPayoutController.runPayoutLifecycleAdminHandler);
router.post('/vendor-payouts/:payoutId/initiate', ...payoutAuth, vendorPayoutController.initiatePayoutAdminHandler);
router.post('/vendor-payouts/:payoutId/confirm-settled', ...payoutAuth, vendorPayoutController.confirmPayoutSettledAdminHandler);
router.post('/vendor-payouts/:payoutId/fail', ...payoutAuth, vendorPayoutController.markPayoutFailedAdminHandler);
router.post('/vendor-payouts/:payoutId/retry', ...payoutAuth, vendorPayoutController.retryPayoutAdminHandler);
router.post('/vendor-payouts/:payoutId/hold', ...payoutAuth, vendorPayoutController.holdPayoutAdminHandler);
router.post('/vendor-payouts/:payoutId/release-hold', ...payoutAuth, vendorPayoutController.releasePayoutHoldAdminHandler);
router.post('/vendor-payouts/:payoutId/adjust', ...payoutAuth, vendorPayoutController.adjustPayoutAdminHandler);
router.post('/vendor-payouts/orders/:orderId/partial-adjust', ...payoutAuth, vendorPayoutController.partialRefundDisputeAdminHandler);

export default router;

