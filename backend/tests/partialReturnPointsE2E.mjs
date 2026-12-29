// Returning part of an order gives back, and takes back, only that part of its loyalty points.
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', FIREBASE_SERVICE_ACCOUNT: '' });
let passed = 0, failed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(server.getUri('points'));
try {
    const load = async (p) => (await import(`../src/${p}`)).default;
    const User = await load('models/User.model.js');
    const Order = await load('models/Order.model.js');
    const ReturnRequest = await load('models/ReturnRequest.model.js');
    const Tx = await load('models/LoyaltyTransaction.model.js');
    const userOrders = await import('../src/modules/user/controllers/order.controller.js');
    const adminReturns = await import('../src/modules/admin/controllers/return.controller.js');
    const loyalty = await import('../src/services/loyalty.service.js');
    const call = (handler, req) => new Promise((resolve) => {
        const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
        handler(req, res, (e) => resolve({ status: e.statusCode || 500, body: { message: e.message } }));
    });
    const vendorId = new mongoose.Types.ObjectId();
    const admin = { id: String(new mongoose.Types.ObjectId()), role: 'superadmin' };
    let n = 0;

    // Two ₹500 lamps, 200 points spent (₹40 off), 48 points earned on delivery.
    const setup = async () => {
        n += 1;
        const user = await User.create({ name: 'Cara', email: `cara${n}@example.com`, password: 'Test@12345', role: 'customer', isVerified: true });
        await User.updateOne({ _id: user._id }, { loyaltyPointsBalance: 48, lifetimeEarned: 248, lifetimeRedeemed: 200 });
        const items = [{ _id: new mongoose.Types.ObjectId(), productId: new mongoose.Types.ObjectId(), vendorId, name: 'Lamp', quantity: 2, price: 500 }];
        const _id = (await Order.collection.insertOne({ orderId: `ORD-P${n}`, userId: user._id, paymentMethod: 'cod', paymentStatus: 'paid', status: 'delivered', deliveredAt: new Date(), subtotal: 1000, couponDiscount: 0, loyaltyDiscount: 40, loyaltyPointsRedeemed: 200, loyaltyPointsEarned: 48, total: 960, items, vendorItems: [{ vendorId, items, status: 'delivered' }] })).insertedId;
        await Tx.create({ userId: user._id, orderId: _id, points: 200, type: 'redeem', description: 'spent', balanceAfterTransaction: 0 });
        await Tx.create({ userId: user._id, orderId: _id, points: 48, type: 'earn', description: 'earned', balanceAfterTransaction: 48 });
        return { user, orderId: `ORD-P${n}`, _id, item: items[0] };
    };
    const returnOne = async (s) => {
        const r = await call(userOrders.createReturnRequest, { params: { id: s.orderId }, user: { id: String(s.user._id), role: 'customer' }, body: { reason: 'Defective Item', items: [{ orderItemId: String(s.item._id), productId: String(s.item.productId), quantity: 1 }] } });
        if (!r.body.data) throw new Error(r.body.message);
        const id = String((await ReturnRequest.findOne({ returnId: r.body.data.returnId }).lean())._id);
        await call(adminReturns.updateReturnRequestStatus, { params: { id }, user: admin, body: { status: 'approved' } });
        const act = (body) => call(adminReturns.updateReturnRequestStatus, { params: { id }, user: admin, body });
        await act({ status: 'completed', refundStatus: 'processed' }); // refund starts waiting
        return () => act({ refundStatus: 'processed', manualRefundReference: 'UTR1' }); // then gets paid
    };
    const balance = async (s) => (await User.findById(s.user._id).lean()).loyaltyPointsBalance;

    const a = await setup();
    const pay = await returnOne(a);
    let got = await balance(a);
    check(`first lamp back: balance 48 - 24 + 100 = 124 (got ${got})`, got === 124);
    await pay();
    got = await balance(a);
    check(`recording the transfer does not move points again (got ${got})`, got === 124);
    await returnOne(a);
    got = await balance(a);
    check(`second lamp back: balance is the 200 they started with (got ${got})`, got === 200);
    const user = await User.findById(a.user._id).lean();
    check(`lifetime totals back to 200 earned, 0 redeemed (got ${user.lifetimeEarned}/${user.lifetimeRedeemed})`, user.lifetimeEarned === 200 && user.lifetimeRedeemed === 0);

    const b = await setup();
    await returnOne(b);
    await loyalty.reverseEarnedPoints(b.user._id, b._id);
    await loyalty.restoreRedeemedPoints(b.user._id, b._id);
    got = await balance(b);
    check(`whole-order reversal after a part return only does the rest (got ${got})`, got === 200);
    await loyalty.restoreRedeemedPoints(b.user._id, b._id);
    got = await balance(b);
    check(`running it twice changes nothing (got ${got})`, got === 200);

    // A coupon on the order does not change the share: one of two equal lamps is still half.
    const k = await setup();
    await Order.collection.updateOne({ _id: k._id }, { $set: { couponDiscount: 100, 'items.0.discount': 100, 'vendorItems.0.items.0.discount': 100 } });
    await returnOne(k);
    got = await balance(k);
    check(`with a coupon, one of two lamps is still half (got ${got})`, got === 124);
} finally {
    await mongoose.disconnect();
    await server.stop();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
