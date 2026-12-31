import * as bankAccountController from '../controllers/bankAccount.controller.js';
import { Router } from 'express';
import * as authController from '../controllers/auth.controller.js';
import * as twoFactorController from '../../../controllers/twoFactor.controller.js';
import * as productController from '../controllers/product.controller.js';
import * as orderController from '../controllers/order.controller.js';
import * as customerController from '../controllers/customer.controller.js';
import * as inventoryController from '../controllers/inventory.controller.js';
import * as performanceController from '../controllers/performance.controller.js';
import * as analyticsController from '../controllers/analytics.controller.js';
import * as chatController from '../controllers/chat.controller.js';
import * as documentController from '../controllers/document.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import * as returnController from '../controllers/return.controller.js';
import * as reviewController from '../controllers/review.controller.js';
import * as shippingController from '../controllers/shipping.controller.js';
import * as uploadController from '../controllers/upload.controller.js';
import * as storeProfileController from '../controllers/storeProfile.controller.js';
import * as vendorPurchaseOrderController from '../controllers/vendorPurchaseOrder.controller.js';
import * as businessProfileController from '../controllers/businessProfile.controller.js';
import * as b2bApplicationController from '../controllers/b2bApplication.controller.js';
import * as productNegotiationController from '../controllers/productNegotiation.controller.js';
import * as accountDeletionController from '../controllers/accountDeletion.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { requireActiveEnachMandate } from '../../../middlewares/enachGate.middleware.js';
import { authLimiter, chatLimiter, otpLimiter } from '../../../middlewares/rateLimiter.js';
import * as draftController from '../controllers/registrationDraft.controller.js';
import { validate } from '../../../middlewares/validate.js';
import {
    registerSchema,
    loginSchema,
    verifyOtpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    logoutSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema
} from '../validators/auth.validator.js';
import {
    createProductSchema,
    updateProductSchema,
    productIdParamSchema,
} from '../validators/product.validator.js';
import { uploadSingle, uploadMultiple, uploadDocumentSingle, uploadVendorRegistrationDocs, uploadVendorReplacementDoc } from '../../../middlewares/upload.js';
import * as applicationController from '../controllers/applicationStatus.controller.js';

const router = Router();
const vendorAuth = [authenticate, authorize('vendor', 'managed_vendor'), enforceAccountStatus];
const strictVendorAuth = [authenticate, authorize('vendor', 'managed_vendor'), enforceAccountStatus];

// Auth
// Registration drafts: save the form, resume by emailed code or single-use link
router.post('/auth/draft/save', authLimiter, draftController.saveDraft);
router.post('/auth/draft/request-otp', otpLimiter, draftController.requestDraftOtp);
router.post('/auth/draft/verify-otp', authLimiter, draftController.verifyDraftOtp);
router.post('/auth/draft/load', authLimiter, draftController.loadDraft);
router.post('/auth/draft/discard', authLimiter, draftController.discardDraft);
router.post('/auth/draft/send-link', otpLimiter, draftController.sendDraftResumeLink);
router.post('/auth/draft/resume-link', otpLimiter, draftController.resumeDraftFromLink);
router.post('/auth/register', authLimiter, uploadVendorRegistrationDocs(), validate(registerSchema), authController.register);
router.post('/auth/verify-otp', validate(verifyOtpSchema), authController.verifyOTP);
// For applicants who cannot sign in yet: see the review, replace documents that were sent back
router.post('/auth/application/status', authLimiter, applicationController.getStatus);
router.post('/auth/application/upload', authLimiter, applicationController.requireApplicant, uploadVendorReplacementDoc('file'), applicationController.uploadReplacement);
router.post('/auth/application/phone/code', otpLimiter, applicationController.requireApplicant, applicationController.requestPhoneCode);
router.post('/auth/application/phone/verify', authLimiter, applicationController.requireApplicant, applicationController.verifyPhoneCode);
router.post('/auth/application/appeal', authLimiter, applicationController.requireApplicant, applicationController.submitRejectionAppeal);
router.post('/auth/resend-otp', validate(resendOtpSchema), authController.resendOTP);
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/auth/verify-reset-otp', authLimiter, validate(verifyResetOtpSchema), authController.verifyResetOTP);
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...vendorAuth, authController.getProfile);
router.put('/auth/profile', ...vendorAuth, authController.updateProfile);
router.post('/appeal-unflag', ...vendorAuth, authController.appealUnflag);

