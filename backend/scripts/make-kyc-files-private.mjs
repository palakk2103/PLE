// Makes KYC files that were uploaded before private storage private.
//
//   node scripts/make-kyc-files-private.mjs check                 look only, changes nothing
//   node scripts/make-kyc-files-private.mjs move                  copy to private storage, point the database at the copies
//   node scripts/make-kyc-files-private.mjs lock                  make the old public links stop working
//   node scripts/make-kyc-files-private.mjs unlock                reverse "lock"
//   node scripts/make-kyc-files-private.mjs undo                  reverse "move" (after "unlock", if locked)
//
// Every command except "check" only says what it would run against, until you add --confirm.
// "move" also needs --api=https://<your live API>, to make sure the server there can show private files.
// Add --only=delivery, --only=b2b, --only=customers, --only=vendors or --only=rfq (RFQ documents; only runs when asked for by name) to work on one kind of file
// (delivery = Aadhaar cards and driving licences), or --vendor=someone@example.com for one vendor.
import '../src/loadEnv.js';
import dns from 'dns';
import mongoose from 'mongoose';

try { dns.setServers(['8.8.8.8', '8.8.4.4']); } catch { /* keep the system resolver */ }

const { default: cloudinary } = await import('../src/config/cloudinary.js');
const migration = await import('../src/services/kycPrivateMigration.service.js');

const COMMANDS = ['check', 'move', 'lock', 'unlock', 'undo'];
const [command, ...rest] = process.argv.slice(2);
const option = (name) => rest.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const stop = async (message) => {
    console.error(`\n${message}\n`);
    await mongoose.disconnect().catch(() => {});
    process.exit(1);
};

const unknown = rest.filter((a) => a !== '--confirm' && !/^--(api|vendor|only)=./.test(a));
const only = option('only');
if (!COMMANDS.includes(command) || unknown.length || (only && !migration.SCOPES[only]) || (only && option('vendor'))) {
    await stop(`Usage: node scripts/make-kyc-files-private.mjs <${COMMANDS.join('|')}> [--only=${Object.keys(migration.SCOPES).join('|')} | --vendor=email] [--confirm] [--api=https://...]`);
}

await mongoose.connect(process.env.MONGO_URI);
const db = mongoose.connection.db;
console.log(`Database:   ${db.databaseName} on ${mongoose.connection.host}`);
console.log(`Cloudinary: ${cloudinary.config().cloud_name}`);
if (only) console.log(`Only:       ${migration.SCOPES[only].label}`);

let vendorId;
const email = option('vendor');
if (email) {
    const vendor = await db.collection('vendors').findOne({ email: email.trim().toLowerCase() }, { projection: { _id: 1, storeName: 1 } });
    if (!vendor) await stop(`No vendor with the email ${email}.`);
    vendorId = vendor._id;
    console.log(`Vendor:     ${vendor.storeName || email} only`);
}

if (command !== 'check' && !rest.includes('--confirm')) {
    await stop(`Nothing was done. If the database and Cloudinary account above are the ones you mean, run it again with --confirm.`);
}

if (command === 'move') {
    const api = (option('api') || '').replace(/\/+$/, '').replace(/\/api$/, '');
    if (!api) await stop('Add --api=https://<your live API address>.');
    let answer = '';
    try {
        const res = await fetch(`${api}/api/kyc-files/check/check.pdf`, { signal: AbortSignal.timeout(20000) });
        answer = res.status === 403 && res.headers.get('x-kyc-files') === '2' ? (await res.json()).message || '' : '';
    } catch (err) {
        await stop(`Could not reach ${api}: ${err.message}`);
    }
    if (!/link has expired/i.test(answer)) {
        await stop(`The server at ${api} does not know about private KYC files yet. Deploy the new backend first: if files are moved before that, admins will not be able to open them.`);
    }
}

const log = (line) => console.log(line);
const failures = (list) => {
    if (!list.length) return;
    console.log(`\n${list.length} could not be done:`);
    for (const f of list) console.log(`  - ${f.file}${f.ownerId ? `  (record ${f.ownerId})` : ''}: ${f.reason}`);
};

try {
    console.log('');
    if (command === 'check') {
        const r = await migration.inspect({ vendorId, only });
        for (const s of r.byScope) {
            console.log(s.label);
            console.log(`  Public files the database uses:        ${s.toMove}`);
            if (!vendorId) console.log(`  Public files nothing uses any more:    ${s.unreferenced}  (old or replaced documents)`);
            console.log(`  Moved, old link still works:           ${s.movedNotLocked}`);
            console.log(`  Locked:                                ${s.locked}\n`);
        }
        console.log('This was only a check. Nothing was changed.');
    } else if (command === 'move') {
        const r = await migration.move({ vendorId, only, log });
        console.log(`\n${r.moved} field(s) now point at a private copy.`);
        if (r.changedMeanwhile) console.log(`${r.changedMeanwhile} field(s) had changed while this ran and were left as they are.`);
        failures(r.failed);
        console.log('\nThe old public links still work. Open some of these documents in the admin panel. If they open, run "lock". If anything is wrong, run "undo".');
    } else if (command === 'lock') {
        const r = await migration.lock({ vendorId, only, log });
        console.log(`\n${r.locked} file(s) are private now. Cloudinary can take up to an hour to clear its cache of the old links.`);
        if (r.inUse.length) {
            console.log(`\n${r.inUse.length} file(s) were left public because something else in the database still uses them:`);
            for (const f of r.inUse) console.log(`  - ${f.publicId}   used by ${f.usedBy}`);
        }
        if (r.tooNew) console.log(`\n${r.tooNew} file(s) nothing points at yet are recent (under an hour, or under a week for B2B registration files) and were skipped. Run "lock" again later.`);
        failures(r.failed);
    } else if (command === 'unlock') {
        const r = await migration.unlock({ vendorId, only, log });
        console.log(`\n${r.unlocked} file(s) are public again.`);
        failures(r.failed);
    } else {
        const r = await migration.undo({ vendorId, only, log });
        console.log(`\n${r.restored} field(s) point at the original files again.`);
        if (r.leftAlone) console.log(`${r.leftAlone} field(s) had changed since the move and were left as they are.`);
    }
} catch (err) {
    await stop(err.message);
}
await mongoose.disconnect();
