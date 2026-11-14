'use server'

import { createClient } from '@/lib/supabase/server'
import { requireWriter } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { OrderStatus, WriterPayout } from '@/lib/types'
import { isDemoMode, DEMO_WRITER_RECORD } from '@/lib/demo'
import { ActionResult } from './orders'

// Secure Writer Order view: Strictly excludes customer pricing, manager commission, and customer contact data
export interface WriterOrder {
  id: string
  order_code: string
  subject: string
  page_count: number
  writer_rate_per_page?: number | null
  writer_total?: number | null
  internal_deadline?: string | null
  customer_deadline?: string | null
  status: OrderStatus
  delivery_notes?: string | null
  created_at: string
  updated_at: string
}

export interface WriterPortalData {
  writer: {
    id: string
    displayName: string
    phone?: string | null
    isAvailable: boolean
    maxConcurrentOrders: number
    subjects: string[]
    defaultRatePerPagePaise: number
  }
  stats: {
    activeOrdersCount: number
    submittedOrdersCount: number
    completedOrdersCount: number
    totalEarnedPaise: number
    pendingPayoutPaise: number
  }
  assignedOrders: WriterOrder[]
  payouts: WriterPayout[]
}

export async function getWriterPortalData(): Promise<ActionResult<WriterPortalData>> {
  try {
    const { profile, writer } = await requireWriter()

    if (isDemoMode() || !writer) {
      // In demo mode, return sanitized mock orders (no customer contact details or manager margins)
      const demoOrders: WriterOrder[] = [
        {
          id: 'demo-ord-1',
          order_code: 'AH-1042',
          subject: 'Fluid Mechanics Lab Manual & Calculations',
          page_count: 28,
          writer_rate_per_page: 2500,
          writer_total: 70000,
          customer_deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
          internal_deadline: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
          status: 'in_progress',
          delivery_notes: 'Use plain white A4 sheets, black gel pen for headings, blue ball pen for text. Margin on left.',
          created_at: new Date(Date.now() - 24 * 3600 * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          id: 'demo-ord-2',
          order_code: 'AH-1045',
          subject: 'Structural Analysis III Assignment 2',
          page_count: 15,
          writer_rate_per_page: 2500,
          writer_total: 37500,
          customer_deadline: new Date(Date.now() + 72 * 3600 * 1000).toISOString(),
          internal_deadline: new Date(Date.now() + 48 * 3600 * 1000).toISOString(),
          status: 'allocated',
          delivery_notes: 'Bending moment and shear force diagrams must be drawn with pencil and ruler.',
          created_at: new Date(Date.now() - 12 * 3600 * 1000).toISOString(),
          updated_at: new Date().toISOString(),
        },
      ]

      const demoPayouts: WriterPayout[] = [
        {
          id: 'payout-1',
          writer_id: DEMO_WRITER_RECORD.id,
          amount: 50000,
          status: 'paid',
          paid_at: new Date(Date.now() - 3 * 86400 * 1000).toISOString(),
          payment_method: 'upi',
          payment_reference: 'UPI/409988112233/COMPLETED',
          notes: 'Payout for AH-1035 (20 pages @ ₹25)',
          created_at: new Date(Date.now() - 4 * 86400 * 1000).toISOString(),
        },
      ]

      return {
        success: true,
        data: {
          writer: {
            id: DEMO_WRITER_RECORD.id,
            displayName: DEMO_WRITER_RECORD.display_name,
            phone: DEMO_WRITER_RECORD.phone,
            isAvailable: DEMO_WRITER_RECORD.is_available,
            maxConcurrentOrders: DEMO_WRITER_RECORD.max_concurrent_orders,
            subjects: DEMO_WRITER_RECORD.subjects,
            defaultRatePerPagePaise: DEMO_WRITER_RECORD.default_rate_per_page,
          },
          stats: {
            activeOrdersCount: demoOrders.filter((o) => ['allocated', 'in_progress'].includes(o.status)).length,
            submittedOrdersCount: demoOrders.filter((o) => ['submitted', 'quality_check'].includes(o.status)).length,
            completedOrdersCount: 12,
            totalEarnedPaise: 50000,
            pendingPayoutPaise: 37500 + 70000,
          },
          assignedOrders: demoOrders,
          payouts: demoPayouts,
        },
      }
    }

    const supabase = await createClient()

    // 1. Fetch assigned orders strictly selecting writer-safe fields
    // Excludes customer_id, customer contact info, customer_rate_per_page, customer_total, gross_commission
    const { data: orders, error: ordersErr } = await supabase
      .from('orders')
      .select(`
        id,
        order_code,
        subject,
        page_count,
        writer_rate_per_page,
        writer_total,
        internal_deadline,
        customer_deadline,
        status,
        delivery_notes,
        created_at,
        updated_at
      `)
      .eq('writer_id', writer.id)
      .not('status', 'in', '("cancelled")')
      .order('created_at', { ascending: false })

    if (ordersErr) {
      return { success: false, error: ordersErr.message }
    }

    const assignedOrders = (orders || []) as WriterOrder[]

    // 2. Fetch payouts strictly for this writer
    const { data: payoutsData, error: payoutsErr } = await supabase
      .from('writer_payouts')
      .select('id, writer_id, order_id, amount, status, paid_at, payment_method, payment_reference, notes, created_at')
      .eq('writer_id', writer.id)
      .order('created_at', { ascending: false })

    const payouts = (payoutsData || []) as WriterPayout[]

    // 3. Compute stats
    const activeOrdersCount = assignedOrders.filter((o) =>
      ['allocated', 'in_progress'].includes(o.status)
    ).length

    const submittedOrdersCount = assignedOrders.filter((o) =>
      ['submitted', 'quality_check'].includes(o.status)
    ).length

    const completedOrdersCount = assignedOrders.filter((o) =>
      ['ready_for_delivery', 'delivered', 'completed'].includes(o.status)
    ).length

    const totalEarnedPaise = payouts
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + (p.amount || 0), 0)

    const pendingPayoutPaise = payouts
      .filter((p) => p.status === 'pending')
      .reduce((sum, p) => sum + (p.amount || 0), 0)

    return {
      success: true,
      data: {
        writer: {
          id: writer.id,
          displayName: writer.display_name,
          phone: writer.phone,
          isAvailable: writer.is_available,
          maxConcurrentOrders: writer.max_concurrent_orders,
          subjects: writer.subjects || [],
          defaultRatePerPagePaise: writer.default_rate_per_page,
        },
        stats: {
          activeOrdersCount,
          submittedOrdersCount,
          completedOrdersCount,
          totalEarnedPaise,
          pendingPayoutPaise,
        },
        assignedOrders,
        payouts,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to load writer portal' }
  }
}

export async function markOrderInProgress(orderId: string): Promise<ActionResult<void>> {
  try {
    const { profile, writer } = await requireWriter()
    if (isDemoMode() || !writer) {
      return { success: true }
    }

    const supabase = await createClient()

    // Strict ownership verification: Writer cannot touch orders assigned to others
    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status, writer_id')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    if (order.writer_id !== writer.id) {
      return { success: false, error: 'Unauthorized: You are not the assigned writer for this order.' }
    }

    if (order.status !== 'allocated') {
      return { success: false, error: `Cannot start work: Order is currently '${order.status}'.` }
    }

    const { error: updateErr } = await supabase
      .from('orders')
      .update({ status: 'in_progress' })
      .eq('id', orderId)
      .eq('writer_id', writer.id) // Enforced at update boundary

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: 'allocated',
      new_status: 'in_progress',
      changed_by: profile.id,
      note: `Writer ${writer.display_name} started writing.`,
    })

    revalidatePath('/writer')
    revalidatePath('/admin/orders')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update order status' }
  }
}

