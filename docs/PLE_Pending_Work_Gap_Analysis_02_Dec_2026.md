# PLE eStore — Pending Work & Gap Analysis

**Prepared:** 02 December 2026
**Basis:** Full WhatsApp export with the client (27 May – 02 Dec 2026), every document and screenshot in that export, the Director's Intensive Testing Report (25 Nov), the Director's Testing Report & Defect Register (27 Nov), the PO Management System Specification (24 Nov), the QMF methodology, the "Retail Store" brief, our own Client Testing Guide (23 Nov) and Fixes Report (27 Nov), checked against the code on branch `feature/b2b-rfq-company-po` (including uncommitted changes) as of today.

---

## 0. How to read this report

### Status labels

| Label | Meaning |
|---|---|
| **MISSING** | Asked for by the client; no implementation found in the code. |
| **PARTIAL** | Some of it exists; named parts are absent. |
| **NOT ACCEPTED** | Code exists, but the client/Director tested it and failed it, or could not find it. It needs to be deployed, demonstrated live and re-tested. |
| **VERIFY** | Code exists, but nothing in the chat confirms the client has seen it working. Needs a demo and sign-off. |
| **DECISION** | Cannot be finished until the client decides something. The open question is stated. |
| **DEFERRED** | Client explicitly put it on hold. |

### Limits of this analysis

1. **108 voice notes (.opus) could not be transcribed.** Speech-to-text software is blocked by this machine's application-control policy. Many detailed instructions were given by voice (RFQ/Source Now payment rules on 22 Oct, PO decisions on 25 Nov, desktop layout on 25 Nov, the 01–02 Dec notes). **Before acting on this report, someone must listen to them**, especially those dated 22 Oct, 03 Nov, 21 Nov, 24–25 Nov, 27 Nov, 30 Nov, 01 Dec and 02 Dec.
2. About 70 attachments appear only as `<Media omitted>`, so they are not in the export. These include the 23 Oct annotated screenshots, the B2B/B2C/Vendor legal ZIPs, *CHAT CONTROL 2.0.docx*, *Marketplace Seller Agreement*, *Letter of Business*, *PLE_Vendor_Product_Listing_Guide_B2B_B2C.pdf*, the invoice template, the splash `animark.zip`, the 02 Dec illustrations and *PLE_E-Store_Administrator_ID_Allocation_Notice_v8.html*. Items that depend on them are marked, and the files must be collected from the phone.
3. The mobile app wrapper (Android/iOS project) **is not in this repository**. App-only items (system splash, WebView loader, push setup) cannot be checked here.
4. Much of the latest work (Company PO, RFQ routing, delivery changes) is **uncommitted or not yet deployed**. The client tests the live site, so "it's fixed in code" does not count until it is deployed.

---

## 1. Executive conclusion

**The project is not complete, and the client has formally refused to accept it.** The Director's 27 Nov report ends with *"NOT ACCEPTED AT THIS STAGE."*

| Area | Open items | Of which MISSING | Of which DECISION |
|---|---|---|---|
| A. Director acceptance blockers (27 Nov) | 13 | 4 | 0 |
| B. App startup, loading & offline (02 Dec) | 7 | 5 | 0 |
| C. Branding, domains & cleanup | 6 | 2 | 1 |
| D. B2B registration, login & onboarding | 13 | 3 | 1 |
| E. RFQ, Source Now, enquiry & chat | 9 | 0 | 3 |
| F. Purchase Order system (24 Nov spec) | 9 | 4 | 1 |
| G. Payments, wallet, settlements & commission | 9 | 4 | 4 |
| H. Invoicing & GST | 6 | 1 | 0 |
| I. Super Admin & vendor panel | 17 | 2 | 2 |
| J. Emails & notifications | 6 | 0 | 0 |
| K. Storefront features | 11 | 3 | 0 |
| L. Logistics, Speedzeel & delivery | 5 | 2 | 1 |
| M. Security & operations | 8 | 4 | 0 |
| N. Legal documents | 4 | 1 | 0 |
| O. Mobile app & store publishing | 5 | 1 | 0 |
| P. Deferred by client | 2 | — | — |
| **Total** | **130** | **36** | **13** |

That is **130 open items**:
- **36 are not built at all** (MISSING).
- **13 are waiting on a client decision.**
- **81 are built but failed, partial, or never signed off**: 12 NOT ACCEPTED, 22 PARTIAL, 45 VERIFY, plus the 2 deferred items.

The PARTIAL items also contain missing sub-features, so the real amount of new building is larger than 36.

The five things that matter most:

1. **The Director cannot log in or test.** The admin and vendor panels were "not opening" (27 Nov). The Super Admin login failed on 24 Nov, 27 Nov and 01 Dec because of a lockout after failed attempts. Nothing else can be accepted until this works reliably on the live site.
2. **RFQ (8/8 checks) and Compare (6/6 checks) failed in the Director's test.** On 28 Nov the client still could not see Compare at all.
3. **The money model is undecided:** Razorpay or PayU, the stored-value wallet (RBI concern; the site was taken offline over it on 17 Jul), and how vendors are paid and commission is collected. Code exists for one model, but the client has not confirmed it.
4. **The 02 Dec startup brief is entirely new work:** one splash screen, skeleton loading, progressive loading, offline handling and performance.
5. **The domain is changing to `pleecom.com`** (27 Nov), and `plebusiness.com` is wanted for B2B (21 Sep). Neither is done, and the old domain is hard-coded in 14 frontend files.

---

## 2. Detailed register

Each item gives: **ID · title · status**, then the source (chat date or document), what the client asked for, what the code shows today, and what has to be done.

---

### A. Director acceptance blockers (Defect Register, 27 Nov 2026)

**A-01 · Admin & vendor panels not opening / Super Admin login failing · NOT ACCEPTED**
- Source: Defect Register §4.9; chat 24 Nov ("super admin and baki ke sab login nahii ho raha"), 27 Nov, 01 Dec (screenshot: *"Too many failed login attempts… locked for 15 minutes"*).
- Found: the login works for the developer but fails for the client. The credentials shared in chat list alternatives ("X (or Y)"). The client tries the wrong combination and hits the 15-minute lockout (`loginAttempt.service.js`). The vendor panel was also unreachable during RFQ testing.
- To do: give the client **one** credential set per role, each with its own password (no "or" alternatives). Add a Super Admin "unlock account" action. Make the lockout message say how many attempts remain and when the lock expires. Find out why the vendor panel did not open (deployment or route). Do a recorded live walkthrough of both panels.

