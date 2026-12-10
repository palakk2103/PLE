# PLE Customer App — Testing Guide

This guide covers the PLE customer app feature by feature, for retail customers (Part A) and business customers (Part B). Follow the steps in order. After a step, **Expected** tells you what you should see. Words in **bold** are buttons, menu names or messages on screen.

## Before you start

| Who | Where they work |
|---|---|
| Customer / Business user | Customer app (website and mobile app) |
| Seller | Seller panel |
| Admin (PLE team) | Admin panel |

- Test the features in order. Later steps need earlier ones: for example, a return needs a delivered order.
- Use an email address you can open. Verification codes are sent there.
- **Online payments on the live site are real.** Use a low-priced product, or Cash on Delivery.
- Screens differ a little between the website and the mobile app. The steps are the same.

**Test data used in the examples**

| Item | Value |
|---|---|
| Customer | Ravi Kumar, phone 9876543210, password Ravi@123 |
| Product 1 | Power bank, ₹500, GST 12% added on top |
| Product 2 | Headphones, ₹1,000, GST 18% included, MRP ₹1,250 |

---

# Part A: Retail Customer

## 1. Choose a portal

**Who:** any visitor

1. Open the app without signing in.
   **Expected:** two cards, **Retail Store** and **Enterprise**.
2. Click **Enter Portal** without ticking the terms box.
   **Expected:** "Please agree to the Terms & Conditions and Policies to proceed."
3. Tick the box and click **Enter Portal**.
   **Expected:** **Sign in**, **Create an account** and **Skip sign in**.
4. Click **Skip sign in**.
   **Expected:** the Home page opens. You can browse, but not buy.

## 2. Create an account

**Who:** new customer. **Where:** Retail Store → **Create an account**

1. Click **Sign Up** with empty fields.
   **Expected:** a "required" message under each field.
2. Fill your details with the 5-character password Ravi1.
   **Expected:** "Password must be at least 6 characters".
3. Use Ravi@123 and click **Sign Up**.
   **Expected:** a message that a verification code was sent to your email.
4. Enter the wrong code 111111 and click **Confirm**.
   **Expected:** "Invalid OTP."
5. Enter the code from your email.
   **Expected:** "Verification successful!" and the Home page. A code is valid for 10 minutes.

## 3. Sign in and forgot password

1. Sign in with a wrong password.
   **Expected:** "Invalid email or password."
2. Sign in with Ravi@123.
   **Expected:** "Login successful!"
3. Sign out, click **Forgot password?**, enter your email and send. Enter the code and click **Verify OTP**.
   **Expected:** "OTP verified. Please set your new password."
4. Type Ravi@456 in both boxes and save.
   **Expected:** "Password reset successful. Please login." The old password no longer works.

## 4. Delivery addresses

**Where:** Profile → **My Addresses**

1. Click **Add Address** and save it empty.
   **Expected:** a "required" message under every field.
2. Add: Home, Ravi Kumar, 9876543210, 12 MG Road, Indore, Madhya Pradesh, 452001, India.
   **Expected:** "Address added successfully!" with a **Default** badge.
3. Use **+** to add a second address, then click **Set as Default** on it.
   **Expected:** "Default address updated".
4. Edit an address, then delete one.
   **Expected:** "Address updated successfully!" and "Address deleted successfully!"

## 5. Profile and settings

1. Profile → **Personal Information**: change your name and click **Save Changes**.
   **Expected:** "Profile updated successfully!" The change stays after a refresh.
2. Change your email and save.
   **Expected:** a code goes to your old email. Enter it: "Email updated successfully!"
3. Settings → **Change Password**: enter the current and a new password.
   **Expected:** "Password changed successfully!"
4. Settings → **Two-Factor Authentication** → **Enable 2FA**, enter your password, then the emailed code.
   **Expected:** "Two-factor authentication enabled successfully." The next sign-in asks for a code.
5. Turn **Dark Theme** on and off.
   **Expected:** the app colours change.
6. Open the bell icon (after placing an order) and click **Mark all read**.
   **Expected:** no unread notifications.
7. With a spare account only: Personal Information → **Request Account Deletion** → reason and password.
   **Expected:** the request goes to **Admin** → Customers → **Deletion Requests**. The account works until the admin approves.

## 6. Find products

1. **Home:** open a category, a brand and a store.
   **Expected:** each shows only its own products.
