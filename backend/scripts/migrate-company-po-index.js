/**
 * One-time change needed before an approved duplicate PO number can be saved.
 * The old unique index (company + PO number) is replaced by (company + PO number + duplicate sequence).
 *
 *   node scripts/migrate-company-po-index.js            shows what would change
 *   node scripts/migrate-company-po-index.js --apply    makes the change
 *
 * Take a database backup first. Uses MONGO_URI from the environment (.env).
 */
import 'dotenv/config';
import mongoose from 'mongoose';
import CompanyPO from '../src/models/CompanyPO.model.js';

const OLD_INDEX = 'companyId_1_poNumber_1';
const apply = process.argv.includes('--apply');

await mongoose.connect(process.env.MONGO_URI, { autoIndex: false });
try {
    const collection = CompanyPO.collection;
    const indexes = await collection.indexes().catch(() => []);
    const hasOld = indexes.some((i) => i.name === OLD_INDEX);
    const missing = await collection.countDocuments({ duplicateSequence: { $exists: false } });
    console.log(`Database: ${mongoose.connection.name}`);
    console.log(`POs without duplicateSequence: ${missing}. Old index present: ${hasOld}.`);
    if (!apply) {
        console.log('Nothing changed. Run again with --apply to make the change.');
    } else {
        if (missing) await collection.updateMany({ duplicateSequence: { $exists: false } }, { $set: { duplicateSequence: 0 } });
        // The new index is created first, so numbers stay unique throughout.
        await collection.createIndex({ companyId: 1, poNumber: 1, duplicateSequence: 1 }, { unique: true });
        if (hasOld) await collection.dropIndex(OLD_INDEX);
        console.log('Done.');
    }
} finally {
    await mongoose.disconnect();
}
