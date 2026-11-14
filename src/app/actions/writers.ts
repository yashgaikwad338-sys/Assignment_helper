'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { Writer } from '@/lib/types'
import { ActionResult } from './orders'

export interface WriterWithMetrics extends Writer {
  active_orders_count: number
  total_paid_payouts: number // paise
  total_pending_payouts: number // paise
}

export async function getWriters(): Promise<ActionResult<WriterWithMetrics[]>> {
  try {
    const supabase = await createClient()

    const { data: writers, error: writersErr } = await supabase
      .from('writers')
      .select('*')
      .order('created_at', { ascending: false })

    if (writersErr) {
      return { success: false, error: writersErr.message, data: [] }
    }

    // Get active orders count for writers
    const { data: activeOrders } = await supabase
      .from('orders')
      .select('id, writer_id, status')
      .not('status', 'in', '("completed","cancelled","new_enquiry")')
      .not('writer_id', 'is', null)

    // Get payouts
    const { data: payouts } = await supabase
      .from('writer_payouts')
      .select('writer_id, amount, status')

    const activeCountMap: Record<string, number> = {}
    activeOrders?.forEach((o) => {
      if (o.writer_id) {
        activeCountMap[o.writer_id] = (activeCountMap[o.writer_id] || 0) + 1
      }
    })

    const paidMap: Record<string, number> = {}
    const pendingMap: Record<string, number> = {}

    payouts?.forEach((p) => {
      if (p.status === 'paid') {
        paidMap[p.writer_id] = (paidMap[p.writer_id] || 0) + (p.amount || 0)
      } else if (p.status === 'pending') {
        pendingMap[p.writer_id] = (pendingMap[p.writer_id] || 0) + (p.amount || 0)
      }
    })

    const result: WriterWithMetrics[] = (writers || []).map((w) => ({
      ...w,
      active_orders_count: activeCountMap[w.id] || 0,
      total_paid_payouts: paidMap[w.id] || 0,
      total_pending_payouts: pendingMap[w.id] || 0,
    }))

    return { success: true, data: result }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch writers', data: [] }
  }
}

export async function createWriter(input: {
  displayName: string
  phone?: string
  defaultRatePerPagePaise: number
  maxConcurrentOrders?: number
  subjects: string[]
  notes?: string
}): Promise<ActionResult<Writer>> {
  try {
    const supabase = await createClient()

    const { data: writer, error } = await supabase
      .from('writers')
      .insert({
        display_name: input.displayName,
        phone: input.phone || null,
        default_rate_per_page: input.defaultRatePerPagePaise,
        max_concurrent_orders: input.maxConcurrentOrders ?? 5,
        subjects: input.subjects || [],
        notes: input.notes || null,
        is_available: true,
      })
      .select()
      .single()

    if (error || !writer) {
      return { success: false, error: error?.message || 'Failed to create writer' }
    }

    // Record initial rate in writer_rate_history
    await supabase.from('writer_rate_history').insert({
      writer_id: writer.id,
      rate_per_page: input.defaultRatePerPagePaise,
      effective_from: new Date().toISOString(),
    })

    revalidatePath('/admin')
    revalidatePath('/admin/writers')
    return { success: true, data: writer as Writer }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function updateWriter(
  id: string,
  input: {
    displayName?: string
    phone?: string
    defaultRatePerPagePaise?: number
    maxConcurrentOrders?: number
    subjects?: string[]
    notes?: string
    isAvailable?: boolean
  }
): Promise<ActionResult<Writer>> {
  try {
    const supabase = await createClient()

    // Get current writer to check if rate changed
    const { data: currentWriter } = await supabase
      .from('writers')
      .select('default_rate_per_page')
      .eq('id', id)
      .single()

    const updatePayload: Record<string, any> = {}
    if (input.displayName !== undefined) updatePayload.display_name = input.displayName
    if (input.phone !== undefined) updatePayload.phone = input.phone
    if (input.defaultRatePerPagePaise !== undefined) updatePayload.default_rate_per_page = input.defaultRatePerPagePaise
    if (input.maxConcurrentOrders !== undefined) updatePayload.max_concurrent_orders = input.maxConcurrentOrders
    if (input.subjects !== undefined) updatePayload.subjects = input.subjects
    if (input.notes !== undefined) updatePayload.notes = input.notes
    if (input.isAvailable !== undefined) updatePayload.is_available = input.isAvailable

    const { data: updated, error } = await supabase
      .from('writers')
      .update(updatePayload)
      .eq('id', id)
      .select()
      .single()

    if (error || !updated) {
      return { success: false, error: error?.message || 'Failed to update writer' }
    }

    // If rate changed, log to rate history
    if (
      input.defaultRatePerPagePaise !== undefined &&
      currentWriter &&
      currentWriter.default_rate_per_page !== input.defaultRatePerPagePaise
    ) {
      await supabase.from('writer_rate_history').insert({
        writer_id: id,
        rate_per_page: input.defaultRatePerPagePaise,
        effective_from: new Date().toISOString(),
      })
    }

    revalidatePath('/admin')
    revalidatePath('/admin/writers')
    return { success: true, data: updated as Writer }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function toggleWriterAvailability(
  id: string,
  isAvailable: boolean
): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()

    const { error } = await supabase
      .from('writers')
      .update({ is_available: isAvailable })
      .eq('id', id)

    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/writers')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

