'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUserProfile } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { randomBytes } from 'crypto'
import { Order, OrderStatus, OrderStatusHistory, Enquiry, OrderFile, EnquiryAttachment, DeliveryMethod } from '@/lib/types'
import { validateFileMagicBytes } from '@/lib/file-validation'
import {
  calculateCustomerTotal,
  calculateWriterTotal,
  calculateGrossCommission,
  calculateAdvanceRequired,
} from '@/lib/currency'
import {
  validateOrderDeadlines,
  checkAllocationEligibility,
  getConfiguredAdvancePercentage,
} from '@/lib/order-validation'

export interface ActionResult<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

async function getNextOrderCode(supabase: any): Promise<string> {
  // Fetch configured order prefix from settings table (defaults to 'AH')
  let prefix = 'AH'
  try {
    const { data: prefixSetting } = await supabase
      .from('settings')
      .select('value')
      .eq('key', 'order_code_prefix')
      .maybeSingle()
    if (prefixSetting?.value) {
      prefix = typeof prefixSetting.value === 'string' ? prefixSetting.value : String(prefixSetting.value)
    }
  } catch {
    prefix = 'AH'
  }

  // Get total count of orders to form sequential code
  const { count } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })

  const nextNum = 1001 + (count ?? 0)
  return `${prefix}-${nextNum}`
}

export async function getOrders(params?: {
  status?: string
  search?: string
}): Promise<ActionResult<Order[]>> {
  try {
    const supabase = await createClient()

    let query = supabase
      .from('orders')
      .select(`
        *,
        customer:customers(*),
        writer:writers(*),
        customer_payments(id, amount, status, method, transaction_reference, created_at, confirmed_at, notes)
      `)
      .order('created_at', { ascending: false })

    if (params?.status && params.status !== 'all') {
      if (params.status === 'active') {
        query = query.not('status', 'in', '("completed","cancelled","new_enquiry")')
      } else if (params.status === 'awaiting_allocation') {
        query = query.in('status', ['ready_to_allocate', 'awaiting_advance'])
      } else if (params.status === 'qc') {
        query = query.in('status', ['submitted', 'quality_check'])
      } else {
        query = query.eq('status', params.status)
      }
    }

    const { data, error } = await query

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    let orders = (data || []) as Order[]

    if (params?.search?.trim()) {
      const q = params.search.toLowerCase().trim()
      orders = orders.filter((o) => {
        return (
          o.order_code?.toLowerCase().includes(q) ||
          o.subject?.toLowerCase().includes(q) ||
          o.customer?.name?.toLowerCase().includes(q) ||
          o.customer?.phone?.includes(q) ||
          o.writer?.display_name?.toLowerCase().includes(q)
        )
      })
    }

    return { success: true, data: orders }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch orders', data: [] }
  }
}