2. Search for a product name.
   **Expected:** "Found N product(s)".
3. Sort by **Price: Low to High**, then open **Filters** and set Min Price 400, Max Price 2000.
   **Expected:** only products between ₹400 and ₹2,000.
4. Search for something that does not exist.
   **Expected:** "Product not available." with **Request This Product**.
5. Open **Refurbished** in the top menu.
   **Expected:** only refurbished products, with grade and condition.

## 7. Product page

1. Open the headphones.
   **Expected:** ₹1,000, ₹1,250 crossed out and **20% OFF**.
2. Under **Check Delivery by Pincode** enter 123, then a real 6-digit pincode.
   **Expected:** first "Please enter a valid 6-digit pincode", then delivery availability, days and charge.
3. For a product with sizes or colours, click **Add to Cart** without choosing.
   **Expected:** "Please select a variant option (size, color, etc.) first!"
4. Choose the options and click **Add to Cart**.
   **Expected:** "Added to cart!"
5. Open a product with no stock.
   **Expected:** **Out of Stock**, and it cannot be added.

## 8. Compare and wishlist

1. Click **Compare** on four products, then on a fifth.
   **Expected:** "Added to compare" four times, then "You can compare up to 4 products. Remove one first."
2. Open the comparison.
   **Expected:** the four products side by side.
3. Click **Wishlist** on a product, then open **My Wishlist** and click **Add to Cart**.
   **Expected:** "Added to wishlist", then "Moved to cart!"

## 9. Offers and sale pages

**Admin first:** Marketing & Offers → **Campaigns** → create a Daily Deal, a Flash Sale and a Festival campaign with products and an end date.

1. Open **Daily Deals**, **Flash Sale** and the **Festival** page.
   **Expected:** each shows the products of its campaign.
2. On Home, look at **Daily Deals**.
   **Expected:** the timer counts down to the campaign's end date.
3. Open **Offers**, and Profile → **My Offers**.
   **Expected:** coupon codes and offers. My Offers groups them as active, expired and upcoming.
4. Open **New Arrivals**.
   **Expected:** recently added products.

A campaign only chooses which products are shown. The "% OFF" comes from the seller's MRP and selling price.

## 10. Cart

1. Add the power bank and the headphones, then open the cart.
   **Expected:** items grouped by seller, with the GST of each.
2. Increase and decrease the quantity.
   **Expected:** the totals change.
3. Click **Save for later** on an item.
   **Expected:** "Item saved to wishlist!"
4. Click **Check PIN** and enter your pincode.
   **Expected:** the delivery fee for your area.
5. Click **Proceed to Checkout**.

## 11. Checkout and payment

**Step 1: Address**

1. Enter a 5-digit phone number and click **Continue to Payment**.
   **Expected:** "Please enter a valid 10-digit phone number."
2. Pick or fill a correct address and continue.

**Step 2: Payment**

1. Type a wrong coupon code and click **Apply**.
   **Expected:** an error, and the total does not change.
2. Apply a valid coupon from **Available coupons**.
   **Expected:** the discount appears and the total drops.
3. Choose **Standard National Courier** or **Local Same-City Express**.
   **Expected:** the delivery fee updates.
4. Choose **Cash on Delivery (COD)** and click **Place Order**.
   **Expected:** **Order Confirmed!** with order number and tracking number.
5. Place a second order with **Online Payment (Razorpay)** and pay.
   **Expected:** **Order Confirmed!**
6. Place a third online order and close the payment window.
   **Expected:** "Payment checkout cancelled." The order is unpaid and shows **Pay Now** / **Retry Payment**.

### Money example

| Line | Amount |
|---|---|
| Power bank + headphones | ₹1,500 |
| GST added on the power bank | ₹60 |
| Delivery | ₹40 |
| **Customer pays** | **₹1,600** |

The screen also shows ₹152.54 GST for the headphones. It is already inside ₹1,000, so it is not added again. The delivery fee can differ by pincode and seller settings.

How ₹1,600 is split when each seller's commission is 10%:

| Goes to | Calculation | Amount |
|---|---|---|
| Power bank seller | ₹500 − ₹50 commission + ₹60 GST | ₹510 |
| Headphones seller | ₹1,000 − ₹100 commission | ₹900 |
| PLE: commission | ₹50 + ₹100 | ₹150 |
| PLE: delivery fee | | ₹40 |
| **Total** | | **₹1,600** |