**A-02 · RFQ workflow, checks 4.1–4.8 · NOT ACCEPTED**
- Source: Defect Register §4.4; Intensive Report F-04; chat 22 Oct, 03 Nov, 21 Nov.
- Found: routing by product owner (admin vs vendor) was added in commit `fd73320`. Price lock and attachment fixes are in the Fixes Report.
- To do: deploy, then run a live end-to-end demo covering buyer creation → Super Admin/vendor assignment → vendor notification → quotation → buyer selection → price/quantity validation → attachments → renegotiation. The client asked twice (22 Oct, 21 Nov) for the RFQ and Source Now flows **in writing**. Send the updated `docs/RFQ_AND_SOURCING_WORKFLOWS.md`, which must name the actor at every step.

**A-03 · Product comparison, checks 2.1–2.6 · NOT ACCEPTED**
- Source: Defect Register §4.2; chat 27 Nov ("where is the comparison view?"), 28 Nov ("muhje yeh option hi nahii aa raha").
- Found: `Compare.jsx` and `productCompare.service.js` exist, and a Compare button was added per the Fixes Report. The client still cannot find it on the live site or app, which points to a deployment or app-cache problem.
- To do: confirm the deployed build has the button on desktop, mobile web and the app. Test dark mode, the incompatible-product message and specification differences, then demo all six checks.

**A-04 · Reviews with photos, checks 3.2–3.4 · VERIFY**
- To do: seed one product with more than 3 reviews, at least one of them a photo review, so the Director can test "See all" and photo display.

**A-05 · Source Now: clarifications and form redesign · PARTIAL**
- Source: Defect Register §4.5; Intensive Report F-06.
- To do: (a) explain and demo 5.2/5.3 (change requests), 5.5 (vendor notification), 5.6 (only approved vendors can be targeted) and 5.7 (duplicate prevention). (b) **Redesign the Source Now request form.** The current form (name, quantity, price, description, photo) is "too limited and vague". Propose the new fields and which are mandatory to the Director **before** building.

**A-06 · Checkout & ordering, checks 7.1–7.8 · NOT ACCEPTED**
- Covers undeliverable pincode, free-shipping pincode check, bulk slabs, B2B cart repricing, cart/checkout parity, shipping estimate, bulk ordering, and the GST breakdown.
- Found: fixes exist (single pricing rule `b2bPricing.js`, pincode always checked). **But the 24 Nov screenshots show a live parity defect** (see G-04).
- To do: fix G-04, then demo every case with real pincodes and accounts.

**A-07 · Vendor bulk orders, checks 8.1–8.7 · VERIFY**
- To do: live demo of each case (own product only, other vendor rejected, stock validation, blank price, fractional quantity, stock deduction, GST).

**A-08 · Transaction Box walkthrough · VERIFY**
- Source: Intensive Report F-05 ("dummy or demonstration-level"); Defect Register §4.8.
- To do: demo with sample values through to the final invoice, covering GST, discount limits and decimal precision.

**A-09 · Product images not loading across the app · MISSING (fix)**
- Source: Defect Register A-01; screenshots 26 Sep (`res.cloudinary.com … ERR_HTTP_RESPONSE_CODE_FAILURE`) and 24 Nov (broken images in cart and checkout).
- To do: audit the stored image URLs. Check for deleted Cloudinary assets, a wrong cloud name or account change, and expired/unsigned URLs. Add a placeholder for missing images. Re-upload or repair existing products.

**A-10 · Daily Deals section not appearing · MISSING (fix)**
- Source: Defect Register A-02. `DailyDeals.jsx` exists but does not render on the storefront.
- To do: check the data and configuration that make it visible.

**A-11 · Test instructions must name the actor · MISSING (process)**
- Source: Defect Register §4.5 and §7. Every test step must say whether it is done as buyer, vendor or Super Admin. The 23 Nov guide does not always do this.

**A-12 · Developer-disclosed payment risks: remediation evidence · VERIFY**
- Source: Fixes Report §9 and Defect Register §6, which asks for an owner, approach, target date and test evidence for each.
- Code today:
  - Stock release on abandoned payment: **fixed in code**, via `abandonedPayment.service.js`, which runs every 5 minutes from `server.js`.
  - "upi"/"bank" accepted without collection: **removed from the order validator** (`order.validator.js`). The `Order` model enum still lists them.
  - Payment on a cancelled order: **handled**. The payment is refunded and returns 409 (`payment.controller.js`).
  - Wallet + card double charge, wallet + COD remaining amount, made-up refund bank reference: **not verified in this review**.
- To do: write the one-page remediation sheet the Director asked for, covering all six items, with test evidence.

**A-13 · Deploy what is fixed · MISSING (process)**
- The fixes since 27 Nov and the whole PO module are on an unmerged branch with uncommitted files (`POAuditLog.model.js`, `poAudit.service.js`, `poReservationAlert.service.js`, `migrate-company-po-index.js`, …).
- To do: commit, run the migration, deploy backend and frontend, rebuild the app, and tell the client exactly which build to test.

---

### B. App startup, loading & offline experience (client brief, 02 Dec 2026)

**B-01 · One unified PLE splash screen · MISSING**
- Today there are three loading stages: the WebView circular loader, the custom splash and the Android system splash. The client also complained on 01 Dec ("yeh ake 3 loading screen haii… ake hi rhak di jiye"). Use the new design and animation (`animark.zip`, sent 02 Dec, not in the export) with the **new white logo**.
- To do: remove the WebView spinner and the old custom splash. Configure the Android 12+ SplashScreen API (and the iOS LaunchScreen) so it hands over smoothly to the app. This is mostly in the app-wrapper project, which is not in this repo. The web-side splash/portal animation lives in `PortalSelection.jsx`.

**B-02 · Skeleton loading UI (Zepto-style) · PARTIAL**
- Skeleton components exist (`shared/components/Skeletons/*`), but the client wants them everywhere content loads, with no spinners: product images, names, product cards, category icons, and independent sections. Reference screenshots were sent 02 Dec.
- To do: replace spinners on Home, Category, Search, Product Detail, Cart, Orders, Profile and the B2B dashboard.

