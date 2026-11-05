import { createClient } from '@/lib/supabase/server'
// requireAdmin is enforced in src/app/admin/layout.tsx — not needed here

export const dynamic = 'force-dynamic'

interface DashboardCard {
  title: string
  count: number
  icon: string
  description: string
  color: string
}

async function getDashboardData() {
  const supabase = await createClient()
  
  // Fetch real counts from database - these will be 0 if tables are empty
  const [
    activeOrders,
    newEnquiries,
    awaitingAllocation,
    dueTodayOrders,
    pendingPayments,
    pendingPayouts,
  ] = await Promise.all([
    supabase.from('orders').select('id', { count: 'exact', head: true })
      .not('status', 'in', '("completed","cancelled")'),
    supabase.from('enquiries').select('id', { count: 'exact', head: true })
      .eq('status', 'new'),
    supabase.from('orders').select('id', { count: 'exact', head: true })
      .eq('status', 'ready_to_allocate'),
    supabase.from('orders').select('id', { count: 'exact', head: true })
      .lte('customer_deadline', new Date().toISOString().split('T')[0] + 'T23:59:59')
      .gte('customer_deadline', new Date().toISOString().split('T')[0] + 'T00:00:00')
      .not('status', 'in', '("completed","cancelled","delivered")'),
    supabase.from('customer_payments').select('id', { count: 'exact', head: true })
      .eq('status', 'claimed'),
    supabase.from('writer_payouts').select('id', { count: 'exact', head: true })
      .eq('status', 'pending'),
  ])

  return {
    activeOrders: activeOrders.count ?? 0,
    newEnquiries: newEnquiries.count ?? 0,
    awaitingAllocation: awaitingAllocation.count ?? 0,
    dueTodayOrders: dueTodayOrders.count ?? 0,
    pendingPayments: pendingPayments.count ?? 0,
    pendingPayouts: pendingPayouts.count ?? 0,
  }
}

export default async function AdminDashboard() {
  let data = {
    activeOrders: 0,
    newEnquiries: 0,
    awaitingAllocation: 0,
    dueTodayOrders: 0,
    pendingPayments: 0,
    pendingPayouts: 0,
  }
  let dbConnected = false

  try {
    data = await getDashboardData()
    dbConnected = true
  } catch {
    // Database not configured or tables don't exist yet
    dbConnected = false
  }

  const cards: DashboardCard[] = [
    {
      title: 'Active Orders',
      count: data.activeOrders,
      icon: '📋',
      description: 'Orders currently in progress',
      color: 'border-blue-200 bg-blue-50',
    },
    {
      title: 'New Enquiries',
      count: data.newEnquiries,
      icon: '📩',
      description: 'Enquiries awaiting response',
      color: 'border-amber-200 bg-amber-50',
    },
    {
      title: 'Awaiting Allocation',
      count: data.awaitingAllocation,
      icon: '⏳',
      description: 'Orders ready for writer assignment',
      color: 'border-purple-200 bg-purple-50',
    },
    {
      title: 'Due Today',
      count: data.dueTodayOrders,
      icon: '🔔',
      description: 'Orders with today\'s deadline',
      color: 'border-red-200 bg-red-50',
    },
    {
      title: 'Payments Pending',
      count: data.pendingPayments,
      icon: '💳',
      description: 'Customer payments to verify',
      color: 'border-green-200 bg-green-50',
    },
    {
      title: 'Payouts Pending',
      count: data.pendingPayouts,
      icon: '💸',
      description: 'Writer payouts to process',
      color: 'border-orange-200 bg-orange-50',
    },
  ]

  const quickActions = [
    { name: 'New Order', icon: '➕', disabled: true },
    { name: 'Add Writer', icon: '✍️', disabled: true },
    { name: 'Add Customer', icon: '👤', disabled: true },
    { name: 'Record Payment', icon: '💰', disabled: true },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900">Dashboard</h2>
        <p className="text-sm text-gray-500 mt-1">
          Overview of your assignment operations
        </p>
      </div>

      {!dbConnected && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
          <div className="flex items-start gap-3">
            <span className="text-amber-600 text-lg">⚠️</span>
            <div>
              <p className="text-sm font-medium text-amber-800">Database not configured</p>
              <p className="text-sm text-amber-700 mt-1">
                Configure your Supabase environment variables and run migrations to see live data.
                All counts below show zero as placeholder.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Dashboard Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {cards.map((card) => (
          <div
            key={card.title}
            className={`rounded-xl border p-5 ${card.color}`}
          >
            <div className="flex items-center justify-between">
              <span className="text-2xl">{card.icon}</span>
              <span className="text-3xl font-bold text-gray-900">{card.count}</span>
            </div>
            <h3 className="text-sm font-semibold text-gray-900 mt-3">{card.title}</h3>
            <p className="text-xs text-gray-600 mt-0.5">{card.description}</p>
          </div>
        ))}
      </div>

      {/* Quick Actions */}
      <div>
        <h3 className="text-sm font-semibold text-gray-900 mb-3">Quick Actions</h3>
        <div className="flex flex-wrap gap-2">
          {quickActions.map((action) => (
            <button
              key={action.name}
              disabled={action.disabled}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 rounded-lg text-sm text-gray-400 cursor-not-allowed"
              title="Coming in Phase 2"
            >
              <span>{action.icon}</span>
              <span>{action.name}</span>
              <span className="text-[10px] bg-gray-100 px-1.5 py-0.5 rounded-full">Soon</span>
            </button>
          ))}
        </div>
      </div>

      {/* Recent Orders */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">Recent Orders</h3>
        <div className="text-center py-8">
          <span className="text-4xl">📋</span>
          <p className="text-sm text-gray-500 mt-3">No orders yet</p>
          <p className="text-xs text-gray-400 mt-1">
            Orders will appear here once created in Phase 2
          </p>
        </div>
      </div>

      {/* Urgent Deadlines */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="text-sm font-semibold text-gray-900 mb-4">Urgent Deadlines</h3>
        <div className="text-center py-8">
          <span className="text-4xl">⏰</span>
          <p className="text-sm text-gray-500 mt-3">No urgent deadlines</p>
          <p className="text-xs text-gray-400 mt-1">
            Orders due today or overdue will be highlighted here
          </p>
        </div>
      </div>
    </div>
  )
}
