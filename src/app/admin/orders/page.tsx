'use client'

import { useState } from 'react'
import { DEMO_ORDERS, DemoOrder, OrderStatus, formatPaise } from '@/lib/demo-data'
import Link from 'next/link'

const statusLabels: Record<OrderStatus, { label: string; color: string }> = {
  new_enquiry: { label: 'New Enquiry', color: 'bg-amber-100 text-amber-800' },
  quoted: { label: 'Quoted', color: 'bg-sky-100 text-sky-800' },
  awaiting_advance: { label: 'Awaiting Advance', color: 'bg-yellow-100 text-yellow-800' },
  ready_to_allocate: { label: 'Ready to Allocate', color: 'bg-purple-100 text-purple-800' },
  allocated: { label: 'Allocated', color: 'bg-indigo-100 text-indigo-800' },
  in_progress: { label: 'In Progress', color: 'bg-blue-100 text-blue-800' },
  submitted: { label: 'Submitted (QC)', color: 'bg-teal-100 text-teal-800' },
  quality_check: { label: 'Quality Check', color: 'bg-orange-100 text-orange-800' },
  ready_for_delivery: { label: 'Ready for Delivery', color: 'bg-emerald-100 text-emerald-800' },
  delivered: { label: 'Delivered', color: 'bg-green-100 text-green-800' },
  completed: { label: 'Completed', color: 'bg-gray-100 text-gray-800' },
  cancelled: { label: 'Cancelled', color: 'bg-red-100 text-red-800' },
}