**B-03 · Progressive content loading · MISSING**
- The app shell must open first, and each section (banners, categories, products, recommendations) must fetch and render on its own. There must be no global "wait for everything" gate.
- To do: audit `AppBootstrap.jsx` and the Home page for blocking awaits.

**B-04 · Slow-internet & offline handling · PARTIAL**
- Today `OfflineDetector.jsx` only tracks `online`/`offline` events. There is no content caching; the only service worker is `firebase-messaging-sw.js`.
- Required:
  - The app opens on slow networks.
  - Cached content stays usable offline.
  - A small offline indicator replaces any blocking screen.
  - Skeletons do not spin forever.
  - A retry option is offered.
  - The current screen is preserved.
  - Checkout, payments, stock checks and order confirmation still verify on the server.
- To do: add a service worker with a cache strategy (e.g. Workbox), React Query persistence, and a timeout → retry UI.

**B-05 · Performance optimisation · MISSING**
- Investigate: startup time, API handling, Firebase initialisation, auth initialisation, blocking requests, asset loading and duplicate loading states.
- Note: `frontend/public` ships several large MP4s and unrelated images (see C-04), and the bundle includes Spline, GSAP, Lottie and framer-motion.
- To do: produce a before/after Lighthouse and cold-start report.

**B-06 · New illustrations: no internet (animated if possible), support, empty cart, B2B admin empty states · MISSING**
- Assets were sent 02 Dec (not in the export).

**B-07 · Expected flow sign-off · MISSING**
- Expected flow: Open app → PLE splash → app interface → skeletons → progressive content. It must never be stuck on a global loader because the network is slow. Record a video on a throttled connection for the client.

---

### C. Branding, domains & cleanup

**C-01 · Change domain to `pleecom.com` · MISSING**
- Source: chat 27 Nov ("change the domain from peoplesleagueofelectronics.com to pleecom.com"); 25 Nov ("yeh name bada haii").
- Found: `peoplesleagueofelectronics.com` appears in 14 frontend files; `pleecom` appears nowhere.
- To do: move every URL to environment config. Update DNS/SSL, the CORS allow-list, Razorpay/Shiprocket webhook and callback URLs, the Firebase authorised domains, email links, app deep links and store listings. Redirect the old domain.

**C-02 · B2B on `plebusiness.com` · DECISION**
- Source: 21 Sep screenshots captioned "plebusiness.com"; the Retail Store brief lists `support@plebusiness.com` for Enterprise.
- Found: "plebusiness" appears only in 9 frontend contact strings. There is no separate B2B domain or host routing.
- Question for client: should B2B run on its own domain (host-based routing to the Enterprise portal), or should the address only appear as contact email?

**C-03 · Logo replacement · PARTIAL**
- Source: 14 Oct ("PLE store white.pdf — yeh logo change karr di jiye"; two variants, favicon-left vs PLE-on-top, choice given by voice); 01 Dec ("logo change karke wo new one main white wala").
- To do: confirm the variant from the 14 Oct voice note. Replace the logo across the web header, footer, emails, invoices, favicon, the app icon, the splash and the store listing.

**C-04 · Remove template leftovers · MISSING**
- `frontend/public` contains other companies' material: `#temu.jpg`, `curebasket-screenshot.png`, `vrumarket-screenshot.png`, a "viral shopping animation" video, `vedhunt_tech_experts_hero…png`.
- The packages are named `appzeto-*`, and the `Client` module has agency-template pages (Blog, Career, Pricing, Services, Portfolio, DPA).
- To do: confirm with the client which pages belong to PLE, then delete the rest. This is both a professionalism issue and a potential IP issue.

**C-05 · Retail Store brief: contact details & social links · VERIFY**
- Retail: support number, support@ address and Belgaum address. Enterprise: separate number and support@plebusiness.com. Links: LinkedIn, Instagram, Facebook, X.
- To do: check the footer, the contact pages and both portal-selection cards.

**C-06 · Retail category structure · VERIFY**
- The brief lists 15 categories (PC Components … Custom Sourcing), and the refurbished side needs its own categories **"with a different category design"**.
- To do: check the live category tree and the refurbished catalogue styling.

---

### D. B2B registration, login & onboarding

**D-01 · Desktop layout for login & registration · NOT ACCEPTED**
- Source: 31 Oct ("computer kaa layout alag rhakiye and app ke liye alag"); 17 Nov ("empty form… laptop view"); 24–25 Nov (client mock-up IMG-20261125-WA0010).
- Found: the client screenshot (IMG-20261125-WA0005) shows a narrow centred card with large empty margins, which is what they rejected.
- The approved mock-up is a two-column layout (brand panel left, form right) with four steps: **Company Details → Business & Operations → Address & Verification → Review & Submit**, plus *Save & Continue Later* and *Continue to Next Step*.
- The current wizard steps are **Company Details → Authorised Signatory → Admin Information → Employees**, which differ from the mock-up.
- To do: match the mock-up for both registration and login. Developer said "fixed" on 25 Nov; this needs client confirmation.

**D-02 · Application-submitted screen · VERIFY**
- Source: 30 Nov mock-up IMG-20261201-WA0000: "Your Application Has Been Successfully Submitted", Reference ID `PLE-B2B-2026-118743` with a copy button, Status, Expected Update (1–3 business days), email note, and *View Application Details*.
- Found: `B2BApplicationStatus.jsx` and `b2bApplication.service.js` exist.
- To do: check the reference-ID format and the layout against the mock-up.

**D-03 · Application status, review & correction with applicant ↔ admin messaging · PARTIAL**
- Source: Defect Register A-07 / §4.1.
- The applicant must see which fields are accepted and which are missing or incorrect, correct them, and talk to admin in context.

**D-04 · Clear messages and emails for rejected and deactivated accounts · VERIFY**
- These must state the reason, show the application or account details, offer a support or reconsideration route, and send an explanatory email.
- Defect Register 1.3 (pending), 1.4 (rejected) and 1.5 (deactivated) are not yet tested or have failed.

**D-05 · "Session ended" notification · PARTIAL**
- When a session expires or is terminated, tell the user clearly instead of silently logging them out (Defect Register A-08). The refresh token was added (Fixes Report), but no clear expiry notice is confirmed.

**D-06 · Back button from registration to login; unified login + registration look · NOT ACCEPTED**
- Source: Defect Register A-03, A-04.

