# PLE eStore — How quotes, RFQs and sourcing work

Written for the Director's testing report (Feature 04 "RFQ Management" and Feature 06 "Source Now").
PLE eStore has **seven separate ways** for a buyer and a seller to agree a price. They look similar but
work differently, which is why RFQ testing was confusing. This page explains each one end to end.

| # | Flow | Who starts it | Who answers | Super Admin involved? |
|---|------|---------------|-------------|-----------------------|
| 1 | **B2B RFQ** | Company admin or employee — or the Super Admin on a company's behalf | The product's vendor/shop, or vendors chosen by the Super Admin (custom items) | Only for PLE products, custom items, or RFQs the Super Admin raised |
| 2 | **Direct RFQ** | Company employee, to one vendor | That vendor | Monitors only |
| 3 | **Consumer RFQ** | Retail customer, on a product | The product's seller (vendor or PLE) | Only if PLE owns the product |
| 4 | **Source Now** | Any buyer, for a product not listed (general, or from one store) | Only the vendors the Super Admin allocates (store-specific: only that store) | **Yes — required** (for every request) |
| 5 | **Chat offer (Transaction Box)** | Vendor, inside a chat | Buyer accepts or declines | No |
| 6 | **Enquire Now** | Buyer, from a product page | Seller, in chat | No |
| 7 | **Multi-item RFQ** | Company admin or employee, from an RFQ cart of catalogue products | Each line's own seller (vendor or PLE); a vendor the buyer authorises may quote the whole package | Quotes PLE-owned lines; monitors the rest |

---

## 1. B2B RFQ (company procurement)

**Who talks to whom.** Each RFQ has one main conversation, and who is in it follows how the RFQ is routed:

| RFQ | Conversation | Super Admin |
|---|---|---|
| For a vendor's catalogue product | Company ↔ that vendor, directly (the vendor can ask questions before quoting) | Can read it and add admin-only internal notes; does not get the messages and cannot post |
| Raised by the Super Admin for a vendor | Company ↔ vendor ↔ Super Admin | Participant: shown as "From Super Admin", gets the replies |
| For a PLE product / PLE managed shop | Company ↔ PLE | Participant (PLE is the seller) |
| Custom item (no owner) | Company ↔ Super Admin, plus a private line between the Super Admin and each invited vendor | Participant (brokers the quotes) |

Every message carries the sender's real name, role and organisation (e.g. "Ravi Kumar · Company Employee, Acme Ltd", "Volt Supplies · Vendor", "Meera Kapoor · Super Admin, PLE"). Every RFQ screen shows who raised it, which vendor/shop it is for, and who is in the conversation.

**Super Admin raising an RFQ** — Admin → *B2B Marketplace* → *Raise RFQ for Vendor*: choose the buyer company, the vendor or PLE shop, the product (from that vendor/shop) or a custom item, quantity, target price and an optional opening message. The RFQ belongs to the company (its company admin approves the quote) and goes straight to the chosen vendor/shop.

**Super Admin inbox** — Admin → *B2B Marketplace* → *RFQ Conversations*: one list with the RFQ reference, buyer company, vendor/shop, who raised it and the last message's sender. *My conversations* holds the ones the Super Admin takes part in; *Buyer ↔ vendor (monitor)* holds the direct company–vendor conversations, which are read-only.

1. **Company** — B2B Dashboard → *Sourcing / RFQs* → *New RFQ*. Choose a catalogue product or type a custom one, quantity, target price per unit, delivery date, attachment. *Save Draft* or *Submit*.
   Status: `Draft` → `Submitted`.
2. **For a catalogue product** the RFQ goes straight to the product's vendor (or to PLE for a PLE product) and skips to step 3.
   **For a custom item** — Super Admin → Admin → *B2B Enquiries* → open the RFQ → **Assign vendors** (only approved vendors are listed).
   Status: `Sent To Vendors`. **Invited vendors see nothing before this step.**
3. **Vendors** — Vendor panel → *B2B Enquiries* → open → *Create Quote* (unit price, total, delivery time, warranty, tax notes). The total cannot be less than unit price × quantity.
   Status: `Quotations Received`.
4. **Super Admin** — compares quotes, can message each vendor, then **Select vendor** → **Submit for B2B approval**.
   Status: `Vendor Selected` → `Awaiting B2B Approval`. From here the vendor can no longer change the quote.
5. **Company admin** — B2B Dashboard → open the RFQ → **Confirm quote**, **Reject**, or **Request renegotiation** (re-opens quoting: `Vendor Negotiation`). Employees can view but not approve.
6. On confirmation a **Purchase Order** is generated (`Purchase Order Generated`); the company admin pays it from *Purchase Orders*.

