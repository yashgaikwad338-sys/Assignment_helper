# Owner Trial Quick Start Guide

**Target Environment:** Staging Local Web App (`http://localhost:3000`)  
**Backend:** Supabase Staging (`qeualesnvhmrgjjnbozj`)  
**Production Status:** STRICTLY UNTOUCHED & FROZEN (`dbydjzzfitfhzxwjjxeh`)

---

## 1. Staging Access & Credential Setup

For security hygiene, staging credentials are created directly in your private Supabase Staging project and are never committed to repositories or printed in logs.

### Setting Up Your Staging Admin Password:
1. Open the [Supabase Staging Auth Users Dashboard](https://supabase.com/dashboard/project/qeualesnvhmrgjjnbozj/auth/users).
2. Locate `admin@staging.internal` (or click **Add user** > **Create user** to create your own management account).
3. If creating your own account:
   - Email: Your chosen email
   - Password: Your private strong password
   - Auto Confirm User?: **Yes**
   - In SQL Editor, assign role:
     ```sql
     INSERT INTO public.profiles (id, email, full_name, role, is_active)
     VALUES ('YOUR_USER_UUID', 'your_email', 'Operations Manager', 'admin', true)
     ON CONFLICT (id) DO UPDATE SET role = 'admin', is_active = true;
     ```
4. Log into the application at: **[http://localhost:3000/login](http://localhost:3000/login)**.

> [!NOTE]
> Why Supabase "Send password recovery" showed an error:
> `.internal` is a synthetic domain used for staging privacy. Since it cannot receive external emails, clicking "Send password recovery" in Supabase fails. Set the user's password directly or create a confirmed user as described above.

---

## 2. What Is Safe to Test Right Now

The following workflows are verified, functional, and safe to trial on staging:

1. **Submit a Customer Enquiry:**
   - Go to [http://localhost:3000/enquiry](http://localhost:3000/enquiry)
   - Submit a test student request (e.g. 10 pages, Computer Networks lab).
   - *Result:* Stored in staging database as `new` enquiry.

2. **Admin Operations Dashboard:**
   - Log in at [http://localhost:3000/login](http://localhost:3000/login) as Admin.
   - Go to **Enquiries** (`/admin/enquiries`) and click **Convert to Order**.
   - Set customer rate (e.g. ₹50/page) and allocate an initial quote.

3. **Verify Payments:**
   - Navigate to **Payments** (`/admin/payments`).
   - Record and verify received advance payments (bank receipts).

4. **Writer Assignment & Delivery:**
   - Allocate the order to **Writer Alpha**.
   - Open another browser tab/window, log in as `writer_a@staging.internal`.
   - In the Writer Portal, accept the order, mark in progress, and submit for QC.
   - Switch back to Admin to approve QC and mark delivered.

5. **Finance Ledger & Margins:**
   - Visit **Finance** (`/admin/finance`).
   - View booked gross commission vs. realized cash margin.
   - Schedule and mark writer payout as paid.

---

## 3. What Is Currently in Active Development (Do Not Expect Yet)

As part of **`AH-CUSTOMER-EXPERIENCE-002`**, the following enhancements are currently being built:
- Direct WhatsApp shortcuts with prefilled order tracking links.
- Customer-facing "I've Made a Payment" claim form on `/track`.
- Direct assignment attachment uploads from the public enquiry form into private Storage.
- Admin receipt preview & verification in the Payments Ledger.

---

## 4. Staging Data Safety

- Your staging database contains synthetic test records (e.g. order `AH-1011`).
- You may freely create new test enquiries, orders, and payments.
- Real production (`dbydjzzfitfhzxwjjxeh`) is completely isolated and cannot be affected by actions taken on `http://localhost:3000`.
