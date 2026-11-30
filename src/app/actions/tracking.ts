'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { headers } from 'next/headers'
import { OrderStatus } from '@/lib/types'
import { ActionResult } from './orders'
import { getSettings } from './settings'
import { computeOrderPaymentBreakdown, validateTrackingTokenFormat } from '@/lib/order-validation'
import { validateFileMagicBytes } from '@/lib/file-validation'

export interface PublicOrderDetails {
  orderCode: string
  trackingToken?: string | null
  subject: string
  pageCount: number
  customerTotalPaise: number
  status: OrderStatus
  customerDeadline?: string | null
  deliveryMethod?: string | null
  deliveryAddress?: string | null
  deliveryNotes?: string | null
  deliveredAt?: string | null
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
    rejectionReason?: string | null
    hasReceipt?: boolean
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
          delivery_address,
          delivery_notes,
          delivered_at,
          created_at,
          customer:customers(name),
          customer_payments(id, amount, status, transaction_reference, proof_path, rejection_reason, created_at)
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
        deliveryAddress: order.delivery_address,
        deliveryNotes: order.delivery_notes,
        deliveredAt: order.delivered_at,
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
          rejectionReason: p.rejection_reason || null,
          hasReceipt: !!p.proof_path,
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

export async function uploadPaymentReceipt(
  formData: FormData
): Promise<ActionResult<{ storagePath: string; fileName: string }>> {
  try {
    const file = formData.get('file') as File | null
    const trackingToken = (formData.get('trackingToken') as string | null)?.trim()

    if (!file || !(file instanceof File)) {
      return { success: false, error: 'No valid receipt file provided.' }
    }

    // P0 Customer Authorization: Tracking token is MANDATORY. Order code is never accepted.
    if (!trackingToken) {
      return { success: false, error: 'A valid tracking link is required to upload a payment receipt.' }
    }

    const tokenValidation = validateTrackingTokenFormat(trackingToken)
    if (!tokenValidation.valid) {
      return { success: false, error: tokenValidation.error || 'Invalid or malformed tracking link.' }
    }

    // Validate file magic bytes, MIME whitelist, and size (<= 25MB)
    const validation = await validateFileMagicBytes(file, file.name)
    if (!validation.valid || !validation.detectedType || !validation.sanitizedFileName) {
      return { success: false, error: validation.error || 'Receipt validation failed.' }
    }

    // Restrict receipt uploads to PDF, JPG, PNG
    const allowedReceiptMimes = ['application/pdf', 'image/jpeg', 'image/png']
    if (!allowedReceiptMimes.includes(validation.detectedType)) {
      return { success: false, error: 'Only PDF, JPG, or PNG receipt files are permitted.' }
    }

    // Resolve order strictly by tracking_token BEFORE creating admin storage client
    const supabase = await createClient()
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, status')
      .eq('tracking_token', trackingToken)
      .maybeSingle()

    if (orderErr || !order) {
      return { success: false, error: 'Matching order not found for this tracking link.' }
    }

    // Upload using server-only administrative client into order-files bucket
    const receiptUuid = crypto.randomUUID()
    const storagePath = `${order.id}/receipt/${receiptUuid}_${validation.sanitizedFileName}`
    const admin = createAdminClient()
    const buffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await admin.storage
      .from('order-files')
      .upload(storagePath, buffer, {
        contentType: validation.detectedType,
        upsert: false,
      })

    if (uploadError) {
      return { success: false, error: `Receipt upload failed: ${uploadError.message}` }
    }

    return {
      success: true,
      data: {
        storagePath,
        fileName: validation.sanitizedFileName,
      },
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error uploading receipt.'
    return { success: false, error: msg }
  }
}

export async function submitCustomerPaymentClaim(input: {
  trackingToken: string
  amountPaise: number
  method?: string
  utrReference?: string
  receiptStoragePath?: string
  phoneLast4?: string
  notes?: string
}): Promise<ActionResult<{ paymentId: string }>> {
  try {
    const { trackingToken, amountPaise, method, utrReference, receiptStoragePath, phoneLast4, notes } = input

    // 1. Mandatory Tracking Token Authorization (Order code alone is forbidden)
    if (!trackingToken?.trim()) {
      return { success: false, error: 'A valid tracking link is required to submit a payment claim.' }
    }

    const tokenValidation = validateTrackingTokenFormat(trackingToken.trim())
    if (!tokenValidation.valid) {
      return { success: false, error: tokenValidation.error || 'Invalid or malformed tracking link.' }
    }

    if (!amountPaise || amountPaise <= 0) {
      return { success: false, error: 'Please enter a valid payment amount.' }
    }

    const cleanUtr = utrReference?.trim() ? utrReference.trim().toUpperCase() : null
    const hasUtr = !!(cleanUtr && cleanUtr.length >= 6)
    const hasReceipt = !!receiptStoragePath?.trim()

    // Rule: If both UTR and receipt are absent, route the claim for manual review
    let reviewTag = ''
    if (!hasUtr && !hasReceipt) {
      reviewTag = '[Manual Review Required: No UTR or receipt attached]'
    }

    const supabase = await createClient()

    // 2. Resolve order strictly by tracking_token
    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select('id, order_code, status, customer:customers(phone)')
      .eq('tracking_token', trackingToken.trim())
      .maybeSingle()

    if (orderErr || !order) {
      return { success: false, error: 'No active order found matching this tracking link.' }
    }

    // 3. Receipt-path integrity validation:
    // Must start with ${order.id}/receipt/
    // Must not contain directory traversal (/../, //, \)
    // Must not be already associated with another existing payment
    if (receiptStoragePath?.trim()) {
      const cleanPath = receiptStoragePath.trim()
      const expectedPrefix = `${order.id}/receipt/`
      if (!cleanPath.startsWith(expectedPrefix)) {
        return { success: false, error: 'Security violation: Receipt storage path does not belong to this order.' }
      }
      if (cleanPath.includes('..') || cleanPath.includes('//') || cleanPath.includes('\\')) {
        return { success: false, error: 'Security violation: Malformed receipt storage path.' }
      }

      // Check receipt reuse: Has this exact receipt already been claimed?
      const { data: existingReceipt } = await supabase
        .from('customer_payments')
        .select('id')
        .eq('proof_path', cleanPath)
        .maybeSingle()

      if (existingReceipt) {
        return { success: false, error: 'Security violation: This receipt has already been attached to an existing payment.' }
      }
    }

    // 4. Duplicate UTR Check
    if (cleanUtr) {
      const { data: duplicateConfirmed } = await supabase
        .from('customer_payments')
        .select('id, order_id')
        .eq('transaction_reference', cleanUtr)
        .eq('status', 'confirmed')
        .maybeSingle()

      if (duplicateConfirmed) {
        return {
          success: false,
          error: 'This transaction reference (UTR) has already been confirmed for an order. Duplicate claims are prohibited.',
        }
      }

      const { data: duplicatePending } = await supabase
        .from('customer_payments')
        .select('id, order_id')
        .eq('transaction_reference', cleanUtr)
        .eq('status', 'claimed')
        .maybeSingle()

      if (duplicatePending) {
        return {
          success: false,
          error: 'A payment claim with this transaction reference is currently awaiting manager verification.',
        }
      }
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

    // Combine notes with reviewTag if manual review needed
    const combinedNotes = [
      reviewTag,
      notes?.trim() ? `Student: ${notes.trim()}` : null,
      'Submitted via Customer Tracking Portal'
    ].filter(Boolean).join(' ')

    const allowedMethods = ['upi', 'bank_transfer', 'cash']
    const paymentMethod = method && allowedMethods.includes(method) ? method : 'upi'

    // Insert payment claim (strictly status: 'claimed' — requires manager confirmation)
    const { data: payment, error: payErr } = await supabase
      .from('customer_payments')
      .insert({
        order_id: order.id,
        amount: amountPaise,
        method: paymentMethod,
        status: 'claimed',
        transaction_reference: cleanUtr,
        proof_path: receiptStoragePath?.trim() || null,
        notes: combinedNotes,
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

export async function getCustomerReceiptSignedUrl(
  trackingToken: string,
  paymentId: string
): Promise<ActionResult<{ signedUrl: string }>> {
  try {
    const trimmed = trackingToken?.trim()
    if (!trimmed || !paymentId?.trim()) {
      return { success: false, error: 'Invalid tracking token or payment ID.' }
    }

    const supabase = await createClient()

    // 1. Verify tracking token owns this order and payment
    const { data: payment, error: pErr } = await supabase
      .from('customer_payments')
      .select('id, proof_path, order:orders(tracking_token)')
      .eq('id', paymentId)
      .single()

    if (pErr || !payment || !payment.proof_path) {
      return { success: false, error: 'Receipt not found.' }
    }

    const orderObj = Array.isArray(payment.order) ? payment.order[0] : payment.order
    if ((orderObj as { tracking_token?: string })?.tracking_token !== trimmed) {
      return { success: false, error: 'Unauthorized: Access to this receipt is forbidden.' }
    }

    // Generate signed URL via admin client (order-files is private)
    const admin = createAdminClient()
    const { data, error } = await admin.storage
      .from('order-files')
      .createSignedUrl(payment.proof_path, 300)

    if (error || !data?.signedUrl) {
      return { success: false, error: 'Failed to create secure receipt link.' }
    }

    return { success: true, data: { signedUrl: data.signedUrl } }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error generating receipt link.'
    return { success: false, error: message }
  }
}
