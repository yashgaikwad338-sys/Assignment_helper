# Assignment Helper OS — Business Operations & User Guide

Welcome to **Assignment Helper OS**, the complete operations management software engineered specifically for handwritten assignment assistance services operating in Pune and regional university hubs.

This manual is written in plain, non-technical language for the business owner and operations staff.

---

## 1. Business Architecture & The Pune Model

Assignment Helper OS digitizes and automates the entire end-to-end lifecycle of student assignment assistance:
```mermaid
flowchart LR
    A[Student Enquiry] --> B[Quote Review]
    B --> C[Order Created]
    C --> D[50% Advance Paid]
    D --> E[Manager Verified]
    E --> F[Writer Allocated]
    F --> G[Writer Submits QC]
    G --> H[Manager Approves QC]
    H --> I[Balance Collected]
    I --> J[Order Delivered]
    J --> K[Writer Payout Paid]
```

### Core Business Rules Built into the Software:
1. **50% Advance Rule**: No order can be allocated to a writer until the student's 50% advance payment has been recorded and verified by the manager.
2. **Two-Step Payment Reconciliation**: Students submit UPI transaction IDs / UTR numbers. The system marks them as **Unverified Claims**. Only when the manager checks their bank/GPay statement and clicks **Verify & Confirm** does money count as **Realized Cash In Hand**.
3. **Deadlines & Buffer Discipline**: The writer's deadline must always be earlier than the student's delivery deadline. This guarantees buffer time for handwriting review, corrections, and delivery.
4. **Data Isolation & Privacy**: Writers never see customer phone numbers or customer billing rates. Customers never see writer costs or writer identities.
5. **Secure Tracking Tokens**: Each order receives a unique, unguessable 256-bit tracking token (`ah_trk_...`) so students can check live progress without needing an account or password.

---

## 2. Customer & Public Experience

### 2.1 Requesting a Quote (`/enquiry`)
- Students visit `http://localhost:3000/enquiry` or click **Get a Quote** on the homepage.
- They enter their Name, WhatsApp phone number, Subject, Estimated page count, and Submission deadline.
- As they type the estimated page count, the system provides an immediate live cost estimate based on standard Pune rates (₹45–₹50/page).
- Upon submission, a green confirmation screen appears, displaying an **Enquiry Reference ID** and next steps.

### 2.2 Live Order Tracking (`/track`)
- Students access `http://localhost:3000/track?token=ah_trk_...` using their unique link.
- **Privacy Masking**: The student's full name is masked (e.g. `S***t`) to protect privacy if shared.
- **Status Stepper**: Clear visual progress indicators:
  1. *Order Received*
  2. *Advance Payment Confirmed*
  3. *In Progress with Writer*
  4. *Quality Check (Manager Review)*
  5. *Ready for Delivery*
  6. *Completed & Handed Over*
- **Direct UPI Details**: Displays the verified manager UPI ID (`manager.assignments@okhdfcbank`) and a 1-click **Copy UPI ID** button.
- **Submit UTR Proof**: Students can enter their transaction UTR number directly from the tracking page when paying instalments.

---

## 3. Operations Manager & Admin Experience

### 3.1 Operations Dashboard (`/admin`)
The central command center provides real-time visibility into business health:
- **Booked Gross Commission Accrual**: Customer Invoice Total minus Writer Payout Cost.
- **Realized Cash Margin (Cash In Hand)**: Confirmed Cash Received in Bank minus Payouts Paid to Writers.
- **Operational Counters**:
  - *Active Orders*: Orders currently in flight.
  - *New Enquiries*: Quotes requested by students awaiting response.
  - *Awaiting Allocation*: Orders with verified advance ready for writer assignment.
  - *Due Today / Urgent Deadlines*: Immediate alerts for impending deadlines.
  - *Payments Pending Verification*: Student payment claims waiting for bank statement matching.

### 3.2 Handling Inbound Enquiries (`/admin/orders`)
1. Click **Customer Enquiries** tab on the Orders page.
2. Review the student's requested topic, page count, and deadline.
3. Click **💬 WhatsApp** to open a pre-filled WhatsApp conversation with the student.
4. Click **Convert to Order →**:
   - The student's name, phone, and subject are automatically transferred into the Order Creation modal.
   - Adjust page count and student rate (e.g., 22 pages @ ₹50/page = ₹1,100).
   - Set the student delivery deadline and the internal writer buffer deadline.
   - Click **Create Order**.

### 3.3 Two-Step Payment Verification (`/admin/payments`)
1. Navigate to **💰 Payments**.
2. New student payments appear under **Claimed (Unverified)** with the student's name, amount, and UTR number.
3. Check your bank or UPI mobile app (Google Pay / PhonePe / Paytm).
4. When the matching amount appears in your bank account, click **Verify & Confirm**.
5. The payment immediately moves to **Verified (Realized)**, unlocking writer allocation.

### 3.4 Allocating Writers (`/admin/orders`)
1. Once advance payment is confirmed, the order displays a highlighted **⚡ Assign Writer** button.
2. Select an active freelance writer from the dropdown (the system displays current active load, e.g. `2/5 active`).
3. Enter the agreed writer rate per page (e.g., ₹30/page).
4. The system automatically calculates:
   - *Customer Total*: ₹1,100
   - *Writer Cost*: ₹660
   - *Booked Gross Commission*: ₹440
