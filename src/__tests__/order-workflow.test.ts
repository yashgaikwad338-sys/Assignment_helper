import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  validateOrderDeadlines,
  checkAllocationEligibility,
  computeOrderPaymentBreakdown,
  getConfiguredAdvancePercentage,
} from '@/lib/order-validation'

// Mock next/cache so revalidatePath does not fail in node test environment
vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
  revalidateTag: vi.fn(),
}))

describe('Order Creation Date Validation & Business Rules', () => {
  it('Order with no dates → rejected', () => {
    const result = validateOrderDeadlines('', '')
    expect(result.isValid).toBe(false)
    expect(result.errors.customerDeadline).toBe('Student Delivery Deadline is required.')
    expect(result.errors.internalDeadline).toBe('Internal Writer Buffer deadline is required.')
    expect(result.errors.general).toContain('required')
  })

  it('Order with only student deadline → rejected', () => {
    const result = validateOrderDeadlines('2026-11-20T18:00', '')
    expect(result.isValid).toBe(false)
    expect(result.errors.customerDeadline).toBeUndefined()
    expect(result.errors.internalDeadline).toBe('Internal Writer Buffer deadline is required.')
    expect(result.errors.general).toContain('required')
  })

  it('Order with only internal buffer → rejected', () => {
    const result = validateOrderDeadlines('', '2026-11-19T18:00')
    expect(result.isValid).toBe(false)
    expect(result.errors.customerDeadline).toBe('Student Delivery Deadline is required.')
    expect(result.errors.internalDeadline).toBeUndefined()
    expect(result.errors.general).toContain('required')
  })

  it('Internal buffer later than student deadline → rejected', () => {
    // Internal buffer is Nov 22, Student deadline is Nov 20
    const result = validateOrderDeadlines('2026-11-20T18:00', '2026-11-22T18:00')
    expect(result.isValid).toBe(false)
    expect(result.errors.internalDeadline).toContain('Internal writer buffer deadline must be earlier')
    expect(result.errors.general).toContain('Internal writer buffer deadline must be earlier')
  })

  it('Internal buffer equal to student deadline → rejected', () => {
    const exactSameTime = '2026-11-20T18:00'
    const result = validateOrderDeadlines(exactSameTime, exactSameTime)
    expect(result.isValid).toBe(false)
    expect(result.errors.internalDeadline).toContain('Internal writer buffer deadline must be earlier')
  })

  it('Invalid / non-parseable dates → rejected', () => {
    const result = validateOrderDeadlines('not-a-date', 'invalid-time')
    expect(result.isValid).toBe(false)
    expect(result.errors.customerDeadline).toContain('valid')
    expect(result.errors.internalDeadline).toContain('valid')
  })

  it('Valid dates (internal buffer earlier than student deadline) → accepted', () => {
    // Internal buffer is Nov 18, Student deadline is Nov 20
    const result = validateOrderDeadlines('2026-11-20T18:00', '2026-11-18T18:00')
    expect(result.isValid).toBe(true)
    expect(result.errors).toEqual({})
  })
})

describe('Order Allocation Workflow & Advance Payment Gating', () => {
  const customerTotalPaise = 200000 // ₹2,000
  const advancePercent = 50 // 50% = ₹1,000 (100000 paise)

  it('Order awaiting advance with 0 confirmed payments → allocation blocked', () => {
    const confirmedPaymentsPaise = 0
    const eligibility = checkAllocationEligibility(
      'awaiting_advance',
      customerTotalPaise,
      confirmedPaymentsPaise,
      advancePercent
    )

    expect(eligibility.canAllocate).toBe(false)
    expect(eligibility.requiredAdvancePaise).toBe(100000) // ₹1,000
    expect(eligibility.pendingAdvancePaise).toBe(100000)
    expect(eligibility.reason).toContain('Allocation blocked')
    expect(eligibility.reason).toContain('Awaiting Advance')
    expect(eligibility.reason).toContain('must be confirmed before writer allocation')
  })

  it('Order awaiting advance with partial/unverified payments → allocation blocked', () => {
    // Only ₹400 confirmed out of ₹1,000 required advance
    const confirmedPaymentsPaise = 40000
    const eligibility = checkAllocationEligibility(
      'awaiting_advance',
      customerTotalPaise,
      confirmedPaymentsPaise,
      advancePercent
    )

    expect(eligibility.canAllocate).toBe(false)
    expect(eligibility.pendingAdvancePaise).toBe(60000) // ₹600 pending
    expect(eligibility.reason).toContain('Pending: ₹600')
  })

  it('Advance confirmed (confirmed >= required advance) → allocation becomes available', () => {
    // Full 50% advance confirmed: ₹1,000 (100000 paise)
    const confirmedPaymentsPaise = 100000
    const eligibility = checkAllocationEligibility(
      'awaiting_advance',
      customerTotalPaise,
      confirmedPaymentsPaise,
      advancePercent
    )

    expect(eligibility.canAllocate).toBe(true)
    expect(eligibility.reason).toBeUndefined()
    expect(eligibility.pendingAdvancePaise).toBe(0)
  })

  it('Order in ready_to_allocate status → allocation is available', () => {
    const eligibility = checkAllocationEligibility(
      'ready_to_allocate',
      customerTotalPaise,
      100000,
      advancePercent
    )

    expect(eligibility.canAllocate).toBe(true)
  })

  it('Order cancelled → allocation blocked', () => {
    const eligibility = checkAllocationEligibility(
      'cancelled',
      customerTotalPaise,
      100000,
      advancePercent
    )

    expect(eligibility.canAllocate).toBe(false)
    expect(eligibility.reason).toContain('cancelled')
  })
})

