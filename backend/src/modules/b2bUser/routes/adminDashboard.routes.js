import { updatePoSettings } from '../controllers/checkoutPO.controller.js';
import { setProcurementRole } from '../controllers/poRequest.controller.js';
import * as walletRequest from '../controllers/walletRequest.controller.js';
import { getCompanyActivityLogs } from '../controllers/activityLog.controller.js';
import express from 'express';
import { getDashboardOverview } from '../controllers/dashboard.controller.js';
import { 
    getEmployees, 
    createEmployee, 
    updateEmployee, 
    deleteEmployee,
    allotWalletFunds
} from '../controllers/employee.controller.js';
import { 
    getCompanyProfile, 
    updateCompanyProfile, 
    getAdminProfile, 
    updateAdminProfile,
    verifyAdminProfileOTP,
    resendAdminProfileOTP,
    uploadLegalDocument,
    submitDocumentResubmission,
    uploadCompanyLogo,
    removeCompanyLogo,
    requestAdminPasswordChange,
    verifyAdminPasswordChange
} from '../controllers/profile.controller.js';
import * as employeeActivity from '../controllers/employeeActivity.controller.js';
import { requireEmployeePermission } from '../../../services/b2bPermissions.service.js';
import { authLimiter, otpLimiter } from '../../../middlewares/rateLimiter.js';
import * as rfqController from '../controllers/rfq.controller.js';
import * as multiRfq from '../../../controllers/multiRfq.controller.js';
import * as employeePurchase from '../controllers/employeePurchase.controller.js';
import * as companyPO from '../controllers/companyPO.controller.js';
import * as poSignatory from '../controllers/poSignatory.controller.js';
import * as notificationController from '../../user/controllers/notification.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize, rejectDeletedAccount } from '../../../middlewares/authorize.js';
import * as rfqPayment from '../controllers/rfqPayment.controller.js';
import { uploadDocumentSingle, uploadSingle } from '../../../middlewares/upload.js';
import { blockPendingDeletion } from '../../../middlewares/blockPendingDeletion.js';

const router = express.Router();

// Apply authentication and authorization for B2B Admin and Employee
router.use(authenticate, authorize('b2bAdmin', 'b2bEmployee'), rejectDeletedAccount);

const requireAdmin = authorize('b2bAdmin');

// Dashboard
router.get('/dashboard', getDashboardOverview);

// Company Profile (Admin only for editing, both Admin and Employee for viewing)
router.get('/company', getCompanyProfile);
router.put('/company', requireAdmin, updateCompanyProfile);
router.put('/company/legal-document', requireAdmin, uploadDocumentSingle('file'), uploadLegalDocument);
router.post('/company/submit-resubmission', requireAdmin, submitDocumentResubmission);
router.put('/company/logo', requireAdmin, uploadSingle('logo'), uploadCompanyLogo);
router.delete('/company/logo', requireAdmin, removeCompanyLogo);

// Admin Profile (Admin only)
router.get('/profile', requireAdmin, getAdminProfile);
router.put('/profile', requireAdmin, updateAdminProfile);
router.post('/profile/verify-otp', requireAdmin, verifyAdminProfileOTP);
router.post('/profile/resend-otp', requireAdmin, otpLimiter, resendAdminProfileOTP);

// Account Settings: the one password-change workflow for company admins
router.post('/account/change-password', requireAdmin, authLimiter, requestAdminPasswordChange);
router.post('/account/change-password/verify', requireAdmin, authLimiter, verifyAdminPasswordChange);
router.post('/account/change-password/resend-otp', requireAdmin, otpLimiter, resendAdminProfileOTP);

// Employee purchase visibility (Admin only). Registered before the /employees/:id routes.
router.get('/employees/purchases/summary', requireAdmin, employeePurchase.getPurchaseSummary);
router.get('/employees/:id/overview', requireAdmin, employeePurchase.getEmployeeOverview);
router.get('/employees/:id/orders', requireAdmin, employeePurchase.getEmployeeOrders);
router.get('/employees/:id/orders/:orderId', requireAdmin, employeePurchase.getEmployeeOrderDetail);
router.get('/employees/:id/returns', requireAdmin, employeePurchase.getEmployeeReturns);
router.get('/employees/:id/wallet-transactions', requireAdmin, employeePurchase.getEmployeeWalletTransactions);
router.get('/employees/:id/activity', requireAdmin, employeeActivity.getEmployeeActivity);
router.get('/employees/:id/rfqs', requireAdmin, employeeActivity.getEmployeeRFQs);
router.get('/employees/:id/source-now', requireAdmin, employeeActivity.getEmployeeSourceNow);
router.get('/employees/:id/shop-chats', requireAdmin, employeeActivity.getEmployeeShopChats);
router.get('/employees/:id/shop-chats/:threadId/messages', requireAdmin, employeeActivity.getEmployeeShopChatMessages);
router.get('/employees/:id/shop-chats/:threadId/transaction', requireAdmin, employeeActivity.getEmployeeShopChatTransaction);

// Employees (Admin only)
router.get('/employees', requireAdmin, getEmployees);
router.post('/employees', requireAdmin, createEmployee);
router.put('/employees/:id', requireAdmin, updateEmployee);
router.delete('/employees/:id', requireAdmin, deleteEmployee);
router.post('/employees/:id/allot-wallet', requireAdmin, allotWalletFunds);

// Employee wallet top-up requests (Admin only)
router.get('/wallet-requests', requireAdmin, walletRequest.getCompanyWalletRequests);
router.post('/wallet-requests/:id/approve', requireAdmin, walletRequest.approveWalletRequest);
router.post('/wallet-requests/:id/reject', requireAdmin, walletRequest.rejectWalletRequest);