5. Click **Confirm Allocation**.

### 3.5 Quality Check (QC) Approval & Delivery
1. When the writer completes the assignment, the status updates to **Submitted**.
2. Click **🔍 Review QC**:
   - The order enters **Quality Check** status.
   - Review handwriting neatness, margins, diagram clarity, and page count.
3. Click **✅ Approve QC**:
   - The status updates to **Ready for Delivery**.
4. Collect the remaining 50% balance payment from the student via UPI and verify it in the ledger.
5. Click **📦 Mark Delivered** (or hand over via campus meetup / digital PDF scan).
6. Click **🎉 Complete Order** to finalize the record.

---

## 4. Freelance Writer Experience

### 4.1 Writer Portal Login (`/login` → `/writer`)
- Freelance writers sign in with their assigned credentials.
- They are automatically routed directly to their personalized **Writer Portal** (`/writer`).
- They can toggle their status: **Available for Orders** or **Busy**.

### 4.2 Managing Assigned Orders
- **Assigned Queue**: Displays assigned assignments, page counts, agreed payout amounts, and writer deadlines.
- **Start Writing**: The writer clicks **Start Writing →** to notify the manager that handwriting is underway (status becomes `in_progress`).
- **Submit for QC**:
  - Once all pages are complete, the writer clicks **Submit Pages for QC ✓**.
  - They enter optional submission notes (e.g., *"All 22 pages completed with blue ink on plain sheets. Waveform diagrams included."*).
  - Click **Confirm Submission**.
  - The assignment enters **Under Manager QC**.

### 4.3 Payout History
- Writers can view approved assignments and track paid vs. pending payouts in their private ledger.

---

## 5. HOW TO USE ASSIGNMENT HELPER OS
### Step-by-Step Scenario Walkthrough: 22-Page Synthetic Assignment

Follow this exact walkthrough to execute a complete assignment journey from start to finish:

| Step | Persona | Action | Software Verification |
| :--- | :--- | :--- | :--- |
| **1** | Customer | Visits `/enquiry`, fills: *Synthetic Student*, *9999900001*, *Thermo Lab Assignment 22p*, *22 pages*. | Real-time preview shows `~ ₹990`. Form submits cleanly, displaying green checkmark & Enquiry ID. |
| **2** | Admin | Logs into `/admin`, navigates to **Orders** > **Customer Enquiries**. | Sees *Synthetic Student* enquiry at top of list. |
| **3** | Admin | Clicks **Convert to Order →**. Sets Rate to ₹50, Student Deadline to 20 Nov, Buffer Deadline to 18 Nov. | Calculated invoice shows: 22 pages × ₹50 = ₹1,100. 50% Advance = ₹550. Order `AH-1011` created. |
| **4** | Admin | Clicks **Proceed to Payment →**, records initial ₹550 claim with UTR `UPI9999900001001`. | System logs unverified claim. Status remains locked at `awaiting_advance`. |
| **5** | Admin | Navigates to **💰 Payments**, finds claim for `AH-1011`, clicks **Verify & Confirm**. | Bank cash increases by ₹550. Order status automatically transitions to `ready_to_allocate`. |
| **6** | Admin | Clicks **⚡ Assign Writer**, selects *Writer Alpha*, sets writer rate to ₹30/page. | System computes: Writer Cost = ₹660, Gross Margin = ₹440. Order status becomes `allocated`. |
| **7** | Writer | Logs into `/writer`. Views `AH-1011` (Payout: ₹660, 22 Pages). | Clicks **Start Writing →** (order becomes `in_progress`). |
| **8** | Writer | Completes writing, clicks **Submit Pages for QC ✓**, enters notes, confirms. | Order status becomes `submitted`. Writer sees `Under Manager QC`. |
| **9** | Admin | On Admin Orders table, clicks **🔍 Review QC** then **✅ Approve QC**. | Order status transitions to `ready_for_delivery`. |
| **10** | Admin | Records student's final ₹550 balance payment with UTR `UPI9999900001002`, clicks **Verify**. | Remaining balance becomes ₹0. Order is 100% paid. |
| **11** | Admin | Clicks **📦 Mark Delivered**, then **🎉 Complete Order**. | Order status becomes `completed`. |
| **12** | Customer | Opens `/track?token=ah_trk_...`. | Sees: 100% completed stepper, Remaining Balance: Fully Paid ✓, student name masked `S***t`. |

---

## 6. Operational Troubleshooting & Support

- **Why can't I assign a writer?**
  - Check whether the student's 50% advance has been verified in **💰 Payments**. The system strictly blocks allocation until advance is verified in the bank.
- **Why can't I set a writer deadline later than student delivery?**
  - The system enforces internal quality buffer times. The writer deadline must always be earlier than student delivery.
- **Can writers see customer contact details?**
  - Never. Contact details and customer billing rates are strictly restricted to admin accounts via database Row-Level Security.