**Coupon example:** a 10% coupon on the power bank alone: ₹500 − ₹50 = ₹450, GST 12% = ₹54, delivery ₹40, total ₹544.

## 12. Invoice

**Where:** Order Confirmed page, or order details → **Tax Invoice**

1. Click **View**.
   **Expected:** the invoice with items, GST and total matching the order.
2. Click **Download**.
   **Expected:** "Invoice downloaded successfully!" and a PDF file.

## 13. My orders, tracking and cancel

**Where:** **My Orders**

1. Open an order.
   **Expected:** items, address, payment and bill.
2. Click **Track Order**.
   **Expected:** the current stage and expected delivery date.
3. **Seller / Admin** move the order to Packed, Shipped, Out for Delivery, Delivered.
   **Expected:** the customer sees each new status.
4. On a new order (not yet packed or shipped), click **Cancel Order**.
   **Expected:** "Order cancelled successfully". A used coupon becomes usable again.
5. Click **Reorder**.
   **Expected:** "Items added to cart!"

## 14. Returns and refunds

**You need:** an order with status **Delivered**.

1. Open the order → **Return Item** (or **Request Return**).
2. Submit without choosing anything.
   **Expected:** a message asking you to select an item and a reason.
3. Select the item, choose a reason, write at least 10 characters, add photos (up to 5) and click **Submit Request**.
   **Expected:** the request appears in **My Returns** as **Request Submitted**.
4. **Seller / Admin** approve it and arrange pickup.
   **Expected:** Under Review → Approved → Pickup Scheduled → Picked Up → Refund Initiated → Refund Completed.

For a retail customer the money goes back to the original payment method.

## 15. Reviews and ratings

**You need:** a delivered product.

1. Open the product page before delivery.
   **Expected:** "Reviews are available after product delivery."
2. After delivery, give stars, write a review, add a photo and click **Submit Review**.
   **Expected:** "Thanks! Your review has been submitted and will appear after approval."
3. **Admin / Seller** approves it.
   **Expected:** the review shows on the product page.

## 16. Loyalty points

**Where:** Profile → **My Loyalty Points**

1. After an order is delivered, open Points History.
   **Expected:** the earned points are listed.
2. At the next checkout, tick **Use Loyalty Points** (needs the minimum points).
   **Expected:** the discount appears and the total drops.

**Example (default rules):** 5 points per ₹100, and 5 points = ₹1. A ₹1,500 purchase earns 75 points, worth ₹15. The admin can change these rules.

## 17. Product enquiry and seller chat

1. On a product page click **Enquire Now**, and type a question.
   **Expected:** a chat with the seller opens, showing the product.
2. **Seller** replies.
   **Expected:** the reply appears in Profile → **My Store Chats**. Your enquiries are also under Profile → **My Enquiries**.
3. On a store page click **Chat with Store**.
   **Expected:** a direct chat with that store.
4. **Seller** sends an offer in a **Transaction Box**. Click **Accept Amount**, then **Proceed to Official Checkout**.
   **Expected:** checkout opens with the agreed price.
5. From the chat menu try **Mute**, **Block** and **Report**.

**Example:** you ask for 5 power banks. The seller offers ₹450 each, so the Transaction Box shows ₹2,250 before GST and delivery.

## 18. Request a quotation

1. On a product page click **Request Quote**.
2. Enter quantity 10 and expected price ₹450, then click **Send request**.
   **Expected:** "Quotation request sent! You will be notified when you get a reply."
3. **Seller** replies with a price.
4. Open **My Quotation Requests** and **Accept** the offer, send your own price, or reject. A default address is needed to accept.
   **Expected:** after acceptance, an order can be viewed with **View order**.

## 19. Source Now (request a product that is not listed)

1. Open **Source Now**, or click **Request This Product** after an empty search.
2. Enter product name, category, quantity 5, budget ₹5,000 and details. Click **Submit Request**.
   **Expected:** "Product request submitted successfully!"
3. **Admin** → **Source Now** reviews it and shares it with sellers.
4. A **Seller** takes the request and sends a quotation.
   **Expected:** you see the unit price, total, delivery time and **Chat with Vendor**.
5. Click **Request Changes** and ask for a lower price.
   **Expected:** "Change request sent to vendor!" The seller sends a new quotation.
6. Click **Approve Quotation**.
   **Expected:** "Quotation approved! PLE will finalise your order."
