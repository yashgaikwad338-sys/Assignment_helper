'use server'

import { createClient } from '@/lib/supabase/server'
import { getUserProfile } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { randomBytes } from 'crypto'
import { Order, OrderStatus, OrderStatusHistory, Enquiry, OrderFile } from '@/lib/types'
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

    // If originated from enquiry, mark enquiry as converted
    if (input.enquiryId) {
      await supabase
        .from('enquiries')
        .update({
          status: 'converted',
          converted_order_id: order.id,
        })
        .eq('id', input.enquiryId)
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
  customerName: string
  customerPhone: string
  customerEmail?: string
  subject: string
  estimatedPages?: number
  requestedDeadline?: string
  description?: string
}): Promise<ActionResult<Enquiry>> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('enquiries')
      .insert({
        customer_name: input.customerName,
        customer_phone: input.customerPhone,
        customer_email: input.customerEmail || null,
        subject: input.subject,
        estimated_pages: input.estimatedPages || null,
        requested_deadline: input.requestedDeadline || null,
        description: input.description || null,
        status: 'new',
      })
      .select()
      .single()

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to create enquiry' }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    return { success: true, data: data as Enquiry }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

