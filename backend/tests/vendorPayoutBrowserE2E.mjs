// Full website, real API routes and authentication, isolated MongoDB replica set.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createServer } from '../../frontend/node_modules/vite/dist/node/index.js';
const require = createRequire(import.meta.url);
const { chromium } = require('../../.payout-verification/node_modules/playwright');
Object.assign(process.env, {
  NODE_ENV: 'test', EMAIL_TEST_MODE: 'true', EMAIL_TEST_RECIPIENT: '',
  SMTP_USER: '', SMTP_PASS: '', FIREBASE_SERVICE_ACCOUNT: '',
  JWT_SECRET: crypto.randomBytes(32).toString('hex'),
  JWT_REFRESH_SECRET: crypto.randomBytes(32).toString('hex'),
});
const root = fileURLToPath(new URL('../../frontend/', import.meta.url));
const output = new URL('../../docs/payout-verification/', import.meta.url);
await mkdir(output, { recursive: true });
let mongo, vite, http, browser;
const checks = [], errors = [], apiFailures = [];
let currentPage;
const check = (name, condition) => {
  assert.ok(condition, name); checks.push(name); console.log('PASS', name);
};
try {
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(mongo.getUri(), { dbName: 'payout_full_browser_e2e' });
  const [{ default: Vendor }, { default: Admin }, { default: Order }, { default: User },
    { default: Payout }, { default: Notification }, service, { default: app }] = await Promise.all([
    import('../src/models/Vendor.model.js'), import('../src/models/Admin.model.js'),
    import('../src/models/Order.model.js'), import('../src/models/User.model.js'),
    import('../src/models/VendorOrderPayout.model.js'), import('../src/models/Notification.model.js'),
    import('../src/services/vendorPayout.service.js'), import('../src/app.js'),
  ]);
  // dotenv must never re-enable external delivery in this test.
  process.env.SMTP_PASS = ''; process.env.EMAIL_TEST_MODE = 'true';
  const password = crypto.randomUUID(), secret = crypto.randomUUID();
  const vendorData = { password, status: 'approved', isVerified: true, applicationStatus: 'Approved',
    gstCertificate: 'https://example.invalid/test-gst.pdf', registrationProofUrl: 'https://example.invalid/test-registration.pdf' };
  const vendor = await Vendor.create({ ...vendorData, name: 'Browser Vendor', email: 'payout-browser@example.test', storeName: 'Browser Store' });
  const otherVendor = await Vendor.create({ ...vendorData, name: 'Other Vendor', email: 'other-browser@example.test', storeName: 'Other Store' });
  const staffData = { password, personalSecretHash: await Admin.hashPersonalSecret(secret), role: 'account_team',
    department: 'Accounts', isActive: true, status: 'active' };
  const accounts = await Admin.create({ ...staffData, name: 'Browser Accounts', email: 'accounts-browser@example.test',
    identityId: 'PLE-EMP-900001', payoutManager: true });
  const deniedStaff = await Admin.create({ ...staffData, name: 'Unassigned Accounts', email: 'unassigned-browser@example.test',
    identityId: 'PLE-EMP-900002', payoutManager: false });
  const buyer = await User.create({ name: 'Browser Buyer', email: 'buyer-browser@example.test', phone: '9000000001', password });
  async function order(number, seller, days, value) {
    return Order.create({ orderId: number, userId: buyer._id, vendorId: seller._id, orderType: 'b2c', status: 'delivered',
      deliveredAt: new Date(Date.now() - days * 86400000), subtotal: value, total: value, totalAmount: value,
      gatewayCharges: { fee: value * .02 }, items: [{ productId: new mongoose.Types.ObjectId(), vendorId: seller._id,
        name: 'Browser test product', price: value, quantity: 1 }] });
  }
  const eligible = await order('ORD-BROWSER-ELIGIBLE', vendor, 8, 1000);
  const recent = await order('ORD-BROWSER-RECENT', vendor, 1, 2000);
  const foreign = await order('ORD-BROWSER-OTHER', otherVendor, 8, 500);
  const [initial] = await service.createOrSyncPayoutForDeliveredOrder(eligible.toObject());
  await service.createOrSyncPayoutForDeliveredOrder(recent.toObject());
  await service.createOrSyncPayoutForDeliveredOrder(foreign.toObject());
  const saved = () => Payout.findById(initial._id).lean();
  http = app.listen(0, '127.0.0.1');
  await new Promise(resolve => http.once('listening', resolve));
  const apiOrigin = `http://127.0.0.1:${http.address().port}`;
  process.chdir(root);
  vite = await createServer({ root, server: { host: '127.0.0.1', port: 0, proxy: {
    '/api': { target: apiOrigin, changeOrigin: true },
  } }, define: { 'import.meta.env.VITE_API_BASE_URL': JSON.stringify('/api') } });
  await vite.listen();
  const origin = `http://127.0.0.1:${vite.httpServer.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.PAYOUT_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  // External assets are unnecessary. Local /api responses are never mocked.
  const localOnly = route => {
    const u = new URL(route.request().url());
    return ['127.0.0.1', 'localhost'].includes(u.hostname) ? route.continue() : route.abort();
  };
  await context.route('**/*', localOnly);
  const page = await context.newPage(); currentPage = page;
  page.setDefaultTimeout(60000);
  page.on('pageerror', e => errors.push(e.message));
  page.on('response', res => { if (res.url().includes('/api/') && res.status() >= 500) apiFailures.push({ url: new URL(res.url()).pathname, status: res.status() }); });
  const denied = await context.request.get(origin + '/api/vendor/payouts');
  check('Unauthenticated payout API returns 401', denied.status() === 401);
  await page.goto(origin + '/vendor/payouts');
  await page.waitForURL('**/vendor/login');
  check('Protected vendor screen redirects to actual login', true);
  await page.locator('input[name="email"]').fill(vendor.email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.getByText(initial.payoutId, { exact: true }).waitFor();
  check('Vendor signs in through UI and real authentication API', !!await page.evaluate(() => localStorage.getItem('vendor-token')));
  check('Vendor sees own eligible and return-window orders', (await page.locator('body').innerText()).includes(recent.orderId));
  check('Other vendor order stays private', !(await page.locator('body').innerText()).includes(foreign.orderId));
  const eligibility = await page.getByText('Return Window Active', {exact:true}).count();
  check('Recent delivery stays inside return window', eligibility > 0);
  const before = +initial.payoutDeadlineAt;
  await page.reload(); await page.getByText(initial.payoutId, {exact:true}).waitFor();
  check('Reload retains database deadline', +(await saved()).payoutDeadlineAt === before);
  await page.getByRole('button', {name:'Logout', exact:true}).click();
  await page.waitForURL('**/vendor/login');
  check('Vendor logout clears access token', !await page.evaluate(() => localStorage.getItem('vendor-token')));
  await page.goto(origin + '/vendor/payouts'); await page.waitForURL('**/vendor/login');
  await page.locator('input[name="email"]').fill(vendor.email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.getByText(initial.payoutId, {exact:true}).waitFor();
  check('Logout and login do not reset payout deadline', +(await saved()).payoutDeadlineAt === before);
  const vendorToken = await page.evaluate(() => localStorage.getItem('vendor-token'));
  const forbiddenAdmin = await context.request.get(origin + '/api/admin/vendor-payouts', { headers: { Authorization: `Bearer ${vendorToken}` } });
  check('Vendor cannot access Accounts payout API', forbiddenAdmin.status() === 403);
  await page.screenshot({path:fileURLToPath(new URL('real-vendor-dashboard.png', output)),fullPage:true});

  const adminContext = await browser.newContext({viewport:{width:1440,height:1000}});
  await adminContext.route('**/*', localOnly);
  const admin = await adminContext.newPage(); currentPage = admin; admin.setDefaultTimeout(60000);
  admin.on('pageerror', e=>errors.push(e.message));
  admin.on('response', res=>{ if(res.url().includes('/api/') && res.status()>=500) apiFailures.push({url:new URL(res.url()).pathname,status:res.status()}); });
  await admin.goto(origin + '/ple-ops-desk/finance/vendor-payouts');
  await admin.waitForURL('**/ple-ops-desk/login');
  await admin.getByRole('button', {name:'Account Team',exact:true}).click();
  // Wait for the animated Account Team form to replace the Super Admin form.
  await admin.getByPlaceholder('e.g. PLE-EMP-000001').fill(accounts.identityId);
  await admin.locator('input[name="password"]').fill(password);
  await admin.locator('input[name="personalSecret"]').fill(secret);
  await admin.locator('button[type="submit"]').click();
  await admin.getByText(initial.payoutId, {exact:true}).waitFor();
  check('Authorised Accounts login reaches payout management', !!await admin.evaluate(()=>localStorage.getItem('adminToken')));
  const deniedLogin = await context.request.post(origin + '/api/admin/auth/login', {data:{identityId:deniedStaff.identityId,password,personalSecret:secret}});
  const deniedData = await deniedLogin.json();
  assert.equal(deniedLogin.status(),200);
  const noAccess = await context.request.get(origin+'/api/admin/vendor-payouts',{headers:{Authorization:`Bearer ${deniedData.data.accessToken}`}});
  check('Accounts member without payout permission receives 403',noAccess.status()===403);
  await admin.getByPlaceholder('Search Payout ID / Order / UTR...').fill(initial.payoutId);
  const filterButton = admin.getByRole('button',{name:/Apply/i});
  await filterButton.click();
  await admin.getByText(initial.payoutId,{exact:true}).waitFor();
  await admin.waitForFunction(() => document.querySelectorAll('input[placeholder="Provider Ref / Bank UTR Reference..."]').length === 1);
  check('Admin search is applied through real backend',await admin.getByPlaceholder('Provider Ref / Bank UTR Reference...').count()===1);
  const ref=admin.getByPlaceholder('Provider Ref / Bank UTR Reference...');
  const reason=admin.getByPlaceholder('Reason (required for Hold / Release / Fail)...');
  const amount=admin.getByPlaceholder('Partial ₹ Amount (optional for Settle/Hold)');
  async function action(label,suffix,status=200) {
    const response=admin.waitForResponse(r=>r.url().includes(`/vendor-payouts/${initial.payoutId}/${suffix}`)&&r.request().method()==='POST');
    const refreshed=status===200 ? admin.waitForResponse(r=>r.url().includes('/api/admin/vendor-payouts?')&&r.request().method()==='GET'&&r.status()===200) : null;
    await admin.getByRole('button',{name:label,exact:true}).click();
    const result=await response;
    assert.equal(result.status(),status,await result.text());
    if(refreshed) await refreshed;
    await admin.getByText(initial.payoutId,{exact:true}).waitFor();
  }
  await action('Place Hold','hold',400);
  check('Hold without a reason is rejected by backend',!(await saved()).heldAmount);
  await reason.fill('Browser authorised hold'); await amount.fill('100');
  await action('Place Hold','hold');
  check('Partial hold persists with a reason and audit', (await saved()).heldAmount===100 && (await saved()).holdHistory.at(-1).reason==='Browser authorised hold');
  await reason.fill('Browser hold cleared'); await action('Release Hold','release-hold');
  check('Release restores eligible balance', (await saved()).heldAmount===0 && (await saved()).netPayableAmount===980);
  for (const [delta, note, expected] of [[-20,'Browser contractual adjustment',960],[20,'Browser authorised correction',980]]) {
    await admin.getByRole('button',{name:'Manual Adjust',exact:true}).click();
    await admin.getByPlaceholder('e.g. -500 or 250').fill(String(delta));
    await admin.getByPlaceholder('Explain why this manual adjustment is authorised...').fill(note);
    const adjusted=admin.waitForResponse(r=>r.url().endsWith(`/${initial.payoutId}/adjust`)&&r.request().method()==='POST');
    const refreshed=admin.waitForResponse(r=>r.url().includes('/api/admin/vendor-payouts?')&&r.request().method()==='GET');
    await admin.getByRole('button',{name:'Save Adjustment',exact:true}).click();
    assert.equal((await adjusted).status(),200); await refreshed;
    await admin.getByRole('button',{name:'Save Adjustment',exact:true}).waitFor({state:'detached'});
    const row=await saved();
    check(`Manual adjustment ${delta} persists reason and actor`,row.netPayableAmount===expected &&
      row.adjustmentHistory.at(-1).reason===note && String(row.adjustmentHistory.at(-1).actorId)===String(accounts._id));
  }
  await ref.fill('PROVIDER-BROWSER'); await action('Initiate Payout','initiate');
  check('Initiating keeps Paid amount zero', (await saved()).status==='PAYOUT_PROCESSING' && !(await saved()).paidAt && (await saved()).paidAmount===0);
  await reason.fill('Browser bank failure'); await action('Mark Failed','fail');
  check('Failure and retry history persist', (await saved()).status==='PAYOUT_FAILED' && (await saved()).retryHistory.length===1);
  await ref.fill('PROVIDER-BROWSER-RETRY'); await action('Retry Payout','retry');
  check('Retry returns to processing', (await saved()).status==='PAYOUT_PROCESSING');
  await ref.fill('UTR-BROWSER-PART'); await amount.fill('400');
  admin.once('dialog',d=>d.accept()); await action('Confirm Bank Paid (UTR)','confirm-settled');
  check('Partial reconciliation saves exactly 400', (await saved()).status==='PARTIALLY_PAID' && (await saved()).paidAmount===400);
  await page.reload(); await page.getByText(initial.payoutId,{exact:true}).waitFor();
  check('Vendor receives updated remaining balance from database', (await page.locator('body').innerText()).includes('580'));
  await ref.fill('UTR-BROWSER-PART'); await amount.fill('100');
  admin.once('dialog',d=>d.accept()); await action('Confirm Bank Paid (UTR)','confirm-settled',409);
  check('Duplicate UTR through browser cannot double credit', (await saved()).paidAmount===400);
  await ref.fill('UTR-BROWSER-EXCESS'); await amount.fill('581');
  admin.once('dialog',d=>d.accept()); await action('Confirm Bank Paid (UTR)','confirm-settled',400);
  check('Overpayment through browser is rejected', (await saved()).paidAmount===400);
  await ref.fill('UTR-BROWSER-FINAL'); await amount.fill('580');
  admin.once('dialog',d=>d.accept()); await action('Confirm Bank Paid (UTR)','confirm-settled');
  const final=await saved();
  check('Final bank reconciliation marks Paid with immutable history',final.status==='PAID'&&final.paidAmount===980&&final.paidAt&&final.bankSettlementRef==='UTR-BROWSER-FINAL'&&final.auditTrail.some(e=>e.action==='PAYOUT_PAID'));
  await page.reload(); await page.getByText(initial.payoutId,{exact:true}).waitFor();
  check('Vendor sees final Paid status after refresh', await page.getByText('Paid',{exact:true}).count()>0 && (await page.locator('body').innerText()).includes('980'));
  check('Database deadline unchanged throughout settlement',+final.payoutDeadlineAt===before);
  check('Vendor receives settlement notification records',await Notification.countDocuments({recipientId:vendor._id,recipientType:'vendor','data.payoutId':initial.payoutId})>=6);
  await admin.getByRole('button',{name:'Breakdown & Audit History',exact:true}).click();
  check('Admin can inspect persisted settlement audit',await admin.getByText('PAYOUT_PAID',{exact:true}).count()===1 &&
    (await admin.locator('body').innerText()).includes('Browser contractual adjustment'));
  await admin.screenshot({path:fileURLToPath(new URL('real-admin-paid.png',output)),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  // The site animates the desktop sidebar margin when the viewport changes.
  await page.waitForFunction(()=> {
    const heading=[...document.querySelectorAll('h1')].find(el=>el.textContent==='Payouts & Settlements');
    return heading && heading.getBoundingClientRect().left < 50;
  });
  check('Authenticated vendor screen fits mobile width',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:fileURLToPath(new URL('real-vendor-mobile.png',output)),fullPage:true});
  check('No unhandled browser exceptions',errors.length===0);
  check('No backend 500 responses in tested screens',apiFailures.length===0);
  console.log(`Full payout browser E2E summary: ${checks.length} passed`);
} catch(err) {
  if(currentPage) {
    await currentPage.screenshot({path:fileURLToPath(new URL('real-browser-failure.png',output)),fullPage:true}).catch(()=>{});
    console.error('Page',currentPage.url());
  }
  console.error(err.message); process.exitCode=1;
} finally {
  await writeFile(new URL('real-browser-results.json',output),JSON.stringify({passed:checks.length,checks,errors,apiFailures,success:!process.exitCode},null,2));
  await browser?.close(); await vite?.close(); http?.closeAllConnections();
  if(http) await new Promise(resolve=>http.close(resolve));
  await mongoose.disconnect(); await mongo?.stop();
  process.exit(process.exitCode||0);
}
