/**
 * Money reserved on a company PO for a long time is reported, never released automatically:
 * releasing it while the order is still open would let the same value be spent twice.
 */
import Order from '../models/Order.model.js';
import User from '../models/User.model.js';
import { createNotification } from './notification.service.js';

const RUN_EVERY_MS = 60 * 60 * 1000;
const BATCH_SIZE = 200;

export const reservationAlertDays = () => {
    const days = Number(process.env.PO_RESERVATION_ALERT_DAYS);
    return Number.isFinite(days) && days > 0 ? days : 7;
};

/** Alerts once per order. Returns how many alerts were raised. */
export const alertStaleReservations = async (now = new Date()) => {
    const days = reservationAlertDays();
    const orders = await Order.find({
        'companyPo.poId': { $exists: true },
        'companyPo.reservedAmount': { $gt: 0 },
        'companyPo.staleAlertAt': { $exists: false },
        status: { $ne: 'cancelled' },
        createdAt: { $lte: new Date(now.getTime() - days * 864e5) },
    }).select('orderId userId companyPo').limit(BATCH_SIZE).lean();

    let raised = 0;
    for (const order of orders) {
        // Claimed first, so two servers cannot both send it.
        const claim = await Order.updateOne({ _id: order._id, 'companyPo.staleAlertAt': { $exists: false } }, { $set: { 'companyPo.staleAlertAt': now } });
        if (!claim.modifiedCount) continue;
        raised += 1;
        const message = `Order ${order.orderId} has kept ₹${order.companyPo.reservedAmount.toLocaleString('en-IN')} reserved on PO ${order.companyPo.poNumber} for more than ${days} days. It is not released automatically: complete or cancel the order.`;
        const buyer = await User.findById(order.userId).select('companyId').lean();
        const admins = buyer?.companyId ? await User.find({ companyId: buyer.companyId, role: 'b2bAdmin' }).select('_id').lean() : [];
        const notices = [
            { recipientType: 'admin' },
            ...[...new Set([String(order.userId), ...admins.map((a) => String(a._id))])].map((recipientId) => ({ recipientType: 'user', recipientId })),
        ];
        await Promise.all(notices.map((to) => createNotification({ ...to, title: 'PO reservation open for too long', message, type: 'system', data: { orderId: order.orderId } })
            .catch((e) => console.warn('[POReservationAlert] notification failed:', e.message))));
    }
    return raised;
};

export const startPoReservationAlertService = () => {
    let running = false;
    const run = async () => {
        if (running) return;
        running = true;
        try {
            await alertStaleReservations();
        } catch (err) {
            console.error('[POReservationAlert] Run failed:', err.message);
        } finally {
            running = false;
        }
    };
    setInterval(run, RUN_EVERY_MS).unref();
    run();
};
