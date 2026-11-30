'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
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
        transaction_reference: input.transactionReference ? input.transactionReference.trim().toUpperCase() : null,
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

    // Release Safeguard: Atomic verification with row-level locking & caller authentication is MANDATORY.
    // Sequential fallback is strictly removed: fail closed on RPC error.
    const { data: _rpcData, error: rpcErr } = await supabase.rpc('verify_payment_claim_atomic', {
      p_payment_id: paymentId,
      p_notes: notes || null,
    })

    if (rpcErr) {
      return {
        success: false,
        error: `Payment verification failed: ${rpcErr.message || 'Atomic verification error'}`,
      }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/payments')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Payment verification failed' }
  }
}

export async function rejectPayment(
  paymentId: string,
  rejectionReason: string
): Promise<ActionResult<void>> {
  try {
    if (!rejectionReason || !rejectionReason.trim()) {
      return { success: false, error: 'A specific rejection reason is mandatory when declining a payment claim.' }
    }

    const supabase = await createClient()
    const profile = await getUserProfile()

    const { data: currentPayment } = await supabase
      .from('customer_payments')
      .select('notes, status')
      .eq('id', paymentId)
      .single()

    if (!currentPayment) {
      return { success: false, error: 'Payment not found.' }
    }

    const trimmedReason = rejectionReason.trim()
    const reasonNote = `[Rejected: ${trimmedReason}]`
    const updatedNotes = currentPayment?.notes ? `${currentPayment.notes} ${reasonNote}` : reasonNote

    const { error } = await supabase
      .from('customer_payments')
      .update({
        status: 'rejected',
        rejection_reason: trimmedReason,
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

export async function getPaymentReceiptSignedUrl(
  paymentId: string
): Promise<ActionResult<{ signedUrl: string }>> {
  try {
    const profile = await getUserProfile()
    if (!profile || profile.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Admin privileges required.' }
    }

    const supabase = await createClient()
    const { data: payment, error: pErr } = await supabase
      .from('customer_payments')
      .select('id, proof_path')
      .eq('id', paymentId)
      .single()

    if (pErr || !payment || !payment.proof_path) {
      return { success: false, error: 'Receipt not found for this payment.' }
    }

    const admin = createAdminClient()
    const { data, error } = await admin.storage
      .from('order-files')
      .createSignedUrl(payment.proof_path, 300)

    if (error || !data?.signedUrl) {
      return { success: false, error: 'Failed to generate receipt signed URL.' }
    }

    return { success: true, data: { signedUrl: data.signedUrl } }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error generating receipt URL.'
    return { success: false, error: message }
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