describe('Server Actions Integration & Persistence Verification', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('createOrder rejects invalid deadlines BEFORE querying database or creating customer', async () => {
    const insertMock = vi.fn()
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: vi.fn().mockReturnValue({
          insert: insertMock,
          select: vi.fn().mockReturnThis(),
        }),
      }),
    }))

    const { createOrder } = await import('@/app/actions/orders')

    // Call with invalid dates (internal buffer later than customer deadline)
    const res = await createOrder({
      newCustomer: { name: 'Test Student', phone: '9999999999' },
      subject: 'Thermodynamics',
      pageCount: 20,
      customerRatePerPagePaise: 6000,
      customerDeadline: '2026-11-20T10:00:00',
      internalDeadline: '2026-11-22T10:00:00', // Invalid: later than customer deadline!
    })

    expect(res.success).toBe(false)
    expect(res.error).toContain('Internal writer buffer deadline must be earlier')
    // No database insertions must occur!
    expect(insertMock).not.toHaveBeenCalled()
  })

  it('createOrder rejects missing dates without partial customer records', async () => {
    const insertMock = vi.fn()
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: vi.fn().mockReturnValue({
          insert: insertMock,
          select: vi.fn().mockReturnThis(),
        }),
      }),
    }))

    const { createOrder } = await import('@/app/actions/orders')

    // Call with empty dates
    const res = await createOrder({
      newCustomer: { name: 'Test Student', phone: '9999999999' },
      subject: 'Thermodynamics',
      pageCount: 20,
      customerRatePerPagePaise: 6000,
      customerDeadline: '',
      internalDeadline: '',
    })

    expect(res.success).toBe(false)
    expect(res.error).toContain('required')
    // Verification: customer table was NOT touched
    expect(insertMock).not.toHaveBeenCalled()
  })

  it('allocateOrder blocks allocation when advance payment has not been confirmed', async () => {
    const updateMock = vi.fn()

    // 1. Mock authentication client & authenticated profile
    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@example.com' }),
    }))

    // 2. Mock Supabase server client with auth and database tables
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: {
              user: {
                id: 'admin-1',
                email: 'admin@example.com',
                role: 'authenticated',
              },
            },
            error: null,
          }),
        },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: 'admin-1', role: 'admin', full_name: 'Admin' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      order_code: 'AH-1001',
                      status: 'awaiting_advance',
                      page_count: 20,
                      customer_total: 120000, // ₹1,200 total, 50% advance = ₹600
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [], // 0 confirmed payments
                    error: null,
                  }),
                }),
              }),
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { allocateOrder } = await import('@/app/actions/orders')

    const res = await allocateOrder('order-1', 'writer-1', 3500)

    expect(res.success).toBe(false)
    expect(res.error).toContain('Allocation blocked')
    expect(res.error).toContain('Awaiting Advance')
    // No update on order performed
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('allocateOrder succeeds when advance payment is confirmed', async () => {
    const updateMock = vi.fn().mockReturnValue({
      eq: vi.fn().mockResolvedValue({ error: null }),
    })
    const insertHistoryMock = vi.fn().mockResolvedValue({ error: null })

    // 1. Mock authentication client & authenticated profile
    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@example.com' }),
    }))

    // 2. Mock Supabase server client with auth and database tables
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        auth: {
          getUser: vi.fn().mockResolvedValue({
            data: {
              user: {
                id: 'admin-1',
                email: 'admin@example.com',
                role: 'authenticated',
              },
            },
            error: null,
          }),
        },
        from: (table: string) => {
          if (table === 'profiles') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: 'admin-1', role: 'admin', full_name: 'Admin' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-1',
                      order_code: 'AH-1001',
                      status: 'awaiting_advance',
                      page_count: 20,
                      customer_total: 120000, // ₹1,200
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [{ amount: 60000, status: 'confirmed' }], // ₹600 confirmed = 50% advance!
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'writers') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: { display_name: 'Priyanka' },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'order_status_history') {
            return {
              insert: insertHistoryMock,
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { allocateOrder } = await import('@/app/actions/orders')

    const res = await allocateOrder('order-1', 'writer-1', 3500)

    expect(res.success).toBe(true)
    expect(updateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        writer_id: 'writer-1',
        writer_rate_per_page: 3500,
        writer_total: 70000, // 20 * 3500
        gross_commission: 50000, // 120000 - 70000
        status: 'allocated',
      })
    )
  })
})