export async function getOrderById(id: string): Promise<ActionResult<{
  order: Order
  history: OrderStatusHistory[]
  payments: any[]
  files: OrderFile[]
}>> {
  try {
    const supabase = await createClient()

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .select(`
        *,
        customer:customers(*),
        writer:writers(*)
      `)
      .eq('id', id)
      .single()

    if (orderErr || !order) {
      return { success: false, error: orderErr?.message || 'Order not found' }
    }

    // Fetch status history
    const { data: history } = await supabase
      .from('order_status_history')
      .select(`
        *,
        changed_by_profile:profiles(full_name)
      `)
      .eq('order_id', id)
      .order('created_at', { ascending: false })

    // Fetch payments
    const { data: payments } = await supabase
      .from('customer_payments')
      .select('*')
      .eq('order_id', id)
      .order('created_at', { ascending: false })

    // Fetch attached files
    const { data: files } = await supabase
      .from('order_files')
      .select(`
        *,
        uploader:profiles(full_name, role)
      `)
      .eq('order_id', id)
      .order('created_at', { ascending: false })

    return {
      success: true,
      data: {
        order: order as Order,
        history: (history || []) as OrderStatusHistory[],
        payments: payments || [],
        files: (files || []) as OrderFile[],
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch order details' }
  }
}

export async function createOrder(input: {
  customerId?: string
  newCustomer?: {
    name: string
    phone: string
    email?: string
    college?: string
    notes?: string
  }
  enquiryId?: string
  subject: string
  pageCount: number
  customerRatePerPagePaise: number
  customerDeadline?: string
  internalDeadline?: string
  deliveryMethod?: string
  deliveryAddress?: string
  deliveryNotes?: string
  initialStatus?: OrderStatus
}): Promise<ActionResult<Order>> {
  try {
    // 1. Mandatory Date Validation BEFORE database insertion or order ID generation
    const dateValidation = validateOrderDeadlines(input.customerDeadline, input.internalDeadline)
    if (!dateValidation.isValid) {
      const errMsg =
        dateValidation.errors.general ||
        dateValidation.errors.internalDeadline ||
        dateValidation.errors.customerDeadline ||
        'Deadline validation failed.'
      return { success: false, error: errMsg }
    }

    // 2. Validate Subject, Page Count & Rates
    if (!input.subject || !input.subject.trim()) {
      return { success: false, error: 'Assignment subject is required.' }
    }
    if (!input.pageCount || input.pageCount <= 0) {
      return { success: false, error: 'Page count must be greater than zero.' }
    }
    if (!input.customerRatePerPagePaise || input.customerRatePerPagePaise <= 0) {
      return { success: false, error: 'Customer rate per page must be greater than zero.' }
    }

    // 3. Validate customer inputs before creating any records
    if (!input.customerId) {
      if (!input.newCustomer || !input.newCustomer.name?.trim() || !input.newCustomer.phone?.trim()) {
        return { success: false, error: 'Customer is required (please select or provide student name and phone).' }
      }
    }

    const supabase = await createClient()
    const profile = await getUserProfile()

    let customerId = input.customerId

    // If new customer details provided, insert customer
    if (!customerId && input.newCustomer) {
      const { data: custData, error: custErr } = await supabase
        .from('customers')
        .insert({
          name: input.newCustomer.name,
          phone: input.newCustomer.phone,
          email: input.newCustomer.email || null,
          college: input.newCustomer.college || null,
          notes: input.newCustomer.notes || null,
        })
        .select()
        .single()

      if (custErr || !custData) {
        return { success: false, error: `Customer creation failed: ${custErr?.message}` }
      }
      customerId = custData.id
    }

    if (!customerId) {
      return { success: false, error: 'Customer is required' }
    }

    // When converting an enquiry, execute atomic conversion RPC with row locking
    if (input.enquiryId) {
      const orderCode = await getNextOrderCode(supabase)
      const { data: convData, error: convErr } = await supabase.rpc('convert_enquiry_to_order_atomic', {
        p_enquiry_id: input.enquiryId,
        p_order_code: orderCode,
        p_customer_id: customerId,
        p_customer_rate: input.customerRatePerPagePaise,
        p_customer_deadline: new Date(input.customerDeadline!).toISOString(),
        p_internal_deadline: new Date(input.internalDeadline!).toISOString(),
        p_delivery_method: input.deliveryMethod || 'digital_only',
        p_delivery_address: input.deliveryAddress || null,
        p_delivery_notes: input.deliveryNotes || null,
      })

      if (convErr || !convData || convData.length === 0) {
        return { success: false, error: convErr?.message || 'Atomic enquiry conversion failed' }
      }

      const res = await getOrderById(convData[0].order_id)
      revalidatePath('/admin')
      revalidatePath('/admin/orders')
      return { success: true, data: res.data?.order as Order }
    }

    const orderCode = await getNextOrderCode(supabase)
    const customerTotal = calculateCustomerTotal(input.pageCount, input.customerRatePerPagePaise)
    const allowedInitial: OrderStatus[] = ['awaiting_advance', 'new_enquiry', 'quoted']
    const initialStatus: OrderStatus =
      input.initialStatus && allowedInitial.includes(input.initialStatus)
        ? input.initialStatus
        : 'awaiting_advance'

    const { data: order, error: orderErr } = await supabase
      .from('orders')
      .insert({
        order_code: orderCode,
        customer_id: customerId,
        enquiry_id: input.enquiryId || null,
        subject: input.subject,
        page_count: input.pageCount,
        customer_rate_per_page: input.customerRatePerPagePaise,
        customer_total: customerTotal,
        writer_total: 0,
        gross_commission: 0,
        customer_deadline: new Date(input.customerDeadline!).toISOString(),
        internal_deadline: new Date(input.internalDeadline!).toISOString(),
        status: initialStatus,
        tracking_token: 'ah_trk_' + randomBytes(32).toString('hex'),
        delivery_method: input.deliveryMethod || 'digital_only',
        delivery_address: input.deliveryAddress || null,
        delivery_notes: input.deliveryNotes || null,
      })
      .select(`
        *,
        customer:customers(*)
      `)
      .single()

    if (orderErr || !order) {
      return { success: false, error: `Order creation failed: ${orderErr?.message}` }
    }

    // Insert status history
    await supabase.from('order_status_history').insert({
      order_id: order.id,
      previous_status: null,
      new_status: initialStatus,
      changed_by: profile?.id || null,
      note: 'Order created',
    })

    // If originated from enquiry, mark enquiry as converted and transfer attachments as instruction files
    if (input.enquiryId) {
      const { data: enquiryData } = await supabase
        .from('enquiries')
        .select('status, attachments')
        .eq('id', input.enquiryId)
        .single()

      if (enquiryData?.status === 'converted') {
        console.warn(`[createOrder] Enquiry ${input.enquiryId} is already converted. Skipping duplicate attachment transfer.`)
      } else {
        if (enquiryData?.attachments && Array.isArray(enquiryData.attachments)) {
          for (const att of enquiryData.attachments) {
            if (att?.file_name && att?.storage_path) {
              await supabase.from('order_files').insert({
                order_id: order.id,
                uploaded_by: profile?.id || null,
                file_type: 'instruction',
                file_name: att.file_name,
                storage_path: att.storage_path,
              })
            }
          }
        }

        await supabase
          .from('enquiries')
          .update({
            status: 'converted',
            converted_order_id: order.id,
          })
          .eq('id', input.enquiryId)
      }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    return { success: true, data: order as Order }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to create order' }
  }
}

export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  note?: string
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const profile = await getUserProfile()

    // Get current order status and customer total
    const { data: currentOrder, error: fetchErr } = await supabase
      .from('orders')
      .select('status, customer_total')
      .eq('id', orderId)
      .single()

    if (fetchErr || !currentOrder) {
      return { success: false, error: 'Order not found' }
    }

    const previousStatus = currentOrder.status

    // 1. Advance payment gating: Any transition to 'ready_to_allocate' or 'allocated'
    // strictly requires confirmed advance payments meeting the 50% threshold.
    if (newStatus === 'ready_to_allocate' || newStatus === 'allocated') {
      // Transitioning to 'allocated' requires a writer to already be assigned on the order
      if (newStatus === 'allocated') {
        const { data: orderWithWriter } = await supabase
          .from('orders')
          .select('writer_id')
          .eq('id', orderId)
          .single()

        if (!orderWithWriter?.writer_id) {
          return {
            success: false,
            error: 'Cannot transition order to "allocated" without assigning a writer. Use allocateOrder() instead.',
          }
        }
      }

      const advanceRes = await getConfiguredAdvancePercentage(supabase)
      if (!advanceRes.success) {
        return {
          success: false,
          error: advanceRes.error,
        }
      }
      const advancePercentage = advanceRes.advancePercentage!

      const { data: payments } = await supabase
        .from('customer_payments')
        .select('amount')
        .eq('order_id', orderId)
        .eq('status', 'confirmed')

      const totalConfirmed = (payments || []).reduce((sum: number, p: any) => sum + (p.amount || 0), 0)
      const requiredAdvance = calculateAdvanceRequired(currentOrder.customer_total, advancePercentage)

      if (totalConfirmed < requiredAdvance) {
        return {
          success: false,
          error: `Cannot transition to ${newStatus}: Confirmed advance payment (₹${(totalConfirmed / 100).toLocaleString('en-IN')}) does not meet the required ₹${(requiredAdvance / 100).toLocaleString('en-IN')}.`,
        }
      }
    }

    const updatePayload: Record<string, any> = { status: newStatus }
    if (newStatus === 'delivered' || newStatus === 'completed') {
      updatePayload.delivered_at = new Date().toISOString()
    }

    const { error: updateErr } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', orderId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    // Record in history
    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: previousStatus,
      new_status: newStatus,
      changed_by: profile?.id || null,
      note: note || `Status changed from ${previousStatus} to ${newStatus}`,
    })

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update order status' }
  }
}

