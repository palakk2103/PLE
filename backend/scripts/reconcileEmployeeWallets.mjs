// READ-ONLY wallet reconciliation for B2B employees (QA finding ENT-012).
//
// Usage (from /backend):   node scripts/reconcileEmployeeWallets.mjs [--company <companyId>] [--all]
//
// For every B2B employee it compares the stored spendable balance (User.b2bWalletBalance)
// and the mirrored Wallet.balance with the wallet ledger (WalletTransaction: credits - debits).
// It prints mismatches (or every employee with --all). It never writes to the database:
// any correction must be reviewed and made deliberately, with a ledger entry.
import 'dotenv/config';
import mongoose from 'mongoose';

const args = process.argv.slice(2);
const companyArg = args.includes('--company') ? args[args.indexOf('--company') + 1] : null;
const showAll = args.includes('--all');

if (!process.env.MONGO_URI) {
    console.error('MONGO_URI is not set (backend/.env).');
    process.exit(1);
}

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const inr = (n) => `₹${round2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

await mongoose.connect(process.env.MONGO_URI);
const db = mongoose.connection.db;

const filter = { role: 'b2bEmployee' };
if (companyArg) filter.companyId = new mongoose.Types.ObjectId(companyArg);
const employees = await db.collection('users')
    .find(filter, { projection: { name: 1, email: 1, companyId: 1, b2bWalletBalance: 1 } })
    .toArray();

const ids = employees.map((e) => e._id);
const [ledger, wallets] = await Promise.all([
    db.collection('wallettransactions').aggregate([
        { $match: { userId: { $in: ids }, status: 'completed' } },
        { $group: { _id: { userId: '$userId', type: '$type' }, amount: { $sum: '$amount' }, count: { $sum: 1 } } },
    ]).toArray(),
    db.collection('wallets').find({ userId: { $in: ids } }, { projection: { userId: 1, balance: 1 } }).toArray(),
]);

const byUser = new Map();
for (const row of ledger) {
    const key = String(row._id.userId);
    const t = byUser.get(key) || { credit: 0, debit: 0, entries: 0 };
    t[row._id.type] = (t[row._id.type] || 0) + row.amount;
    t.entries += row.count;
    byUser.set(key, t);
}
const walletBalance = new Map(wallets.map((w) => [String(w.userId), w.balance]));

let mismatches = 0;
const rows = [];
for (const e of employees) {
    const t = byUser.get(String(e._id)) || { credit: 0, debit: 0, entries: 0 };
    const ledgerBalance = round2(t.credit - t.debit);
    const stored = round2(e.b2bWalletBalance);
    const mirror = walletBalance.has(String(e._id)) ? round2(walletBalance.get(String(e._id))) : null;
    const ok = Math.abs(stored - ledgerBalance) < 0.01 && (mirror === null || Math.abs(mirror - stored) < 0.01);
    if (!ok) mismatches++;
    if (!ok || showAll) {
        rows.push({
            employee: `${e.name} <${e.email}>`,
            company: String(e.companyId || ''),
            stored: inr(stored),
            walletDoc: mirror === null ? 'none' : inr(mirror),
            ledger: inr(ledgerBalance),
            credits: inr(t.credit),
            debits: inr(t.debit),
            entries: t.entries,
            status: ok ? 'OK' : `MISMATCH (${inr(stored - ledgerBalance)})`,
        });
    }
}

console.log(`Checked ${employees.length} employee(s). Mismatches: ${mismatches}.`);
if (rows.length) console.table(rows);
console.log('Read-only check: nothing was changed.');
await mongoose.disconnect();
