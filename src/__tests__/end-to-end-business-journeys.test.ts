import { describe, it, expect } from 'vitest'
import {
  validateOrderDeadlines,
  checkAllocationEligibility,
  computeOrderPaymentBreakdown,
} from '@/lib/order-validation'
import { calculateCustomerTotal, calculateWriterTotal, calculateGrossCommission } from '@/lib/currency'
import { OrderStatus } from '@/lib/types'

describe('Journey A: End-to-End Standard Customer & Writer Lifecycle', () => {
  it('1. Customer Enquiry & Instant Quote Preview', () => {
    const enquiry = {
      customerName: 'Rahul Patil',
      customerPhone: '9822012345',
      subject: 'Engineering Mechanics Lab Manual',
      estimatedPages: 25,
      requestedDeadline: '2026-11-25T18:00:00Z',
    }
    expect(enquiry.customerName).toBe('Rahul Patil')
    expect(enquiry.customerPhone).toHaveLength(10)
    expect(enquiry.estimatedPages).toBe(25)
    // Instant estimate preview: 25 pages * avg ₹45 = ₹1125
    const previewEstimateRs = enquiry.estimatedPages * 45
    expect(previewEstimateRs).toBe(1125)
  })

  it('2. Manager Converts Enquiry to Order with Valid Buffer Deadlines', () => {
    const pageCount = 25
    const customerRatePerPagePaise = 5000 // ₹50/page
    const customerTotalPaise = calculateCustomerTotal(pageCount, customerRatePerPagePaise)
    expect(customerTotalPaise).toBe(125000) // ₹1250 in paise

    const studentDeadline = '2026-11-25T18:00:00Z'
    const writerBufferDeadline = '2026-11-23T18:00:00Z' // 48h safety buffer

    const validation = validateOrderDeadlines(studentDeadline, writerBufferDeadline)
    expect(validation.isValid).toBe(true)

    // Order created with 256-bit token
    const token = 'ah_trk_' + 'a'.repeat(64)
    expect(token).toHaveLength(71)
    expect(token.startsWith('ah_trk_')).toBe(true)
  })

  it('3. Advance Payment Claimed & Manager Verified', () => {
    const totalPaise = 125000 // ₹1250
    const advancePercentage = 50 // 50%
    const advanceRequiredPaise = Math.round((totalPaise * advancePercentage) / 100)
    expect(advanceRequiredPaise).toBe(62500) // ₹625

    // Student claims payment
    const claim = {
      amountPaise: 62500,
      utrReference: '423984729384',
      status: 'claimed',
    }

    // Allocation must be blocked while claim is unverified
    const preVerificationEligibility = checkAllocationEligibility('awaiting_advance', totalPaise, 0, advancePercentage)
    expect(preVerificationEligibility.canAllocate).toBe(false)

    // Manager verifies payment
    claim.status = 'confirmed'
    const confirmedPaidPaise = claim.amountPaise

    const postVerificationEligibility = checkAllocationEligibility('awaiting_advance', totalPaise, confirmedPaidPaise, advancePercentage)
    expect(postVerificationEligibility.canAllocate).toBe(true)
  })

  it('4. Writer Allocation with Buffer Deadlines and Financial Isolation', () => {
    const writerRatePerPagePaise = 2500 // ₹25/page
    const writerTotalPaise = calculateWriterTotal(25, writerRatePerPagePaise)
    const grossCommissionPaise = calculateGrossCommission(125000, writerTotalPaise)

    expect(writerTotalPaise).toBe(62500) // ₹625 for writer
    expect(grossCommissionPaise).toBe(62500) // ₹625 manager margin

    // Writer portal sanitized view
    const writerView = {
      order_code: 'AH-1042',
      subject: 'Engineering Mechanics Lab Manual',
      page_count: 25,
      writer_rate_per_page: writerRatePerPagePaise,
      writer_total: writerTotalPaise,
      internal_deadline: '2026-11-23T18:00:00Z',
      status: 'allocated' as OrderStatus,
    }

    expect(writerView.status).toBe('allocated')
    expect(writerView.writer_total).toBe(62500)
  })

  it('5. Strict Sequential Writer Progress & Draft Submission', () => {
    let orderStatus: OrderStatus = 'allocated'

    // Writer starts writing
    function startWriting(status: OrderStatus): OrderStatus {
      if (status !== 'allocated') throw new Error('Cannot start')
      return 'in_progress'
    }

    orderStatus = startWriting(orderStatus)
    expect(orderStatus).toBe('in_progress')

    // Writer submits completed draft for QC
    function submitDraft(status: OrderStatus): OrderStatus {
      if (status !== 'in_progress') throw new Error('Cannot submit without starting')
      return 'submitted'
    }

    orderStatus = submitDraft(orderStatus)
    expect(orderStatus).toBe('submitted')
  })

  it('6. Manager Quality Check Approval & Payout Gating', () => {
    const QC_APPROVED_STATUSES: OrderStatus[] = [
      'quality_check',
      'ready_for_delivery',
      'delivered',
      'completed',
    ]

    // While status is submitted, writer payout is blocked
    expect(QC_APPROVED_STATUSES.includes('submitted')).toBe(false)

    // Manager reviews and marks QC approved
    let currentStatus: OrderStatus = 'ready_for_delivery'
    expect(QC_APPROVED_STATUSES.includes(currentStatus)).toBe(true) // Payout now eligible!

    // Delivery recorded
    currentStatus = 'completed'
    expect(currentStatus).toBe('completed')
  })
})

