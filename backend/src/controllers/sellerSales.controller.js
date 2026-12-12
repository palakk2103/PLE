import asyncHandler from '../utils/asyncHandler.js';
import ApiResponse from '../utils/ApiResponse.js';
import * as svc from '../services/sellerSales.service.js';

/** Seller sales reporting (§14). Sellers see only their own figures; PLE Admin sees every seller. */

export const vendorReport = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await svc.sellerReport(req.user, req.query), 'Sales report'));
});

export const vendorTransactions = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await svc.transactions({ user: req.user, query: req.query }), 'Sales transactions'));
});

export const adminReport = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await svc.adminReport(req.query), 'Seller sales report'));
});

export const adminTransactions = asyncHandler(async (req, res) => {
    res.status(200).json(new ApiResponse(200, await svc.transactions({ admin: true, query: req.query }), 'Sales transactions'));
});
