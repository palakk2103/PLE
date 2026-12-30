import { Router } from 'express';
import { getSpendingSummary } from '../../../services/b2bSpendingLimit.service.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import * as authController from '../controllers/auth.controller.js';
import * as phoneController from '../controllers/phoneVerification.controller.js';
import * as addressController from '../controllers/address.controller.js';
import * as wishlistController from '../controllers/wishlist.controller.js';
import * as reviewController from '../controllers/review.controller.js';
import * as orderController from '../controllers/order.controller.js';
import * as notificationController from '../controllers/notification.controller.js';
import * as walletController from '../controllers/wallet.controller.js';
import * as paymentController from '../controllers/payment.controller.js';
import * as accountDeletionController from '../controllers/accountDeletion.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, enforceAccountStatus } from '../../../middlewares/authorize.js';
import { blockPendingDeletion } from '../../../middlewares/blockPendingDeletion.js';
import { authLimiter, otpLimiter, chatLimiter } from '../../../middlewares/rateLimiter.js';
import { requireEmployeePermission } from '../../../services/b2bPermissions.service.js';
import { validate } from '../../../middlewares/validate.js';
import { uploadSingle, uploadMultiple, uploadDocumentSingle, uploadDocumentOrPhotoSingle } from '../../../middlewares/upload.js';
import {
    registerSchema,
    loginSchema,
    otpSchema,
    resendOtpSchema,
    refreshTokenSchema,
    logoutSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema,
    updateProfileSchema,
    changePasswordSchema,
} from '../validators/auth.validator.js';
import {
    createAddressSchema,
    updateAddressSchema,
} from '../validators/address.validator.js';
import { placeOrderSchema, createReturnRequestSchema } from '../validators/order.validator.js';

import * as twoFactorController from '../../../controllers/twoFactor.controller.js';

const router = Router();
const customerAuth = [authenticate, authorize('customer', 'b2bAdmin', 'b2bEmployee'), enforceAccountStatus];

// 2FA routes
router.get('/auth/2fa/status', ...customerAuth, twoFactorController.get2FAStatus);
router.post('/auth/2fa/enable', ...customerAuth, twoFactorController.initiateEnable2FA);
router.post('/auth/2fa/verify-enable', ...customerAuth, twoFactorController.verifyEnable2FA);
router.post('/auth/2fa/disable', ...customerAuth, twoFactorController.disable2FA);
router.post('/auth/2fa/verify-login', twoFactorController.verifyLogin2FA);
router.post('/auth/2fa/resend', twoFactorController.resendLogin2FAOtp);

