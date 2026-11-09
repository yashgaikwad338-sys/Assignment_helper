'use client'

import { useState } from 'react'
import {
  DEMO_PAYOUTS,
  DemoPayout,
  getDemoFinancialSummary,
  formatPaise,
} from '@/lib/demo-data'
import Link from 'next/link'

export default function FinancePage() {
  const [payouts, setPayouts] = useState<DemoPayout[]>(DEMO_PAYOUTS)
  const financials = getDemoFinancialSummary()

  const markPayoutPaid = (id: string) => {
    setPayouts((prev) =>
      prev.map((p) =>
        p.id === id
          ? {
              ...p,
              status: 'paid',
              paidAt: new Date().toISOString(),
              paymentReference: `PAY-MANUAL-${Math.floor(1000 + Math.random() * 9000)}`,
            }
          : p
      )
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">Finance & Margins</h1>
            <span className="text-xs bg-amber-100 text-amber-800 font-bold px-2 py-0.5 rounded border border-amber-300">
              SECTION 3 FINANCIAL ENGINE
            </span>
          </div>
          <p className="text-xs text-gray-500 mt-0.5">
            Booked commission vs. Realized cash margin with append-only ledger reconciliation
          </p>
        </div>
        <Link
          href="/admin"
          className="text-xs text-gray-600 hover:text-gray-900 px-3 py-1.5 border border-gray-200 rounded-lg bg-white"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Primary KPI Grid (Distinct display of Booked vs Realized as mandated) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Booked Gross Commission Card */}
        <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-gray-500">
              1. Booked Gross Commission
            </span>
            <span className="text-[10px] bg-blue-50 text-blue-700 font-semibold px-2 py-0.5 rounded border border-blue-200">
              Contracted Margin
            </span>
          </div>

          <div className="text-3xl font-extrabold text-gray-900">
            {formatPaise(financials.bookedGrossCommission)}
          </div>

          <div className="pt-2 border-t border-gray-100 space-y-1.5 text-xs">
            <div className="flex justify-between text-gray-600">
              <span>Total Booked Customer Value:</span>
              <span className="font-semibold text-gray-900">
                {formatPaise(financials.totalBookedCustomerRevenue)}
              </span>
            </div>
            <div className="flex justify-between text-gray-600">
              <span>Total Writer Production Cost:</span>
              <span className="font-semibold text-red-600">
                − {formatPaise(financials.totalBookedWriterCost)}
              </span>
            </div>
            <p className="text-[11px] text-gray-400 pt-1">
              Formula: Customer Total − Writer Total (snapshotted at confirmation)
            </p>
          </div>
        </div>

        {/* Realized Cash Margin Card */}
        <div className="bg-white rounded-xl border border-emerald-300 bg-emerald-50/20 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
              2. Realized Cash Margin
            </span>
            <span className="text-[10px] bg-emerald-100 text-emerald-900 font-semibold px-2 py-0.5 rounded border border-emerald-300">
              Actual Bank In-Hand
            </span>
          </div>

          <div className="text-3xl font-extrabold text-emerald-900">
            {formatPaise(financials.realizedCashMargin)}
          </div>

          <div className="pt-2 border-t border-emerald-200 space-y-1.5 text-xs">
            <div className="flex justify-between text-emerald-800">
              <span>Confirmed Customer Bank Receipts:</span>
              <span className="font-semibold text-emerald-900">
                {formatPaise(financials.confirmedCustomerReceipts)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-800">
              <span>Writer Payouts Actually Disbursed:</span>
              <span className="font-semibold text-red-700">
                − {formatPaise(financials.completedWriterPayouts)}
              </span>
            </div>
            <p className="text-[11px] text-emerald-700/80 pt-1">
              Formula: Confirmed Receipts − Writer Payouts Made (never floating point)
            </p>
          </div>
        </div>
      </div>

      {/* Cash Flow Status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-[11px] text-gray-500 font-semibold uppercase block">
            Customer Inflow Cleared
          </span>
          <span className="text-lg font-bold text-gray-900 mt-1 block">
            {formatPaise(financials.confirmedCustomerReceipts)}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-[11px] text-amber-700 font-semibold uppercase block">
            Pending Customer Inflow
          </span>
          <span className="text-lg font-bold text-amber-800 mt-1 block">
            {formatPaise(financials.pendingCustomerPayments)}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-[11px] text-gray-500 font-semibold uppercase block">
            Writer Outflow Settled
          </span>
          <span className="text-lg font-bold text-gray-900 mt-1 block">
            {formatPaise(financials.completedWriterPayouts)}
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-sm">
          <span className="text-[11px] text-orange-700 font-semibold uppercase block">
            Pending Writer Outflow
          </span>
          <span className="text-lg font-bold text-orange-800 mt-1 block">
            {formatPaise(financials.pendingWriterPayouts)}
          </span>
        </div>
      </div>

      {/* Writer Payouts Settlement Table */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-gray-900">Writer Payout Settlements</h3>
            <p className="text-xs text-gray-500">
              Payable after order passes manager quality check (Section 3 Rule)
            </p>
          </div>
          <span className="text-xs bg-gray-100 text-gray-700 font-semibold px-2 py-1 rounded">
            Manual Bank UPI Transfer
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">Writer</th>
                <th className="py-3 px-4">Order Code</th>
                <th className="py-3 px-4">Payout Amount</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Payment Reference</th>
                <th className="py-3 px-4">Notes</th>
                <th className="py-3 px-4 text-right">Settlement Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {payouts.map((po) => {
                const isPaid = po.status === 'paid'

                return (
                  <tr key={po.id} className="hover:bg-gray-50">
                    <td className="py-3 px-4 font-bold text-gray-900">
                      {po.writerName}
                    </td>
                    <td className="py-3 px-4 font-mono text-gray-700">
                      {po.orderCode}
                    </td>
                    <td className="py-3 px-4 font-bold text-gray-900">
                      {formatPaise(po.amount)}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          isPaid
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {po.status.toUpperCase()}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-gray-600 text-[11px]">
                      {po.paymentReference || '—'}
                    </td>
                    <td className="py-3 px-4 text-gray-500 max-w-xs truncate">
                      {po.notes}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {!isPaid ? (
                        <button
                          onClick={() => markPayoutPaid(po.id)}
                          className="px-2.5 py-1 bg-gray-900 hover:bg-gray-800 text-white font-semibold rounded text-[11px] transition-colors"
                        >
                          Record UPI Payout
                        </button>
                      ) : (
                        <span className="text-emerald-700 font-semibold text-[11px]">
                          ✓ Paid on {new Date(po.paidAt!).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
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