// 2FA routes
router.get('/auth/2fa/status', ...vendorAuth, twoFactorController.get2FAStatus);
router.post('/auth/2fa/enable', ...vendorAuth, twoFactorController.initiateEnable2FA);
router.post('/auth/2fa/verify-enable', ...vendorAuth, twoFactorController.verifyEnable2FA);
router.post('/auth/2fa/disable', ...vendorAuth, twoFactorController.disable2FA);
router.post('/auth/2fa/verify-login', twoFactorController.verifyLogin2FA);
router.post('/auth/2fa/resend', twoFactorController.resendLogin2FAOtp);
router.post('/auth/profile/verify-otp', ...vendorAuth, authController.verifyProfileOTP);
router.post('/auth/profile/resend-otp', ...vendorAuth, authController.resendProfileOTP);
router.post('/auth/change-password/request-otp', ...vendorAuth, authController.requestChangePasswordOTP);
router.post('/auth/change-password/verify-otp', ...vendorAuth, authController.verifyChangePasswordOTP);
// Multi-item RFQs: only the lines routed to this vendor (all lines when authorised for the package).
// Seller sales report (§14): category-wise and consolidated, own sales only.
router.get('/sales-report', ...vendorAuth, sellerSales.vendorReport);
router.get('/sales-report/transactions', ...vendorAuth, sellerSales.vendorTransactions);
router.get('/multi-rfq', ...strictVendorAuth, multiRfqController.vendorList);
router.get('/multi-rfq/:id', ...strictVendorAuth, multiRfqController.vendorDetail);
router.post('/multi-rfq/:id/quotations', ...strictVendorAuth, requireActiveEnachMandate, multiRfqController.vendorQuote);
router.post('/multi-rfq/:id/quotations/:quotationId/withdraw', ...strictVendorAuth, multiRfqController.vendorWithdraw);
router.post('/multi-rfq/:id/quotations/:quotationId/requote/decline', ...strictVendorAuth, multiRfqController.vendorDeclineRequote);

router.put('/auth/bank-details', ...strictVendorAuth, authController.updateBankDetails);

// Account Deletion Request Routes
router.get('/account-deletion-request/status', ...strictVendorAuth, accountDeletionController.getVendorDeletionStatus);
router.post('/account-deletion-request', ...strictVendorAuth, accountDeletionController.submitVendorDeletionRequest);
router.post('/account-deletion-request/cancel', ...strictVendorAuth, accountDeletionController.cancelVendorDeletionRequest);

// Business Profile Routes
router.get('/business-profile', ...strictVendorAuth, businessProfileController.getBusinessProfile);
router.post('/business-profile', ...strictVendorAuth, businessProfileController.updateBusinessProfile);
router.put('/business-profile', ...strictVendorAuth, businessProfileController.updateBusinessProfile);
router.post('/business-profile/upload-gst', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadGSTCertificate);
router.get('/registration-documents', ...strictVendorAuth, businessProfileController.getRegistrationDocuments);
router.post('/registration-documents/:key', ...strictVendorAuth, uploadVendorReplacementDoc('file'), businessProfileController.uploadRegistrationDocument);
router.post('/business-profile/upload-msme', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadMSMECertificate);
router.post('/business-profile/upload-identity', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadIdentityProof);
router.post('/business-profile/upload-registration', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadRegistrationProof);
router.post('/business-profile/upload-partnership', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadPartnershipAgreement);
router.post('/business-profile/upload-business-letter', ...strictVendorAuth, uploadDocumentSingle('file'), businessProfileController.uploadBusinessLetter);

// B2B Seller Application Routes
router.get('/b2b-application', ...strictVendorAuth, b2bApplicationController.getB2BApplication);
router.post('/b2b-application', ...strictVendorAuth, b2bApplicationController.submitB2BApplication);
router.post('/b2b-application/upload-document', ...strictVendorAuth, uploadDocumentSingle('file'), b2bApplicationController.uploadB2BGstCertificate);

