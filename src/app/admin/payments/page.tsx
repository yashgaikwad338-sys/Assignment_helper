'use client'

import { useState } from 'react'
import { DEMO_PAYMENTS, DemoPayment, formatPaise } from '@/lib/demo-data'
import Link from 'next/link'

export default function PaymentsPage() {
  const [payments, setPayments] = useState<DemoPayment[]>(DEMO_PAYMENTS)
  const [filter, setFilter] = useState<'all' | 'claimed' | 'confirmed' | 'rejected'>('all')

  const confirmPayment = (id: string) => {
    setPayments((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'confirmed' } : p))
    )
  }

  const rejectPayment = (id: string) => {
    setPayments((prev) =>
      prev.map((p) => (p.id === id ? { ...p, status: 'rejected' } : p))
    )
  }

  const filteredPayments = payments.filter((p) => {
    if (filter === 'all') return true
    return p.status === filter
  })

  const totalConfirmed = payments
    .filter((p) => p.status === 'confirmed')
    .reduce((sum, p) => sum + p.amount, 0)

  const totalClaimed = payments
    .filter((p) => p.status === 'claimed')
    .reduce((sum, p) => sum + p.amount, 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Customer Payments Ledger</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              SAMPLE UPI LEDGER
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Two-step reconciliation: customer submits UTR claim → manager verifies in bank/UPI app
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-emerald-200 bg-emerald-50/20 p-5 shadow-sm">
          <span className="text-xs font-semibold text-emerald-800 uppercase tracking-wider block">
            Confirmed Receipts in Bank
          </span>
          <span className="text-2xl font-bold text-emerald-900 mt-1 block">
            {formatPaise(totalConfirmed)}
          </span>
          <p className="text-xs text-emerald-700 mt-0.5">
            Reconciled with manager UPI account
          </p>
        </div>

        <div className="bg-white rounded-xl border border-amber-200 bg-amber-50/30 p-5 shadow-sm">
          <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider block">
            Pending Claims to Verify
          </span>
          <span className="text-2xl font-bold text-amber-900 mt-1 block">
            {formatPaise(totalClaimed)}
          </span>
          <p className="text-xs text-amber-700 mt-0.5">
            Submitted UTRs awaiting manager confirmation
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="bg-white rounded-xl border border-gray-200 p-3 shadow-sm flex flex-wrap gap-2 text-xs">
        {[
          { id: 'all', label: `All Payments (${payments.length})` },
          { id: 'claimed', label: 'Pending Verification (Claimed)' },
          { id: 'confirmed', label: 'Confirmed in Bank' },
          { id: 'rejected', label: 'Rejected' },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
              filter === tab.id
                ? 'bg-gray-900 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Payments Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Order Code</th>
                <th className="py-3 px-4">Customer</th>
                <th className="py-3 px-4">Amount</th>
                <th className="py-3 px-4">Method</th>
                <th className="py-3 px-4">UTR / Transaction Ref</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Date Claimed</th>
                <th className="py-3 px-4 text-right">Verification Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredPayments.map((p) => {
                const isClaimed = p.status === 'claimed'
                const isConfirmed = p.status === 'confirmed'

                return (
                  <tr key={p.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-mono font-bold text-gray-900">
                      {p.orderCode}
                    </td>
                    <td className="py-3 px-4 font-medium text-gray-800">
                      {p.customerName}
                    </td>
                    <td className="py-3 px-4 font-bold text-gray-900">
                      {formatPaise(p.amount)}
                    </td>
                    <td className="py-3 px-4 uppercase text-gray-600 font-mono text-[11px]">
                      {p.method}
                    </td>
                    <td className="py-3 px-4 font-mono text-gray-700">
                      {p.transactionReference}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isConfirmed
                            ? 'bg-emerald-100 text-emerald-800'
                            : isClaimed
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-red-100 text-red-800'
                        }`}
                      >
                        {p.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-gray-500">
                      {new Date(p.receivedAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isClaimed ? (
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            onClick={() => confirmPayment(p.id)}
                            className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded text-[11px] transition-colors"
                          >
                            ✓ Confirm UTR
                          </button>
                          <button
                            onClick={() => rejectPayment(p.id)}
                            className="px-2 py-1 bg-gray-100 hover:bg-red-50 text-red-600 rounded text-[11px] border border-gray-200 transition-colors"
                          >
                            ✕ Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-gray-400 text-[11px]">
                          {isConfirmed ? 'Verified in Bank' : 'Claim Rejected'}
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}

