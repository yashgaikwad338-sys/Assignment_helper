# Staging Database Isolation Checklist & Pre-Migration Verification Gate

**Task Mandate:** AH-DEPLOY-001  
**Safety Classification:** Mandatory Pre-Migration Isolation Gate  
**Reference Document:** [RELEASE_PREPARATION_PLAN.md](file:///c:/Users/shubhra%20jadhav/Samsung/assignment/docs/release-prep/RELEASE_PREPARATION_PLAN.md)  
**Host Production Reference:** `dbydjzzfitfhzxwjjxeh` (`https://dbydjzzfitfhzxwjjxeh.supabase.co`)

---

## 1. Overview & Policy

Under the mandatory deployment safety protocol:
> **NO SQL MIGRATION OR DATABASE MUTATION MAY OCCUR UNTIL ALL FIVE PRE-MIGRATION ISOLATION CHECKS ARE VERIFIED AND RECORDED AS PASSED.**

A different Supabase URL alone is insufficient. The verification must confirm the project reference, database hostname, zero copied production data, and exclusive application environment binding.

---

## 2. Pre-Migration 5-Point Isolation Matrix

Before executing `supabase/migrations/003_security_and_tracking.sql` or writing test records, execute and record:

| Check # | Verification Requirement | Expected Staging Target | Production Baseline (Comparison) | Status / Result |
| :--- | :--- | :--- | :--- | :--- |
| **Check 1** | **Staging Project Identity** | Dedicated Staging Project Reference (e.g. `ah-staging-...`) | `dbydjzzfitfhzxwjjxeh` | **MUST BE CONCLUDED & RECORDED** |
| **Check 2** | **Staging Database Host** | `db.<staging-ref>.supabase.co` | `db.dbydjzzfitfhzxwjjxeh.supabase.co` | **MUST BE CONCLUDED & RECORDED** |
| **Check 3** | **Production Difference** | Distinct URL / Hostname | `https://dbydjzzfitfhzxwjjxeh.supabase.co` | **DIFFERENT (Match = IMMEDIATE HALT)** |
| **Check 4** | **Data Isolation** | Synthetic data only (0 production records copied/imported) | Real customer, order, payment data | **CONFIRMED 100% SYNTHETIC** |
| **Check 5** | **App Environment Binding** | Dedicated `.env.staging` loaded exclusively | Production `.env.local` | **STAGING-ONLY ENVIRONMENT BINDING** |

---

## 3. Required Environment Variables for Staging (Non-Secret Specification)

When provisioning the isolated staging environment, configure via `.env.staging` (or isolated process environment), **never** overwriting production `.env.local`:

```ini
# Staging Supabase Project Connection
NEXT_PUBLIC_SUPABASE_URL=https://<staging-ref>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<staging_anon_key>

# Service Role Key for Storage / Migration Execution (Staging Only)
SUPABASE_SERVICE_ROLE_KEY=<staging_service_role_key>

# Local Staging Decoupling
NEXT_PUBLIC_DEMO_MODE=false
```

> [!IMPORTANT]
> Never print secret keys or passwords in logs, execution reports, or git commits. Only print masked identifiers (e.g. `sb_publishable_...`) and boolean verification results.

---

## 4. Staging Lifecycle & Retention Recommendation

Upon completion of staging validation:
1. **Retention:** If on a free-tier Supabase project with zero recurring cost, retain for post-release regression and feature testing.
2. **Decommissioning:** If billing or quota applies, do not delete the project or storage bucket without explicit user approval.
3. **Rollback Verification:** Exercise the 4-Tier Zero-Destructive Rollback Strategy against staging before release sign-off.
