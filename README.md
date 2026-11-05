# Assignment Helper OS

Operations management system for a Pune-based handwritten assignment assistance business. Built with Next.js, Supabase, and Tailwind CSS.

## Tech Stack

- **Framework**: Next.js 16 (App Router) + TypeScript (strict mode)
- **UI**: Tailwind CSS v4
- **Database**: Supabase PostgreSQL
- **Auth**: Supabase Auth with `@supabase/ssr`
- **Validation**: Zod

## Quick Start

### Prerequisites

- Node.js 18+ installed
- A [Supabase](https://supabase.com) project (free tier)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` with your Supabase credentials:
- `NEXT_PUBLIC_SUPABASE_URL` — from Supabase Dashboard → Settings → API
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` — from the same page

### 3. Run database migrations

In the Supabase Dashboard → SQL Editor, run these files in order:
1. `supabase/migrations/001_foundation.sql` — creates all tables
2. `supabase/migrations/002_rls_policies.sql` — enables RLS and creates policies

### 4. Create the first admin user

1. In Supabase Dashboard → Authentication → Users, create a new user with email/password
2. Copy the user's UUID
3. In SQL Editor, run:

```sql
INSERT INTO profiles (id, full_name, email, role)
VALUES ('YOUR-USER-UUID', 'Admin Name', 'admin@example.com', 'admin');
```

### 5. Start development server

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000) and log in with the admin credentials.

## Project Structure

```
src/
├── app/
│   ├── admin/
│   │   ├── layout.tsx      # Admin layout with sidebar (requires admin role)
│   │   └── page.tsx         # Dashboard with real DB counts
│   ├── login/
│   │   └── page.tsx         # Login page
│   ├── globals.css
│   ├── layout.tsx           # Root layout
│   └── page.tsx             # Redirects to /admin
├── components/
│   └── admin/
│       ├── header.tsx       # Admin header bar
│       ├── logout-button.tsx
│       └── sidebar.tsx      # Navigation sidebar
├── lib/
│   ├── auth.ts              # Auth helpers (requireAdmin, getUserProfile)
│   ├── env.ts               # Environment variable validation
│   └── supabase/
│       ├── client.ts        # Browser-side Supabase client
│       ├── middleware.ts     # Session refresh middleware
│       └── server.ts        # Server-side Supabase client
└── middleware.ts             # Next.js middleware (route protection)

supabase/
└── migrations/
    ├── 001_foundation.sql   # All 13 tables, triggers, indexes, seed data
    └── 002_rls_policies.sql # RLS policies for admin and writer roles
```

## Database Schema

13 tables: `profiles`, `writers`, `writer_rate_history`, `customers`, `enquiries`, `orders`, `order_status_history`, `order_files`, `customer_payments`, `writer_payouts`, `order_adjustments`, `settings`, `audit_log`

- All money stored in **integer paise** (never float)
- UUID primary keys with `gen_random_uuid()`
- Rate snapshots preserved on orders
- Append-only payment/payout ledgers
- Full RLS: admins see everything, writers see only their own data

## Security

- Admin routes protected by middleware + server-side role checks
- No public admin registration
- RLS enforced on all tables
- Service-role key never exposed to browser
- Private file storage (no public buckets)

## Phase Status

- [x] **Phase 1**: Foundation + Admin Dashboard
- [ ] Phase 2: Core Operations (orders, writers, customers, enquiries)
- [ ] Phase 3: Finance (payments, payouts, commission)
- [ ] Phase 4: Writer Portal
- [ ] Phase 5: Intake & Delivery
- [ ] Phase 6: Hardening & Deployment

## Commands

```bash
npm run dev      # Start development server
npm run build    # Production build
npm run start    # Start production server
npm run lint     # Run ESLint
```

## Cost

This project uses a **$0 development approach**:
- Supabase free tier
- Open-source packages only
- No paid APIs or services