7. **Admin** finalises the proposal. Confirm it and pay online.
   **Expected:** **Order confirmed!** with an order number.

If the seller asks for more time, use **Approve Extension** or **Reject Extension**.

## 20. Help, support and feedback

1. Profile → **Help & Support**. Fill subject, category, urgency and description, and click **Submit Ticket**.
   **Expected:** "Support ticket created successfully!"
2. **Admin** → Support Desk → **Tickets** replies.
   **Expected:** the reply appears in **My Support Tickets**. Answer it there.
3. **Admin** resolves the ticket.
   **Expected:** the chat says it is resolved and closed.
4. Profile → **Give Feedback** → rate, comment, **Submit Feedback**.
   **Expected:** "Thank you for your valuable feedback!"

## 21. Policies

1. Open each policy from the page footer or Profile: Terms & Conditions, Privacy Policy, User Agreement, Return Policy, Warranty Policy, Shipping and Delivery Policy, Execution & Acceptance Policy, Business Onboarding Policy and About Us.
   **Expected:** each opens with its own text. Retail customers see the retail Warranty and Shipping versions.

---

# Part B: Business Customer

A business account has an **admin** (the owner) and **employees**.

## 22. Register a business

1. Choose **Enterprise** and open business registration.
2. Fill the steps in order:

| Step | What to enter |
|---|---|
| Company Details | Name, business type, registration number, email, phone |
| Company Address | Address and address proof |
| Bank Details | Account, IFSC, cancelled cheque or statement |
| GST & Agreement | GST number and certificate; download the agreement, sign, seal and upload it |
| Authorised Signatory | Name, designation, ID and authority letter |
| Admin Information | Admin login, password and owner secret key |
| Employees | Optional |
| Review & Submit | Check and click **Submit Registration** |

**Expected:** "Company Registration Successful!"

To stop midway, click **Save & Continue Later** and resume with the emailed code.

## 23. Application status and approval

1. Open **Business application status**.
   **Expected:** **Pending verification**.
2. **Admin** → B2B Marketplace → **User Approvals**: ask for a correction.
   **Expected:** **Corrections needed** with the reason. Reply in the messages box.
3. **Admin** approves.
   **Expected:** **Approved**. You can now sign in to the business account.

## 24. Company profile and legal documents

1. **Company Profile**: upload a logo, then save general and bank details.
   **Expected:** "Company Bank Details saved successfully!" Company name and GST number cannot be edited.
2. **Legal Documents**: preview and download a document.
3. If the admin asks for a re-upload, replace the file and click **Submit for Verification**.
   **Expected:** the status shows **Pending Review**.

## 25. Shopping as a business

1. Open a product with a wholesale price.
   **Expected:** the wholesale price and the minimum order quantity (MOQ), where set.
2. Try to order fewer than the MOQ.
   **Expected:** "Minimum order quantity is ..." and the order is not allowed.
3. Click **Add Bulk to Cart** and check out.
4. Click **Request Quote** and submit.
   **Expected:** "Wholesale quote request (RFQ) sent successfully!"
5. On a low or out-of-stock product, click **Request Stock**.
   **Expected:** "Stock request submitted successfully!"
6. Click **Notify Me**.
   **Expected:** "You will be notified when this product is available!"

**Example:** MOQ 10 and wholesale price ₹450. Ten power banks cost ₹4,500 before GST (₹540 at 12%) and delivery.

## 26. RFQ (request for quotation)

**Where:** Business dashboard → **RFQs**

1. Click **Create RFQ**, enter title, product, quantity 100, target rate ₹420 and delivery date. Click **Submit RFQ**.
   **Expected:** "RFQ sent to the product seller!"
2. **Seller** sends a quotation, for example ₹440.
   **Expected:** it appears in the RFQ and in **Quotations**.
3. Negotiate in **RFQ Discussions**.
4. Click **Lock Price & Request PO**.
   **Expected:** "Locked price and submitted to B2B Admin!"
5. The business admin clicks **Approve & Place Order**.
   **Expected:** "Quotation confirmed. Pay to send the order to the seller."
6. Pay as in section 28.

**Example:** 100 units × ₹440 = ₹44,000 before GST (₹5,280 at 12%).

## 27. Multi-item RFQ

1. On two or more product pages click **Add to RFQ cart**.
   **Expected:** "Added to RFQ cart".
