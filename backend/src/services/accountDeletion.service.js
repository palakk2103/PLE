/**
 * Account deletion rules.
 *
 *   Retail customer (B2C)  -> hidden at once, can restore for 30 days, then erased automatically.
 *   Company / employee     -> locked at once, stays visible, erased only when the Admin approves.
 *   Vendor                 -> same as a company.
 *
 * "Erased" means the account's personal details. Orders, invoices, payments, wallet history,
 * settlements and the company's / store's legal identity are never deleted.
 */
import crypto from 'crypto';
import User from '../models/User.model.js';
import Vendor from '../models/Vendor.model.js';
import Order from '../models/Order.model.js';
import Invoice from '../models/Invoice.model.js';
import ReturnRequest from '../models/ReturnRequest.model.js';
import Wallet from '../models/Wallet.model.js';
import VendorWallet from '../models/VendorWallet.model.js';
import WithdrawalRequest from '../models/WithdrawalRequest.model.js';
import Address from '../models/Address.model.js';
import Wishlist from '../models/Wishlist.model.js';
import Product from '../models/Product.model.js';
import B2BCompany from '../models/B2BCompany.model.js';
import Notification from '../models/Notification.model.js';
import Admin from '../models/Admin.model.js';
import AccountDeletionRequest from '../models/AccountDeletionRequest.model.js';
import { sendEmail } from './email.service.js';
import { generateInvoiceForOrder } from './invoice.service.js';

export const GRACE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

const OPEN_ORDER = ['pending', 'processing', 'shipped', 'out_for_delivery'];
const OPEN_RETURN = ['pending', 'approved', 'processing', 'return_initiated', 'in_transit', 'qc_center'];

export const scheduledDateFrom = (from = new Date()) => new Date(from.getTime() + GRACE_DAYS * DAY_MS);

export const formatDate = (date) =>
    new Date(date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });

