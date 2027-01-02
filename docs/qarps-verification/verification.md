QARPS return visibility verification
===================================

The client's recording shows B2B Order Confirmations opening the Sourcing Purchase Agreement without visible QARPS return controls in the sections shown. The local implementation already included a QARPS panel, but its return form depended on a separate QARPS delivery timestamp. Normal order delivery did not populate that timestamp, and QARPS loading errors were hidden.

The purchase agreement now has a visible Return / QARPS shortcut. Its QARPS section shows whether the order is awaiting delivery, eligible, outside the return window or waiting for seller assessment codes. It displays the return deadline in IST. Failed requests show the backend error and a Retry QARPS button.

Normal B2B delivery now activates or synchronises QARPS using the recorded order delivery timestamp. Opening an existing delivered order repairs a missing QARPS delivery timestamp. Reads and repeated delivery events preserve the original timestamp and active return/dispute state. Existing assessment codes and packing verification are preserved. Missing codes or packing records are never generated from an assumption that the goods were checked.

Return eligibility uses the configured calendar-day window and existing next-day setting. The backend rejects assessment codes outside the order. Buyer read and return requests check ownership or the existing company access scope before activating a workflow or submitting a request.

The User APP shows the same availability and loading errors, sends the required ZIP evidence URL for damage claims and sends all registered codes when the buyer chooses a whole-order request without typing individual codes.

| Verification | Result |
| --- | --- |
| Existing QARPS API regression suite | 23 passed |
| New real-backend browser, API and calendar checks | 21 passed |
| Vendor payout regression suite | 41 passed |
| B2C return regression suite | 12 passed |
| Payout requirement recheck | 3 passed |
| Website production build | Passed |
| User APP Android JavaScript bundle | Passed |

The browser suite launches the complete website and real backend against an isolated MongoDB replica set. It logs in as a B2B company admin, opens the same Order Confirmations page as the recording and submits a single-item return and a whole-order replacement. Database assertions verify evidence, assessment codes, timestamps and audit entries. It also tests expired and undelivered orders, missing codes, another buyer being denied, calendar boundaries and repeated delivery. The error test deliberately injects an HTTP 503 for QARPS reads, then retries against the real backend. Successful API responses are never substituted with fixtures.

The first browser attempts needed corrections to the test harness for the existing sessionStorage login behaviour, the search state after a page reload and React development mode making repeated GET requests. These were test harness corrections.

The existing QARPS suite logs an audit shutdown message after closing its temporary database. Its 23 assertions pass and its process exits successfully. Build output also reports existing dependency metadata and React Native export warnings.

The work was verified locally. No live customer orders were edited and no additional real emails or bank transfers were sent. Physical phone testing and the client's specific live order records remain unverified. Legacy orders with no assessment codes require the seller to provide those codes before a QARPS return can be submitted. Production deployment and verification must be confirmed separately after this change reaches the server.

- [Return form and whole-order replacement](return-ready.png)
- [Delivered order awaiting assessment codes](awaiting-codes.png)
- [Browser/API results](results.json)

Run the backend suites with MONGOMS_VERSION=7.0.24. The browser suite uses the Playwright installation documented in the payout verification report and a local Chrome executable.

```powershell
node backend/tests/qarpsE2E.mjs
node backend/tests/qarpsReturnBrowserE2E.mjs
```
