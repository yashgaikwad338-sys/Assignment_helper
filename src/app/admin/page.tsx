import { createClient } from '@/lib/supabase/server'
import { isDemoMode } from '@/lib/demo'
import {
  DEMO_ORDERS,
  DEMO_PAYMENTS,
  DEMO_PAYOUTS,
  getDemoFinancialSummary,
  formatPaise,
} from '@/lib/demo-data'
import { getFinancialMetrics } from '@/app/actions/finance'
import Link from 'next/link'

export const dynamic = 'force-dynamic'

interface DashboardCard {
  title: string
  count: number
  icon: string
  description: string
  color: string
  href: string
}

async function getDashboardData() {
  const supabase = await createClient()

  // Fetch real counts from database
  const [
    activeOrders,
    newEnquiries,
    awaitingAllocation,
    dueTodayOrders,
    pendingPayments,
    pendingPayouts,
    recentOrdersRes,
    urgentOrdersRes,
  ] = await Promise.all([
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .not('status', 'in', '("completed","cancelled")'),
    supabase
      .from('enquiries')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'new'),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .in('status', ['ready_to_allocate', 'awaiting_advance']),
    supabase
      .from('orders')
      .select('id', { count: 'exact', head: true })
      .lte('customer_deadline', new Date().toISOString().split('T')[0] + 'T23:59:59')
      .gte('customer_deadline', new Date().toISOString().split('T')[0] + 'T00:00:00')
      .not('status', 'in', '("completed","cancelled","delivered")'),
    supabase
      .from('customer_payments')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'claimed'),
    supabase
      .from('writer_payouts')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
    supabase
      .from('orders')
      .select(`
        id,
        order_code,
        subject,
        page_count,
        customer_total,
        status,
        customer:customers(name),
        writer:writers(display_name)
      `)
      .order('created_at', { ascending: false })
      .limit(6),
    supabase
      .from('orders')
      .select(`
        id,
        order_code,
        subject,
        page_count,
        customer_total,
        customer_deadline,
        status,
        customer:customers(name, college),
        writer:writers(display_name)
      `)
      .not('status', 'in', '("completed","cancelled","delivered")')
      .order('customer_deadline', { ascending: true })
      .limit(3),
  ])

  return {
    activeOrders: activeOrders.count ?? 0,
    newEnquiries: newEnquiries.count ?? 0,
    awaitingAllocation: awaitingAllocation.count ?? 0,
    dueTodayOrders: dueTodayOrders.count ?? 0,
    pendingPayments: pendingPayments.count ?? 0,
    pendingPayouts: pendingPayouts.count ?? 0,
    recentOrders: recentOrdersRes.data || [],
    urgentOrders: urgentOrdersRes.data || [],
  }
}

