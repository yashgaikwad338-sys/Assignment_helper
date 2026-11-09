import { describe, it, expect } from 'vitest'
import { isDemoMode, DEMO_ADMIN_PROFILE } from '@/lib/demo'
import {
  DEMO_ORDERS,
  DEMO_WRITERS,
  DEMO_CUSTOMERS,
  DEMO_PAYMENTS,
  DEMO_PAYOUTS,
  getDemoFinancialSummary,
  formatPaise,
} from '@/lib/demo-data'

describe('Demo Mode Guard (src/lib/demo.ts)', () => {
  it('isDemoMode returns false in test environment (process.env.NODE_ENV !== "development")', () => {
    // In vitest, NODE_ENV is 'test'
    expect(process.env.NODE_ENV).toBe('test')
    expect(isDemoMode()).toBe(false)
  })

  it('DEMO_ADMIN_PROFILE has required admin role and profile fields', () => {
    expect(DEMO_ADMIN_PROFILE.role).toBe('admin')
    expect(DEMO_ADMIN_PROFILE.id).toBeTruthy()
    expect(DEMO_ADMIN_PROFILE.full_name).toBeTruthy()
    expect(DEMO_ADMIN_PROFILE.email).toBeTruthy()
    expect(DEMO_ADMIN_PROFILE.is_active).toBe(true)
  })
})

describe('Sample Data Requirements (src/lib/demo-data.ts)', () => {
  it('has exactly 12 sample orders with varied lifecycle statuses', () => {
    expect(DEMO_ORDERS).toHaveLength(12)
    const statuses = new Set(DEMO_ORDERS.map((o) => o.status))
    // Covers multiple stages from Section 4 lifecycle
    expect(statuses.size).toBeGreaterThanOrEqual(8)
    expect(statuses.has('new_enquiry')).toBe(true)
    expect(statuses.has('quoted')).toBe(true)
    expect(statuses.has('awaiting_advance')).toBe(true)
    expect(statuses.has('ready_to_allocate')).toBe(true)
    expect(statuses.has('allocated')).toBe(true)
    expect(statuses.has('in_progress')).toBe(true)
    expect(statuses.has('submitted')).toBe(true)
    expect(statuses.has('quality_check')).toBe(true)
    expect(statuses.has('ready_for_delivery')).toBe(true)
    expect(statuses.has('completed')).toBe(true)
    expect(statuses.has('cancelled')).toBe(true)
  })

  it('has exactly 6 sample writers with individual rates and max workloads', () => {
    expect(DEMO_WRITERS).toHaveLength(6)
    // All rates must be positive integers (paise)
    DEMO_WRITERS.forEach((w) => {
      expect(Number.isInteger(w.defaultRatePerPage)).toBe(true)
      expect(w.defaultRatePerPage).toBeGreaterThan(0)
      expect(w.maxConcurrentOrders).toBeGreaterThan(0)
      expect(w.subjects.length).toBeGreaterThan(0)
    })
  })

  it('has exactly 8 sample customers with Pune colleges', () => {
    expect(DEMO_CUSTOMERS).toHaveLength(8)
    DEMO_CUSTOMERS.forEach((c) => {
      expect(c.name).toBeTruthy()
      expect(c.phone).toBeTruthy()
      expect(c.college).toBeTruthy()
    })
  })

  it('has pending (claimed) and confirmed customer payments', () => {
    expect(DEMO_PAYMENTS.length).toBeGreaterThanOrEqual(8)
    const claimed = DEMO_PAYMENTS.filter((p) => p.status === 'claimed')
    const confirmed = DEMO_PAYMENTS.filter((p) => p.status === 'confirmed')
    expect(claimed.length).toBeGreaterThan(0)
    expect(confirmed.length).toBeGreaterThan(0)
  })

  it('has pending and completed writer payouts', () => {
    expect(DEMO_PAYOUTS.length).toBeGreaterThanOrEqual(4)
    const pending = DEMO_PAYOUTS.filter((p) => p.status === 'pending')
    const paid = DEMO_PAYOUTS.filter((p) => p.status === 'paid')
    expect(pending.length).toBeGreaterThan(0)
    expect(paid.length).toBeGreaterThan(0)
  })
})

describe('Financial Integrity Calculations (Section 3 Business Rules)', () => {
  it('all monetary fields use integer paise, never float', () => {
    DEMO_ORDERS.forEach((o) => {
      expect(Number.isInteger(o.customerTotal)).toBe(true)
      expect(Number.isInteger(o.writerTotal)).toBe(true)
      expect(Number.isInteger(o.grossCommission)).toBe(true)
      expect(Number.isInteger(o.customerRatePerPage)).toBe(true)
      if (o.writerRatePerPage !== null) {
        expect(Number.isInteger(o.writerRatePerPage)).toBe(true)
      }
    })

    DEMO_PAYMENTS.forEach((p) => {
      expect(Number.isInteger(p.amount)).toBe(true)
    })

    DEMO_PAYOUTS.forEach((po) => {
      expect(Number.isInteger(po.amount)).toBe(true)
    })
  })

  it('calculates booked gross commission as customer total minus writer total', () => {
    DEMO_ORDERS.forEach((o) => {
      if (o.writerTotal > 0) {
        expect(o.grossCommission).toBe(o.customerTotal - o.writerTotal)
      }
    })
  })

  it('calculates realized cash margin as confirmed receipts minus writer payouts actually made', () => {
    const summary = getDemoFinancialSummary()
    expect(summary.realizedCashMargin).toBe(
      summary.confirmedCustomerReceipts - summary.completedWriterPayouts
    )
    expect(summary.realizedCashMargin).toBeGreaterThan(0)
    // Booked gross commission is distinct from realized cash margin
    expect(summary.bookedGrossCommission).not.toBe(summary.realizedCashMargin)
  })

  it('formatPaise produces properly formatted INR currency strings', () => {
    expect(formatPaise(10000)).toBe('₹100.00')
    expect(formatPaise(55000)).toBe('₹550.00')
    expect(formatPaise(72000)).toBe('₹720.00')
  })
})

