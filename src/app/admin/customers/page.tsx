'use client'

import { useState } from 'react'
import { DEMO_CUSTOMERS } from '@/lib/demo-data'
import Link from 'next/link'

export default function CustomersPage() {
  const [search, setSearch] = useState('')

  const filteredCustomers = DEMO_CUSTOMERS.filter(
    (c) =>
      c.name.toLowerCase().includes(search.toLowerCase()) ||
      c.college.toLowerCase().includes(search.toLowerCase()) ||
      c.phone.includes(search)
  )

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Customers Directory</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              8 SAMPLE CUSTOMERS
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Student contacts, institutional affiliations, and assignment history
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Search */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
        <input
          type="text"
          placeholder="Search by customer name, college, or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gray-900"
        />
      </div>

      {/* Customers Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">College / Institution</th>
                <th className="py-3 px-4">Phone Number</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Total Orders</th>
                <th className="py-3 px-4">Notes & Preferences</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-gray-500">
                    No customers found matching &quot;{search}&quot;.
                  </td>
                </tr>
              ) : (
                filteredCustomers.map((c) => (
                  <tr key={c.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-semibold text-gray-900">
                      {c.name}
                    </td>
                    <td className="py-3 px-4 text-gray-700">
                      <span className="inline-block bg-gray-100 text-gray-800 px-2 py-0.5 rounded text-[11px]">
                        {c.college}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-600 font-mono">{c.phone}</td>
                    <td className="py-3 px-4 text-gray-600">{c.email}</td>
                    <td className="py-3 px-4">
                      <span className="font-bold text-gray-900">{c.totalOrders}</span> orders
                    </td>
                    <td className="py-3 px-4 text-gray-500 max-w-xs truncate">
                      {c.notes}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 underline">
                        WhatsApp Link
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