router.get('/activity-logs', requireAdmin, getCompanyActivityLogs);

// Vendors for dropdowns
router.get('/vendors', rfqController.getVendorsForSourcing);

// RFQ Sourcing (employees need the RFQ permission)
router.use('/rfq', requireEmployeePermission('rfq'));
router.get('/rfq', rfqController.getRFQs);
router.get('/rfq/stats', rfqController.getRFQStats);
router.post('/rfq', rfqController.createRFQ);
router.post('/rfq/upload', uploadDocumentSingle('file'), rfqController.uploadAttachment);
router.get('/rfq/:id', rfqController.getRFQDetail);
router.put('/rfq/:id', rfqController.updateRFQ);
router.post('/rfq/:id/submit', rfqController.submitRFQ);
router.post('/rfq/:id/withdraw', rfqController.withdrawRFQ);
router.post('/rfq/:id/message', rfqController.sendDiscussionMessage);
router.post('/rfq/:id/confirm-quote', requireAdmin, blockPendingDeletion, rfqController.confirmQuote);
router.post('/rfq/:id/approve', requireAdmin, blockPendingDeletion, rfqController.confirmQuote);
router.post('/rfq/:id/reject', requireAdmin, rfqController.rejectRFQRecommendation);
router.post('/rfq/:id/request-renegotiation', requireAdmin, rfqController.requestRenegotiation);

// Multi-item RFQ (Procurement Requirements §3): RFQ cart → one master RFQ, per-line routing, per-line awards.
// Online payment of RFQ orders (company admin, who also confirms and awards them).
router.get('/rfq-payments', requireAdmin, rfqPayment.list);
router.post('/rfq-payments', requireAdmin, blockPendingDeletion, rfqPayment.start);
router.post('/rfq-payments/verify', requireAdmin, rfqPayment.verify);

router.use('/rfq-cart', requireEmployeePermission('rfq'));
router.get('/rfq-cart', multiRfq.getCart);
router.post('/rfq-cart/items', multiRfq.addToCart);
router.put('/rfq-cart/items/:productId', multiRfq.updateCartItem);
router.delete('/rfq-cart/items/:productId', multiRfq.removeCartItem);
router.delete('/rfq-cart', multiRfq.clearCart);
router.use('/multi-rfq', requireEmployeePermission('rfq'));
router.get('/multi-rfq', multiRfq.companyList);
router.post('/multi-rfq', multiRfq.submit);
router.get('/multi-rfq/:id', multiRfq.companyDetail);
router.post('/multi-rfq/:id/award', requireAdmin, blockPendingDeletion, multiRfq.award);
router.post('/multi-rfq/:id/close', requireAdmin, multiRfq.close);
router.post('/multi-rfq/:id/quotations/:quotationId/requote', requireAdmin, multiRfq.requestRequote);

// Company PO registry (Admin only). Not the vendor-facing /purchase-orders below.
router.get('/po-signatories', requireAdmin, poSignatory.listSignatories);
router.post('/po-signatories', requireAdmin, poSignatory.createSignatory);
router.get('/po-signatories/:id', requireAdmin, poSignatory.getSignatory);
router.get('/po-signatories/:id/evidence/link', requireAdmin, poSignatory.getEvidenceLink);
router.put('/po-signatories/:id', requireAdmin, poSignatory.updateSignatory);
router.post('/po-signatories/:id/evidence', requireAdmin, uploadDocumentSingle('file'), poSignatory.uploadEvidence);
router.patch('/po-signatories/:id/verification', requireAdmin, poSignatory.setVerificationStatus);
router.post('/po-signatories/:id/revoke', requireAdmin, poSignatory.revokeSignatory);

router.put('/po-settings', requireAdmin, updatePoSettings);
router.put('/employees/:id/procurement-role', requireAdmin, setProcurementRole);
router.get('/company-pos', requireAdmin, companyPO.listCompanyPOs);
router.get('/company-pos/stats', requireAdmin, companyPO.getCompanyPOStats);
router.post('/company-pos', requireAdmin, companyPO.createCompanyPO);
router.get('/company-pos/:id', requireAdmin, companyPO.getCompanyPO);
router.get('/company-pos/:id/documents/:version/link', requireAdmin, companyPO.getPODocumentLink);
router.put('/company-pos/:id', requireAdmin, companyPO.updateCompanyPO);
router.post('/company-pos/:id/document', requireAdmin, uploadDocumentSingle('file'), companyPO.uploadPODocument);
router.get('/company-pos/:id/readiness', requireAdmin, companyPO.checkCompanyPOReadiness);
router.post('/company-pos/:id/activate', requireAdmin, companyPO.activateCompanyPO);
router.post('/company-pos/:id/revoke', requireAdmin, companyPO.revokeCompanyPO);
router.post('/company-pos/:id/close', requireAdmin, companyPO.closeCompanyPO);

// Purchase Orders
router.get('/purchase-orders', rfqController.getPurchaseOrders);
router.get('/purchase-orders/:id', rfqController.getPurchaseOrderDetail);
router.patch('/purchase-orders/:id/pay', requireAdmin, rfqController.payPurchaseOrder);

// Notifications
router.get('/notifications', notificationController.getUserNotifications);
router.put('/notifications/:id/read', notificationController.markUserNotificationAsRead);
router.put('/notifications/read-all', notificationController.markAllUserNotificationsAsRead);
router.delete('/notifications/:id', notificationController.deleteUserNotification);

export default router;
