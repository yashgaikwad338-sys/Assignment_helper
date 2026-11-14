'use server'

import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'
import { OrderStatus } from '@/lib/types'
import { ActionResult } from './orders'
import { getSettings } from './settings'
import { computeOrderPaymentBreakdown } from '@/lib/order-validation'

export interface PublicOrderDetails {
  orderCode: string
  trackingToken?: string | null
  subject: string
  pageCount: number
  customerTotalPaise: number
  status: OrderStatus
  customerDeadline?: string | null
  deliveryMethod?: string | null
  createdAt: string
  maskedStudentName: string
  // Financial breakdown
  advanceRequiredPaise: number
  confirmedPaymentsPaise: number
  claimedPaymentsPaise: number
  remainingBalancePaise: number
  isAdvancePaid: boolean
  isFullyPaid: boolean
  // Payment info
  managerUpiId: string
  managerPayeeName: string
  payments: Array<{
    id: string
    amount: number
    status: string
    transactionReference?: string | null
    createdAt: string
  }>
}

// In-memory sliding window rate limiter keyed by Client Source IP
const ipRateLimiter = new Map<string, { count: number; resetAt: number }>()

async function getClientIp(): Promise<string> {
  try {
    const h = await headers()
    const forwarded = h.get('x-forwarded-for')
    if (forwarded) {
      const firstIp = forwarded.split(',')[0].trim()
      if (firstIp && /^[0-9a-fA-F.:]+$/.test(firstIp)) {
        return firstIp
      }
    }
    const realIp = h.get('x-real-ip')
    if (realIp && /^[0-9a-fA-F.:]+$/.test(realIp)) {
      return realIp
    }
  } catch {
    // In test or non-request contexts
  }
  return 'default_client_ip'
}

function checkRateLimit(ip: string): boolean {
  const now = Date.now()
  const record = ipRateLimiter.get(ip)
  if (!record || now > record.resetAt) {
    ipRateLimiter.set(ip, { count: 1, resetAt: now + 60000 })
    return true
  }
  if (record.count >= 25) {
    return false // Max 25 queries per minute per IP across all token guesses
  }
  record.count++
  return true
}

