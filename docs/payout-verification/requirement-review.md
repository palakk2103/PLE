Original document review
========================

The original ten-point Vendor Payout & Settlement document was checked against the current code and test evidence. The user's later clarifications set the return cutoff to the end of day seven in IST and retain manual payout processing by Accounts. Razorpay remains the checkout provider.

| Original point | Current implementation | Verification |
| --- | --- | --- |
| 1. Timeline | Recorded delivery drives day-seven IST expiry and the following 72-hour deadline. Vendors do not request payout. | Calendar boundary, January example, lifecycle and browser session persistence checks pass. |
| 2. Dashboard | Seven required totals and per-order records are available. | Backend summary checks and component browser checks pass. Real website reads updated settlement amounts from the database. |
| 3. Statuses | All nine requested statuses exist. Lifecycle, refunds, holds, failure, partial and final credit have handlers. | Backend tests cover these transitions. Real browser tests cover the Accounts settlement actions. |
| 4. Countdown | Stored deadline, IST dates, completion/start timestamps and remaining balance/time are displayed. | Browser refresh and logout/login retain the database deadline. Vendor APP JavaScript bundle has passed. Physical device behaviour remains unverified. |
| 5. Breakdown | Gross, captured gateway fee, recorded commission, refunds, holds, manual adjustments and net payable are shown. QMF defaults to zero. | Financial tests pass, including the new single-vendor shipping regression. Actual commercial agreements and existing production records have not been reconciled in this review. |
| 6. Partial returns/disputes | Matching order lines are adjusted or held, with undisputed amounts remaining payable. Refund source keys prevent repeated adjustment. | Multi-vendor, item refund, full refund and hold tests pass. |
| 7. Backend history | Delivery, expiry, deadline, initiation, completion, references and financial/history fields are stored. Audit/history updates are restricted to appending entries through the model. | Audit overwrite, settlement history and concurrent confirmation checks pass. Direct database administrator access is outside these application tests. |
| 8. Notifications | Return entry, expiry, eligibility, processing, success, failure, hold and deadline alerts use Vendor Central notifications and registered vendor email. | Event coverage passes. New checks cover release after expiry. SMTP authentication and one real labelled test email previously succeeded. Recipient inbox placement remains unverified. |
| 9. Admin controls | Accounts payout permission, filters, breakdown, deadlines, holds, retry, adjustments and settlement audit are available. | Real Accounts UI login and permission denial, search, hold/release, adjustments and audit display pass. Backend checks cover combined vendor/date/amount/status filters. |
| 10. Payment confirmation | Initiation, provider processing and confirmed bank credit remain separate. Authorised manual reconciliation requires a reference and credit confirmation. | Browser checks verify no premature Paid status, partial credit, duplicate reference rejection, excess amount rejection and final credit. No actual bank transfer was performed. |

This review found and fixed two additional issues. A single-vendor order could omit its order-level shipping from gross payout value. Releasing a hold after eligibility expiry could cause expiry and eligibility notifications to be skipped. Three additional assertions reproduce these cases and now pass.

The latest checks after these fixes passed with the following results.

| Suite | Passed | Failed |
| --- | --- | --- |
| Vendor payout backend | 41 | 0 |
| B2C return regression | 12 | 0 |
| Policy documents | 8 | 0 |
| Additional document requirement checks | 3 | 0 |
| Full website with real backend and temporary MongoDB | 33 | 0 |
| Total in this review | 97 | 0 |

The earlier component browser suite also passed 11 checks with fixture API responses. Production builds and the Vendor APP Android JavaScript bundle passed during implementation. They are separate evidence from the latest real-backend browser run.

There is no currently identified open failure in these tested scenarios. This does not establish that every possible financial or production scenario has been tested. Remaining acceptance work includes actual bank-credit reconciliation by Accounts, physical phone testing, production deployment verification, email inbox receipt, and comparison of existing production financial records against the applicable commercial agreements. The software tracks the 72-hour deadline. The Accounts team is responsible for actually processing the manual payout within it.

Existing payout records are preserved rather than automatically rewriting their financial breakdowns. Any correction to a production settlement must use the authorised adjustment and audit process after its actual amount is checked.

The review used an isolated database and sent no additional real emails or bank payments. No production deployment was performed.

Run the additional document checks with MONGOMS_VERSION=7.0.24.

```powershell
node backend/tests/vendorPayoutRequirementRecheck.mjs
```

The full browser evidence is available in [real-browser-results.json](real-browser-results.json). The detailed testing procedure and screenshots are linked from [verification.md](verification.md).