// Products
router.get('/products', ...vendorAuth, productController.getVendorProducts);
router.get('/brand-requests', ...vendorAuth, productController.getVendorBrandRequests);
router.get('/category-requests', ...vendorAuth, productController.getVendorCategoryRequests);
router.post('/products/bulk', ...vendorAuth, requireActiveEnachMandate, productController.createBulkProducts);
router.get('/products/:id', ...vendorAuth, validate(productIdParamSchema, 'params'), productController.getVendorProductById);
router.post('/products', ...vendorAuth, requireActiveEnachMandate, validate(createProductSchema), productController.createProduct);
router.put('/products/:id', ...vendorAuth, requireActiveEnachMandate, validate(productIdParamSchema, 'params'), validate(updateProductSchema), productController.updateProduct);
router.delete('/products/:id', ...vendorAuth, validate(productIdParamSchema, 'params'), productController.deleteProduct);
router.patch('/stock/:productId', ...vendorAuth, requireActiveEnachMandate, productController.updateStock);

// Managed Vendor Commercial Price Negotiation
router.get('/products/:productId/negotiation', ...vendorAuth, productNegotiationController.getVendorNegotiation);
router.post('/products/:productId/negotiation/counter-offer', ...vendorAuth, productNegotiationController.submitVendorCounterOffer);
router.post('/products/:productId/negotiation/accept', ...vendorAuth, productNegotiationController.acceptAdminOffer);
router.post('/products/:productId/negotiation/reject', ...vendorAuth, productNegotiationController.rejectAdminOffer);

// Orders
import * as invoiceController from '../../../controllers/invoice.controller.js';
router.get('/orders', ...vendorAuth, orderController.getVendorOrders);
router.post('/orders/bulk', ...vendorAuth, requireActiveEnachMandate, orderController.createBulkOrders);
router.get('/orders/:id/invoice', ...vendorAuth, invoiceController.getVendorInvoice);
router.get('/orders/:id/invoice/pdf', ...vendorAuth, invoiceController.downloadVendorInvoicePdf);
router.get('/invoices', ...vendorAuth, invoiceController.getVendorInvoices);
router.get('/invoices/:id', ...vendorAuth, invoiceController.getVendorInvoice);
router.get('/invoices/:id/pdf', ...vendorAuth, invoiceController.downloadVendorInvoicePdf);
router.get('/orders/:id', ...vendorAuth, orderController.getVendorOrderById);
router.patch('/orders/:id/status', ...vendorAuth, requireActiveEnachMandate, orderController.updateOrderStatus);
router.post('/orders/:id/shiprocket-shipment', ...vendorAuth, orderController.createShiprocketShipment);

// Customers
router.get('/customers', ...strictVendorAuth, customerController.getVendorCustomers);
router.get('/customers/:id', ...strictVendorAuth, customerController.getVendorCustomerById);

// Chat
router.get('/chat/threads', ...strictVendorAuth, chatController.getVendorChatThreads);
router.get('/chat/threads/:id/messages', ...strictVendorAuth, chatController.getVendorChatMessages);
router.post('/chat/threads/:id/messages', ...strictVendorAuth, chatLimiter, chatController.sendVendorChatMessage);
router.patch('/chat/threads/:id/read', ...strictVendorAuth, chatController.markVendorChatRead);
router.patch('/chat/threads/:id/status', ...strictVendorAuth, chatController.updateVendorChatStatus);
router.post('/chat/threads/:id/report', ...strictVendorAuth, chatController.reportVendorChatMessage);
router.post('/chat/threads/:id/block', ...strictVendorAuth, chatController.toggleBlockVendorChat);
router.post('/chat/threads/:id/mute', ...strictVendorAuth, chatController.toggleMuteVendorChat);
router.get('/chat/threads/:id/proposal', ...strictVendorAuth, chatController.getVendorProposal);
router.post('/chat/threads/:id/proposal', ...strictVendorAuth, chatController.createVendorProposal);
router.patch('/chat/threads/:id/proposal/:proposalId/cancel', ...strictVendorAuth, chatController.cancelVendorProposal);

