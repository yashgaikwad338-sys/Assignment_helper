import { requireAdmin } from '@/lib/auth'
import { AdminSidebar } from '@/components/admin/sidebar'
import { AdminHeader } from '@/components/admin/header'
import { isDemoMode } from '@/lib/demo'

export const dynamic = 'force-dynamic'

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await requireAdmin()
  const isDemo = isDemoMode()

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      {isDemo && (
        <div className="bg-amber-500 text-amber-950 px-4 py-1.5 text-xs font-semibold flex items-center justify-between border-b border-amber-600 shadow-sm z-50">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="bg-amber-950 text-amber-100 px-1.5 py-0.5 rounded text-[10px] uppercase font-bold tracking-wider">
              Demo Mode Active
            </span>
            <span>
              Previewing sample operational data (12 orders, 6 writers, financial ledgers). Real business data is not recorded.
            </span>
          </div>
          <span className="hidden md:inline text-[11px] font-normal opacity-90">
            Pune Operations Simulation
          </span>
        </div>
      )}
      <div className="flex-1 flex min-h-0">
        <AdminSidebar />
        <div className="flex-1 flex flex-col min-w-0">
          <AdminHeader profile={profile} />
          <main className="flex-1 p-4 md:p-6 overflow-auto">
            {children}
          </main>
        </div>
      </div>
    </div>
  )
}
