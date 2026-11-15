# Assignment Helper OS — Live Browser Verification Evidence Repository

This repository documents the visual, interaction, and database state verification across all operational domains of Assignment Helper OS.

## 9 Evidence Folders Index & Verification Matrix

All evidence files were generated via live Chrome execution connected through Aside Playwright REPL against local staging preview (`http://localhost:3000`, `NEXT_PUBLIC_DEMO_MODE=true`).

| Folder | Domain / Workflow | Test ID | Captured File | Verification Summary | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `01-dashboard/` | Manager Operations Dashboard | `TEST-DASH-001` | [`01-manager-dashboard-live.png`](./01-dashboard/01-manager-dashboard-live.png) | Live metrics: ₹4,143.00 gross commission, ₹1,250 pending advance, 48h buffer alerts | **PASSED** |
| `02-enquiries/` | Public Student Enquiry Portal | `TEST-ENQ-002` | [`02-student-enquiry-form-and-quote.png`](./02-enquiries/02-student-enquiry-form-and-quote.png) | Rahul Patil, COEP, 25 pages live quote calculator, WhatsApp validation | **PASSED** |
| `03-orders/` | Order Lifecycle & Conversion | `TEST-ORD-003` | [`03-manager-orders-lifecycle.png`](./03-orders/03-manager-orders-lifecycle.png) | Order status filters, deadline buffers, writer allocation status | **PASSED** |
| `04-payments/` | UPI Claims & Advance Gating | `TEST-PAY-004` | [`04-manager-finance-ledger.png`](./04-payments/04-manager-finance-ledger.png) | Advance requirement, payout scheduling, profit margin tracking | **PASSED** |
| `05-writers/` | Writer Portal & Work Claim | `TEST-WRIT-005` | [`05-writer-portal-allocated-and-start-work.png`](./05-writers/05-writer-portal-allocated-and-start-work.png) | Sanitized pay rate (client margins masked), "Start Writing →" transition | **PASSED** |
| `06-quality-control/` | QC Review & Revision Loop | `TEST-QC-006` | [`06-writer-qc-submission.png`](./06-quality-control/06-writer-qc-submission.png) | Submission of completed handwriting pages, QC status progression | **PASSED** |
| `07-delivery-tracking/` | Token Security Enforcement | `TEST-TRK-SEC-007A` | [`07-tracking-token-enforcement-security.png`](./07-delivery-tracking/07-tracking-token-enforcement-security.png) | Sequential code `AH-1001` blocked with "Access Denied: 256-bit token required" | **PASSED** |
| `07-delivery-tracking/` | Public Tokenized Tracking Stepper | `TEST-TRK-STEP-007B` | [`07-tracking-stepper-and-privacy.png`](./07-delivery-tracking/07-tracking-stepper-and-privacy.png) | 6-stage visual stepper, masked student `R**** P****`, masked UTR | **PASSED** |
| `08-settings/` | System Configuration | `TEST-SET-008` | [`08-manager-settings-upi-and-advance.png`](./08-settings/08-manager-settings-upi-and-advance.png) | Configurable advance % (50%), Manager UPI VPA, Payee Name | **PASSED** |
| `09-authentication/` | Role-Based Access Control | `TEST-AUTH-009` | [`09-authentication-and-demo-switcher.png`](./09-authentication/09-authentication-and-demo-switcher.png) | One-click Manager Demo & Writer Demo switchers, route guards | **PASSED** |

## Staging Environment Architecture & Isolation
- **Staging Mode:** Local Development Preview & Demo Mode (`NEXT_PUBLIC_DEMO_MODE=true`) with isolated staging fixtures.
- **Database Separation:** Zero connection or destructive actions against production database (`https://dbydjzzfitfhzxwjjxeh.supabase.co`).
- **Security Boundaries:** Enforced high-entropy 256-bit cryptographic token requirement on all public tracking access. Sequential order code enumeration is permanently blocked.
