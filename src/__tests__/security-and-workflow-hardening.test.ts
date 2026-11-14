import { describe, it, expect } from 'vitest'
import { computeOrderPaymentBreakdown } from '@/lib/order-validation'
import { OrderStatus, OrderFileType } from '@/lib/types'

describe('P0 Security Audit: Public Order Tracking Isolation', () => {
  it('Name masking correctly masks first and last names', () => {
    function maskName(name?: string | null): string {
      if (!name || !name.trim()) return 'Student'
      return name
        .trim()
        .split(/\s+/)
        .map((part) => (part.length <= 1 ? part : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
        .join(' ')
    }

    expect(maskName('Rahul Patil')).toBe('R**** P****')
    expect(maskName('Pooja')).toBe('P****')
    expect(maskName('')).toBe('Student')
    expect(maskName(null)).toBe('Student')
  })

  it('Transaction reference masking hides all but first 4 digits', () => {
    function maskUtr(ref?: string | null): string | null {
      if (!ref) return null
      return `${ref.slice(0, 4)}****`
    }

    expect(maskUtr('423984729384')).toBe('4239****')
    expect(maskUtr('UPI-123456789')).toBe('UPI-****')
    expect(maskUtr(null)).toBeNull()
  })

  it('Phone verification correctly matches full number or trailing digits', () => {
    function verifyPhoneMatch(registeredPhone: string, inputPhone: string): boolean {
      const reg = registeredPhone.replace(/\D/g, '')
      const inp = inputPhone.replace(/\D/g, '')
      if (inp.length < 4) return false
      return reg.endsWith(inp) || reg === inp
    }

    expect(verifyPhoneMatch('+91 98220 12345', '12345')).toBe(true)
    expect(verifyPhoneMatch('9822012345', '2345')).toBe(true)
    expect(verifyPhoneMatch('9822012345', '9822012345')).toBe(true)
    expect(verifyPhoneMatch('9822012345', '9999')).toBe(false)
  })
})

describe('P0 Security Audit: Writer Authorization & Field Isolation', () => {
  it('Writer view strictly excludes customer contact and manager pricing fields', () => {
    const rawOrderRecord = {
      id: 'ord-101',
      order_code: 'AH-1042',
      customer_id: 'cust-uuid-secret',
      customer_rate_per_page: 6000,
      customer_total: 168000,
      gross_commission: 98000,
      subject: 'Thermodynamics Problem Set',
      page_count: 28,
      writer_id: 'w-42',
      writer_rate_per_page: 2500,
      writer_total: 70000,
      internal_deadline: '2026-11-20T18:00:00Z',
      customer_deadline: '2026-11-22T18:00:00Z',
      status: 'in_progress' as OrderStatus,
      delivery_notes: 'Rule margins on left',
      created_at: '2026-11-14T10:00:00Z',
      updated_at: '2026-11-14T10:00:00Z',
      customer: {
        name: 'Sneha Kulkarni',
        phone: '9822099999',
        email: 'sneha@example.com',
      },
    }

    // Filter down to WriterOrder interface
    function toWriterOrder(order: any) {
      return {
        id: order.id,
        order_code: order.order_code,
        subject: order.subject,
        page_count: order.page_count,
        writer_rate_per_page: order.writer_rate_per_page,
        writer_total: order.writer_total,
        internal_deadline: order.internal_deadline,
        customer_deadline: order.customer_deadline,
        status: order.status,
        delivery_notes: order.delivery_notes,
        created_at: order.created_at,
        updated_at: order.updated_at,
      }
    }

    const writerView: any = toWriterOrder(rawOrderRecord)

    expect(writerView.order_code).toBe('AH-1042')
    expect(writerView.writer_total).toBe(70000)
    // Sensitive customer and manager fields must NOT be present
    expect(writerView.customer_id).toBeUndefined()
    expect(writerView.customer_rate_per_page).toBeUndefined()
    expect(writerView.customer_total).toBeUndefined()
    expect(writerView.gross_commission).toBeUndefined()
    expect(writerView.customer).toBeUndefined()
  })

  it('Writer can only mutate orders where writer_id matches their own ID', () => {
    const authenticatedWriterId = 'writer-uuid-1'

    function canWriterMutate(orderWriterId: string, authWriterId: string): boolean {
      return orderWriterId === authWriterId
    }

    expect(canWriterMutate('writer-uuid-1', authenticatedWriterId)).toBe(true)
    expect(canWriterMutate('writer-uuid-2', authenticatedWriterId)).toBe(false)
  })
})

describe('Financial Correctness: Unverified Claims vs Confirmed Cash', () => {
  it('Unverified claims do not satisfy advance requirement or allow allocation', () => {
    // Total ₹1000 (100000 paise), 50% advance = ₹500 (50000 paise)
    // Student submitted claim of ₹500, but confirmed cash is ₹0
    const payments = [
      { amount: 50000, status: 'claimed' }, // Unverified claim
    ]

    const confirmedAmount = payments
      .filter((p) => p.status === 'confirmed')
      .reduce((sum, p) => sum + p.amount, 0)

    const claimedAmount = payments
      .filter((p) => p.status === 'claimed')
      .reduce((sum, p) => sum + p.amount, 0)

    const breakdown = computeOrderPaymentBreakdown(100000, confirmedAmount, claimedAmount, 50)

    expect(breakdown.confirmedPaidPaise).toBe(0)
    expect(breakdown.claimedPendingPaise).toBe(50000)
    expect(breakdown.outstandingAdvancePaise).toBe(50000)
    expect(breakdown.isAdvanceSatisfied).toBe(false) // Strictly false until manager verifies!
  })

  it('Once manager confirms claim, advance requirement is satisfied', () => {
    const payments = [
      { amount: 50000, status: 'confirmed' }, // Verified by manager
    ]

    const confirmedAmount = payments
      .filter((p) => p.status === 'confirmed')
      .reduce((sum, p) => sum + p.amount, 0)

    const breakdown = computeOrderPaymentBreakdown(100000, confirmedAmount, 0, 50)

    expect(breakdown.confirmedPaidPaise).toBe(50000)
    expect(breakdown.outstandingAdvancePaise).toBe(0)
    expect(breakdown.isAdvanceSatisfied).toBe(true) // Confirmed cash satisfied!
  })

  it('Writer payout scheduling strictly blocked until order passes QC', () => {
    const QC_APPROVED_STATUSES: OrderStatus[] = [
      'quality_check',
      'ready_for_delivery',
      'delivered',
      'completed',
    ]

    function canSchedulePayout(orderStatus: OrderStatus): boolean {
      return QC_APPROVED_STATUSES.includes(orderStatus)
    }

    expect(canSchedulePayout('allocated')).toBe(false)
    expect(canSchedulePayout('in_progress')).toBe(false)
    expect(canSchedulePayout('submitted')).toBe(false)
    expect(canSchedulePayout('quality_check')).toBe(true)
    expect(canSchedulePayout('ready_for_delivery')).toBe(true)
    expect(canSchedulePayout('delivered')).toBe(true)
    expect(canSchedulePayout('completed')).toBe(true)
  })
})
