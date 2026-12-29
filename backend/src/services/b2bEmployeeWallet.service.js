import WalletTransaction from '../models/WalletTransaction.model.js';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Wallet figures for B2B employees, worked out from the wallet ledger (WalletTransaction),
 * and compared with the stored spendable balance (User.b2bWalletBalance).
 *
 *   allotted  = credits allotted by the company admin
 *   used      = debits (order payments etc.)
 *   refunded  = refunds credited back to the wallet
 *   otherCredits = any other credits (e.g. manual credit by PLE support)
 *   ledgerBalance = all credits - all debits
 *   available = the stored balance the employee can actually spend
 *   reconciled = stored balance matches the ledger (to the paisa)
 *
 * Read-only: a mismatch is reported, never "fixed" by changing amounts.
 */
export const getEmployeeWalletTotals = async (employees) => {
    const ids = employees.map((e) => e._id);
    const rows = ids.length
        ? await WalletTransaction.aggregate([
            { $match: { userId: { $in: ids }, status: 'completed' } },
            { $group: { _id: { userId: '$userId', type: '$type', category: '$transactionCategory' }, amount: { $sum: '$amount' } } },
        ])
        : [];

    const totals = new Map();
    const blank = () => ({ allotted: 0, used: 0, refunded: 0, otherCredits: 0, credits: 0, debits: 0 });
    for (const r of rows) {
        const key = String(r._id.userId);
        const t = totals.get(key) || blank();
        if (r._id.type === 'credit') {
            t.credits += r.amount;
            if (r._id.category === 'b2b_allotment') t.allotted += r.amount;
            else if (r._id.category === 'refund') t.refunded += r.amount;
            else t.otherCredits += r.amount;
        } else if (r._id.type === 'debit') {
            t.debits += r.amount;
            t.used += r.amount;
        }
        totals.set(key, t);
    }

    const result = new Map();
    for (const e of employees) {
        const t = totals.get(String(e._id)) || blank();
        const available = round2(e.b2bWalletBalance);
        const ledgerBalance = round2(t.credits - t.debits);
        result.set(String(e._id), {
            allotted: round2(t.allotted),
            used: round2(t.used),
            refunded: round2(t.refunded),
            otherCredits: round2(t.otherCredits),
            ledgerBalance,
            available,
            reconciled: Math.abs(ledgerBalance - available) < 0.01,
            difference: round2(available - ledgerBalance),
        });
    }
    return result;
};
