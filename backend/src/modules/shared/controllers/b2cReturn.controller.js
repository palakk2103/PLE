import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import {
  getB2cReturnPolicy,
  updateB2cReturnPolicy,
  uploadPreDispatchEvidence,
  getCustomerOrderReturnEligibility,
  submitB2cReturnRequest,
  submitPleInitialAssessment,
  recordReturnShipmentAndReceipt,
  submitSellerDispute,
  submitPleInternalDetermination,
  processExpiredB2cReturnTimers,
  listCustomerB2cReturns,
  listSellerB2cReturns,
  listAdminB2cReturns,
} from '../../../services/b2cReturn.service.js';

// Customer Handlers
export const getCustomerOrderReturnEligibilityHandler = asyncHandler(async (req, res) => {
  const data = await getCustomerOrderReturnEligibility({
    orderId: req.params.orderId,
    customerId: req.user.id,
  });
  return res.status(200).json(new ApiResponse(200, data, 'B2C return eligibility loaded.'));
});

export const submitB2cReturnRequestHandler = asyncHandler(async (req, res) => {
  const result = await submitB2cReturnRequest({
    orderId: req.params.orderId,
    customerId: req.user.id,
    ...req.body,
  });
  return res.status(201).json(new ApiResponse(201, result, result.confirmationMessage));
});

export const listCustomerB2cReturnsHandler = asyncHandler(async (req, res) => {
  const requests = await listCustomerB2cReturns(req.user.id);
  return res.status(200).json(new ApiResponse(200, { requests }, 'Customer B2C returns loaded.'));
});

// Seller Handlers
export const uploadPreDispatchEvidenceHandler = asyncHandler(async (req, res) => {
  const evidence = await uploadPreDispatchEvidence({
    sellerId: req.user.id,
    orderId: req.params.orderId,
    ...req.body,
  });
  return res.status(201).json(new ApiResponse(201, { evidence }, 'Pre-dispatch ZIP evidence recorded.'));
});

export const listSellerB2cReturnsHandler = asyncHandler(async (req, res) => {
  const requests = await listSellerB2cReturns(req.user.id);
  return res.status(200).json(new ApiResponse(200, { requests }, 'Seller B2C returns loaded.'));
});

export const confirmSellerReturnReceiptHandler = asyncHandler(async (req, res) => {
  const request = await recordReturnShipmentAndReceipt({
    requestId: req.params.requestId,
    actorId: req.user.id,
    actorRole: 'seller',
    sellerReceivedAt: req.body.sellerReceivedAt || new Date(),
  });
  return res.status(200).json(new ApiResponse(200, { request }, 'Return receipt confirmed. 32-hour dispute window activated.'));
});

export const submitSellerDisputeHandler = asyncHandler(async (req, res) => {
  const request = await submitSellerDispute({
    requestId: req.params.requestId,
    sellerId: req.user.id,
    ...req.body,
  });
  return res.status(200).json(new ApiResponse(200, { request }, 'Seller dispute submitted for PLE internal review.'));
});

// Admin / PLE Support Handlers
export const listAdminB2cReturnsHandler = asyncHandler(async (req, res) => {
  const data = await listAdminB2cReturns();
  return res.status(200).json(new ApiResponse(200, data, 'Admin B2C returns dashboard loaded.'));
});

export const submitPleInitialAssessmentHandler = asyncHandler(async (req, res) => {
  const request = await submitPleInitialAssessment({
    requestId: req.params.requestId,
    officerId: req.user.id,
    ...req.body,
  });
  return res.status(200).json(new ApiResponse(200, { request }, 'PLE initial assessment verdict recorded.'));
});

export const recordAdminReturnShipmentReceiptHandler = asyncHandler(async (req, res) => {
  const request = await recordReturnShipmentAndReceipt({
    requestId: req.params.requestId,
    actorId: req.user.id,
    actorRole: 'admin',
    ...req.body,
  });
  return res.status(200).json(new ApiResponse(200, { request }, 'Return shipment / receipt updated.'));
});

export const submitPleInternalDeterminationHandler = asyncHandler(async (req, res) => {
  const request = await submitPleInternalDetermination({
    requestId: req.params.requestId,
    officerId: req.user.id,
    ...req.body,
  });
  return res.status(200).json(new ApiResponse(200, { request }, 'PLE internal responsibility determination recorded.'));
});

export const updateB2cReturnPolicyHandler = asyncHandler(async (req, res) => {
  const policy = await updateB2cReturnPolicy({ adminId: req.user.id, updates: req.body });
  return res.status(200).json(new ApiResponse(200, { policy }, 'B2C return policy settings updated.'));
});

export const runB2cReturnTimersHandler = asyncHandler(async (req, res) => {
  const summary = await processExpiredB2cReturnTimers();
  return res.status(200).json(new ApiResponse(200, summary, 'B2C return timers processed.'));
});
