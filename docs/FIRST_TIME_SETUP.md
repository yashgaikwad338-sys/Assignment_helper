# Assignment Helper OS — First-Time Setup & Onboarding Guide

This guide provides clear, step-by-step instructions for initial setup and user onboarding for **Assignment Helper OS**. It is strictly separated into:
1. **Developer Environment Setup** (One-time developer installation)
2. **Supabase Dashboard Actions** (One-time platform administration)
3. **In-App Operations** (Daily non-technical business owner actions)

---

## Part 1: Developer Environment Setup (One-Time)

To run the application locally or deploy to hosting:

### 1.1 Prerequisites
- **Node.js**: v20 or v22 LTS
- **Package Manager**: `npm`
- **Git**

### 1.2 Environment Configuration
Create `.env.staging` (or `.env.local` for local production):
```env
NEXT_PUBLIC_SUPABASE_URL=https://<your-project-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<your-anon-publishable-key>
SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key>
NEXT_PUBLIC_DEMO_MODE=false
```
> [!IMPORTANT]
> Never commit `.env.staging` or `.env.local` to version control. The repository `.gitignore` strictly protects environment files.

### 1.3 Database Migrations
Apply the standard migration sequence in order:
1. `supabase/migrations/001_foundation.sql` (Tables, enums, updated_at triggers)
2. `supabase/migrations/002_rls_policies.sql` (Row-Level Security for profiles, orders, payments, files)
3. `supabase/migrations/003_storage.sql` (Storage buckets: `order-files`, `qc-submissions`)
4. `supabase/migrations/004_production_remediation.sql` (Financial constraints & mutation guards)
5. `supabase/migrations/005_public_enquiry_submission.sql` (Public enquiry submission RLS policy)

### 1.4 Start Application
```bash
# For development with staging environment enforced:
npm run dev:staging

# For production build:
npm run build
npm start
```
The application will be accessible at `http://localhost:3000`.

---

## Part 2: Supabase Dashboard Actions (One-Time Platform Administration)

Because Assignment Helper OS does not allow public self-registration for admin or writer roles (to prevent unauthorized access to financial data), the **first Admin account** must be provisioned via Supabase.

### 2.1 Create the Initial Admin User
1. Open your Supabase Dashboard: `https://supabase.com/dashboard/project/<project-ref>`.
2. In the left navigation, click **Authentication** > **Users**.
3. Click **Add User** > **Create User**.
4. Enter:
   - **Email**: `admin@yourdomain.com` (or your personal management email)
   - **Password**: Choose a strong password (minimum 12 characters)
   - **Auto Confirm User?**: Check **Yes** (to bypass email confirmation)
5. Click **Create User**.
6. Copy the newly generated **User ID** (UUID format, e.g. `a7f42550-8985-4288-984a-bd111323d9f3`).

### 2.2 Assign Admin Role in `public.profiles`
1. In the Supabase Dashboard, click **SQL Editor**.
2. Click **New Query** and execute:
```sql
INSERT INTO public.profiles (id, email, full_name, role, is_active)
VALUES (
  'PASTE_USER_UUID_HERE',
  'admin@yourdomain.com',
  'Operations Manager',
  'admin',
  true
)
ON CONFLICT (id) DO UPDATE SET
  role = 'admin',
  is_active = true;
```
3. Click **Run**. The output will confirm `Success. No rows returned`.

### 2.3 Verify `auth.users` Token Columns
If users were created or modified via SQL, ensure GoTrue token columns are empty strings rather than NULL:
```sql
UPDATE auth.users
SET 
  confirmation_token = COALESCE(confirmation_token, ''),
  email_change = COALESCE(email_change, ''),
  email_change_token_new = COALESCE(email_change_token_new, ''),
  recovery_token = COALESCE(recovery_token, '');
```

---

## Part 3: In-App Operations (Business Owner / Manager)

Once the initial Admin user is provisioned, **all subsequent operations are performed directly in the web application UI** without touching Supabase or writing code.

### 3.1 Logging In
1. Visit `http://localhost:3000/login` (or your deployed URL).
2. Enter the Admin email and password created in Part 2.
3. Click **Sign In**.
4. You are immediately directed to the **Operations Dashboard** (`/admin`).

### 3.2 Setting Operations Parameters
1. Navigate to **⚙️ Settings** (`/admin/settings`).
2. Verify or update:
   - **Default Advance Percentage**: 50%
   - **Order Code Prefix**: `AH`
   - **Operations UPI ID**: `manager.assignments@okhdfcbank`
   - **Manager Payee Name**: `Pooja (Operations Manager Pune)`
   - **Default Customer Rate per Page**: ₹50
3. Click **Save Settings**.

### 3.3 Adding Freelance Writers
1. Navigate to **✍️ Writers** (`/admin/writers`).
2. Click **+ Add Writer**.
3. Enter:
   - **Display Name**: e.g., `Writer Alpha (Pune)`
   - **WhatsApp Phone**: `+91 98765 43210`
   - **Default Rate per Page**: e.g., `₹30` or `₹40`
   - **Specialization Subjects**: `Engineering, Mechanics, Mathematics`
   - **Max Concurrent Orders**: `5`
4. Click **Create Writer**.
5. To link the writer for portal access:
   - Create an auth login in Supabase for `writer@domain.com` with `role: 'writer'` in `public.profiles`.
   - The writer can now sign in at `/login` and will be automatically routed to the **Writer Portal** (`/writer`).

---

## Part 4: Account Security & Access Boundaries

| Role | Access Scope | Login Destination | Permissions |
| :--- | :--- | :--- | :--- |
| **Anonymous Public** | `/`, `/enquiry`, `/track` | Public Website | Submit enquiry, view public pricing, track order by 256-bit token. No access to internal orders, writer details, or customer contact lists. |
| **Freelance Writer** | `/writer` | Writer Portal | View assigned orders, download reference materials, upload completed drafts/QC pages, view payout ledger. Strictly blocked from financial margins, customer phone numbers, and other writers' orders. |
| **Operations Admin** | `/admin/*` | Admin Operations Suite | Full operations control: Enquiry review, order conversion, writer allocation, 2-step payment verification, QC approval, delivery confirmation, writer payouts, and financial reports. |
