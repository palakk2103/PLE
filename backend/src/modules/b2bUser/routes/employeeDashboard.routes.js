import express from 'express';
import * as walletRequest from '../controllers/walletRequest.controller.js';
import * as directRfqController from '../controllers/directRfq.controller.js';
import { authenticate } from '../../../middlewares/authenticate.js';
import { authorize } from '../../../middlewares/authorize.js';
import { requireEmployeePermission, normalizePermissions, B2B_PERMISSIONS } from '../../../services/b2bPermissions.service.js';
import User from '../../../models/User.model.js';
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';

const router = express.Router();

router.use(authenticate, authorize('b2bEmployee', 'b2bAdmin'));

// What the signed-in employee may access (admins have everything). Used to build the menu.
router.get('/me/permissions', asyncHandler(async (req, res) => {
    const isAdmin = req.user.role === 'b2bAdmin';
    const me = isAdmin ? null : await User.findById(req.user.id).select('b2bPermissions').lean();
    const permissions = isAdmin
        ? Object.fromEntries(B2B_PERMISSIONS.map((p) => [p.key, true]))
        : normalizePermissions(me?.b2bPermissions);
    res.status(200).json(new ApiResponse(200, { permissions, catalog: B2B_PERMISSIONS }, 'Permissions fetched.'));
}));

router.use('/direct-rfq', requireEmployeePermission('rfq'));

router.post('/direct-rfq', directRfqController.createDirectRFQ);
router.get('/direct-rfq', directRfqController.getEmployeeDirectRFQs);
router.get('/direct-rfq/:id', directRfqController.getDirectRFQDetail);

// Wallet top-up requests to the company admin
router.post('/wallet-requests', requireEmployeePermission('walletRequests'), walletRequest.createWalletRequest);
router.get('/wallet-requests', walletRequest.getMyWalletRequests);
router.post('/wallet-requests/:id/cancel', walletRequest.cancelWalletRequest);
router.post('/direct-rfq/:id/message', directRfqController.sendDirectMessage);

export default router;
