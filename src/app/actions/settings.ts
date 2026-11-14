'use server'

import { createClient } from '@/lib/supabase/server'
import { getUserProfile } from '@/lib/auth'
import { revalidatePath } from 'next/cache'
import { ActionResult } from './orders'
import { DeliveryZone, UpiSettings } from '@/lib/types'

export interface AppSettings {
  managerUpi: UpiSettings
  advancePercentage: number
  orderCodePrefix: string
  deliveryZones: DeliveryZone[]
}

const DEFAULT_SETTINGS: AppSettings = {
  managerUpi: {
    upi_id: 'manager.assignments@okhdfcbank',
    payee_name: 'Pooja (Operations Manager Pune)',
  },
  advancePercentage: 50,
  orderCodePrefix: 'AH',
  deliveryZones: [
    { name: 'Kothrud / Karve Road', charge: 0, is_active: true },
    { name: 'Shivajinagar / FC Road / JM Road', charge: 0, is_active: true },
    { name: 'Viman Nagar / Wadgaon Sheri', charge: 5000, is_active: true }, // ₹50
    { name: 'Hinjawadi IT Park / Wakad', charge: 8000, is_active: true },  // ₹80
    { name: 'Katraj / Dhankawadi / Bharati Vidyapeeth', charge: 5000, is_active: true },
    { name: 'Baner / Aundh / Pashan', charge: 4000, is_active: true },
    { name: 'Pimpri-Chinchwad (PCMC)', charge: 10000, is_active: true }, // ₹100
  ],
}

export async function getSettings(): Promise<ActionResult<AppSettings>> {
  try {
    const supabase = await createClient()

    const { data: rows, error } = await supabase
      .from('settings')
      .select('key, value')

    if (error) {
      return { success: false, error: error.message, data: DEFAULT_SETTINGS }
    }

    const map: Record<string, any> = {}
    rows?.forEach((r) => {
      map[r.key] = r.value
    })

    const settings: AppSettings = {
      managerUpi: map['manager_upi'] || DEFAULT_SETTINGS.managerUpi,
      advancePercentage:
        typeof map['advance_percentage'] === 'number'
          ? map['advance_percentage']
          : DEFAULT_SETTINGS.advancePercentage,
      orderCodePrefix:
        typeof map['order_code_prefix'] === 'string'
          ? map['order_code_prefix']
          : DEFAULT_SETTINGS.orderCodePrefix,
      deliveryZones:
        Array.isArray(map['delivery_zones']) && map['delivery_zones'].length > 0
          ? map['delivery_zones']
          : DEFAULT_SETTINGS.deliveryZones,
    }

    return { success: true, data: settings }
  } catch (err: any) {
    return { success: false, error: err.message, data: DEFAULT_SETTINGS }
  }
}

