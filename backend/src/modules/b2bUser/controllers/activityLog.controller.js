/**
 * Company activity feed for the company admin: orders, RFQs, wallet movements, wallet requests and
 * new employees, newest first. Read from the records themselves, so it also covers older activity.
 */
import asyncHandler from '../../../utils/asyncHandler.js';
import ApiResponse from '../../../utils/ApiResponse.js';
import ApiError from '../../../utils/ApiError.js';
import User from '../../../models/User.model.js';
import Order from '../../../models/Order.model.js';
import RFQ from '../../../models/RFQ.model.js';
import WalletTransaction from '../../../models/WalletTransaction.model.js';
import WalletRequest from '../../../models/WalletRequest.model.js';

const PAGE_SIZE = 20;
const PER_SOURCE_LIMIT = 300;
const rupees = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

// GET /api/b2b-user/admin/activity-logs?page=1
export const getCompanyActivityLogs = asyncHandler(async (req, res) => {
    const admin = await User.findById(req.user.id).select('companyId').lean();
    if (!admin?.companyId) throw new ApiError(404, 'Company not found.');
    const companyId = admin.companyId;

    const members = await User.find({ companyId, role: { $in: ['b2bAdmin', 'b2bEmployee'] } })
        .select('name role createdAt').lean();
    const nameOf = new Map(members.map((m) => [String(m._id), m.name || 'Team member']));
    const memberIds = members.map((m) => m._id);
    const who = (id) => nameOf.get(String(id || '')) || 'Team member';
    const newest = (query) => query.sort({ createdAt: -1 }).limit(PER_SOURCE_LIMIT).lean();

    const [orders, rfqs, transactions, walletRequests] = await Promise.all([
        newest(Order.find({ userId: { $in: memberIds }, isDeleted: { $ne: true } }).select('orderId userId total status createdAt cancelledAt')),
        newest(RFQ.find({ companyId }).select('rfqId title createdByAdminId createdByEmployeeId quantity createdAt')),
        newest(WalletTransaction.find({ userId: { $in: memberIds }, status: 'completed' }).select('userId type amount description createdAt')),
        newest(WalletRequest.find({ companyId }).select('requestNumber employeeId amount status decidedAt decidedBy createdAt')),
    ]);

    const events = [];
    const add = (type, at, actor, message) => { if (at) events.push({ type, at, actor, message }); };

    for (const o of orders) {
        add('order', o.createdAt, who(o.userId), `Placed order ${o.orderId} for ${rupees(o.total)}`);
        if (o.status === 'cancelled') add('order', o.cancelledAt, who(o.userId), `Order ${o.orderId} was cancelled`);
    }
    for (const r of rfqs) {
        add('rfq', r.createdAt, who(r.createdByEmployeeId || r.createdByAdminId), `Raised RFQ ${r.rfqId}${r.title ? ` (${r.title})` : ''}`);
    }
    for (const t of transactions) {
        add('wallet', t.createdAt, who(t.userId), `${t.type === 'credit' ? '+' : '-'}${rupees(t.amount)} · ${t.description}`);
    }
    for (const w of walletRequests) {
        add('wallet_request', w.createdAt, who(w.employeeId), `Requested ${rupees(w.amount)} wallet funds (${w.requestNumber})`);
        if (['approved', 'rejected'].includes(w.status)) add('wallet_request', w.decidedAt, who(w.decidedBy), `Wallet request ${w.requestNumber} ${w.status}`);
    }
    for (const m of members) {
        if (m.role === 'b2bEmployee') add('employee', m.createdAt, who(m._id), 'Joined the company as an employee');
    }

    events.sort((a, b) => new Date(b.at) - new Date(a.at));
    const pages = Math.max(1, Math.ceil(events.length / PAGE_SIZE));
    const page = Math.min(Math.max(parseInt(req.query.page, 10) || 1, 1), pages);
    res.status(200).json(new ApiResponse(200, {
        logs: events.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
        total: events.length,
        page,
        pages,
    }, 'Activity logs fetched.'));
});