export async function submitOrderDraft(
  orderId: string,
  notes?: string
): Promise<ActionResult<void>> {
  try {
    const { profile, writer } = await requireWriter()
    if (isDemoMode() || !writer) {
      return { success: true }
    }

    const supabase = await createClient()

    // Strict ownership verification
    const { data: order, error: fetchErr } = await supabase
      .from('orders')
      .select('id, status, writer_id')
      .eq('id', orderId)
      .single()

    if (fetchErr || !order) {
      return { success: false, error: 'Order not found' }
    }

    if (order.writer_id !== writer.id) {
      return { success: false, error: 'Unauthorized: You are not the assigned writer for this order.' }
    }

    // Strict sequential stage enforcement: allocated -> in_progress -> submitted
    if (order.status !== 'in_progress') {
      return {
        success: false,
        error: `Cannot submit for Quality Check: You must start writing and mark the order 'in_progress' first. Current status: '${order.status}'.`,
      }
    }

    const previousStatus = order.status
    const { error: updateErr } = await supabase
      .from('orders')
      .update({ status: 'submitted' })
      .eq('id', orderId)
      .eq('writer_id', writer.id) // Enforced at update boundary

    if (updateErr) {
      return { success: false, error: updateErr.message }
    }

    await supabase.from('order_status_history').insert({
      order_id: orderId,
      previous_status: previousStatus,
      new_status: 'submitted',
      changed_by: profile.id,
      note: notes?.trim()
        ? `Writer submission: ${notes.trim()}`
        : `Writer ${writer.display_name} submitted completed pages for Quality Check.`,
    })

    revalidatePath('/writer')
    revalidatePath('/admin/orders')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to submit order draft' }
  }
}

export async function toggleWriterAvailability(
  isAvailable: boolean
): Promise<ActionResult<void>> {
  try {
    const { writer } = await requireWriter()
    if (isDemoMode() || !writer) {
      return { success: true }
    }

    const supabase = await createClient()

    const { error } = await supabase
      .from('writers')
      .update({ is_available: isAvailable })
      .eq('id', writer.id)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/writer')
    revalidatePath('/admin/writers')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to toggle availability' }
  }
}
