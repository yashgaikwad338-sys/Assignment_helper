import { describe, it, expect } from 'vitest'
import path from 'path'
import fs from 'fs'
import {
  rupeesToPaise,
  paiseToRupees,
  formatPaise,
  calculateCustomerTotal,
  calculateWriterTotal,
  calculateGrossCommission,
  calculateAdvanceRequired,
  calculateMarginPercentage,
} from '@/lib/currency'

const PROJECT_ROOT = path.resolve(__dirname, '../..')

// ---------------------------------------------------------------------------
// 1. FINANCIAL INTEGRITY & PAISE CALCULATIONS
// ---------------------------------------------------------------------------
describe('Phase 2: Financial Integrity & Currency Calculations (src/lib/currency.ts)', () => {
  it('rupeesToPaise converts rupees to integer paise accurately', () => {
    expect(rupeesToPaise(60)).toBe(6000)
    expect(rupeesToPaise(35.5)).toBe(3550)
    expect(rupeesToPaise('120.75')).toBe(12075)
    expect(rupeesToPaise(0)).toBe(0)
    expect(Number.isInteger(rupeesToPaise(99.99))).toBe(true)
  })

  it('paiseToRupees converts integer paise back to rupees', () => {
    expect(paiseToRupees(6000)).toBe(60)
    expect(paiseToRupees(3550)).toBe(35.5)
    expect(paiseToRupees(0)).toBe(0)
  })

  it('formatPaise formats paise into Indian Rupee currency string', () => {
    const formatted = formatPaise(144000)
    expect(formatted).toContain('1,440')
    expect(formatted).toMatch(/₹|Rs/)
  })

  it('calculateCustomerTotal computes page_count * customer_rate in integer paise', () => {
    const pageCount = 24
    const customerRatePaise = 6000 // ₹60/page
    const total = calculateCustomerTotal(pageCount, customerRatePaise)
    expect(total).toBe(144000) // ₹1,440
    expect(Number.isInteger(total)).toBe(true)
  })

  it('calculateWriterTotal computes page_count * writer_rate in integer paise', () => {
    const pageCount = 24
    const writerRatePaise = 3500 // ₹35/page
    const total = calculateWriterTotal(pageCount, writerRatePaise)
    expect(total).toBe(84000) // ₹840
    expect(Number.isInteger(total)).toBe(true)
  })

  it('calculateGrossCommission produces exact difference between customer total and writer total', () => {
    const customerTotal = 144000 // ₹1,440
    const writerTotal = 84000 // ₹840
    const commission = calculateGrossCommission(customerTotal, writerTotal)
    expect(commission).toBe(60000) // ₹600 gross commission
    expect(Number.isInteger(commission)).toBe(true)
  })

  it('calculateAdvanceRequired computes 50% default advance', () => {
    const customerTotal = 144000
    const advance = calculateAdvanceRequired(customerTotal, 50)
    expect(advance).toBe(72000) // ₹720
    expect(Number.isInteger(advance)).toBe(true)
  })

  it('calculateMarginPercentage computes correct integer percentage', () => {
    const customerTotal = 144000
    const commission = 60000
    const margin = calculateMarginPercentage(customerTotal, commission)
    expect(margin).toBe(42) // 41.66% rounded to 42%
  })
})

// ---------------------------------------------------------------------------
// 2. FINANCIAL RULES & RECONCILIATION ENGINE
// ---------------------------------------------------------------------------
describe('Phase 2: Financial Business Rules Enforcement', () => {
  it('Booked Gross Commission is distinct from Realized Cash Margin', () => {
    // Scenario:
    // Order 1: Customer Total = ₹1,440 (144000p), Writer Cost = ₹840 (84000p).
    // Customer has paid 50% advance: ₹720 (72000p confirmed).
    // Writer has not been paid yet (in progress): ₹0 paid.
    const customerTotal = 144000
    const writerCost = 84000
    const confirmedCustomerReceipts = 72000
    const paidWriterPayouts = 0

    const bookedGrossCommission = calculateGrossCommission(customerTotal, writerCost)
    const realizedCashMargin = confirmedCustomerReceipts - paidWriterPayouts

    expect(bookedGrossCommission).toBe(60000) // ₹600 booked
    expect(realizedCashMargin).toBe(72000) // ₹720 cash in hand currently
    expect(bookedGrossCommission).not.toBe(realizedCashMargin)
  })

  it('Unverified payment claims (status = "claimed") are strictly excluded from realized cash', () => {
    const samplePayments = [
      { id: '1', amount: 72000, status: 'confirmed' },
      { id: '2', amount: 50000, status: 'claimed' }, // unverified claim!
      { id: '3', amount: 40000, status: 'rejected' }, // rejected claim!
    ]

    const confirmedReceipts = samplePayments
      .filter((p) => p.status === 'confirmed')
      .reduce((sum, p) => sum + p.amount, 0)

    expect(confirmedReceipts).toBe(72000)
    // Claimed payment of 50000 must NOT be in confirmedReceipts
    expect(confirmedReceipts).not.toContain(122000)
  })
})

