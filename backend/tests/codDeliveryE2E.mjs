// Delivering a cash order marks it paid; the seller sees a courier shipment only when one was booked.
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', FIREBASE_SERVICE_ACCOUNT: '' });
let passed = 0, failed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };

const server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
await mongoose.connect(server.getUri('cod'));
try {
    const load = async (p) => (await import(`../src/${p}`)).default;
    const Order = await load('models/Order.model.js');
    const DeliveryShipment = await load('models/DeliveryShipment.model.js');
    const { handleOrderStatusTransition } = await import('../src/services/orderStatus.service.js');
    const vendorOrders = await import('../src/modules/vendor/controllers/order.controller.js');
    const call = (handler, req) => new Promise((resolve) => {
        const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
        handler(req, res, (e) => resolve({ status: e.statusCode || 500, body: { message: e.message } }));
    });
    const vendorId = new mongoose.Types.ObjectId();
    const make = async (orderId, extra) => (await Order.collection.insertOne({ orderId, userId: new mongoose.Types.ObjectId(), status: 'shipped', paymentStatus: 'pending', total: 590, trackingNumber: `TRK-${orderId}`, items: [], vendorItems: [{ vendorId, items: [], status: 'shipped' }], ...extra })).insertedId;
    const deliver = async (id, to = 'delivered') => {
        await handleOrderStatusTransition(await Order.findById(id), to, { notifyCustomer: false });
        return (await Order.findById(id).lean()).paymentStatus;
    };

    check('delivered cash-on-delivery order is paid', (await deliver(await make('A', { paymentMethod: 'cod' }))) === 'paid');
    check('delivered cash order is paid', (await deliver(await make('B', { paymentMethod: 'cash' }))) === 'paid');
    check('delivered bank-transfer order is not assumed paid', (await deliver(await make('C', { paymentMethod: 'bank' }))) === 'pending');
    check('cash order still on the way stays pending', (await deliver(await make('D', { paymentMethod: 'cod' }), 'out_for_delivery')) === 'pending');

    await make('E', { paymentMethod: 'cod' });
    const view = async () => (await call(vendorOrders.getVendorOrderById, { params: { id: 'E' }, user: { id: String(vendorId), role: 'vendor' } })).body.data;
    const before = await view();
    check('no courier shipment until one is booked', before.shipment === null && before.trackingNumber === 'TRK-E');
    await DeliveryShipment.create({ orderId: 'E', providerName: 'shiprocket', awbCode: 'AWB1', status: 'created' });
    check('booked shipment is shown', (await view()).shipment?.awbCode === 'AWB1');
} finally {
    await mongoose.disconnect();
    await server.stop();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