describe('Phase 2 Payment Workflow, Partial Payments & Advance Breakdown', () => {
  const customerTotalPaise = 120000 // ₹1,200
  const advancePercent = 50 // 50% = ₹600 (60000 paise)

  it('New order with 0 payments: calculates full advance required and suggests advance amount', () => {
    const breakdown = computeOrderPaymentBreakdown(
      customerTotalPaise,
      [],
      advancePercent,
      'awaiting_advance'
    )

    expect(breakdown.customerTotalPaise).toBe(120000)
    expect(breakdown.requiredAdvancePaise).toBe(60000) // ₹600
    expect(breakdown.confirmedPaidPaise).toBe(0)
    expect(breakdown.claimedPendingPaise).toBe(0)
    expect(breakdown.outstandingAdvancePaise).toBe(60000) // ₹600 outstanding
    expect(breakdown.outstandingBalancePaise).toBe(120000) // ₹1,200 outstanding
    expect(breakdown.suggestedPaymentPaise).toBe(60000) // Prefills remaining advance!
    expect(breakdown.isAdvanceConfirmed).toBe(false)
    expect(breakdown.isFullyPaid).toBe(false)
  })

  it('Partial payment confirmed (₹200 of ₹600): prefills remaining outstanding advance (₹400)', () => {
    const payments = [
      { amount: 20000, status: 'confirmed' }, // ₹200 instalment confirmed
    ]
    const breakdown = computeOrderPaymentBreakdown(
      customerTotalPaise,
      payments,
      advancePercent,
      'awaiting_advance'
    )

    expect(breakdown.confirmedPaidPaise).toBe(20000) // ₹200 confirmed
    expect(breakdown.outstandingAdvancePaise).toBe(40000) // ₹400 remaining advance
    expect(breakdown.outstandingBalancePaise).toBe(100000) // ₹1,000 remaining total
    expect(breakdown.suggestedPaymentPaise).toBe(40000) // Prefills outstanding advance: ₹400!
    expect(breakdown.isAdvanceConfirmed).toBe(false)
  })

  it('Unverified claims (status = claimed) do NOT reduce outstanding advance or count as confirmed', () => {
    const payments = [
      { amount: 60000, status: 'claimed' }, // ₹600 claimed but NOT verified!
    ]
    const breakdown = computeOrderPaymentBreakdown(
      customerTotalPaise,
      payments,
      advancePercent,
      'awaiting_advance'
    )

    expect(breakdown.confirmedPaidPaise).toBe(0) // 0 confirmed!
    expect(breakdown.claimedPendingPaise).toBe(60000) // ₹600 pending verification
    expect(breakdown.outstandingAdvancePaise).toBe(60000) // Still ₹600 due!
    expect(breakdown.isAdvanceConfirmed).toBe(false) // Still unconfirmed!
  })

  it('Multiple instalments meeting advance (₹250 + ₹350 = ₹600): satisfies advance and suggests remaining balance', () => {
    const payments = [
      { amount: 25000, status: 'confirmed' }, // 1st instalment ₹250
      { amount: 35000, status: 'confirmed' }, // 2nd instalment ₹350
    ]
    const breakdown = computeOrderPaymentBreakdown(
      customerTotalPaise,
      payments,
      advancePercent,
      'ready_to_allocate'
    )

    expect(breakdown.confirmedPaidPaise).toBe(60000) // ₹600 total confirmed
    expect(breakdown.outstandingAdvancePaise).toBe(0) // Advance fulfilled!
    expect(breakdown.isAdvanceConfirmed).toBe(true)
    expect(breakdown.outstandingBalancePaise).toBe(60000) // ₹600 balance remains
    expect(breakdown.suggestedPaymentPaise).toBe(60000) // Now suggests remaining invoice balance!
  })

  it('Partial payment keeps allocation blocked; 2nd instalment unblocks allocation', () => {
    // 1st instalment of ₹200 (out of ₹600 required)
    const partial1 = checkAllocationEligibility(
      'awaiting_advance',
      customerTotalPaise,
      20000,
      advancePercent
    )
    expect(partial1.canAllocate).toBe(false)
    expect(partial1.pendingAdvancePaise).toBe(40000)
    expect(partial1.reason).toContain('Allocation blocked')

    // 2nd instalment brings total confirmed to ₹600
    const partial2 = checkAllocationEligibility(
      'awaiting_advance',
      customerTotalPaise,
      60000,
      advancePercent
    )
    expect(partial2.canAllocate).toBe(true)
    expect(partial2.pendingAdvancePaise).toBe(0)
  })

  it('recordPaymentClaim records claims with status "claimed" (unverified, never auto-confirmed)', async () => {
    let insertedRecord: any = null
    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: { id: 'order-1', order_code: 'AH-1001', customer_total: 120000 },
                    error: null,
                  }),
                }),
              }),
            }
          }
          if (table === 'customer_payments') {
            return {
              insert: (record: any) => {
                insertedRecord = record
                return {
                  select: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: { ...record, id: 'payment-1', order: { order_code: 'AH-1001' } },
                      error: null,
                    }),
                  }),
                }
              },
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
          }
        },
      }),
    }))

    const { recordPaymentClaim } = await import('@/app/actions/payments')

    const res = await recordPaymentClaim({
      orderId: 'order-1',
      amountPaise: 40000,
      method: 'upi',
      transactionReference: 'UTR12345678',
      notes: 'Partial advance instalment',
    })

    expect(res.success).toBe(true)
    expect(insertedRecord).toBeTruthy()
    // Verification: status MUST be 'claimed', never 'confirmed'!
    expect(insertedRecord.status).toBe('claimed')
    expect(insertedRecord.amount).toBe(40000)
    expect(insertedRecord.transaction_reference).toBe('UTR12345678')
  })
})

