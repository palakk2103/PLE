import api from '../../../shared/utils/api';

// ─── AUTH ──────────────────────────────────────────────────────────────────────

/**
 * Register a new vendor (pending approval + OTP email sent)
 * @param {{ name, email, password, phone, storeName, storeDescription }} data
 */
export const registerVendor = (data) => {
    if (data instanceof FormData) {
        return api.post('/vendor/auth/register', data, {
            headers: {
                'Content-Type': 'multipart/form-data'
            }
        });
    }
    return api.post('/vendor/auth/register', data);
};

/**
 * Verify email OTP after registration
 * @param {string} email
 * @param {string} otp
 */
export const verifyVendorOTP = (email, otp) =>
    api.post('/vendor/auth/verify-otp', { email, otp });

/**
 * Resend OTP to vendor email (vendor must still be unverified)
 * @param {string} email
 */
export const resendVendorOTP = (email) =>
    api.post('/vendor/auth/resend-otp', { email });

/**
 * Request reset OTP for vendor forgot password flow
 * @param {string} email
 */
export const forgotVendorPassword = (email) =>
    api.post('/vendor/auth/forgot-password', { email });

/**
 * Verify reset OTP
 * @param {string} email
 * @param {string} otp
 */
export const verifyVendorResetOTP = (email, otp) =>
    api.post('/vendor/auth/verify-reset-otp', { email, otp });

/**
 * Reset vendor password after reset OTP verification
 * @param {string} email
 * @param {string} password
 * @param {string} confirmPassword
 */
export const resetVendorPassword = (email, password, confirmPassword) =>
    api.post('/vendor/auth/reset-password', { email, password, confirmPassword });

export const requestChangePasswordOTP = (currentPassword, newPassword) =>
    api.post('/vendor/auth/change-password/request-otp', { currentPassword, newPassword });

export const verifyChangePasswordOTP = (otp) =>
    api.post('/vendor/auth/change-password/verify-otp', { otp });

/**
 * Login vendor — returns { accessToken, refreshToken, vendor }
 * @param {string} email
 * @param {string} password
 */
export const loginVendor = (email, password) =>
    api.post('/vendor/auth/login', { email, password });

/**
 * Get current vendor profile
 */
export const getVendorProfile = () => api.get('/vendor/auth/profile');

/**
 * Update vendor profile (name, phone, storeName, storeDescription, address)
 * @param {{ name?, phone?, storeName?, storeDescription?, address? }} data
 */
export const updateVendorProfile = (data) => api.put('/vendor/auth/profile', data);


// ─── PRODUCTS ──────────────────────────────────────────────────────────────────

/**
 * Get paginated products for the authenticated vendor
 * @param {{ page?, limit?, search?, stock? }} params
 */
export const getVendorProducts = (params = {}) =>
    api.get('/vendor/products', { params });

/**
 * Get single product details for the authenticated vendor
 * @param {string} id - MongoDB _id
 */
export const getVendorProductById = (id) =>
    api.get(`/vendor/products/${id}`);

/**
 * Create a new product
 * @param {object} data
 */
export const createVendorProduct = (data) => api.post('/vendor/products', data);

/**
 * Update an existing product
 * @param {string} id  — MongoDB _id
 * @param {object} data
 */
export const updateVendorProduct = (id, data) =>
    api.put(`/vendor/products/${id}`, data);

/**
 * Delete a product
 * @param {string} id  — MongoDB _id
 */
export const deleteVendorProduct = (id) =>
    api.delete(`/vendor/products/${id}`);

/**
 * Update stock quantity for a product (auto-updates stock status)
 * @param {string} productId  — MongoDB _id
 * @param {number} stockQuantity
 */
export const updateVendorStock = (productId, stockQuantity) =>
    api.patch(`/vendor/stock/${productId}`, { stockQuantity });


// ─── ORDERS ────────────────────────────────────────────────────────────────────

/**
 * Get paginated orders containing this vendor's items
 * @param {{ page?, limit?, status? }} params
 */
export const getVendorOrders = (params = {}) =>
    api.get('/vendor/orders', { params });

/**
 * Get all vendor orders by paging through the vendor orders endpoint.
 * Keeps UI accurate for large datasets.
 * @param {{ limit?: number, status?: string }} params
 */
