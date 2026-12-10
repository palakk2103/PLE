# Group 2: Browsing, Sale Pages and Policies — Testing Steps (Customer App)

**Before you start:** log in as a customer. Your store should have a few approved products, including:

| Product to prepare | Why |
|---|---|
| One with MRP ₹1,250 and selling price ₹1,000 | shows "20% OFF" |
| One with size/colour options | tests option selection |
| One with 0 stock | tests "Out of Stock" |
| One refurbished product | tests the Refurbished section |

**How discounts work:** the "% OFF" on a product comes only from the seller's MRP and selling price. A campaign (Daily Deal, Flash Sale, Festival) only chooses which products appear on a sale page. It does not change any price.

---

## 1. Finding products

1. **Home:** open a category, a brand, and a store (**Visit Store**). Each shows only its own products.
2. **Search** for a product name, for example `Acme`.
   **Expected:** "Found N product(s)".
3. Sort by **Price: Low to High**, then **Price: High to Low**. The order changes correctly.
4. Click **Filters**, type Min Price `400` and Max Price `2000`.
   **Expected:** only products priced between ₹400 and ₹2,000.
5. Search for something that does not exist.
   **Expected:** "Product not available." with a **Request This Product** button.
6. Open **Refurbished** from the top menu. Only refurbished products are listed.

---

## 2. Product page

1. Open the ₹1,000 product.
   **Expected:** ₹1,000, ₹1,250 crossed out, **20% OFF**.
2. Under **Check Delivery by Pincode** type `123`.
   **Expected:** "Please enter a valid 6-digit pincode".
3. Type a real 6-digit pincode.
   **Expected:** whether delivery is available, the estimated days and the delivery charge.
4. Click **Add to Cart**. **Expected:** "Added to cart!"
5. Open the product with size/colour options and click Add to Cart without choosing.
   **Expected:** "Please select a variant option (size, color, etc.) first!"
6. Open the 0-stock product. **Expected:** the button says **Out of Stock** and cannot be clicked.
7. Log out and click Add to Cart.
   **Expected:** "Please sign in or create an account to purchase items."

---

## 3. Compare and Wishlist

1. On four different product pages click **Compare**. **Expected:** "Added to compare" each time.
2. Try a fifth. **Expected:** "You can compare up to 4 products. Remove one first."
3. Open the comparison. **Expected:** the four products side by side with price, rating, availability and more.
4. On two products click **Wishlist**. **Expected:** "Added to wishlist".
5. Open **Wishlist** and refresh the page. Both are still there.
6. Click **Add to Cart** on one. **Expected:** "Moved to cart!" and it leaves the wishlist.

---

## 4. Sale pages

### 4A. Create the campaigns (Admin panel)
1. **Marketing & Offers → Campaigns → Create Campaign.**
2. Enter a name, choose the type (**Daily Deal**, **Flash Sale** or **Festival Offer**), set a start date in the past and an end date in the future, tick the products, and save.
   **Expected:** "Campaign created successfully".
3. Create one campaign of each type.

### 4B. Check as a customer
1. **Daily Deals** page: shows the products of the Daily Deal campaign.
2. **Flash Sale** page: shows the products of the Flash Sale campaign.
3. **Festival** page (the festival name in the top menu): shows the campaign name, its products and the active promo codes from the admin panel. Click **COPY** on a code.
4. **New Arrivals:** shows products added in the last 30 days.
5. **Offers:** shows active promo codes and discounted products.
6. On every page, the price shown matches the product page.
7. **Home page → Daily Deals:** "Deal ends in" counts down to the end date of your Daily Deal campaign (it shows days when more than 24 hours are left). If no Daily Deal campaign is running, no timer is shown.

**Example:** you set the end date to exactly 3 days from now. The timer shows about 2 days 23 hours 59 minutes.

---

## 5. Policies

Open each link in the page footer: Terms & Conditions, Privacy Policy, User Agreement, Return Policy, Warranty Policy, Shipping and Delivery Policy, Execution & Acceptance Policy, Business Onboarding Policy, About Us.
**Expected:** each page opens with its own text. For a guest or a retail customer, Warranty Policy and Shipping and Delivery Policy open the retail versions on the Policies page. A business account sees the business (B2B) versions.
