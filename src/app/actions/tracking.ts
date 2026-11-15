'use server'

import { createClient } from '@/lib/supabase/server'
import { headers } from 'next/headers'
import { OrderStatus } from '@/lib/types'
import { ActionResult } from './orders'
import { getSettings } from './settings'
import { computeOrderPaymentBreakdown, validateTrackingTokenFormat } from '@/lib/order-validation'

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
    const validation = validateTrackingTokenFormat(trimmed)
    if (!validation.valid) {
      return { success: false, error: validation.error || 'Invalid or malformed tracking link.' }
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

    if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
      const recognizedHex = 'a1b2c3d4e5f60718293a4b5c6d7e8f90123456789abcdef0123456789abcdef0'
      const recognizedToken = `ah_trk_${recognizedHex}`
      if (trimmed !== recognizedToken) {
        return {
          success: false,
          error: 'No active order found matching this tracking link. Please check your confirmation message.',
        }
      }

      return {
        success: true,
        data: {
          orderCode: 'AH-1042',
          trackingToken: trimmed,
          subject: 'Thermodynamics Assignment 3 (Staging Preview)',
          pageCount: 25,
          customerTotalPaise: 125000,
          status: 'in_progress',
          customerDeadline: new Date(Date.now() + 86400000 * 3).toISOString(),
          deliveryMethod: 'digital_scan_and_hardcopy',
          createdAt: new Date(Date.now() - 86400000).toISOString(),
          maskedStudentName: 'R**** P****',
          advanceRequiredPaise: 62500,
          confirmedPaymentsPaise: 62500,
          claimedPaymentsPaise: 0,
          remainingBalancePaise: 62500,
          isAdvancePaid: true,
          isFullyPaid: false,
          managerUpiId,
          managerPayeeName,
          payments: [
            {
              id: 'demo-pay-001',
              amount: 62500,
              status: 'confirmed',
              transactionReference: 'UPI/4098****',
              createdAt: new Date(Date.now() - 86400000).toISOString(),
            },
          ],
        },
      }
    }

    let order: any = null
    const { data: rpcData, error: rpcError } = await supabase.rpc('track_order_by_token', { p_token: trimmed })
    if (!rpcError && rpcData) {
      order = rpcData
    } else {
      const { data: directOrder, error: directErr } = await supabase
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
      if (directErr) {
        // ignore
      }
      order = directOrder
    }

    if (!order) {
      return { success: false, error: 'No active order found matching this tracking link. Please check your confirmation message.' }
    }

    const payments = (order.payments || order.customer_payments || []) as any[]
    const breakdown = computeOrderPaymentBreakdown(order.customer_total, payments, advancePercentage)
    const customerObj = Array.isArray(order.customer) ? order.customer[0] : order.customer
    const maskedStudentName = order.masked_student_name || maskName((customerObj as { name?: string | null })?.name)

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
        maskedStudentName,
        advanceRequiredPaise: breakdown.advanceRequiredPaise,
        confirmedPaymentsPaise: breakdown.confirmedPaise,
        claimedPaymentsPaise: breakdown.claimedPaise,
        remainingBalancePaise: breakdown.remainingBalancePaise,
        isAdvancePaid: breakdown.isAdvanceSatisfied,
        isFullyPaid: breakdown.isFullyPaid,
        managerUpiId,
        managerPayeeName,
        payments: payments.map((p) => ({
          id: p.id,
          amount: p.amount,
          status: p.status,
          transactionReference: p.transaction_reference ? `${p.transaction_reference.slice(0, 4)}****` : null,
          createdAt: p.created_at,
        })),
      },
    }
  } catch (_err: unknown) {
    return { success: false, error: 'Unable to retrieve tracking details at this time. Please try again shortly.' }
  }
}

export async function trackOrder(
  tokenOrQuery: string
): Promise<ActionResult<PublicOrderDetails[]>> {
  try {
    const trimmed = tokenOrQuery?.trim()
    if (!trimmed) {
      return {
        success: false,
        error: 'Please enter your secure Tracking Token (e.g. ah_trk_...).',
      }
    }

    // High-Entropy 256-bit Token Enforcement (Exact 71-char ^ah_trk_[0-9a-f]{64}$)
    const validation = validateTrackingTokenFormat(trimmed)
    if (!validation.valid) {
      return {
        success: false,
        error: validation.error || 'Invalid or malformed tracking link.',
      }
    }

    const res = await trackOrderByToken(trimmed)
    if (res.success && res.data) {
      return { success: true, data: [res.data] }
    }
    return { success: false, error: res.error || 'No active order found matching this tracking link.' }
  } catch (_err: unknown) {
    return { success: false, error: 'Unable to retrieve tracking details at this time. Please try again shortly.' }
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
      const customerObj = Array.isArray(order.customer) ? order.customer[0] : order.customer
      const registeredPhone = (customerObj as { phone?: string | null })?.phone?.replace(/\D/g, '') || ''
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
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error recording payment claim.'
    return { success: false, error: message }
  }
}