// Documents
router.get('/documents', ...strictVendorAuth, documentController.getVendorDocuments);
router.post('/documents', ...strictVendorAuth, uploadDocumentSingle('file'), documentController.createVendorDocument);
router.get('/store-profile', ...vendorAuth, storeProfileController.getStoreProfile);
router.put('/store-profile', ...vendorAuth, storeProfileController.updateStoreProfile);
router.put('/documents/:id', ...strictVendorAuth, uploadDocumentSingle('file'), documentController.replaceVendorDocument);
router.delete('/documents/:id', ...strictVendorAuth, documentController.deleteVendorDocument);

// Notifications
router.get('/notifications', ...strictVendorAuth, notificationController.getVendorNotifications);
router.put('/notifications/:id/read', ...strictVendorAuth, notificationController.markVendorNotificationAsRead);
router.put('/notifications/read-all', ...strictVendorAuth, notificationController.markAllVendorNotificationsAsRead);
router.delete('/notifications/:id', ...strictVendorAuth, notificationController.deleteVendorNotification);

// Inventory reports
router.get('/inventory/reports', ...strictVendorAuth, inventoryController.getInventoryReport);

// Performance metrics
router.get('/performance/metrics', ...strictVendorAuth, performanceController.getPerformanceMetrics);

// Analytics
router.get('/analytics/overview', ...strictVendorAuth, analyticsController.getAnalyticsOverview);

// Earnings
router.get('/earnings', ...strictVendorAuth, orderController.getEarnings);

// Finance & Wallet
import * as financeController from '../controllers/finance.controller.js';
router.get('/finance/wallet', ...strictVendorAuth, financeController.getWalletSummary);
router.get('/finance/transactions', ...strictVendorAuth, financeController.getTransactions);
router.get('/finance/withdrawals', ...strictVendorAuth, financeController.getWithdrawals);
router.post('/finance/withdrawals', ...strictVendorAuth, financeController.createWithdrawal);
router.get('/finance/bank-details', ...strictVendorAuth, financeController.getBankDetails);
// Several payout accounts (one preferred)
router.get('/bank-accounts', ...strictVendorAuth, bankAccountController.listBankAccounts);
router.post('/bank-accounts', ...strictVendorAuth, bankAccountController.createBankAccount);
router.put('/bank-accounts/:id', ...strictVendorAuth, bankAccountController.editBankAccount);
router.patch('/bank-accounts/:id/preferred', ...strictVendorAuth, bankAccountController.makePreferredBankAccount);
router.delete('/bank-accounts/:id', ...strictVendorAuth, bankAccountController.deleteBankAccount);
router.put('/finance/bank-details', ...strictVendorAuth, financeController.updateBankDetails);

// Return requests
router.get('/return-requests', ...strictVendorAuth, returnController.getVendorReturnRequests);
router.get('/return-requests/:id', ...strictVendorAuth, returnController.getVendorReturnRequestById);
router.patch('/return-requests/:id/status', ...strictVendorAuth, returnController.updateVendorReturnRequestStatus);

// Product reviews
router.get('/reviews', ...strictVendorAuth, reviewController.getVendorReviews);
router.patch('/reviews/:id/status', ...strictVendorAuth, reviewController.updateVendorReviewStatus);
router.patch('/reviews/:id/response', ...strictVendorAuth, reviewController.addVendorReviewResponse);

// Shipping management
router.post('/shipping/serviceability', ...strictVendorAuth, shippingController.checkServiceability);
router.get('/shipping/zones', ...strictVendorAuth, shippingController.getShippingZones);
router.post('/shipping/zones', ...strictVendorAuth, shippingController.createShippingZone);
router.put('/shipping/zones/:id', ...strictVendorAuth, shippingController.updateShippingZone);
router.delete('/shipping/zones/:id', ...strictVendorAuth, shippingController.deleteShippingZone);
router.get('/shipping/rates', ...strictVendorAuth, shippingController.getShippingRates);
router.post('/shipping/rates', ...strictVendorAuth, shippingController.createShippingRate);
router.put('/shipping/rates/:id', ...strictVendorAuth, shippingController.updateShippingRate);
router.delete('/shipping/rates/:id', ...strictVendorAuth, shippingController.deleteShippingRate);

