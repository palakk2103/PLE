Payout verification
===================

The agreed processing flow uses Razorpay for checkout and Accounts personnel for payouts. The system calculates eligibility and deadlines automatically. Accounts records payout initiation and confirms bank credit through reconciliation. Automatic bank transfers are outside the user's clarified scope.

The confirmed calendar rule counts delivery as day one. A 1 January delivery has a return cutoff at the end of 7 January IST and a payout deadline at the end of 10 January IST.

| Verification | Result |
| --- | --- |
| Vendor payout service tests | 41 passed |
| B2C return regression tests | 12 passed |
| Policy tests | 8 passed |
| Additional document requirement checks | 3 passed |
| Chrome headless screen interaction tests | 11 passed |
| Full website, real backend and temporary MongoDB browser tests | 33 passed |
| SMTP authentication | Passed |
| One real email to the configured sending mailbox | Accepted by SMTP server and recorded as sent |
| Website production build | Passed during implementation |
| Vendor APP Android JavaScript bundle | Passed during implementation |

The component browser suite mounts the actual Vendor and Admin payout components with deterministic API fixtures. It verifies partial balances, seven summary cards, IST timeline, deadline persistence after reload, vendor search, a 390-pixel viewport, disabled confirmation without a reference, cancellation of reconciliation, confirmed settlement and prevention of reinitiating a Paid payout.

The full browser suite launches the complete website and actual Express application against a temporary MongoDB replica set. Local API responses are never mocked. It uses newly created test vendors and Accounts users. It covers real UI login and logout, return to the protected page after login, vendor isolation, permission denial, deadline persistence, backend search, partial holds and releases, authorised manual adjustments with reasons and actor IDs, initiation, failure, retry, partial credit, duplicate UTR rejection, overpayment rejection, final credit, vendor balance refresh, notifications and visible audit history. Database assertions confirm the amounts and history after each action. Vendor and Accounts use separate browser sessions.

The full browser run had no unhandled browser exceptions and no backend 500 responses in the tested screens. The tests use a local development server. They do not cover a deployed production site, actual bank transfers or physical mobile devices.

The email used the application's sendEmail service and an isolated temporary database. One clearly labelled test email was sent to SMTP_USER with the user's explicit permission. The SMTP server accepted the message and EmailLog recorded sent. Inbox placement and receipt cannot be confirmed without access to the mailbox.

The SMTP check originally encountered sandbox network restrictions and succeeded after the approved retry. The component browser harness originally needed its module imports corrected. The full browser harness needed to wait for the animated Account Team login form before filling it. Both corrected suites passed. Physical Android or iOS device interaction remains unverified because a connected device and Android platform tools are unavailable in this environment.

The component screenshots use API fixture data. Full website screenshots use records in the isolated temporary database.

- [Vendor screen at mobile width](vendor-mobile.png)
- [Admin screen after settlement confirmation](admin-paid.png)
- [Full website vendor dashboard](real-vendor-dashboard.png)
- [Full website Accounts settlement and audit](real-admin-paid.png)
- [Full website vendor at mobile width](real-vendor-mobile.png)
- [Full browser test results](real-browser-results.json)

Run the backend suites from the workspace with NODE_ENV=test and MONGOMS_VERSION=7.0.24.

```powershell
node backend/tests/vendorPayoutE2E.mjs
node backend/tests/b2cReturnE2E.mjs
node backend/tests/policyDocumentsE2E.mjs
node backend/tests/vendorPayoutRequirementRecheck.mjs
```

Install the browser test dependency and run the screen tests with Chrome installed. PAYOUT_BROWSER_PATH can specify another Chromium executable.

```powershell
npm.cmd install --no-save --package-lock=false --prefix .payout-verification playwright
node frontend/tests/vendorPayoutBrowser.mjs
node backend/tests/vendorPayoutBrowserE2E.mjs
```

The live email test is excluded from the regression suites because it sends a real email. Only invoke it when a test delivery to the configured sending mailbox is intended.

```powershell
node backend/tests/vendorPayoutLiveEmail.mjs --send-to-sender
```

No production deployment was performed.