## 2. Direct RFQ (employee → one vendor)

- **Employee** — B2B Dashboard → *New RFQ* → pick a specific vendor → *Submit*. It goes straight to that vendor (no Super Admin step).
- **Vendor** — Vendor panel → *Direct RFQs* → reply in the thread.
- **Super Admin** — Admin → *Direct RFQs*: read-only monitoring.

## 3. Consumer RFQ (retail customer asks for a better price)

1. **Customer** — product page → *Request Quote* (quantity + expected price). Listed under Profile → *My Quotation Requests* (`/consumer-rfqs`).
2. **Seller** — if the product is a vendor's: Vendor panel → *Consumer RFQs*; if it is PLE's own: Admin → *Consumer RFQs*. Send a quotation.
3. Both sides can **counter-offer** and message until one side **accepts** (`Accepted`).
4. **Customer** — *Convert to order*: checkout at the agreed price (`Converted To Order`).

## 4. Source Now (product not on the platform)

1. **Buyer** — *Source Now* (`/product-requests/new`, or from a seller's store page for a store-specific request): product name, category, quantity, budget, optional photo (JPG/PNG/WEBP/GIF, max 10 MB — iPhone HEIC photos are not accepted).
   Status: `Submitted`.
   - Every request — general or store-specific — goes to the **Super Admin first**. **No vendor sees it yet**, not even the store the buyer chose.
   - **Store-specific request**: the chosen vendor's id is kept on the request for its whole life.
2. **Super Admin** — Admin → *Source Now* → **Allocate & Open Vendor Window**: tick the vendors to allocate it to and set how many days they have. Only those vendors are notified and can see it. A store-specific request can only be allocated to the store the buyer chose (shown locked); the API refuses any other vendor. Every allocation and reassignment is recorded in the request's **Allocation** history (who, when, which vendors). Status: `Vendor Window Open`.
3. **Vendor** (allocated vendors only) — Vendor panel → *Product Requests* → **Accept** to lock the request, then open the **SourceNow Transaction Box**. A vendor can also release it or ask for more time while nothing is confirmed; after a release, only the other allocated vendors can accept.
4. **Transaction Box** (customer ticket page, vendor *Product Requests*, Admin → request details; web and both apps):
   - The vendor sends a **quotation** (for negotiation) or a **final proposal** with full terms: item, specifications, quantity, unit price, GST %, delivery charge, warranty, delivery time and terms, payment terms (100% or partial advance), other terms, validity. **Totals are calculated by the server.**
   - Every proposal is a new **version** (v1, v2 …). Earlier versions are kept, never overwritten; each one is also posted to the ticket chat.
   - A **quotation is not a purchase**: only a final proposal can be confirmed. The buyer can **request changes** (the vendor then revises) or **withdraw** the request at any time before confirmation.
5. **Mutual confirmation** (binding):
   - The **buyer** confirms the current final version after seeing the disclosure (amount, taxes, delivery, payment terms, cancellation conditions) and choosing a delivery address.
   - The **vendor** then confirms the same version. A revised proposal voids an earlier buyer confirmation.
   - On the vendor's confirmation the terms are **locked**, both confirmation times and the obligations of both parties are recorded, and exactly **one Purchase Order** `PO-SN-<ticket>` is issued, linked to the ticket and the confirmed version (`Payment Pending`). After that, neither side can change the terms, release the request or reopen negotiation, and the admin cannot overwrite it.
6. **After confirmation** — cancellation is only a **request**: it takes effect if the other party agrees or PLE Admin approves it (cancelling the PO too). Either party can **raise a dispute**; PLE Admin resumes or cancels the transaction. The deadline job never auto-releases a confirmed transaction.
7. **Legal wording** — Admin → *Source Now* → **Terms & legal wording** (super admin). Each save is a new version; a confirmation must match the current version, and a confirmed transaction keeps the wording it was confirmed under.
8. **Payment** — the customer pays from the Transaction Box (**Pay**), web and app. The amount and schedule come only from the locked terms: one payment for 100% advance, or the **advance** first and the **balance** before dispatch. The first payment creates the purchase's single **Order** (from the locked terms, delivered to the confirmed address) and links it to the PO. After the advance the vendor can prepare the order (`Fulfilment in Progress`); the vendor can mark it fulfilled only once it is fully paid. PO payment status: Unpaid → Partially Paid → Paid.
   - **Business buyers** (company admin or employee) choose the company's budget **Purchase Order** on the first payment, as at checkout. If the company requires a PO, payment cannot start without one; the purchase total is reserved against the PO once, together with the order.
   - Payment is paused while a cancellation request or a dispute is open.
   - **Razorpay webhook** `POST /api/payments/razorpay/webhook` (events `payment.captured`, `order.paid`, `payment.failed`; secret in `RAZORPAY_WEBHOOK_SECRET`) confirms payments even if the customer closes the app before the checkout returns. It also confirms ordinary checkout orders. Each payment is applied once, whichever arrives first; repeated webhook deliveries are skipped; a wrong amount is never applied (PLE finance is alerted).
   - If a paid purchase is cancelled (mutually, by PLE, or by a dispute decision), every paid instalment is refunded once — to the original payment method, or to the PLE Wallet if the gateway refuses — and the ticket shows `Refunded`. A payment that lands after a cancellation is refunded automatically.
   - Requests that PLE Admin handled with the earlier admin final proposal still use **confirm with a delivery address and pay** (Razorpay).

States shown on the ticket: Ticket Created → Awaiting Admin Review → Vendor Assigned → Vendor Responded → Negotiation in Progress → Final Proposal Submitted → Awaiting Customer Confirmation → Awaiting Vendor Confirmation → Transaction Confirmed → PO Generated → Payment Pending → Payment Completed → Fulfilment in Progress → Completed (or Rejected / Expired / Disputed / Cancelled / Refunded).

## 5. Chat offer / Transaction Box

- In any buyer–vendor chat the **vendor** clicks *Propose Agreed Price* and picks one of their catalogue products, quantity, unit price, discount and delivery charge.
- **GST is calculated automatically** from the product's GST rate (it is no longer typed in by hand), and the discount cannot exceed the product amount.
- Total = quantity × unit price − discount + GST + delivery. The same numbers are used at checkout and on the invoice.
- **Buyer** accepts → *Proceed to Official Checkout* pays exactly that amount (coupons/loyalty points cannot be combined). Contact details in chat are blocked by the moderation layer so payment stays on-platform.

## 6. Enquire Now

- **Business buyer** — product page → *Enquire Now* opens a chat with the seller about that product. The **selected variant** (e.g. "Color: Red | Size: M") is sent and shown to the seller; choosing another variant later adds a note to the same chat.
- The seller can answer and, if a price is agreed, send a chat offer (flow 5).

## 7. Multi-item RFQ (several catalogue products in one RFQ)

1. **Company** — on a product page, *Add to RFQ cart (multi-item RFQ)* (web: dashed button under *Request RFQ*; app: the layers button next to *Request RFQ*). The cart is stored on the server, so web and app share it. In B2B Dashboard → *Multi-item RFQs* → *RFQ cart*, each line gets its own quantity, configuration, specifications and instructions; lines can be edited or removed (at most 50).
2. **Common details** — title, contact, delivery address, required date, payment preference, instructions, documents. Optionally tick vendors allowed to quote the **complete package**. *Review RFQ* shows everything grouped by the seller that will receive it, then *Submit*.
   One master reference (`MRFQ-YYYYMMDD-XXXX`) with line IDs (`…-L1`, `…-L2`…). A double tap or retry submits once.
3. **Routing** — each line goes **only to its product's seller**. A vendor sees and is notified about its own lines only, never other sellers or their prices. A package-authorised vendor sees every line, with other sellers shown as "Another seller", and still never sees competing quotations. PLE-owned lines go to PLE Admin.
4. **Quotations** — Vendor panel → *Multi-item RFQs* (PLE Admin → *Multi-item RFQs* for PLE lines). Quote any subset of your lines, **partial quantities allowed**, with unit price, GST, delivery charge, lead time, warranty, payment terms, validity. A revision creates v2 and keeps v1 as *superseded*; a quotation can be withdrawn while nothing is awarded from it.
5. **Compare & award** — the company sees a matrix (lines × quotations, lowest unit price in green) and picks a quotation and quantity per line. Different lines can go to different sellers, and one line can be split across sellers. **Only the company admin can award** (employees can view). Expired, superseded or withdrawn quotations cannot be awarded, and nothing can be awarded beyond the quantity requested or quoted.
6. **Purchase orders** — each seller awarded in one action gets **its own PO** (`PO-MR-…-A1`, `-A2`…; `sourceType: MultiRFQ`, linked to the master RFQ and to the awarded lines) and its own fulfilment order (bank transfer, like every RFQ purchase). Awards made later create further POs; existing ones are never changed.
   If the company requires a budget Purchase Order, the admin chooses it in the award step; the awarded total is reserved against it, and the award is refused without one.
7. **Close** — the company admin can close the RFQ: lines not awarded become *Not Awarded* (with no award at all, the RFQ is *Cancelled*). Every step is kept in the RFQ's history.

Statuses: RFQ `Submitted` → `Quotations Received` → `Partially Awarded` → `Awarded` (or `Closed` / `Cancelled`); line `Open` → `Quoted` → `Partially Awarded` → `Awarded` (or `Not Awarded` / `Cancelled`).

---

## 8. Internal purchases (PLE buying for itself)

Not a buyer/seller price flow: this is how PLE staff buy goods or services for PLE. Admin panel only → *Internal Purchases*.

1. **Request** — any PLE staff member (account team, admin or super admin) raises a purchase request: items (quantity, unit price, GST), supplier (a PLE vendor, or an external supplier with email, GSTIN, address), business justification, department, cost centre, required date, proposed payment/delivery terms, supporting documents. Reference `IPR-YYYYMMDD-XXXX`; a double tap submits once. Account-team staff create **employee requests**, admins create **admin requests**.
2. **Admin review** — an admin or super admin approves or rejects (rejection needs a reason). **Nobody reviews their own request**, including admins.
3. **Authorised signatory** — only staff the super admin has made **authorised signatories** (Internal Purchases → *Signatories*, with an optional approval limit) can approve the final details. The signatory confirms or corrects prices, taxes and terms and approves, which generates the official **Internal PO** `PLE-IPO-YYYYMMDD-XXXX`. The signatory cannot be the requester or the admin who reviewed it, and cannot sign a PO above their limit. The original estimate is kept next to the PO.
4. **Issue** — an admin or signatory (not the requester) issues the PO to the supplier: it is emailed when the supplier has an email; otherwise, or if the email fails, the screen says to send the printed PO manually. *Print / PDF* gives the PO document with the signatory's name and designation.
5. **Close** — once delivered and settled. A request can be cancelled (with a reason) by its requester before the PO is generated, or by an admin until it is issued.

Staff on the account team see only their own requests; admins and signatories see all. Every step is recorded with who did it and when, and the requester is notified at each stage.

Statuses: `Pending Admin Review` → `Pending Signatory` → `PO Generated` → `Issued to Supplier` → `Closed` (or `Rejected` / `Cancelled`).

---

## 9. Seller sales reporting

Every successful sale reaches the seller's figures, whatever route it came through. Vendor panel and Vendor app → *Sales Report*; PLE Admin → *Seller Sales Report*.

- **Categories**: Regular eStore orders, Single-item RFQ, Multi-item RFQ, SourceNow. Each is shown on its own and added into **Total Seller Sales**. An order belongs to exactly one category.
- **When a sale counts**: once payment is confirmed (cash on delivery: once delivered). Pending payments are shown apart, with any amount already received (e.g. a SourceNow advance). Failed payments never count. Cancelled, returned and refunded orders appear under *Refunds and cancellations*, not in sales.
- **No double counting**: the figures come from orders only; purchase orders, RFQs and SourceNow tickets are not added again, and repeated payment notifications change nothing.
- **Money kept apart**: taxable value, GST, delivery, platform fee (commission), payment gateway charges (as reported by Razorpay; not deducted from seller payouts), refunds and the seller's net settlement (awaiting delivery, on hold, cleared, settled).
- **Seller earnings for every route**: RFQ, Multi-item RFQ and SourceNow sales now get the seller's commission record when paid (or, for bank transfers, when delivered), so they flow into the seller's wallet like checkout orders.
- **Filters**: date range, category, order status; the transaction list also filters by sale state.
- **PLE Admin** sees every seller, PLE's own in-house sales separately, and **internal PLE purchases as a separate class that is never seller sales**, even when bought from a PLE vendor.

---

## 10. Acceptance tests (requirements §17)

`backend/tests/procurementAcceptanceE2E.mjs` runs the required end-to-end Tests 1–13 as one connected story through the real APIs: customer, business buyer, four vendors, PLE Admin and PLE staff, on one in-memory database. It covers single RFQ, multi-item RFQ with one vendor and with several vendors, general and vendor-specific SourceNow, regulated chat, mutual confirmation, cancellation, payment, duplicate payment notifications, employee and admin internal POs, and seller sales reporting. It finishes by checking that tickets, POs, orders and commission records reference each other, with no duplicates.

Run it from `backend/` with `node tests/procurementAcceptanceE2E.mjs`. Test 14 (responsive screens) is checked in a browser at mobile and desktop widths.

### Where the Super Admin watches everything for one vendor

Admin → *Vendors* → open a vendor:
- **Products** tab — every product the vendor listed, with links to open each one.
- **Monitoring** tab — sales, returns, customer chats (open any transcript), and **RFQs, sourcing and enquiries** with links to each conversation.