describe('Multi-Order Payment Scoping & Order Status Isolation Regression Tests', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  it('verifyPayment strictly isolates updates to the order associated with the specific payment claim (verifying AH-1003 leaves AH-1002 untouched in awaiting_advance)', async () => {
    // Orders in database:
    // AH-1002: Total ₹2,000, 50% advance = ₹1,000, 0 payments confirmed
    // AH-1003: Total ₹1,800, 50% advance = ₹900, 1 claim of ₹900 to be verified
    const orderUpdates: Array<{ orderId: string; status: string }> = []
    const paymentUpdates: Array<{ paymentId: string; status: string }> = []

    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Operations Manager' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@assignmenthelper.local' }),
    }))

    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'customer_payments') {
            return {
              select: (cols: string) => ({
                eq: (field: string, val: any) => {
                  // When querying payment by ID (e.g. payment 'pay-1003' associated with AH-1003)
                  if (field === 'id' && val === 'pay-1003') {
                    return {
                      single: vi.fn().mockResolvedValue({
                        data: {
                          id: 'pay-1003',
                          order_id: 'order-ah1003',
                          amount: 90000,
                          status: 'claimed',
                          order: {
                            id: 'order-ah1003',
                            order_code: 'AH-1003',
                            customer_total: 180000,
                            status: 'awaiting_advance',
                          },
                        },
                        error: null,
                      }),
                    }
                  }
                  // When querying confirmed payments for an order
                  if (field === 'order_id') {
                    return {
                      eq: (statusField: string, statusVal: string) => {
                        if (val === 'order-ah1003') {
                          // For AH-1003, it now has 90000 confirmed
                          return Promise.resolve({
                            data: [{ amount: 90000, status: 'confirmed' }],
                            error: null,
                          })
                        }
                        if (val === 'order-ah1002') {
                          // For AH-1002, strictly 0 confirmed payments!
                          return Promise.resolve({
                            data: [],
                            error: null,
                          })
                        }
                        return Promise.resolve({ data: [], error: null })
                      },
                    }
                  }
                  return { single: vi.fn().mockResolvedValue({ data: null, error: null }) }
                },
              }),
              update: (payload: any) => ({
                eq: (field: string, val: string) => {
                  paymentUpdates.push({ paymentId: val, status: payload.status })
                  return Promise.resolve({ error: null })
                },
              }),
            }
          }

          if (table === 'orders') {
            return {
              select: () => ({
                eq: (field: string, val: string) => {
                  if (val === 'order-ah1003') {
                    return {
                      single: vi.fn().mockResolvedValue({
                        data: {
                          id: 'order-ah1003',
                          order_code: 'AH-1003',
                          status: 'awaiting_advance',
                          customer_total: 180000,
                        },
                        error: null,
                      }),
                    }
                  }
                  if (val === 'order-ah1002') {
                    return {
                      single: vi.fn().mockResolvedValue({
                        data: {
                          id: 'order-ah1002',
                          order_code: 'AH-1002',
                          status: 'awaiting_advance',
                          customer_total: 200000,
                        },
                        error: null,
                      }),
                    }
                  }
                  return { single: vi.fn().mockResolvedValue({ data: null, error: null }) }
                },
              }),
              update: (payload: any) => ({
                eq: (field: string, val: string) => {
                  orderUpdates.push({ orderId: val, status: payload.status })
                  return Promise.resolve({ error: null })
                },
              }),
            }
          }

          if (table === 'order_status_history') {
            return {
              insert: vi.fn().mockResolvedValue({ error: null }),
            }
          }

          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { verifyPayment } = await import('@/app/actions/payments')

    // Manager verifies payment 'pay-1003' for AH-1003
    const res = await verifyPayment('pay-1003')

    expect(res.success).toBe(true)

    // Verification 1: Payment 'pay-1003' was confirmed
    expect(paymentUpdates).toContainEqual({ paymentId: 'pay-1003', status: 'confirmed' })

    // Verification 2: Order AH-1003 was updated to 'ready_to_allocate'
    expect(orderUpdates).toContainEqual({ orderId: 'order-ah1003', status: 'ready_to_allocate' })

    // Verification 3: CRITICAL ISOLATION CHECK: Order AH-1002 was NEVER updated!
    const ah1002Update = orderUpdates.find((u) => u.orderId === 'order-ah1002')
    expect(ah1002Update).toBeUndefined()
  })

  it('updateOrderStatus strictly prevents transitioning awaiting_advance to ready_to_allocate or allocated without confirmed payments', async () => {
    const updateOrderMock = vi.fn()

    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@assignmenthelper.local' }),
    }))

    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-ah1002',
                      status: 'awaiting_advance',
                      customer_total: 200000, // ₹2,000, requires ₹1,000 advance
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateOrderMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [], // 0 confirmed payments
                    error: null,
                  }),
                }),
              }),
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { updateOrderStatus } = await import('@/app/actions/orders')

    // Attempt to manually transition AH-1002 without advance payment
    const res = await updateOrderStatus('order-ah1002', 'ready_to_allocate')

    expect(res.success).toBe(false)
    expect(res.error).toContain('Cannot transition to ready_to_allocate')
    expect(res.error).toContain('Confirmed advance payment (₹0)')
    expect(updateOrderMock).not.toHaveBeenCalled()
  })

  it('updateOrderStatus strictly prevents transitioning to allocated without an assigned writer', async () => {
    const updateOrderMock = vi.fn()

    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@assignmenthelper.local' }),
    }))

    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'orders') {
            return {
              select: (cols: string) => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-ah1002',
                      status: 'ready_to_allocate',
                      customer_total: 200000,
                      writer_id: null, // No writer assigned!
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateOrderMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [{ amount: 100000, status: 'confirmed' }],
                    error: null,
                  }),
                }),
              }),
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { updateOrderStatus } = await import('@/app/actions/orders')

    const res = await updateOrderStatus('order-ah1002', 'allocated')

    expect(res.success).toBe(false)
    expect(res.error).toContain('Cannot transition order to "allocated" without assigning a writer')
    expect(updateOrderMock).not.toHaveBeenCalled()
  })

  it('allocateOrder blocks allocation when order is in ready_to_allocate but confirmed payments do NOT satisfy advance', async () => {
    const updateOrderMock = vi.fn()

    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@assignmenthelper.local' }),
    }))

    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-ah1002',
                      order_code: 'AH-1002',
                      status: 'ready_to_allocate',
                      customer_total: 200000, // ₹2,000 total, 50% advance = ₹1,000 (100000 paise)
                      page_count: 20,
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateOrderMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [{ amount: 40000, status: 'confirmed' }], // Only ₹400 confirmed!
                    error: null,
                  }),
                }),
              }),
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { allocateOrder } = await import('@/app/actions/orders')

    const res = await allocateOrder('order-ah1002', 'writer-1', 3500)

    expect(res.success).toBe(false)
    expect(res.error).toContain('Allocation blocked')
    expect(res.error).toContain('does not meet the required 50% advance')
    expect(updateOrderMock).not.toHaveBeenCalled()
  })

  it('allocateOrder blocks allocation when order is in awaiting_advance status', async () => {
    const updateOrderMock = vi.fn()

    vi.doMock('@/lib/auth', () => ({
      getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@assignmenthelper.local' }),
    }))

    vi.doMock('@/lib/supabase/server', () => ({
      createClient: vi.fn().mockResolvedValue({
        from: (table: string) => {
          if (table === 'orders') {
            return {
              select: () => ({
                eq: () => ({
                  single: vi.fn().mockResolvedValue({
                    data: {
                      id: 'order-ah1002',
                      order_code: 'AH-1002',
                      status: 'awaiting_advance',
                      customer_total: 200000,
                      page_count: 20,
                    },
                    error: null,
                  }),
                }),
              }),
              update: updateOrderMock,
            }
          }
          if (table === 'customer_payments') {
            return {
              select: () => ({
                eq: () => ({
                  eq: vi.fn().mockResolvedValue({
                    data: [], // 0 confirmed
                    error: null,
                  }),
                }),
              }),
            }
          }
          return {
            select: vi.fn().mockReturnThis(),
            eq: vi.fn().mockReturnThis(),
            single: vi.fn().mockResolvedValue({ data: null, error: null }),
          }
        },
      }),
    }))

    const { allocateOrder } = await import('@/app/actions/orders')

    const res = await allocateOrder('order-ah1002', 'writer-1', 3500)

    expect(res.success).toBe(false)
    expect(res.error).toContain('Allocation blocked')
    expect(res.error).toContain('Awaiting Advance')
    expect(updateOrderMock).not.toHaveBeenCalled()
  })

  it('Independent allocation eligibility: AH-1003 is allocatable, while AH-1002 remains strictly blocked', () => {
    // AH-1003 has full ₹900 advance confirmed on ₹1,800 invoice in ready_to_allocate
    const ah1003Eligibility = checkAllocationEligibility('ready_to_allocate', 180000, 90000, 50)
    expect(ah1003Eligibility.canAllocate).toBe(true)

    // AH-1002 has 0 advance confirmed on ₹2,000 invoice in awaiting_advance
    const ah1002Eligibility = checkAllocationEligibility('awaiting_advance', 200000, 0, 50)
    expect(ah1002Eligibility.canAllocate).toBe(false)
    expect(ah1002Eligibility.pendingAdvancePaise).toBe(100000)
    expect(ah1002Eligibility.reason).toContain('Allocation blocked')

    // AH-1002 even if in ready_to_allocate with 0 confirmed payments is blocked
    const ah1002ReadyWithoutPayment = checkAllocationEligibility('ready_to_allocate', 200000, 0, 50)
    expect(ah1002ReadyWithoutPayment.canAllocate).toBe(false)
    expect(ah1002ReadyWithoutPayment.reason).toContain('Allocation blocked')
  })
})