export async function updateOrderDeliveryDetails(input: {
  orderId: string
  deliveryMethod: DeliveryMethod
  deliveryAddress?: string | null
  deliveryNotes?: string | null
  newStatus?: OrderStatus
  note?: string
}): Promise<ActionResult<void>> {
  try {
    const profile = await getUserProfile()
    if (!profile || profile.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Admin access required.' }
    }

    const { orderId, deliveryMethod, deliveryAddress, deliveryNotes, newStatus, note } = input
    if (!orderId?.trim()) {
      return { success: false, error: 'Order ID is required.' }
    }

    const supabase = await createClient()

    const { data: currentOrder, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status, delivery_method, delivery_address, delivery_notes')
      .eq('id', orderId)
      .single()

    if (fetchErr || !currentOrder) {
      return { success: false, error: 'Order not found.' }
    }

    const updatePayload: Record<string, any> = {
      delivery_method: deliveryMethod,
      delivery_address: deliveryAddress !== undefined ? deliveryAddress?.trim() || null : currentOrder.delivery_address,
      delivery_notes: deliveryNotes !== undefined ? deliveryNotes?.trim() || null : currentOrder.delivery_notes,
      updated_at: new Date().toISOString(),
    }

    const previousStatus = currentOrder.status
    let statusChanged = false

    if (newStatus && newStatus !== currentOrder.status) {
      updatePayload.status = newStatus
      statusChanged = true
      if (newStatus === 'delivered' || newStatus === 'completed') {
        updatePayload.delivered_at = new Date().toISOString()
      }
    }

    const { error: updateErr } = await supabase
      .from('orders')
      .update(updatePayload)
      .eq('id', orderId)

    if (updateErr) {
      return { success: false, error: `Failed to update delivery details: ${updateErr.message}` }
    }

    // Record audit trail in order_status_history
    const auditNote = note?.trim() || (
      statusChanged
        ? `Delivery updated (${deliveryMethod.replace(/_/g, ' ')}). Status changed from ${previousStatus} to ${newStatus}.`
        : `Delivery details updated: Method=${deliveryMethod.replace(/_/g, ' ')}.`
    )

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: previousStatus,
      new_status: statusChanged ? newStatus! : previousStatus,
      changed_by: profile.id,
      note: auditNote,
    })

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    revalidatePath('/track')
    return { success: true }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Error updating delivery details.'
    return { success: false, error: msg }
  }
}