export async function updateSettings(input: {
  managerUpi?: UpiSettings
  advancePercentage?: number
  orderCodePrefix?: string
  deliveryZones?: DeliveryZone[]
}): Promise<ActionResult<void>> {
  try {
    const supabase = await createClient()
    const profile = await getUserProfile()

    const updates: Array<{ key: string; value: any; updated_by?: string; updated_at?: string }> = []
    const now = new Date().toISOString()

    if (input.managerUpi !== undefined) {
      updates.push({
        key: 'manager_upi',
        value: input.managerUpi,
        updated_by: profile?.id || null,
        updated_at: now,
      })
    }

    if (input.advancePercentage !== undefined) {
      updates.push({
        key: 'advance_percentage',
        value: input.advancePercentage,
        updated_by: profile?.id || null,
        updated_at: now,
      })
    }

    if (input.orderCodePrefix !== undefined) {
      updates.push({
        key: 'order_code_prefix',
        value: input.orderCodePrefix.trim().toUpperCase(),
        updated_by: profile?.id || null,
        updated_at: now,
      })
    }

    if (input.deliveryZones !== undefined) {
      updates.push({
        key: 'delivery_zones',
        value: input.deliveryZones,
        updated_by: profile?.id || null,
        updated_at: now,
      })
    }

    for (const item of updates) {
      const { error } = await supabase
        .from('settings')
        .upsert(item, { onConflict: 'key' })

      if (error) {
        return { success: false, error: `Failed to update ${item.key}: ${error.message}` }
      }
    }

    revalidatePath('/admin')
    revalidatePath('/admin/settings')
    return { success: true }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

export async function seedInitialData(): Promise<ActionResult<{
  customersCount: number
  writersCount: number
  ordersCount: number
  paymentsCount: number
  payoutsCount: number
}>> {
  try {
    const supabase = await createClient()

    // 1. Seed sample Pune customers
    const sampleCustomers = [
      { name: 'Rahul Shinde', phone: '+91 98230 11223', email: 'rahul.s@coep.ac.in', college: 'COEP Technological University', notes: 'Final year mechanical student. Prefers handwritten hardcopy.' },
      { name: 'Ananya Deshmukh', phone: '+91 97654 33445', email: 'ananya.d@mitwpu.edu.in', college: 'MIT World Peace University', notes: 'MBA candidate. Quick turnaround needed on assignments.' },
      { name: 'Siddharth Patil', phone: '+91 99221 55667', email: 'sid.patil@pict.edu', college: 'PICT Pune', notes: 'Computer engineering coding & documentation assignments.' },
      { name: 'Pooja Kulkarni', phone: '+91 98902 77889', email: 'pooja.k@bmcc.ac.in', college: 'BMCC Pune', notes: 'Commerce & Accountancy student. Repeat customer.' },
      { name: 'Vikram Joshi', phone: '+91 97300 99001', email: 'vikram.j@sinhgad.edu', college: 'Sinhgad College of Engineering', notes: 'Civil engineering reports & diagrams.' },
    ]

    const { data: insertedCustomers, error: custErr } = await supabase
      .from('customers')
      .upsert(sampleCustomers, { onConflict: 'phone' })
      .select()

    if (custErr) {
      return { success: false, error: `Failed to seed customers: ${custErr.message}` }
    }

    // 2. Seed sample Pune writers
    const sampleWriters = [
      { display_name: 'Priyanka Sharma', phone: '+91 94220 12345', default_rate_per_page: 3500, max_concurrent_orders: 5, subjects: ['Mechanical Engineering', 'Thermal Engg', 'CAD/CAM'], notes: 'Top-tier technical diagrams and neat cursive handwriting.' },
      { display_name: 'Amitabh Sen', phone: '+91 98210 23456', default_rate_per_page: 4000, max_concurrent_orders: 4, subjects: ['Computer Science', 'Python', 'Data Structures', 'Database Systems'], notes: 'Fast coder & clean lab journal write-ups.' },
      { display_name: 'Sneha Kulkarni', phone: '+91 98810 34567', default_rate_per_page: 3000, max_concurrent_orders: 6, subjects: ['Business Studies', 'Marketing', 'MBA Finance', 'HR Management'], notes: 'High volume capacity, excellent English grammar.' },
      { display_name: 'Rohan Deshpande', phone: '+91 97630 45678', default_rate_per_page: 3500, max_concurrent_orders: 4, subjects: ['Civil Engineering', 'Structural Analysis', 'Surveying'], notes: 'Accurate hand sketches and calculations.' },
    ]

    const { data: insertedWriters, error: writerErr } = await supabase
      .from('writers')
      .upsert(sampleWriters, { onConflict: 'display_name' })
      .select()

    if (writerErr) {
      return { success: false, error: `Failed to seed writers: ${writerErr.message}` }
    }

    const customers = insertedCustomers || []
    const writers = insertedWriters || []

    if (customers.length === 0 || writers.length === 0) {
      return { success: false, error: 'Customers or writers could not be retrieved after seeding' }
    }

    // 3. Seed initial orders
    const sampleOrders = [
      {
        order_code: 'AH-1001',
        customer_id: customers[0].id,
        subject: 'Thermodynamics Lab Manual & Numerical Calculations',
        page_count: 24,
        customer_rate_per_page: 6000, // ₹60
        customer_total: 144000, // ₹1,440
        writer_id: writers[0].id,
        writer_rate_per_page: 3500, // ₹35
        writer_total: 84000, // ₹840
        gross_commission: 60000, // ₹600
        customer_deadline: new Date(Date.now() + 86400000 * 3).toISOString(),
        internal_deadline: new Date(Date.now() + 86400000 * 2).toISOString(),
        status: 'in_progress',
        delivery_method: 'hand_delivery',
        delivery_address: 'Hostel 3 Gate, COEP Shivajinagar',
      },
      {
        order_code: 'AH-1002',
        customer_id: customers[1].id,
        subject: 'Financial Management Case Study on Tata Motors',
        page_count: 18,
        customer_rate_per_page: 7000, // ₹70
        customer_total: 126000, // ₹1,260
        writer_id: writers[2].id,
        writer_rate_per_page: 3000, // ₹30
        writer_total: 54000, // ₹540
        gross_commission: 72000, // ₹720
        customer_deadline: new Date(Date.now() + 86400000 * 1).toISOString(),
        internal_deadline: new Date(Date.now() + 86400000 * 0.5).toISOString(),
        status: 'quality_check',
        delivery_method: 'digital_only',
      },
      {
        order_code: 'AH-1003',
        customer_id: customers[2].id,
        subject: 'Database Systems SQL Queries & ER Diagrams',
        page_count: 30,
        customer_rate_per_page: 7500, // ₹75
        customer_total: 225000, // ₹2,250
        writer_id: writers[1].id,
        writer_rate_per_page: 4000, // ₹40
        writer_total: 120000, // ₹1,200
        gross_commission: 105000, // ₹1,050
        customer_deadline: new Date(Date.now() - 86400000 * 2).toISOString(),
        status: 'completed',
        delivered_at: new Date(Date.now() - 86400000 * 2).toISOString(),
        delivery_method: 'hand_delivery',
      },
      {
        order_code: 'AH-1004',
        customer_id: customers[3].id,
        subject: 'Corporate Law Balance Sheet Notes',
        page_count: 15,
        customer_rate_per_page: 5500, // ₹55
        customer_total: 82500, // ₹825
        customer_deadline: new Date(Date.now() + 86400000 * 4).toISOString(),
        status: 'awaiting_advance',
        delivery_method: 'digital_only',
      },
    ]

    const { data: insertedOrders, error: orderErr } = await supabase
      .from('orders')
      .upsert(sampleOrders, { onConflict: 'order_code' })
      .select()

    if (orderErr) {
      return { success: false, error: `Failed to seed orders: ${orderErr.message}` }
    }

    const orders = insertedOrders || []

    // 4. Seed payments for AH-1001, AH-1002, AH-1003
    if (orders.length >= 3) {
      const samplePayments = [
        {
          order_id: orders[0].id,
          amount: 72000, // ₹720 advance
          method: 'upi',
          status: 'confirmed',
          transaction_reference: 'UPI401123984521',
          confirmed_at: new Date().toISOString(),
          received_at: new Date().toISOString(),
          notes: '50% advance received on GPay',
        },
        {
          order_id: orders[1].id,
          amount: 63000, // ₹630 advance
          method: 'upi',
          status: 'confirmed',
          transaction_reference: 'UPI402234091244',
          confirmed_at: new Date().toISOString(),
          received_at: new Date().toISOString(),
          notes: 'Advance verified by manager',
        },
        {
          order_id: orders[2].id,
          amount: 225000, // ₹2,250 full payment
          method: 'upi',
          status: 'confirmed',
          transaction_reference: 'UPI399120984112',
          confirmed_at: new Date(Date.now() - 86400000 * 3).toISOString(),
          received_at: new Date(Date.now() - 86400000 * 3).toISOString(),
          notes: 'Full payment completed',
        },
        {
          order_id: orders[3].id,
          amount: 41250, // ₹412.50
          method: 'upi',
          status: 'claimed', // Unverified claim!
          transaction_reference: 'UPI403345876543',
          notes: 'Student submitted UTR on WhatsApp - pending verification in bank app',
        },
      ]

      await supabase.from('customer_payments').insert(samplePayments)

      // 5. Seed payout for completed order AH-1003
      const samplePayouts = [
        {
          writer_id: writers[1].id,
          order_id: orders[2].id,
          amount: 120000, // ₹1,200
          status: 'paid',
          paid_at: new Date(Date.now() - 86400000 * 1).toISOString(),
          payment_method: 'upi',
          payment_reference: 'PAY-WRITER-9921',
          notes: 'QC passed and order delivered. Paid via PhonePe.',
        },
        {
          writer_id: writers[2].id,
          order_id: orders[1].id,
          amount: 54000, // ₹540
          status: 'pending',
          notes: 'In Quality Check. Payout scheduled upon approval.',
        },
      ]

      await supabase.from('writer_payouts').insert(samplePayouts)
    }

    revalidatePath('/admin')
    revalidatePath('/admin/orders')
    revalidatePath('/admin/writers')
    revalidatePath('/admin/customers')
    revalidatePath('/admin/payments')
    revalidatePath('/admin/finance')
    revalidatePath('/admin/settings')

    return {
      success: true,
      data: {
        customersCount: sampleCustomers.length,
        writersCount: sampleWriters.length,
        ordersCount: sampleOrders.length,
        paymentsCount: 4,
        payoutsCount: 2,
      },
    }
  } catch (err: any) {
    return { success: false, error: err.message }
  }
}

