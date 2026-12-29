import ProductRequest from '../models/ProductRequest.model.js';
import Notification from '../models/Notification.model.js';
import Vendor from '../models/Vendor.model.js';
import {
    sendSourceNowQuoteExpiredEmail,
    sendVendorQuoteDeadlinePassedEmail
} from './sourcingNotification.service.js';

// Confirmed (binding) or disputed SourceNow transactions are never auto-released or expired (§11.2).
const PROTECTED_STATES = ['TRANSACTION_CONFIRMED', 'PO_GENERATED', 'PAYMENT_PENDING', 'PAYMENT_COMPLETED', 'FULFILMENT_IN_PROGRESS', 'COMPLETED', 'DISPUTED', 'CANCELLED', 'REFUNDED'];

// Requests saved before procurementState existed have only the old status to say they are settled.
const PROTECTED_LEGACY_STATUSES = ['Customer Approved', 'Accepted', 'Final Proposal', 'Transaction Confirmed', 'Confirmed', 'Completed', 'Product Added', 'Disputed', 'Cancelled', 'Rejected'];

const CRON_INTERVAL_MS = 60 * 60 * 1000; // every 1 hour

// Expire open vendor windows that passed their 14-day deadline with no vendor accepting.
const expireOpenWindows = async () => {
    const now = new Date();
    const expiredWindows = await ProductRequest.find({
        windowStatus: { $in: ['OPEN', 'REOPENED'] },
        windowExpiresAt: { $lt: now },
        acceptedVendorId: null,
        procurementState: { $nin: PROTECTED_STATES }
    }).select('_id requestId productName userId windowExpiresAt');

    if (expiredWindows.length === 0) return;
    console.log(`[ProductRequestExpiry] Expiring ${expiredWindows.length} open window(s).`);

    for (const req of expiredWindows) {
        await ProductRequest.updateOne(
            { _id: req._id },
            {
                $set: { windowStatus: 'EXPIRED', status: 'Expired', procurementState: 'EXPIRED' },
                $push: {
                    stateHistory: { state: 'EXPIRED', at: now, byRole: 'system', note: 'Vendor window expired with no vendor accepting.' },
                    timeline: { status: 'Expired', date: now, comment: 'Vendor window expired after 14 days with no vendor accepting. Admin review required.' },
                    auditLog: { action: 'WINDOW_EXPIRED_AUTO', performedBy: null, performerType: 'System', timestamp: now, reason: `Automated: 14-day window expired at ${req.windowExpiresAt?.toISOString()}.` }
                }
            }
        );
        await Notification.create({ recipientType: 'admin', type: 'system', title: '14-Day Vendor Window Expired', message: `Product request "${req.productName}" (${req.requestId}) expired — no vendor accepted within 14 days.`, data: { relatedId: req._id.toString(), onModel: 'ProductRequest', requestId: req.requestId } });
        if (req.userId) {
            await Notification.create({ recipientId: req.userId, recipientType: 'user', type: 'system', title: 'Vendor Search Expired', message: `We were unable to find a vendor for your request "${req.productName}". Our team will review and contact you shortly.`, data: { relatedId: req._id.toString(), onModel: 'ProductRequest' } });
            sendSourceNowQuoteExpiredEmail({ customer: req.userId, request: req }).catch(err => console.warn(`[QuoteExpiredEmail] Failed: ${err.message}`));
        }
        console.log(`[ProductRequestExpiry] Window expired: ${req.requestId}`);
    }
};