export async function allocateOrder(
  orderId: string,
  writerId: string,
  writerRatePerPagePaise: number,
  note?: string
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const profile = await getUserProfile()

    // Fetch order details for calculation
    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    const advanceRes = await getConfiguredAdvancePercentage(supabase)
    if (!advanceRes.success) {
      return {
        success: false,
        error: advanceRes.error,
      }
    }
    const advancePercentage = advanceRes.advancePercentage!

    // Check confirmed customer payments for advance requirement
    const { data: payments } = await supabase
      .from('customer_payments')
      .select('amount')
      .eq('order_id', orderId)
      .eq('status', 'confirmed')

    const confirmedAmount = (payments || []).reduce((sum: number, p: any) => sum + (p.amount || 0), 0)

    const eligibility = checkAllocationEligibility(
      order.status,
      order.customer_total,
      confirmedAmount,
      advancePercentage
    )

    if (!eligibility.canAllocate) {
      return {
        success: false,
        error: eligibility.reason || 'Allocation is currently blocked.',
      }
    }

    // Fetch writer display name
    const { data: writer } = await supabase
      .from('writers')
      .select('display_name')
      .eq('id', writerId)
      .single()

    const writerTotal = calculateWriterTotal(order.page_count, writerRatePerPagePaise)
    const grossCommission = calculateGrossCommission(order.customer_total, writerTotal)

    const { error: updateErr } = await supabase
      .from('orders')
      .update({
        writer_id: writerId,
        writer_rate_per_page: writerRatePerPagePaise,
        writer_total: writerTotal,
        gross_commission: grossCommission,
        status: 'allocated',
      })
      .eq('id', orderId)

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    // Record status history
    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: order.status,
      new_status: 'allocated',
      changed_by: profile?.id || null,
      note: note || `Allocated to writer ${writer?.display_name || writerId} at ₹${writerRatePerPagePaise / 100}/page`,
    })

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/writers')
    revalidatePath('/admin/finance')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to allocate order' }
  }
}