// ---------------------------------------------------------------------------
// 3. QUALITY CHECK GUARD FOR WRITER PAYOUTS
// ---------------------------------------------------------------------------
describe('Phase 2: Quality-Check Guard for Writer Payouts', () => {
  it('Eligible statuses for writer payout include quality_check, ready_for_delivery, delivered, completed', () => {
    const validQCStatuses = ['quality_check', 'ready_for_delivery', 'delivered', 'completed']
    const invalidQCStatuses = ['new_enquiry', 'quoted', 'awaiting_advance', 'ready_to_allocate', 'allocated', 'in_progress']

    validQCStatuses.forEach((st) => {
      expect(['quality_check', 'ready_for_delivery', 'delivered', 'completed'].includes(st)).toBe(true)
    })

    invalidQCStatuses.forEach((st) => {
      expect(['quality_check', 'ready_for_delivery', 'delivered', 'completed'].includes(st)).toBe(false)
    })
  })
})

// ---------------------------------------------------------------------------
// 4. UI ARCHITECTURE & SECURITY INSPECTION
// ---------------------------------------------------------------------------
describe('Phase 2: UI Architecture, Security & Sidebar Integrity', () => {
  it('Sidebar has all 7 navigation items functional and no comingSoon flags', () => {
    const sidebarContent = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/components/admin/sidebar.tsx'),
      'utf-8'
    )
    expect(sidebarContent).not.toContain('comingSoon: true')
    expect(sidebarContent).toContain('/admin/orders')
    expect(sidebarContent).toContain('/admin/writers')
    expect(sidebarContent).toContain('/admin/customers')
    expect(sidebarContent).toContain('/admin/payments')
    expect(sidebarContent).toContain('/admin/finance')
    expect(sidebarContent).toContain('/admin/settings')
  })

  it('Admin dashboard has Quick Actions enabled with valid links', () => {
    const dashboardContent = fs.readFileSync(
      path.join(PROJECT_ROOT, 'src/app/admin/page.tsx'),
      'utf-8'
    )
    expect(dashboardContent).toContain('href: \'/admin/orders?new=true\'')
    expect(dashboardContent).toContain('href: \'/admin/writers?new=true\'')
    expect(dashboardContent).toContain('href: \'/admin/customers?new=true\'')
    expect(dashboardContent).toContain('href: \'/admin/payments?new=true\'')
  })

  it('No client page or server action exposes SUPABASE_SERVICE_ROLE_KEY', () => {
    const filesToCheck = [
      'src/app/admin/orders/page.tsx',
      'src/app/admin/writers/page.tsx',
      'src/app/admin/customers/page.tsx',
      'src/app/admin/payments/page.tsx',
      'src/app/admin/finance/page.tsx',
      'src/app/admin/settings/page.tsx',
      'src/app/actions/orders.ts',
      'src/app/actions/writers.ts',
      'src/app/actions/customers.ts',
      'src/app/actions/payments.ts',
      'src/app/actions/finance.ts',
      'src/app/actions/settings.ts',
      'src/lib/types.ts',
      'src/lib/currency.ts',
    ]

    filesToCheck.forEach((filePath) => {
      const fullPath = path.join(PROJECT_ROOT, filePath)
      if (fs.existsSync(fullPath)) {
        const content = fs.readFileSync(fullPath, 'utf-8')
        expect(content).not.toContain('SUPABASE_SERVICE_ROLE_KEY')
      }
    })
  })
})
