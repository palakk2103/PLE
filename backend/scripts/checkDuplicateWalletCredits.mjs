/**
 * READ-ONLY check for duplicate wallet credits. Changes nothing in the database.
 *
 * Usage (from /backend):  node scripts/checkDuplicateWalletCredits.mjs
 * Uses MONGO_URI from backend/.env; a MONGO_URI already set in the shell takes precedence.
 *
 * It talks to MongoDB through the raw driver and loads no Mongoose models on purpose:
 * loading a model auto-creates its indexes, which would be a write.
 */
import dns from 'dns';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../.env') });
if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set (backend/.env or the shell).');
    process.exit(2);
}
try { dns.setServers(['8.8.8.8', '1.1.1.1']); } catch { /* same as src/config/db.js */ }

const CLOSE_SECONDS = 120;
const MAX_LISTED = 50;

const client = new mongoose.mongo.MongoClient(process.env.MONGO_URI, { serverSelectionTimeoutMS: 15000 });
try {
    await client.connect();
    const db = client.db();
    const txs = db.collection('wallettransactions');
    console.log(`Database: ${db.databaseName}   (read-only check, ${new Date().toISOString()})`);

    const credits = await txs
        .find({ type: 'credit', status: { $nin: ['failed', 'pending'] } })
        .project({ userId: 1, amount: 1, transactionCategory: 1, idempotencyKey: 1, description: 1, createdAt: 1 })
        .sort({ createdAt: 1 })
        .toArray();
    const total = credits.reduce((sum, t) => sum + (t.amount || 0), 0);
    const rs = (n) => `Rs ${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
    console.log(`Completed credits checked: ${credits.length} (${rs(total)})`);

    // 1. Same key used by more than one credit: the same payment or refund credited twice.
    const byKey = new Map();
    for (const t of credits) {
        if (typeof t.idempotencyKey !== 'string' || !t.idempotencyKey) continue;
        if (!byKey.has(t.idempotencyKey)) byKey.set(t.idempotencyKey, []);
        byKey.get(t.idempotencyKey).push(t);
    }
    const sameKey = [...byKey.values()].filter((rows) => rows.length > 1);
    const inSameKey = new Set(sameKey.flat().map((t) => String(t._id)));

    // 2. Same user, type of credit and amount within a short time, under different keys or none.
    //    Catches e.g. an admin double click, because admin credit keys contain the current time.
    const byShape = new Map();
    for (const t of credits) {
        if (inSameKey.has(String(t._id)) || !t.createdAt) continue;
        const shape = `${t.userId}|${t.transactionCategory}|${t.amount}`;
        if (!byShape.has(shape)) byShape.set(shape, []);
        byShape.get(shape).push(t);
    }
    const closeTogether = [];
    for (const rows of byShape.values()) {
        let run = [rows[0]];
        for (const t of rows.slice(1)) {
            if (t.createdAt - run[run.length - 1].createdAt <= CLOSE_SECONDS * 1000) { run.push(t); continue; }
            if (run.length > 1) closeTogether.push(run);
            run = [t];
        }
        if (run.length > 1) closeTogether.push(run);
    }

    // 3. "Recharge" credits that carry no Razorpay payment id.
    const unpaid = credits.filter((t) => t.transactionCategory === 'recharge'
        && !/^recharge_.+/.test(t.idempotencyKey || ''));

    const userIds = [...new Map([...sameKey.flat(), ...closeTogether.flat(), ...unpaid]
        .filter((t) => t.userId).map((t) => [String(t.userId), t.userId])).values()];
    const users = new Map((await db.collection('users')
        .find({ _id: { $in: userIds } }).project({ name: 1, email: 1 }).toArray())
        .map((u) => [String(u._id), `${u.name || '(no name)'} <${u.email || 'no email'}>`]));
    const who = (t) => users.get(String(t.userId)) || `user ${t.userId}`;
    const line = (t) => `      ${t.createdAt ? t.createdAt.toISOString() : '(no date)'}  ${rs(t.amount).padEnd(14)} ${t.transactionCategory}  tx ${t._id}  key=${t.idempotencyKey ?? '(none)'}`;
    const printGroups = (groups) => {
        groups.slice(0, MAX_LISTED).forEach((rows, i) => {
            console.log(`  ${i + 1}. ${who(rows[0])}`);
            rows.forEach((t) => console.log(line(t)));
        });
        if (groups.length > MAX_LISTED) console.log(`  ... and ${groups.length - MAX_LISTED} more`);
    };
    const extra = (groups) => groups.reduce((sum, rows) => sum + rows.slice(1).reduce((s, t) => s + (t.amount || 0), 0), 0);

    console.log(`\n=== 1. CONFIRMED: same key credited more than once: ${sameKey.length}`);
    if (sameKey.length) { console.log(`  Extra amount credited: ${rs(extra(sameKey))}`); printGroups(sameKey); }
    else console.log('  None.');

    console.log(`\n=== 2. REVIEW: same user and amount within ${CLOSE_SECONDS}s: ${closeTogether.length}`);
    if (closeTogether.length) {
        console.log(`  Amount beyond the first credit in each group: ${rs(extra(closeTogether))}`);
        console.log('  These can be genuine (two real payments). Compare with Razorpay or ask the admin who credited.');
        printGroups(closeTogether);
    } else console.log('  None.');

    console.log(`\n=== 3. REVIEW: recharge credits with no Razorpay payment id: ${unpaid.length}`);
    if (unpaid.length) {
        console.log(`  Total: ${rs(unpaid.reduce((s, t) => s + (t.amount || 0), 0))}. Check that money was actually received for these.`);
        unpaid.slice(0, MAX_LISTED).forEach((t) => console.log(`  - ${who(t)}  "${t.description || ''}"\n${line(t)}`));
        if (unpaid.length > MAX_LISTED) console.log(`  ... and ${unpaid.length - MAX_LISTED} more`);
    } else console.log('  None.');

    console.log('\n=== Index on idempotencyKey (for the later fix)');
    const indexes = (await txs.indexes().catch(() => [])).filter((i) => i.key?.idempotencyKey);
    if (!indexes.length) console.log('  No index.');
    indexes.forEach((i) => console.log(`  ${i.name}: ${i.unique ? 'UNIQUE' : 'NOT unique'}${i.sparse ? ', sparse' : ''}${i.partialFilterExpression ? `, partial ${JSON.stringify(i.partialFilterExpression)}` : ''}`));
    const [allDupes] = await txs.aggregate([
        { $match: { idempotencyKey: { $type: 'string' } } },
        { $group: { _id: '$idempotencyKey', n: { $sum: 1 } } },
        { $match: { n: { $gt: 1 } } },
        { $count: 'keys' },
    ], { allowDiskUse: true }).toArray();
    console.log(`  Keys that would block creating a unique index: ${allDupes?.keys || 0}`);
    console.log('\nDone. Nothing was changed.');
} catch (error) {
    console.error(`Check failed: ${error.message}`);
    process.exitCode = 2;
} finally {
    await client.close();
}
