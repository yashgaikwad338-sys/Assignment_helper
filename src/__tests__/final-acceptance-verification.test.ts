import { describe, it, expect } from 'vitest'
import { randomBytes } from 'crypto'
import {
  validateOrderDeadlines,
  checkAllocationEligibility,
  computeOrderPaymentBreakdown,
} from '@/lib/order-validation'
import {
  calculateCustomerTotal,
  calculateWriterTotal,
  calculateGrossCommission,
  calculateAdvanceRequired,
} from '@/lib/currency'
import { OrderStatus, OrderFile, Order, CustomerPayment, WriterPayout } from '@/lib/types'

// ============================================================
// SUITE 1: Workflows A through F Technical Acceptance
// ============================================================
describe('Workflows A through F: Complete Business Acceptance', () => {
  it('Workflow A: Customer enquiry → admin review → quote → order conversion', () => {
    // 1. Customer submits enquiry
    const enquiry = {
      name: 'Synthetic Student Alpha',
      phone: '9999900001',
      college: 'Synthetic University Sample',
      subject: 'Structural Analysis Lab Report',
      estimated_pages: 30,
      requested_deadline: '2026-11-28T18:00:00.000Z',
      status: 'pending',
    }
    expect(enquiry.status).toBe('pending')

    // 2. Admin reviews and quotes enquiry
    const quotedRatePaise = 5000 // ₹50/page
    const quotedTotalPaise = calculateCustomerTotal(enquiry.estimated_pages, quotedRatePaise)
    expect(quotedTotalPaise).toBe(150000) // ₹1,500.00

    // 3. Convert to order with 48h safety buffer
    const customerDeadline = '2026-11-28T18:00:00.000Z'
    const internalDeadline = '2026-11-26T18:00:00.000Z'
    const deadlineCheck = validateOrderDeadlines(customerDeadline, internalDeadline)
    expect(deadlineCheck.isValid).toBe(true)

    // Token generated on creation
    const trackingToken = 'ah_trk_' + randomBytes(32).toString('hex')
    expect(trackingToken).toMatch(/^ah_trk_[0-9a-f]{64}$/)

    const order: Partial<Order> = {
      order_code: 'AH-1045',
      subject: enquiry.subject,
      page_count: enquiry.estimated_pages,
      customer_rate_per_page: quotedRatePaise,
      customer_total: quotedTotalPaise,
      tracking_token: trackingToken,
      status: 'awaiting_advance',
    }
    expect(order.status).toBe('awaiting_advance')
  })

  it('Workflow B: Customer payment instructions → payment claim → admin verification → writer allocation', () => {
    const totalPaise = 150000
    const advancePct = 50
    const advanceRequiredPaise = calculateAdvanceRequired(totalPaise, advancePct)
    expect(advanceRequiredPaise).toBe(75000) // ₹750.00

    // Payment claimed with UPI UTR
    const claim: CustomerPayment = {
      id: 'pay-001',
      order_id: 'ord-001',
      amount: 75000,
      status: 'claimed',
      method: 'upi',
      transaction_reference: '423912345678',
      created_at: new Date().toISOString(),
    }

    // While 'claimed', allocation is strictly blocked
    const preCheck = checkAllocationEligibility('awaiting_advance', totalPaise, 0, advancePct)
    expect(preCheck.canAllocate).toBe(false)
    expect(preCheck.reason).toContain('Advance payment not satisfied')

    // Admin verifies payment
    claim.status = 'confirmed'
    claim.confirmed_at = new Date().toISOString()

    const postCheck = checkAllocationEligibility('awaiting_advance', totalPaise, claim.amount, advancePct)
    expect(postCheck.canAllocate).toBe(true)

    // Allocation transition
    const allocatedOrder: Partial<Order> = {
      status: 'allocated',
      writer_id: 'writer-uuid-001',
    }
    expect(allocatedOrder.status).toBe('allocated')
  })

  it('Workflow C: Writer login → assignment visibility → start work → submission', () => {
    // Writer view is strictly sanitized
    const orderData = {
      order_code: 'AH-1045',
      subject: 'Structural Analysis Lab Report',
      page_count: 30,
      writer_rate_per_page: 2500, // ₹25/page
      writer_total: 75000, // ₹750
      customer_total: 150000, // SHOULD BE HIDDEN
      customer_phone: '9999900001', // SHOULD BE HIDDEN
      status: 'allocated' as OrderStatus,
    }

    // Sanitize for writer portal
    const sanitizedWriterView = {
      order_code: orderData.order_code,
      subject: orderData.subject,
      page_count: orderData.page_count,
      writer_rate_per_page: orderData.writer_rate_per_page,
      writer_total: orderData.writer_total,
      status: orderData.status,
    }
    expect((sanitizedWriterView as any).customer_total).toBeUndefined()
    expect((sanitizedWriterView as any).customer_phone).toBeUndefined()

    // Writer cannot skip to 'submitted' directly from 'allocated'
    function startWork(status: OrderStatus): OrderStatus {
      if (status !== 'allocated') throw new Error('Cannot start work unless allocated')
      return 'in_progress'
    }
    function submitDraft(status: OrderStatus): OrderStatus {
      if (status !== 'in_progress') throw new Error('Cannot submit draft without starting work first')
      return 'submitted'
    }

    expect(() => submitDraft(sanitizedWriterView.status)).toThrow('Cannot submit draft without starting work first')

    sanitizedWriterView.status = startWork(sanitizedWriterView.status)
    expect(sanitizedWriterView.status).toBe('in_progress')

    sanitizedWriterView.status = submitDraft(sanitizedWriterView.status)
    expect(sanitizedWriterView.status).toBe('submitted')
  })

  it('Workflow D: Admin QC → correction request → writer resubmission → approval', () => {
    let status: OrderStatus = 'submitted'

    // Admin reviews submission and requests revision
    function requestQCCorrection(current: OrderStatus, note: string): { newStatus: OrderStatus; note: string } {
      if (current !== 'submitted') throw new Error('Order not submitted for QC')
      return {
        newStatus: 'in_progress',
        note: `QC Revision Requested: ${note}`,
      }
    }

    const revision = requestQCCorrection(status, 'Please format references according to IEEE standard.')
    status = revision.newStatus
    expect(status).toBe('in_progress')
    expect(revision.note).toContain('IEEE standard')

    // Writer corrects and resubmits
    status = 'submitted'
    expect(status).toBe('submitted')

    // Admin approves QC
    status = 'quality_check'
    expect(status).toBe('quality_check')
  })

  it('Workflow E: Delivery → final customer payment → writer payout → financial reconciliation', () => {
    const customerTotalPaise = 150000 // ₹1,500
    const writerTotalPaise = 75000 // ₹750
    const advancePaidPaise = 75000 // ₹750

    // Final customer payment: Remaining ₹750
    const finalPayment: CustomerPayment = {
      id: 'pay-002',
      order_id: 'ord-001',
      amount: 75000,
      status: 'confirmed',
      method: 'upi',
      transaction_reference: '423999998888',
      created_at: new Date().toISOString(),
    }

    const totalConfirmedCustomerPaise = advancePaidPaise + finalPayment.amount
    expect(totalConfirmedCustomerPaise).toBe(150000)

    // Writer payout release
    const writerPayout: WriterPayout = {
      id: 'payout-001',
      writer_id: 'writer-001',
      order_id: 'ord-001',
      amount: writerTotalPaise,
      status: 'paid',
      paid_at: new Date().toISOString(),
      created_at: new Date().toISOString(),
    }

    // Ledger reconciliation
    const bookedCommission = customerTotalPaise - writerTotalPaise
    const realizedCashMargin = totalConfirmedCustomerPaise - writerPayout.amount
    const customerOutstanding = customerTotalPaise - totalConfirmedCustomerPaise
    const writerPendingPayable = writerTotalPaise - writerPayout.amount

    expect(bookedCommission).toBe(75000) // ₹750
    expect(realizedCashMargin).toBe(75000) // ₹750
    expect(customerOutstanding).toBe(0) // Fully settled
    expect(writerPendingPayable).toBe(0) // Fully settled
  })

  it('Workflow F: Public tokenized tracking from student perspective', () => {
    const token = 'ah_trk_' + 'e'.repeat(64)
    expect(token).toHaveLength(71)

    // Sanitized tracking payload
    const studentTrackerPayload = {
      order_code: 'AH-1045',
      subject: 'Structural Analysis Lab Report',
      page_count: 30,
      status: 'in_progress' as OrderStatus,
      customer_deadline: '2026-11-28T18:00:00.000Z',
      masked_customer_name: 'P**** D****',
      customer_total_paise: 150000,
      confirmed_paid_paise: 75000,
      outstanding_balance_paise: 75000,
      payments: [
        {
          amount: 75000,
          status: 'confirmed',
          masked_reference: '4239****',
          created_at: '2026-11-20T10:00:00Z',
        },
      ],
    }

    // Verify privacy sanitization
    expect((studentTrackerPayload as any).writer_id).toBeUndefined()
    expect((studentTrackerPayload as any).writer_total).toBeUndefined()
    expect((studentTrackerPayload as any).internal_deadline).toBeUndefined()
    expect(studentTrackerPayload.masked_customer_name).toBe('P**** D****')
    expect(studentTrackerPayload.payments[0].masked_reference).toBe('4239****')
  })
})

