'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useState } from 'react'

const navigation = [
  { name: 'Dashboard', href: '/admin', icon: '📊', active: true },
  { name: 'Orders', href: '/admin/orders', icon: '📋', comingSoon: true },
  { name: 'Writers', href: '/admin/writers', icon: '✍️', comingSoon: true },
  { name: 'Customers', href: '/admin/customers', icon: '👥', comingSoon: true },
  { name: 'Payments', href: '/admin/payments', icon: '💰', comingSoon: true },
  { name: 'Finance', href: '/admin/finance', icon: '📈', comingSoon: true },
  { name: 'Settings', href: '/admin/settings', icon: '⚙️', comingSoon: true },
]

export function AdminSidebar() {
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const isDemo =
    process.env.NODE_ENV === 'development' &&
    process.env.NEXT_PUBLIC_DEMO_MODE === 'true'

  return (
    <>
      {/* Mobile toggle */}
      <button
        onClick={() => setMobileOpen(!mobileOpen)}
        className="md:hidden fixed top-4 left-4 z-50 p-2 bg-white rounded-lg shadow-sm border border-gray-200"
        aria-label="Toggle sidebar"
      >
        <span className="text-lg">{mobileOpen ? '✕' : '☰'}</span>
      </button>

      {/* Overlay */}
      {mobileOpen && (
        <div
          className="md:hidden fixed inset-0 bg-black/30 z-30"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed md:static inset-y-0 left-0 z-40
          w-64 bg-white border-r border-gray-200
          transform transition-transform duration-200
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'}
        `}
      >
        <div className="p-6 border-b border-gray-100">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-gray-900">Assignment Helper</h2>
            {isDemo && (
              <span className="text-[10px] bg-amber-100 text-amber-800 font-bold px-1.5 py-0.5 rounded border border-amber-300">
                DEMO
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-0.5">Operations System</p>
        </div>

        <nav className="p-3 space-y-1">
          {navigation.map((item) => {
            const isActive = pathname === item.href
            const isItemDisabled = item.comingSoon && !isDemo

            return (
              <div key={item.name}>
                {isItemDisabled ? (
                  <div
                    className="flex items-center gap-3 px-3 py-2.5 text-sm text-gray-400 rounded-lg cursor-not-allowed"
                    title="Coming Soon"
                  >
                    <span>{item.icon}</span>
                    <span>{item.name}</span>
                    <span className="ml-auto text-[10px] bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded-full">
                      Soon
                    </span>
                  </div>
                ) : (
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center gap-3 px-3 py-2.5 text-sm rounded-lg transition-colors ${
                      isActive
                        ? 'bg-gray-900 text-white font-medium'
                        : 'text-gray-700 hover:bg-gray-100 font-normal'
                    }`}
                  >
                    <span>{item.icon}</span>
                    <span>{item.name}</span>
                    {item.comingSoon && isDemo && (
                      <span className="ml-auto text-[9px] bg-amber-50 text-amber-700 border border-amber-200 px-1.5 py-0.5 rounded">
                        Preview
                      </span>
                    )}
                  </Link>
                )}
              </div>
            )
          })}
        </nav>
      </aside>
    </>
  )
}