describe('AH-INTEGRATION-002: Configurable Advance Percentage & State Enforcement', () => {
  describe('getConfiguredAdvancePercentage helper', () => {
    it('returns configured 40% when setting is set to 40', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(true)
      expect(res.advancePercentage).toBe(40)
    })

    it('defaults to 50% when advance_percentage setting is genuinely absent (null/undefined)', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(true)
      expect(res.advancePercentage).toBe(50)
    })

    it('fails closed when database query returns an error (does NOT silently default to 50)', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database connection failed' } }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(false)
      expect(res.error).toContain('Failed to fetch advance percentage setting')
      expect(res.error).toContain('Database connection failed')
      expect(res.advancePercentage).toBeUndefined()
    })

    it('fails closed when stored percentage is negative', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { value: -10 }, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(false)
      expect(res.error).toContain('Invalid advance percentage in settings')
    })

    it('fails closed when stored percentage exceeds 100', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { value: 150 }, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(false)
      expect(res.error).toContain('Invalid advance percentage in settings')
    })

    it('fails closed when stored percentage is non-numeric or NaN', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { value: 'not-a-number' }, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(false)
      expect(res.error).toContain('Invalid advance percentage in settings')
    })

    it('fails closed when stored percentage is a numeric string (strict JSONB number contract)', async () => {
      const mockSupabase = {
        from: vi.fn().mockReturnValue({
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          maybeSingle: vi.fn().mockResolvedValue({ data: { value: '40' }, error: null }),
        }),
      }

      const res = await getConfiguredAdvancePercentage(mockSupabase)
      expect(res.success).toBe(false)
      expect(res.error).toContain('Invalid advance percentage in settings')
    })
  })

  describe('allocateOrder with configured 40% advance requirement', () => {
    beforeEach(() => {
      vi.resetModules()
    })

    it('blocks allocation when confirmed payment (₹700) is below 40% requirement (₹800 on ₹2,000 order)', async () => {
      const updateMock = vi.fn()

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Admin' }),
        getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@example.com' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                    single: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'profiles') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({ data: { id: 'admin-1', role: 'admin', full_name: 'Admin' }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'order-conf-40',
                        order_code: 'AH-2001',
                        status: 'awaiting_advance',
                        page_count: 20,
                        customer_total: 200000, // ₹2,000 total -> 40% = ₹800 (80000 paise)
                      },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            if (table === 'customer_payments') {
              return {
                select: () => ({
                  eq: () => ({
                    eq: vi.fn().mockResolvedValue({
                      data: [{ amount: 70000, status: 'confirmed' }], // ₹700 confirmed (< ₹800)
                      error: null,
                    }),
                  }),
                }),
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { allocateOrder } = await import('@/app/actions/orders')
      const res = await allocateOrder('order-conf-40', 'writer-1', 3500)

      expect(res.success).toBe(false)
      expect(res.error).toContain('Allocation blocked')
      expect(res.error).toContain('40% advance')
      expect(updateMock).not.toHaveBeenCalled()
    })

    it('succeeds allocation when confirmed payment (₹800) meets the 40% requirement', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      })
      const insertHistoryMock = vi.fn().mockResolvedValue({ error: null })

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Admin' }),
        getUser: vi.fn().mockResolvedValue({ id: 'admin-1', email: 'admin@example.com' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                    single: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'profiles') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({ data: { id: 'admin-1', role: 'admin', full_name: 'Admin' }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'order-conf-40',
                        order_code: 'AH-2001',
                        status: 'awaiting_advance',
                        page_count: 20,
                        customer_total: 200000, // ₹2,000 total -> 40% = ₹800
                      },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            if (table === 'customer_payments') {
              return {
                select: () => ({
                  eq: () => ({
                    eq: vi.fn().mockResolvedValue({
                      data: [{ amount: 80000, status: 'confirmed' }], // ₹800 confirmed (>= ₹800)
                      error: null,
                    }),
                  }),
                }),
              }
            }
            if (table === 'writers') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({ data: { display_name: 'Writer Pooja' }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'order_status_history') {
              return {
                insert: insertHistoryMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { allocateOrder } = await import('@/app/actions/orders')
      const res = await allocateOrder('order-conf-40', 'writer-1', 3500)

      expect(res.success).toBe(true)
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          writer_id: 'writer-1',
          writer_rate_per_page: 3500,
          status: 'allocated',
        })
      )
    })

    it('fails closed without state mutation when settings query returns database error', async () => {
      const updateMock = vi.fn()

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin', full_name: 'Admin' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'Settings table unreachable' } }),
                    single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Settings table unreachable' } }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: { id: 'order-1', status: 'awaiting_advance', customer_total: 200000 },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { allocateOrder } = await import('@/app/actions/orders')
      const res = await allocateOrder('order-1', 'writer-1', 3500)

      expect(res.success).toBe(false)
      expect(res.error).toContain('Failed to fetch advance percentage setting')
      expect(updateMock).not.toHaveBeenCalled()
    })
  })

  describe('updateOrderStatus with configured 40% advance requirement', () => {
    beforeEach(() => {
      vi.resetModules()
    })

    it('blocks transition to ready_to_allocate when confirmed payment (₹700) is below 40% advance requirement (₹800 on ₹2,000 order)', async () => {
      const updateMock = vi.fn()
      const insertHistoryMock = vi.fn()

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                    single: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'order-uos-40',
                        status: 'awaiting_advance',
                        customer_total: 200000, // ₹2,000 -> 40% = ₹800
                      },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            if (table === 'customer_payments') {
              return {
                select: () => ({
                  eq: () => ({
                    eq: vi.fn().mockResolvedValue({
                      data: [{ amount: 70000, status: 'confirmed' }], // ₹700 confirmed (< ₹800)
                      error: null,
                    }),
                  }),
                }),
              }
            }
            if (table === 'order_status_history') {
              return {
                insert: insertHistoryMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { updateOrderStatus } = await import('@/app/actions/orders')
      const res = await updateOrderStatus('order-uos-40', 'ready_to_allocate', 'Advancing status')

      expect(res.success).toBe(false)
      expect(res.error).toContain('Cannot transition to ready_to_allocate')
      expect(res.error).toContain('does not meet the required')
      expect(updateMock).not.toHaveBeenCalled()
      expect(insertHistoryMock).not.toHaveBeenCalled()
    })

    it('allows transition to ready_to_allocate when confirmed payment (₹800) meets the 40% advance requirement', async () => {
      const updateMock = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      })
      const insertHistoryMock = vi.fn().mockResolvedValue({ error: null })

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                    single: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'order-uos-40',
                        status: 'awaiting_advance',
                        customer_total: 200000, // ₹2,000 -> 40% = ₹800
                      },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            if (table === 'customer_payments') {
              return {
                select: () => ({
                  eq: () => ({
                    eq: vi.fn().mockResolvedValue({
                      data: [{ amount: 80000, status: 'confirmed' }], // ₹800 confirmed (>= ₹800)
                      error: null,
                    }),
                  }),
                }),
              }
            }
            if (table === 'order_status_history') {
              return {
                insert: insertHistoryMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { updateOrderStatus } = await import('@/app/actions/orders')
      const res = await updateOrderStatus('order-uos-40', 'ready_to_allocate', 'Advance verified at 40%')

      expect(res.success).toBe(true)
      expect(updateMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ready_to_allocate' })
      )
      expect(insertHistoryMock).toHaveBeenCalledWith(
        expect.objectContaining({
          order_id: 'order-uos-40',
          previous_status: 'awaiting_advance',
          new_status: 'ready_to_allocate',
        })
      )
    })

    it('fails closed without state mutation when settings query returns database error in updateOrderStatus', async () => {
      const updateMock = vi.fn()
      const insertHistoryMock = vi.fn()

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database connection failed' } }),
                    single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Database connection failed' } }),
                  }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: {
                        id: 'order-uos-40',
                        status: 'awaiting_advance',
                        customer_total: 200000,
                      },
                      error: null,
                    }),
                  }),
                }),
                update: updateMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { updateOrderStatus } = await import('@/app/actions/orders')
      const res = await updateOrderStatus('order-uos-40', 'ready_to_allocate', 'Advancing status')

      expect(res.success).toBe(false)
      expect(res.error).toContain('Failed to fetch advance percentage setting')
      expect(updateMock).not.toHaveBeenCalled()
      expect(insertHistoryMock).not.toHaveBeenCalled()
    })
  })

  describe('verifyPayment with configured 40% advance requirement', () => {
    beforeEach(() => {
      vi.resetModules()
    })

    it('transitions order to ready_to_allocate when payment meets configured 40% threshold', async () => {
      const updateOrderMock = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      })
      const insertHistoryMock = vi.fn().mockResolvedValue({ error: null })

      vi.doMock('@/lib/auth', () => ({
        getUserProfile: vi.fn().mockResolvedValue({ id: 'admin-1', role: 'admin' }),
      }))

      vi.doMock('@/lib/supabase/server', () => ({
        createClient: vi.fn().mockResolvedValue({
          from: (table: string) => {
            if (table === 'settings') {
              return {
                select: () => ({
                  eq: () => ({
                    maybeSingle: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                    single: vi.fn().mockResolvedValue({ data: { value: 40 }, error: null }),
                  }),
                }),
              }
            }
            if (table === 'customer_payments') {
              return {
                select: () => ({
                  eq: (field: string, val: string) => {
                    if (field === 'id') {
                      return {
                        single: vi.fn().mockResolvedValue({
                          data: { id: 'payment-1', order_id: 'order-vp-40', amount: 80000, status: 'claimed' },
                          error: null,
                        }),
                      }
                    }
                    if (field === 'order_id') {
                      return {
                        eq: vi.fn().mockResolvedValue({
                          data: [{ amount: 80000, status: 'confirmed' }], // 80000 paise = 40% of 200000
                          error: null,
                        }),
                      }
                    }
                    return {
                      single: vi.fn().mockResolvedValue({ data: null, error: null }),
                      eq: vi.fn().mockResolvedValue({ data: [], error: null }),
                    }
                  },
                }),
                update: () => ({
                  eq: vi.fn().mockResolvedValue({ error: null }),
                }),
              }
            }
            if (table === 'orders') {
              return {
                select: () => ({
                  eq: () => ({
                    single: vi.fn().mockResolvedValue({
                      data: { id: 'order-vp-40', status: 'awaiting_advance', customer_total: 200000 },
                      error: null,
                    }),
                  }),
                }),
                update: updateOrderMock,
              }
            }
            if (table === 'order_status_history') {
              return {
                insert: insertHistoryMock,
              }
            }
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({ data: null, error: null }),
            }
          },
        }),
      }))

      const { verifyPayment } = await import('@/app/actions/payments')
      const res = await verifyPayment('payment-1', 'Advance confirmed at 40%')

      expect(res.success).toBe(true)
      expect(updateOrderMock).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'ready_to_allocate' })
      )
    })
  })
})