2. Open **Multi-item RFQs** → RFQ cart. Set quantities.
3. Enter title, delivery address and date, attach documents, review and submit.
   **Expected:** each product goes only to its own **Seller**.
4. Sellers send quotations. Pick a quotation per line and the quantity to award.
   **Expected:** each awarded seller gets its own purchase order.

## 28. Order confirmations and RFQ payments

1. Open **Order Confirmations** and view the purchase order.
   **Expected:** items, rate, tax and total. You can print or save it as PDF.
2. Click **Pay now** and pay on **Pay for RFQ orders**.
   **Expected:** the order shows as paid with **Payment Details**. The seller receives it only after payment.

## 29. Business wallet

**Where:** Business dashboard → **Business Wallet**

1. Click **Add Money**, enter an amount and pay.
   **Expected:** "Wallet recharged successfully!"
2. Check **Transactions** and download a **Statement**.
3. At checkout tick **Use Business Wallet Balance**.
   **Expected:** the wallet pays first and you pay the rest online.
4. With a partly used wallet, choose Cash on Delivery.
   **Expected:** a message that wallet balance cannot be combined with Cash on Delivery.

**Example:** order ₹1,600, wallet ₹1,000. The wallet pays ₹1,000 and you pay ₹600 online.

## 30. Company purchase orders (PO)

**Business admin:**

1. **PO Signatories** → **Add signatory** with approval limit and dates, then **Verify**.
2. **Company POs** → **Register PO** with number, title, value ₹50,000, dates and who can use it. Save as draft.
   **Expected:** "PO saved as draft. Upload the document, then activate it."
3. Upload the signed PO and click **Activate**.

**Employee:**

1. **PO Requests** → **Submit a new PO**, upload the signed copy and **Submit for approval**.
2. An approver clicks **Approve** or **Reject** (a reason is needed to reject).

**At checkout:** choose the PO in the payment step and place the order. You still pay with a normal payment method.

**Example:** a ₹50,000 PO used for a ₹1,600 order leaves ₹48,400 available.

## 31. Employees, login and spending limits

**Where:** **Employees** (business admin only)

1. Click **Add Employee**: name, email, password, department. Set **Per-order Limit** ₹1,000 and **Monthly Spending Limit** ₹5,000 (0 means unlimited).
2. Choose what the employee may do, then **Create Employee**.
3. Click **Allot Funds** to move money from the company wallet to the employee.
4. Sign in as the employee.
   **Expected:** only the permitted menus are shown.
5. As the employee, try a ₹1,600 order.
   **Expected:** blocked: above the per-order limit of ₹1,000.
6. As admin, click **Deactivate**.
   **Expected:** the employee can no longer use the account. **Reactivate** restores it.

## 32. Employee purchases

1. Open **Employee Purchases**.
   **Expected:** orders, returns, spending and wallet balance for each employee.
2. Click **Export CSV**.
   **Expected:** a file with the same figures.
3. Click an employee.
   **Expected:** their orders, returns, wallet history, RFQs and chats.

## 33. Employee wallet requests

1. **Employee:** Wallet → **Request funds**, amount ₹2,000 and purpose.
   **Expected:** "Request sent to your company admin."
2. **Business admin:** **Wallet Requests** → **Approve**.
   **Expected:** ₹2,000 moves from the company wallet to the employee, who gets a notification.
3. Send another request and **Reject** it with a reason.
   **Expected:** no money moves. The employee is notified.

**Example:** company wallet ₹10,000 and employee ₹0. After approving ₹2,000: company ₹8,000, employee ₹2,000.

## 34. Source Now for business

**Where:** Business dashboard → **Source Now**

1. Follow the steps of section 19 with a business account.
   **Expected:** the same stages, and the request is listed in the business dashboard.

## 35. Shop chats and support desk

1. **Shop Chats**: open a store and send a message.
   **Expected:** the **Seller** receives it and can reply.
2. **Support Desk** → **Raise New Support Ticket**: subject, category, urgency, description, then **Submit Ticket**.
   **Expected:** the ticket is listed. The **Admin** reply appears inside it.

## 36. Notifications, settings and admin profile

1. **Notifications**: after an RFQ or approval, open the list.
   **Expected:** an update for that action.
2. **Settings**: switch light and dark mode and click **Save Settings**.
   **Expected:** "Enterprise Dashboard settings saved successfully!"
3. **Admin Profile**: check and update the admin's own details.