const rupees = (n) => `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What is still open on a buyer account. For a company admin this covers the whole company. */
const buyerBlockers = async (user) => {
    let ids = [user._id];
    let orderScope = { userId: user._id };
    let returnScope = { userId: user._id };
    if (user.role === 'b2bAdmin' && user.companyId) {
        ids = (await User.find({ companyId: user.companyId }).select('_id').lean()).map((u) => u._id);
        orderScope = { $or: [{ userId: { $in: ids } }, { companyId: user.companyId }] };
        returnScope = { userId: { $in: ids } };
    }
    const [orders, returns, wallets, members] = await Promise.all([
        Order.countDocuments({ ...orderScope, status: { $in: OPEN_ORDER }, awaitingPayment: { $ne: true }, isDeleted: { $ne: true } }),
        ReturnRequest.countDocuments({ ...returnScope, status: { $in: OPEN_RETURN } }),
        Wallet.find({ userId: { $in: ids }, balance: { $gt: 0 } }).select('balance').lean(),
        User.find({ _id: { $in: ids }, b2bWalletBalance: { $gt: 0 } }).select('b2bWalletBalance').lean(),
    ]);
    const balance = wallets.reduce((s, w) => s + w.balance, 0) + members.reduce((s, u) => s + u.b2bWalletBalance, 0);
    const out = [];
    if (orders) out.push(`${plural(orders, 'order')} not yet delivered or cancelled`);
    if (returns) out.push(`${plural(returns, 'return or refund', 'returns or refunds')} still in progress`);
    if (balance > 0) out.push(`${rupees(balance)} left in the wallet`);
    return out;
};

const vendorBlockers = async (vendorId) => {
    const [orders, returns, wallet, withdrawals] = await Promise.all([
        Order.countDocuments({
            vendorItems: { $elemMatch: { vendorId, status: { $in: OPEN_ORDER } } },
            status: { $nin: ['cancelled', 'returned', 'delivered'] },
            awaitingPayment: { $ne: true },
            isDeleted: { $ne: true },
        }),
        ReturnRequest.countDocuments({ vendorId, status: { $in: OPEN_RETURN } }),
        VendorWallet.findOne({ vendorId }).lean(),
        WithdrawalRequest.countDocuments({ vendorId, status: { $in: ['pending', 'approved', 'processing'] } }),
    ]);
    const out = [];
    if (orders) out.push(`${plural(orders, 'order')} still to be completed`);
    if (returns) out.push(`${plural(returns, 'return')} still in progress`);
    if (wallet?.onHold > 0) out.push(`${rupees(wallet.onHold)} of earnings still on hold`);
    if (wallet?.available > 0) out.push(`${rupees(wallet.available)} of earnings not withdrawn`);
    if (withdrawals) out.push(`${plural(withdrawals, 'withdrawal')} not yet paid out`);
    return out;
};

export const getBlockers = async ({ requesterModel, requesterId }) => {
    if (requesterModel === 'Vendor') return vendorBlockers(requesterId);
    const user = await User.findById(requesterId).select('role companyId').lean();
    return user ? buyerBlockers(user) : [];
};

/**
 * 'self' when this user's own request is pending, 'company' when their company admin's is, else null.
 */
export const buyerLockFor = async (userId) => {
    const user = await User.findById(userId).select('role companyId deletionStatus').lean();
    if (!user) return null;
    if (user.deletionStatus === 'PENDING') return 'self';
    if (user.role === 'b2bEmployee' && user.companyId
        && await User.exists({ companyId: user.companyId, role: 'b2bAdmin', deletionStatus: 'PENDING' })) return 'company';
    return null;
};

/**
 * Invoices keep their own copy of the buyer's name and address. Orders older than the invoice system
 * get theirs on first view, from the live profile, so those are issued before the profile is erased.
 */
const issueMissingInvoices = async (userId) => {
    const orders = await Order.find({ userId, status: { $ne: 'cancelled' }, awaitingPayment: { $ne: true } }).select('_id orderId').lean();
    if (!orders.length) return;
    const have = new Set((await Invoice.find({ orderId: { $in: orders.map((o) => o._id) } }).select('orderId').lean()).map((i) => String(i.orderId)));
    for (const order of orders) {
        if (have.has(String(order._id))) continue;
        try {
            await generateInvoiceForOrder(order._id);
        } catch (err) {
            console.warn(`[Account Deletion] Could not issue the invoice for order ${order.orderId} before erasing its buyer: ${err.message}`);
        }
    }
};

const erasedEmail = (id) => `deleted-${id}@deleted.invalid`;

const eraseUser = async (userId) => {
    await issueMissingInvoices(userId);
    const user = await User.findById(userId).select('+password');
    if (!user) return;
    user.set({
        name: 'Deleted User',
        email: erasedEmail(user._id),
        password: crypto.randomBytes(32).toString('hex'),
        isActive: false,
        isDeleted: true,
        deletedAt: new Date(),
        deletionStatus: 'APPROVED',
        twoFactorEnabled: false,
        fcmTokens: [],
        fcmTokenMobile: [],
    });
    for (const field of ['phone', 'verifiedPhone', 'phoneOtp', 'avatar', 'gender', 'dob', 'address', 'firstName', 'lastName',
        'otp', 'otpExpiry', 'resetOtp', 'resetOtpExpiry', 'refreshTokenHash', 'refreshTokenExpiresAt', 'passwordResetToken', 'passwordResetExpiry']) {
        user.set(field, undefined);
    }
    await user.save({ validateBeforeSave: false });
    await Promise.all([
        Address.deleteMany({ userId }),
        Wishlist.deleteMany({ userId }),
        Notification.deleteMany({ recipientId: userId, recipientType: 'user' }),
    ]);
};

const eraseVendor = async (vendorId) => {
    const vendor = await Vendor.findById(vendorId).select('+password');
    if (!vendor) return;
    // Store name, business address and tax registrations stay: they are printed on issued invoices.
    vendor.set({
        name: vendor.storeName || 'Closed seller',
        email: erasedEmail(vendor._id),
        password: crypto.randomBytes(32).toString('hex'),
        status: 'deleted',
        isDeleted: true,
        deletedAt: new Date(),
        deletionStatus: 'APPROVED',
        bankAccounts: [],
        bankDetails: {},
    });
    for (const field of ['phone', 'storeLogo', 'fcmTokens', 'fcmTokenMobile', 'refreshTokenHash', 'refreshTokenExpiresAt']) {
        vendor.set(field, undefined);
    }
    await vendor.save({ validateBeforeSave: false });
    await Promise.all([
        Product.updateMany({ vendorId }, { isActive: false }),
        Notification.deleteMany({ recipientId: vendorId, recipientType: 'vendor' }),
    ]);
};

/** Erases the account behind an APPROVED request. A company admin takes the company's logins with them. */
export const eraseAccount = async (request) => {
    if (request.requesterModel === 'Vendor') return eraseVendor(request.requesterId);
    const user = await User.findById(request.requesterId).select('role companyId').lean();
    if (!user) return;
    if (user.role === 'b2bAdmin' && user.companyId) {
        await B2BCompany.updateOne({ _id: user.companyId }, { $set: { status: 'Inactive' } });
        const members = await User.find({ companyId: user.companyId, _id: { $ne: user._id } }).select('_id').lean();
        for (const member of members) await eraseUser(member._id);
    }
    await eraseUser(user._id);
};

const notifyAdmins = async (title, message, data) => {
    const admins = await Admin.find({ isActive: true }).select('_id').lean();
    await Promise.allSettled(admins.map((a) => Notification.create({ recipientId: a._id, recipientType: 'admin', title, message, type: 'system', data })));
};

/**
 * Deletes every retail account whose 30 days are over. Each request is claimed atomically, so a
 * restore or a second server instance running at the same moment cannot process it twice.
 */
export const runDueDeletions = async (now = new Date()) => {
    const due = await AccountDeletionRequest.find({ role: 'customer', status: 'PENDING', scheduledFor: { $ne: null, $lte: now } }).select('_id').lean();
    let deleted = 0;
    for (const { _id } of due) {
        const request = await AccountDeletionRequest.findOne({ _id, status: 'PENDING' });
        if (!request) continue;
        try {
            const blockers = await getBlockers(request);
            if (blockers.length) {
                // Something arrived after the request (a late refund to the wallet, say): a person has to look.
                request.scheduledFor = null;
                request.adminRemarks = `Automatic deletion stopped: ${blockers.join('; ')}.`;
                await request.save();
                await notifyAdmins('Account deletion needs review', `${request.requesterInfo?.name || 'A customer'}'s account was due for deletion but has: ${blockers.join('; ')}.`, { requestId: String(_id) });
                continue;
            }
            const claimed = await AccountDeletionRequest.findOneAndUpdate(
                { _id, status: 'PENDING' },
                { $set: { status: 'APPROVED', reviewedAt: now, adminRemarks: `Deleted automatically after ${GRACE_DAYS} days.` } },
                { new: true },
            );
            if (!claimed) continue;
            const { email, name } = claimed.requesterInfo || {};
            try {
                await eraseAccount(claimed);
            } catch (err) {
                await AccountDeletionRequest.updateOne({ _id }, { $set: { status: 'PENDING', reviewedAt: null, adminRemarks: '' } });
                throw err;
            }
            await AccountDeletionRequest.updateOne({ _id }, { $set: { requesterInfo: { name: 'Deleted User' }, additionalFeedback: '' } });
            deleted += 1;
            if (email) {
                sendEmail({
                    to: email,
                    subject: 'Your PLE account has been deleted',
                    text: `Hello ${name || ''},\n\nThe ${GRACE_DAYS}-day period is over and your PLE account has been deleted. Your personal details have been removed. We keep order and invoice records, as the law requires.\n\nRegards,\nTeam PLE`,
                }).catch((err) => console.warn(`[Account Deletion] Email failed: ${err.message}`));
            }
        } catch (err) {
            console.error(`[Account Deletion] Request ${_id} failed, will retry next run: ${err.message}`);
        }
    }
    return deleted;
};

export const startAccountDeletionService = () => {
    const run = () => runDueDeletions().catch((err) => console.error('[Account Deletion] Scheduled run failed:', err.message));
    run();
    setInterval(run, 60 * 60 * 1000);
};
