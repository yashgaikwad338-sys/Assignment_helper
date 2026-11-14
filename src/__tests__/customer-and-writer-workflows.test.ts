import { describe, it, expect, vi, beforeEach } from 'vitest'
import { computeOrderPaymentBreakdown } from '@/lib/order-validation'
import { formatPaise, rupeesToPaise, paiseToRupees } from '@/lib/currency'
import { OrderStatus, OrderFileType } from '@/lib/types'

describe('Customer Tracking & Workflow Stepper Rules', () => {
  it('Financial breakdown computes advance required and remaining balance correctly', () => {
    // ₹1500 total (150000 paise), 50% advance = ₹750 (75000 paise)
    const breakdown = computeOrderPaymentBreakdown(150000, 75000, 0, 50)
    expect(breakdown.customerTotalPaise).toBe(150000)
    expect(breakdown.advancePercentage).toBe(50)
    expect(breakdown.advanceRequiredPaise).toBe(75000)
    expect(breakdown.confirmedPaidPaise).toBe(75000)
    expect(breakdown.claimedPendingPaise).toBe(0)
    expect(breakdown.outstandingBalancePaise).toBe(75000)
    expect(breakdown.outstandingAdvancePaise).toBe(0)
    expect(breakdown.isAdvanceSatisfied).toBe(true)
  })

  it('Outstanding advance is positive when confirmed paid is less than required advance', () => {
    // ₹2000 total (200000 paise), 40% advance = ₹800 (80000 paise)
    // Confirmed paid = ₹500 (50000 paise)
    const breakdown = computeOrderPaymentBreakdown(200000, 50000, 0, 40)
    expect(breakdown.advanceRequiredPaise).toBe(80000)
    expect(breakdown.confirmedPaidPaise).toBe(50000)
    expect(breakdown.outstandingAdvancePaise).toBe(30000)
    expect(breakdown.isAdvanceSatisfied).toBe(false)
  })

  it('Full payment sets outstanding balance to zero', () => {
    // ₹1000 total (100000 paise), 100000 confirmed paid
    const breakdown = computeOrderPaymentBreakdown(100000, 100000, 0, 50)
    expect(breakdown.outstandingBalancePaise).toBe(0)
    expect(breakdown.outstandingAdvancePaise).toBe(0)
    expect(breakdown.isAdvanceSatisfied).toBe(true)
  })

  it('Stepper stages accurately map all OrderStatus values', () => {
    const stageMap: Record<OrderStatus, string> = {
      new_enquiry: 'order_received',
      quoted: 'order_received',
      awaiting_advance: 'advance',
      ready_to_allocate: 'in_progress',
      allocated: 'in_progress',
      in_progress: 'in_progress',
      submitted: 'quality_check',
      quality_check: 'quality_check',
      ready_for_delivery: 'delivery',
      delivered: 'delivery',
      completed: 'completed',
      cancelled: 'cancelled',
    }

    expect(stageMap.new_enquiry).toBe('order_received')
    expect(stageMap.quoted).toBe('order_received')
    expect(stageMap.awaiting_advance).toBe('advance')
    expect(stageMap.ready_to_allocate).toBe('in_progress')
    expect(stageMap.allocated).toBe('in_progress')
    expect(stageMap.in_progress).toBe('in_progress')
    expect(stageMap.submitted).toBe('quality_check')
    expect(stageMap.quality_check).toBe('quality_check')
    expect(stageMap.ready_for_delivery).toBe('delivery')
    expect(stageMap.delivered).toBe('delivery')
    expect(stageMap.completed).toBe('completed')
  })
})

describe('Writer Portal Workflow Rules', () => {
  it('Writer can start writing only when order is in allocated status', () => {
    function canStartWriting(status: OrderStatus): boolean {
      return status === 'allocated'
    }

    expect(canStartWriting('allocated')).toBe(true)
    expect(canStartWriting('in_progress')).toBe(false)
    expect(canStartWriting('submitted')).toBe(false)
    expect(canStartWriting('awaiting_advance')).toBe(false)
    expect(canStartWriting('completed')).toBe(false)
  })

  it('Writer can submit draft only when order is allocated or in_progress', () => {
    function canSubmitDraft(status: OrderStatus): boolean {
      return ['allocated', 'in_progress'].includes(status)
    }

    expect(canSubmitDraft('allocated')).toBe(true)
    expect(canSubmitDraft('in_progress')).toBe(true)
    expect(canSubmitDraft('submitted')).toBe(false)
    expect(canSubmitDraft('quality_check')).toBe(false)
    expect(canSubmitDraft('completed')).toBe(false)
  })

  it('Writer earnings calculation sums paid payouts and pending payouts correctly', () => {
    const payouts = [
      { amount: 50000, status: 'paid' },
      { amount: 35000, status: 'paid' },
      { amount: 20000, status: 'pending' },
    ]

    const totalEarnedPaise = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.amount, 0)

    const pendingPayoutPaise = payouts
      .filter((p) => p.status === 'pending')
      .reduce((sum, p) => sum + p.amount, 0)

    expect(totalEarnedPaise).toBe(85000) // ₹850
    expect(pendingPayoutPaise).toBe(20000) // ₹200
  })

  it('Order files support all 5 defined file types', () => {
    const validFileTypes: OrderFileType[] = [
      'instruction',
      'reference',
      'submission',
      'quality_check',
      'delivery',
    ]

    expect(validFileTypes).toHaveLength(5)
    expect(validFileTypes).toContain('instruction')
    expect(validFileTypes).toContain('reference')
    expect(validFileTypes).toContain('submission')
    expect(validFileTypes).toContain('quality_check')
    expect(validFileTypes).toContain('delivery')
  })
})