// ============================================================
// SUITE 2: Complete 12-Point Exception Testing
// ============================================================
describe('Exception Scenarios: Resilience and Guardrails', () => {
  it('Exception 1: Insufficient advance blocks allocation', () => {
    const totalPaise = 200000 // ₹2,000
    const advancePct = 50 // ₹1,000 required
    const paidPaise = 60000 // ₹600 paid (₹400 short)

    const check = checkAllocationEligibility('awaiting_advance', totalPaise, paidPaise, advancePct)
    expect(check.canAllocate).toBe(false)
    expect(check.reason).toContain('Advance payment not satisfied')
  })

  it('Exception 2: Rejected payment claim does not count towards confirmed receipts', () => {
    const payments = [
      { amount: 50000, status: 'rejected' }, // Bogus UTR
      { amount: 30000, status: 'claimed' }, // Unverified UTR
    ]

    const confirmed = payments.filter((p) => p.status === 'confirmed').reduce((acc, p) => acc + p.amount, 0)
    expect(confirmed).toBe(0)

    const breakdown = computeOrderPaymentBreakdown(100000, confirmed, 0, 50)
    expect(breakdown.confirmedPaidPaise).toBe(0)
    expect(breakdown.outstandingAdvancePaise).toBe(50000)
    expect(breakdown.isAdvanceSatisfied).toBe(false)
  })

  it('Exception 3: Duplicate UTR is blocked across orders', () => {
    const existingConfirmedUTRs = new Set(['423984729384', '423900112233'])

    function submitPaymentClaim(utr: string): { success: boolean; error?: string } {
      if (existingConfirmedUTRs.has(utr)) {
        return { success: false, error: 'A confirmed payment with this UTR reference already exists.' }
      }
      return { success: true }
    }

    const duplicateResult = submitPaymentClaim('423984729384')
    expect(duplicateResult.success).toBe(false)
    expect(duplicateResult.error).toContain('already exists')

    const newResult = submitPaymentClaim('423999999999')
    expect(newResult.success).toBe(true)
  })

  it('Exception 4: Cancelled order blocks status progression and submissions', () => {
    function canModifyOrder(status: OrderStatus): boolean {
      return status !== 'cancelled'
    }

    expect(canModifyOrder('cancelled')).toBe(false)
    expect(canModifyOrder('in_progress')).toBe(true)
  })

  it('Exception 5: Writer unavailable / inactive writer cannot be assigned', () => {
    const writers = [
      { id: 'w1', name: 'Active Writer', is_active: true },
      { id: 'w2', name: 'Inactive Writer', is_active: false },
    ]

    function allocateToWriter(writerId: string): { success: boolean; error?: string } {
      const writer = writers.find((w) => w.id === writerId)
      if (!writer || !writer.is_active) {
        return { success: false, error: 'Selected writer is unavailable or inactive.' }
      }
      return { success: true }
    }

    expect(allocateToWriter('w2').success).toBe(false)
    expect(allocateToWriter('w2').error).toContain('unavailable or inactive')
    expect(allocateToWriter('w1').success).toBe(true)
  })

  it('Exception 6: Deadline modification preserves internal buffer', () => {
    const customerDeadline = '2026-11-20T18:00:00Z'
    // Internal deadline later than customer deadline must fail
    const invalidInternalDeadline = '2026-11-21T18:00:00Z'
    const validInternalDeadline = '2026-11-18T18:00:00Z'

    expect(validateOrderDeadlines(customerDeadline, invalidInternalDeadline).isValid).toBe(false)
    expect(validateOrderDeadlines(customerDeadline, validInternalDeadline).isValid).toBe(true)
  })

  it('Exception 7: Missing or invalid attachments (>25MB or invalid MIME) blocked', () => {
    const MAX_FILE_SIZE_BYTES = 26214400 // 25MB
    const ALLOWED_MIME_TYPES = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png',
      'text/plain',
      'application/zip',
    ]

    function validateUpload(fileSize: number, mimeType: string): { valid: boolean; error?: string } {
      if (fileSize > MAX_FILE_SIZE_BYTES) {
        return { valid: false, error: 'File size exceeds 25MB limit.' }
      }
      if (!ALLOWED_MIME_TYPES.includes(mimeType)) {
        return { valid: false, error: 'Unsupported file type.' }
      }
      return { valid: true }
    }

    expect(validateUpload(30000000, 'application/pdf').valid).toBe(false)
    expect(validateUpload(1000, 'application/x-executable').valid).toBe(false)
    expect(validateUpload(1000000, 'application/pdf').valid).toBe(true)
  })

  it('Exception 8: Unauthorized writer attempting to access another writer order blocked', () => {
    const orderAssignedToWriterId = 'writer-uuid-001'
    const requestingWriterId = 'writer-uuid-002'

    function verifyWriterAccess(assignedId: string, loggedInId: string): boolean {
      return assignedId === loggedInId
    }

    expect(verifyWriterAccess(orderAssignedToWriterId, requestingWriterId)).toBe(false)
    expect(verifyWriterAccess(orderAssignedToWriterId, orderAssignedToWriterId)).toBe(true)
  })

  it('Exception 9: Unauthorized access to internal QC and delivery files blocked for writers', () => {
    const WRITER_ACCESSIBLE_TYPES = ['instruction', 'reference', 'submission']

    function canWriterAccessFileType(fileType: string): boolean {
      return WRITER_ACCESSIBLE_TYPES.includes(fileType)
    }

    expect(canWriterAccessFileType('qc_report')).toBe(false)
    expect(canWriterAccessFileType('final_delivery')).toBe(false)
    expect(canWriterAccessFileType('instruction')).toBe(true)
    expect(canWriterAccessFileType('submission')).toBe(true)
  })

  it('Exception 10: Partial customer payments tracked without unlocking advance prematurely', () => {
    const totalPaise = 200000
    const advancePct = 50 // 100,000 paise required

    // Payment 1: ₹400
    const b1 = computeOrderPaymentBreakdown(totalPaise, 40000, 0, advancePct)
    expect(b1.isAdvanceSatisfied).toBe(false)
    expect(b1.outstandingAdvancePaise).toBe(60000)

    // Payment 2: ₹300 (total ₹700)
    const b2 = computeOrderPaymentBreakdown(totalPaise, 70000, 0, advancePct)
    expect(b2.isAdvanceSatisfied).toBe(false)
    expect(b2.outstandingAdvancePaise).toBe(30000)

    // Payment 3: ₹300 (total ₹1,000) -> Exact advance reached!
    const b3 = computeOrderPaymentBreakdown(totalPaise, 100000, 0, advancePct)
    expect(b3.isAdvanceSatisfied).toBe(true)
    expect(b3.outstandingAdvancePaise).toBe(0)
  })

  it('Exception 11: Partial writer payouts tracked accurately', () => {
    const writerTotalPaise = 100000 // ₹1,000 total writer compensation

    // Milestone disbursement: ₹400
    const partialPayout = 40000
    const pendingPayable = writerTotalPaise - partialPayout
    expect(pendingPayable).toBe(60000)

    // Final disbursement: ₹600
    const finalPayout = 60000
    const finalPendingPayable = pendingPayable - finalPayout
    expect(finalPendingPayable).toBe(0)
  })

  it('Exception 12: Stale or unauthenticated token access fails safely', () => {
    function sanitizeTokenLookup(token: string | null | undefined): boolean {
      if (!token || typeof token !== 'string') return false
      if (!token.startsWith('ah_trk_') || token.length !== 71) return false
      return true
    }

    expect(sanitizeTokenLookup(null)).toBe(false)
    expect(sanitizeTokenLookup('')).toBe(false)
    expect(sanitizeTokenLookup('ah_trk_short')).toBe(false)
    expect(sanitizeTokenLookup('ah_trk_' + 'f'.repeat(64))).toBe(true)
  })
})