// Uploads (Cloudinary via temp local multer upload)
router.post('/uploads/image', ...vendorAuth, uploadSingle('image'), uploadController.uploadImage);
router.post('/uploads/images', ...vendorAuth, uploadMultiple('images', 8), uploadController.uploadImages);

// RFQ routes (protected Vendor)
import * as vendorRfqController from '../controllers/vendorRfq.controller.js';

// Consumer RFQ (customers -> this vendor's own products)
import * as vendorConsumerRfq from '../controllers/consumerRfq.controller.js';
import * as crv from '../../user/validators/consumerRfq.validator.js';
const crfqId = validate(crv.idParamSchema, 'params');
router.get('/consumer-rfq', ...strictVendorAuth, validate(crv.listQuerySchema, 'query'), vendorConsumerRfq.list);
router.get('/consumer-rfq/:id', ...strictVendorAuth, crfqId, vendorConsumerRfq.detail);
router.post('/consumer-rfq/:id/quote', ...strictVendorAuth, requireActiveEnachMandate, crfqId, validate(crv.quoteSchema), vendorConsumerRfq.quote);
router.post('/consumer-rfq/:id/accept-offer', ...strictVendorAuth, requireActiveEnachMandate, crfqId, validate(crv.noteSchema), vendorConsumerRfq.acceptOffer);
router.post('/consumer-rfq/:id/reject', ...strictVendorAuth, crfqId, validate(crv.noteSchema), vendorConsumerRfq.reject);
router.post('/consumer-rfq/:id/message', ...strictVendorAuth, crfqId, validate(crv.messageSchema), vendorConsumerRfq.message);
import * as vendorDirectRfqController from '../controllers/vendorDirectRfq.controller.js';

router.get('/rfq', ...strictVendorAuth, vendorRfqController.getVendorRFQs);
router.post('/rfq/upload', ...strictVendorAuth, uploadDocumentSingle('file'), vendorRfqController.uploadAttachment);
router.post('/rfq/:id/quote', ...strictVendorAuth, requireActiveEnachMandate, vendorRfqController.vendorSendQuote);
router.post('/rfq/:id/reject', ...strictVendorAuth, vendorRfqController.vendorRejectRFQ);
router.post('/rfq/:id/message', ...strictVendorAuth, vendorRfqController.sendVendorNegotiationMessage);

// Direct RFQ routes
router.get('/direct-rfq', ...strictVendorAuth, vendorDirectRfqController.getVendorDirectRFQs);
router.get('/direct-rfq/:id', ...strictVendorAuth, vendorDirectRfqController.getVendorDirectRFQDetail);
router.post('/direct-rfq/:id/message', ...strictVendorAuth, vendorDirectRfqController.sendDirectMessage);

// Purchase Orders (B2B)
import * as vendorB2BController from '../controllers/vendorB2B.controller.js';
router.get('/b2b/settings', ...strictVendorAuth, vendorB2BController.getSettings);
router.put('/b2b/settings', ...strictVendorAuth, vendorB2BController.updateSettings);
router.get('/b2b/analytics', ...strictVendorAuth, vendorB2BController.getAnalytics);
router.get('/b2b/purchase-orders', ...strictVendorAuth, vendorPurchaseOrderController.getVendorPurchaseOrders);
router.get('/b2b/purchase-orders/:id', ...strictVendorAuth, vendorPurchaseOrderController.getVendorPurchaseOrderById);

// Product Enquiry routes (protected Vendor)
import * as vendorEnquiryController from '../controllers/productEnquiry.controller.js';
router.get('/enquiries', ...strictVendorAuth, vendorEnquiryController.getVendorEnquiries);
router.put('/enquiries/:id/reply', ...strictVendorAuth, vendorEnquiryController.replyToEnquiry);

