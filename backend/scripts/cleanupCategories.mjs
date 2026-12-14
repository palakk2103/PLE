/**
 * Finds duplicate and test categories. It only reports unless you add --apply.
 *
 *   node scripts/cleanupCategories.mjs                               report
 *   node scripts/cleanupCategories.mjs --merge --apply               merge duplicate names
 *   node scripts/cleanupCategories.mjs --hide="Test,ddb" --apply     hide the named categories
 *
 * Nothing is deleted: a merged or hidden category is switched off (isActive: false).
 * Every change is written to category-cleanup-<time>.json so it can be undone.
 * A merge that would change the GST rate is skipped unless you add --allow-gst-change.
 * Back up the database before using --apply.
 */
import 'dotenv/config';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import Category from '../src/models/Category.model.js';
import Product from '../src/models/Product.model.js';
import Vendor from '../src/models/Vendor.model.js';
import MultiItemRFQ from '../src/models/MultiItemRFQ.model.js';
import { categoryKey } from '../src/utils/categoryName.js';

const id = (v) => String(v || '');

const loadWithCounts = async () => {
    const categories = await Category.find({}).lean();
    for (const c of categories) {
        c.products = await Product.collection.countDocuments({
            $or: [{ categoryId: c._id }, { customParentCategoryId: c._id }],
        });
        c.children = categories.filter((x) => id(x.parentId) === id(c._id)).length;
    }
    return categories;
};

/** Active categories that share a parent and a name. The first of each group is kept. */
export const duplicateGroups = (categories) => {
    const groups = new Map();
    for (const c of categories.filter((x) => x.isActive !== false)) {
        const key = `${id(c.parentId)}|${categoryKey(c.name)}`;
        groups.set(key, [...(groups.get(key) || []), c]);
    }
    return [...groups.values()]
        .filter((g) => g.length > 1)
        .map((g) => g.sort((a, b) => b.products - a.products || b.children - a.children || a.createdAt - b.createdAt));
};

const describe = (c) => `"${c.name}" (${c.products} products, ${c.children} subcategories, GST ${c.gstRate}%)`;

/** Updates matching documents and records what they held, without running model hooks. */
const move = async (Model, field, from, to, changes) => {
    const docs = await Model.collection.find({ [field]: from }, { projection: { _id: 1 } }).toArray();
    if (!docs.length) return;
    await Model.collection.updateMany({ _id: { $in: docs.map((d) => d._id) } }, { $set: { [field]: to } });
    changes.push({ collection: Model.collection.name, field, from: id(from), to: id(to), ids: docs.map((d) => id(d._id)) });
};

const moveInArray = async (Model, array, from, to, changes) => {
    const field = `${array}.categoryId`;
    const docs = await Model.collection.find({ [field]: from }, { projection: { _id: 1 } }).toArray();
    if (!docs.length) return;
    await Model.collection.updateMany(
        { _id: { $in: docs.map((d) => d._id) } },
        { $set: { [`${array}.$[e].categoryId`]: to } },
        { arrayFilters: [{ 'e.categoryId': from }] },
    );
    changes.push({ collection: Model.collection.name, field, from: id(from), to: id(to), ids: docs.map((d) => id(d._id)) });
};

const switchOff = async (category, changes) => {
    await Category.collection.updateOne({ _id: category._id }, { $set: { isActive: false } });
    changes.push({ collection: Category.collection.name, field: 'isActive', from: true, to: false, ids: [id(category._id)] });
};

export const cleanupCategories = async ({ merge = false, hide = [], apply = false, allowGstChange = false, log = console.log } = {}) => {
    const changes = [];
    let categories = await loadWithCounts();

    const groups = duplicateGroups(categories);
    log(`\nDuplicate names: ${groups.length}`);
    for (const [keep, ...rest] of groups) log(`  keep ${describe(keep)}  <-  ${rest.map(describe).join(', ')}`);

    const unused = categories.filter((c) => c.isActive !== false && !c.products && !c.children);
    log(`\nActive categories with no products and no subcategories: ${unused.length}`);
    log(`  ${unused.map((c) => c.name).join(', ') || '-'}`);
    log('\nAll active categories (check for test entries):');
    log(`  ${categories.filter((c) => c.isActive !== false).map((c) => `${c.name} [${c.products}]`).join(', ')}`);

    if (merge) {
        // Merging two parents can put same-named subcategories side by side, so repeat until clean.
        const skipped = new Set();
        for (;;) {
            const next = duplicateGroups(categories)
                .flatMap(([keep, ...rest]) => rest.map((dup) => ({ keep, dup })))
                .find(({ dup }) => !skipped.has(id(dup._id)));
            if (!next) break;
            const { keep, dup } = next;
            if (dup.gstRate !== keep.gstRate && dup.products && !allowGstChange) {
                log(`SKIP "${dup.name}" -> "${keep.name}": GST would change from ${dup.gstRate}% to ${keep.gstRate}%. Add --allow-gst-change if that is right.`);
                skipped.add(id(dup._id));
                continue;
            }
            log(`${apply ? 'MERGE' : 'WOULD MERGE'} "${dup.name}" -> "${keep.name}"`);
            if (!apply) { skipped.add(id(dup._id)); continue; }
            await move(Product, 'categoryId', dup._id, keep._id, changes);
            await move(Product, 'customParentCategoryId', dup._id, keep._id, changes);
            await move(Category, 'parentId', dup._id, keep._id, changes);
            await moveInArray(Vendor, 'categoryGstRates', dup._id, keep._id, changes);
            await moveInArray(MultiItemRFQ, 'items', dup._id, keep._id, changes);
            await switchOff(dup, changes);
            categories = await loadWithCounts();
        }
    }

    for (const name of hide) {
        const matches = categories.filter((c) => c.isActive !== false && c.name.toLowerCase() === name.toLowerCase());
        if (!matches.length) log(`HIDE: no active category called "${name}"`);
        for (const c of matches) {
            if (c.products || c.children) {
                log(`SKIP hiding ${describe(c)}: move its products and subcategories first (admin panel).`);
                continue;
            }
            log(`${apply ? 'HIDE' : 'WOULD HIDE'} ${describe(c)}`);
            if (apply) await switchOff(c, changes);
        }
    }

    if (!apply) log('\nReport only: nothing was changed. Add --apply to make changes.');
    return changes;
};

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    const args = process.argv.slice(2);
    const hide = (args.find((a) => a.startsWith('--hide='))?.slice(7) || '').split(',').map((s) => s.trim()).filter(Boolean);
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is not set.');
    await mongoose.connect(process.env.MONGO_URI);
    console.log(`Database: ${mongoose.connection.name}`);
    try {
        const changes = await cleanupCategories({
            merge: args.includes('--merge'),
            hide,
            apply: args.includes('--apply'),
            allowGstChange: args.includes('--allow-gst-change'),
        });
        if (changes.length) {
            const file = `category-cleanup-${Date.now()}.json`;
            fs.writeFileSync(file, JSON.stringify(changes, null, 2));
            console.log(`Changes recorded in ${file}`);
        }
    } finally {
        await mongoose.disconnect();
    }
}
