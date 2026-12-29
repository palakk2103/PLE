// Usage (from /backend): node tests/gstSellerEarningsE2E.mjs
// End-to-end (in-memory MongoDB): the GST the buyer pays on top of the price reaches the seller
// in its earnings (commission unchanged), and the seller's invoice total never counts the GST of
// tax-inclusive items twice. Never touches Atlas / email / push.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import http from 'http';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = `${BACKEND}/src`;
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${SRC}/${p}`).href);

const { MongoMemoryReplSet } = reqB('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
process.env.MONGO_URI = mem.getUri('ple_gst_earnings_e2e');
// These tests are not about KYC: let their bare vendors through the document gate
process.env.VENDOR_KYC_GATE = 'off';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '1';
process.env.SMTP_USER = 'nobody';
process.env.SMTP_PASS = 'nobody';
process.env.FIREBASE_SERVICE_ACCOUNT = '';
process.env.SHIPROCKET_EMAIL = '';
process.env.SHIPROCKET_PASSWORD = '';
process.env.NODE_ENV = 'development';
delete process.env.PLATFORM_GST_STATE;

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const n of ['User', 'Vendor', 'ManagedShop', 'Product', 'Order', 'Invoice', 'Coupon', 'Commission', 'VendorWallet']) M[n] = (await imp(`models/${n}.model.js`)).default;
const { generateInvoiceForOrder } = await imp('services/invoice.service.js');
const { ensureOrderCommissions } = await imp('services/commission.service.js');
const { recordDeliveredEarnings } = await imp('services/vendorWallet.service.js');
const { gstChargedOnTop, groupGstChargedOnTop } = await imp('utils/gstUtils.js');

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, {
        method,
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data };
};

// ── seed: Madhya Pradesh seller (10% commission), Madhya Pradesh buyer
const pw = '$2a$12$abcdefghijklmnopqrstuuDummyHashNotUsedForLoginxxxxxxxx';
const CUST = (await M.User.collection.insertOne({ name: 'Earn Buyer', email: 'earnbuyer@example.com', password: pw, role: 'customer', isActive: true, isVerified: true, phone: '9000000001', createdAt: new Date() })).insertedId;
const V = (await M.Vendor.collection.insertOne({ name: 'Indore Seller', storeName: 'Indore Seller', email: 'indore@e2e.test', password: pw, status: 'approved', isVerified: true, isActive: true, commissionRate: 10, gstNumber: '23ABCDE1234F1Z5', shippingEnabled: false, createdAt: new Date() })).insertedId;
const SHOP = (await M.ManagedShop.collection.insertOne({ name: 'PLE Store', status: 'active', gst: '23ABCDE1234F1Z5', address: 'Indore, Madhya Pradesh', createdAt: new Date() })).insertedId;
const mkProduct = async (name, extra) => (await M.Product.collection.insertOne({ name, slug: name.toLowerCase().replace(/\s/g, '-'), price: 300, stockQuantity: 100, stock: 'in_stock', isActive: true, isVisible: true, approvalStatus: 'approved', gstMode: 'custom', gstRate: 18, taxIncluded: false, listingType: 'vendor_direct', vendorId: V, createdAt: new Date(), ...extra })).insertedId;
const P_TOP = await mkProduct('Hit Pack');                                          // ₹300, 18% on top
const P_INCL = await mkProduct('Incl Pack', { price: 1180, taxIncluded: true });   // ₹1180 incl. ₹180 GST
const P_MANAGED = await mkProduct('Managed Pack', { price: 1000, shopId: SHOP, listingType: 'admin_managed_listing', negotiatedSupplyPrice: 800 });
await M.Coupon.create({ code: 'HUNDRED', type: 'fixed', value: 100, isActive: true });

const T = signAccessToken({ id: String(CUST), role: 'customer', name: 'Earn Buyer', email: 'earnbuyer@example.com' });
const addr = { name: 'Earn Buyer', email: 'earnbuyer@example.com', phone: '9000000001', address: '1 Test Street', city: 'Bhopal', state: 'Madhya Pradesh', zipCode: '462001', country: 'India' };
const order = async (lines, couponCode) => {
    const r = await api(T, 'POST', '/user/orders', { items: lines.map(([productId, quantity]) => ({ productId: String(productId), quantity })), shippingAddress: addr, paymentMethod: 'cod', ...(couponCode ? { couponCode } : {}) });
    if (r.status >= 300) return { error: `${r.status} ${r.body?.message}` };
    return M.Order.findOne({ userId: CUST }).sort({ createdAt: -1, _id: -1 }).lean();
};
const commOf = (o, vendorId) => M.Commission.findOne({ orderId: o._id, vendorId }).lean();
const sellerOnInvoice = async (o, vendorId) => {
    // Checkout generates the invoice in the background: wait for it rather than racing it.
    for (let i = 0; i < 50 && !(await M.Invoice.exists({ orderId: o._id })); i++) await new Promise((r) => setTimeout(r, 100));
    await generateInvoiceForOrder(String(o._id));
    const inv = await M.Invoice.findOne({ orderId: o._id }).lean();
    return inv?.sellerBreakdown?.find((s) => String(s.vendorId) === String(vendorId));
};

console.log('In-memory DB ready.\n');

// ── helpers (pure)
check('helper: only GST on top is counted', gstChargedOnTop([{ gstAmount: 270 }, { gstAmount: 180, taxIncluded: true }]) === 270, 'ok');
check('helper: legacy group without item GST falls back to stored tax', groupGstChargedOnTop({ tax: 50, items: [{}] }) === 50, 'ok');
check('helper: group tax minus inclusive GST', groupGstChargedOnTop({ tax: 450, items: [{ gstAmount: 270 }, { gstAmount: 180, taxIncluded: true }] }) === 270, 'ok');

// A. Screenshot case: 5 × ₹300 @18% on top
{
    const o = await order([[P_TOP, 5]]);
    check('A: order placed', !!o?._id, o?.error || o?.orderId);
    check('A: customer pays 1770 (unchanged)', o?.total === 1770 && o?.tax === 270, [o?.total, o?.tax]);
    check('A: CGST 135 + SGST 135', o?.taxBreakdown?.cgst === 135 && o?.taxBreakdown?.sgst === 135, o?.taxBreakdown);
    const c = await commOf(o, V);
    check('A: commission unchanged (150)', c?.commission === 150 && c?.subtotal === 1500, [c?.commission, c?.subtotal]);
    check('A: gstCollected 270', c?.gstCollected === 270, c?.gstCollected);
    check('A: seller earns 1500 - 150 + 270 = 1620', c?.vendorEarnings === 1620, c?.vendorEarnings);
    check('A: seller + platform = customer paid', c.vendorEarnings + c.commission === o.total, c.vendorEarnings + c.commission);
    const sb = await sellerOnInvoice(o, V);
    check('A: invoice seller total 1770', sb?.total === 1770, sb?.total);
    check('A: invoice seller payable 1620', sb?.sellerPayableAmount === 1620, sb?.sellerPayableAmount);

    // Wallet: the full earning (incl. GST) goes on hold at delivery
    await recordDeliveredEarnings(o);
    const w = await M.VendorWallet.findOne({ vendorId: V }).lean();
    check('A: wallet on hold 1620 after delivery', w?.onHold === 1620 && w?.totalCommission === 150, [w?.onHold, w?.totalCommission]);
}

// B. Tax-inclusive: 1 × ₹1180 (GST ₹180 inside the price)
{
    const o = await order([[P_INCL, 1]]);
    check('B: customer pays 1180 (unchanged)', o?.total === 1180 && o?.tax === 180, [o?.total, o?.tax]);
    const c = await commOf(o, V);
    check('B: nothing added on top (gstCollected 0)', c?.gstCollected === 0, c?.gstCollected);
    check('B: seller earning unchanged 1180 - 118 = 1062', c?.commission === 118 && c?.vendorEarnings === 1062, [c?.commission, c?.vendorEarnings]);
    const sb = await sellerOnInvoice(o, V);
    check('B: invoice seller total 1180 (was 1360)', sb?.total === 1180, sb?.total);
    check('B: invoice still shows GST 180', sb?.tax === 180, sb?.tax);

    // An invoice saved with the old, double-counted total is corrected when next opened
    await M.Invoice.updateOne({ orderId: o._id }, { $set: { 'sellerBreakdown.0.total': 1360 } });
    const fixed = await sellerOnInvoice(o, V);
    check('B: old saved invoice total corrected to 1180', fixed?.total === 1180, fixed?.total);
}

// C. Coupon: 5 × ₹300 with ₹100 off → GST on 1400
{
    const o = await order([[P_TOP, 5]], 'HUNDRED');
    check('C: customer pays 1500 - 100 + 252 = 1652', o?.total === 1652 && o?.tax === 252, [o?.total, o?.tax]);
    const c = await commOf(o, V);
    check('C: commission on pre-coupon subtotal (150, unchanged rule)', c?.commission === 150, c?.commission);
    check('C: seller earns 1500 - 150 + 252 = 1602', c?.gstCollected === 252 && c?.vendorEarnings === 1602, [c?.gstCollected, c?.vendorEarnings]);
    const sb = await sellerOnInvoice(o, V);
    check('C: invoice seller total 1652', sb?.total === 1652, sb?.total);
}

// D. Mixed cart (on-top + inclusive, same seller)
{
    const o = await order([[P_TOP, 5], [P_INCL, 1]]);
    check('D: customer pays 1500 + 270 + 1180 = 2950', o?.total === 2950 && o?.tax === 450, [o?.total, o?.tax]);
    const c = await commOf(o, V);
    check('D: gstCollected only the on-top 270', c?.gstCollected === 270, c?.gstCollected);
    check('D: seller earns 2680 - 268 + 270 = 2682', c?.commission === 268 && c?.vendorEarnings === 2682, [c?.commission, c?.vendorEarnings]);
    check('D: seller + platform = customer paid', Math.round((c.vendorEarnings + c.commission) * 100) === Math.round(o.total * 100), c.vendorEarnings + c.commission);
    const sb = await sellerOnInvoice(o, V);
    check('D: invoice seller total 2950', sb?.total === 2950, sb?.total);
}

// E. Admin-managed listing: shop earns supply price + GST, admin margin unchanged
{
    const o = await order([[P_MANAGED, 1]]);
    check('E: customer pays 1000 + 180 GST + delivery', o?.tax === 180 && o?.total === 1180 + (o?.shipping || 0), [o?.total, o?.tax, o?.shipping]);
    const c = await commOf(o, SHOP);
    check('E: admin margin unchanged (200)', c?.commission === 200, c?.commission);
    check('E: shop earns 800 + 180 = 980', c?.gstCollected === 180 && c?.vendorEarnings === 980, [c?.gstCollected, c?.vendorEarnings]);
}

// F. RFQ / Multi-RFQ / Source Now path (ensureOrderCommissions)
{
    const item = { productId: P_TOP, vendorId: V, name: 'Quoted', price: 500, quantity: 2, gstRate: 18, gstAmount: 180, taxableAmount: 1000, taxIncluded: false };
    const [o] = await M.Order.create([{
        orderId: `ORD-RFQ-${Date.now()}`, userId: CUST, items: [item],
        vendorItems: [{ vendorId: V, vendorName: 'Indore Seller', items: [item], subtotal: 1000, shipping: 0, tax: 180, discount: 0, status: 'pending' }],
        shippingAddress: addr, paymentMethod: 'card', paymentStatus: 'paid', subtotal: 1000, shipping: 0, tax: 180, discount: 0, total: 1180,
        trackingNumber: `TRK${Date.now()}`, orderType: 'rfq',
    }]);
    const created = await ensureOrderCommissions(o.toObject());
    const c = await commOf(o, V);
    check('F: RFQ commission created once', created === 1, created);
    check('F: RFQ seller earns 1000 - 100 + 180 = 1080', c?.commission === 100 && c?.gstCollected === 180 && c?.vendorEarnings === 1080, [c?.commission, c?.gstCollected, c?.vendorEarnings]);
    check('F: second call is a no-op', (await ensureOrderCommissions(o.toObject())) === 0, 'ok');
}

// G. Seller earnings API returns the GST field for the Earnings screen
{
    const VT = signAccessToken({ id: String(V), role: 'vendor', name: 'Indore Seller', email: 'indore@e2e.test' });
    const r = await api(VT, 'GET', '/vendor/earnings');
    const rows = r.data?.commissions || [];
    check('G: earnings API reachable', r.status === 200, `${r.status} ${r.body?.message || ''}`);
    check('G: rows carry gstCollected', rows.length > 0 && rows.some((x) => x.gstCollected === 270), rows.map((x) => x.gstCollected));
}

// H. Consumer RFQ: a tax-inclusive quote must not get GST added again
{
    const Address = (await imp('models/Address.model.js')).default;
    await Address.collection.insertOne({ userId: CUST, name: 'Home', fullName: 'Earn Buyer', phone: '9000000001', address: '1 Test Street', city: 'Bhopal', state: 'Madhya Pradesh', zipCode: '462001', country: 'India', isDefault: true, createdAt: new Date() });
    const VT = signAccessToken({ id: String(V), role: 'vendor', name: 'Indore Seller', email: 'indore@e2e.test' });
    const rfqOrder = async (productId, quantity, price) => {
        const c = await api(T, 'POST', '/user/consumer-rfq', { productId: String(productId), quantity, message: 'Best price?' });
        const id = c.data?._id || c.data?.id;
        if (!id) return { error: `create ${c.status} ${c.body?.message}` };
        const q = await api(VT, 'POST', `/vendor/consumer-rfq/${id}/quote`, { price, message: 'Deal' });
        if (q.status >= 300) return { error: `quote ${q.status} ${q.body?.message}` };
        const d = (await api(T, 'GET', `/user/consumer-rfq/${id}`)).data;
        const acc = await api(T, 'POST', `/user/consumer-rfq/${id}/accept`, { offerVersion: d?.currentOffer?.version });
        if (acc.status >= 300) return { error: `accept ${acc.status} ${acc.body?.message}` };
        const o = await M.Order.findOne({ rfqId: id }).lean();
        return { o, d, c: o && await commOf(o, V) };
    };

    const inc = await rfqOrder(P_INCL, 2, 1180); // 2 × ₹1180 incl. GST → GST 360 inside 2360
    check('H: RFQ detail tells the screen the price includes GST', inc.d?.productId?.taxIncluded === true, inc.d?.productId?.taxIncluded ?? inc.error);
    check('H: inclusive RFQ order total 2360 (was 2720)', inc.o?.total === 2360 && inc.o?.subtotal === 2360, [inc.o?.total, inc.o?.subtotal, inc.error]);
    check('H: inclusive RFQ still reports GST 360 inside the price', inc.o?.tax === 360 && inc.o?.items?.[0]?.taxableAmount === 2000, [inc.o?.tax, inc.o?.items?.[0]?.taxableAmount]);
    check('H: inclusive RFQ seller earns 2360 - 236 = 2124', inc.c?.commission === 236 && inc.c?.gstCollected === 0 && inc.c?.vendorEarnings === 2124, [inc.c?.commission, inc.c?.gstCollected, inc.c?.vendorEarnings]);
    check('H: inclusive RFQ: seller + platform = customer pays', inc.c && inc.c.vendorEarnings + inc.c.commission === inc.o.total, inc.c && inc.c.vendorEarnings + inc.c.commission);

    const top = await rfqOrder(P_TOP, 10, 280); // 10 × ₹280 + 18% on top
    check('H: GST-on-top RFQ unchanged: 2800 + 504 = 3304', top.o?.total === 3304 && top.o?.tax === 504, [top.o?.total, top.o?.tax, top.error]);
    check('H: GST-on-top RFQ seller earns 2800 - 280 + 504 = 3024', top.c?.vendorEarnings === 3024, top.c?.vendorEarnings);
    check('H: on-top RFQ detail says GST not included', top.d?.productId?.taxIncluded === false, top.d?.productId?.taxIncluded);
}

// I. B2B single-item RFQ accept (/user/rfq/:id/accept): product GST rate, not a flat 18%
{
    const RFQ = (await imp('models/RFQ.model.js')).default;
    const P_FIVE = await mkProduct('Five Pack', { price: 100, gstRate: 5 });          // custom 5% on top
    const P_CAT = await mkProduct('Cat Pack', { price: 100, gstMode: 'category', gstRate: undefined }); // no own rate
    await M.Vendor.updateOne({ _id: V }, { $set: { defaultGstRate: 12 } });            // seller default 12%
    let n = 0;
    const accept = async (productId, quantity, price) => {
        const rfq = await RFQ.create({
            rfqId: `RFQ-GST-${Date.now()}-${n++}`, rfqType: 'managed', companyId: new mongoose.Types.ObjectId(), companyName: 'Acme',
            buyerId: CUST, productId, sellerId: V, quantity, targetPrice: price,
            timeline: [{ senderType: 'seller', senderId: V, price, quantity, notes: 'Our offer' }],
        });
        const r = await api(T, 'POST', `/user/rfq/${rfq._id}/accept`);
        if (r.status >= 300) return { error: `${r.status} ${r.body?.message}` };
        const o = await M.Order.findOne({ rfqId: rfq._id }).lean();
        await ensureOrderCommissions(o);
        return { o, c: await commOf(o, V), r };
    };

    const five = await accept(P_FIVE, 10, 100);
    check('I: 5% product → GST 50, total 1050 (was 1180 at flat 18%)', five.o?.tax === 50 && five.o?.total === 1050, [five.o?.tax, five.o?.total, five.error]);
    check('I: line stores its GST (rate 5, taxable 1000)', five.o?.items?.[0]?.gstRate === 5 && five.o?.items?.[0]?.gstAmount === 50 && five.o?.items?.[0]?.taxableAmount === 1000, five.o?.items?.[0] && [five.o.items[0].gstRate, five.o.items[0].gstAmount, five.o.items[0].taxableAmount]);
    check('I: MP seller → MP delivery: CGST 25 + SGST 25', five.o?.taxBreakdown?.cgst === 25 && five.o?.taxBreakdown?.sgst === 25 && five.o?.taxBreakdown?.igst === 0, five.o?.taxBreakdown);
    check('I: place of supply stored', five.o?.placeOfSupply?.code === '23', five.o?.placeOfSupply);
    check('I: seller earns 1000 - 100 + 50 = 950', five.c?.commission === 100 && five.c?.gstCollected === 50 && five.c?.vendorEarnings === 950, five.c && [five.c.commission, five.c.gstCollected, five.c.vendorEarnings]);
    const sb = await sellerOnInvoice(five.o, V);
    check('I: invoice seller total 1050, GST 50', sb?.total === 1050 && sb?.tax === 50, [sb?.total, sb?.tax]);

    const def = await accept(P_CAT, 10, 100);
    check('I: no product rate → seller default 12%: GST 120, total 1120', def.o?.tax === 120 && def.o?.total === 1120 && def.o?.items?.[0]?.gstRate === 12, [def.o?.tax, def.o?.total, def.o?.items?.[0]?.gstRate, def.error]);

    const incl = await accept(P_INCL, 2, 1180);
    check('I: tax-inclusive offer → total 2360 (was 2785.60), GST 360 inside', incl.o?.total === 2360 && incl.o?.tax === 360 && incl.o?.items?.[0]?.taxIncluded === true, [incl.o?.total, incl.o?.tax, incl.error]);
    check('I: inclusive seller earns 2360 - 236 = 2124', incl.c?.vendorEarnings === 2124 && incl.c?.gstCollected === 0, incl.c && [incl.c.vendorEarnings, incl.c.gstCollected]);

    const top = await accept(P_TOP, 5, 300);
    check('I: 18% product unchanged: 1500 + 270 = 1770', top.o?.total === 1770 && top.o?.tax === 270, [top.o?.total, top.o?.tax, top.error]);
    check('I: RFQ marked converted, order awaiting payment', top.o?.awaitingPayment === true && top.r?.data?.order?.orderId === top.o?.orderId, [top.o?.awaitingPayment, top.r?.data?.order?.orderId]);
    await M.Vendor.updateOne({ _id: V }, { $unset: { defaultGstRate: 1 } });
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