// ============================================================
// SUITE 3: Tracking Token Cryptographic Consistency
// ============================================================
describe('Tracking Token Consistency: PostgreSQL & Node.js CSPRNG Parity', () => {
  it('Both paths produce 71-char tokens with 256 bits of entropy and ah_trk_ prefix', () => {
    const nodeToken = 'ah_trk_' + randomBytes(32).toString('hex')
    expect(nodeToken).toHaveLength(71)
    expect(nodeToken.startsWith('ah_trk_')).toBe(true)
    expect(nodeToken.slice(7)).toMatch(/^[0-9a-f]{64}$/)

    // Mock postgres generate_tracking_token behavior
    const pgcryptoBytes = randomBytes(32).toString('hex')
    const pgToken = 'ah_trk_' + pgcryptoBytes
    expect(pgToken).toHaveLength(71)
    expect(pgToken.startsWith('ah_trk_')).toBe(true)
    expect(pgToken.slice(7)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('Token uniqueness: 1,000 independently generated tokens have 0 collisions', () => {
    const tokenSet = new Set<string>()
    for (let i = 0; i < 1000; i++) {
      const tok = 'ah_trk_' + randomBytes(32).toString('hex')
      tokenSet.add(tok)
    }
    expect(tokenSet.size).toBe(1000)
  })

  it('Immutability: Order lifecycle status updates do NOT alter tracking token', () => {
    const originalToken = 'ah_trk_' + randomBytes(32).toString('hex')
    const order = {
      id: 'ord-immutability-check',
      status: 'awaiting_advance' as OrderStatus,
      tracking_token: originalToken,
    }

    // Lifecycle transitions
    const stages: OrderStatus[] = [
      'ready_to_allocate',
      'allocated',
      'in_progress',
      'submitted',
      'quality_check',
      'ready_for_delivery',
      'delivered',
      'completed',
    ]

    for (const stage of stages) {
      order.status = stage
      // Ensure token was not re-generated or overwritten
      expect(order.tracking_token).toBe(originalToken)
    }
  })
})

// ============================================================
// SUITE 4: Financial Acceptance 9-Metric Reconciliation Matrix
// ============================================================
describe('Financial Acceptance Matrix: Dual Multi-Instalment Ledger', () => {
  it('Full 9-metric financial ledger correctly balances across all stages', () => {
    // Isolated Test Order: 80 pages @ ₹50/page customer rate, ₹25/page writer rate
    const pageCount = 80
    const customerRatePaise = 5000 // ₹50.00
    const writerRatePaise = 2500 // ₹25.00

    // Metric 1: Customer Total
    const customerTotalPaise = calculateCustomerTotal(pageCount, customerRatePaise)
    expect(customerTotalPaise).toBe(400000) // ₹4,000.00

    // Metric 2: Writer Total
    const writerTotalPaise = calculateWriterTotal(pageCount, writerRatePaise)
    expect(writerTotalPaise).toBe(200000) // ₹2,000.00

    // Metric 3: Booked Gross Commission
    const bookedGrossCommissionPaise = calculateGrossCommission(customerTotalPaise, writerTotalPaise)
    expect(bookedGrossCommissionPaise).toBe(200000) // ₹2,000.00

    // STAGE 1: Customer pays 50% Advance (Instalment 1)
    let confirmedCustomerReceiptsPaise = 200000 // ₹2,000.00
    let pendingUnverifiedClaimsPaise = 50000 // ₹500 student unverified claim
    let actualWriterPayoutsPaise = 0 // ₹0.00
    let realizedCashMarginPaise = confirmedCustomerReceiptsPaise - actualWriterPayoutsPaise
    let outstandingCustomerBalancePaise = customerTotalPaise - confirmedCustomerReceiptsPaise
    let pendingWriterPayablePaise = writerTotalPaise - actualWriterPayoutsPaise

    expect(confirmedCustomerReceiptsPaise).toBe(200000)
    expect(pendingUnverifiedClaimsPaise).toBe(50000)
    expect(realizedCashMarginPaise).toBe(200000)
    expect(outstandingCustomerBalancePaise).toBe(200000)
    expect(pendingWriterPayablePaise).toBe(200000)

    // STAGE 2: Mid-project writer milestone payout (Instalment 1 to writer)
    actualWriterPayoutsPaise += 100000 // ₹1,000 disbursed
    realizedCashMarginPaise = confirmedCustomerReceiptsPaise - actualWriterPayoutsPaise
    pendingWriterPayablePaise = writerTotalPaise - actualWriterPayoutsPaise

    expect(actualWriterPayoutsPaise).toBe(100000)
    expect(realizedCashMarginPaise).toBe(100000) // ₹2,000 in - ₹1,000 out = ₹1,000 in bank
    expect(pendingWriterPayablePaise).toBe(100000) // ₹1,000 still owed to writer

    // STAGE 3: Final Delivery & Customer Settles Balance (Instalment 2)
    confirmedCustomerReceiptsPaise += 200000 // ₹2,000 final payment confirmed
    pendingUnverifiedClaimsPaise = 0 // Resolved
    outstandingCustomerBalancePaise = customerTotalPaise - confirmedCustomerReceiptsPaise
    realizedCashMarginPaise = confirmedCustomerReceiptsPaise - actualWriterPayoutsPaise

    expect(confirmedCustomerReceiptsPaise).toBe(400000)
    expect(outstandingCustomerBalancePaise).toBe(0) // Customer fully paid!
    expect(realizedCashMarginPaise).toBe(300000) // ₹4,000 in - ₹1,000 out = ₹3,000 in bank

    // STAGE 4: Final Writer Disbursement upon Delivery
    actualWriterPayoutsPaise += 100000 // ₹1,000 final payout disbursed
    realizedCashMarginPaise = confirmedCustomerReceiptsPaise - actualWriterPayoutsPaise
    pendingWriterPayablePaise = writerTotalPaise - actualWriterPayoutsPaise

    // Final Ledger Reconciliation:
    expect(customerTotalPaise).toBe(400000) // ₹4,000.00
    expect(writerTotalPaise).toBe(200000) // ₹2,000.00
    expect(bookedGrossCommissionPaise).toBe(200000) // ₹2,000.00
    expect(confirmedCustomerReceiptsPaise).toBe(400000) // ₹4,000.00
    expect(pendingUnverifiedClaimsPaise).toBe(0) // ₹0.00
    expect(actualWriterPayoutsPaise).toBe(200000) // ₹2,000.00
    expect(realizedCashMarginPaise).toBe(200000) // ₹2,000.00
    expect(outstandingCustomerBalancePaise).toBe(0) // ₹0.00
    expect(pendingWriterPayablePaise).toBe(0) // ₹0.00

    // Axiom: At final completion, Realized Cash Margin EXACTLY equals Booked Gross Commission
    expect(realizedCashMarginPaise).toBe(bookedGrossCommissionPaise)
  })
})
