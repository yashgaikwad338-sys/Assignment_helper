'use server'

import { createClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { Customer, Order } from '@/lib/types'
import { ActionResult } from './orders'

export interface CustomerWithMetrics extends Customer {
  total_orders: number
  total_spent: number // paise
  orders?: Order[]
}

export async function getCustomers(search?: string): Promise<ActionResult<CustomerWithMetrics[]>> {
  try {
    const supabase = await createClient()

    const { data: customers, error } = await supabase
      .from('customers')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) {
      return { success: false, error: error.message, data: [] }
    }

    // Get orders by customer to calculate total orders and total spent
    const { data: orders } = await supabase
      .from('orders')
      .select('id, customer_id, customer_total, status')

    const countMap: Record<string, number> = {}
    const spentMap: Record<string, number> = {}

    orders?.forEach((o) => {
      countMap[o.customer_id] = (countMap[o.customer_id] || 0) + 1
      if (o.status !== 'cancelled') {
        spentMap[o.customer_id] = (spentMap[o.customer_id] || 0) + (o.customer_total || 0)
      }
    })

    let results: CustomerWithMetrics[] = (customers || []).map((c) => ({
      ...c,
      total_orders: countMap[c.id] || 0,
      total_spent: spentMap[c.id] || 0,
    }))

    if (search?.trim()) {
      const q = search.toLowerCase().trim()
      results = results.filter((c) => {
        return (
          c.name.toLowerCase().includes(q) ||
          c.phone.includes(q) ||
          (c.college && c.college.toLowerCase().includes(q)) ||
          (c.email && c.email.toLowerCase().includes(q))
        )
      })
    }

    return { success: true, data: results }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch customers', data: [] }
  }
}

export async function getCustomerById(id: string): Promise<ActionResult<{
  customer: Customer
  orders: Order[]
  totalSpent: number
}>> {
  try {
    const supabase = await createClient()

    const { data: customer, error: custErr } = await supabase
      .from('customers')
      .select('*')
      .eq('id', id)
      .single()

    if (custErr || !customer) {
      return { success: false, error: custErr?.message || 'Customer not found' }
    }

    const { data: orders } = await supabase
      .from('orders')
      .select(`
        *,
        writer:writers(display_name)
      `)
      .eq('customer_id', id)
      .order('created_at', { ascending: false })

    const totalSpent = (orders || [])
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (o.customer_total || 0), 0)

    return {
      success: true,
      data: {
        customer: customer as Customer,
        orders: (orders || []) as Order[],
        totalSpent,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to fetch customer details' }
  }
}

export async function createCustomer(input: {
  name: string
  phone: string
  email?: string
  college?: string
  notes?: string
}): Promise<ActionResult<Customer>> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('customers')
      .insert({
        name: input.name,
        phone: input.phone,
        email: input.email || null,
        college: input.college || null,
        notes: input.notes || null,
      })
      .select()
      .single()

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to create customer' }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/customers')
    revalidatePath('/admin/orders')
    return { success: true, data: data as Customer }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function updateCustomer(
  id: string,
  input: {
    name?: string
    phone?: string
    email?: string
    college?: string
    notes?: string
  }
): Promise<ActionResult<Customer>> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from('customers')
      .update({
        ...(input.name !== undefined && { name: input.name }),
        ...(input.phone !== undefined && { phone: input.phone }),
        ...(input.email !== undefined && { email: input.email }),
        ...(input.college !== undefined && { college: input.college }),
        ...(input.notes !== undefined && { notes: input.notes }),
      })
      .eq('id', id)
      .select()
      .single()

    if (error || !data) {
      return { success: false, error: error?.message || 'Failed to update customer' }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/customers')
    return { success: true, data: data as Customer }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