**D-07 · Replace the Company Registration Agreement / Execution document with the Director's file · MISSING**
- Source: Defect Register A-05. The correct file is in the 16 Oct attachments (Execution & Acceptance Page), which are not in the export. `AgreementTemplate` exists; the content needs replacing.

**D-08 · Company Registration Number mandatory · VERIFY**
- Now required in both `B2BRegistrationWizard.jsx` and `b2bRegistration.service.js`. Needs deploy and re-test (Defect Register A-06).

**D-09 · Address-proof upload, bank statement or cancelled-cheque upload, GST certificate upload, "No GST" registration path, draft by email · VERIFY**
- Source: chat 31 Oct. Fields exist in code, and drafts are covered by Testing Guide §15.
- To do: demo on the live site.

**D-10 · B2B buyer image-upload issue (31 Oct) · DECISION**
- The client said it is about the B2B buyer, not the seller, and explained by voice note (PTT-20261031-WA0005).
- To do: listen to the note, reproduce the issue and fix it.

**D-11 · Bank details for B2B users: during registration or in the B2B admin panel? · MISSING**
- Asked 16 Oct; answered by voice note (PTT-20261016-WA0000).

**D-12 · Document matrix: who uploads or signs what at registration · MISSING**
- Source: 16 Oct ("regitsration k samay kisko konse pdf upload krna h"). The client sent Marketplace Seller Agreement, Letter of Business (LOB), Execution & Acceptance Page, CHAT CONTROL 2.0 and the B2B/B2C/Vendor legal ZIPs.
- Found: `VendorDocument` types are only *License, Certificate, Tax Document, LOA, Other*. There is no LOB, no Marketplace Seller Agreement acceptance and no per-role signing record.
- To do: build the matrix (Vendor / B2B company / B2B employee / B2C), with acceptance capture (name, timestamp, IP, version) for each.

**D-13 · Enterprise features from the "Retail Store" brief · PARTIAL**
- Business spending analytics (company wallet → employees): present.
- Admin can add and delete users: present.
- "Proper business admin panel": present.
- **Bulk Order / Request Product button** with product details, kind of product, budget (if any) and number of items: verify.
- **"Contact Store" button** so a business can contact a store: **MISSING** (no such button found).
- **Quote / bargaining table on each item**: partly covered by RFQ and the Transaction Box.
- **Comparison table**: see A-03.
- **"UI different from the retail side"**: see K-08.

---

### E. RFQ, Source Now, product enquiry & chat

**E-01 · RFQ rules confirmed: B2B-only, routed to the product owner · VERIFY**
- Confirmed in chat 03 Nov and 01 Dec ("RFQ sirf b2b… source now b2b and b2c dono"). Implemented in `fd73320`. Needs a demo (see A-02).

**E-02 · RFQ payment rules · DECISION**
- Source: 22 Oct. After the negotiated price is approved, can the buyer pay online and/or by COD? Must online payment be immediate, or allowed after delivery?
- The answer is in voice note PTT-20261022-WA0005 and must be transcribed and implemented.

**E-03 · RFQ and Source Now payment destination · DECISION**
- Source: 22 Oct (the developer's summary: RFQ and Source Now money goes to the vendor; if PLE's own shop fulfils, it goes to admin). The client's answer is in voice notes WA0003/WA0004.
- This depends on G-03 (how vendors are paid at all).

**E-04 · Product enquiry for B2B inside chat · VERIFY**
- Source: 31 Oct ("product enquiry mat remove kariye, wo ussko chat main dal di jiye"). Enquire Now → chat exists. Confirm the B2B variant and the button placement per voice note WA0001.

**E-05 · Remove the buyer–seller chat from Retail (B2C) · DECISION**
- Source: 11 Sep ("Retail main se chat option nikal do — seller and buyer ke beech wala").
- Conflict: the 23 Nov Testing Guide §6/§16 still offers Enquire Now chat to B2C customers.
- Question for client: is B2C buyer–vendor chat removed, or kept with moderation?

**E-06 · Transaction Box missing in other chats; Source Now chat missing · NOT ACCEPTED**
- Source: 27 Oct ("chat nahi aa rahi… dusre chats main transaction box nahii aa raha").
- To do: confirm that every negotiation chat (RFQ, Source Now, enquiry, managed shop) has the Transaction Box.

**E-07 · CHAT CONTROL 2.0 compliance · VERIFY**
- The client sent a vendor-chat control document (21 Sep, 16 Oct), which is not in the export. Contact-blocking and moderation exist (`chatModeration.service.js`, 150 attack tests).
- To do: obtain the document and check every rule in it.

**E-08 · Remove obsolete and misleading pages · PARTIAL**
- Source: 22 Oct (a page left over from when RFQs went straight to vendors: "vo page remove krna h"); 30 Sep ("mismatch in features — they don't do what they say"; "empty pages"; "broken and 404 errors"); 09 Oct ("broken and 404 pages theek kar do").
- To do: crawl every route in all five portals and log each empty, placeholder, mock-data or 404 page. Several admin pages were wired to mock data earlier (Spam Monitor and Disputes were mapped onto RFQs). Fix or remove each one.

**E-09 · "Product Request" → "Source Now" everywhere · VERIFY**
- Source: 21 Oct. The Testing Guide says it is done, but the client's B2B profile screenshot showed "My Product Requests".
- To do: grep and fix the remaining labels in the web app, the mobile menu, emails and notifications.

---

### F. Purchase Order Management System (specification v1.0, 24 Nov 2026)

What is built (uncommitted on this branch):
- PO registry with the six PO types and three usage policies.
- Lifecycle, usage and PLE-review statuses kept as separate fields, including `on_hold`.
- Allocation to company, departments or users.
- Signatory registry.
- Document versions with SHA-256.
- Reservations plus a reservation-alert job.
- PLE review queue ("Company PO Reviews").
- PO audit log, `PoLineUsage`, employee PO requests with company approval.

That covers most of Phases 1–3. Pending:

**F-01 · Commit, migrate and deploy; test AC-01 to AC-14 · MISSING (process)**
- Write the 14 acceptance criteria as test cases and demo them, especially AC-08 (concurrent checkouts cannot overspend) and AC-13 (tenant isolation).

