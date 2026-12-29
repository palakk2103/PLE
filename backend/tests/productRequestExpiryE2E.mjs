// Usage (from /backend): node tests/productRequestExpiryE2E.mjs
// SourceNow fulfillment-window expiry, including requests saved before the Transaction Box existed
// (no `transactionProposals`, no `procurementState`). In-memory MongoDB.
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';

const BACKEND = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reqB = createRequire(`${BACKEND}/package.json`);
const imp = (p) => import(pathToFileURL(`${BACKEND}/src/${p}`).href);

const { MongoMemoryServer } = reqB('mongodb-memory-server');
const mem = await MongoMemoryServer.create();
Object.assign(process.env, { SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '' });
const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
await mongoose.connect(mem.getUri('ple_expiry'));

const { default: ProductRequest } = await imp('models/ProductRequest.model.js');
const { default: Vendor } = await imp('models/Vendor.model.js');
const { expireFulfillmentWindows } = await imp('services/productRequestExpiry.service.js');

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${JSON.stringify(actual)}`);
};
const past = new Date(Date.now() - 86400000);
const make = async (requestId, extra) => {
    const vendorId = (await Vendor.collection.insertOne({ name: requestId, email: `${requestId}@example.com`, status: 'approved' })).insertedId;
    await ProductRequest.collection.insertOne({
        requestId, productName: requestId, windowStatus: 'VENDOR_LOCKED', vendorFulfillmentStatus: 'IN_PROGRESS',
        vendorFulfillmentExpiresAt: past, windowExpiresAt: past, acceptedVendorId: vendorId, status: 'Vendor Accepted', ...extra,
    });
    return vendorId;
};
const get = (requestId) => ProductRequest.collection.findOne({ requestId });
const flagged = async (id) => !!(await Vendor.collection.findOne({ _id: id })).isFlagged;

const paid = await make('OLD-PAID', { status: 'Confirmed' });
const done = await make('OLD-DONE', { status: 'Completed' });
const old = await make('OLD-OVERDUE', {});
const fresh = await make('NEW-OVERDUE', { procurementState: 'NEGOTIATION_IN_PROGRESS', status: 'Quotation Submitted', transactionProposals: [{ version: 1, status: 'active' }, { version: 2, status: 'rejected' }] });
const locked = await make('NEW-PAID', { procurementState: 'FULFILMENT_IN_PROGRESS', status: 'Confirmed' });

let error = null;
try { await expireFulfillmentWindows(); } catch (e) { error = e.message; }

check('the job does not crash', !error, error);
check('old overdue request (no transactionProposals) is released', (await get('OLD-OVERDUE')).status === 'Expired', (await get('OLD-OVERDUE')).status);
check('its vendor is flagged', await flagged(old), old);
check('new overdue request is released', (await get('NEW-OVERDUE')).status === 'Expired', (await get('NEW-OVERDUE')).status);
check('its active proposal is withdrawn, older ones untouched', (await get('NEW-OVERDUE')).transactionProposals.map((p) => p.status).join() === 'withdrawn,rejected', (await get('NEW-OVERDUE')).transactionProposals);
check('its vendor is flagged', await flagged(fresh), fresh);
check('old PAID request is left alone', (await get('OLD-PAID')).status === 'Confirmed', (await get('OLD-PAID')).status);
check('its vendor is not flagged', !(await flagged(paid)), paid);
check('old COMPLETED request is left alone', (await get('OLD-DONE')).status === 'Completed', (await get('OLD-DONE')).status);
check('its vendor is not flagged', !(await flagged(done)), done);
check('new paid request is left alone', (await get('NEW-PAID')).status === 'Confirmed' && !(await flagged(locked)), (await get('NEW-PAID')).status);

console.log(`\n${pass} passed, ${fail} failed`);
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