// Product Requests (protected Vendor)
import * as vendorProductRequestController from '../controllers/productRequest.controller.js';
router.get('/product-requests', ...strictVendorAuth, vendorProductRequestController.getVendorProductRequests);
router.put('/product-requests/:id/respond', ...strictVendorAuth, vendorProductRequestController.respondToProductRequest);
// --- Vendor Window routes (new) ---
router.post('/product-requests/:id/accept-window', ...strictVendorAuth, requireActiveEnachMandate, vendorProductRequestController.acceptVendorWindow);
router.post('/product-requests/:id/release', ...strictVendorAuth, vendorProductRequestController.releaseRequest);
router.post('/product-requests/:id/submit-quotation', ...strictVendorAuth, requireActiveEnachMandate, vendorProductRequestController.submitQuotation);
router.post('/product-requests/:id/fulfill', ...strictVendorAuth, vendorProductRequestController.markFulfilled);
router.post('/product-requests/:id/request-extension', ...strictVendorAuth, vendorProductRequestController.requestExtension);
router.post('/product-requests/:id/chat/initiate', ...strictVendorAuth, chatController.initiateProductRequestChat);
// --- SourceNow Transaction Box ---
import * as sourceNowTx from '../../../controllers/sourceNowTransaction.controller.js';
router.post('/product-requests/:id/proposals', ...strictVendorAuth, requireActiveEnachMandate, vendorProductRequestController.submitQuotation);
router.get('/product-requests/:id/transaction', ...strictVendorAuth, sourceNowTx.vendorGetTransaction);
router.post('/product-requests/:id/transaction/confirm', ...strictVendorAuth, requireActiveEnachMandate, sourceNowTx.vendorConfirmTransaction);
router.post('/product-requests/:id/transaction/cancel', ...strictVendorAuth, sourceNowTx.vendorCancel);
router.post('/product-requests/:id/transaction/cancellation-response', ...strictVendorAuth, sourceNowTx.vendorCancellationResponse);
router.post('/product-requests/:id/transaction/dispute', ...strictVendorAuth, sourceNowTx.vendorDispute);

// Managed Vendor Chat with Admin
import * as managedVendorChatController from '../controllers/managedVendorChat.controller.js';
// Support tickets to PLE
import vendorSupport from '../controllers/vendorSupport.controller.js';
router.get('/support/ticket-types', ...strictVendorAuth, vendorSupport.ticketTypes);
router.get('/support/tickets', ...strictVendorAuth, vendorSupport.listMine);
router.post('/support/tickets', ...strictVendorAuth, vendorSupport.create);
router.get('/support/tickets/:id', ...strictVendorAuth, vendorSupport.detail);
router.post('/support/tickets/:id/messages', ...strictVendorAuth, vendorSupport.reply);
router.patch('/support/tickets/:id/status', ...strictVendorAuth, vendorSupport.setStatus);

router.get('/admin-chat/thread', ...strictVendorAuth, managedVendorChatController.getManagedVendorThread);
router.get('/admin-chat/messages', ...strictVendorAuth, managedVendorChatController.getManagedVendorMessages);
router.post('/admin-chat/messages', ...strictVendorAuth, managedVendorChatController.sendManagedVendorMessage);
router.patch('/admin-chat/read', ...strictVendorAuth, managedVendorChatController.markManagedVendorThreadRead);

// GST Settings routes
import gstSettingsRoutes from './gstSettings.routes.js';
import * as multiRfqController from '../../../controllers/multiRfq.controller.js';
import * as sellerSales from '../../../controllers/sellerSales.controller.js';
import * as qmfDirectorController from '../controllers/qmfDirector.controller.js';
import * as enachController from '../controllers/enach.controller.js';
import * as qmfoController from '../controllers/qmfo.controller.js';
router.use('/gst-settings', gstSettingsRoutes);

// e-NACH Mandate Setup (Phase 2 - Razorpay)
router.get('/enach/mandate', ...strictVendorAuth, enachController.getMyEnachMandate);
router.post('/enach/mandate/setup', ...strictVendorAuth, enachController.setupMyEnachMandate);
router.post('/enach/mandate/verify', ...strictVendorAuth, enachController.verifyMyEnachMandate);
router.post('/enach/webhook', enachController.razorpayEnachWebhook);