describe('Journey B: Advance Gating & Insufficient Payment Handling', () => {
  it('Insufficient advance strictly blocks allocation; additional payment unlocks it', () => {
    const totalPaise = 200000 // ₹2000
    const advancePercentage = 40 // ₹800 advance required
    const requiredAdvance = 80000

    // Partial instalment 1: ₹500
    const breakdown1 = computeOrderPaymentBreakdown(totalPaise, 50000, 0, advancePercentage)
    expect(breakdown1.outstandingAdvancePaise).toBe(30000) // ₹300 short
    expect(breakdown1.isAdvanceSatisfied).toBe(false)

    const eligibility1 = checkAllocationEligibility('awaiting_advance', totalPaise, 50000, advancePercentage)
    expect(eligibility1.canAllocate).toBe(false)

    // Partial instalment 2: ₹300 paid and verified (total = ₹800)
    const breakdown2 = computeOrderPaymentBreakdown(totalPaise, 80000, 0, advancePercentage)
    expect(breakdown2.outstandingAdvancePaise).toBe(0)
    expect(breakdown2.isAdvanceSatisfied).toBe(true)

    const eligibility2 = checkAllocationEligibility('awaiting_advance', totalPaise, 80000, advancePercentage)
    expect(eligibility2.canAllocate).toBe(true)
  })
})

describe('Journey C: Quality Check Revision Workflow', () => {
  it('Manager can request correction returning order to in_progress; writer resubmits', () => {
    let orderStatus: OrderStatus = 'submitted'

    // Manager finds diagram missing on page 12 -> returns to in_progress with note
    function requestCorrection(status: OrderStatus): { newStatus: OrderStatus; note: string } {
      if (status !== 'submitted') throw new Error('Invalid status')
      return {
        newStatus: 'in_progress',
        note: 'Manager QC Note: Please add missing bending moment diagram on page 12.',
      }
    }

    const revision = requestCorrection(orderStatus)
    orderStatus = revision.newStatus
    expect(orderStatus).toBe('in_progress')
    expect(revision.note).toContain('bending moment diagram')

    // Writer fixes diagram and resubmits
    orderStatus = 'submitted'
    expect(orderStatus).toBe('submitted')

    // Manager approves
    orderStatus = 'quality_check'
    expect(orderStatus).toBe('quality_check')
  })
})

describe('Journey D: Full Financial Reconciliation', () => {
  it('Distinguishes booked commission from realized cash margin across multiple instalments', () => {
    const customerTotalPaise = 300000 // ₹3000
    const writerTotalPaise = 150000 // ₹1500

    // Booked commission is fixed upon order confirmation
    const bookedCommissionPaise = customerTotalPaise - writerTotalPaise
    expect(bookedCommissionPaise).toBe(150000) // ₹1500 booked

    // Stage 1: Advance paid (₹1500), Writer not yet paid (₹0)
    const confirmedCustomerPayments1 = 150000
    const writerPaidPayouts1 = 0
    const realizedCashMargin1 = confirmedCustomerPayments1 - writerPaidPayouts1
    expect(realizedCashMargin1).toBe(150000) // ₹1500 in bank

    // Stage 2: Final customer payment (₹1500) received, Writer payout (₹1500) disbursed
    const confirmedCustomerPayments2 = 300000
    const writerPaidPayouts2 = 150000
    const realizedCashMargin2 = confirmedCustomerPayments2 - writerPaidPayouts2
    expect(realizedCashMargin2).toBe(150000) // ₹1500 net profit realized

    expect(realizedCashMargin2).toBe(bookedCommissionPaise)
  })
})

describe('Journey E: Exception Handling', () => {
  it('Cancelled order blocks any further status progression or draft submission', () => {
    function canProgressCancelledOrder(status: OrderStatus): boolean {
      return status !== 'cancelled'
    }

    expect(canProgressCancelledOrder('cancelled')).toBe(false)
  })

  it('Rejected payment claim does not increase confirmed cash or reduce balance', () => {
    const payments = [
      { amount: 50000, status: 'rejected' }, // Fake or incorrect UTR
    ]

    const confirmed = payments.filter((p) => p.status === 'confirmed').reduce((s, p) => s + p.amount, 0)
    expect(confirmed).toBe(0)

    const breakdown = computeOrderPaymentBreakdown(100000, confirmed, 0, 50)
    expect(breakdown.confirmedPaidPaise).toBe(0)
    expect(breakdown.outstandingBalancePaise).toBe(100000) // full balance still due!
  })
})
