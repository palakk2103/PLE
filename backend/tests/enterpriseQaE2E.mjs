// Usage (from /backend): node tests/enterpriseQaE2E.mjs
// Regression checks for Enterprise QA Reports 1.1 and 1.2 (ENT-001 .. ENT-015):
// business vs admin email, company profile allow-list, company logo, the single admin
// password workflow (secret key, no plaintext, OTP, sessions, audit), employee wallet
// figures vs ledger, employee activity/RFQs/Source Now/shop chats, and employee permissions.
// In-memory MongoDB, Cloudinary stubbed.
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
process.env.MONGO_URI = mem.getUri('ple_enterprise_qa');
Object.assign(process.env, {
    SMTP_HOST: '127.0.0.1', SMTP_PORT: '1', SMTP_USER: 'x', SMTP_PASS: 'x', FIREBASE_SERVICE_ACCOUNT: '',
    SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', NODE_ENV: 'development',
});

const mongoose = (await import(pathToFileURL(reqB.resolve('mongoose')).href)).default;
const bcrypt = (await import(pathToFileURL(reqB.resolve('bcryptjs')).href)).default;
const { default: cloudinary } = await imp('config/cloudinary.js');
const uploads = [];
const destroyed = [];
let n = 0;
cloudinary.uploader.upload = async (filePath, opts) => {
    n += 1;
    const r = { secure_url: `https://res.cloudinary.test/${opts.folder}/logo${n}.png`, public_id: `${opts.folder}/logo${n}`, resource_type: 'image' };
    uploads.push(r);
    return r;
};
cloudinary.uploader.destroy = async (publicId) => { destroyed.push(publicId); return { result: 'ok' }; };

const { default: app } = await imp('app.js');
const { signAccessToken } = await imp('config/jwt.js');
await mongoose.connect(process.env.MONGO_URI);
const server = http.createServer(app);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const BASE = `http://127.0.0.1:${server.address().port}/api`;

const M = {};
for (const name of ['User', 'B2BCompany', 'Wallet', 'WalletTransaction', 'PendingProfileUpdate', 'AuditLog', 'Order', 'ReturnRequest',
    'RFQ', 'DirectRFQ', 'ProductRequest', 'VendorChatThread', 'VendorChatMessage', 'WalletRequest', 'PurchaseOrder', 'Vendor']) {
    M[name] = (await imp(`models/${name}.model.js`)).default;
}

let pass = 0, fail = 0;
const check = (name, cond, actual) => {
    cond ? pass++ : fail++;
    console.log(`${cond ? '✅' : '❌'} ${name} → ${typeof actual === 'string' ? actual : JSON.stringify(actual)}`);
};
const api = async (token, method, p, body) => {
    const res = await fetch(BASE + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, body: json, data: json?.data, msg: json?.message };
};
const upload = async (token, p, field, bytes, type, filename) => {
    const fd = new FormData();
    fd.append(field, new Blob([bytes], { type }), filename);
    const res = await fetch(BASE + p, { method: 'PUT', headers: { Authorization: `Bearer ${token}` }, body: fd });
    let json = null;
    try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, data: json?.data, msg: json?.message };
};
const ins = async (Model, doc) => (await Model.collection.insertOne({ createdAt: new Date(), updatedAt: new Date(), ...doc })).insertedId;
const daysAgo = (d) => new Date(Date.now() - d * 86400000);

// ── seed
const SECRET = 'Owner-Secret-123';
const COMPANY = await ins(M.B2BCompany, {
    companyName: 'Acme Traders', businessEmail: 'procurement@acme.example', businessPhone: '9000000001',
    companyType: 'Private Limited Company', verificationStatus: 'Approved', status: 'Active',
    ownerSecretKey: await bcrypt.hash(SECRET, 12),
    bankDetails: { accountHolderName: 'Acme', bankName: 'HDFC', accountNumber: '111122223333', ifscCode: 'HDFC0001234', accountType: 'Current', isVerified: true },
});
const COMPANY2 = await ins(M.B2BCompany, { companyName: 'Other Co', businessEmail: 'ops@other.example', verificationStatus: 'Approved', status: 'Active', ownerSecretKey: await bcrypt.hash('x', 4) });
const ADMIN = (await M.User.create({ name: 'Asha Admin', email: 'asha@acme.example', password: 'Asha#Pass1', role: 'b2bAdmin', companyId: COMPANY, isActive: true, isVerified: true, phone: '9000000010' }))._id;
const ADMIN2 = (await M.User.create({ name: 'Omar Other', email: 'omar@other.example', password: 'Omar#Pass1', role: 'b2bAdmin', companyId: COMPANY2, isActive: true, isVerified: true }))._id;
const EMP = (await M.User.create({ name: 'Ravi Staff', firstName: 'Ravi', lastName: 'Staff', email: 'ravi@acme.example', password: 'Ravi#Pass1', role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, department: 'Ops', designation: 'Buyer' }))._id;
// Legacy employee: inserted raw (no b2bPermissions), with a balance that has no ledger behind it
const EMP_LEGACY = await ins(M.User, { name: 'Lena Legacy', email: 'lena@acme.example', password: 'x', role: 'b2bEmployee', companyId: COMPANY, isActive: true, isVerified: true, b2bWalletBalance: 5000000 });
const CUSTOMER = (await M.User.create({ name: 'Cara Customer', email: 'cara@example.com', password: 'Cara#Pass1', role: 'customer', isActive: true, isVerified: true }))._id;
const VEND = await ins(M.Vendor, { name: 'V', storeName: 'Volt Supplies', email: 'volt@example.com', password: 'x', status: 'approved', isVerified: true, isActive: true });
await ins(M.Wallet, { userId: ADMIN, balance: 100000, totalCredit: 100000, totalDebit: 0, isFrozen: false });