**F-02 · The six product decisions · DECISION**
- Asked on 25 Nov: single vs multi-order POs; selectable after company approval or after PLE verification; the consumption event; split checkout across POs; allowed payment terms and credit; e-sign provider.
- The client answered by voice note (PTT-20261125-WA0002). Write the answers into the spec and the configuration.

**F-03 · PO notifications (spec §15) · MISSING**
- No email or in-app template exists for: PO nearing expiry, low balance, new PO submitted, approval requested, PO selected at checkout, PLE correction requested, PLE accepted/rejected, PO exhausted/revoked, monthly utilisation.

**F-04 · PO reports & dashboard analytics · MISSING**
- No "PO Reports" screen exists. Required: active, available, reserved and consumed value; unused, partially used, exhausted and expiring POs; by department; PO-to-order conversion; average PLE verification time; rejection reasons; spend by category.

**F-05 · Procurement settings screen · VERIFY**
- Required: PO types, approval thresholds, single/multi-use rules, expiry alerts, permitted departments.

**F-06 · Departments & cost centres as real records · PARTIAL**
- The spec calls for a `departments` hierarchy. Today department appears only as fields on User, CompanyPO and POSignatory.

**F-07 · Document security · PARTIAL**
- Required: private storage with short-lived signed links (no public URLs), malware scanning, and file type/size limits. No malware scanning was found, and uploads go to Cloudinary.

**F-08 · Phase 4: PLE-generated PO template, multi-step approvals, e-sign integration · MISSING**

**F-09 · "Every B2B purchase generates/uses a PO" · VERIFY**
- Source: 01 Dec question ("b2b user kuch bhi purchase krta h to PO generate hota h?"), answered by voice (PTT-20261201-WA0006). Commit `fd73320` routes every B2B purchase through company POs. Confirm this matches the voice note for RFQ and Source Now purchases too.

---

### G. Payments, wallet, settlements & commission

**G-01 · Final payment gateway: Razorpay or PayU · DECISION**
- Source: 26 Oct ("can you integrate PayU instead of Razorpay… PayU has every feature"); 24 Nov (developer asked again; still unanswered).
- Found: Razorpay is integrated; PayU is not.
- This decision also determines G-02 (the wallet provider) and G-03 (split payouts).

**G-02 · Wallet regulatory compliance (RBI) · DECISION, critical**
- Source: 09 Jul (the client raised RBI/NBFC concerns); 17 Jul ("take the main website offline right now that wallet system is causing a huge problem"); 27 Jul ("where will the money be stored?"); 09–12 Oct (Razorpay Wallet-as-a-Service link; "Waas ka kyaa hua?"); 21–24 Oct (eligibility depends on KYC).
- Found: the B2C wallet and the B2B company/employee wallets hold balances **in our own database** (`Wallet`, `WalletTransaction`, admin credit/debit). There is no WaaS integration. The live Wallet Management dashboard (28 Sep screenshot) shows ₹20,00,26,222 "Total Balance" in test data.
- Options to present:
  - (a) Integrate the provider's WaaS once the KYC is approved.
  - (b) Turn the wallet into non-cash store credit / refunds-to-source only.
  - (c) Switch it off for launch.
- Until decided, there is a legal risk at launch.

**G-03 · Vendor payout & commission model · DECISION, critical**
- Source:
  - 01 Sep: the client wants payment to go to the vendor first.
  - 11 Sep: Razorpay Route.
  - 21–24 Oct: Route payouts need about ₹40 lakh turnover, so "we are finding a way around it, CA se baat chal rahi hai".
  - 05 Oct, two conflicting descriptions:
    - Developer: customer pays the seller directly, and the seller clicks "Pay Commission".
    - Client: admin enters the commission manually every 3 months, the seller pays it, and a ledger is kept.
  - 06 Oct: COD money is remitted by Shiprocket to PLE's account, so PLE pays the vendor.
- Found: the code follows a **platform-collects** model (`commission.service.js`, Settlements, Vendor Withdrawals). There is **no** commission-invoice / "Pay Commission" ledger flow and no Route integration.
- To do: get a written final model from the client and their CA, then build: the commission ledger, periodic commission statements, the vendor "pay commission" action and reconciliation.

**G-04 · Cart vs checkout totals & decimal display · MISSING (fix)**
- Source: 23–24 Nov ("payment gateway main numeric issue… total"), with screenshots:
  - **Cart:** subtotal ₹13,649.91 + delivery ₹50 + GST ₹2,456.98 = **₹16,156.89**.
  - **Checkout:** subtotal ₹13,649.91 + delivery **FREE** + GST ₹2,456.98 = **₹16,106.89**.
  - So delivery differs by ₹50 between cart and checkout.
  - GST is shown with **three decimals** (₹2,429.984, ₹2,456.984).
- To do:
  - Use one rounding rule: round GST per line to 2 decimals and agree on whether the payable total is rounded to the rupee (asked 24 Nov; answered by voice WA0006/WA0007).
  - Make the cart and checkout use the same delivery logic.
  - Ensure the amount sent to the gateway equals the displayed total.
  - Add a test for each case.

**G-05 · Our own payment UI vs the Razorpay hosted UI · DECISION**
- Source: 02 Jul ("humara UI is better than razorpay"). Still undecided.

**G-06 · Payment-gateway fee & billing rules · MISSING**
- Source: 22 Oct ("payment gateway fee and billing kaa sab bata diya?"; the answer was a voice note). Who bears the gateway fee, and how it shows on invoices and vendor statements.

**G-07 · Promo code explanation · VERIFY**
- Source: 30 Sep list. Promo codes exist; give the client written rules (stacking, GST after discount, vendor vs platform-funded).

**G-08 · Wallet explanation document · MISSING**
- Source: 30 Sep list. Depends on G-02.

**G-09 · Clean test data before launch · MISSING**
- Test users ("Cancel Intruder…", "sdfghj"), fake balances, seeded B2B products (furniture, clothing, jewellery) that do not fit an electronics store, and a real company registered with a mismatched PAN (08 Oct).

---

### H. Invoicing & GST

**H-01 · Three copies of every invoice (customer, vendor, PLE) · MISSING**
- Source: 18 Sep ("Issmain 3 copies of bill baniye — customer, vendor and humko").
- Found: `invoice.service.js` has no copy labelling ("Original for Recipient / Duplicate for Supplier / Triplicate") and no per-party distribution.