// Consolidated QMFO, 7-Day Dispute Window & 3-Month Zero-Interest Instalments (Phases 3-5)
router.get('/qmf/orders', ...strictVendorAuth, qmfoController.listMyQmfos);
router.get('/qmf/sales-dashboard', ...strictVendorAuth, qmfoController.getMyDynamicBillingDashboard);
router.get('/qmf/orders/:qmfoId', ...strictVendorAuth, qmfoController.getMyQmfoDetail);
router.get('/qmf/orders/:qmfoId/pdf', ...strictVendorAuth, qmfoController.downloadMyQmfoPdf);
router.post('/qmf/orders/:qmfoId/accept', ...strictVendorAuth, qmfoController.acceptMyQmfo);
router.post('/qmf/orders/:qmfoId/nil-declaration', ...strictVendorAuth, qmfoController.submitMyNilQmfDeclaration);
router.post('/qmf/orders/:qmfoId/dispute', ...strictVendorAuth, qmfoController.raiseQmfoDispute);
router.post('/qmf/orders/:qmfoId/instalments/opt-in', ...strictVendorAuth, qmfoController.acceptZeroInterestInstalments);
router.post('/qmf/orders/:qmfoId/emi/apply', ...strictVendorAuth, qmfoController.applyMyQmfoEmi);
router.post('/qmf/orders/:qmfoId/emi/accept', ...strictVendorAuth, qmfoController.acceptMyApprovedEmi);
router.post('/qmf/orders/:qmfoId/appeal', ...strictVendorAuth, qmfoController.submitMyBillAppeal);
router.post('/qmf/orders/:qmfoId/counteroffer/respond', ...strictVendorAuth, qmfoController.respondToMyCounteroffer);
router.get('/qmf/payments', ...strictVendorAuth, qmfoController.listMyQmfPayments);
router.post('/qmf/payments', ...strictVendorAuth, qmfoController.recordMyQmfPayment);