// Auth routes
router.post('/auth/register', authLimiter, validate(registerSchema), authController.register);
// Legacy (the web app uses /b2b-user/auth/register). Rate-limited: it accepts a public file upload.
router.post('/auth/register-b2b', authLimiter, uploadDocumentSingle('gstCertificate'), authController.registerB2B);
router.post('/auth/verify-otp', validate(otpSchema), authController.verifyOTP);
router.post('/auth/resend-otp', otpLimiter, validate(resendOtpSchema), authController.resendOTP);
router.post('/auth/forgot-password', authLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/auth/verify-reset-otp', authLimiter, validate(verifyResetOtpSchema), authController.verifyResetOTP);
router.post('/auth/reset-password', authLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/auth/login', authLimiter, validate(loginSchema), authController.login);
router.post('/auth/refresh', validate(refreshTokenSchema), authController.refresh);
router.post('/auth/logout', validate(logoutSchema), authController.logout);
router.get('/auth/profile', ...customerAuth, authController.getProfile);
router.get('/auth/phone/status', ...customerAuth, phoneController.getPhoneStatus);
router.post('/auth/phone/send-otp', ...customerAuth, otpLimiter, phoneController.sendPhoneOtp);
router.post('/auth/phone/verify', ...customerAuth, authLimiter, phoneController.verifyPhoneOtp);
router.put('/auth/profile', ...customerAuth, validate(updateProfileSchema), authController.updateProfile);
router.post('/auth/profile/verify-otp', ...customerAuth, authController.verifyProfileOTP);
router.post('/auth/profile/resend-otp', ...customerAuth, authController.resendProfileOTP);
router.post('/auth/profile/avatar', ...customerAuth, uploadSingle('avatar'), authController.uploadProfileAvatar);
router.post('/auth/change-password/request-otp', ...customerAuth, otpLimiter, validate(changePasswordSchema), authController.requestPasswordChangeOTP);
router.post('/auth/change-password', ...customerAuth, validate(changePasswordSchema), authController.changePassword);

// Account Deletion Request routes (protected)
router.get('/account-deletion-request/status', ...customerAuth, accountDeletionController.getCustomerDeletionStatus);
router.post('/account-deletion-request', ...customerAuth, accountDeletionController.submitCustomerDeletionRequest);
router.post('/account-deletion-request/cancel', ...customerAuth, accountDeletionController.cancelCustomerDeletionRequest);

// Address routes (protected)
router.get('/addresses', ...customerAuth, addressController.getAddresses);
router.post('/addresses', ...customerAuth, validate(createAddressSchema), addressController.addAddress);
router.put('/addresses/:id', ...customerAuth, validate(updateAddressSchema), addressController.updateAddress);
router.delete('/addresses/:id', ...customerAuth, addressController.deleteAddress);
router.patch('/addresses/:id/default', ...customerAuth, addressController.setDefaultAddress);

// Wishlist routes (protected)
router.get('/wishlist', ...customerAuth, wishlistController.getWishlist);
router.post('/wishlist', ...customerAuth, wishlistController.addToWishlist);
router.delete('/wishlist/:productId', ...customerAuth, wishlistController.removeFromWishlist);



// Review routes
router.get('/reviews/product/:productId', reviewController.getProductReviews);
router.get('/reviews/eligibility/:productId', ...customerAuth, reviewController.getReviewEligibility);
router.post('/reviews/images', ...customerAuth, uploadMultiple('images', reviewController.MAX_REVIEW_IMAGES), reviewController.uploadReviewImages);
router.post('/reviews', ...customerAuth, reviewController.addReview);
router.post('/reviews/:id/helpful', reviewController.voteHelpful);

// Order routes
router.post('/orders', ...customerAuth, blockPendingDeletion, requireEmployeePermission('purchasing'), validate(placeOrderSchema), orderController.placeOrder);
router.get('/orders', ...customerAuth, orderController.getUserOrders);
router.get('/orders/:id', ...customerAuth, orderController.getOrderDetail);
router.patch('/orders/:id/cancel', ...customerAuth, orderController.cancelOrder);
router.post('/orders/:id/returns', ...customerAuth, validate(createReturnRequestSchema), orderController.createReturnRequest);
router.get('/returns', ...customerAuth, orderController.getUserReturnRequests);
router.get('/returns/:id', ...customerAuth, orderController.getUserReturnRequestById);

// Invoice routes
import * as invoiceController from '../../../controllers/invoice.controller.js';
router.get('/orders/:id/invoice', ...customerAuth, invoiceController.getUserInvoice);
router.get('/orders/:id/invoice/pdf', ...customerAuth, invoiceController.downloadUserInvoicePdf);
router.get('/invoices', ...customerAuth, invoiceController.getUserInvoices);
router.get('/invoices/:id', ...customerAuth, invoiceController.getUserInvoice);
router.get('/invoices/:id/pdf', ...customerAuth, invoiceController.downloadUserInvoicePdf);

// Payment routes
router.get('/spending-limits', ...customerAuth, async (req, res, next) => {
    try {
        const summary = await getSpendingSummary(req.user.id);
        res.status(200).json(new ApiResponse(200, summary, 'Spending limits.'));
    } catch (err) { next(err); }
});
router.post('/payments/verify', ...customerAuth, paymentController.verifyPayment);
router.post('/payments/cancel', ...customerAuth, paymentController.cancelPayment);
router.post('/payments/retry', ...customerAuth, blockPendingDeletion, requireEmployeePermission('purchasing'), paymentController.retryPayment);

// Loyalty routes
import * as loyaltyController from '../controllers/loyalty.controller.js';
router.get('/loyalty/balance', ...customerAuth, loyaltyController.getBalance);
router.get('/loyalty/history', ...customerAuth, loyaltyController.getHistory);
router.post('/loyalty/validate-redemption', ...customerAuth, loyaltyController.validateRedemption);
router.get('/loyalty/config', loyaltyController.getConfig);

// Notification routes (protected)
router.get('/notifications', ...customerAuth, notificationController.getUserNotifications);
router.put('/notifications/:id/read', ...customerAuth, notificationController.markUserNotificationAsRead);
router.put('/notifications/read-all', ...customerAuth, notificationController.markAllUserNotificationsAsRead);
router.delete('/notifications/:id', ...customerAuth, notificationController.deleteUserNotification);

// RFQ routes (protected B2B/Customer)
import * as rfqController from '../controllers/rfq.controller.js';
router.post('/rfq', ...customerAuth, rfqController.createRFQ);
router.post('/rfq/upload', ...customerAuth, uploadDocumentOrPhotoSingle('file'), rfqController.uploadAttachment);
router.get('/rfq', ...customerAuth, rfqController.getBuyerRFQs);
router.get('/rfq/:id', ...customerAuth, rfqController.getRFQDetail);
router.post('/rfq/:id/counter', ...customerAuth, rfqController.buyerCounterOffer);
router.post('/rfq/:id/accept', ...customerAuth, blockPendingDeletion, rfqController.buyerAcceptQuote);
router.post('/rfq/:id/reject', ...customerAuth, rfqController.buyerRejectQuote);

// Consumer RFQ (customer -> Admin/Vendor product owner). Customers only.
import * as consumerRfqController from '../controllers/consumerRfq.controller.js';
import * as crv from '../validators/consumerRfq.validator.js';
const consumerRfqAuth = [authenticate, authorize('customer'), enforceAccountStatus];
const rfqId = validate(crv.idParamSchema, 'params');
router.post('/consumer-rfq', ...consumerRfqAuth, validate(crv.createConsumerRfqSchema), consumerRfqController.create);
router.get('/consumer-rfq', ...consumerRfqAuth, validate(crv.listQuerySchema, 'query'), consumerRfqController.list);
router.get('/consumer-rfq/:id', ...consumerRfqAuth, rfqId, consumerRfqController.detail);
router.post('/consumer-rfq/:id/counter', ...consumerRfqAuth, rfqId, validate(crv.counterSchema), consumerRfqController.counter);
router.post('/consumer-rfq/:id/message', ...consumerRfqAuth, rfqId, validate(crv.messageSchema), consumerRfqController.message);
router.post('/consumer-rfq/:id/accept', ...consumerRfqAuth, blockPendingDeletion, rfqId, validate(crv.acceptSchema), consumerRfqController.accept);
router.post('/consumer-rfq/:id/convert', ...consumerRfqAuth, blockPendingDeletion, rfqId, validate(crv.acceptSchema), consumerRfqController.convert);
router.post('/consumer-rfq/:id/reject', ...consumerRfqAuth, rfqId, validate(crv.noteSchema), consumerRfqController.reject);

// Product Enquiry routes
import * as enquiryController from '../controllers/productEnquiry.controller.js';
router.post('/enquiries', ...customerAuth, enquiryController.createEnquiry);
router.get('/enquiries', ...customerAuth, enquiryController.getMyEnquiries);
router.post('/enquiries/:id/messages', ...customerAuth, enquiryController.addEnquiryMessage);

// Product Request routes
import * as productRequestController from '../../b2bUser/controllers/productRequest.controller.js';
router.post('/product-requests', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.createProductRequest);
router.get('/product-requests', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.getUserProductRequests);
router.get('/product-requests/:id', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.getProductRequestById);
router.post('/product-requests/:id/confirm', ...customerAuth, blockPendingDeletion, requireEmployeePermission('sourceNow'), productRequestController.confirmProductRequestProposal);
// --- Vendor Window quotation response routes (new) ---
router.post('/product-requests/:id/approve-quotation', ...customerAuth, blockPendingDeletion, requireEmployeePermission('sourceNow'), productRequestController.approveQuotation);
router.post('/product-requests/:id/reject-quotation', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.rejectQuotation);
router.post('/product-requests/:id/request-changes', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.requestChanges);
router.post('/product-requests/:id/extension/approve', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.approveExtension);
router.post('/product-requests/:id/extension/reject', ...customerAuth, requireEmployeePermission('sourceNow'), productRequestController.rejectExtension);
// --- SourceNow Transaction Box (mutual confirmation, cancellation, disputes) ---
import * as sourceNowTx from '../../../controllers/sourceNowTransaction.controller.js';
router.get('/product-requests/:id/transaction', ...customerAuth, requireEmployeePermission('sourceNow'), sourceNowTx.customerGetTransaction);
router.post('/product-requests/:id/transaction/confirm', ...customerAuth, blockPendingDeletion, requireEmployeePermission('sourceNow'), sourceNowTx.customerConfirmTransaction);
router.post('/product-requests/:id/transaction/pay', ...customerAuth, blockPendingDeletion, requireEmployeePermission('sourceNow'), sourceNowTx.customerStartPayment);
router.post('/product-requests/:id/transaction/pay/verify', ...customerAuth, requireEmployeePermission('sourceNow'), sourceNowTx.customerVerifyPayment);
router.post('/product-requests/:id/transaction/cancel', ...customerAuth, requireEmployeePermission('sourceNow'), sourceNowTx.customerCancel);
router.post('/product-requests/:id/transaction/cancellation-response', ...customerAuth, requireEmployeePermission('sourceNow'), sourceNowTx.customerCancellationResponse);
router.post('/product-requests/:id/transaction/dispute', ...customerAuth, requireEmployeePermission('sourceNow'), sourceNowTx.customerDispute);

// Chat routes (protected)
import * as customerChatController from '../controllers/customerChat.controller.js';
router.post('/chat/vendor/initiate', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.initiateVendorChat);
router.post('/chat/vendor/enquire', ...customerAuth, requireEmployeePermission('shopChats'), chatLimiter, customerChatController.startProductEnquiryChat);
router.get('/chat/vendor/threads', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.getCustomerChatThreads);
router.get('/chat/vendor/threads/:id/messages', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.getCustomerChatMessages);
router.post('/chat/vendor/threads/:id/messages', ...customerAuth, requireEmployeePermission('shopChats'), chatLimiter, customerChatController.sendCustomerChatMessage);
router.patch('/chat/vendor/threads/:id/read', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.markCustomerChatRead);
router.post('/chat/vendor/threads/:id/report', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.reportCustomerChatMessage);
router.post('/chat/vendor/threads/:id/block', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.toggleBlockCustomerChat);
router.post('/chat/vendor/threads/:id/mute', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.toggleMuteCustomerChat);
router.patch('/chat/vendor/threads/:id/status', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.updateCustomerChatStatus);
router.get('/chat/vendor/threads/:id/proposal', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.getCustomerProposal);
router.post('/chat/vendor/threads/:id/proposal/:proposalId/respond', ...customerAuth, requireEmployeePermission('shopChats'), customerChatController.respondCustomerProposal);
router.post('/chat/vendor/threads/:id/proposal/:proposalId/checkout', ...customerAuth, blockPendingDeletion, requireEmployeePermission('purchasing'), requireEmployeePermission('shopChats'), customerChatController.checkoutCustomerProposal);
// Support Ticket routes (protected)
import * as userSupportController from '../controllers/userSupport.controller.js';
router.get('/support/tickets', ...customerAuth, requireEmployeePermission('supportDesk'), userSupportController.getMyTickets);
router.post('/support/tickets', ...customerAuth, requireEmployeePermission('supportDesk'), userSupportController.createTicket);
router.get('/support/tickets/:id', ...customerAuth, requireEmployeePermission('supportDesk'), userSupportController.getTicketById);
router.post('/support/tickets/:id/messages', ...customerAuth, requireEmployeePermission('supportDesk'), userSupportController.addTicketReply);
router.get('/support/ticket-types', userSupportController.getPublicTicketTypes);

// ─── QARPS (B2B Buyer Assessment Register, Returns, Embedded Disputes) ──────
import * as qarpsController from '../../shared/controllers/qarps.controller.js';
router.get('/qarps/orders/:orderId', ...customerAuth, qarpsController.getOrActivateOrderQarps);
router.post('/qarps/orders/:orderId/returns', ...customerAuth, qarpsController.submitReturnRequestHandler);
router.post('/qarps/orders/:orderId/disputes', ...customerAuth, qarpsController.openDisputeHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/messages', ...customerAuth, qarpsController.postDisputeMessageHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/nudge', ...customerAuth, qarpsController.issueNudgeHandler);
router.post('/qarps/orders/:orderId/disputes/:disputeId/pay', ...customerAuth, qarpsController.payDisputeChargesHandler);

// ─── Dedicated B2C Return, Refund & Replacement System ──────────────────────
import * as b2cReturnController from '../../shared/controllers/b2cReturn.controller.js';
router.get('/b2c-returns', ...customerAuth, b2cReturnController.listCustomerB2cReturnsHandler);
router.get('/b2c-returns/orders/:orderId/eligibility', ...customerAuth, b2cReturnController.getCustomerOrderReturnEligibilityHandler);
router.post('/b2c-returns/orders/:orderId', ...customerAuth, b2cReturnController.submitB2cReturnRequestHandler);

export default router;

