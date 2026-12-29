// Category duplicate names and the cleanup script, on a throwaway database.
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import Category from '../src/models/Category.model.js';
import Product from '../src/models/Product.model.js';
import Vendor from '../src/models/Vendor.model.js';
import { categoryKey } from '../src/utils/categoryName.js';
import { createCategory, updateCategory } from '../src/modules/admin/controllers/catalog.controller.js';
import { cleanupCategories } from '../scripts/cleanupCategories.mjs';

let passed = 0, failed = 0;
const check = (name, ok) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); };
const call = (handler, req) => new Promise((resolve) => {
    const res = { status(c) { this.code = c; return this; }, json(b) { resolve({ status: this.code, body: b }); } };
    handler(req, res, (e) => resolve({ status: e.statusCode || 500, body: { message: e.message } }));
});

const server = await MongoMemoryServer.create();
await mongoose.connect(server.getUri(), { dbName: 'cat' });
try {
    for (const [a, b] of [['Foot Wear', 'Footwear'], ['Gadget', 'Gadgets'], ['Sports & Active Wear', 'Sports & Activewear'], ['Men', "Men's"]]) {
        check(`same name: ${a} / ${b}`, categoryKey(a) === categoryKey(b));
    }
    check('different names stay different', categoryKey('Men') !== categoryKey('Women') && categoryKey('As') !== categoryKey('A'));

    const first = await call(createCategory, { body: { name: 'Foot Wear' } });
    check('admin creates a category', first.status === 201);
    const again = await call(createCategory, { body: { name: 'Footwear' } });
    check('admin cannot create the same name again', again.status === 409);
    const child = await call(createCategory, { body: { name: 'Footwear', parentId: String(first.body.data._id) } });
    check('same name under another parent is allowed', child.status === 201);
    const other = await call(createCategory, { body: { name: 'Toys' } });
    const rename = await call(updateCategory, { params: { id: String(other.body.data._id) }, body: { name: 'footwear' } });
    check('admin cannot rename onto an existing name', rename.status === 409);
    const own = await call(updateCategory, { params: { id: String(other.body.data._id) }, body: { name: 'Toy', gstRate: 12 } });
    check('a category can still be edited', own.status === 200);

    await Category.deleteMany({});
    const add = (name, extra = {}) => Category.create({ name, slug: `${name}-${Math.random()}`, ...extra });
    const keep = await add('Gadgets');
    const dup = await add('Gadget');
    const sub = await add('Phones', { parentId: dup._id });
    const taxed = await add('Men', { gstRate: 5 });
    const taxedDup = await add("Men's", { gstRate: 18 });
    const junk = await add('ddb');
    const used = await add('Test');
    const product = (categoryId) => Product.collection.insertOne({ name: 'p', slug: String(new mongoose.Types.ObjectId()), categoryId });
    await product(keep._id); await product(keep._id); await product(dup._id);
    await product(taxed._id); await product(taxed._id); await product(taxedDup._id); await product(used._id);
    const vendor = (await Vendor.collection.insertOne({ categoryGstRates: [{ categoryId: dup._id, gstRate: 12 }] })).insertedId;

    const quiet = () => {};
    const dry = await cleanupCategories({ merge: true, hide: ['ddb'], log: quiet });
    check('report mode changes nothing', dry.length === 0 && (await Category.countDocuments({ isActive: false })) === 0);

    const changes = await cleanupCategories({ merge: true, hide: ['ddb', 'Test'], apply: true, log: quiet });
    const active = async (c) => (await Category.findById(c._id)).isActive;
    check('duplicate is switched off, not deleted', (await active(dup)) === false && (await active(keep)) === true);
    check('its products moved', (await Product.countDocuments({ categoryId: keep._id })) === 3);
    check('its subcategory moved', String((await Category.findById(sub._id)).parentId) === String(keep._id));
    check('seller GST override moved', String((await Vendor.collection.findOne({ _id: vendor })).categoryGstRates[0].categoryId) === String(keep._id));
    check('merge that changes GST is skipped', (await active(taxedDup)) === true && (await Product.countDocuments({ categoryId: taxedDup._id })) === 1);
    check('named empty category is hidden', (await active(junk)) === false);
    check('category with products is not hidden', (await active(used)) === true);
    check('changes are recorded for undo', changes.length >= 4 && changes.every((c) => c.ids.length && c.field));

    await cleanupCategories({ merge: true, apply: true, allowGstChange: true, log: quiet });
    check('GST merge happens only when allowed', (await active(taxedDup)) === false && (await Product.countDocuments({ categoryId: taxed._id })) === 3);
} finally {
    await mongoose.disconnect();
    await server.stop();
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