export async function getEnquiries(params?: {
  status?: string
}): Promise<ActionResult<Enquiry[]>> {
  try {
    const supabase = await createClient()

    let query = supabase
      .from('enquiries')
      .select('*')
      .order('created_at', { ascending: false })

    if (params?.status && params.status !== 'all') {
      query = query.eq('status', params.status)
    }

    const { data, error } = await query

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    return { success: true, data: (data || []) as Enquiry[] }
  } catch (err: any) {
    return { success: false, error: err.message, data: [] }
  }
}

export async function createEnquiry(input: {
  enquiryId?: string
  customerName: string
  customerPhone: string
  customerEmail?: string
  subject: string
  estimatedPages?: number
  requestedDeadline?: string
  description?: string
  attachments?: EnquiryAttachment[]
}): Promise<ActionResult<Enquiry>> {
  try {
    const name = input.customerName?.trim()
    if (!name) {
      return { success: false, error: 'Please enter your full name.' }
    }
    const cleanPhone = (input.customerPhone || '').replace(/\D/g, '')
    if (cleanPhone.length < 10) {
      return { success: false, error: 'Please enter a valid 10-digit phone number.' }
    }
    const subject = input.subject?.trim()
    if (!subject) {
      return { success: false, error: 'Please specify the assignment subject.' }
    }
    if (input.customerEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.customerEmail.trim())) {
      return { success: false, error: 'Please provide a valid email address.' }
    }

    const supabase = await createClient()
    const enquiryId = input.enquiryId || crypto.randomUUID()
    const attachments = input.attachments || []

    if (attachments.length > 10) {
      return { success: false, error: 'A maximum of 10 attachments is permitted per enquiry.' }
    }

    const { error } = await supabase
      .from('enquiries')
      .insert({
        id: enquiryId,
        customer_name: name,
        customer_phone: cleanPhone,
        customer_email: input.customerEmail?.trim() || null,
        subject: subject,
        estimated_pages: input.estimatedPages || null,
        requested_deadline: input.requestedDeadline || null,
        description: input.description?.trim() || null,
        attachments: attachments,
        status: 'new',
      })

    if (error) {
      console.error('[createEnquiry] Database error:', error)
      return {
        success: false,
        error: 'Unable to submit your enquiry at this moment. Please check your information and try again.',
      }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/orders')

    return {
      success: true,
      data: {
        id: enquiryId,
        customer_name: name,
        customer_phone: cleanPhone,
        customer_email: input.customerEmail?.trim() || null,
        subject: subject,
        estimated_pages: input.estimatedPages || null,
        requested_deadline: input.requestedDeadline || null,
        description: input.description?.trim() || null,
        attachments: attachments,
        status: 'new',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      } as Enquiry,
    }
  } catch (err: any) {
    console.error('[createEnquiry] Unexpected error:', err)
    return {
      success: false,
      error: 'An unexpected error occurred while processing your request. Please try again.',
    }
  }
}