const tok = (id, role, email, companyId) => signAccessToken({ id: String(id), role, email, ...(companyId ? { companyId: String(companyId) } : {}) });
const TA = tok(ADMIN, 'b2bAdmin', 'asha@acme.example', COMPANY);
const TA2 = tok(ADMIN2, 'b2bAdmin', 'omar@other.example', COMPANY2);
const TE = tok(EMP, 'b2bEmployee', 'ravi@acme.example', COMPANY);
const TC = tok(CUSTOMER, 'customer', 'cara@example.com');
const login = (email, password, field = 'email') => api(null, 'POST', '/b2b-user/auth/login', { [field]: email, password });
const otpOf = async (id) => (await M.PendingProfileUpdate.findById(id).lean())?.otp;
console.log('In-memory DB ready.\n');

// ── ENT-003 / ENT-006: business email vs admin email, profile separation
console.log('— ENT-003 / ENT-006: Business email vs Admin email');
{
    const a = await login('asha@acme.example', 'Asha#Pass1');
    check('login with admin email via `email` field', a.status === 200, a.status);
    const b = await login('asha@acme.example', 'Asha#Pass1', 'businessEmail');
    check('login still accepts legacy `businessEmail` field', b.status === 200, b.status);
    const c = await login('procurement@acme.example', 'Asha#Pass1');
    check('company business email is NOT a sign-in identity', c.status === 401, c.status);

    const co = await api(TA, 'GET', '/b2b-user/admin/company');
    check('company profile returns business email', co.data?.businessEmail === 'procurement@acme.example', co.data?.businessEmail);
    check('company profile shows admin identity separately', co.data?.admin?.email === 'asha@acme.example', co.data?.admin);
    check('owner secret key never returned', co.data && !('ownerSecretKey' in co.data), Object.keys(co.data || {}).includes('ownerSecretKey'));

    // Change admin email through Admin Profile (secret key + OTP): business email must not change
    const up = await api(TA, 'PUT', '/b2b-user/admin/profile', { adminEmail: 'asha.new@acme.example', secretKey: SECRET });
    check('admin email change starts OTP', up.status === 200 && up.data?.pendingUpdateId, up.status);
    const vr = await api(TA, 'POST', '/b2b-user/admin/profile/verify-otp', { pendingUpdateId: up.data.pendingUpdateId, otp: await otpOf(up.data.pendingUpdateId) });
    check('admin email changed after OTP', vr.status === 200 && vr.data?.adminEmail === 'asha.new@acme.example', vr.data?.adminEmail);
    const co2 = await M.B2BCompany.findById(COMPANY).lean();
    check('business email unchanged by admin email change', co2.businessEmail === 'procurement@acme.example', co2.businessEmail);
    const wrong = await api(TA, 'PUT', '/b2b-user/admin/profile', { adminName: 'X', secretKey: 'nope' });
    check('admin profile change rejected with wrong secret key', wrong.status === 403, wrong.status);
    const pwd = await api(TA, 'PUT', '/b2b-user/admin/profile', { newPassword: 'Another#1', secretKey: SECRET });
    check('Admin Profile no longer changes passwords (ENT-007)', pwd.status === 400, pwd.msg);
}