**H-02 · Invoice by email plus in-app preview, using the client's template · VERIFY**
- Source: 17 Sep ("bill email pe aa jaygi and app pe preview"); 06 Oct (the client will send their invoice template: "whai temp use karr do").
- To do: confirm the client's template, which is not in the export, has been applied.

**H-03 · Invoice breakdown for each order type (normal, RFQ, Source Now), for B2C and B2B · VERIFY**
- Source: 18 Sep (answered by voice notes WA0002/WA0003).

**H-04 · Credit notes & corrected invoices · PARTIAL**
- Listed in the email catalogue (09 Oct). Confirm the document generation, not just the email.

**H-05 · GST at listing (CGST/SGST/IGST) per "proper GST law" · VERIFY**
- Source: 22 Oct; 23 Oct ("explain this and needs proper gst law").
- State-based CGST+SGST/IGST is implemented (Testing Guide §9).
- To do: confirm HSN, the vendor's GST rate, place-of-supply, B2B GSTIN on the invoice, and the rules in the *Vendor Product Listing Guide* PDF (not in the export).

**H-06 · "Unit" field (g/kg) · VERIFY**
- Source: 22 Oct ("what does this unit do? does it reflect after listing?"). Make sure the unit appears on the product page, invoice and cart, or remove it.

---

### I. Super Admin & vendor panel (23 Oct annotated list and other requests)

**I-01 · Vendor IDs `PLE-VEN-XXXXX`, temporary before approval, permanent after · MISSING**
- No `PLE-VEN` generator exists anywhere.

**I-02 · Vendors manage only their own products · VERIFY**
- Source: 23 Oct ("make this clear with accordance to each vendor"); 26 Oct (developer said it is already the case).

**I-03 · In-house vendors separated onto the In-house side · VERIFY**
- The menu has "In-House Shops & Staff".

**I-04 · Rename to "Vendor Applications" · VERIFY** (present in the menu).

**I-05 · Rename to "In house (PA)" and fix the broken page · PARTIAL**
- The menu shows "In-House Managed Shops", not "In house (PA)". The client also reported that page as broken.

**I-06 · Vendor analytics must carry everything, time-stamped · PARTIAL**
- Required list: RFQs; chats; Source Now tickets with chats; transactions offered in chats; financial analyses; bulk orders; products with status, sales channel, condition and stock over time; B2B enquiries, orders and analytics; return requests; product reviews; inventory report; performance metrics; documents; legal & registration documents; analytics & reports; finance & earnings; support chats; "maintain every data date and time wise".
- Found: the Monitoring tab (`vendorMonitoring.service.js`) covers products, orders, payments, returns, chats, RFQs and Source Now.
- **Not confirmed:** stock history over time, documents/legal, finance & earnings, support chats, performance metrics, and a full time-stamped activity history.

**I-07 · Broken pages & "Manage Shop" not showing the in-house shop · NOT ACCEPTED**
- Source: 23 Oct.

**I-08 · Explanations owed to the client · MISSING (documentation)**
- From 23 Oct:
  - Are ratings given to vendors or to in-house? (asked on 4 screenshots: "in house or vendors")
  - "How does this work" (×3)
  - "What is this and for whom"
  - "Whats this"
  - "Full explanation needed"
  - **"How do we know who collected the cash when we use Shiprocket"** (COD reconciliation)
- From 22 Oct: what a particular screen does.
- To do: answer them in a "Panel Guide" with screenshots.

**I-09 · COD cash-collection model vs Shiprocket · DECISION**
- The admin menu has *Cash Collection* and *Delivery Boys* (own-fleet model), while delivery is through Shiprocket. Decide which applies and hide the other.

**I-10 · "Not regulated", "PO orders not proper", "UI too cramped" · NOT ACCEPTED**
- Source: 24 Oct screenshots. PO is reworked (section F); the cramped UI and the "not regulated" screen still need review.

**I-11 · One consistent admin design across all pages · PARTIAL**
- Source: 18 Aug ("This should be in the whole admin panel", with a reference screenshot).

**I-12 · Light/dark theme correctness · PARTIAL**
- Source: 14 Aug (white cards in dark mode); 30 Sep ("panels are in just dark theme").
- Every admin, vendor and B2B-admin page must work in both themes.

**I-13 · Responsiveness on different laptop resolutions · NOT ACCEPTED**
- Source: 08 Sep ("half the PC pe it's not even rendering"; "optimization with different screen sizes").
- To do: test at 1280×720, 1366×768, 1440×900, 1536×864 (Windows 125% scaling) and 1920×1080.

**I-14 · Staff ID scheme `PLE-DIR-XXXXX` / `PLE-EMP-XXXXX` · DECISION**
- Source: 27 Oct; the client then said "let's not create a different id" and explained by voice. On 01 Dec the client sent *PLE_E-Store_Administrator_ID_Allocation_Notice_v8.html* (not in the export).
- Found: Account Team uses `PLE-SA-` and `PLE-EMP-`; there is no `PLE-DIR-`.
- To do: read the notice and implement it exactly.

**I-15 · Account deletion with admin approval for B2B buyers and vendors · PARTIAL**
- Source: 21 Oct ("B2B buyers aurr vendor's").
- Found: `AccountDeletionRequest` handles **customer** and **vendor** only. **B2B companies and employees are not covered.**

**I-16 · Rename "Product Requests" pages to "Source Now" in admin & vendor · VERIFY** (see E-09).

**I-17 · Super Admin "Products" tab and monitoring of RFQs, Direct RFQs, Consumer RFQs, Source Now and enquiries · VERIFY**
- Source: Defect Register §4.9. Demo after access is restored.

---

### J. Emails & notifications

**J-01 · Full email catalogue (≈250 events, 09 Oct) · VERIFY**
- Covers customer account, shopping, orders, shipping, returns, invoices; vendor onboarding, listing, orders, fulfilment, returns, payments; internal/admin, finance, Speedzeel; security; Source Now and RFQ; marketing; loyalty.
- Found: templates exist, grouped by audience (customer, vendor, admin, sourcing/loyalty, OTP), and admin items are numbered up to about 165.
- To do: build a **trigger matrix** listing each event, where it fires and a test. The Director did **not receive** the B2B welcome email (Defect Register 1.7), so delivery is not proven.

