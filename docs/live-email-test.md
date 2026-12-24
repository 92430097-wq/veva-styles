# Live email test (Phase 7)

A one-time test on the live site after the Gmail API went live
(<https://veva-styles.onrender.com>). About 20 minutes.

## Before you start
- Use a **second real email address that you own** for the test customer (for
  example another Gmail). Addresses at example.com, test.com, `.test` and similar
  are never emailed, on purpose.
- Keep two tabs open: the store, and **Admin → Emails**, logged in as the admin
  (best in a private window, so the customer and admin sessions stay separate).
- Gmail allows about 500 emails a day; the store stops at 400. This test sends
  about 10.

## 1. Signup → "Welcome"
1. In a private window, go to **Sign up** and create the test customer with the
   second address.
2. The test inbox gets **"Welcome to Veva Styles"** within a minute.
3. Admin → Emails shows *Welcome* → **Sent**.

## 2. Order → "We received your order" + "New order" to the store
1. As the test customer, put 1 item in the cart and place the order.
2. The test inbox gets **"We received your order #…"** with the items, total,
   address and "Cash on delivery".
3. **elyasemaan285@gmail.com** gets **"New order #…: $… from …"**.
4. Admin → Emails: both **Sent**.

## 3. Status change → "Your order #…: being prepared / on its way / delivered"
1. Admin → Orders: set the order to **processing**, then **shipped**.
2. The test inbox gets one email for each change.
3. You can leave it at *shipped*, or set it to **cancelled** to put the item
   back in stock (that sends the "cancelled by the store" email, see step 4b).

## 4. Cancel → "Your order #… has been cancelled"
a. **By the customer:** place a second order, then in **My Account** click
   **Cancel** while it is still "received". The test inbox gets the cancelled
   email ("As you asked…").
b. **By the store** (optional): Admin → Orders → set an order to **cancelled**.
   The email says it was cancelled by the store.

## 5. Password reset
1. Log out the test customer. On **Log in**, click **Forgot your password?**
   and enter the test address.
2. The test inbox gets **"Reset your Veva Styles password"**. Open the link
   (it works once, for 60 minutes) and choose a new password.
3. You are sent to Log in: the **new** password works, the old one does not.
4. Admin → Emails: *Password reset* → **Sent** (no Resend button for this one,
   on purpose).

## 6. Check each email
- [ ] The sender name is **Veva Styles** and **Reply** goes to elyasemaan285@gmail.com.
- [ ] The text is readable on your phone, and the buttons open the live site.
- [ ] Not in spam (if it is: mark "Not spam" once; your own domain later helps).
- [ ] The footer of each email shows Andaket, Akkar, Lebanon and the store email.

## How to check which emails were accepted
- **Admin → Emails** is the main view:
  - **Sent** = Gmail accepted the email (it has a Gmail message id).
  - **Failed** = Gmail refused it or could not be reached. The reason is shown;
    use **Resend** after fixing it.
  - **Not sent** = skipped on purpose (test address, log-only mode).
  - The line on top shows "Sent through Gmail in the last 24 hours: N of 400".
  - A **red box** appears if Google access was revoked, the daily limit was
    reached, or the Google settings are wrong. It says what to do.
- **Gmail → Sent** (elyasemaan285@gmail.com): every accepted email is also there.
- **Bounces**: if an address does not exist, Gmail puts a "Mail Delivery
  Subsystem / Address not found" message in the inbox of elyasemaan285@gmail.com.
  "Sent" in Admin → Emails only means Gmail accepted it, not that it arrived.

## After the test
- Admin → Orders: **cancel** any test order that is not cancelled yet (puts the
  stock back), then **Archive** the test orders.
- Admin → Users: **Archive** the test customer.
- Nothing is deleted; archived items stay in Admin → Archived.

## Server log (Render)
Render dashboard → **veva-styles-api** → **Logs**. After each deploy or restart:
- `[email] ENABLED (gmail): Google access works (gmail.send). Sender: elyasemaan285@gmail.com. Sent in the last 24 h: N of 400.` (good)
- `[db] Schema is up to date` (good)
- There must be **no** line starting with `[config] Warning` and no
  `[email] NOT WORKING`. If there is one, it names the variable to fix.
