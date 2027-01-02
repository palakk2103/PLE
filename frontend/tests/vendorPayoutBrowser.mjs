// Actual React screens with deterministic API fixtures. No production backend is contacted.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('../../.payout-verification/node_modules/playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const html = '<html><div id="root"></div><script type="module" src="/payout-test-entry.jsx"></script></html>';
process.chdir(root);
const entry = `import React from 'react';
import {createRoot} from 'react-dom/client';
import Vendor from '/src/modules/Vendor/pages/finance/VendorPayoutsDashboard.jsx';
import Admin from '/src/modules/Admin/pages/finance/AdminPayoutManagement.jsx';
import '/src/index.css';
createRoot(document.getElementById('root')).render(location.pathname === '/admin' ? <Admin/> : <Vendor/>);`;
const server = await createServer({ root, server: { host: '127.0.0.1', port: 0 }, plugins: [{
  name: 'payout-browser-test',
  resolveId(id) { if (id === '/payout-test-entry.jsx') return id; },
  load(id) { if (id === '/payout-test-entry.jsx') return entry; },
  configureServer(s) { s.middlewares.use((req, res, next) => {
    if (!['/vendor', '/admin'].includes(req.url)) return next();
    s.transformIndexHtml(req.url, html).then(body => { res.setHeader('Content-Type', 'text/html'); res.end(body); }).catch(next);
  }); },
}] });
await server.listen();
const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
const browser = await chromium.launch({ executablePath: process.env.PAYOUT_BROWSER_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const output = new URL('../../docs/payout-verification/', import.meta.url);
await mkdir(output, { recursive: true });
let passed = 0;
const check = (name, condition) => { assert.ok(condition, name); console.log('PASS', name); passed++; };
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await page.addInitScript(() => {
    localStorage.setItem('vendor-token', 'fixture'); localStorage.setItem('adminToken', 'fixture');
  });
  let payout = { _id: 'p1', payoutId: 'PLE-PAY-UI', orderNumber: 'ORD-UI', status: 'PARTIALLY_PAID',
    vendorId: { name: 'Fixture Vendor', storeName: 'Fixture Store' },
    deliveredAt: new Date(Date.now() - 9 * 86400000).toISOString(),
    eligibilityExpiresAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    eligibilityCompletedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    payoutDeadlineAt: new Date(Date.now() + 10 * 3600000).toISOString(),
    payoutProcessingStartedAt: new Date().toISOString(), reconciliationStatus: 'BANK_CONFIRMED',
    grossAmount: 1000, gatewayCharges: 20, contractualDeductions: 0, qmfDeducted: 0,
    netPayableAmount: 980, paidAmount: 400, heldAmount: 0, manualAdjustmentAmount: 0,
    items: [{ productName: 'Fixture item', quantity: 1, grossAmount: 1000, payableAmount: 1000 }],
    auditTrail: [], holdHistory: [], retryHistory: [], adjustmentHistory: [] };
  const vendorSummary = () => ({totalSales:1000,pendingEligibility:0,awaitingPayout:payout.netPayableAmount-payout.paidAmount,
    payoutProcessing:0,paid:payout.paidAmount,onHold:0,totalPaid:payout.paidAmount});
  const mutations = [];
  await page.route(/\/api\//, async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      const body = request.postDataJSON(); mutations.push({ url: request.url(), body });
      if (request.url().endsWith('/confirm-settled')) {
        assert.equal(body.creditVerified, true); assert.equal(body.bankSettlementRef, 'UTR-UI');
        payout = {...payout, status:'PAID', paidAmount:980, paidAt:new Date().toISOString()};
      }
    }
    const admin = request.url().includes('/admin/');
    await route.fulfill({ json: { success:true, data:{ payouts:[payout], summary: admin ? {
      totalRecords:1,awaitingAmount:580,processingAmount:0,onHoldAmount:0,failedCount:0,paidAmount:400,approaching72hCount:1,exceeded72hCount:0
    } : vendorSummary() } } });
  });
  await page.goto(origin+'/vendor');
  await page.getByText('PLE-PAY-UI', {exact:true}).waitFor();
  check('Partial outstanding amount visible', (await page.locator('body').innerText()).includes('580'));
  for (const label of ['Total Sales', 'Pending Eligibility', 'Awaiting Payout', 'Payout Processing', 'Paid', 'On Hold', 'Total Paid'])
    assert.ok(await page.getByText(label, {exact:true}).count(), label);
  check('All seven overview cards visible', true);
  await page.getByRole('button', {name:'Settlement Breakdown'}).click();
  check('Timeline and IST visible', (await page.locator('body').innerText()).includes('Eligibility Completed:') && (await page.locator('body').innerText()).includes('IST'));
  const deadline = payout.payoutDeadlineAt;
  const deadlineText = await page.getByText('Payout Deadline (72h):').innerText();
  await page.reload(); await page.getByText('PLE-PAY-UI',{exact:true}).waitFor();
  check('Reload keeps original deadline', (await page.getByText('Payout Deadline (72h):').innerText()) === deadlineText &&
    payout.payoutDeadlineAt === deadline && (await page.locator('body').innerText()).includes('remaining'));
  await page.getByPlaceholder('Search by Payout ID, Order #, UTR, or Provider Ref...').fill('missing');
  check('Vendor search filters unmatched orders', await page.getByText('PLE-PAY-UI',{exact:true}).count() === 0);
  await page.getByPlaceholder('Search by Payout ID, Order #, UTR, or Provider Ref...').fill('');
  await page.setViewportSize({width:390,height:844});
  check('Vendor screen fits mobile viewport', await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({path:fileURLToPath(new URL('vendor-mobile.png',output)),fullPage:true});
  await page.setViewportSize({width:1440,height:1000});
  await page.goto(origin+'/admin'); await page.getByText('PLE-PAY-UI',{exact:true}).waitFor();
  check('Admin settlement disabled without reference', await page.getByRole('button',{name:'Confirm Bank Paid (UTR)'}).isDisabled());
  await page.getByPlaceholder('Provider Ref / Bank UTR Reference...').fill('UTR-UI');
  page.once('dialog', dialog=>dialog.dismiss());
  await page.getByRole('button',{name:'Confirm Bank Paid (UTR)'}).click();
  check('Declining reconciliation does not submit payment', mutations.length===0);
  page.once('dialog', dialog=>dialog.accept());
  await page.getByRole('button',{name:'Confirm Bank Paid (UTR)'}).click();
  await page.getByRole('button',{name:'Confirm Bank Paid (UTR)'}).waitFor({state:'detached'});
  check('Verified reconciliation updates Paid screen', mutations.length===1 && payout.status==='PAID');
  check('Paid payout cannot be initiated again', await page.getByRole('button',{name:'Initiate Payout',exact:true}).count() === 0);
  await page.screenshot({path:fileURLToPath(new URL('admin-paid.png',output)),fullPage:true});
  check('React screens have no uncaught errors', errors.length===0);
  console.log(`Payout browser summary: ${passed} passed`);
} finally { await browser.close(); await server.close(); }