**J-02 · Send from the company no-reply mailbox (cPanel) · VERIFY**
- Source: 12 Aug, 21 Sep. Not from Gmail.
- To do: after C-01, move it to the new domain and configure SPF, DKIM and DMARC so OTPs do not land in spam.

**J-03 · Branded OTP email (12 Aug sample UI) · VERIFY** (`emailTemplates.js` exists).

**J-04 · App push notifications for offers and campaigns · VERIFY**
- Source: 06 Oct ("notification wala app ke notification jo aate haii offer wale").
- Found: an admin "Push Notifications" page and FCM code exist. Confirm delivery to the **installed Android/iOS app**, not just the browser.

**J-05 · Marketing emails kept separate from transactional, with unsubscribe · PARTIAL**
- Abandoned cart, back-in-stock, price drop and referral templates exist in part. Confirm the triggers and an unsubscribe link (required for marketing).

**J-06 · Security emails: new device / new location login, failed-login threshold, lock/unlock, 2FA on/off, vendor API key and webhook events · PARTIAL**
- Some exist (new device, 2FA). The vendor API key and webhook features themselves do not exist, so those emails cannot fire. **MISSING** if the client wants a vendor API.

---

### K. Storefront features

**K-01 · AI chat customer support · MISSING**
- Source: 03 Jun ("add AI chat customers support"); 04 Jun ("what AI are you using?"). No AI or LLM integration exists.

**K-02 · Multi-language support · MISSING**
- Source: 20 Jun ("language API… purchasing"). Only a vendor "Language Settings" list (with Hindi) exists. There is no translation layer (no i18n library or translation API).

**K-03 · Festival tab admin-editable, with off-season offers as a separate section · PARTIAL**
- Source: 06 Jun ("off season offers alag rhakiye"). The festival landing and admin "Festival Offers" exist; a separate off-season offers section was not found.

**K-04 · Mobile web: "Get it on Google Play / App Store" banner, a "Get the app" button and a pop-up after opening · MISSING**
- Source: 06 Oct (reference: the HandyPanda screenshot). Where the pop-up appears (before or after portal selection) was answered by voice note.

**K-05 · Animated flip-book catalogue on the B2B landing page (side) and at the end of the main page · PARTIAL**
- Source: 31 Jul.
- Found: `CatalogueBook` exists, but only on the `Client` landing Home. It is not on the B2B side.
- To do: confirm the white and black catalogue versions are used per theme.

**K-06 · Separate B2B landing page · VERIFY**
- Source: 31 Jul ("b2b landing page ki different haii, main aapko bhej du gaa"). The client's design never appears in the export; ask for it.

**K-07 · Partner catalogue upload in CSV, XLS **and PDF** · PARTIAL**
- Source: 09 Jul ("products are too many").
- Found: vendor Bulk Products accepts `.xlsx/.xls/.csv`. **There is no PDF import.**
- To do: add PDF import with a review/mapping step, or agree with the client that PDF is out of scope.

**K-08 · B2B UI clearly different from B2C · VERIFY**
- Source: 07 Jul ("B2B and B2C sides are exactly the same"); 09 Jul (reference UI for B2B; separate web and app references given by voice); Retail Store brief.

**K-09 · Empty pages, broken pages & 404s · NOT ACCEPTED**
- Source: 30 Sep and 09 Oct. See E-08 for the crawl.

**K-10 · Loyalty points (₹100 → 5 points; 10 points = ₹1) · VERIFY**
- The 24 Nov checkout shows 682 points on ₹13,649.91, which is consistent. Confirm expiry, the reversal on cancel/return, and the related emails.

**K-11 · Splash/portal animation: "door" type, original logo, matching app theme, in both light and dark · VERIFY**
- Source: 06 Jun, 08 Jun, 13 Jun. This is superseded by B-01; make sure the web portal-selection animation also uses the new logo.

---

### L. Logistics, Speedzeel & delivery

**L-01 · Shiprocket live operation · VERIFY**
- Source: 08 Jul (third-party courier "for now"); 14 Aug (wallet recharge needed); 19 Oct ("too many attempts" login).
- To do: test live serviceability, order push, AWB, pickup, tracking webhooks, COD remittance and RTO end to end on the client's account.

**L-02 · Speedzeel: three units · DECISION**
- Source: 16 Sep (six design PDFs), 18 Sep (definitions), 19 Sep ("Meesho last-mile delivery franchise" model).
- The three units:
  - (1) **Speedzeel Logistics Platform**: an API for external businesses to create shipments, manage orders and receive tracking.
  - (2) **Fulfilment Centres**: receiving, processing, consolidating, packing, dispatch.
  - (3) **Delivery Partners**: pickup and last-mile fleet.
- Found: a Delivery module exists (own delivery boys, assignment, return pickups), and Speedzeel appears only in notification text. There is no external logistics API, no fulfilment-centre module and no Speedzeel-branded partner app.
- Question for client: is Speedzeel in scope for this contract? On 12 Sep they said "I'll tell you what we can do with it".

**L-03 · Delivery app · VERIFY**
- Source: 11 Sep. The `Delivery` web module exists. Should it be packaged as the Speedzeel Delivery Partner app using the client's designs?

**L-04 · Logistics API for external businesses (Speedzeel Platform) · MISSING** (if confirmed in scope).

**L-05 · Fulfilment-centre operations module · MISSING** (if confirmed in scope).

---

### M. Security & operations

**M-01 · Security test failures · NOT ACCEPTED**
- Source: 20 Oct ("we tried various types of tests and it didn't pass any").
- Several holes were fixed (Fixes Report §3), but the client's own tests were never re-run.
- To do: get the client's test list, run an OWASP-style assessment (auth, IDOR across companies and vendors, rate limits, file upload, injection, XSS) and deliver a report.

**M-02 · Rotate every credential that was shared in plain chat · MISSING, urgent**
- Passwords for the client's cloud hosting, Google, payment gateway, courier and company mail accounts, plus the admin portal logins, were sent over WhatsApp. They are not repeated here.
- To do: rotate all of them, enable 2FA on each provider account, move secrets to a password manager and environment variables, and stop sharing passwords in chat.

