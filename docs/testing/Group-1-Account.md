# Group 1: Account — Testing Steps (Customer App)

**Test data used in the examples**

| Field | Value |
|---|---|
| Name | Ravi Kumar |
| Email | an email inbox you can open (codes are sent here) |
| Phone | 9876543210 |
| Password | Ravi@123 |

---

## 1. Choose a portal

1. Open the app without logging in. You see two cards: **Retail Store** and **Enterprise**.
2. Click **Enter Portal** without ticking the checkbox.
   **Expected:** "Please agree to the Terms & Conditions and Policies to proceed."
3. Click the **Terms & Conditions**, **Privacy Policy** and **User Agreement** links.
   **Expected:** Each opens the right policy.
4. Tick the checkbox and click **Enter Portal**.
   **Expected:** "Welcome to Retail Store", with **Sign in**, **Create an account** and **Skip sign in**.
5. Click **Skip sign in**.
   **Expected:** The Home page opens without login.

---

## 2. Register, OTP, Login, Forgot password

### 2A. Register
1. Retail → **Create an account**. Click **Sign Up** with empty fields.
   **Expected:** A "required" message under each field.
2. Type a 5-character password such as `Ravi1`.
   **Expected:** "Password must be at least 6 characters".
3. Enter Ravi, Kumar, your email, 9876543210, `Ravi@123`. Click **Sign Up**.
   **Expected:** "Registration successful! A verification OTP has been sent to your email."
4. Later, try registering the same email again.
   **Expected:** "Email already registered."

### 2B. Verify OTP
1. Enter a wrong code such as `111111` and click **Confirm**.
   **Expected:** "Invalid OTP."
2. Wait for the countdown to end and click **Resend**.
   **Expected:** "New verification code sent to your email!" The old code no longer works.
3. Enter the newest code.
   **Expected:** "Verification successful!" and the Home page opens.

A code is valid for 10 minutes.

### 2C. Login
1. Settings → **Sign Out**, then Retail → **Sign in**.
2. Enter a wrong password. **Expected:** "Invalid email or password."
3. Enter `Ravi@123`. **Expected:** "Login successful!"
4. Register another account but do not enter its OTP, then try to log in with it.
   **Expected:** "Email not verified. A new OTP has been sent to your email."

### 2D. Forgot password
1. On the login page click **Forgot password?**, enter your email and send.
   **Expected:** "If the email exists, reset OTP has been sent."
2. Enter the code and click **Verify OTP**.
   **Expected:** "OTP verified. Please set your new password."
3. Type two different passwords. **Expected:** "Passwords do not match."
4. Type `Ravi@456` in both. **Expected:** "Password reset successful. Please login."
5. Log in with `Ravi@123` (fails), then with `Ravi@456` (works).

---

## 3. Addresses

**Where:** Profile → **My Addresses**

1. Click **Add Address** and save it empty.
   **Expected:** A "required" message under every field.
2. Add: Home, Ravi Kumar, 9876543210, 12 MG Road, Indore, Madhya Pradesh, 452001, India.
   **Expected:** "Address added successfully!" with a **Default** badge (the first address is always default).
3. Add a second one: Work, 5 Arera Colony, Bhopal, 462001 (use the **+** button).
   **Expected:** Saved without the Default badge.
4. On Work click **Set as Default**. **Expected:** "Default address updated".
5. Edit Home and change the city to Ujjain. **Expected:** "Address updated successfully!"
6. Delete Work (the default). **Expected:** "Address deleted successfully!" and Home becomes the default again.

---

## 4. Profile and Settings

### 4A. Edit profile
**Where:** Profile → **Personal Information**

1. Change the name to `Ravi K Sharma`, pick a gender and date of birth, click **Save Changes**.
   **Expected:** "Profile updated successfully!" The values are still there after refreshing.
2. Enter an email that another account uses.
   **Expected:** "A user with this email already exists."
3. Enter a new email of your own and save.
   **Expected:** A code is sent to your **old** email. Enter it and click **Verify & Save** → "Email updated successfully!" Log in with the new email from now on.

### 4B. Change password
**Where:** Settings → **Change Password**

1. Wrong current password. **Expected:** "Current password is incorrect."
2. New password same as current. **Expected:** "New password must be different from current password."
3. Correct current password and new password `Ravi@789`. **Expected:** "Password changed successfully!"

### 4C. Two-factor authentication
**Where:** Settings → **Two-Factor Authentication**

1. Click **Enable 2FA**, enter your password, **Confirm**.
   **Expected:** "Verification code sent to your email."
2. Enter the code and click **Verify & Submit**.
   **Expected:** "Two-factor authentication enabled successfully."
3. Sign out and log in again.
   **Expected:** After the password, the app asks for the emailed code. After entering it you stay logged in, even after refreshing.
4. Click **Disable 2FA**, enter your password, **Confirm**, then enter the new emailed code.
   **Expected:** "Two-factor authentication disabled successfully." The next login asks for no code.

### 4D. Dark theme
Turn **Dark Theme** on and off. **Expected:** The app colours change.

### 4E. Notifications
**Where:** the bell icon, or Profile → **Notifications**

A new account has no notifications yet, so do this after placing an order (Group 3).

1. Click one unread notification. **Expected:** The unread count drops by 1.
2. Click **Mark all read**. **Expected:** "0 unread".

### 4F. Delete account (needs admin approval)
Use a spare account for this test.

1. Profile → Personal Information → **Request Account Deletion**.
2. Choose a reason, type a wrong password, submit. **Expected:** "Incorrect password. Verification failed."
3. Type the correct password and submit.
   **Expected:** "Your account deletion request has been sent to Admin for approval." The account keeps working.
4. **Admin panel** → Customers → **Deletion Requests** → **Approve**.
5. Try to log in with that account.
   **Expected:** "Your account has been deleted or deactivated."