// ── Company profile allow-list (new bug found during the audit)
console.log('\n— Company profile: only editable fields can be changed');
{
    const r = await api(TA, 'PUT', '/b2b-user/admin/company', {
        website: 'https://acme.example', status: 'Inactive', verificationStatus: 'Rejected', ownerSecretKey: 'hacked',
        businessEmail: 'evil@x.example', gstNumber: 'X', companyName: 'Renamed', companyLogo: { url: 'https://evil/x.png' },
        acceptanceExecutionDocument: { url: 'https://evil/doc.pdf' }, rejectionReason: 'x',
    });
    check('update accepted for the editable field', r.status === 200 && r.data?.website === 'https://acme.example', r.status);
    const co = await M.B2BCompany.findById(COMPANY).select('+ownerSecretKey').lean();
    check('status cannot be changed by company admin', co.status === 'Active', co.status);
    check('verification status cannot be changed', co.verificationStatus === 'Approved', co.verificationStatus);
    check('business email / GSTIN / legal name unchanged', co.businessEmail === 'procurement@acme.example' && !co.gstNumber && co.companyName === 'Acme Traders', [co.businessEmail, co.gstNumber, co.companyName]);
    check('owner secret key cannot be overwritten', await bcrypt.compare(SECRET, co.ownerSecretKey), 'secret still valid');
    check('logo/documents cannot be injected', !co.companyLogo?.url && !co.acceptanceExecutionDocument?.url, co.companyLogo);
    check('response includes admin identity', r.data?.admin?.email === 'asha.new@acme.example', r.data?.admin);

    const nothing = await api(TA, 'PUT', '/b2b-user/admin/company', { status: 'Inactive' });
    check('only forbidden fields → 400', nothing.status === 400, nothing.msg);

    const sameBank = await api(TA, 'PUT', '/b2b-user/admin/company', { bankDetails: { accountHolderName: 'Acme Traders', bankName: 'HDFC', accountNumber: '111122223333', ifscCode: 'hdfc0001234', isVerified: false } });
    check('same bank account keeps verified flag', sameBank.data?.bankDetails?.isVerified === true, sameBank.data?.bankDetails);
    const newBank = await api(TA, 'PUT', '/b2b-user/admin/company', { bankDetails: { accountHolderName: 'Acme', bankName: 'ICICI', accountNumber: '999988887777', ifscCode: 'ICIC0000001', isVerified: true } });
    check('changed bank account cannot claim to be verified', newBank.data?.bankDetails?.isVerified === false, newBank.data?.bankDetails);
    const settings = await api(TA, 'PUT', '/b2b-user/admin/company', { settings: { language: 'en', compactView: true } });
    check('Enterprise dashboard settings still save', settings.status === 200 && settings.data?.settings?.compactView === true, settings.status);
    const emp = await api(TE, 'PUT', '/b2b-user/admin/company', { website: 'x' });
    check('employees cannot edit company profile', emp.status === 403, emp.status);
}

// ── ENT-004 / ENT-005: company logo
console.log('\n— ENT-004 / ENT-005: Company logo');
{
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
    const up1 = await upload(TA, '/b2b-user/admin/company/logo', 'logo', png, 'image/png', 'acme.png');
    check('upload PNG logo', up1.status === 200 && up1.data?.companyLogo?.url?.includes('b2b/logos'), up1.msg);
    check('logo stored against the company record', (await M.B2BCompany.findById(COMPANY).lean()).companyLogo?.url === up1.data?.companyLogo?.url, 'stored');
    const up2 = await upload(TA, '/b2b-user/admin/company/logo', 'logo', png, 'image/webp', 'acme2.webp');
    check('replace logo', up2.status === 200 && up2.data?.companyLogo?.url !== up1.data?.companyLogo?.url, up2.data?.companyLogo?.url);
    check('old logo file deleted from storage on replace', destroyed.includes(up1.data?.companyLogo?.publicId), destroyed);
    const gif = await upload(TA, '/b2b-user/admin/company/logo', 'logo', png, 'image/gif', 'a.gif');
    check('GIF rejected (PNG/JPG/WEBP only)', gif.status === 400, gif.msg);
    const txt = await upload(TA, '/b2b-user/admin/company/logo', 'logo', new Uint8Array([65, 66]), 'text/plain', 'a.txt');
    check('non-image rejected', txt.status >= 400 && txt.status < 500, txt.status);
    const big = await upload(TA, '/b2b-user/admin/company/logo', 'logo', new Uint8Array(2 * 1024 * 1024 + 10), 'image/png', 'big.png');
    check('logo over 2 MB rejected', big.status === 400, big.msg);
    const empUp = await upload(TE, '/b2b-user/admin/company/logo', 'logo', png, 'image/png', 'e.png');
    check('employee cannot change the logo', empUp.status === 403, empUp.status);
    const empView = await api(TE, 'GET', '/b2b-user/admin/company');
    check('employees see the same canonical logo', empView.data?.companyLogo?.url === up2.data?.companyLogo?.url, empView.data?.companyLogo?.url);
    const del = await api(TA, 'DELETE', '/b2b-user/admin/company/logo');
    check('remove logo', del.status === 200 && !del.data?.companyLogo?.url, del.data?.companyLogo);
    check('removed logo file deleted from storage', destroyed.includes(up2.data?.companyLogo?.publicId), destroyed.length);
}