**M-03 · Production hardening of test shortcuts · VERIFY**
- A fixed OTP for testing (29 Jun) and a vendor OTP bypass that accepts repeated or sequential digits (changelog, 18 Jun).
- To do: confirm both are disabled when `NODE_ENV=production`, and confirm production actually runs with `NODE_ENV=production` (Fixes Report §10).
- The default Super Admin password is weak and widely known; force a change on first login.
- The login page's credential box is shown only in `import.meta.env.DEV` builds. Confirm the deployed build is a production build (the 06 Oct photo shows the credential box on screen).

**M-04 · KYC verification of businesses and vendors (PAN/GSTIN/CIN checks) · MISSING**
- Source: 08 Oct (a real company was registered with a PAN that did not match). Add verification through a KYC/GST API, or a mandatory manual verification checklist.

**M-05 · Uptime, monitoring & backups · MISSING**
- The site was reported down on 14 Aug, 15 Aug, 21 Sep and 19 Oct, and on 08 Sep it was "not rendering on half the PCs".
- To do: add uptime monitoring, error tracking, automatic restart, database backups with a tested restore, and a staging environment separate from the client's demo.

**M-06 · API key handover · MISSING**
- Source: 20 Oct ("And API keys??"). Hand over every third-party key and account ownership to the client, documented.

**M-07 · Upload security · PARTIAL** (see F-07): malware scanning; documents must not use public URLs.

**M-08 · PHP question answered (Node.js) · Done** (23 Oct), no action.

**M-09 · Audit log coverage · VERIFY**
- `AuditLog` and `POAuditLog` exist. Confirm that sensitive admin actions (wallet credit/debit, vendor approval, role changes) are logged and visible.

---

### N. Legal documents

**N-01 · B2C set (27 Jul) · VERIFY**
- Privacy Policy (B2B & B2C), Return/Refund & Cancellation, Shipping & Return, User Agreement, T&C (revised), Warranty. Pages exist. Confirm the text matches the client's latest versions.

**N-02 · B2B set (31 Jul) · PARTIAL**
- Business Onboarding Terms, Business Return/Refund/Cancellation, Business T&C, Business User Agreement, Execution & Acceptance Page, Shipping & Delivery, Warranty (B2B), **Procurement Services Terms** (to be "added as a page in B2B").
- `BusinessOnboardingPolicy`, `ExecutionAcceptancePolicy` and a policies hub exist. Check that each document has its own page and is linked from the B2B portal, footer and registration.

**N-03 · Vendor set (Vendor.zip, Marketplace Seller Agreement, LOB) · MISSING** (see D-12).

**N-04 · Replace all legal text with the final ZIP versions sent 21 Sep and 16 Oct · VERIFY**
- The ZIPs are not in the export. Collect them and compare them line by line.

---

### O. Mobile app & store publishing

**O-01 · Apple App Store release · MISSING**
- Source: 06 Jul ("Apple store pe bhii"). The Play Store submission was made 10 Aug; there is no iOS evidence.

**O-02 · Ship all web fixes into the app build · VERIFY**
- Fixes Report §10: the app needs the same fixes. The Director's 25 Nov test was largely on mobile.

**O-03 · Mobile vs web comparative testing · VERIFY**
- Source: Intensive Report §5. Produce a feature-by-feature matrix for both platforms.

**O-04 · App name "PLE" and the black logo on the app icon · VERIFY**
- Source: 06 Jul and 10 Aug; re-check against the new logo (C-03).

**O-05 · Store listings updated for the new domain and logo · VERIFY** (depends on C-01 and C-03).

---

### P. Deferred by the client

**P-01 · QMF (Quarterly Maintenance Fee)** — the client said on 17 Oct: "QMF kaa don't implement it now… main aapko boluga". The specification exists (Updated 0.1: log-interpolated SMC, QMF = SMC, QF derived, loss-maker adjustment, ₹1 profit floor, no upward rounding). **No code exists.** Do not build it until the client says so.

**P-02 · Razorpay Wallet-as-a-Service** — waiting on KYC eligibility (24 Nov). Tied to G-02.

---

## 3. Decisions needed from the client (send as one list)

1. Razorpay or PayU as the final gateway (G-01).
2. Wallet: WaaS, non-cash store credit, or disabled for launch (G-02).
3. Final vendor payout and commission model, in writing after the CA consult (G-03).
4. RFQ payment options: online/COD, and timing (E-02).
5. RFQ and Source Now payment destination (E-03).
6. B2C buyer–vendor chat: remove or keep (E-05).
7. The six PO policy decisions (F-02).
8. Own payment UI or hosted checkout (G-05).
9. Separate B2B domain `plebusiness.com` (C-02).
10. Staff ID scheme per the Administrator ID Allocation Notice v8 (I-14).
11. COD model: own delivery boys or Shiprocket only (I-09).
12. Speedzeel scope (L-02).
13. Logo variant (C-03).
14. Fields for the redesigned Source Now form (A-05).

## 4. Files to collect from the client or the phone

Collect the voice notes listed in §0, plus: the 23 Oct annotated screenshots; B2B Legal.zip, B2C Legal.zip, Vendor.zip; CHAT CONTROL 2.0.docx; Marketplace Seller Agreement.docx; Letter of Business.docx; Execution & Acceptance Page.pdf; PLE_Vendor_Product_Listing_Guide_B2B_B2C.pdf; the invoice template; animark.zip (splash); the 02 Dec illustrations (no-internet, support, empty cart, B2B admin); PLE_E-Store_Administrator_ID_Allocation_Notice_v8.html; the B2B landing-page design; the 09 Jul B2B UI references.

## 5. Suggested order of work

1. **Week 1: unblock acceptance.**
   - Rotate credentials (M-02).
   - Commit and deploy the branch (A-13).
   - Make admin and vendor access stable (A-01).
   - Fix images (A-09), totals and rounding (G-04) and Daily Deals (A-10).
   - Crawl and fix the 404 and empty pages (E-08).
   - Send the decision list (§3) and the file list (§4).
2. **Week 2: re-run every Director check live.** RFQ, Compare, Checkout, Bulk orders, Transaction Box, Source Now (A-02 to A-08), plus the B2B registration and login redesign (D-01 to D-07).
3. **Week 3: the startup brief** (B-01 to B-07), domain move (C-01), logo (C-03), invoices (H-01 to H-03).
4. **Then, as the client decides:** gateway, wallet and payouts (G); remaining PO features (F-03 to F-08); vendor ID and analytics (I); missing features (K-01, K-02, K-04, K-05, K-07); Speedzeel (L); iOS (O-01).