function maskName(name?: string | null): string {
  if (!name || !name.trim()) return 'Student'
  return name
    .trim()
    .split(/\s+/)
    .map((part) => (part.length <= 1 ? part : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
    .join(' ')
}

// P0 Cryptographically Unguessable Tokenized Tracking
export async function trackOrderByToken(token: string): Promise<ActionResult<PublicOrderDetails>> {
  try {
    const trimmed = token?.trim()
    if (!trimmed || !trimmed.startsWith('ah_trk_') || trimmed.length < 24) {
      return { success: false, error: 'Invalid or malformed tracking link.' }
    }

    // Source-based rate limiting: attacker cannot guess tokens independently
    const clientIp = await getClientIp()
    if (!checkRateLimit(clientIp)) {
      return { success: false, error: 'Too many tracking requests from your IP. Please wait a minute.' }
    }

    const supabase = await createClient()
    const settingsRes = await getSettings()
    const advancePercentage = settingsRes.data?.advancePercentage ?? 50
    const managerUpiId = settingsRes.data?.managerUpi.upi_id ?? 'manager.assignments@okhdfcbank'
    const managerPayeeName = settingsRes.data?.managerUpi.payee_name ?? 'Assignment Helper Pune'

    const { data: order, error } = await supabase
      .from('orders')
      .select(`
        id,
        order_code,
        tracking_token,
        subject,
        page_count,
        customer_total,
        status,
        customer_deadline,
        delivery_method,
        created_at,
        customer:customers(name),
        customer_payments(id, amount, status, transaction_reference, created_at)
      `)
      .eq('tracking_token', trimmed)
      .single()

    if (error || !order) {
      return { success: false, error: 'Order not found or tracking link expired.' }
    }

    const payments = (order.customer_payments || []) as any[]
    const breakdown = computeOrderPaymentBreakdown(order.customer_total, payments, advancePercentage)

    return {
      success: true,
      data: {
        orderCode: order.order_code,
        trackingToken: order.tracking_token,
        subject: order.subject,
        pageCount: order.page_count,
        customerTotalPaise: order.customer_total,
        status: order.status as OrderStatus,
        customerDeadline: order.customer_deadline,
        deliveryMethod: order.delivery_method,
        createdAt: order.created_at,
        maskedStudentName: maskName(order.customer?.name),
        advanceRequiredPaise: breakdown.advanceRequiredPaise,
        confirmedPaymentsPaise: breakdown.confirmedPaise,
        claimedPaymentsPaise: breakdown.claimedPaise,
        remainingBalancePaise: breakdown.remainingBalancePaise,
        isAdvancePaid: breakdown.isAdvanceSatisfied,
        isFullyPaid: breakdown.isFullyPaid,
        managerUpiId,
        managerPayeeName,
        payments: payments.map((p: any) => ({
          id: p.id,
          amount: p.amount,
          status: p.status,
          transactionReference: p.transaction_reference ? `${p.transaction_reference.slice(0, 4)}****` : null,
          createdAt: p.created_at,
        })),
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to retrieve order tracking.' }
  }
}

export async function trackOrder(
  query: string,
  phoneVerification?: string
): Promise<ActionResult<PublicOrderDetails[]>> {
  try {
    const trimmed = query?.trim()
    if (!trimmed) {
      return {
        success: false,
        error: 'Please enter your Order Code (e.g. AH-1001) or 10-digit Phone Number.',
      }
    }

    // Direct token redirect if token passed as query
    if (trimmed.startsWith('ah_trk_')) {
      const res = await trackOrderByToken(trimmed)
      if (res.success && res.data) {
        return { success: true, data: [res.data] }
      }
      return { success: false, error: res.error }
    }

    // Source IP rate limiting check
    const clientIp = await getClientIp()
    if (!checkRateLimit(clientIp)) {
      return {
        success: false,
        error: 'Too many search requests from your IP. Please wait a minute before trying again.',
      }
    }

    const supabase = await createClient()
    const settingsRes = await getSettings()
    const advancePercentage = settingsRes.data?.advancePercentage ?? 50
    const managerUpiId = settingsRes.data?.managerUpi.upi_id ?? 'manager.assignments@okhdfcbank'
    const managerPayeeName = settingsRes.data?.managerUpi.payee_name ?? 'Assignment Helper Pune'

    const isOrderCode = trimmed.toUpperCase().startsWith('AH-') || /^[A-Z]{2,4}-\d+$/i.test(trimmed)

    let queryBuilder = supabase
      .from('orders')
      .select(`
        id,
        order_code,
        tracking_token,
        subject,
        page_count,
        customer_total,
        status,
        customer_deadline,
        delivery_method,
        created_at,
        customer:customers(name, phone),
        customer_payments(id, amount, status, transaction_reference, created_at)
      `)

    if (isOrderCode) {
      queryBuilder = queryBuilder.ilike('order_code', trimmed)
    } else {
      const cleanPhone = trimmed.replace(/\D/g, '')
      if (cleanPhone.length < 10) {
        return {
          success: false,
          error: 'Please enter a full 10-digit mobile number or an Order Code (e.g. AH-1001).',
        }
      }
      queryBuilder = queryBuilder.eq('customer.phone', cleanPhone)
    }

    const { data: rows, error } = await queryBuilder

    if (error) {
      return { success: false, error: `Search error: ${error.message}` }
    }

    if (!rows || rows.length === 0) {
      return {
        success: false,
        error: `No active order found matching "${trimmed}". Please check your details.`,
      }
    }

    // Secondary phone verification for Order Code lookup
    if (isOrderCode && phoneVerification?.trim()) {
      const cleanVerify = phoneVerification.replace(/\D/g, '')
      const matched = rows.filter((r: any) => {
        const custPhone = r.customer?.phone?.replace(/\D/g, '') || ''
        return custPhone.endsWith(cleanVerify) || custPhone === cleanVerify
      })

      if (matched.length === 0) {
        return {
          success: false,
          error: 'Phone verification mismatch. Please enter the phone number registered with this order.',
        }
      }
    }

    const results: PublicOrderDetails[] = rows.map((r: any) => {
      const payments = (r.customer_payments || []) as any[]
      const breakdown = computeOrderPaymentBreakdown(r.customer_total, payments, advancePercentage)

      return {
        orderCode: r.order_code,
        trackingToken: r.tracking_token,
        subject: r.subject,
        pageCount: r.page_count,
        customerTotalPaise: r.customer_total,
        status: r.status as OrderStatus,
        customerDeadline: r.customer_deadline,
        deliveryMethod: r.delivery_method,
        createdAt: r.created_at,
        maskedStudentName: maskName(r.customer?.name),
        advanceRequiredPaise: breakdown.advanceRequiredPaise,
        confirmedPaymentsPaise: breakdown.confirmedPaise,
        claimedPaymentsPaise: breakdown.claimedPaise,
        remainingBalancePaise: breakdown.remainingBalancePaise,
        isAdvancePaid: breakdown.isAdvanceSatisfied,
        isFullyPaid: breakdown.isFullyPaid,
        managerUpiId,
        managerPayeeName,
        payments: payments.map((p: any) => ({
          id: p.id,
          amount: p.amount,
          status: p.status,
          transactionReference: p.transaction_reference ? `${p.transaction_reference.slice(0, 4)}****` : null,
          createdAt: p.created_at,
        })),
      }
    })

    return { success: true, data: results }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to search order.' }
  }
}

export async function submitCustomerPaymentClaim(input: {
  orderCode: string
  amountPaise: number
  utrReference: string
  phoneLast4?: string
  notes?: string
}): Promise<ActionResult<{ paymentId: string }>> {
  try {
    const { orderCode, amountPaise, utrReference, phoneLast4, notes } = input

    if (!orderCode?.trim()) {
      return { success: false, error: 'Order code is required.' }
    }

    if (!amountPaise || amountPaise <= 0) {
      return { success: false, error: 'Please enter a valid payment amount.' }
    }

    const cleanUtr = utrReference?.trim()
    if (!cleanUtr || cleanUtr.length < 6) {
      return {
        success: false,
        error: 'Please enter a valid 12-digit UPI UTR / transaction reference number.',
      }
    }

    const supabase = await createClient()

    // 1. P1 Duplicate UTR Check: Check if UTR is already confirmed across ANY order
    const { data: duplicateConfirmed } = await supabase
      .from('customer_payments')
      .select('id, order_id')
      .eq('transaction_reference', cleanUtr)
      .eq('status', 'confirmed')
      .maybeSingle()

    if (duplicateConfirmed) {
      return {
        success: false,
        error: 'This UPI transaction reference has already been verified and confirmed. Duplicate claims are not allowed.',
      }
    }

    // 2. Check if UTR is already pending review across ANY order
    const { data: duplicatePending } = await supabase
      .from('customer_payments')
      .select('id, order_id')
      .eq('transaction_reference', cleanUtr)
      .eq('status', 'claimed')
      .maybeSingle()

    if (duplicatePending) {
      return {
        success: false,
        error: 'A payment claim with this transaction reference has already been submitted and is currently awaiting manager verification.',
      }
    }

    // 3. Find order
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select(`
        id,
        order_code,
        status,
        customer:customers(phone)
      `)
      .ilike('order_code', orderCode.trim())
      .single()

    if (orderErr || !order) {
      return { success: false, error: `Order ${orderCode} not found.` }
    }

    // Phone verification if provided
    if (phoneLast4?.trim()) {
      const cleanLast4 = phoneLast4.replace(/\D/g, '')
      const registeredPhone = (order.customer as any)?.phone?.replace(/\D/g, '') || ''
      if (cleanLast4.length >= 4 && !registeredPhone.endsWith(cleanLast4)) {
        return {
          success: false,
          error: 'Verification failed: Phone number digits do not match order records.',
        }
      }
    }

    // Insert payment claim (strictly status: 'claimed' — requires manager confirmation)
    const { data: payment, error: payErr } = await supabase
      .from('customer_payments')
      .insert({
        order_id: order.id,
        amount: amountPaise,
        method: 'upi',
        status: 'claimed',
        transaction_reference: cleanUtr,
        notes: notes ? `Student Submitted Claim: ${notes.trim()}` : 'Submitted via Public Tracking Portal',
      })
      .select('id')
      .single()

    if (payErr || !payment) {
      return { success: false, error: `Failed to record payment: ${payErr?.message}` }
    }

    return { success: true, data: { paymentId: payment.id } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error recording payment claim.' }
  }
}