export default async function AdminDashboard() {
  const isDemo = isDemoMode()

  let data = {
    activeOrders: 0,
    newEnquiries: 0,
    awaitingAllocation: 0,
    dueTodayOrders: 0,
    pendingPayments: 0,
    pendingPayouts: 0,
    recentOrders: [] as any[],
    urgentOrders: [] as any[],
  }
  let financials = {
    bookedGrossCommission: 0,
    totalBookedCustomerRevenue: 0,
    totalBookedWriterCost: 0,
    realizedCashMargin: 0,
    confirmedCustomerReceipts: 0,
    completedWriterPayouts: 0,
  }
  let dbConnected = false

  if (isDemo) {
    const activeOrdersCount = DEMO_ORDERS.filter(
      (o) => !['completed', 'cancelled', 'new_enquiry'].includes(o.status)
    ).length
    const newEnquiriesCount = DEMO_ORDERS.filter((o) => o.status === 'new_enquiry').length
    const awaitingAllocCount = DEMO_ORDERS.filter(
      (o) => o.status === 'ready_to_allocate' || o.status === 'awaiting_advance'
    ).length
    const dueTodayCount = DEMO_ORDERS.filter((o) => o.orderCode === 'AH-1005').length
    const pendingPaymentsCount = DEMO_PAYMENTS.filter((p) => p.status === 'claimed').length
    const pendingPayoutsCount = DEMO_PAYOUTS.filter((p) => p.status === 'pending').length

    data = {
      activeOrders: activeOrdersCount,
      newEnquiries: newEnquiriesCount,
      awaitingAllocation: awaitingAllocCount,
      dueTodayOrders: dueTodayCount,
      pendingPayments: pendingPaymentsCount,
      pendingPayouts: pendingPayoutsCount,
      recentOrders: DEMO_ORDERS.slice(0, 6).map((o) => ({
        id: o.id,
        order_code: o.orderCode,
        subject: o.subject,
        page_count: o.pageCount,
        customer_total: o.customerTotal,
        status: o.status,
        customer: { name: o.customerName },
        writer: o.writerName ? { display_name: o.writerName } : null,
      })),
      urgentOrders: DEMO_ORDERS.filter(
        (o) => o.orderCode === 'AH-1005' || o.orderCode === 'AH-1006'
      ).map((o) => ({
        id: o.id,
        order_code: o.orderCode,
        subject: o.subject,
        page_count: o.pageCount,
        customer_total: o.customerTotal,
        customer_deadline: o.customerDeadline,
        status: o.status,
        customer: { name: o.customerName, college: o.customerCollege },
        writer: o.writerName ? { display_name: o.writerName } : null,
      })),
    }

    const demoFin = getDemoFinancialSummary()
    financials = {
      bookedGrossCommission: demoFin.bookedGrossCommission,
      totalBookedCustomerRevenue: demoFin.totalBookedCustomerRevenue,
      totalBookedWriterCost: demoFin.totalBookedWriterCost,
      realizedCashMargin: demoFin.realizedCashMargin,
      confirmedCustomerReceipts: demoFin.confirmedCustomerReceipts,
      completedWriterPayouts: demoFin.completedWriterPayouts,
    }
    dbConnected = true
  } else {
    try {
      const [dashData, finMetricsRes] = await Promise.all([
        getDashboardData(),
        getFinancialMetrics(),
      ])
      data = dashData
      if (finMetricsRes.success && finMetricsRes.data) {
        financials = {
          bookedGrossCommission: finMetricsRes.data.bookedGrossCommission,
          totalBookedCustomerRevenue: finMetricsRes.data.bookedCustomerRevenue,
          totalBookedWriterCost: finMetricsRes.data.bookedWriterCost,
          realizedCashMargin: finMetricsRes.data.realizedCashMargin,
          confirmedCustomerReceipts: finMetricsRes.data.confirmedCustomerReceipts,
          completedWriterPayouts: finMetricsRes.data.paidWriterPayouts,
        }
      }
      dbConnected = true
    } catch {
      dbConnected = false
    }
  }

  const cards: DashboardCard[] = [
    {
      title: 'Active Orders',
      count: data.activeOrders,
      icon: '📋',
      description: 'Orders currently in progress',
      color: 'border-blue-200 bg-blue-50',
      href: '/admin/orders?status=active',
    },
    {
      title: 'New Enquiries',
      count: data.newEnquiries,
      icon: '📩',
      description: 'Enquiries awaiting response',
      color: 'border-amber-200 bg-amber-50',
      href: '/admin/orders',
    },
    {
      title: 'Awaiting Allocation',
      count: data.awaitingAllocation,
      icon: '⏳',
      description: 'Orders ready for writer assignment',
      color: 'border-purple-200 bg-purple-50',
      href: '/admin/orders?status=awaiting_allocation',
    },
    {
      title: 'Due Today',
      count: data.dueTodayOrders,
      icon: '🔔',
      description: "Orders with today's deadline",
      color: 'border-red-200 bg-red-50',
      href: '/admin/orders',
    },
    {
      title: 'Payments Pending',
      count: data.pendingPayments,
      icon: '💳',
      description: 'Customer claims to verify',
      color: 'border-green-200 bg-green-50',
      href: '/admin/payments',
    },
    {
      title: 'Payouts Pending',
      count: data.pendingPayouts,
      icon: '💸',
      description: 'Writer payouts to process',
      color: 'border-orange-200 bg-orange-50',
      href: '/admin/finance',
    },
  ]

  // Phase 2: Functional Quick Actions (enabled, replacing disabled: true and Soon badges from Phase 1)
  const quickActions = [
    { name: 'New Order', icon: '➕', href: '/admin/orders?new=true' },
    { name: 'Add Writer', icon: '✍️', href: '/admin/writers?new=true' },
    { name: 'Add Customer', icon: '👤', href: '/admin/customers?new=true' },
    { name: 'Record Payment', icon: '💰', href: '/admin/payments?new=true' },
  ]

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-gray-900">Dashboard</h2>
            {isDemo && (
              <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
                SAMPLE DATA
              </span>
            )}
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Overview of your assignment operations (Pune business model)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin/finance"
            className="text-xs font-semibold px-3 py-1.5 bg-white border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors shadow-sm"
          >
            View Financials →
          </Link>
        </div>
      </div>

      {!dbConnected && !isDemo && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <span className="text-amber-600 text-lg">⚠️</span>
            <div>
              <p className="text-sm font-medium text-amber-800">Database not configured</p>
              <p className="text-sm text-amber-700 mt-1">
                Configure your Supabase environment variables and run migrations to see live data.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Financial Summary Highlight */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              Booked Gross Commission
            </span>
            <span className="text-[10px] bg-blue-50 text-blue-700 font-semibold px-1.5 py-0.5 rounded border border-blue-200">
              Accrual
            </span>
          </div>
          <div className="text-2xl font-bold text-gray-900">
            {formatPaise(financials.bookedGrossCommission)}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Customer Total ({formatPaise(financials.totalBookedCustomerRevenue)}) − Writer Cost ({formatPaise(financials.totalBookedWriterCost)})
          </p>
        </div>

        <div className="bg-white rounded-xl border border-emerald-200 bg-emerald-50/30 p-5 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              Realized Cash Margin
            </span>
            <span className="text-[10px] bg-emerald-100 text-emerald-800 font-semibold px-1.5 py-0.5 rounded border border-emerald-300">
              Cash In Hand
            </span>
          </div>
          <div className="text-2xl font-bold text-emerald-900">
            {formatPaise(financials.realizedCashMargin)}
          </div>
          <p className="text-xs text-emerald-700 mt-1">
            Confirmed Receipts ({formatPaise(financials.confirmedCustomerReceipts)}) − Payouts Made ({formatPaise(financials.completedWriterPayouts)})
          </p>
        </div>
      </div>

      {/* Dashboard KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <Link key={card.title} href={card.href} className="block group">
            <div className={`rounded-xl border p-5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-md ${card.color}`}>
              <div className="flex items-center justify-between">
                <span className="text-2xl">{card.icon}</span>
                <span className="text-3xl font-bold text-gray-900">{card.count}</span>
              </div>
              <h3 className="text-sm font-semibold text-gray-900 mt-3 group-hover:underline">
                {card.title} →
              </h3>
              <p className="text-xs text-gray-600 mt-0.5">{card.description}</p>
            </div>
          </Link>
        ))}
      </div>

      {/* Quick Actions (Enabled & Functional) */}
      <div>
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Quick Actions</h3>
        <div className="flex flex-wrap gap-2.5">
          {quickActions.map((action) => (
            <Link
              key={action.name}
              href={action.href}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-300 rounded-lg text-xs font-bold text-gray-800 hover:bg-gray-50 hover:border-gray-400 transition-colors shadow-sm"
            >
              <span>{action.icon}</span>
              <span>{action.name}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">Recent Orders</h3>
          <Link
            href="/admin/orders"
            className="text-xs font-medium text-blue-600 hover:text-blue-800"
          >
            View all orders →
          </Link>
        </div>

        {data.recentOrders.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-y border-gray-200 text-gray-600 font-semibold">
                <tr>
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Subject</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Writer</th>
                  <th className="py-2.5 px-3">Pages</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data.recentOrders.map((ord: any) => (
                  <tr key={ord.id} className="hover:bg-gray-50">
                    <td className="py-2.5 px-3 font-mono font-semibold text-gray-900">
                      {ord.order_code}
                    </td>
                    <td className="py-2.5 px-3 text-gray-800 max-w-[200px] truncate" title={ord.subject}>
                      {ord.subject}
                    </td>
                    <td className="py-2.5 px-3 text-gray-600">{ord.customer?.name || 'Customer'}</td>
                    <td className="py-2.5 px-3 text-gray-600">
                      {ord.writer?.display_name || (
                        <span className="text-amber-600 italic">Unassigned</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-gray-600">{ord.page_count}</td>
                    <td className="py-2.5 px-3 font-medium text-gray-900">
                      {formatPaise(ord.customer_total)}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold bg-gray-100 text-gray-800 capitalize">
                        {ord.status.replace(/_/g, ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-center py-8">
            <span className="text-4xl">📋</span>
            <p className="text-sm text-gray-500 mt-3">No orders yet</p>
            <p className="text-xs text-gray-400 mt-1">
              Create your first order using Quick Actions above or Seed Sample Records in Settings.
            </p>
            <Link
              href="/admin/orders?new=true"
              className="mt-3 inline-block px-3 py-1.5 bg-gray-900 text-white rounded text-xs font-semibold"
            >
              + Create Order
            </Link>
          </div>
        )}
      </div>

      {/* Urgent Deadlines */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-sm font-semibold text-gray-900">Urgent Deadlines</h3>
          {data.urgentOrders.length > 0 && (
            <span className="text-xs text-amber-700 font-semibold bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
              {data.urgentOrders.length} In Flight
            </span>
          )}
        </div>

        {data.urgentOrders.length > 0 ? (
          <div className="space-y-3">
            {data.urgentOrders.map((ord: any) => {
              const isOverdue = ord.customer_deadline && new Date(ord.customer_deadline) < new Date()
              return (
                <div
                  key={ord.id}
                  className={`p-3.5 rounded-lg border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ${
                    isOverdue
                      ? 'bg-red-50 border-red-300'
                      : 'bg-amber-50 border-amber-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-gray-900">
                        {ord.order_code}
                      </span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${
                          isOverdue
                            ? 'bg-red-600 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        {isOverdue ? 'Overdue' : 'Due Soon'}
                      </span>
                      <span className="text-xs text-gray-700 font-medium">
                        {ord.subject}
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 mt-1">
                      Writer: {ord.writer?.display_name || 'Unassigned'} • Customer: {ord.customer?.name} ({ord.customer?.college || 'Pune'})
                    </p>
                  </div>
                  <div className="text-right sm:self-center">
                    <span className="text-xs font-semibold text-gray-900">
                      {ord.page_count} pages ({formatPaise(ord.customer_total)})
                    </span>
                    <p className="text-[11px] text-gray-500 capitalize">
                      Status: {ord.status.replace(/_/g, ' ')}
                    </p>
                  </div>
                </div>
              )
            })}
          </div>
        ) : (
          <div className="text-center py-8">
            <span className="text-4xl">⏰</span>
            <p className="text-sm text-gray-500 mt-3">No urgent deadlines</p>
            <p className="text-xs text-gray-400 mt-1">
              Orders with upcoming deadlines will be highlighted here
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