// ── ENT-007 / ENT-008: one password workflow
console.log('\n— ENT-007 / ENT-008: Password workflow');
{
    const bypass = await api(TA, 'POST', '/user/auth/change-password', { currentPassword: 'Asha#Pass1', newPassword: 'Bypass#123' });
    check('secret-key bypass closed: general change-password refuses company admins', bypass.status === 403, bypass.msg);
    // Password change now needs an emailed code: request it, then confirm with it.
    const PendingUpdate = (await imp('models/PendingProfileUpdate.model.js')).default;
    const changeWithOtp = async (token, userId, currentPassword, newPassword) => {
        const asked = await api(token, 'POST', '/user/auth/change-password/request-otp', { currentPassword, newPassword });
        const pendingUpdateId = asked.data?.pendingUpdateId;
        const { otp } = await PendingUpdate.findOne({ userId }).lean();
        const bare = await api(token, 'POST', '/user/auth/change-password', { currentPassword, newPassword });
        check('password change without the emailed code is refused', bare.status === 400, bare.msg);
        return api(token, 'POST', '/user/auth/change-password', { currentPassword, newPassword, pendingUpdateId, otp });
    };
    const cust = await changeWithOtp(TC, CUSTOMER, 'Cara#Pass1', 'Cara#Pass2');
    check('customers can change password with the emailed code', cust.status === 200, cust.msg);
    const empPw = await changeWithOtp(TE, EMP, 'Ravi#Pass1', 'Ravi#Pass2');
    check('employees can change their own password with the emailed code', empPw.status === 200, empPw.msg);

    const P = '/b2b-user/admin/account/change-password';
    const base = { currentPassword: 'Asha#Pass1', newPassword: 'NewPass#2026', confirmPassword: 'NewPass#2026', secretKey: SECRET };
    const missing = await api(TA, 'POST', P, { ...base, confirmPassword: undefined });
    check('confirmation required', missing.status === 400, missing.msg);
    const noSecret = await api(TA, 'POST', P, { ...base, secretKey: '' });
    check('Owner Secret Key required', noSecret.status === 400, noSecret.msg);
    const mismatch = await api(TA, 'POST', P, { ...base, confirmPassword: 'NewPass#2027' });
    check('confirmation must match', mismatch.status === 400, mismatch.msg);
    const weak = await api(TA, 'POST', P, { ...base, newPassword: 'weakpass', confirmPassword: 'weakpass' });
    check('weak password rejected', weak.status === 400, weak.msg);
    const wrongCur = await api(TA, 'POST', P, { ...base, currentPassword: 'Wrong#Pass1' });
    check('wrong current password rejected', wrongCur.status === 400, wrongCur.msg);
    const wrongKey = await api(TA, 'POST', P, { ...base, secretKey: 'wrong-key' });
    check('wrong Owner Secret Key rejected', wrongKey.status === 403, wrongKey.msg);
    check('password not changed after failed attempts', (await login('asha.new@acme.example', 'Asha#Pass1')).status === 200, 'old password works');
    const empTry = await api(TE, 'POST', P, base);
    check('employees cannot use the admin workflow', empTry.status === 403, empTry.status);

    const ok = await api(TA, 'POST', P, base);
    check('valid request sends OTP', ok.status === 200 && ok.data?.pendingUpdateId, ok.msg);
    const pending = await M.PendingProfileUpdate.findById(ok.data.pendingUpdateId).lean();
    check('pending change holds only a bcrypt hash', /^\$2[aby]\$/.test(pending?.pendingData?.passwordHash || ''), pending?.pendingData?.kind);
    check('new password never stored in plain text', !JSON.stringify(pending).includes('NewPass#2026'), 'no plaintext');
    check('password not changed before OTP', (await login('asha.new@acme.example', 'Asha#Pass1')).status === 200, 'still old');

    const viaProfile = await api(TA, 'POST', '/b2b-user/admin/profile/verify-otp', { pendingUpdateId: ok.data.pendingUpdateId, otp: pending.otp });
    check('password request cannot be applied through the profile endpoint', viaProfile.status === 404, viaProfile.status);
    const otherAdmin = await api(TA2, 'POST', `${P}/verify`, { pendingUpdateId: ok.data.pendingUpdateId, otp: pending.otp });
    check("another admin cannot confirm someone else's change", otherAdmin.status === 404, otherAdmin.status);
    const badOtp = await api(TA, 'POST', `${P}/verify`, { pendingUpdateId: ok.data.pendingUpdateId, otp: '000000' });
    check('wrong OTP rejected', badOtp.status === 400, badOtp.msg);

    await login('asha.new@acme.example', 'Asha#Pass1'); // creates a refresh session
    const good = await api(TA, 'POST', `${P}/verify`, { pendingUpdateId: ok.data.pendingUpdateId, otp: pending.otp });
    check('correct OTP changes the password', good.status === 200, good.msg);
    check('new password works', (await login('asha.new@acme.example', 'NewPass#2026')).status === 200, 'new ok');
    check('old password no longer works', (await login('asha.new@acme.example', 'Asha#Pass1')).status === 401, 'old rejected');
    // (the login above created a new session; check the change itself cleared sessions)
    const afterChange = await M.AuditLog.find({ action: 'B2B_ADMIN_PASSWORD_CHANGE' }).lean();
    check('failed attempts audited', afterChange.some((l) => l.status === 'FAILURE'), afterChange.length);
    check('successful change audited', afterChange.some((l) => l.status === 'SUCCESS' && l.description === 'Password changed'), afterChange.map((l) => l.description));
    check('audit entries carry no secrets', !JSON.stringify(afterChange).match(/NewPass#2026|Owner-Secret-123/), 'clean');

    // Sessions: run a fresh change and confirm the refresh session is cleared
    const r2 = await api(TA, 'POST', P, { currentPassword: 'NewPass#2026', newPassword: 'Third#Pass9', confirmPassword: 'Third#Pass9', secretKey: SECRET });
    const p2 = await M.PendingProfileUpdate.findById(r2.data.pendingUpdateId).lean();
    const beforeHash = (await M.User.findById(ADMIN).select('+refreshTokenHash').lean()).refreshTokenHash;
    await api(TA, 'POST', `${P}/verify`, { pendingUpdateId: r2.data.pendingUpdateId, otp: p2.otp });
    const afterHash = (await M.User.findById(ADMIN).select('+refreshTokenHash').lean()).refreshTokenHash;
    check('other sessions signed out after password change', Boolean(beforeHash) && !afterHash, { before: Boolean(beforeHash), after: Boolean(afterHash) });
    const same = await api(TA, 'POST', P, { currentPassword: 'Third#Pass9', newPassword: 'Third#Pass9', confirmPassword: 'Third#Pass9', secretKey: SECRET });
    check('new password must differ from current', same.status === 400, same.msg);
}

// ── ENT-010 / 011 / 012: wallet figures from the ledger
console.log('\n— ENT-010 / ENT-011 / ENT-012: Wallet figures');
{
    const allot = await api(TA, 'POST', `/b2b-user/admin/employees/${EMP}/allot-wallet`, { amount: 1000 });
    check('allot ₹1000 to employee', allot.status === 200, allot.msg);
    // An order payment and a refund, recorded the way the order/refund code records them
    const wallet = await M.Wallet.findOne({ userId: EMP });
    await M.WalletTransaction.create({ walletId: wallet._id, userId: EMP, type: 'debit', transactionCategory: 'order_payment', amount: 300, balanceAfterTransaction: 700, description: 'Payment for order #ORD-1' });
    await M.WalletTransaction.create({ walletId: wallet._id, userId: EMP, type: 'credit', transactionCategory: 'refund', amount: 100, balanceAfterTransaction: 800, description: 'Refund' });
    await M.User.updateOne({ _id: EMP }, { $set: { b2bWalletBalance: 800 } });

    const list = await api(TA, 'GET', '/b2b-user/admin/employees');
    const row = list.data?.find((e) => String(e._id) === String(EMP));
    check('list shows Allotted separately', row?.wallet?.allotted === 1000, row?.wallet);
    check('list shows Wallet Used separately', row?.wallet?.used === 300, row?.wallet?.used);
    check('list shows Refunded separately', row?.wallet?.refunded === 100, row?.wallet?.refunded);
    check('list shows Available Balance separately', row?.wallet?.available === 800, row?.wallet?.available);
    check('figures reconcile with the ledger', row?.wallet?.reconciled === true && row?.wallet?.ledgerBalance === 800, row?.wallet);
    check('list does not leak passwords', !list.data?.some((e) => 'password' in e), 'no password');

    const legacy = list.data?.find((e) => String(e._id) === String(EMP_LEGACY));
    check('unbacked large balance is flagged, not hidden', legacy?.wallet?.reconciled === false && legacy?.wallet?.difference === 5000000, legacy?.wallet);
    check('flagging never changes the stored amount', (await M.User.findById(EMP_LEGACY).lean()).b2bWalletBalance === 5000000, 'unchanged');
    check('legacy employee gets default (all-on) permissions', legacy?.b2bPermissions?.rfq === true && legacy?.b2bPermissions?.purchasing === true, legacy?.b2bPermissions);

    const ov = await api(TA, 'GET', `/b2b-user/admin/employees/${EMP}/overview`);
    check('profile and list show the same available balance', ov.data?.walletSummary?.available === row?.wallet?.available, ov.data?.walletSummary);
    check('profile and list show the same allotted amount', ov.data?.walletSummary?.allotted === row?.wallet?.allotted, ov.data?.walletSummary?.allotted);
    check('no monthly limit is reported as 0 limit (UI shows "Unlimited")', ov.data?.spending?.monthlyLimit === 0 && ov.data?.spending?.remainingThisMonth === null, ov.data?.spending);
    await api(TA, 'PUT', `/b2b-user/admin/employees/${EMP}`, { b2bSpendingLimit: 5000 });
    const ov2 = await api(TA, 'GET', `/b2b-user/admin/employees/${EMP}/overview`);
    check('monthly limit / spent / remaining reported separately', ov2.data?.spending?.monthlyLimit === 5000 && typeof ov2.data?.spending?.spentThisMonth === 'number' && ov2.data?.spending?.remainingThisMonth === 5000 - ov2.data.spending.spentThisMonth, ov2.data?.spending);
    check('existing overview fields kept (stats, wallet)', ov2.data?.stats && ov2.data?.wallet && 'totalAllotted' in ov2.data.wallet, Object.keys(ov2.data || {}));
}

// ── ENT-013 / ENT-015: activity across the platform
console.log('\n— ENT-013 / ENT-015: Employee activity');
const ORDER = await ins(M.Order, { companyId: COMPANY, userId: EMP, orderId: 'ORD-1', status: 'delivered', total: 500, paymentMethod: 'wallet', paymentStatus: 'paid', walletAmountUsed: 300, items: [{ name: 'Chair', quantity: 2, price: 250 }], createdAt: daysAgo(9) });
await ins(M.ReturnRequest, { companyId: COMPANY, userId: EMP, orderId: ORDER, returnId: 'RET-1', orderNumber: 'ORD-1', status: 'pending', refundStatus: 'pending', refundAmount: 100, reason: 'Damaged', createdAt: daysAgo(8) });
const RFQ_ID = await ins(M.RFQ, { companyId: COMPANY, createdByEmployeeId: EMP, rfqId: 'RFQ-1', title: 'Laptops', quantity: 10, targetPrice: 50000, status: 'Submitted', quotations: [{ vendorId: VEND, vendorName: 'Volt Supplies', unitPrice: 900, totalPrice: 9000, deliveryTime: '5 days', status: 'Submitted' }], createdAt: daysAgo(7) });
await ins(M.RFQ, { companyId: COMPANY, createdByAdminId: ADMIN, rfqId: 'RFQ-ADMIN', title: 'Admin RFQ', quantity: 1, status: 'Submitted', createdAt: daysAgo(7) });
await ins(M.DirectRFQ, { companyId: COMPANY, employeeId: EMP, vendorId: VEND, directRfqId: 'DRFQ-1', customProductName: 'Desk', quantity: 3, targetPrice: 3000, status: 'Pending Vendor', createdAt: daysAgo(6) });
await ins(M.ProductRequest, { userId: EMP, requestId: 'SN-1', productName: 'Router', quantity: 4, expectedBudget: 8000, status: 'PENDING', createdAt: daysAgo(5) });
const THREAD = await ins(M.VendorChatThread, { vendorId: VEND, customerUserId: EMP, status: 'active', productName: 'Chair', lastActivity: daysAgo(4), createdAt: daysAgo(4) });
await M.VendorChatMessage.create({ threadId: THREAD, senderType: 'customer', senderId: EMP, message: 'Do you have 20 chairs?' });
await M.VendorChatMessage.create({ threadId: THREAD, senderType: 'vendor', senderId: VEND, message: 'Yes, ready to ship.' });
await ins(M.WalletRequest, { companyId: COMPANY, employeeId: EMP, requestNumber: 'WR-1', amount: 200, reason: 'Travel', status: 'pending', createdAt: daysAgo(3) });
await ins(M.PurchaseOrder, { companyId: COMPANY, poNumber: 'PO-1', orderId: ORDER, sourceType: 'DirectPurchase', status: 'Issued', vendorId: VEND, productDetails: { name: 'Chair', qty: 2, unitPrice: 250, totalPrice: 500 }, vendorDetails: { storeName: 'Volt Supplies' }, createdAt: daysAgo(2) });
{
    const A = `/b2b-user/admin/employees/${EMP}`;
    const all = await api(TA, 'GET', `${A}/activity?limit=100`);
    const types = new Set((all.data?.items || []).map((r) => r.type));
    for (const t of ['order', 'return', 'wallet', 'rfq', 'direct_rfq', 'source_now', 'shop_chat', 'wallet_request', 'purchase_order']) {
        check(`activity history includes ${t}`, types.has(t), [...types]);
    }
    const times = (all.data?.items || []).map((r) => new Date(r.at).getTime());
    check('activity is chronological (newest first)', times.every((t, i) => i === 0 || times[i - 1] >= t), times.length);
    check('admin RFQs are not attributed to the employee', !(all.data?.items || []).some((r) => r.ref === 'RFQ-ADMIN'), 'ok');
    check('total counts every record', all.data?.total === (all.data?.items || []).length, [all.data?.total, all.data?.items?.length]);

    const onlyRfq = await api(TA, 'GET', `${A}/activity?type=rfq`);
    check('filter by activity type', onlyRfq.data?.items?.length === 1 && onlyRfq.data.items[0].ref === 'RFQ-1', onlyRfq.data?.items?.map((r) => r.ref));
    const status = await api(TA, 'GET', `${A}/activity?type=order&status=DELIVERED`);
    check('filter by status (case-insensitive)', status.data?.items?.length === 1, status.data?.items?.length);
    const today = new Date(Date.now() + 5.5 * 3600000).toISOString().slice(0, 10);
    const recent = await api(TA, 'GET', `${A}/activity?from=${new Date(daysAgo(3.5).getTime() + 5.5 * 3600000).toISOString().slice(0, 10)}&to=${today}`);
    check('filter by date range', recent.data?.items?.length > 0 && !recent.data.items.some((r) => r.type === 'order'), recent.data?.items?.map((r) => r.type));
    const page2 = await api(TA, 'GET', `${A}/activity?limit=3&page=2`);
    check('activity pagination', page2.data?.items?.length === 3 && page2.data?.page === 2, page2.data?.items?.length);
    const badType = await api(TA, 'GET', `${A}/activity?type=nope`);
    check('unknown activity type → 400', badType.status === 400, badType.status);

    const rfqs = await api(TA, 'GET', `${A}/rfqs`);
    check('RFQs with quotations visible to admin', rfqs.data?.items?.[0]?.quotations?.[0]?.totalPrice === 9000, rfqs.data?.items?.length);
    check('direct RFQs visible to admin', rfqs.data?.directRfqs?.[0]?.directRfqId === 'DRFQ-1', rfqs.data?.directRfqs?.length);
    const sn = await api(TA, 'GET', `${A}/source-now`);
    check('Source Now requests visible to admin', sn.data?.items?.[0]?.requestId === 'SN-1', sn.data?.items?.length);
    const chats = await api(TA, 'GET', `${A}/shop-chats`);
    check('shop chats listed with vendor', chats.data?.items?.[0]?.vendorId?.storeName === 'Volt Supplies', chats.data?.items?.length);
    const threadBefore = await M.VendorChatThread.collection.findOne({ _id: THREAD });
    const msgs = await api(TA, 'GET', `${A}/shop-chats/${THREAD}/messages`);
    check('admin can read chat messages (decrypted)', msgs.data?.messages?.map((m) => m.message).join('|') === 'Do you have 20 chairs?|Yes, ready to ship.', msgs.data?.messages?.length);
    const stored = await M.VendorChatMessage.collection.findOne({ threadId: THREAD });
    check('chat messages remain encrypted at rest', stored.message !== 'Do you have 20 chairs?', 'encrypted');
    const unread = await M.VendorChatThread.collection.findOne({ _id: THREAD });
    check('admin viewing does not change the chat', JSON.stringify(unread) === JSON.stringify(threadBefore), 'untouched');

    const ov = await api(TA, 'GET', `${A}/overview`);
    check('activity overview counts', ov.data?.activityCounts?.rfq === 1 && ov.data?.activityCounts?.shop_chat === 1 && ov.data?.activityCounts?.purchase_order === 1, ov.data?.activityCounts);

    const other = await api(TA2, 'GET', `${A}/activity`);
    check("another company's admin cannot see this employee", other.status === 404, other.status);
    const otherChat = await api(TA2, 'GET', `${A}/shop-chats/${THREAD}/messages`);
    check("another company's admin cannot read the chats", otherChat.status === 404, otherChat.status);
    const legacyChat = await api(TA, 'GET', `/b2b-user/admin/employees/${EMP_LEGACY}/shop-chats/${THREAD}/messages`);
    check("a chat can't be read through a different employee", legacyChat.status === 404, legacyChat.status);
    const asEmp = await api(TE, 'GET', `${A}/activity`);
    check('employees cannot use admin monitoring endpoints', asEmp.status === 403, asEmp.status);
    const ovEmp = (await api(TA, 'GET', `${A}/overview`)).data?.employee || {};
    check('overview exposes no secrets', !['password', 'otp', 'refreshTokenHash', 'twoFactorOtp', 'resetOtp'].some((k) => k in ovEmp), Object.keys(ovEmp));
}

// ── ENT-014: permissions
console.log('\n— ENT-014: Employee access & permissions');
{
    const A = `/b2b-user/admin/employees/${EMP}`;
    const login1 = await login('ravi@acme.example', 'Ravi#Pass2');
    check('employee login returns permissions', login1.data?.b2bAdmin?.b2bPermissions?.rfq === true, login1.data?.b2bAdmin?.b2bPermissions);

    const bad = await api(TA, 'PUT', A, { b2bPermissions: { superpower: true } });
    check('unknown permission rejected', bad.status === 400, bad.msg);
    const notBool = await api(TA, 'PUT', A, { b2bPermissions: { rfq: 'no' } });
    check('non-boolean permission rejected', notBool.status === 400, notBool.msg);

    const off = await api(TA, 'PUT', A, { b2bPermissions: { rfq: false, sourceNow: false, shopChats: false, purchasing: false, walletRequests: false, supportDesk: false } });
    check('admin switches permissions off', off.status === 200 && off.data?.b2bPermissions?.rfq === false, off.data?.b2bPermissions);
    const me = await api(TE, 'GET', '/b2b-user/employee/me/permissions');
    check('employee sees current permissions', me.data?.permissions?.rfq === false && me.data?.permissions?.sourceNow === false, me.data?.permissions);

    const blocked = [
        ['RFQs', 'GET', '/b2b-user/admin/rfq'],
        ['create RFQ', 'POST', '/b2b-user/admin/rfq', { title: 'x' }],
        ['direct RFQs', 'GET', '/b2b-user/employee/direct-rfq'],
        ['Source Now', 'GET', '/user/product-requests'],
        ['shop chats', 'GET', '/user/chat/vendor/threads'],
        ['place order', 'POST', '/user/orders', {}],
        ['wallet request', 'POST', '/b2b-user/employee/wallet-requests', { amount: 10, reason: 'x' }],
        ['support tickets', 'GET', '/user/support/tickets'],
    ];
    for (const [label, method, p, body] of blocked) {
        const r = await api(TE, method, p, body);
        check(`blocked when off: ${label}`, r.status === 403, r.status);
    }
    const ownRequests = await api(TE, 'GET', '/b2b-user/employee/wallet-requests');
    check('employee can still view own wallet requests', ownRequests.status === 200, ownRequests.status);

    const custSN = await api(TC, 'GET', '/user/product-requests');
    check('customers unaffected on shared Source Now route', custSN.status === 200, custSN.status);
    const custChat = await api(TC, 'GET', '/user/chat/vendor/threads');
    check('customers unaffected on shared chat route', custChat.status === 200, custChat.status);
    const adminRfq = await api(TA, 'GET', '/b2b-user/admin/rfq');
    check('company admin unaffected', adminRfq.status === 200, adminRfq.status);

    const partial = await api(TA, 'PUT', A, { b2bPermissions: { rfq: true } });
    check('partial update merges (only rfq back on)', partial.data?.b2bPermissions?.rfq === true && partial.data?.b2bPermissions?.sourceNow === false, partial.data?.b2bPermissions);
    const rfqBack = await api(TE, 'GET', '/b2b-user/admin/rfq');
    check('access restored when switched back on', rfqBack.status === 200, rfqBack.status);
    await api(TA, 'PUT', A, { b2bPermissions: { sourceNow: true, shopChats: true, purchasing: true, walletRequests: true, supportDesk: true } });
    const snBack = await api(TE, 'GET', '/user/product-requests');
    check('Source Now restored', snBack.status === 200, snBack.status);
    const orderBack = await api(TE, 'POST', '/user/orders', {});
    check('purchasing restored (reaches order validation)', orderBack.status !== 403, orderBack.status);

    const created = await api(TA, 'POST', '/b2b-user/admin/employees', { firstName: 'New', lastName: 'Hire', email: 'new@acme.example', password: 'NewHire#1', b2bPermissions: { purchasing: false } });
    check('create employee with permissions', created.status === 201 && created.data?.b2bPermissions?.purchasing === false && created.data?.b2bPermissions?.rfq === true, created.data?.b2bPermissions);
    const createdPlain = await api(TA, 'POST', '/b2b-user/admin/employees', { firstName: 'Plain', lastName: 'Hire', email: 'plain@acme.example', password: 'Plain#123' });
    check('create employee without permissions → all on (existing behaviour)', Object.values(createdPlain.data?.b2bPermissions || {}).every(Boolean), createdPlain.data?.b2bPermissions);
}

// ── Leftovers: purchase-order sync scoping, sessions on admin password reset
console.log('\n— Purchase-order sync and employee sessions');
{
    const vendorItems = [{ vendorId: VEND, vendorName: 'Volt Supplies', items: [{ productId: new mongoose.Types.ObjectId(), name: 'Monitor', quantity: 1, price: 9000 }] }];
    // Another company's order that only *ships to* Acme's business email must not become an Acme PO
    const OTHER_ORDER = await ins(M.Order, { companyId: COMPANY2, userId: ADMIN2, orderId: 'ORD-OTHER', orderType: 'b2b', status: 'processing', paymentStatus: 'paid', paymentMethod: 'card', total: 9000, vendorItems, shippingAddress: { email: 'procurement@acme.example', name: 'X' } });
    const OWN_ORDER = await ins(M.Order, { companyId: COMPANY, userId: ADMIN, orderId: 'ORD-OWN', orderType: 'b2b', status: 'processing', paymentStatus: 'paid', paymentMethod: 'card', total: 9000, vendorItems, shippingAddress: { address: 'A', city: 'B', state: 'C', zipCode: '1' } });
    const r1 = await api(TA, 'GET', '/b2b-user/admin/purchase-orders');
    check('purchase orders list loads', r1.status === 200, r1.status);
    check("another company's order is not turned into this company's PO", !(await M.PurchaseOrder.exists({ orderId: OTHER_ORDER })), 'not synced');
    check('own order without a PO gets one', (await M.PurchaseOrder.countDocuments({ orderId: OWN_ORDER, companyId: COMPANY })) === 1, 'synced');
    await api(TA, 'GET', '/b2b-user/admin/purchase-orders');
    check('sync does not create duplicates on repeat', (await M.PurchaseOrder.countDocuments({ orderId: OWN_ORDER })) === 1, 'once');

    await login('ravi@acme.example', 'Ravi#Pass2');
    const before = (await M.User.findById(EMP).select('+refreshTokenHash').lean()).refreshTokenHash;
    const reset = await api(TA, 'PUT', `/b2b-user/admin/employees/${EMP}`, { password: 'Reset#1234' });
    const after = (await M.User.findById(EMP).select('+refreshTokenHash').lean()).refreshTokenHash;
    check('admin password reset signs the employee out', reset.status === 200 && Boolean(before) && !after, { before: Boolean(before), after: Boolean(after) });
    check('employee can sign in with the reset password', (await login('ravi@acme.example', 'Reset#1234')).status === 200, 'ok');
    const editOnly = await api(TA, 'PUT', `/b2b-user/admin/employees/${EMP}`, { designation: 'Senior Buyer' });
    const still = (await M.User.findById(EMP).select('+refreshTokenHash').lean()).refreshTokenHash;
    check('ordinary edits do not sign the employee out', editOnly.status === 200 && Boolean(still), Boolean(still));
}

console.log(`\n${pass} passed, ${fail} failed`);
server.close();
await mongoose.disconnect();
await mem.stop();
process.exit(fail ? 1 : 0);