// ─── QARPS (B2B Quantitative Assessment, Return & Packing System) ───────────
import * as qarpsController from '../../shared/controllers/qarps.controller.js';
router.get('/qarps/orders/:orderId', ...strictVendorAuth, qarpsController.getOrActivateOrderQarps);
router.post('/qarps/orders/:orderId/declare-codes', ...strictVendorAuth, qarpsController.declareCodesHandler);
router.post('/qarps/orders/:orderId/pack-item', ...strictVendorAuth, qarpsController.confirmItemPackedHandler);
router.post('/qarps/orders/:orderId/pack-crate-bulk', ...strictVendorAuth, qarpsController.confirmCrateBulkPackedHandler);
router.post('/qarps/orders/:orderId/report-missing', ...strictVendorAuth, qarpsController.reportItemMissingHandler);
router.post('/qarps/orders/:orderId/complete-packing', ...strictVendorAuth, qarpsController.completePackingHandler);
router.patch('/qarps/orders/:orderId/shipping1', ...strictVendorAuth, qarpsController.updateShipping1Handler);
router.post('/qarps/orders/:orderId/returns/:requestId/approve-replacement', ...strictVendorAuth, qarpsController.approveReplacementHandler);
router.post('/qarps/orders/:orderId/returns/:requestId/physical-receipt', ...strictVendorAuth, qarpsController.recordReturnReceiptHandler);
router.post('/qarps/orders/:orderId/returns/:requestId/objection', ...strictVendorAuth, qarpsController.submitSellerObjectionHandler);
router.post('/qarps/orders/:orderId/disputes', ...strictVendorAuth, qarpsController.openDisputeHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/messages', ...strictVendorAuth, qarpsController.postDisputeMessageHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/nudge', ...strictVendorAuth, qarpsController.issueNudgeHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/pay', ...strictVendorAuth, qarpsController.payDisputeChargesHandler);

// ─── Dedicated B2C Return, Refund & Replacement System ──────────────────────
import * as b2cReturnController from '../../shared/controllers/b2cReturn.controller.js';
router.post('/b2c-returns/orders/:orderId/pre-dispatch-evidence', ...strictVendorAuth, b2cReturnController.uploadPreDispatchEvidenceHandler);
router.get('/b2c-returns', ...strictVendorAuth, b2cReturnController.listSellerB2cReturnsHandler);
router.post('/b2c-returns/:requestId/confirm-receipt', ...strictVendorAuth, b2cReturnController.confirmSellerReturnReceiptHandler);
router.post('/b2c-returns/:requestId/dispute', ...strictVendorAuth, b2cReturnController.submitSellerDisputeHandler);

// ─── Vendor Payout & Settlement System (7-Day + 72-Hour Automated) ─────────
import * as vendorPayoutController from '../../shared/controllers/vendorPayout.controller.js';
router.get('/payouts', ...strictVendorAuth, vendorPayoutController.getVendorPayoutsHandler);

// ─── Unified 9-Step Product Listing System (Catalogue -> Child SKU -> Offer) ──
import * as listingController from '../../shared/controllers/productListing.controller.js';
router.get('/listings/master-data', ...strictVendorAuth, listingController.getListingMasterDataHandler);
router.get('/listings/catalogue/search', ...strictVendorAuth, listingController.searchCatalogueHandler);
router.post('/listings/catalogue', ...strictVendorAuth, listingController.createCatalogueProductHandler);
router.post('/listings/catalogue/:catalogueProductId/skus', ...strictVendorAuth, listingController.createChildSkuHandler);
router.get('/listings/allotments', ...strictVendorAuth, listingController.listMyAllotmentsHandler);
router.post('/listings/allotments', ...strictVendorAuth, listingController.requestAllotmentHandler);
router.get('/listings/offers', ...strictVendorAuth, listingController.listMyListingsHandler);
router.post('/listings/offers/draft', ...strictVendorAuth, listingController.saveListingDraftHandler);
router.put('/listings/offers/:offerId/draft', ...strictVendorAuth, listingController.saveListingDraftHandler);
router.post('/listings/offers/:offerId/submit', ...strictVendorAuth, listingController.submitListingHandler);
router.get('/listings/revisions', ...strictVendorAuth, listingController.getMyListingRevisionsHandler);

// ─── Unified BAS & CAS Brand/Category Applications ──────────────────────────
import * as basCasController from '../../shared/controllers/basCasRegistry.controller.js';
router.get('/bas-cas/check-brand', ...strictVendorAuth, basCasController.checkBrandDuplicateHandler);
router.get('/bas-cas/parent-categories', ...strictVendorAuth, basCasController.getApprovedParentCategoriesHandler);
router.get('/bas-cas/applications', ...strictVendorAuth, basCasController.listMyBasCasApplicationsHandler);
router.post('/bas-cas/applications/bas', ...strictVendorAuth, basCasController.submitBasApplicationHandler);
router.post('/bas-cas/applications/cas', ...strictVendorAuth, basCasController.submitCasApplicationHandler);
router.post('/bas-cas/applications/:applicationId/withdraw', ...strictVendorAuth, basCasController.withdrawBasCasApplicationHandler);
router.post('/bas-cas/applications/:applicationId/loa', ...strictVendorAuth, basCasController.uploadMissingLoaHandler);

// QMF Turnover Classification & Linked-Director Authorisation Controls (Phase 1)
router.get('/qmf/turnover', ...strictVendorAuth, qmfDirectorController.getTurnoverClassification);
router.put('/qmf/turnover', ...strictVendorAuth, qmfDirectorController.declareTurnoverClassification);
router.get('/directors', ...strictVendorAuth, qmfDirectorController.getDirectors);
router.get('/directors/principals', ...strictVendorAuth, qmfDirectorController.getVerifiedPrincipals);
router.get('/directors/audit-log', ...strictVendorAuth, qmfDirectorController.getDirectorAuditHistory);
router.post('/directors/add', ...strictVendorAuth, qmfDirectorController.addLinkedDirector);
router.post('/directors/:recordId/verify-otp', ...strictVendorAuth, qmfDirectorController.verifyLinkedDirectorOtp);
router.post('/directors/:outgoingRecordId/replace', ...strictVendorAuth, qmfDirectorController.replaceDirector);
router.post('/directors/:replacementRecordId/complete-replacement', ...strictVendorAuth, qmfDirectorController.finalizeDirectorReplacement);
router.post('/directors/:recordId/deactivate', ...strictVendorAuth, qmfDirectorController.deactivateVendorDirector);

export default router;