export async function uploadEnquiryFile(
  formData: FormData
): Promise<ActionResult<EnquiryAttachment>> {
  try {
    const file = formData.get('file') as File | null
    const enquiryId = formData.get('enquiryId') as string | null

    if (!file || !(file instanceof File)) {
      return { success: false, error: 'No valid file provided.' }
    }
    if (!enquiryId || !/^[0-9a-fA-F-]{36}$/.test(enquiryId)) {
      return { success: false, error: 'Invalid or missing enquiry ID.' }
    }

    // Strict Magic Byte & Extension & Size validation
    const validation = await validateFileMagicBytes(file, file.name)
    if (!validation.valid || !validation.detectedType || !validation.sanitizedFileName) {
      return { success: false, error: validation.error || 'File validation failed.' }
    }

    // Generate strict server-controlled storage path
    const fileUuid = crypto.randomUUID()
    const storagePath = `enquiries/${enquiryId}/attachment/${fileUuid}_${validation.sanitizedFileName}`

    // Upload to Supabase Storage using dedicated server-only administrative client
    const supabase = createAdminClient()
    const buffer = Buffer.from(await file.arrayBuffer())

    const { error: uploadError } = await supabase.storage
      .from('order-files')
      .upload(storagePath, buffer, {
        contentType: validation.detectedType,
        upsert: false,
      })

    if (uploadError) {
      console.error('[uploadEnquiryFile] Storage upload error:', uploadError)
      return {
        success: false,
        error: `Upload failed: ${uploadError.message}`,
      }
    }

    const attachment: EnquiryAttachment = {
      id: fileUuid,
      file_name: validation.sanitizedFileName,
      storage_path: storagePath,
      file_size: file.size,
      mime_type: validation.detectedType,
      uploaded_at: new Date().toISOString(),
    }

    return { success: true, data: attachment }
  } catch (err: any) {
    console.error('[uploadEnquiryFile] Error:', err)
    return { success: false, error: err.message || 'Failed to upload attachment.' }
  }
}

export async function getEnquiryFileSignedUrl(
  storagePath: string
): Promise<ActionResult<{ signedUrl: string }>> {
  try {
    const profile = await getUserProfile()
    if (!profile || profile.role !== 'admin') {
      return { success: false, error: 'Unauthorized: Admin access required.' }
    }

    const supabase = await createClient()
    const { data, error } = await supabase.storage
      .from('order-files')
      .createSignedUrl(storagePath, 300)

    if (error || !data?.signedUrl) {
      return { success: false, error: error?.message || 'Failed to create preview link' }
    }

    return { success: true, data: { signedUrl: data.signedUrl } }
  } catch (err: any) {
    return { success: false, error: err.message || 'Error generating download link' }
  }
}

export async function regenerateOrderTrackingToken(
  orderId: string
): Promise<ActionResult<{ trackingToken: string }>> {
  try {
    const profile = await getUserProfile()
    if (!profile || profile.role !== 'admin') {
      return {
        success: false,
        error: 'Unauthorized: Admin privileges required to regenerate tracking links.',
      }
    }

    if (!orderId?.trim()) {
      return { success: false, error: 'Order ID is required.' }
    }

    const newToken = 'ah_trk_' + randomBytes(32).toString('hex')

    if (process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
      return { success: true, data: { trackingToken: newToken } }
    }

    const supabase = await createClient()

    // 1. Fetch current order
    const { data: currentOrder, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status, tracking_token')
      .eq('id', orderId)
      .single()

    if (fetchErr || !currentOrder) {
      return { success: false, error: 'Order not found.' }
    }

    // 2. Update orders table with new token
    const { error: updateErr } = await supabase
      .from('orders')
      .update({
        tracking_token: newToken,
        updated_at: new Date().toISOString(),
      })
      .eq('id', orderId)

    if (updateErr) {
      return { success: false, error: `Failed to regenerate tracking token: ${updateErr.message}` }
    }

    // 3. Audit trail in order_status_history
    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: currentOrder.status,
      new_status: currentOrder.status,
      changed_by: profile.id,
      note: 'Tracking link revoked and regenerated by admin for security.',
    })

    try {
      revalidatePath('/admin/orders')
      revalidatePath('/track')
    } catch {
      // Ignore outside request context
    }

    return { success: true, data: { trackingToken: newToken } }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Error regenerating tracking link.'
    return { success: false, error: message }
  }
}