export default function OrdersPage() {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [selectedOrder, setSelectedOrder] = useState<DemoOrder | null>(null)

  const filteredOrders = DEMO_ORDERS.filter((ord) => {
    const matchesSearch =
      ord.orderCode.toLowerCase().includes(search.toLowerCase()) ||
      ord.subject.toLowerCase().includes(search.toLowerCase()) ||
      ord.customerName.toLowerCase().includes(search.toLowerCase()) ||
      (ord.writerName && ord.writerName.toLowerCase().includes(search.toLowerCase()))

    if (statusFilter === 'all') return matchesSearch
    if (statusFilter === 'active') {
      return (
        matchesSearch &&
        !['completed', 'cancelled', 'new_enquiry'].includes(ord.status)
      )
    }
    if (statusFilter === 'awaiting_allocation') {
      return (
        matchesSearch &&
        (ord.status === 'ready_to_allocate' || ord.status === 'awaiting_advance')
      )
    }
    if (statusFilter === 'in_progress') {
      return matchesSearch && ord.status === 'in_progress'
    }
    if (statusFilter === 'qc') {
      return (
        matchesSearch &&
        (ord.status === 'submitted' || ord.status === 'quality_check')
      )
    }
    if (statusFilter === 'completed') {
      return matchesSearch && ord.status === 'completed'
    }
    return matchesSearch && ord.status === statusFilter
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Orders</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              12 SAMPLE ORDERS
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Track student assignment lifecycle from enquiry to physical delivery
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/admin"
            className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
          >
            ← Back to Dashboard
          </Link>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <input
              type="text"
              placeholder="Search by code (AH-1001), subject, customer, or writer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-gray-900"
            />
          </div>
        </div>

        {/* Status filter pills */}
        <div className="flex flex-wrap gap-1.5 pt-1 border-t border-gray-100">
          {[
            { id: 'all', label: `All (${DEMO_ORDERS.length})` },
            { id: 'active', label: 'Active (7)' },
            { id: 'awaiting_allocation', label: 'Awaiting Allocation (2)' },
            { id: 'in_progress', label: 'In Progress (2)' },
            { id: 'qc', label: 'Review & QC (2)' },
            { id: 'completed', label: 'Completed (1)' },
            { id: 'cancelled', label: 'Cancelled (1)' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`text-xs px-3 py-1 rounded-full transition-colors ${
                statusFilter === tab.id
                  ? 'bg-gray-900 text-white font-medium'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Orders Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Order Code</th>
                <th className="py-3 px-4">Subject & Scope</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Assigned Writer</th>
                <th className="py-3 px-4">Customer Total</th>
                <th className="py-3 px-4">Writer Cost</th>
                <th className="py-3 px-4">Gross Margin</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-gray-500">
                    No orders match your search or filter.
                  </td>
                </tr>
              ) : (
                filteredOrders.map((ord) => {
                  const statusInfo = statusLabels[ord.status] || {
                    label: ord.status,
                    color: 'bg-gray-100 text-gray-800',
                  }

                  const isUrgent =
                    ord.orderCode === 'AH-1005' || ord.orderCode === 'AH-1006'

                  return (
                    <tr
                      key={ord.id}
                      className={`hover:bg-gray-50/80 transition-colors ${
                        isUrgent ? 'bg-red-50/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-mono font-bold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          {ord.orderCode}
                          {isUrgent && (
                            <span
                              className="w-2 h-2 rounded-full bg-red-500"
                              title="Urgent or Overdue"
                            />
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <p className="font-medium text-gray-900 truncate">
                          {ord.subject}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {ord.pageCount} pages @ {formatPaise(ord.customerRatePerPage)}/pg
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-medium text-gray-800">{ord.customerName}</p>
                        <p className="text-[11px] text-gray-500 truncate max-w-[140px]">
                          {ord.customerCollege}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        {ord.writerName ? (
                          <div>
                            <p className="font-medium text-gray-800">
                              {ord.writerName}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              @ {formatPaise(ord.writerRatePerPage || 0)}/pg
                            </p>
                          </div>
                        ) : (
                          <span className="text-amber-700 font-semibold italic bg-amber-50 px-2 py-0.5 rounded text-[11px] border border-amber-200">
                            Unallocated
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-semibold text-gray-900">
                        {formatPaise(ord.customerTotal)}
                      </td>
                      <td className="py-3 px-4 text-gray-700">
                        {ord.writerTotal > 0 ? (
                          formatPaise(ord.writerTotal)
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4 font-medium text-emerald-700">
                        {ord.grossCommission > 0 ? (
                          formatPaise(ord.grossCommission)
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${statusInfo.color}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => setSelectedOrder(ord)}
                          className="text-[11px] font-semibold text-blue-600 hover:text-blue-800 underline"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail Modal / Drawer */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {selectedOrder.orderCode} — Order Inspection
                </h3>
                <p className="text-xs text-gray-500">{selectedOrder.subject}</p>
              </div>
              <button
                onClick={() => setSelectedOrder(null)}
                className="text-gray-400 hover:text-gray-600 text-lg"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="bg-gray-50 p-3 rounded-lg">
                <span className="text-gray-500 font-semibold block mb-1">
                  CUSTOMER DETAILS
                </span>
                <p className="font-bold text-gray-900">{selectedOrder.customerName}</p>
                <p className="text-gray-600">{selectedOrder.customerPhone}</p>
                <p className="text-gray-600">{selectedOrder.customerCollege}</p>
              </div>

              <div className="bg-gray-50 p-3 rounded-lg">
                <span className="text-gray-500 font-semibold block mb-1">
                  WRITER ALLOCATION
                </span>
                <p className="font-bold text-gray-900">
                  {selectedOrder.writerName || 'Not Assigned Yet'}
                </p>
                <p className="text-gray-600">
                  Writer Rate: {formatPaise(selectedOrder.writerRatePerPage || 0)}/pg
                </p>
                <p className="text-gray-600">
                  Delivery: {selectedOrder.deliveryMethod}
                </p>
              </div>
            </div>

            <div className="border border-gray-200 rounded-lg p-3 bg-white text-xs space-y-1.5">
              <span className="text-gray-500 font-bold block mb-1">FINANCIAL BREAKDOWN</span>
              <div className="flex justify-between">
                <span>Customer Selling Rate ({selectedOrder.pageCount} pages × {formatPaise(selectedOrder.customerRatePerPage)}):</span>
                <span className="font-bold">{formatPaise(selectedOrder.customerTotal)}</span>
              </div>
              <div className="flex justify-between text-gray-600">
                <span>Writer Production Cost:</span>
                <span>− {formatPaise(selectedOrder.writerTotal)}</span>
              </div>
              <div className="flex justify-between font-bold text-emerald-800 pt-1.5 border-t">
                <span>Booked Gross Commission:</span>
                <span>{formatPaise(selectedOrder.grossCommission)}</span>
              </div>
              <div className="flex justify-between text-[11px] text-gray-500 pt-1">
                <span>50% Advance Required: {formatPaise(selectedOrder.advanceRequired)}</span>
                <span>Advance Paid: {formatPaise(selectedOrder.advancePaid)}</span>
              </div>
            </div>

            {selectedOrder.notes && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                <span className="font-semibold block mb-0.5">Manager Notes:</span>
                {selectedOrder.notes}
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 bg-gray-900 text-white rounded-lg text-xs font-semibold hover:bg-gray-800"
              >
                Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