// Auto-release vendors whose 7-day fulfillment window has expired.
export const expireFulfillmentWindows = async () => {
    const now = new Date();
    const expiredFulfillments = await ProductRequest.find({
        windowStatus: 'VENDOR_LOCKED',
        vendorFulfillmentStatus: 'IN_PROGRESS',
        vendorFulfillmentExpiresAt: { $lt: now },
        procurementState: { $nin: PROTECTED_STATES },
        $nor: [{ procurementState: { $exists: false }, status: { $in: PROTECTED_LEGACY_STATUSES } }],
        // Do NOT auto-release if customer is currently reviewing a pending extension
        $or: [
            { 'extensionRequest.status': { $exists: false } },
            { 'extensionRequest.status': { $in: ['NONE', 'APPROVED', 'REJECTED'] } }
        ]
    }).select('_id requestId productName userId acceptedVendorId windowExpiresAt vendorFulfillmentExpiresAt');

    if (expiredFulfillments.length === 0) return;
    console.log(`[ProductRequestExpiry] Expiring ${expiredFulfillments.length} fulfillment window(s).`);

    for (const req of expiredFulfillments) {
        const windowStillValid = req.windowExpiresAt && req.windowExpiresAt > now;
        const newWindowStatus = windowStillValid ? 'REOPENED' : 'EXPIRED';
        const newStatus = windowStillValid ? 'Vendor Window Open' : 'Expired';
        const timelineComment = windowStillValid
            ? 'Vendor did not submit a quotation within 7 days. Request automatically released and window reopened for other vendors.'
            : 'Vendor did not submit a quotation within 7 days and the 14-day window has also expired. Admin review required.';

        await ProductRequest.updateOne(
            { _id: req._id },
            {
                $set: {
                    windowStatus: newWindowStatus, status: newStatus, acceptedVendorId: null, vendorAcceptedAt: null, vendorFulfillmentExpiresAt: null, vendorFulfillmentStatus: 'RELEASED',
                    procurementState: windowStillValid ? 'VENDOR_ASSIGNED' : 'EXPIRED',
                },
                $unset: { 'transaction.customerConfirmation': '', 'transaction.proposalVersion': '' },
                $push: {
                    stateHistory: { state: windowStillValid ? 'VENDOR_ASSIGNED' : 'EXPIRED', at: now, byRole: 'system', note: 'Vendor did not act within the fulfillment window and was released.' },
                    releasedVendors: { vendorId: req.acceptedVendorId, releasedAt: now, reason: `Auto-released: 7-day fulfillment window expired at ${req.vendorFulfillmentExpiresAt?.toISOString()}.` },
                    timeline: { status: newStatus, date: now, comment: timelineComment },
                    auditLog: { action: 'FULFILLMENT_WINDOW_EXPIRED_AUTO', performedBy: null, performerType: 'System', timestamp: now, reason: `Automated: Vendor fulfillment expired. ${windowStillValid ? 'Window reopened.' : 'Overall window also expired.'}` }
                }
            }
        );
        // An unconfirmed proposal from the released vendor is withdrawn. Separate update: older requests
        // have no transactionProposals field, and an array update on a missing field throws.
        await ProductRequest.updateOne(
            { _id: req._id, 'transactionProposals.status': 'active' },
            { $set: { 'transactionProposals.$[open].status': 'withdrawn' } },
            { arrayFilters: [{ 'open.status': 'active' }] }
        );
        // Flag the vendor for holding and failing to fulfill the request
        if (req.acceptedVendorId) {
            const flagReason = `Auto-flagged: Failed to fulfill or release product request "${req.productName}" (${req.requestId}) within deadline.`;
            try {
                await Vendor.findByIdAndUpdate(req.acceptedVendorId, {
                    $set: {
                        isFlagged: true,
                        flagReason,
                        flaggedAt: now
                    },
                    $inc: { strikeCount: 1 },
                    $push: {
                        flagHistory: {
                            reason: flagReason,
                            flaggedAt: now,
                            action: 'AUTO_FLAG'
                        }
                    }
                });
            } catch (flagErr) {
                console.error(`[ProductRequestExpiry] Failed to flag vendor ${req.acceptedVendorId}:`, flagErr.message);
            }

            await Notification.create({
                recipientId: req.acceptedVendorId,
                recipientType: 'vendor',
                type: 'system',
                title: '⚠️ Account Flagged: Request Non-Fulfillment',
                message: `Your account has been FLAGGED for failing to submit quotation or fulfill product request "${req.productName}". You are restricted from accepting new product requests until reviewed and unflagged by Administrator.`,
                data: { relatedId: req._id.toString(), onModel: 'ProductRequest', requestId: req.requestId }
            });

            // Dispatch Vendor Deadline Passed Email (Item 210)
            sendVendorQuoteDeadlinePassedEmail({
                vendor: req.acceptedVendorId,
                request: req
            }).catch(err => console.warn(`[VendorDeadlinePassedEmail] Failed: ${err.message}`));
        }

        await Notification.create({
            recipientType: 'admin',
            type: 'system',
            title: 'Vendor Flagged & Request Window Expired',
            message: `Vendor fulfillment window expired for "${req.productName}" (${req.requestId}). The vendor has been automatically FLAGGED. ${windowStillValid ? 'Window reopened for other vendors.' : 'Overall window also expired — admin action required.'}`,
            data: { relatedId: req._id.toString(), onModel: 'ProductRequest', requestId: req.requestId }
        });
        if (req.userId) {
            await Notification.create({ recipientId: req.userId, recipientType: 'user', type: 'system', title: 'Vendor Update on Your Request', message: windowStillValid ? `The vendor for "${req.productName}" did not respond in time. Finding another vendor.` : `The vendor for "${req.productName}" did not respond in time and the search window has expired. Please contact support.`, data: { relatedId: req._id.toString(), onModel: 'ProductRequest' } });
        }
        console.log(`[ProductRequestExpiry] Fulfillment expired: ${req.requestId} — ${windowStillValid ? 'Reopened' : 'Expired'}`);
    }
};

const runExpiryChecks = async () => {
    try {
        await expireOpenWindows();
        await expireFulfillmentWindows();
    } catch (err) {
        console.error('[ProductRequestExpiry] Error during expiry checks:', err.message);
    }
};

// Start the expiry service. Call after DB connection is established.
export const startProductRequestExpiryService = () => {
    console.log('[ProductRequestExpiry] Expiry service started — runs every 1 hour.');
    runExpiryChecks(); // Run immediately on startup
    setInterval(runExpiryChecks, CRON_INTERVAL_MS);
};
