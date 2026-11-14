'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { WriterPayout, OrderStatus } from '@/lib/types'
import { ActionResult } from './orders'
import { calculateGrossCommission } from '@/lib/currency'

export interface FinancialMetrics {
  bookedCustomerRevenue: number // paise
  bookedWriterCost: number // paise
  bookedGrossCommission: number // paise
  bookedMarginPercentage: number
  confirmedCustomerReceipts: number // paise
  paidWriterPayouts: number // paise
  realizedCashMargin: number // paise
  realizedMarginPercentage: number
  pendingCustomerReceivables: number // paise (customer total minus confirmed paid)
  claimedUnverifiedCustomerReceipts: number // paise (money claimed by customer but unverified)
  pendingWriterPayouts: number // paise
}

export async function getFinancialMetrics(): Promise<ActionResult<FinancialMetrics>> {
  try {
    const supabase = await createClient()

    // 1. Fetch non-cancelled orders for Booked Gross Commission
    const { data: orders, error: ordersErr } = await supabase
      .from('orders')
      .select('id, customer_total, writer_total, gross_commission, status')
      .not('status', 'eq', 'cancelled')

    if (ordersErr) {
      return { success: false, error: ordersErr.message }
    }

    // 2. Fetch customer payments
    const { data: payments, error: paymentsErr } = await supabase
      .from('customer_payments')
      .select('amount, status, order_id')

    if (paymentsErr) {
      return { success: false, error: paymentsErr.message }
    }

    // 3. Fetch writer payouts
    const { data: payouts, error: payoutsErr } = await supabase
      .from('writer_payouts')
      .select('amount, status')

    if (payoutsErr) {
      return { success: false, error: payoutsErr.message }
    }

    // Calculations
    let bookedCustomerRevenue = 0
    let bookedWriterCost = 0

    ;(orders || []).forEach((o) => {
      bookedCustomerRevenue += o.customer_total || 0
      bookedWriterCost += o.writer_total || 0
    })

    const bookedGrossCommission = calculateGrossCommission(bookedCustomerRevenue, bookedWriterCost)
    const bookedMarginPercentage =
      bookedCustomerRevenue > 0
        ? Math.round((bookedGrossCommission / bookedCustomerRevenue) * 100)
        : 0

    // Receipts: Only 'confirmed' status counts as realized receipts
    let confirmedCustomerReceipts = 0
    let claimedUnverifiedCustomerReceipts = 0

    ;(payments || []).forEach((p) => {
      if (p.status === 'confirmed') {
        confirmedCustomerReceipts += p.amount || 0
      } else if (p.status === 'claimed') {
        claimedUnverifiedCustomerReceipts += p.amount || 0
      }
    })

    // Payouts: Only 'paid' status counts as actual payouts made
    let paidWriterPayouts = 0
    let pendingWriterPayouts = 0

    ;(payouts || []).forEach((p) => {
      if (p.status === 'paid') {
        paidWriterPayouts += p.amount || 0
      } else if (p.status === 'pending') {
        pendingWriterPayouts += p.amount || 0
      }
    })

    const realizedCashMargin = confirmedCustomerReceipts - paidWriterPayouts
    const realizedMarginPercentage =
      confirmedCustomerReceipts > 0
        ? Math.round((realizedCashMargin / confirmedCustomerReceipts) * 100)
        : 0

    // Pending customer receivables = booked customer revenue minus confirmed customer receipts
    const pendingCustomerReceivables = Math.max(0, bookedCustomerRevenue - confirmedCustomerReceipts)

    return {
      success: true,
      data: {
        bookedCustomerRevenue,
        bookedWriterCost,
        bookedGrossCommission,
        bookedMarginPercentage,
        confirmedCustomerReceipts,
        paidWriterPayouts,
        realizedCashMargin,
        realizedMarginPercentage,
        pendingCustomerReceivables,
        claimedUnverifiedCustomerReceipts,
        pendingWriterPayouts,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch financial metrics' }
  }
}

export async function getPayouts(params?: {
  status?: string
  writerId?: string
}): Promise<ActionResult<WriterPayout[]>> {
  try {
    const supabase = await createClient()

    let query = supabase
      .from('writer_payouts')
      .select(`
        *,
        writer:writers(display_name, phone),
        order:orders(order_code, subject, status)
      `)
      .order('created_at', { ascending: false })

    if (params?.status && params.status !== 'all') {
      query = query.eq('status', params.status)
    }

    if (params?.writerId) {
      query = query.eq('writer_id', params.writerId)
    }

    const { data, error } = await query

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    return { success: true, data: (data || []) as WriterPayout[] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch writer payouts', data: [] }
  }
}

// Allowed statuses for Quality Check / Delivery required before recording writer payout
const QC_APPROVED_STATUSES: OrderStatus[] = [
  'quality_check',
  'ready_for_delivery',
  'delivered',
  'completed',
]

export async function createWriterPayout(input: {
  orderId: string
  writerId: string
  amountPaise: number
  notes?: string
}): Promise<ActionResult<WriterPayout>> {
  try {
    const supabase = await createClient()

    // Validate that order has passed Quality Check
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, order_code, status, writer_id, writer_total')
      .eq('id', input.orderId)
      .single()

    if (orderErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    if (!QC_APPROVED_STATUSES.includes(order.status as OrderStatus)) {
      return {
        success: false,
        error: `Quality Check approval required. Current order status is "${order.status}". Writer payouts can only be scheduled once order reaches Quality Check, Ready for Delivery, Delivered, or Completed.`,
      }
    }

    if (order.writer_id !== input.writerId) {
      return { success: false, error: 'Writer does not match the allocated writer for this order' }
    }

    // Check if payout already exists for this order
    const { data: existingPayout } = await supabase
      .from('writer_payouts')
      .select('id, status')
      .eq('order_id', input.orderId)
      .maybeSingle()

    if (existingPayout) {
      return {
        success: false,
        error: `A payout record already exists for order ${order.order_code} (Status: ${existingPayout.status})`,
      }
    }

    const { data: payout, error } = await supabase
      .from('writer_payouts')
      .insert({
        writer_id: input.writerId,
        order_id: input.orderId,
        amount: input.amountPaise,
        status: 'pending',
        notes: input.notes || null,
      })
      .select(`
        *,
        writer:writers(display_name),
        order:orders(order_code, subject, status)
      `)
      .single()

    if (error || !payout) {
      return { success: false, error: error?.message || 'Failed to create writer payout' }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/finance')
    revalidatePath('/admin/writers')
    return { success: true, data: payout as WriterPayout }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function markPayoutPaid(
  payoutId: string,
  input: {
    paymentMethod: string
    paymentReference: string
    notes?: string
  }
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()

    const { data: currentPayout } = await supabase
      .from('writer_payouts')
      .select('notes')
      .eq('id', payoutId)
      .single()

    const combinedNotes = input.notes
      ? currentPayout?.notes
        ? `${currentPayout.notes}\n${input.notes}`
        : input.notes
      : currentPayout?.notes

    const { error } = await supabase
      .from('writer_payouts')
      .update({
        status: 'paid',
        paid_at: new Date().toISOString(),
        payment_method: input.paymentMethod || 'upi',
        payment_reference: input.paymentReference,
        notes: combinedNotes,
      })
      .eq('id', payoutId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/finance')
    revalidatePath('/admin/writers')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

