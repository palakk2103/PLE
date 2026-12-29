// A cash order's refund stays pending until the company records the bank/UPI transfer.
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', FIREBASE_SERVICE_ACCOUNT: '' });
let passed = 0, failed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(server.getUri('refund'));
try {
    const load = async (p) => (await import(`../src/${p}`)).default;
    const User = await load('models/User.model.js');
    const Order = await load('models/Order.model.js');
    const ReturnRequest = await load('models/ReturnRequest.model.js');
    const Notification = await load('models/Notification.model.js');
    const vendorReturns = await import('../src/modules/vendor/controllers/return.controller.js');
    const adminReturns = await import('../src/modules/admin/controllers/return.controller.js');
    const call = (handler, req) => new Promise((resolve) => {
        const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
        handler(req, res, (e) => resolve({ status: e.statusCode || 500, body: { message: e.message } }));
    });

    const user = await User.create({ name: 'Cara', email: 'cara@example.com', password: 'Test@12345', role: 'customer', isVerified: true });
    const vendorId = new mongoose.Types.ObjectId();
    const productId = new mongoose.Types.ObjectId();
    const make = async () => {
        const order = (await Order.collection.insertOne({ orderId: `ORD-${new mongoose.Types.ObjectId()}`, userId: user._id, paymentMethod: 'cash', paymentStatus: 'pending', status: 'delivered', total: 590, items: [{ productId, vendorId, quantity: 1, price: 500 }], vendorItems: [{ vendorId, items: [{ productId, quantity: 1, price: 500 }], status: 'delivered' }] })).insertedId;
        return (await ReturnRequest.collection.insertOne({ orderId: order, userId: user._id, vendorId, items: [{ productId, quantity: 1 }], reason: 'Defective Item', status: 'approved', refundStatus: 'pending', refundAmount: 590, refundDestination: 'Original Payment Method', createdAt: new Date() })).insertedId;
    };
    const read = (id) => ReturnRequest.findById(id).lean();
    const told = async (pattern) => Notification.countDocuments({ recipientId: user._id, message: pattern });
    const vendor = (id, body) => call(vendorReturns.updateVendorReturnRequestStatus, { params: { id: String(id) }, user: { id: String(vendorId) }, body });
    const admin = (id, body) => call(adminReturns.updateReturnRequestStatus, { params: { id: String(id) }, user: { id: String(new mongoose.Types.ObjectId()), role: 'superadmin' }, body });

    const first = await make();
    const res = await vendor(first, { status: 'completed', refundStatus: 'processed' });
    let doc = await read(first);
    check('seller can complete the return', res.status === 200 && doc.status === 'completed');
    check('order is not shown as refunded before the transfer', (await Order.findById(doc.orderId).lean()).paymentStatus === 'pending');
    check('cash refund stays pending', doc.refundStatus === 'pending' && doc.refundDetails.destination === 'Bank/UPI Transfer (Manual)');
    check('customer is not told it was paid', (await told(/successfully processed/)) === 0 && (await told(/will be paid to you/)) === 1);
    check('seller cannot mark it paid', (await vendor(first, { refundStatus: 'processed' })).status === 409);
    await admin(first, { refundStatus: 'processed' });
    check('admin without a reference leaves it pending', (await read(first)).refundStatus === 'pending' && (await told(/will be paid to you/)) === 1);
    await admin(first, { refundStatus: 'processed', manualRefundReference: 'UTR123456' });
    doc = await read(first);
    check('admin with a reference marks it paid', doc.refundStatus === 'processed' && doc.refundDetails.reference === 'UTR123456');
    check('customer is told once it is paid', (await told(/successfully processed/)) === 1);

    const second = await make();
    await admin(second, { status: 'completed', refundStatus: 'processed' });
    check('admin flow also waits for the transfer', (await read(second)).refundStatus === 'pending');

    // Points paid part of the order: that part is restored as points, not refunded as cash.
    const userOrders = await import('../src/modules/user/controllers/order.controller.js');
    const items = [{ _id: new mongoose.Types.ObjectId(), productId, vendorId, name: 'Lamp', quantity: 2, price: 250, gstAmount: 90 }];
    await Order.collection.insertOne({ orderId: 'ORD-POINTS', userId: user._id, paymentMethod: 'cod', paymentStatus: 'pending', status: 'delivered', deliveredAt: new Date(), subtotal: 500, couponDiscount: 0, loyaltyDiscount: 40, total: 550, items, vendorItems: [{ vendorId, items, status: 'delivered' }] });
    const ask = async (quantity) => {
        const r = await call(userOrders.createReturnRequest, { params: { id: 'ORD-POINTS' }, user: { id: String(user._id), role: 'customer' }, body: { reason: 'Defective Item', items: [{ orderItemId: String(items[0]._id), productId: String(productId), quantity }] } });
        return r.body.data ? Number((await ReturnRequest.findOne({ returnId: r.body.data.returnId }).lean()).refundAmount) : r.body.message;
    };
    const half = await ask(1);
    const rest = await ask(1);
    check(`half the order refunds half of what was paid (got ${half})`, half === 275);
    check(`both halves add up to the amount paid (got ${half} + ${rest})`, half + rest === 550);
} finally {
    await mongoose.disconnect();
    await server.stop();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
