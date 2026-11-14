'use server'

import { createClient } from '@/lib/supabase/server'
import { getUserProfile } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { CustomerPayment, PaymentMethod } from '@/lib/types'
import { ActionResult } from './orders'
import { calculateAdvanceRequired } from '@/lib/currency'
import { getConfiguredAdvancePercentage } from '@/lib/order-validation'

export async function getPayments(params?: {
  status?: string
  orderId?: string
}): Promise<ActionResult<CustomerPayment[]>> {
  try {
    const supabase = await createClient()

    let query = supabase
      .from('customer_payments')
      .select(`
        *,
        order:orders(
          order_code,
          subject,
          customer_id,
          customer_total,
          customer:customers(name, phone)
        )
      `)
      .order('created_at', { ascending: false })

    if (params?.status && params.status !== 'all') {
      query = query.eq('status', params.status)
    }

    if (params?.orderId) {
      query = query.eq('order_id', params.orderId)
    }

    const { data, error } = await query

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    return { success: true, data: (data || []) as CustomerPayment[] }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch payments', data: [] }
  }
}

export async function recordPaymentClaim(input: {
  orderId: string
  amountPaise: number
  method: PaymentMethod
  transactionReference?: string
  notes?: string
}): Promise<ActionResult<CustomerPayment>> {
  try {
    const supabase = await createClient()

    // Validate that order exists
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, order_code, customer_total')
      .eq('id', input.orderId)
      .single()

    if (orderErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    if (input.amountPaise <= 0) {
      return { success: false, error: 'Payment amount must be greater than zero' }
    }

    const { data: payment, error } = await supabase
      .from('customer_payments')
      .insert({
        order_id: input.orderId,
        amount: input.amountPaise,
        method: input.method || 'upi',
        status: 'claimed', // Unverified by default!
        transaction_reference: input.transactionReference || null,
        notes: input.notes || null,
      })
      .select(`
        *,
        order:orders(order_code, subject)
      `)
      .single()

    if (error || !payment) {
      return { success: false, error: error?.message || 'Failed to record payment claim' }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/payments')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/finance')
    return { success: true, data: payment as CustomerPayment }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function verifyPayment(
  paymentId: string,
  notes?: string
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const profile = await getUserProfile()

    // Get payment and order details
    const { data: payment, error: pErr } = await supabase
      .from('customer_payments')
      .select('*, order:orders(*)')
      .eq('id', paymentId)
      .single()

    if (pErr || !payment) {
      return { success: false, error: 'Payment not found' }
    }

    const now = new Date().toISOString()

    const { error: updateErr } = await supabase
      .from('customer_payments')
      .update({
        status: 'confirmed',
        confirmed_by: profile?.id || null,
        confirmed_at: now,
        received_at: now,
        notes: notes ? (payment.notes ? `${payment.notes}\n${notes}` : notes) : payment.notes,
      })
      .eq('id', paymentId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    // Check if order advance threshold is now met for the specific associated order
    const targetOrderId = payment.order_id || (payment.order && payment.order.id)
    if (targetOrderId) {
      const { data: order, error: orderErr } = await supabase
        .from('orders')
        .select('id, order_code, status, customer_total')
        .eq('id', targetOrderId)
        .single()

      if (order && !orderErr && order.status === 'awaiting_advance') {
        const advanceRes = await getConfiguredAdvancePercentage(supabase)
        if (!advanceRes.success) {
          return { success: false, error: advanceRes.error }
        }
        const advancePercentage = advanceRes.advancePercentage!

        // Sum all confirmed payments strictly for this order
        const { data: confirmedPayments, error: cpErr } = await supabase
          .from('customer_payments')
          .select('amount')
          .eq('order_id', order.id)
          .eq('status', 'confirmed')

        if (cpErr) {
          return { success: false, error: cpErr.message }
        }

        const totalConfirmed = (confirmedPayments || []).reduce((sum: number, p: any) => sum + (p.amount || 0), 0)
        const requiredAdvance = calculateAdvanceRequired(order.customer_total, advancePercentage)

        if (totalConfirmed >= requiredAdvance) {
          const { error: orderUpdateErr } = await supabase
            .from('orders')
            .update({ status: 'ready_to_allocate' })
            .eq('id', order.id)

          if (orderUpdateErr) {
            return { success: false, error: orderUpdateErr.message }
          }

          await supabase.from('order_status_history').insert({
            order_id: order.id,
            previous_status: 'awaiting_advance',
            new_status: 'ready_to_allocate',
            changed_by: profile?.id || null,
            note: `Advance payment verified (${totalConfirmed / 100} INR). Ready for allocation.`,
          })
        }
      }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/payments')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function rejectPayment(
  paymentId: string,
  rejectionReason?: string
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const profile = await getUserProfile()

    const { data: currentPayment } = await supabase
      .from('customer_payments')
      .select('notes')
      .eq('id', paymentId)
      .single()

    const reasonNote = rejectionReason ? `[Rejected: ${rejectionReason}]` : '[Rejected by manager]'
    const updatedNotes = currentPayment?.notes ? `${currentPayment.notes} ${reasonNote}` : reasonNote

    const { error } = await supabase
      .from('customer_payments')
      .update({
        status: 'rejected',
        confirmed_by: profile?.id || null,
        confirmed_at: new Date().toISOString(),
        notes: updatedNotes,
      })
      .eq('id', paymentId)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/payments')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function getOrderPaymentSummary(orderId: string): Promise<ActionResult<{
  customerTotal: number // paise
  advanceRequired: number // paise
  confirmedPaid: number // paise
  claimedUnverified: number // paise
  remainingBalance: number // paise
  isAdvancePaid: boolean
  isFullyPaid: boolean
}>> {
  try {
    const supabase = await createClient()

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('customer_total')
      .eq('id', orderId)
      .single()

    if (orderErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    const { data: payments } = await supabase
      .from('customer_payments')
      .select('amount, status')
      .eq('order_id', orderId)

    const confirmedPaid = (payments || [])
      .filter((p) => p.status === 'confirmed')
      .reduce((sum, p) => sum + p.amount, 0)

    const claimedUnverified = (payments || [])
      .filter((p) => p.status === 'claimed')
      .reduce((sum, p) => sum + p.amount, 0)

    const advanceRequired = calculateAdvanceRequired(order.customer_total, 50)
    const remainingBalance = Math.max(0, order.customer_total - confirmedPaid)

    return {
      success: true,
      data: {
        customerTotal: order.customer_total,
        advanceRequired,
        confirmedPaid,
        claimedUnverified,
        remainingBalance,
        isAdvancePaid: confirmedPaid >= advanceRequired,
        isFullyPaid: confirmedPaid >= order.customer_total,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

