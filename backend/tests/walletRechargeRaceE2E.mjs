import { createRequire } from 'module';
// Usage (from /backend): node tests/walletRechargeRaceE2E.mjs
// The same payment confirmed several times at once must credit once and fail for nobody.
// In-memory MongoDB; never touches Atlas.
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
const B = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(`${B}/package.json`);
const imp = (p) => import(pathToFileURL(`${B}/src/${p}`).href);
const { MongoMemoryReplSet } = req('mongodb-memory-server');
const mem = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
const mongoose = (await import(pathToFileURL(req.resolve('mongoose')).href)).default;
await mongoose.connect(mem.getUri('race'));
const W = (await imp('models/Wallet.model.js')).default;
const T = (await imp('models/WalletTransaction.model.js')).default;
await imp('models/User.model.js');
await W.init(); await T.init();
const { creditWallet } = await imp('services/wallet.service.js');
const c = (userId, key) => creditWallet({ userId, amount: 500, category: 'recharge', description: 't', idempotencyKey: key });
const errs = {}; let bad = 0, wrong = 0, rounds = 30;
for (let i = 0; i < rounds; i++) {
  const u = new mongoose.Types.ObjectId();
  if (i % 2) await W.create({ userId: u });
  const rs = await Promise.allSettled(Array.from({ length: 6 }, () => c(u, `recharge_pay_${i}`)));
  for (const r of rs) if (r.status === 'rejected') { bad++; const k = `${r.reason.code} ${r.reason.codeName || ''} ${String(r.reason.message).slice(0, 110).replace(/[0-9a-f]{24}/g,'ID').replace(/pay_\d+/g,'pay_N')}`; errs[k] = (errs[k] || 0) + 1; }
  const w = await W.findOne({ userId: u }); const n = await T.countDocuments({ userId: u });
  if (w?.balance !== 500 || n !== 1) { wrong++; console.log('WRONG LEDGER', i, w?.balance, n); }
}
const results = [
  [`no call fails when one payment is confirmed 6 times at once (${rounds} rounds)`, bad === 0, errs],
  ['each payment is credited exactly once', wrong === 0, { wrong }],
];
for (const [name, ok, detail] of results) console.log(`${ok ? '✅' : '❌'} ${name} → ${JSON.stringify(detail)}`);
const passed = results.filter((r) => r[1]).length;
console.log(`\n${passed} passed, ${results.length - passed} failed`);
await mongoose.disconnect(); await mem.stop();
process.exit(passed === results.length ? 0 : 1);
