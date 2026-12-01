import { listCheckoutPOs, getPoSettings, getOrderPoStatus } from '../controllers/checkoutPO.controller.js';
import express from 'express';
import * as poRequest from '../controllers/poRequest.controller.js';
import { uploadDocumentSingle } from '../../../middlewares/upload.js';
import * as walletRequest from '../controllers/walletRequest.controller.js';
import * as directRfqController from '../controllers/directRfq.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize } from '../../../middlewares/authorize.js';

const router = express.Router();

router.use(authenticate, authorize('b2bEmployee', 'b2bAdmin'));

router.get('/checkout-pos', listCheckoutPOs);
router.get('/po-access', poRequest.getPoAccess);
router.get('/po-requests', poRequest.listMyRequests);
router.post('/po-requests', poRequest.createRequest);
router.put('/po-requests/:id', poRequest.updateRequest);
router.post('/po-requests/:id/document', uploadDocumentSingle('file'), poRequest.uploadRequestDocument);
router.post('/po-requests/:id/submit', poRequest.submitRequest);
// Each of these checks the caller's permission itself.
router.get('/po-approvals', poRequest.listApprovals);
router.get('/po-approvals/:id/documents/:version/link', poRequest.getApprovalDocumentLink);
router.post('/po-approvals/:id/decision', poRequest.decideRequest);
router.get('/department-pos', poRequest.listDepartmentPOs);
router.get('/po-settings', getPoSettings);
router.get('/order-po/:orderId', getOrderPoStatus);
router.post('/direct-rfq', directRfqController.createDirectRFQ);
router.get('/direct-rfq', directRfqController.getEmployeeDirectRFQs);
router.get('/direct-rfq/:id', directRfqController.getDirectRFQDetail);

// Wallet top-up requests to the company admin
router.post('/wallet-requests', walletRequest.createWalletRequest);
router.get('/wallet-requests', walletRequest.getMyWalletRequests);
router.post('/wallet-requests/:id/cancel', walletRequest.cancelWalletRequest);
router.post('/direct-rfq/:id/message', directRfqController.sendDirectMessage);

export default router;