export const getAllVendorOrders = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allOrders = [];

    do {
        const res = await getVendorOrders({ ...params, page, limit: pageSize });
        const payload = res?.data ?? res;
        const orders = Array.isArray(payload?.orders) ? payload.orders : [];
        allOrders.push(...orders);
        total = Number(payload?.total || allOrders.length);
        pages = Math.max(Number(payload?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        orders: allOrders,
        total,
        page: 1,
        pages,
    };
};

/**
 * Get a single order (by orderId or _id) for the authenticated vendor
 * @param {string} id
 */
export const getVendorOrderById = (id) =>
    api.get(`/vendor/orders/${id}`);

/**
 * Update the status of this vendor's items in an order
 * @param {string} orderId  — the order's _id or orderId
 * @param {'pending'|'processing'|'shipped'|'delivered'|'cancelled'} status
 */
export const updateVendorOrderStatus = (orderId, status) =>
    api.patch(`/vendor/orders/${orderId}/status`, { status });

/**
 * Create a Shiprocket shipment for a vendor order
 * @param {string} orderId — the order's _id or orderId
 */
export const createShiprocketShipment = (orderId) =>
    api.post(`/vendor/orders/${orderId}/shiprocket-shipment`);

/**
 * Get customers for the authenticated vendor
 * @param {{ search?: string }} params
 */
export const getVendorCustomers = (params = {}) =>
    api.get('/vendor/customers', { params });

/**
 * Get one customer detail for the authenticated vendor
 * @param {string} id
 * @param {{ page?: number, limit?: number }} params
 */
export const getVendorCustomerById = (id, params = {}) =>
    api.get(`/vendor/customers/${id}`, { params });

/**
 * Get vendor chat threads
 */
export const getVendorChatThreads = () =>
    api.get('/vendor/chat/threads');

/**
 * Get vendor chat messages by thread id
 * @param {string} id
 */
export const getVendorChatMessages = (id) =>
    api.get(`/vendor/chat/threads/${id}/messages`);

/**
 * Send vendor chat message
 * @param {string} id
 * @param {string} message
 */
export const sendVendorChatMessage = (id, message) =>
    api.post(`/vendor/chat/threads/${id}/messages`, { message });

/**
 * Mark vendor chat as read
 * @param {string} id
 */
export const markVendorChatRead = (id) =>
    api.patch(`/vendor/chat/threads/${id}/read`);

/**
 * Update vendor chat status
 * @param {string} id
 * @param {'active'|'resolved'} status
 */
export const updateVendorChatStatus = (id, status) =>
    api.patch(`/vendor/chat/threads/${id}/status`, { status });

/**
 * Report a buyer chat thread
 * @param {string} id
 * @param {{ reason: string, details?: string }} data
 */
export const reportVendorChat = (id, data) =>
    api.post(`/vendor/chat/threads/${id}/report`, data);

/**
 * Toggle block/unblock a buyer chat thread
 * @param {string} id
 * @param {{ reason?: string }} [data]
 */
export const toggleBlockVendorChat = (id, data = {}) =>
    api.post(`/vendor/chat/threads/${id}/block`, data);

/**
 * Toggle mute notifications for a chat thread
 * @param {string} id
 */
export const toggleMuteVendorChat = (id) =>
    api.post(`/vendor/chat/threads/${id}/mute`);

/**
 * Get active transaction proposal for a thread
 * @param {string} threadId
 */
export const getVendorProposal = (threadId) =>
    api.get(`/vendor/chat/threads/${threadId}/proposal`);

/**
 * Create or propose agreed transaction amount for a thread
 * @param {string} threadId
 * @param {object} data
 */
export const createVendorProposal = (threadId, data) =>
    api.post(`/vendor/chat/threads/${threadId}/proposal`, data);

/**
 * Cancel an active transaction proposal
 * @param {string} threadId
 * @param {string} proposalId
 */
export const cancelVendorProposal = (threadId, proposalId) =>
    api.patch(`/vendor/chat/threads/${threadId}/proposal/${proposalId}/cancel`);

/**
 * Get vendor documents
 */
export const getVendorDocuments = () =>
    api.get('/vendor/documents');

/**
 * Upload vendor document
 * @param {{ name: string, category: string, expiryDate?: string }} data
 * @param {File} file
 */
export const uploadVendorDocument = (data, file) => {
    const formData = new FormData();
    if (data.name) formData.append('name', data.name);
    formData.append('category', data.category);
    if (data.expiryDate) formData.append('expiryDate', data.expiryDate);
    formData.append('file', file);
    return api.post('/vendor/documents', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

/**
 * Replace the file of a vendor document (goes back to pending review)
 * @param {string} id
 * @param {File} file
 * @param {{ name?: string, expiryDate?: string }} [data]
 */
export const replaceVendorDocument = (id, file, data = {}) => {
    const formData = new FormData();
    if (data.name) formData.append('name', data.name);
    if (data.expiryDate !== undefined) formData.append('expiryDate', data.expiryDate);
    formData.append('file', file);
    return api.put(`/vendor/documents/${id}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

/**
 * Delete vendor document
 * @param {string} id
 */
export const deleteVendorDocument = (id) =>
    api.delete(`/vendor/documents/${id}`);

/**
 * Get vendor notifications
 * @param {{ page?: number, limit?: number, type?: string, isRead?: string }} params
 */
export const getVendorNotifications = (params = {}) =>
    api.get('/vendor/notifications', { params });

/**
 * Mark a vendor notification as read
 * @param {string} id
 */
export const markVendorNotificationAsRead = (id) =>
    api.put(`/vendor/notifications/${id}/read`);

/**
 * Mark all vendor notifications as read
 */
export const markAllVendorNotificationsAsRead = () =>
    api.put('/vendor/notifications/read-all');

/**
 * Delete vendor notification
 * @param {string} id
 */
export const deleteVendorNotification = (id) =>
    api.delete(`/vendor/notifications/${id}`);

/**
 * Get inventory report for the authenticated vendor
 * @param {{ lowStockOnly?: boolean }} params
 */
export const getVendorInventoryReport = (params = {}) =>
    api.get('/vendor/inventory/reports', { params });

/**
 * Get performance metrics for the authenticated vendor
 */
export const getVendorPerformanceMetrics = () =>
    api.get('/vendor/performance/metrics');

/**
 * Get analytics overview for the authenticated vendor
 * @param {{ period?: 'today'|'week'|'month'|'year' }} params
 */
export const getVendorAnalyticsOverview = (params = {}) =>
    api.get('/vendor/analytics/overview', { params });

/**
 * Get paginated return requests for the authenticated vendor
 * @param {{ page?, limit?, search?, status? }} params
 */
export const getVendorReturnRequests = (params = {}) =>
    api.get('/vendor/return-requests', { params });

/**
 * Get all vendor return requests by paging through the vendor return endpoint.
 * @param {{ limit?: number, search?: string, status?: string }} params
 */
export const getAllVendorReturnRequests = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allRequests = [];

    do {
        const res = await getVendorReturnRequests({ ...params, page, limit: pageSize });
        const payload = res?.data ?? res;
        const pageRequests = Array.isArray(payload?.returnRequests) ? payload.returnRequests : [];
        allRequests.push(...pageRequests);

        const pagination = payload?.pagination || {};
        total = Number(pagination?.total || allRequests.length);
        pages = Math.max(Number(pagination?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        returnRequests: allRequests,
        pagination: {
            total,
            page: 1,
            limit: pageSize,
            pages,
        },
    };
};

/**
 * Get a single return request for the authenticated vendor
 * @param {string} id
 */
export const getVendorReturnRequestById = (id) =>
    api.get(`/vendor/return-requests/${id}`);

/**
 * Update return request status for the authenticated vendor
 * @param {string} id
 * @param {{ status?: 'pending'|'approved'|'processing'|'rejected'|'completed', refundStatus?: 'pending'|'processed'|'failed', rejectionReason?: string }} payload
 */
export const updateVendorReturnRequestStatus = (id, payload) =>
    api.patch(`/vendor/return-requests/${id}/status`, payload);

/**
 * Get paginated product reviews for the authenticated vendor
 * @param {{ page?, limit?, rating?, productId? }} params
 */
export const getVendorReviews = (params = {}) =>
    api.get('/vendor/reviews', { params });

/**
 * Get all vendor reviews by paging through the vendor reviews endpoint.
 * @param {{ limit?: number, rating?: number|string, productId?: string }} params
 */
export const getAllVendorReviews = async (params = {}) => {
    const pageSize = Math.max(Number.parseInt(params.limit, 10) || 100, 1);
    let page = 1;
    let pages = 1;
    let total = 0;
    const allReviews = [];

    do {
        const res = await getVendorReviews({ ...params, page, limit: pageSize });
        const payload = res?.data?.reviews 
            ? res.data 
            : (res?.data?.data?.reviews ? res.data.data : (res?.data ?? res));
        const pageReviews = Array.isArray(payload?.reviews) 
            ? payload.reviews 
            : (Array.isArray(payload?.data?.reviews) ? payload.data.reviews : (Array.isArray(payload) ? payload : []));
        allReviews.push(...pageReviews);

        const pagination = payload?.pagination || res?.data?.pagination || res?.data?.data?.pagination || {};
        total = Number(pagination?.total || allReviews.length);
        pages = Math.max(Number(pagination?.pages || 1), 1);
        page += 1;
    } while (page <= pages);

    return {
        reviews: allReviews,
        pagination: {
            total,
            page: 1,
            limit: pageSize,
            pages,
        },
    };
};

/**
 * Update vendor review moderation status
 * @param {string} id
 * @param {'approved'|'pending'|'hidden'} status
 */
export const updateVendorReviewStatus = (id, status) =>
    api.patch(`/vendor/reviews/${id}/status`, { status });

/**
 * Add vendor response to a review
 * @param {string} id
 * @param {string} response
 */
export const addVendorReviewResponse = (id, response) =>
    api.patch(`/vendor/reviews/${id}/response`, { response });


/**
 * Get all shipping zones for authenticated vendor
 */
export const getVendorShippingZones = () =>
    api.get('/vendor/shipping/zones');

/**
 * Create shipping zone
 * @param {{ name: string, countries: string[] }} payload
 */
export const createVendorShippingZone = (payload) =>
    api.post('/vendor/shipping/zones', payload);

/**
 * Update shipping zone
 * @param {string} id
 * @param {{ name?: string, countries?: string[] }} payload
 */
export const updateVendorShippingZone = (id, payload) =>
    api.put(`/vendor/shipping/zones/${id}`, payload);

/**
 * Delete shipping zone
 * @param {string} id
 */
export const deleteVendorShippingZone = (id) =>
    api.delete(`/vendor/shipping/zones/${id}`);

/**
 * Get all shipping rates for authenticated vendor
 */
export const getVendorShippingRates = () =>
    api.get('/vendor/shipping/rates');

/**
 * Create shipping rate
 * @param {{ zoneId: string, name: string, rate: number, freeShippingThreshold?: number }} payload
 */
export const createVendorShippingRate = (payload) =>
    api.post('/vendor/shipping/rates', payload);

/**
 * Update shipping rate
 * @param {string} id
 * @param {{ zoneId?: string, name?: string, rate?: number, freeShippingThreshold?: number }} payload
 */
export const updateVendorShippingRate = (id, payload) =>
    api.put(`/vendor/shipping/rates/${id}`, payload);

/**
 * Delete shipping rate
 * @param {string} id
 */
export const deleteVendorShippingRate = (id) =>
    api.delete(`/vendor/shipping/rates/${id}`);


// ─── EARNINGS ──────────────────────────────────────────────────────────────────

/**
 * Get earnings summary + commission history
 * Returns { summary: { totalEarnings, pendingEarnings, paidEarnings, totalCommission, totalOrders }, commissions: [...] }
 */
export const getVendorEarnings = () => api.get('/vendor/earnings');

/**
 * Get vendor wallet summary & settings (authoritative ledger balance)
 */
export const getVendorWallet = () => api.get('/vendor/finance/wallet');

/**
 * Get vendor ledger financial transactions
 */
export const getVendorTransactions = (params = {}) =>
    api.get('/vendor/finance/transactions', { params });

/**
 * Get vendor withdrawal requests
 */
export const getVendorWithdrawals = (params = {}) =>
    api.get('/vendor/finance/withdrawals', { params });

/**
 * Submit withdrawal request
 */
export const requestVendorWithdrawal = (data) =>
    api.post('/vendor/finance/withdrawals', data);

/**
 * Get vendor bank details (masked)
 */
export const getVendorFinanceBankDetails = () =>
    api.get('/vendor/finance/bank-details');

/**
 * Update vendor bank details
 */
export const updateVendorFinanceBankDetails = (data) =>
    api.put('/vendor/finance/bank-details', data);



// ─── BANK DETAILS ───────────────────────────────────────────────────────────────

/**
 * Update vendor bank/payment details (stored server-side, select:false)
 * @param {{ accountName?, accountNumber?, bankName?, ifscCode? }} data
 */
export const updateVendorBankDetails = (data) =>
    api.put('/vendor/auth/bank-details', data);

// Several payout accounts (one preferred)
export const getVendorBankAccounts = () => api.get('/vendor/bank-accounts');
export const addVendorBankAccount = (data) => api.post('/vendor/bank-accounts', data);
export const editVendorBankAccount = (id, data) => api.put(`/vendor/bank-accounts/${id}`, data);
export const makeVendorBankAccountPreferred = (id) => api.patch(`/vendor/bank-accounts/${id}/preferred`);
export const removeVendorBankAccount = (id) => api.delete(`/vendor/bank-accounts/${id}`);

/**
 * Upload a single vendor image using multer + Cloudinary pipeline
 * @param {File} file
 * @param {string} folder
 * @param {string} [publicId]
 */
export const uploadVendorImage = (file, folder = 'vendors/products', publicId) => {
    const formData = new FormData();
    formData.append('image', file);
    formData.append('folder', folder);
    if (publicId) {
        formData.append('publicId', publicId);
    }
    return api.post('/vendor/uploads/image', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

/**
 * Upload multiple vendor images using multer + Cloudinary pipeline
 * @param {File[]} files
 * @param {string} folder
 */
export const uploadVendorImages = (files, folder = 'vendors/products') => {
    const formData = new FormData();
    files.forEach((file) => formData.append('images', file));
    formData.append('folder', folder);
    return api.post('/vendor/uploads/images', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
    });
};

/**
 * Get vendor business profile
 */
export const getVendorBusinessProfile = () =>
    api.get('/vendor/business-profile');

/**
 * Update/Create vendor business profile
 * @param {object} data
 */
export const updateVendorBusinessProfile = (data) =>
    api.put('/vendor/business-profile', data);

/**
 * Upload GST Certificate
 * @param {File} file
 */
export const uploadGstCertificate = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-gst', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/** Everything submitted at registration, view only, plus what is still to upload */
export const getRegistrationDocuments = () => api.get('/vendor/registration-documents');

/** Fills an empty document slot or one PLE sent back. `extra` carries e.g. { aadhaarLast4 } */
export const uploadRegistrationDocument = (key, file, extra = {}) => {
    const formData = new FormData();
    formData.append('file', file);
    Object.entries(extra).forEach(([k, v]) => formData.append(k, v));
    return api.post(`/vendor/registration-documents/${key}`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Upload MSME Certificate
 * @param {File} file
 */
export const uploadMsmeCertificate = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-msme', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Upload Identity Proof
 * @param {File} file
 */
export const uploadIdentityProof = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-identity', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Upload Registration Proof
 * @param {File} file
 */
export const uploadRegistrationProof = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-registration', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Upload Partnership Agreement
 * @param {File} file
 */
export const uploadPartnershipAgreement = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-partnership', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Upload Business / Authority Letter
 * @param {File} file
 */
export const uploadBusinessLetter = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/business-profile/upload-business-letter', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Bulk create vendor orders
 * @param {Array} orders
 */
export const createBulkOrders = (orders) => {
    return api.post('/vendor/orders/bulk', { orders });
};

/**
 * Bulk create vendor products
 * @param {Array} products
 */
export const createBulkProducts = (products) => {
    return api.post('/vendor/products/bulk', { products });
};

/**
 * Get vendor B2B application status & details
 */
export const getB2BApplication = () => {
    return api.get('/vendor/b2b-application');
};

/**
 * Submit / Update vendor B2B selling application
 * @param {object} data
 */
export const submitB2BApplication = (data) => {
    return api.post('/vendor/b2b-application', data);
};

/**
 * Upload GST Certificate for B2B selling application
 * @param {File} file
 */
export const uploadB2BGstCertificate = (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return api.post('/vendor/b2b-application/upload-document', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
    });
};

/**
 * Submit unflag appeal
 * @param {string} reason
 */
export const submitUnflagAppeal = (reason) => {
    return api.post('/vendor/appeal-unflag', { reason });
};




/**
 * Check whether delivery is possible to a customer pincode
 */
export const checkDeliveryServiceability = (payload) =>
    api.post('/vendor/shipping/serviceability', payload);
